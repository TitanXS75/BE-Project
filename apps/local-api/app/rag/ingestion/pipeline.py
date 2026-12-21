"""End-to-end Document Ingestion and Vectorization Pipeline."""

import json
import aiosqlite
from pathlib import Path
from typing import Dict, Any, Optional
from app.config import settings
from app.db.connection import init_subject_database
import uuid
from app.db.repository import SubjectRepository
from app.rag.ingestion.extractor import DocumentExtractor
from app.rag.ingestion.chunker import SemanticChunker
from app.ai.embeddings import EmbeddingGenerator
from app.rag.vector.lancedb_client import LanceVectorStore


class IngestionPipeline:
    def __init__(
        self,
        subject_id: str,
        embedding_model: Optional[str] = None,
        allow_hash_fallback: Optional[bool] = None,
    ):
        self.subject_id = subject_id
        self.subject_dir = settings.SUBJECTS_DIR / subject_id
        self.subject_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = self.subject_dir / "subject.db"
        self.vector_dir = self.subject_dir / "vectors"
        self.chunker = SemanticChunker(chunk_size=700, chunk_overlap=120)
        self.embedder = EmbeddingGenerator(
            model_name=embedding_model,
            allow_hash_fallback=allow_hash_fallback,
        )

    async def process_document(
        self,
        file_path: Path,
        doc_type: str,
        unit_id: Optional[str] = None,
        chapter_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """Runs end-to-end ingestion: Extraction -> Chunking -> SQLite & FTS5 Indexing -> Embedding -> LanceDB."""
        if not self.db_path.exists():
            await init_subject_database(self.db_path)

        # 1. Extract text page-by-page
        pages = DocumentExtractor.extract_text_from_file(file_path)
        if not pages:
            raise ValueError(f"No readable text could be extracted from {file_path.name}")

        # 2. Chunk and generate embeddings BEFORE mutating SQLite so unreachable Ollama fails cleanly
        doc_id = f"doc_{uuid.uuid4().hex[:8]}"
        preview_chunks = self.chunker.chunk_pages(
            pages=pages,
            document_id=doc_id,
            unit_id=None,
            chapter_id=chapter_id,
        )

        embeddings = []
        for chk in preview_chunks:
            embeddings.append(await self.embedder.generate_embedding(chk["text_content"]))

        async with aiosqlite.connect(self.db_path) as db:
            db.row_factory = aiosqlite.Row
            repo = SubjectRepository(db)

            # 3. Verify and resolve unit_id if provided to maintain database integrity
            resolved_unit_id: Optional[str] = None
            if unit_id:
                clean_u = unit_id.strip()
                # Exact match by id
                async with db.execute("SELECT id FROM units WHERE id = ?", (clean_u,)) as cur:
                    row = await cur.fetchone()
                    if row:
                        resolved_unit_id = row["id"]

                # Match by title
                if not resolved_unit_id:
                    async with db.execute(
                        "SELECT id FROM units WHERE title LIKE ? ORDER BY unit_number ASC LIMIT 1",
                        (f"%{clean_u}%",)
                    ) as cur:
                        row = await cur.fetchone()
                        if row:
                            resolved_unit_id = row["id"]

                # Match by unit number (e.g. '1' or 'Unit 2')
                if not resolved_unit_id:
                    import re
                    num_match = re.search(r"\b(\d+)\b", clean_u)
                    if num_match:
                        u_num = int(num_match.group(1))
                        async with db.execute("SELECT id FROM units WHERE unit_number = ?", (u_num,)) as cur:
                            row = await cur.fetchone()
                            if row:
                                resolved_unit_id = row["id"]
                            else:
                                clean_title = clean_u.replace(f"Unit {u_num}", "").strip(" :-") or "General Syllabus Concepts"
                                resolved_unit_id = await repo.create_unit(
                                    unit_number=u_num,
                                    title=f"Unit {u_num}: {clean_title}"
                                )

            # 4. Register Document in SQLite
            await repo.insert_document(
                filename=file_path.name,
                doc_type=doc_type,
                file_size_bytes=file_path.stat().st_size,
                unit_id=resolved_unit_id,
                doc_id=doc_id,
            )

            # 5. Assign resolved unit_id and insert chunks into SQLite and FTS5
            chunks = []
            for idx, chk in enumerate(preview_chunks):
                chk_id = chk.get("id") or f"chk_{doc_id}_{chk.get('chunk_index', idx)}"
                chunks.append({
                    **chk,
                    "id": chk_id,
                    "unit_id": resolved_unit_id,
                })

            await repo.insert_chunks(chunks)

            # Update document chunk count consistently
            await db.execute("UPDATE documents SET chunk_count = ? WHERE id = ?", (len(chunks), doc_id))
            await db.commit()

        # 6. Index pre-computed vectors in LanceDB
        vector_records = [
            {
                "id": chk["id"],
                "document_id": doc_id,
                "unit_id": resolved_unit_id or "",
                "chapter_id": chapter_id or "",
                "text": chk["text_content"],
                "page_number": chk.get("page_number", 1),
                "vector": emb,
            }
            for chk, emb in zip(chunks, embeddings)
        ]

        store = LanceVectorStore(self.vector_dir, dimension=self.embedder.dimension)
        vectors_added = store.add_vectors(vector_records)

        provider = self.embedder.provider_summary
        manifest_path = self.subject_dir / "manifest.json"
        if manifest_path.exists():
            try:
                manifest_data = json.loads(manifest_path.read_text(encoding="utf-8"))
                manifest_data["embedding_model"] = self.embedder.model_name
                manifest_data["embedding_provider"] = provider
                manifest_data["embedding_dimension"] = self.embedder.dimension
                manifest_path.write_text(json.dumps(manifest_data, indent=2), encoding="utf-8")
            except Exception:
                pass

        warning = None
        if self.embedder.used_fallback:
            warning = (
                f"Ollama model '{self.embedder.model_name}' was unreachable; "
                "chunks were indexed with deterministic hash-fallback vectors."
            )

        return {
            "status": "completed",
            "document_id": doc_id,
            "filename": file_path.name,
            "unit_id": resolved_unit_id,
            "pages_extracted": len(pages),
            "chunks_created": len(chunks),
            "vectors_indexed": vectors_added,
            "embedding_model": self.embedder.model_name,
            "embedding_provider": provider,
            "embedding_warning": warning,
        }
