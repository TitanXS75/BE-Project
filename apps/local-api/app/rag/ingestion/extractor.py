"""Document Text Extractor for PDF, DOCX, PPTX, TXT, and Markdown files."""

from pathlib import Path
from typing import List, Dict, Any
import pypdf
import docx
from pptx import Presentation


class DocumentExtractor:
    @staticmethod
    def extract_text_from_file(file_path: Path) -> List[Dict[str, Any]]:
        """Extracts text page-by-page from a file.
        Returns a list of dicts: [{'page_number': 1, 'text': '...'}]
        """
        ext = file_path.suffix.lower()
        
        if ext == ".pdf":
            return DocumentExtractor._extract_from_pdf(file_path)
        elif ext == ".docx":
            return DocumentExtractor._extract_from_docx(file_path)
        elif ext == ".pptx":
            return DocumentExtractor._extract_from_pptx(file_path)
        elif ext in [".txt", ".md", ".markdown"]:
            return DocumentExtractor._extract_from_text(file_path)
        else:
            # Fallback to plain text read
            return DocumentExtractor._extract_from_text(file_path)

    @staticmethod
    def _extract_from_docx(file_path: Path) -> List[Dict[str, Any]]:
        try:
            doc = docx.Document(str(file_path))
            parts: List[str] = []
            for para in doc.paragraphs:
                if para.text and para.text.strip():
                    parts.append(para.text)
            for table in doc.tables:
                for row in table.rows:
                    row_cells = [cell.text.strip() for cell in row.cells if cell.text and cell.text.strip()]
                    if row_cells:
                        parts.append(" | ".join(row_cells))
            clean_text = DocumentExtractor._clean_text("\n".join(parts))
            return [{"page_number": 1, "text": clean_text}] if clean_text else []
        except Exception as e:
            raise ValueError(f"Failed to extract DOCX text from {file_path.name}: {str(e)}")

    @staticmethod
    def _extract_from_pptx(file_path: Path) -> List[Dict[str, Any]]:
        slides: List[Dict[str, Any]] = []
        try:
            prs = Presentation(str(file_path))
            for idx, slide in enumerate(prs.slides, 1):
                slide_parts: List[str] = []
                for shape in slide.shapes:
                    if getattr(shape, "has_text_frame", False) and shape.text_frame:
                        for para in shape.text_frame.paragraphs:
                            if para.text and para.text.strip():
                                slide_parts.append(para.text)
                    if getattr(shape, "has_table", False) and shape.table:
                        for row in shape.table.rows:
                            row_cells = [cell.text.strip() for cell in row.cells if cell.text and cell.text.strip()]
                            if row_cells:
                                slide_parts.append(" | ".join(row_cells))
                if getattr(slide, "has_notes_slide", False) and slide.notes_slide and slide.notes_slide.notes_text_frame:
                    notes_text = slide.notes_slide.notes_text_frame.text
                    if notes_text and notes_text.strip():
                        slide_parts.append(notes_text)
                clean_text = DocumentExtractor._clean_text("\n".join(slide_parts))
                if clean_text:
                    slides.append({
                        "page_number": idx,
                        "text": clean_text
                    })
        except Exception as e:
            raise ValueError(f"Failed to extract PPTX text from {file_path.name}: {str(e)}")
        return slides

    @staticmethod
    def _extract_from_pdf(file_path: Path) -> List[Dict[str, Any]]:
        pages = []
        try:
            reader = pypdf.PdfReader(str(file_path))
            for idx, page in enumerate(reader.pages, 1):
                raw_text = page.extract_text() or ""
                clean_text = DocumentExtractor._clean_text(raw_text)
                if clean_text:
                    pages.append({
                        "page_number": idx,
                        "text": clean_text
                    })
        except Exception as e:
            raise ValueError(f"Failed to extract PDF text from {file_path.name}: {str(e)}")
        return pages

    @staticmethod
    def _extract_from_text(file_path: Path) -> List[Dict[str, Any]]:
        try:
            with open(file_path, "r", encoding="utf-8", errors="replace") as f:
                content = f.read()
            clean = DocumentExtractor._clean_text(content)
            return [{"page_number": 1, "text": clean}] if clean else []
        except Exception as e:
            raise ValueError(f"Failed to read text file {file_path.name}: {str(e)}")

    @staticmethod
    def _clean_text(text: str) -> str:
        """Removes excessive whitespace and null bytes."""
        text = text.replace("\x00", "")
        lines = [line.strip() for line in text.splitlines()]
        clean_lines = [l for l in lines if l]
        return "\n".join(clean_lines)
