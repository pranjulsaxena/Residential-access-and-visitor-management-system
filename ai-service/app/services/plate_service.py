import json
import re
import asyncio
import base64
import httpx
from app.core.config import GEMINI_API_KEY, GROQ_API_KEY

# Groq vision models in priority order
GROQ_VISION_MODELS = [
    "qwen/qwen3.8-27b",
    "meta-llama/llama-4-scout-17b-16e-instruct",
    "meta-llama/llama-4-maverick-17b-128e-instruct",
]

# Gemini models (fallback only)
GEMINI_CANDIDATE_MODELS = [
    "gemini-2.5-flash",
    "gemini-1.5-flash",
]

PLATE_PROMPT = """Analyze this vehicle or license plate image.
Extract the vehicle registration / license plate number (e.g. DL 01 AB 1234, MH 12 CD 5678, HR 26 etc.).

Return ONLY a JSON object with this exact structure:
{
  "plate_number": "<clean plate number or null>",
  "raw_text": "<text as it appears on the plate or null>",
  "confidence": 0.95
}"""


def clean_plate_number(raw_text: str) -> str:
    """Clean OCR output and normalize to standard Indian vehicle plate format"""
    if not raw_text:
        return ""
    cleaned = re.sub(r"[^A-Z0-9 ]", "", raw_text.upper())
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def _parse_json_content(content: str) -> dict:
    """Parse JSON from model response, stripping markdown fences if needed."""
    content = content.strip()
    if content.startswith("```"):
        lines = content.split("\n")
        lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        content = "\n".join(lines).strip()
    return json.loads(content)


async def read_plate_with_groq(image_bytes: bytes) -> dict | None:
    """Read license plate using Groq Vision. Retries on 503/429 and tries multiple models."""
    if not GROQ_API_KEY:
        return None

    b64_image = base64.b64encode(image_bytes).decode("utf-8")
    headers = {
        "Authorization": f"Bearer {GROQ_API_KEY}",
        "Content-Type": "application/json",
    }

    for model in GROQ_VISION_MODELS:
        for attempt in range(3):
            try:
                payload = {
                    "model": model,
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {"type": "text", "text": PLATE_PROMPT},
                                {
                                    "type": "image_url",
                                    "image_url": {
                                        "url": f"data:image/jpeg;base64,{b64_image}"
                                    },
                                },
                            ],
                        }
                    ],
                    "response_format": {"type": "json_object"},
                    "temperature": 0.1,
                    "max_tokens": 256,
                }
                async with httpx.AsyncClient(timeout=25.0) as client:
                    resp = await client.post(
                        "https://api.groq.com/openai/v1/chat/completions",
                        headers=headers,
                        json=payload,
                    )

                if resp.status_code == 200:
                    data = resp.json()
                    content = data["choices"][0]["message"]["content"]
                    return _parse_json_content(content)

                if resp.status_code in (429, 503, 502, 504):
                    wait = 1.5 * (attempt + 1)
                    print(
                        f"[Groq Plate] {model} returned {resp.status_code} (attempt {attempt+1}), "
                        f"retrying in {wait:.1f}s…"
                    )
                    await asyncio.sleep(wait)
                    continue

                print(f"[Groq Plate] {model} returned {resp.status_code}: {resp.text[:200]}")
                break

            except (httpx.TimeoutException, httpx.ConnectError) as e:
                wait = 1.5 * (attempt + 1)
                print(f"[Groq Plate] {model} network error (attempt {attempt+1}): {e}")
                await asyncio.sleep(wait)
                continue
            except json.JSONDecodeError as e:
                print(f"[Groq Plate] {model} bad JSON: {e}")
                break
            except Exception as e:
                print(f"[Groq Plate] {model} unexpected error: {e}")
                break

    print("[Groq Plate] All vision models exhausted — falling back.")
    return None


async def read_plate(image_bytes: bytes) -> dict:
    """Extract vehicle registration plate numbers from an image using Groq (primary) or Gemini (fallback)"""

    # ── 1. Primary: Groq Vision ──────────────────────────────────────────────
    if GROQ_API_KEY:
        try:
            groq_data = await read_plate_with_groq(image_bytes)
            if groq_data is not None:
                plate_num = clean_plate_number(groq_data.get("plate_number") or "")
                if plate_num:
                    return {
                        "success": True,
                        "plate_number": plate_num,
                        "raw_text": groq_data.get("raw_text") or plate_num,
                        "confidence": float(groq_data.get("confidence", 0.95)),
                        "provider": "groq",
                        "message": f"Plate detected: {plate_num} via Groq Vision",
                    }
                else:
                    return {
                        "success": False,
                        "plate_number": None,
                        "raw_text": groq_data.get("raw_text"),
                        "confidence": 0.0,
                        "provider": "groq",
                        "message": "No vehicle registration plate text detected in image",
                    }
        except Exception as e:
            print(f"[Groq Plate] read_plate_with_groq raised: {e}")

    # ── 2. Fallback: Gemini Vision ───────────────────────────────────────────
    if not GEMINI_API_KEY:
        return {
            "success": False,
            "plate_number": None,
            "raw_text": None,
            "confidence": 0.0,
            "message": "Plate recognition unavailable: no GROQ_API_KEY or GEMINI_API_KEY configured",
        }

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=GEMINI_API_KEY)
        config = types.GenerateContentConfig(
            thinking_config=types.ThinkingConfig(thinking_budget=0),
            response_mime_type="application/json",
        )

        response = None
        last_error = None

        for model_name in GEMINI_CANDIDATE_MODELS:
            for attempt in range(2):
                try:
                    response = await client.aio.models.generate_content(
                        model=model_name,
                        contents=[
                            PLATE_PROMPT,
                            types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg"),
                        ],
                        config=config,
                    )
                    if response and response.text:
                        break
                except Exception as err:
                    last_error = err
                    err_str = str(err)
                    if "503" in err_str or "overloaded" in err_str.lower() or "429" in err_str:
                        await asyncio.sleep(1.5 * (attempt + 1))
                        continue
                    break

            if response and response.text:
                break

        if not response or not response.text:
            raise last_error or Exception("No response from Gemini plate extraction models")

        data = _parse_json_content(response.text)
        plate_num = clean_plate_number(data.get("plate_number") or "")

        if not plate_num:
            return {
                "success": False,
                "plate_number": None,
                "raw_text": data.get("raw_text"),
                "confidence": 0.0,
                "provider": "gemini",
                "message": "No vehicle registration plate text detected in image",
            }

        return {
            "success": True,
            "plate_number": plate_num,
            "raw_text": data.get("raw_text") or plate_num,
            "confidence": float(data.get("confidence", 0.95)),
            "provider": "gemini",
            "message": f"Plate detected: {plate_num} via Gemini Vision",
        }

    except Exception as e:
        return {
            "success": False,
            "plate_number": None,
            "raw_text": None,
            "confidence": 0.0,
            "message": f"Plate recognition failed: {str(e)}",
        }
