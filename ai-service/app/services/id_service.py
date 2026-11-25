import json
import re
import asyncio
import base64
import httpx
from app.core.config import GEMINI_API_KEY, GROQ_API_KEY

GOVERNMENT_ID_TYPES = {"aadhar", "driving_license", "pan", "voter_id"}

# Groq vision models in priority order (all support image input)
GROQ_VISION_MODELS = [
    "qwen/qwen3.8-27b",
    "meta-llama/llama-4-scout-17b-16e-instruct",
    "meta-llama/llama-4-maverick-17b-128e-instruct",
]

# Candidate Gemini models in priority order (fallback only)
GEMINI_CANDIDATE_MODELS = [
    "gemini-2.5-flash",
    "gemini-1.5-flash",
]

EXTRACTION_PROMPT = """Analyze this ID card image carefully. Extract ALL visible information and return it as a JSON object.

You MUST identify what type of ID this is and include ALL of these fields:

{
  "id_type": "<one of: aadhar, driving_license, pan, voter_id, college_id, company_id, delivery_id, other>",
  "name": "<full name as written on the card>",
  "id_number": "<the main unique identification number on the card>",
  "date_of_birth": "<if visible, in DD/MM/YYYY format>",
  "gender": "<if visible>",
  "father_name": "<if visible>",
  "address": "<if visible, complete address>",
  "organization": "<issuing organization if visible - e.g., college name, company name, Zomato, etc.>",
  "role": "<role/designation if visible - e.g., student, delivery partner, employee>",
  "department": "<department if visible>",
  "validity_from": "<if visible>",
  "validity_to": "<if visible>",
  "vehicle_class": "<for driving license, if visible>",
  "blood_group": "<if visible>",
  "has_photo": <true if the ID card has a photograph on it, false otherwise>
}

Return ONLY the raw JSON object. No markdown code blocks, no explanation."""


def validate_id_format(id_type: str, id_number: str) -> bool:
    """Validate format of Indian government ID numbers"""
    if not id_number:
        return False

    clean = id_number.replace(" ", "").replace("-", "").strip()

    if id_type == "aadhar":
        return bool(re.match(r"^\d{12}$", clean))
    elif id_type == "pan":
        return bool(re.match(r"^[A-Z]{5}\d{4}[A-Z]$", clean.upper()))
    elif id_type == "driving_license":
        return len(clean) >= 10
    elif id_type == "voter_id":
        return bool(re.match(r"^[A-Z]{3}\d{7}$", clean.upper()))

    return True


def _parse_json_content(content: str) -> dict:
    """Parse JSON from model response, stripping markdown fences if needed."""
    content = content.strip()
    if content.startswith("```"):
        lines = content.split("\n")
        # Remove opening fence line
        lines = lines[1:]
        # Remove closing fence
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        content = "\n".join(lines).strip()
    return json.loads(content)


