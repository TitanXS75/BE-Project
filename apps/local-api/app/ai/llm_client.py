"""Shared asynchronous LLM JSON completion client for Cloud AI and local Ollama."""

import json
import re
from typing import Any, Dict, Optional
import httpx
from app.config import settings


def _extract_json(raw_text: str) -> Optional[Dict[str, Any]]:
    """Parses a JSON object from raw LLM output, handling markdown fences."""
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
        cleaned = cleaned.strip()

    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else {"items": parsed}
    except json.JSONDecodeError:
        pass

    # Try locating outermost JSON object
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        try:
            parsed = json.loads(cleaned[start : end + 1])
            return parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            return None
    return None


async def generate_json_completion(
    prompt: str,
    system_prompt: Optional[str] = None,
    cloud_api_key: Optional[str] = None,
    cloud_provider: Optional[str] = "gemini",
    cloud_model: Optional[str] = None,
    ollama_model: Optional[str] = None,
    temperature: float = 0.3,
    cloud_timeout: float = 20.0,
    ollama_read_timeout: float = 18.0,
    allow_ollama: bool = True,
) -> Optional[Dict[str, Any]]:
    """Attempts to generate a structured JSON dict via configured Cloud AI or local Ollama.

    Returns None when no provider is reachable or output cannot be parsed as JSON,
    allowing callers to apply deterministic subject-grounded fallbacks.
    """
    key = (cloud_api_key or "").strip()
    provider = (cloud_provider or "gemini").lower().strip()

    # 1. Try configured Cloud AI provider when a key is supplied
    if len(key) > 6:
        try:
            if provider == "gemini":
                model = cloud_model or "gemini-2.0-flash"
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}"
                body: Dict[str, Any] = {
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {
                        "response_mime_type": "application/json",
                        "temperature": temperature,
                    },
                }
                if system_prompt:
                    body["system_instruction"] = {"parts": [{"text": system_prompt}]}

                async with httpx.AsyncClient(timeout=cloud_timeout) as client:
                    res = await client.post(url, json=body)
                    if res.status_code == 200:
                        data = res.json()
                        parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                        raw_text = parts[0].get("text", "") if parts else ""
                        parsed = _extract_json(raw_text)
                        if parsed is not None:
                            return parsed

            elif provider == "anthropic":
                model = cloud_model or "claude-3-5-sonnet-20241022"
                url = "https://api.anthropic.com/v1/messages"
                headers = {
                    "x-api-key": key,
                    "anthropic-version": "2023-06-01",
                    "Content-Type": "application/json",
                }
                body = {
                    "model": model,
                    "max_tokens": 2048,
                    "temperature": temperature,
                    "messages": [{"role": "user", "content": prompt}],
                }
                if system_prompt:
                    body["system"] = system_prompt

                async with httpx.AsyncClient(timeout=cloud_timeout) as client:
                    res = await client.post(url, headers=headers, json=body)
                    if res.status_code == 200:
                        content = res.json().get("content", [])
                        raw_text = content[0].get("text", "") if content else ""
                        parsed = _extract_json(raw_text)
                        if parsed is not None:
                            return parsed

            elif provider in ("openai", "groq", "deepseek", "openrouter"):
                provider_defaults = {
                    "openai": ("https://api.openai.com/v1", "gpt-4o-mini"),
                    "groq": ("https://api.groq.com/openai/v1", "llama-3.3-70b-versatile"),
                    "deepseek": ("https://api.deepseek.com", "deepseek-chat"),
                    "openrouter": ("https://openrouter.ai/api/v1", "google/gemini-2.0-flash-001"),
                }
                base_url, default_model = provider_defaults[provider]
                model = cloud_model or default_model
                url = f"{base_url}/chat/completions"
                headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
                messages = []
                if system_prompt:
                    messages.append({"role": "system", "content": system_prompt})
                messages.append({"role": "user", "content": prompt})

                body = {
                    "model": model,
                    "messages": messages,
                    "temperature": temperature,
                }
                if provider != "groq":
                    body["response_format"] = {"type": "json_object"}

                async with httpx.AsyncClient(timeout=cloud_timeout) as client:
                    res = await client.post(url, headers=headers, json=body)
                    if res.status_code == 200:
                        raw_text = res.json().get("choices", [{}])[0].get("message", {}).get("content", "")
                        parsed = _extract_json(raw_text)
                        if parsed is not None:
                            return parsed
        except Exception:
            pass

    # 2. Try local Ollama offline engine
    if allow_ollama:
        model = ollama_model or settings.DEFAULT_CHAT_MODEL
        url = f"{settings.OLLAMA_BASE_URL.rstrip('/')}/api/chat"
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": prompt})

        payload = {
            "model": model,
            "messages": messages,
            "format": "json",
            "stream": False,
            "options": {"temperature": temperature},
        }
        timeout = httpx.Timeout(connect=2.0, read=ollama_read_timeout, write=5.0, pool=2.0)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                res = await client.post(url, json=payload)
                if res.status_code == 200:
                    raw_text = res.json().get("message", {}).get("content", "")
                    parsed = _extract_json(raw_text)
                    if parsed is not None:
                        return parsed
        except Exception:
            pass

    return None
