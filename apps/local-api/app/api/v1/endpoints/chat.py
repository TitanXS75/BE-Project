from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
import json
import httpx
from app.config import settings
from app.rag.packaging.packager import validate_package_id
from app.rag.retrieval.retriever import HybridRetriever
from app.rag.retrieval.chains import CurriculumRAGChain

router = APIRouter()


class ChatParameters(BaseModel):
    marks_context: Optional[int] = None
    temperature: float = 0.3
    top_p: float = 0.9


class ChatStreamRequest(BaseModel):
    subject_id: str
    model_name: Optional[str] = None
    conversation_id: Optional[str] = "default"
    message: str
    ocr_context: Optional[str] = None
    unit_id: Optional[str] = None
    parameters: Optional[ChatParameters] = None
    # Cloud AI Configuration
    cloud_api_key: Optional[str] = None
    cloud_provider: Optional[str] = "gemini"  # "gemini", "openai", "anthropic", "groq", "deepseek"
    cloud_model: Optional[str] = None


async def stream_gemini_cloud(
    api_key: str,
    model_name: str,
    system_prompt: str,
    user_message: str,
    temperature: float = 0.3
):
    """Streams response directly from Google Gemini API."""
    model = model_name or "gemini-2.0-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse&key={api_key.strip()}"
    
    payload = {
        "system_instruction": {
            "parts": [{"text": system_prompt}]
        },
        "contents": [
            {
                "role": "user",
                "parts": [{"text": user_message}]
            }
        ],
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": 2048
        }
    }
    
    async with httpx.AsyncClient(timeout=60.0) as client:
        async with client.stream("POST", url, json=payload) as response:
            if response.status_code != 200:
                error_body = await response.aread()
                raise Exception(f"Gemini API returned status {response.status_code}: {error_body.decode('utf-8', errors='ignore')}")
            
            async for line in response.aiter_lines():
                if line.startswith("data: "):
                    data_str = line[6:].strip()
                    if not data_str:
                        continue
                    try:
                        chunk_json = json.loads(data_str)
                        candidates = chunk_json.get("candidates", [])
                        if candidates:
                            parts = candidates[0].get("content", {}).get("parts", [])
                            for part in parts:
                                text = part.get("text", "")
                                if text:
                                    yield text
                    except Exception:
                        pass


async def stream_openai_compatible_cloud(
    api_key: str,
    base_url: str,
    model_name: str,
    system_prompt: str,
    user_message: str,
    temperature: float = 0.3
):
    """Streams response from OpenAI, Groq, or DeepSeek API."""
    url = f"{base_url.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key.strip()}",
        "Content-Type": "application/json"
    }
    payload = {
        "model": model_name,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_message}
        ],
        "stream": True,
        "temperature": temperature
    }
    
    async with httpx.AsyncClient(timeout=60.0) as client:
        async with client.stream("POST", url, headers=headers, json=payload) as response:
            if response.status_code != 200:
                error_body = await response.aread()
                raise Exception(f"Cloud API returned status {response.status_code}: {error_body.decode('utf-8', errors='ignore')}")
            
            async for line in response.aiter_lines():
                if line.startswith("data: "):
                    data_str = line[6:].strip()
                    if data_str == "[DONE]":
                        break
                    try:
                        chunk_json = json.loads(data_str)
                        delta = chunk_json.get("choices", [{}])[0].get("delta", {})
                        content = delta.get("content", "")
                        if content:
                            yield content
                    except Exception:
                        pass


async def stream_anthropic_cloud(
    api_key: str,
    model_name: str,
    system_prompt: str,
    user_message: str,
    temperature: float = 0.3
):
    """Streams response from Anthropic Claude API."""
    url = "https://api.anthropic.com/v1/messages"
    headers = {
        "x-api-key": api_key.strip(),
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json"
    }
    payload = {
        "model": model_name or "claude-3-5-sonnet-20241022",
        "system": system_prompt,
        "messages": [
            {"role": "user", "content": user_message}
        ],
        "max_tokens": 2048,
        "stream": True,
        "temperature": temperature
    }
    
    async with httpx.AsyncClient(timeout=60.0) as client:
        async with client.stream("POST", url, headers=headers, json=payload) as response:
            if response.status_code != 200:
                error_body = await response.aread()
                raise Exception(f"Anthropic API returned status {response.status_code}: {error_body.decode('utf-8', errors='ignore')}")
            
            async for line in response.aiter_lines():
                if line.startswith("data: "):
                    data_str = line[6:].strip()
                    try:
                        chunk_json = json.loads(data_str)
                        if chunk_json.get("type") == "content_block_delta":
                            delta = chunk_json.get("delta", {})
                            text = delta.get("text", "")
                            if text:
                                yield text
                    except Exception:
                        pass


