"""Manifest schema and validator for .rssh Subject Packages."""

from pydantic import BaseModel, Field
from typing import Optional, Dict, Any
from datetime import datetime, timezone
from app.config import settings


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


class PackageStats(BaseModel):
    units_count: int = 0
    chapters_count: int = 0
    documents_count: int = 0
    chunks_count: int = 0
    vectors_count: int = 0
    pyqs_count: int = 0


class SubjectManifest(BaseModel):
    package_id: str = Field(..., description="Unique subject identifier (e.g. machine-learning-101)")
    subject_name: str = Field(..., description="Human-readable subject name")
    academic_year: str = Field(default="")
    version: str = Field(default="1.0.0")
    teacher_name: str = Field(default="")
    institution_name: Optional[str] = Field(default=None)
    compiled_at: str = Field(default_factory=_utc_now_iso)
    embedding_model: str = Field(default_factory=lambda: settings.DEFAULT_EMBEDDING_MODEL)
    embedding_provider: str = Field(default="ollama")
    embedding_dimension: int = Field(default=384)
    stats: PackageStats = Field(default_factory=PackageStats)
    checksums: Dict[str, str] = Field(default_factory=dict, description="SHA-256 digests keyed by POSIX archive path")
    custom_metadata: Optional[Dict[str, Any]] = None
