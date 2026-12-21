"""Adaptive Practice Quiz Generator and Grader grounded in subject curriculum and LLMs."""

import json
import re
import uuid
from typing import Any, Dict, List, Optional
import aiosqlite
from app.config import settings
from app.db.repository import SubjectRepository
from app.rag.retrieval.retriever import HybridRetriever
from app.ai.llm_client import generate_json_completion

IDX_TO_LETTER = {0: "A", 1: "B", 2: "C", 3: "D"}
LETTER_TO_IDX = {"A": 0, "B": 1, "C": 2, "D": 3}
BLOOM_CYCLE = ["Remember", "Understand", "Apply", "Analyze"]


class QuizGenerator:
    def __init__(self, subject_id: str):
        self.subject_id = subject_id
        self.subject_dir = settings.SUBJECTS_DIR / subject_id
        self.db_path = self.subject_dir / "subject.db"
        self.retriever = HybridRetriever(subject_id=subject_id)

    async def _load_subject_context(self, unit_id: Optional[str] = None) -> Dict[str, Any]:
        subject_name = self.subject_id.replace("-", " ").title()
        manifest_path = self.subject_dir / "manifest.json"
        if manifest_path.exists():
            try:
                data = json.loads(manifest_path.read_text(encoding="utf-8"))
                subject_name = data.get("subject_name") or subject_name
            except Exception:
                pass

        units: List[Dict[str, Any]] = []
        chapters: List[Dict[str, Any]] = []
        if self.db_path.exists():
            try:
                async with aiosqlite.connect(self.db_path) as db:
                    repo = SubjectRepository(db)
                    units = await repo.list_units()
                    chapters = await repo.list_chapters()
            except Exception:
                pass

        selected_unit_title = unit_id or (units[0]["title"] if units else f"{subject_name} Fundamentals")
        if unit_id and units:
            for u in units:
                if u.get("id") == unit_id or u.get("title") == unit_id:
                    selected_unit_title = u.get("title", unit_id)
                    break

        return {
            "subject_name": subject_name,
            "units": units,
            "chapters": chapters,
            "selected_unit_title": selected_unit_title,
        }

    def _normalize_question(
        self,
        raw: Dict[str, Any],
        quiz_id: str,
        idx: int,
        default_unit: str,
        default_difficulty: str,
        default_source: str,
        default_page: int,
    ) -> Optional[Dict[str, Any]]:
        question_text = str(raw.get("question") or "").strip()
        options = raw.get("options")
        if isinstance(options, dict):
            options = [str(options.get(k, "")).strip() for k in ("A", "B", "C", "D") if options.get(k) is not None]
        elif isinstance(options, list):
            options = [str(o).strip() for o in options if str(o).strip()]
        else:
            return None

        if not question_text or len(options) < 2:
            return None
        while len(options) < 4:
            options.append(f"None of the other options for item {len(options) + 1}")
        options = options[:4]

        correct_raw = raw.get("correct")
        correct_opt_raw = str(raw.get("correct_option") or "").strip().upper()
        if isinstance(correct_raw, int) and 0 <= correct_raw < 4:
            correct_idx = correct_raw
        elif correct_opt_raw in LETTER_TO_IDX:
            correct_idx = LETTER_TO_IDX[correct_opt_raw]
        else:
            correct_idx = 0

        return {
            "id": f"{quiz_id}_q{idx}",
            "question": question_text,
            "options": options,
            "correct": correct_idx,
            "correct_option": IDX_TO_LETTER[correct_idx],
            "difficulty": str(raw.get("difficulty") or default_difficulty).lower(),
            "taxonomy": str(raw.get("taxonomy") or BLOOM_CYCLE[(idx - 1) % len(BLOOM_CYCLE)]),
            "explanation": str(raw.get("explanation") or "Grounded directly in the prescribed syllabus context."),
            "page_reference": raw.get("page_reference") if isinstance(raw.get("page_reference"), int) else default_page,
            "source": str(raw.get("source") or default_source),
            "unit": str(raw.get("unit") or default_unit),
        }

    async def generate_quiz(
        self,
        topic: Optional[str] = None,
        unit_id: Optional[str] = None,
        questions_count: int = 5,
        difficulty: str = "medium",
        cloud_api_key: Optional[str] = None,
        cloud_provider: Optional[str] = "gemini",
        cloud_model: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Generates grounded multiple-choice questions (MCQs) via Cloud AI or local Ollama."""
        count = max(1, min(int(questions_count or 4), 15))
        ctx = await self._load_subject_context(unit_id=unit_id)
        subject_name = ctx["subject_name"]
        unit_title = ctx["selected_unit_title"]

        search_query = topic or unit_title or f"{subject_name} core concepts definitions algorithms"
        retrieved_chunks: List[Dict[str, Any]] = []
        try:
            retrieved_chunks = await self.retriever.retrieve(query=search_query, limit=6, unit_id=unit_id)
        except Exception:
            retrieved_chunks = []

        quiz_id = f"qz_{uuid.uuid4().hex[:8]}"
        default_source = f"{subject_name} Curriculum"
        default_page = retrieved_chunks[0].get("page_number", 1) if retrieved_chunks else 1

        context_lines = []
        for idx, chk in enumerate(retrieved_chunks[:5], 1):
            pnum = chk.get("page_number", 1)
            text = str(chk.get("text_content", ""))[:600]
            context_lines.append(f"[Chunk {idx} | Page {pnum}]: {text}")
        if not context_lines and ctx["units"]:
            for u in ctx["units"][:6]:
                context_lines.append(f"[Unit {u.get('unit_number')}]: {u.get('title')} - {u.get('description') or ''}")
        context_blob = "\n".join(context_lines) if context_lines else f"Course: {subject_name}, Unit: {unit_title}"

        prompt = (
            f"Generate exactly {count} multiple-choice questions (MCQs) strictly grounded in the syllabus context below.\n"
            f"Subject: {subject_name}\n"
            f"Unit: {unit_title}\n"
            f"Topic Focus: {topic or unit_title}\n"
            f"Difficulty: {difficulty}\n\n"
            f"SYLLABUS CONTEXT:\n{context_blob}\n\n"
            "Return STRICT JSON matching this exact structure:\n"
            "{\n"
            '  "questions": [\n'
            "    {\n"
            '      "question": "<clear exam-grade question>",\n'
            '      "options": ["<opt A>", "<opt B>", "<opt C>", "<opt D>"],\n'
            '      "correct": <integer 0-3>,\n'
            '      "difficulty": "<easy|medium|hard>",\n'
            '      "taxonomy": "<Remember|Understand|Apply|Analyze>",\n'
            '      "explanation": "<concise explanation grounded in the context>",\n'
            '      "page_reference": <integer>,\n'
            '      "source": "<document or textbook reference>"\n'
            "    }\n"
            "  ]\n"
            "}"
        )

        llm_result = await generate_json_completion(
            prompt=prompt,
            system_prompt="You are a strict syllabus-bounded academic quiz generator. Output valid JSON only.",
            cloud_api_key=cloud_api_key,
            cloud_provider=cloud_provider,
            cloud_model=cloud_model,
            temperature=0.3,
        )

        selected_questions: List[Dict[str, Any]] = []
        if llm_result and isinstance(llm_result.get("questions"), list):
            for idx, raw_q in enumerate(llm_result["questions"][:count], 1):
                if isinstance(raw_q, dict):
                    norm = self._normalize_question(
                        raw_q,
                        quiz_id=quiz_id,
                        idx=idx,
                        default_unit=unit_title,
                        default_difficulty=difficulty,
                        default_source=default_source,
                        default_page=default_page,
                    )
                    if norm:
                        selected_questions.append(norm)

        if not selected_questions:
            raise RuntimeError(
                "No AI model is reachable (local Ollama or Cloud AI API key required) to generate quiz questions."
            )

        return {
            "quiz_id": quiz_id,
            "subject_id": self.subject_id,
            "topic": topic or unit_title,
            "unit_id": unit_id,
            "difficulty": difficulty,
            "generation_mode": "llm_grounded",
            "total_questions": len(selected_questions),
            "questions": selected_questions,
        }

    @staticmethod
    def grade_quiz(
        questions: List[Dict[str, Any]],
        submitted_answers: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Grades student answers, computes score percentage, and provides diagnostic feedback."""
        total = len(questions)
        correct_count = 0
        feedback_items = []

        for q in questions:
            qid = str(q["id"])
            user_raw = submitted_answers.get(qid, submitted_answers.get(q["id"]))

            if "correct" in q and isinstance(q["correct"], int):
                correct_idx = q["correct"]
                correct_letter = IDX_TO_LETTER.get(correct_idx, "A")
            elif "correct_option" in q and isinstance(q["correct_option"], str):
                correct_letter = q["correct_option"].upper()
                correct_idx = LETTER_TO_IDX.get(correct_letter, 0)
            else:
                correct_idx = 0
                correct_letter = "A"

            is_correct = False
            user_display = "Unanswered"
            if user_raw is not None and user_raw != "":
                if isinstance(user_raw, int):
                    is_correct = (user_raw == correct_idx)
                    user_display = IDX_TO_LETTER.get(user_raw, str(user_raw))
                elif isinstance(user_raw, str):
                    clean_str = user_raw.strip().upper()
                    if clean_str in LETTER_TO_IDX:
                        is_correct = (LETTER_TO_IDX[clean_str] == correct_idx)
                        user_display = clean_str
                    elif clean_str.isdigit():
                        is_correct = (int(clean_str) == correct_idx)
                        user_display = IDX_TO_LETTER.get(int(clean_str), clean_str)
                    else:
                        is_correct = (clean_str == correct_letter)
                        user_display = clean_str

            if is_correct:
                correct_count += 1

            feedback_items.append({
                "question_id": qid,
                "question": q["question"],
                "user_answer": user_display,
                "correct_answer": correct_letter,
                "is_correct": is_correct,
                "explanation": q.get("explanation", ""),
                "page_reference": q.get("page_reference")
            })

        percentage = round((correct_count / total) * 100, 1) if total > 0 else 0.0

        return {
            "total_questions": total,
            "correct_answers": correct_count,
            "score_percentage": percentage,
            "grade": "Mastery" if percentage >= 85 else "Proficient" if percentage >= 70 else "Needs Revision",
            "feedback": feedback_items
        }