@router.post("/stream", summary="Stream grounded RAG tutor chat response")
async def chat_stream(request: ChatStreamRequest):
    """Streams response from Cloud AI model or local Ollama model with retrieved curriculum context and source citations."""
    try:
        safe_subject_id = validate_package_id(request.subject_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    active_model = request.model_name or settings.DEFAULT_CHAT_MODEL
    cloud_key = request.cloud_api_key.strip() if request.cloud_api_key else ""
    provider = (request.cloud_provider or "gemini").lower()

    # 1. Retrieve Grounding Context via Hybrid Search (LanceDB + SQLite FTS5)
    ocr_text = (request.ocr_context or "").strip()
    retrieval_query = f"{request.message}\n{ocr_text}".strip() if ocr_text else request.message
    effective_user_message = (
        f"Question from attached image (extracted offline via OCR):\n{ocr_text}\n\n"
        f"Student request:\n{request.message}"
        if ocr_text
        else request.message
    )

    retrieved_chunks = []
    try:
        retriever = HybridRetriever(subject_id=safe_subject_id)
        retrieved_chunks = await retriever.retrieve(
            query=retrieval_query,
            limit=4,
            unit_id=request.unit_id
        )
    except Exception:
        retrieved_chunks = []

    # Format context blocks from course syllabus & .rssh package
    context_text = ""
    citations = []
    for idx, chk in enumerate(retrieved_chunks, 1):
        context_text += f"\n[Document Context {idx} | Page {chk.get('page_number', 1)}]:\n{chk['text_content']}\n"
        citations.append({
            "chunk_id": chk["id"],
            "page": chk.get("page_number", 1),
            "source_type": chk.get("source_type", "hybrid"),
            "preview": chk["text_content"][:120] + "..."
        })

    marks_instruction = (
        f"Structure this as a clear {request.parameters.marks_context}-mark examination response."
        if (request.parameters and request.parameters.marks_context)
        else "Provide a clear, structured educational explanation."
    )

    system_prompt = (
        f"You are an expert curriculum-grounded AI Tutor for {safe_subject_id.replace('-', ' ').title()}.\n"
        "Your answers must be grounded strictly in the syllabus, textbooks, course notes, and .rssh course packages provided below.\n"
        f"{marks_instruction}\n"
        "Always explain clearly with conceptual intuition, formulas, and key points.\n"
        "Cite relevant textbook sections or syllabus units when explaining.\n"
        "If a question is outside the course scope, answer politely while highlighting the nearest syllabus topic.\n\n"
        f"--- CURRICULUM CONTEXT ---\n{context_text if context_text else 'Course Subject: ' + safe_subject_id.replace('-', ' ').title()}\n--- END CONTEXT ---"
    )

    temperature = request.parameters.temperature if request.parameters else 0.3

    async def event_generator():
        stream_successful = False

        # Option A: Cloud AI Model Streaming (Gemini, OpenAI, Claude, Groq, DeepSeek)
        if cloud_key:
            try:
                if provider == "gemini":
                    c_model = request.cloud_model or "gemini-2.0-flash"
                    async for chunk in stream_gemini_cloud(cloud_key, c_model, system_prompt, effective_user_message, temperature):
                        stream_successful = True
                        yield f"event: chunk\ndata: {json.dumps({'text': chunk})}\n\n"

                elif provider == "openai":
                    c_model = request.cloud_model or "gpt-4o-mini"
                    async for chunk in stream_openai_compatible_cloud(
                        cloud_key, "https://api.openai.com/v1", c_model, system_prompt, effective_user_message, temperature
                    ):
                        stream_successful = True
                        yield f"event: chunk\ndata: {json.dumps({'text': chunk})}\n\n"

                elif provider == "anthropic":
                    c_model = request.cloud_model or "claude-3-5-sonnet-20241022"
                    async for chunk in stream_anthropic_cloud(cloud_key, c_model, system_prompt, effective_user_message, temperature):
                        stream_successful = True
                        yield f"event: chunk\ndata: {json.dumps({'text': chunk})}\n\n"

                elif provider == "groq":
                    c_model = request.cloud_model or "llama-3.3-70b-versatile"
                    async for chunk in stream_openai_compatible_cloud(
                        cloud_key, "https://api.groq.com/openai/v1", c_model, system_prompt, effective_user_message, temperature
                    ):
                        stream_successful = True
                        yield f"event: chunk\ndata: {json.dumps({'text': chunk})}\n\n"

                elif provider == "deepseek":
                    c_model = request.cloud_model or "deepseek-chat"
                    async for chunk in stream_openai_compatible_cloud(
                        cloud_key, "https://api.deepseek.com", c_model, system_prompt, effective_user_message, temperature
                    ):
                        stream_successful = True
                        yield f"event: chunk\ndata: {json.dumps({'text': chunk})}\n\n"

                elif provider == "openrouter":
                    c_model = request.cloud_model or "google/gemini-2.0-flash-001"
                    async for chunk in stream_openai_compatible_cloud(
                        cloud_key, "https://openrouter.ai/api/v1", c_model, system_prompt, effective_user_message, temperature
                    ):
                        stream_successful = True
                        yield f"event: chunk\ndata: {json.dumps({'text': chunk})}\n\n"

                if stream_successful:
                    yield f"event: citations\ndata: {json.dumps({'sources': citations})}\n\n"
                    yield f"event: done\ndata: {{}}\n\n"
                    return
            except Exception as e:
                # If cloud fails, gracefully fall back
                pass

        # Option B: Local Ollama Model via LangChain LCEL Chain
        if not stream_successful:
            try:
                rag_chain = CurriculumRAGChain(
                    subject_id=safe_subject_id,
                    model_name=active_model,
                    temperature=temperature
                )
                marks_ctx = request.parameters.marks_context if request.parameters else None
                async for chunk in rag_chain.astream_rag(
                    question=effective_user_message,
                    unit_id=request.unit_id,
                    marks_context=marks_ctx,
                    retrieved_chunks=retrieved_chunks
                ):
                    stream_successful = True
                    yield f"event: chunk\ndata: {json.dumps({'text': chunk})}\n\n"

                if stream_successful:
                    yield f"event: citations\ndata: {json.dumps({'sources': citations})}\n\n"
                    yield f"event: done\ndata: {{}}\n\n"
                    return
            except Exception:
                stream_successful = False

            # Direct fallback if LangChain LCEL had an issue
            if not stream_successful:
                prompt_payload = {
                    "model": active_model,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": effective_user_message}
                    ],
                    "stream": True,
                    "options": {
                        "temperature": temperature
                    }
                }
                try:
                    async with httpx.AsyncClient(timeout=120.0) as client:
                        async with client.stream(
                            "POST",
                            f"{settings.OLLAMA_BASE_URL}/api/chat",
                            json=prompt_payload
                        ) as response:
                            if response.status_code == 200:
                                stream_successful = True
                                async for line in response.aiter_lines():
                                    if line:
                                        try:
                                            data = json.loads(line)
                                            msg_chunk = data.get("message", {}).get("content", "")
                                            if msg_chunk:
                                                yield f"event: chunk\ndata: {json.dumps({'text': msg_chunk})}\n\n"
                                            if data.get("done", False):
                                                yield f"event: citations\ndata: {json.dumps({'sources': citations})}\n\n"
                                                yield f"event: done\ndata: {{}}\n\n"
                                        except Exception:
                                            pass
                except Exception:
                    stream_successful = False

        # Option C: No AI inference provider available (do not fabricate an answer)
        if not stream_successful:
            err_msg = (
                "No AI model is currently reachable (neither local Ollama nor a configured Cloud AI API key). "
                "Start Ollama locally or add a valid Cloud AI key in AI Model Settings to generate answers."
            )
            if retrieved_chunks:
                err_msg += "\n\nRetrieved syllabus excerpts:\n"
                for idx, chk in enumerate(retrieved_chunks[:3], 1):
                    p = chk.get("page_number", 1)
                    snippet = str(chk.get("text_content", ""))[:220]
                    err_msg += f"\n> **[Excerpt {idx} | Page {p}]** {snippet}\n"

            yield f"event: chunk\ndata: {json.dumps({'text': err_msg})}\n\n"
            yield f"event: citations\ndata: {json.dumps({'sources': citations})}\n\n"
            yield f"event: done\ndata: {{}}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")

