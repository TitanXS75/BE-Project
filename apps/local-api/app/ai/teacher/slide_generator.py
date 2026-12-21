"""PowerPoint Presentation (.pptx) Generator for Lecture Slides."""

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional
from pptx import Presentation
from pptx.util import Inches
from app.config import settings
from app.rag.retrieval.retriever import HybridRetriever
from app.ai.llm_client import generate_json_completion


class LectureSlideGenerator:
    def __init__(self, subject_id: str):
        self.subject_id = subject_id
        self.subject_dir = settings.SUBJECTS_DIR / subject_id
        self.output_dir = self.subject_dir / "generated_materials"
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.retriever = HybridRetriever(subject_id=subject_id)

    def _get_subject_name(self) -> str:
        manifest_path = self.subject_dir / "manifest.json"
        if manifest_path.exists():
            try:
                data = json.loads(manifest_path.read_text(encoding="utf-8"))
                if data.get("subject_name"):
                    return str(data["subject_name"])
            except Exception:
                pass
        return self.subject_id.replace("-", " ").title()

    @staticmethod
    def _chunk_to_bullets(text: str, max_bullets: int = 3) -> List[str]:
        clean = re.sub(r"\s+", " ", (text or "").strip())
        if not clean:
            return []
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", clean) if len(s.strip()) > 20]
        if not sentences:
            return [clean[:180]]
        return [s[:180] + ("..." if len(s) > 180 else "") for s in sentences[:max_bullets]]

    async def generate_presentation(
        self,
        topic: str,
        unit_title: str = "Unit 1: Core Foundations",
        target_slides: int = 5,
        cloud_api_key: Optional[str] = None,
        cloud_provider: Optional[str] = "gemini",
        cloud_model: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Generates and writes a real .pptx presentation file using curriculum knowledge."""
        slide_count = max(2, min(int(target_slides or 5), 20))
        subject_name = self._get_subject_name()

        retrieved: List[Dict[str, Any]] = []
        try:
            retrieved = await self.retriever.retrieve(query=topic, limit=max(slide_count, 4))
        except Exception:
            retrieved = []

        context_blocks = [
            f"[Excerpt {i} | Page {r.get('page_number', 1)}]: {str(r.get('text_content', ''))[:500]}"
            for i, r in enumerate(retrieved[:6], 1)
        ]
        context_str = "\n".join(context_blocks) if context_blocks else f"Course: {subject_name} | Unit: {unit_title}"

        prompt = (
            f"Create a structured lecture slide deck outline of exactly {slide_count} slides.\n"
            f"Subject: {subject_name}\n"
            f"Unit: {unit_title}\n"
            f"Lecture Topic: {topic}\n\n"
            f"GROUNDED SYLLABUS CONTEXT:\n{context_str}\n\n"
            "Slide 1 must be type='title' with title and subtitle. Slides 2..N must be type='content' with title and 3-5 concise bullets.\n"
            "Return STRICT JSON:\n"
            "{\n"
            '  "slides": [\n'
            '    {"type": "title", "title": "<deck title>", "subtitle": "<subject & unit>"},\n'
            '    {"type": "content", "title": "<slide title>", "bullets": ["<b1>", "<b2>", "<b3>"]}\n'
            "  ]\n"
            "}"
        )

        llm_res = await generate_json_completion(
            prompt=prompt,
            system_prompt="You are a university curriculum slide deck author. Output valid JSON only.",
            cloud_api_key=cloud_api_key,
            cloud_provider=cloud_provider,
            cloud_model=cloud_model,
            temperature=0.35,
        )

        slides_data: List[Dict[str, Any]] = []
        generation_mode = "fallback_grounded"
        if llm_res and isinstance(llm_res.get("slides"), list):
            for idx, raw_slide in enumerate(llm_res["slides"][:slide_count]):
                if not isinstance(raw_slide, dict):
                    continue
                if idx == 0 or raw_slide.get("type") == "title":
                    slides_data.append({
                        "title": str(raw_slide.get("title") or topic),
                        "subtitle": str(raw_slide.get("subtitle") or f"{subject_name} - {unit_title}"),
                        "type": "title",
                    })
                else:
                    bullets = raw_slide.get("bullets")
                    if isinstance(bullets, list):
                        clean_bullets = [str(b).strip() for b in bullets if str(b).strip()][:6]
                    else:
                        clean_bullets = []
                    if clean_bullets:
                        slides_data.append({
                            "title": str(raw_slide.get("title") or f"Slide {idx + 1}: {topic}"),
                            "bullets": clean_bullets,
                            "type": "content",
                        })
            if len(slides_data) >= 2:
                generation_mode = "llm_grounded"
            else:
                slides_data = []

        if not slides_data:
            if not retrieved:
                raise RuntimeError(
                    "No AI model is reachable and no indexed syllabus chunks exist for this topic. "
                    "Upload course documents or start Ollama / configure a Cloud AI API key."
                )
            slides_data = [
                {
                    "title": topic,
                    "subtitle": f"{subject_name} - {unit_title}",
                    "type": "title",
                }
            ]
            for idx, chunk in enumerate(retrieved[: slide_count - 1], 1):
                bullets = self._chunk_to_bullets(chunk.get("text_content", ""), max_bullets=4)
                if bullets:
                    slides_data.append({
                        "title": f"{idx}. {topic} (Page {chunk.get('page_number', 1)})",
                        "bullets": bullets,
                        "type": "content",
                    })
            generation_mode = "chunk_extract"

        # Build PPTX via python-pptx
        prs = Presentation()
        prs.slide_width = Inches(13.333)
        prs.slide_height = Inches(7.5)

        for s_info in slides_data:
            if s_info["type"] == "title":
                slide = prs.slides.add_slide(prs.slide_layouts[0])
                slide.shapes.title.text = s_info["title"]
                slide.placeholders[1].text = s_info.get("subtitle", "")
            else:
                slide = prs.slides.add_slide(prs.slide_layouts[1])
                slide.shapes.title.text = s_info["title"]
                tf = slide.shapes.placeholders[1].text_frame
                tf.word_wrap = True
                bullets = s_info.get("bullets", [])
                if bullets:
                    tf.text = bullets[0]
                    for b in bullets[1:]:
                        p = tf.add_paragraph()
                        p.text = b
                        p.level = 0

        clean_slug = "".join(c if c.isalnum() else "_" for c in topic).strip("_") or "Lecture"
        filename = f"{clean_slug}_Lecture_Slides.pptx"
        output_file = self.output_dir / filename
        prs.save(str(output_file))

        return {
            "status": "generated",
            "topic": topic,
            "subject_name": subject_name,
            "generation_mode": generation_mode,
            "filename": filename,
            "file_path": str(output_file),
            "size_bytes": output_file.stat().st_size,
            "slides_count": len(slides_data),
            "slides": slides_data,
        }
