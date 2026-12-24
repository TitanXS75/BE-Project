from fastapi import APIRouter, HTTPException, Depends
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import Optional, List, Dict
from pathlib import Path
from app.config import settings
from app.api.deps import require_session_for_mutation
from app.ai.teacher.exam_builder import ExamPaperBuilder
from app.ai.teacher.pyq_analyzer import PYQTrendAnalyzer
from app.ai.teacher.slide_generator import LectureSlideGenerator
from app.ai.llm_client import generate_json_completion
from app.rag.packaging.packager import validate_package_id

router = APIRouter()


class QuestionPaperRequest(BaseModel):
    subject_id: str
    exam_title: str = "Final Examination"
    total_marks: int = 100
    duration_minutes: int = 180
    blooms_distribution: Optional[Dict[str, int]] = {
        "Remember": 20,
        "Understand": 30,
        "Apply": 30,
        "Analyze": 20
    }
    units_included: Optional[List[str]] = None
    cloud_api_key: Optional[str] = None
    cloud_provider: Optional[str] = "gemini"
    cloud_model: Optional[str] = None


class LectureSlidesRequest(BaseModel):
    subject_id: str
    unit_title: str = "Unit 3: Core Foundations"
    topic: str
    target_slides_count: int = 5
    cloud_api_key: Optional[str] = None
    cloud_provider: Optional[str] = "gemini"
    cloud_model: Optional[str] = None


class DocumentAnalysisRequest(BaseModel):
    subject_id: str
    document_name: str
    document_text: str
    cloud_api_key: Optional[str] = None
    cloud_provider: Optional[str] = "gemini"
    cloud_model: Optional[str] = None


@router.post("/question-papers", summary="Generate a balanced examination question paper", dependencies=[Depends(require_session_for_mutation)])
async def generate_question_paper(payload: QuestionPaperRequest):
    """Generates a complete exam question paper mapped to syllabus units and Bloom's taxonomy."""
    try:
        safe_subject_id = validate_package_id(payload.subject_id)
        builder = ExamPaperBuilder(subject_id=safe_subject_id)
        result = await builder.generate_exam_paper(
            exam_title=payload.exam_title,
            total_marks=payload.total_marks,
            duration_minutes=payload.duration_minutes,
            units_included=payload.units_included,
            blooms_weights=payload.blooms_distribution
        )
        return result
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate exam paper: {str(e)}")


@router.post("/presentations", summary="Generate lecture presentation (.pptx file)", dependencies=[Depends(require_session_for_mutation)])
async def generate_presentation_outline(payload: LectureSlidesRequest):
    """Generates structured presentation and exports a real .pptx PowerPoint file."""
    try:
        safe_subject_id = validate_package_id(payload.subject_id)
        gen = LectureSlideGenerator(subject_id=safe_subject_id)
        result = await gen.generate_presentation(
            topic=payload.topic,
            unit_title=payload.unit_title,
            target_slides=payload.target_slides_count,
            cloud_api_key=payload.cloud_api_key,
            cloud_provider=payload.cloud_provider,
            cloud_model=payload.cloud_model
        )
        return result
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate lecture presentation: {str(e)}")


@router.post("/analyze-document", summary="Read and understand curriculum documents with AI", dependencies=[Depends(require_session_for_mutation)])
async def analyze_curriculum_document(payload: DocumentAnalysisRequest):
    """Uses Cloud AI or local Ollama to read, extract key concepts, and summarize curriculum materials."""
    try:
        safe_subject_id = validate_package_id(payload.subject_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    text = payload.document_text.strip()
    subject_name = safe_subject_id.replace("-", " ").title()
    prompt = (
        f"You are an expert curriculum analysis AI for {subject_name}.\n"
        f"Analyze this document: '{payload.document_name}'.\n"
        f"Document content:\n{text[:6000]}\n\n"
        "Provide a JSON response strictly adhering to:\n"
        "{\n"
        '  "summary": "<2-sentence concise summary>",\n'
        '  "key_topics": ["<topic 1>", "<topic 2>", "<topic 3>"],\n'
        '  "suggested_units": ["<unit mapping 1>", "<unit mapping 2>"],\n'
        '  "learning_outcomes": ["<outcome 1>", "<outcome 2>"],\n'
        '  "estimated_chunks": <integer>\n'
        "}"
    )

    llm_data = await generate_json_completion(
        prompt=prompt,
        system_prompt="You are a syllabus document analyzer. Return strict JSON only.",
        cloud_api_key=payload.cloud_api_key,
        cloud_provider=payload.cloud_provider,
        cloud_model=payload.cloud_model,
        temperature=0.2
    )
    if llm_data and "summary" in llm_data:
        return llm_data

    raise HTTPException(
        status_code=503,
        detail="No AI model is reachable (local Ollama or Cloud AI API key required) to analyze this document."
    )


@router.get("/pyq-trends/{subject_id}", summary="Analyze topic recurrence and predicted questions")
async def get_pyq_trends(subject_id: str):
    """Returns frequency analysis of recurring questions and high-yield chapters."""
    try:
        safe_subject_id = validate_package_id(subject_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    try:
        analyzer = PYQTrendAnalyzer(subject_id=safe_subject_id)
        result = await analyzer.analyze_trends()
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to analyze PYQ trends: {str(e)}")


@router.get("/download-material/{subject_id}/{filename}", summary="Download generated teacher material (.docx, .pptx)")
async def download_teacher_material(subject_id: str, filename: str):
    """Securely streams generated material file (.docx, .pptx) for a subject."""
    if ".." in filename or "/" in filename or "\\" in filename or "\x00" in filename:
        raise HTTPException(status_code=400, detail="Invalid filename format.")

    try:
        safe_subject_id = validate_package_id(subject_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    subject_dir = settings.SUBJECTS_DIR / safe_subject_id
    materials_dir = (subject_dir / "generated_materials").resolve()
    target_file = (materials_dir / filename).resolve()
    try:
        target_file.relative_to(materials_dir)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid filename path.")

    if not target_file.exists() or not target_file.is_file():
        raise HTTPException(status_code=404, detail=f"Material file '{filename}' not found.")

    suffix = target_file.suffix.lower()
    if suffix == ".docx":
        media_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    elif suffix == ".pptx":
        media_type = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    elif suffix == ".pdf":
        media_type = "application/pdf"
    else:
        media_type = "application/octet-stream"

    return FileResponse(
        path=str(target_file),
        media_type=media_type,
        filename=filename
    )
