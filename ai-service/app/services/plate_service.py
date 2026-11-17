import json
import re
import asyncio
import base64
import httpx
from app.core.config import GEMINI_API_KEY, GROQ_API_KEY

CANDIDATE_MODELS = [
    "gemini-3.5-flash",
    "gemini-2.5-flash"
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


async def read_plate_with_groq(image_bytes: bytes) -> dict | None:
    """Read license plate using Groq's high-speed LPU Vision"""
    if not GROQ_API_KEY:
        return None

    b64_image = base64.b64encode(image_bytes).decode("utf-8")
    headers = {
        "Authorization": f"Bearer {GROQ_API_KEY}",
        "Content-Type": "application/json"
    }

    groq_models = ["qwen/qwen3.8-27b"]
    for model in groq_models:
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
                                }
                            }
                        ]
                    }
                ],
                "response_format": {"type": "json_object"},
                "temperature": 0.1,
                "max_tokens": 512
            }
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers=headers,
                    json=payload
                )
                if resp.status_code == 200:
                    data = resp.json()
                    content = data["choices"][0]["message"]["content"].strip()
                    if content.startswith("```"):
                        content = content.split("\n", 1)[1]
                        if content.endswith("```"):
                            content = content[:-3]
                        content = content.strip()
                    return json.loads(content)
        except Exception as e:
            print(f"Groq plate scan failed on {model}: {e}")

    return None


async def read_plate(image_bytes: bytes) -> dict:
    """Extract vehicle registration plate numbers from an image using Groq (primary) or Gemini (fallback)"""
    
    # 1. First priority: Groq LPU Vision
    if GROQ_API_KEY:
        try:
            groq_data = await read_plate_with_groq(image_bytes)
            if groq_data:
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
            print(f"Groq plate reading failed, falling back to Gemini: {e}")

    # 2. Secondary: Gemini Vision
    if not GEMINI_API_KEY:
        return {
            "success": False,
            "plate_number": None,
            "raw_text": None,
            "confidence": 0.0,
            "message": "Neither GROQ_API_KEY nor GEMINI_API_KEY is configured in environment",
        }

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=GEMINI_API_KEY)
        config = types.GenerateContentConfig(
            thinking_config=types.ThinkingConfig(thinking_budget=0),
            response_mime_type="application/json",
        )

        prompt = """Analyze this vehicle or license plate image.
Extract the vehicle registration / license plate number (e.g. DL 01 AB 1234, MH 12 CD 5678, HR 26 etc.).

Return ONLY a JSON object with this exact structure:
{
  "plate_number": "<clean plate number or null>",
  "raw_text": "<text as it appears on the plate or null>",
  "confidence": 0.95
}"""

        response = None
        last_error = None

        # Try models in sequence with retry on 503 / 429
        for model_name in CANDIDATE_MODELS:
            for attempt in range(2):
                try:
                    response = await client.aio.models.generate_content(
                        model=model_name,
                        contents=[
                            prompt,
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
                        await asyncio.sleep(1.2 * (attempt + 1))
                        continue
                    else:
                        break

            if response and response.text:
                break

        if not response or not response.text:
            raise last_error or Exception("No response from AI license plate extraction models")

        response_text = response.text.strip()
        if response_text.startswith("```"):
            response_text = response_text.split("\n", 1)[1]
            if response_text.endswith("```"):
                response_text = response_text[:-3]
            response_text = response_text.strip()

        data = json.loads(response_text)
        plate_num = clean_plate_number(data.get("plate_number") or "")

        if not plate_num:
            return {
                "success": False,
                "plate_number": None,
                "raw_text": data.get("raw_text"),
                "confidence": 0.0,
                "message": "No vehicle registration plate text detected in image",
            }

        return {
            "success": True,
            "plate_number": plate_num,
            "raw_text": data.get("raw_text") or plate_num,
            "confidence": float(data.get("confidence", 0.95)),
            "message": f"Plate detected: {plate_num}",
        }

    except Exception as e:
        return {
            "success": False,
            "plate_number": None,
            "raw_text": None,
            "confidence": 0.0,
            "message": f"Plate recognition failed: {str(e)}",
        }