async def extract_with_groq(image_bytes: bytes) -> dict | None:
    """Extract ID card details using Groq Vision. Retries on 503/429 and tries multiple models."""
    if not GROQ_API_KEY:
        return None

    b64_image = base64.b64encode(image_bytes).decode("utf-8")
    headers = {
        "Authorization": f"Bearer {GROQ_API_KEY}",
        "Content-Type": "application/json",
    }

    for model in GROQ_VISION_MODELS:
        # Up to 3 attempts per model for transient errors
        for attempt in range(3):
            try:
                payload = {
                    "model": model,
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {"type": "text", "text": EXTRACTION_PROMPT},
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
                    "max_tokens": 1024,
                }
                async with httpx.AsyncClient(timeout=30.0) as client:
                    resp = await client.post(
                        "https://api.groq.com/openai/v1/chat/completions",
                        headers=headers,
                        json=payload,
                    )

                if resp.status_code == 200:
                    data = resp.json()
                    content = data["choices"][0]["message"]["content"]
                    return _parse_json_content(content)

                # Transient errors — retry with backoff
                if resp.status_code in (429, 503, 502, 504):
                    wait = 1.5 * (attempt + 1)
                    print(
                        f"[Groq] {model} returned {resp.status_code} (attempt {attempt+1}), "
                        f"retrying in {wait:.1f}s…"
                    )
                    await asyncio.sleep(wait)
                    continue

                # Non-transient error (400, 401, 404, etc.) — skip this model
                print(
                    f"[Groq] {model} returned {resp.status_code}: {resp.text[:200]}"
                )
                break

            except (httpx.TimeoutException, httpx.ConnectError) as e:
                wait = 1.5 * (attempt + 1)
                print(f"[Groq] {model} network error (attempt {attempt+1}): {e}, retrying in {wait:.1f}s…")
                await asyncio.sleep(wait)
                continue
            except json.JSONDecodeError as e:
                print(f"[Groq] {model} bad JSON: {e}")
                break
            except Exception as e:
                print(f"[Groq] {model} unexpected error: {e}")
                break

    print("[Groq] All vision models exhausted — falling back.")
    return None


async def extract_id_data(image_bytes: bytes) -> dict:
    """Extract structured data from an ID card image using Groq (primary) or Gemini (fallback)"""

    # ── 1. Primary: Groq Vision ──────────────────────────────────────────────
    if GROQ_API_KEY:
        try:
            groq_extracted = await extract_with_groq(image_bytes)
            if groq_extracted:
                id_type = groq_extracted.get("id_type", "other").lower().replace(" ", "_")
                id_category = "government" if id_type in GOVERNMENT_ID_TYPES else "institutional"
                id_number = groq_extracted.get("id_number", "")

                format_valid = None
                if id_category == "government" and id_number:
                    format_valid = validate_id_format(id_type, id_number)

                return {
                    "success": True,
                    "id_type": id_type,
                    "id_category": id_category,
                    "extracted_data": groq_extracted,
                    "id_number": id_number if id_number else None,
                    "format_valid": format_valid,
                    "provider": "groq",
                    "message": f"Successfully extracted {id_type} document data via Groq Vision",
                }
        except Exception as e:
            print(f"[Groq] extract_with_groq raised: {e}")

    # ── 2. Fallback: Gemini Vision ───────────────────────────────────────────
    if not GEMINI_API_KEY:
        return {
            "success": False,
            "id_type": "unknown",
            "id_category": "unknown",
            "extracted_data": {},
            "id_number": None,
            "format_valid": None,
            "message": "ID extraction unavailable: no GROQ_API_KEY or GEMINI_API_KEY configured",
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
                            EXTRACTION_PROMPT,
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
            raise last_error or Exception("No response from Gemini extraction models")

        extracted = _parse_json_content(response.text)
        id_type = extracted.get("id_type", "other").lower().replace(" ", "_")
        id_category = "government" if id_type in GOVERNMENT_ID_TYPES else "institutional"
        id_number = extracted.get("id_number", "")

        format_valid = None
        if id_category == "government" and id_number:
            format_valid = validate_id_format(id_type, id_number)

        return {
            "success": True,
            "id_type": id_type,
            "id_category": id_category,
            "extracted_data": extracted,
            "id_number": id_number if id_number else None,
            "format_valid": format_valid,
            "provider": "gemini",
            "message": f"Successfully extracted {id_type} document data via Gemini Vision",
        }

    except json.JSONDecodeError as e:
        return {
            "success": False,
            "id_type": "unknown",
            "id_category": "unknown",
            "extracted_data": {},
            "id_number": None,
            "format_valid": None,
            "message": f"Failed to parse AI response as JSON: {str(e)}",
        }
    except Exception as e:
        return {
            "success": False,
            "id_type": "unknown",
            "id_category": "unknown",
            "extracted_data": {},
            "id_number": None,
            "format_valid": None,
            "message": f"ID extraction failed: {str(e)}",
        }
