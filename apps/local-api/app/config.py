import os
import sys
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


def _parse_bool_env(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _parse_cors_origins() -> list[str]:
    defaults = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:7575",
        "http://127.0.0.1:7575",
        "tauri://localhost",
        "http://tauri.localhost",
    ]
    raw = os.getenv("AXIOM_CORS_ORIGINS", "").strip()
    if raw:
        configured = [item.strip() for item in raw.split(",") if item.strip()]
        origins = list(dict.fromkeys(defaults + configured))
    else:
        origins = defaults

    if _parse_bool_env("AXIOM_ALLOW_FILE_ORIGIN") or _parse_bool_env("AXIOM_AIR_GAPPED"):
        if "null" not in origins:
            origins.append("null")
    return origins


def get_default_data_dir() -> Path:
    """Returns the platform-specific AppData directory for smart-learning."""
    if sys.platform == "win32":
        base = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
        data_dir = Path(base) / "smart-learning"
    elif sys.platform == "darwin":
        data_dir = Path.home() / "Library" / "Application Support" / "smart-learning"
    else:
        data_dir = Path.home() / ".config" / "smart-learning"
    
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Smart Learning Platform API"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = _parse_bool_env("AXIOM_DEBUG", default=False)
    DISABLE_DOCS: bool = _parse_bool_env("AXIOM_DISABLE_DOCS", default=False)
    
    # Server configuration
    HOST: str = os.getenv("AXIOM_HOST", "127.0.0.1")
    PORT: int = int(os.getenv("AXIOM_PORT", "8000"))
    
    # CORS Origins (Vite dev server, packaged Electron file://, Tauri desktop)
    CORS_ORIGINS: list[str] = _parse_cors_origins()

    # Local authentication & mutation guard configuration
    REQUIRE_AUTH_TOKEN: bool = _parse_bool_env("AXIOM_REQUIRE_AUTH", default=False)
    LOCAL_API_TOKEN: str = os.getenv("AXIOM_LOCAL_API_TOKEN", "")
    
    # Storage paths
    DATA_DIR: Path = get_default_data_dir()
    
    @property
    def SUBJECTS_DIR(self) -> Path:
        p = self.DATA_DIR / "subjects"
        p.mkdir(parents=True, exist_ok=True)
        return p
        
    @property
    def UPLOADS_DIR(self) -> Path:
        p = self.DATA_DIR / "uploads"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def APP_DB_PATH(self) -> Path:
        return self.DATA_DIR / "app.db"
        
    # Ollama integration
    OLLAMA_BASE_URL: str = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    DEFAULT_EMBEDDING_MODEL: str = os.getenv("DEFAULT_EMBEDDING_MODEL", "all-minilm")
    DEFAULT_CHAT_MODEL: str = os.getenv("DEFAULT_CHAT_MODEL", "qwen2.5-coder:7b")
    ALLOW_HASH_EMBEDDING_FALLBACK: bool = _parse_bool_env("AXIOM_ALLOW_HASH_FALLBACK", default=False)

    # Offline OCR (RapidOCR + PP-OCRv4 mobile ONNX)
    OCR_MODELS_DIR: Path = Path(os.getenv("AXIOM_OCR_MODELS_DIR", "")).expanduser() if os.getenv("AXIOM_OCR_MODELS_DIR", "").strip() else (get_default_data_dir() / "models" / "ocr")
    OCR_DET_MODEL_PATH: str = os.getenv("AXIOM_OCR_DET_MODEL", "")
    OCR_CLS_MODEL_PATH: str = os.getenv("AXIOM_OCR_CLS_MODEL", "")
    OCR_REC_MODEL_PATH: str = os.getenv("AXIOM_OCR_REC_MODEL", "")
    OCR_REC_KEYS_PATH: str = os.getenv("AXIOM_OCR_REC_KEYS", "")
    OCR_MAX_IMAGE_BYTES: int = int(os.getenv("AXIOM_OCR_MAX_IMAGE_BYTES", str(10 * 1024 * 1024)))
    OCR_MAX_IMAGE_DIM: int = int(os.getenv("AXIOM_OCR_MAX_IMAGE_DIM", "2200"))
    OCR_PDF_FALLBACK_ENABLED: bool = _parse_bool_env("AXIOM_OCR_PDF_FALLBACK", default=True)


settings = Settings()
