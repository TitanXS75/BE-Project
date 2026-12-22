from fastapi import APIRouter, UploadFile, File, HTTPException, Depends
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import Optional, List
import shutil
import uuid
import aiosqlite
from pathlib import Path
from app.config import settings
from app.api.deps import require_session_for_mutation
from app.rag.packaging.manifest import SubjectManifest
from app.rag.packaging.packager import SubjectPackager, validate_package_id
from app.db.connection import init_subject_database
from app.db.repository import SubjectRepository

router = APIRouter()


class CreateSubjectRequest(BaseModel):
    package_id: str
    subject_name: str
    academic_year: Optional[str] = ""
    teacher_name: Optional[str] = ""
    institution_name: Optional[str] = None
    units: Optional[List[str]] = None


@router.get("/active", summary="List all currently imported subjects")
async def list_active_subjects():
    """Returns list of active subject workspaces discovered in the sandbox."""
    subjects = []
    if settings.SUBJECTS_DIR.exists():
        for subject_dir in settings.SUBJECTS_DIR.iterdir():
            if subject_dir.is_dir():
                manifest_path = subject_dir / "manifest.json"
                if manifest_path.exists():
                    try:
                        with open(manifest_path, "r", encoding="utf-8") as f:
                            manifest_data = SubjectManifest.model_validate_json(f.read())
                            manifest_dict = manifest_data.model_dump()
                            manifest_dict["local_path"] = str(subject_dir)
                            subjects.append(manifest_dict)
                    except Exception:
                        subjects.append({
                            "package_id": subject_dir.name,
                            "subject_name": subject_dir.name.replace("-", " ").title(),
                            "local_path": str(subject_dir)
                        })
    return {"subjects": subjects, "total": len(subjects)}


@router.post("/create", summary="Create a new subject workspace (Teacher Mode)", dependencies=[Depends(require_session_for_mutation)])
async def create_subject_workspace(payload: CreateSubjectRequest):
    """Initializes a new subject workspace with SQLite schema and manifest."""
    try:
        safe_id = validate_package_id(payload.package_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    subject_dir = settings.SUBJECTS_DIR / safe_id
    if subject_dir.exists():
        raise HTTPException(status_code=400, detail="Subject workspace already exists.")

    subject_dir.mkdir(parents=True, exist_ok=True)
    db_path = subject_dir / "subject.db"
    await init_subject_database(db_path)

    # Populate initial units if provided
    async with aiosqlite.connect(db_path) as db:
        repo = SubjectRepository(db)
        if payload.units:
            for idx, unit_title in enumerate(payload.units, 1):
                await repo.create_unit(unit_number=idx, title=unit_title)

    # Create initial manifest.json
    manifest = SubjectManifest(
        package_id=safe_id,
        subject_name=payload.subject_name,
        academic_year=(payload.academic_year or "").strip(),
        teacher_name=(payload.teacher_name or "").strip(),
        institution_name=(payload.institution_name or "").strip() or None
    )
    manifest_path = subject_dir / "manifest.json"
    with open(manifest_path, "w", encoding="utf-8") as f:
        f.write(manifest.model_dump_json(indent=2))

    return {
        "status": "created",
        "package_id": safe_id,
        "manifest": manifest.model_dump(),
        "path": str(subject_dir)
    }


@router.get("/{package_id}/curriculum", summary="Get curriculum tree (units, chapters, documents)")
async def get_curriculum(package_id: str):
    """Fetches the full curriculum hierarchy from subject.db."""
    try:
        safe_id = validate_package_id(package_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    subject_dir = settings.SUBJECTS_DIR / safe_id
    if not subject_dir.exists():
        # Check by slug or normalized name
        for d in settings.SUBJECTS_DIR.iterdir():
            if d.is_dir() and (
                d.name.lower() == safe_id.lower() or
                d.name.lower().replace(" ", "-") == safe_id.lower() or
                d.name.lower().replace("-", " ") == safe_id.lower()
            ):
                subject_dir = d
                break

    db_path = subject_dir / "subject.db" if subject_dir else None

    if not db_path or not db_path.exists():
        raise HTTPException(status_code=404, detail=f"Subject database for '{package_id}' not found.")

    async with aiosqlite.connect(db_path) as db:
        db.row_factory = aiosqlite.Row
        repo = SubjectRepository(db)
        units = await repo.list_units()
        chapters = await repo.list_chapters()
        documents = await repo.list_documents()

        # Query chunk counts per unit if chunks table exists
        chunk_counts: dict = {}
        try:
            async with db.execute("SELECT unit_id, COUNT(*) as c FROM chunks WHERE unit_id IS NOT NULL GROUP BY unit_id") as cursor:
                rows = await cursor.fetchall()
                for r in rows:
                    chunk_counts[r["unit_id"]] = r["c"]
        except Exception:
            pass

    # Nest chapters under units and include chunk count
    units_map = {}
    for u in units:
        uid = u["id"]
        cnt = chunk_counts.get(uid, 0)
        units_map[uid] = {
            **u,
            "chunks": cnt,
            "chapters": []
        }

    for ch in chapters:
        if ch["unit_id"] in units_map:
            units_map[ch["unit_id"]]["chapters"].append(ch)

    return {
        "package_id": subject_dir.name,
        "units": list(units_map.values()),
        "documents": documents
    }


@router.get("/inspect/{package_id}", summary="Deep inspect .rssh package internals")
async def inspect_package(package_id: str):
    """Returns comprehensive inspection of manifest, SQLite schema, vector index, and archive structure."""
    try:
        safe_id = validate_package_id(package_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    subject_dir = settings.SUBJECTS_DIR / safe_id
    if not subject_dir.exists():
        # Check by slug
        for d in settings.SUBJECTS_DIR.iterdir():
            if d.is_dir() and (d.name.lower() == safe_id.lower() or d.name.lower().replace(" ", "-") == safe_id.lower()):
                subject_dir = d
                break

    if not subject_dir.exists():
        raise HTTPException(status_code=404, detail=f"Subject package '{package_id}' not found.")

    manifest_path = subject_dir / "manifest.json"
    manifest_data = {}
    if manifest_path.exists():
        try:
            with open(manifest_path, "r", encoding="utf-8") as f:
                manifest_data = SubjectManifest.model_validate_json(f.read()).model_dump()
        except Exception:
            pass

    # Read SQLite metadata
    db_path = subject_dir / "subject.db"
    units_list = []
    chapters_list = []
    documents_list = []
    total_chunks = 0
    pyqs_list = []

    if db_path.exists():
        async with aiosqlite.connect(db_path) as db:
            db.row_factory = aiosqlite.Row
            repo = SubjectRepository(db)
            units_list = await repo.list_units()
            chapters_list = await repo.list_chapters()
            documents_list = await repo.list_documents()

            async with db.execute("SELECT COUNT(*) as c FROM chunks") as cur:
                row = await cur.fetchone()
                if row:
                    total_chunks = row["c"]

            async with db.execute("SELECT id, year, exam_term, marks, unit_id, frequency_score, SUBSTR(question_text, 1, 80) as preview FROM pyq_questions LIMIT 10") as cur:
                rows = await cur.fetchall()
                pyqs_list = [dict(r) for r in rows]

    # Inspect vector storage
    vectors_dir = subject_dir / "vectors"
    vectors_exist = vectors_dir.exists()
    vectors_size_bytes = 0
    vectors_indexed_count = 0
    if vectors_exist:
        vectors_size_bytes = sum(f.stat().st_size for f in vectors_dir.glob("**/*") if f.is_file())
        try:
            from app.rag.vector.lancedb_client import LanceVectorStore
            store = LanceVectorStore(vectors_dir)
            vectors_indexed_count = store.count()
        except Exception:
            vectors_indexed_count = 0

    # Build archive tree representation
    archive_tree = []
    total_package_size = 0
    for p in sorted(subject_dir.rglob("*")):
        if p.is_file():
            size = p.stat().st_size
            total_package_size += size
            rel_path = str(p.relative_to(subject_dir)).replace("\\", "/")
            archive_tree.append({
                "path": rel_path,
                "size_bytes": size,
                "type": "database" if p.suffix == ".db" else ("json" if p.suffix == ".json" else ("vector" if "vector" in rel_path else "file"))
            })

    return {
        "package_id": package_id,
        "subject_name": manifest_data.get("subject_name", package_id.replace("-", " ").title()),
        "academic_year": manifest_data.get("academic_year", ""),
        "author": manifest_data.get("teacher_name", ""),
        "package_file": f"{subject_dir.name}.rssh",
        "total_size_bytes": total_package_size,
        "manifest": manifest_data,
        "database": {
            "path": "subject.db",
            "units_count": len(units_list),
            "chapters_count": len(chapters_list),
            "documents_count": len(documents_list),
            "chunks_count": total_chunks,
            "units": units_list,
            "documents": documents_list,
            "sample_pyqs": pyqs_list
        },
        "vectors": {
            "status": "mounted" if vectors_exist else "ready",
            "engine": "LanceDB Embedded (Dense)",
            "dimensions": manifest_data.get("embedding_dimension", 384),
            "metric": "Cosine Similarity (1 - cos(θ))",
            "indexed_chunks": vectors_indexed_count if vectors_indexed_count > 0 else total_chunks,
            "storage_bytes": vectors_size_bytes
        },
        "archive_tree": archive_tree
    }


@router.post("/import", summary="Import a .rssh subject package", dependencies=[Depends(require_session_for_mutation)])
async def import_subject_package(file: UploadFile = File(...)):
    """Verifies and unpacks a .rssh zip package into the sandbox subjects folder and registers it."""
    safe_name = Path(file.filename or "").name
    if not (safe_name.lower().endswith(".rssh") or safe_name.lower().endswith(".zip")):
        raise HTTPException(status_code=400, detail="Only .rssh or .zip packages are supported.")

    temp_path = settings.UPLOADS_DIR / f"import_{uuid.uuid4().hex}_{safe_name}"
    try:
        with open(temp_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        target_dir, manifest = await SubjectPackager.unpack_package(temp_path)
        return {
            "status": "imported",
            "subject": manifest.model_dump(),
            "path": str(target_dir)
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to import package: {str(e)}")
    finally:
        if temp_path.exists():
            temp_path.unlink(missing_ok=True)


@router.post("/export/{package_id}", summary="Export a subject workspace as .rssh package", dependencies=[Depends(require_session_for_mutation)])
async def export_subject_package(package_id: str):
    """Bundles manifest.json, subject.db, and vectors directory into a downloadable .rssh package."""
    try:
        safe_id = validate_package_id(package_id)
        output_file, manifest = await SubjectPackager.compile_package(safe_id)
        return {
            "status": "exported",
            "filename": output_file.name,
            "download_path": str(output_file),
            "size_bytes": output_file.stat().st_size,
            "manifest": manifest.model_dump()
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Subject package not found.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to bundle package: {str(e)}")


@router.get("/download/{package_id}", summary="Download compiled .rssh subject archive")
async def download_subject_package(package_id: str):
    """Streams the compiled .rssh package archive as a downloadable attachment."""
    try:
        safe_id = validate_package_id(package_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    subject_dir = settings.SUBJECTS_DIR / safe_id
    if not subject_dir.exists():
        raise HTTPException(status_code=404, detail=f"Subject package '{safe_id}' not found.")

    output_path = settings.UPLOADS_DIR / f"{safe_id}.rssh"
    if not output_path.exists():
        try:
            output_path, _ = await SubjectPackager.compile_package(safe_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Failed to compile .rssh package: {str(e)}")

    return FileResponse(
        path=str(output_path),
        media_type="application/octet-stream",
        filename=f"{safe_id}.rssh"
    )


@router.delete("/{package_id}", summary="Delete an imported subject workspace", dependencies=[Depends(require_session_for_mutation)])
async def delete_subject_workspace(package_id: str):
    """Deletes the extracted subject directory from local storage."""
    try:
        safe_id = validate_package_id(package_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    subject_dir = settings.SUBJECTS_DIR / safe_id
    if not subject_dir.exists():
        raise HTTPException(status_code=404, detail="Subject package not found.")

    shutil.rmtree(subject_dir)
    return {"status": "deleted", "package_id": safe_id}
