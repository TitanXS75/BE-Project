"""Local Offline OCR Engine powered by RapidOCR (PP-OCRv4 mobile ONNX).

Runs 100% locally via ONNX Runtime without PyTorch or PaddlePaddle.
Supports explicit air-gapped local model paths configured via settings / env vars.
"""

from __future__ import annotations

import io
import logging
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.config import settings

logger = logging.getLogger("axiom.rag.ocr")

ALLOWED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}

_DEFAULT_DET_FILENAME = "ch_PP-OCRv4_det_infer.onnx"
_DEFAULT_CLS_FILENAME = "ch_ppocr_mobile_v2.0_cls_infer.onnx"
_DEFAULT_REC_FILENAMES = (
    "en_PP-OCRv4_rec_infer.onnx",
    "en_PP-OCRv3_rec_infer.onnx",
    "ch_PP-OCRv4_rec_infer.onnx",
)
_DEFAULT_KEYS_FILENAMES = ("en_dict.txt", "ppocr_keys_v1.txt")


class OCRUnavailableError(RuntimeError):
    """Raised when RapidOCR or required runtime dependencies are unavailable."""


class OCRValidationError(ValueError):
    """Raised when an uploaded image fails format, integrity, or size validation."""


class OCRImageTooLargeError(OCRValidationError):
    """Raised when an uploaded image exceeds the configured maximum byte size."""


def _detect_image_format(data: bytes) -> Optional[str]:
    """Identifies supported image format strictly from binary magic bytes."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data.startswith(b"BM"):
        return "bmp"
    return None


def _resolve_model_file(explicit_path: str, candidates: Tuple[str, ...]) -> Optional[Path]:
    """Resolves a local OCR model file from explicit config or OCR_MODELS_DIR."""
    if explicit_path and explicit_path.strip():
        candidate = Path(explicit_path.strip()).expanduser()
        return candidate if candidate.exists() and candidate.is_file() else None

    models_dir = Path(settings.OCR_MODELS_DIR)
    for name in candidates:
        candidate = models_dir / name
        if candidate.exists() and candidate.is_file():
            return candidate
    return None


def resolve_local_ocr_model_paths() -> Dict[str, Optional[str]]:
    """Returns discovered local ONNX model paths for air-gapped execution."""
    det = _resolve_model_file(settings.OCR_DET_MODEL_PATH, (_DEFAULT_DET_FILENAME,))
    cls = _resolve_model_file(settings.OCR_CLS_MODEL_PATH, (_DEFAULT_CLS_FILENAME,))
    rec = _resolve_model_file(settings.OCR_REC_MODEL_PATH, _DEFAULT_REC_FILENAMES)
    keys = _resolve_model_file(settings.OCR_REC_KEYS_PATH, _DEFAULT_KEYS_FILENAMES)
    return {
        "det_model_path": str(det) if det else None,
        "cls_model_path": str(cls) if cls else None,
        "rec_model_path": str(rec) if rec else None,
        "rec_keys_path": str(keys) if keys else None,
    }


def validate_and_preprocess_image(
    image_bytes: bytes,
    filename: Optional[str] = None,
    max_bytes: Optional[int] = None,
    max_dim: Optional[int] = None,
) -> Tuple[Any, Dict[str, Any]]:
    """Validates image bytes and returns a normalized RGB numpy array + metadata."""
    byte_limit = max_bytes if max_bytes is not None else settings.OCR_MAX_IMAGE_BYTES
    dim_limit = max_dim if max_dim is not None else settings.OCR_MAX_IMAGE_DIM

    if not image_bytes:
        raise OCRValidationError("Uploaded image file is empty.")

    if len(image_bytes) > byte_limit:
        limit_mb = round(byte_limit / (1024 * 1024), 1)
        raise OCRImageTooLargeError(f"Image exceeds the maximum allowed size of {limit_mb} MB.")

    if filename:
        ext = Path(filename).suffix.lower()
        if ext and ext not in ALLOWED_IMAGE_EXTENSIONS:
            raise OCRValidationError(
                f"Unsupported image extension '{ext}'. Allowed formats: PNG, JPG, JPEG, WEBP, BMP."
            )

    detected_format = _detect_image_format(image_bytes)
    if detected_format is None:
        raise OCRValidationError(
            "Invalid or unsupported image file. Upload a valid PNG, JPG, WEBP, or BMP image."
        )

    try:
        import numpy as np
        from PIL import Image, ImageOps
    except ImportError as exc:
        raise OCRUnavailableError(
            "Missing image processing dependencies (Pillow and numpy). Install requirements.txt."
        ) from exc

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img = ImageOps.exif_transpose(img)
            if img.mode != "RGB":
                img = img.convert("RGB")

            orig_w, orig_h = img.size
            if orig_w <= 0 or orig_h <= 0:
                raise OCRValidationError("Image has invalid dimensions.")

            if max(orig_w, orig_h) > dim_limit:
                scale = dim_limit / float(max(orig_w, orig_h))
                new_size = (max(1, int(orig_w * scale)), max(1, int(orig_h * scale)))
                resample = getattr(getattr(Image, "Resampling", Image), "LANCZOS")
                img = img.resize(new_size, resample)

            arr = np.asarray(img)
            meta = {
                "format": detected_format,
                "original_width": orig_w,
                "original_height": orig_h,
                "processed_width": int(arr.shape[1]),
                "processed_height": int(arr.shape[0]),
                "size_bytes": len(image_bytes),
            }
            return arr, meta
    except (OCRValidationError, OCRUnavailableError):
        raise
    except Exception as exc:
        raise OCRValidationError(f"Could not decode image file: {exc}") from exc


def _normalize_rapidocr_output(raw_output: Any) -> List[Dict[str, Any]]:
    """Normalizes outputs from both `rapidocr` (v2/v3 object) and legacy `rapidocr_onnxruntime` (tuple)."""
    blocks: List[Dict[str, Any]] = []
    if raw_output is None:
        return blocks

    # Modern `rapidocr` package returns an object with .boxes, .txts, .scores
    if hasattr(raw_output, "txts"):
        txts = getattr(raw_output, "txts", None) or ()
        scores = getattr(raw_output, "scores", None) or ()
        boxes = getattr(raw_output, "boxes", None)
        if boxes is None:
            boxes = [None] * len(txts)

        for idx, text in enumerate(txts):
            clean = str(text or "").strip()
            if not clean:
                continue
            raw_score = scores[idx] if idx < len(scores) else 0.0
            try:
                conf = round(float(raw_score), 4)
            except (TypeError, ValueError):
                conf = 0.0
            raw_box = boxes[idx] if idx < len(boxes) else None
            box_list: List[List[float]] = []
            if raw_box is not None:
                try:
                    box_list = [[round(float(pt[0]), 1), round(float(pt[1]), 1)] for pt in raw_box]
                except Exception:
                    box_list = []
            blocks.append({
                "text": clean,
                "confidence": conf,
                "bbox": box_list,
            })
        return blocks

    # Legacy `rapidocr_onnxruntime` returns (list_of_items, elapsed_list)
    items = raw_output[0] if isinstance(raw_output, tuple) else raw_output
    if not items:
        return blocks

    for entry in items:
        if not isinstance(entry, (list, tuple)) or len(entry) < 3:
            continue
        raw_box, text, raw_score = entry[0], entry[1], entry[2]
        clean = str(text or "").strip()
        if not clean:
            continue
        try:
            conf = round(float(raw_score), 4)
        except (TypeError, ValueError):
            conf = 0.0
        box_list = []
        if raw_box is not None:
            try:
                box_list = [[round(float(pt[0]), 1), round(float(pt[1]), 1)] for pt in raw_box]
            except Exception:
                box_list = []
        blocks.append({
            "text": clean,
            "confidence": conf,
            "bbox": box_list,
        })
    return blocks


def _sort_blocks_reading_order(blocks: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Sorts OCR text blocks top-to-bottom, left-to-right using bounding boxes."""
    if not blocks:
        return blocks

    def sort_key(block: Dict[str, Any]) -> Tuple[int, float]:
        bbox = block.get("bbox") or []
        if bbox:
            ys = [pt[1] for pt in bbox]
            xs = [pt[0] for pt in bbox]
            # Bucket vertical line position to tolerate slight camera skew
            top_y = min(ys)
            left_x = min(xs)
            return (int(top_y // 16), left_x)
        return (0, 0.0)

    return sorted(blocks, key=sort_key)


class LocalOCREngine:
    """Thread-safe lazy singleton wrapper around RapidOCR (PP-OCRv4 mobile ONNX)."""

    _instance_lock = threading.Lock()
    _instance: Optional["LocalOCREngine"] = None

    def __init__(self) -> None:
        self._engine: Any = None
        self._engine_name: str = ""
        self._model_mode: str = "uninitialized"
        self._load_lock = threading.Lock()

    @classmethod
    def get_instance(cls) -> "LocalOCREngine":
        with cls._instance_lock:
            if cls._instance is None:
                cls._instance = cls()
            return cls._instance

    def _ensure_loaded(self) -> Any:
        if self._engine is not None:
            return self._engine

        with self._load_lock:
            if self._engine is not None:
                return self._engine

            model_paths = resolve_local_ocr_model_paths()
            has_local_bundle = bool(
                model_paths["det_model_path"] and model_paths["rec_model_path"]
            )

            # 1. Preferred modern `rapidocr` package (Python 3.13 compatible; ships bundled ONNX models)
            try:
                from rapidocr import RapidOCR  # type: ignore

                params: Dict[str, Any] = {}
                if has_local_bundle:
                    params["Det.model_path"] = model_paths["det_model_path"]
                    params["Rec.model_path"] = model_paths["rec_model_path"]
                    if model_paths["cls_model_path"]:
                        params["Cls.model_path"] = model_paths["cls_model_path"]
                    if model_paths["rec_keys_path"]:
                        params["Rec.rec_keys_path"] = model_paths["rec_keys_path"]

                self._engine = RapidOCR(params=params) if params else RapidOCR()
                if has_local_bundle:
                    self._engine_name = "rapidocr-onnx (custom local bundle)"
                    self._model_mode = "local_bundled"
                else:
                    self._engine_name = "rapidocr-onnx (bundled PP-OCRv6 small)"
                    self._model_mode = "package_bundled"
                logger.info("Initialized %s in mode '%s'", self._engine_name, self._model_mode)
                return self._engine
            except ImportError:
                pass
            except Exception as exc:
                raise OCRUnavailableError(
                    f"Failed to initialize RapidOCR engine: {exc}. "
                    "Verify ONNX model files via scripts/setup_ocr_models.ps1."
                ) from exc

            # 2. Optional compatibility fallback for legacy `rapidocr_onnxruntime` (Python <=3.12)
            try:
                from rapidocr_onnxruntime import RapidOCR as LegacyRapidOCR  # type: ignore

                kwargs: Dict[str, Any] = {}
                if model_paths["det_model_path"]:
                    kwargs["det_model_path"] = model_paths["det_model_path"]
                if model_paths["cls_model_path"]:
                    kwargs["cls_model_path"] = model_paths["cls_model_path"]
                if model_paths["rec_model_path"]:
                    kwargs["rec_model_path"] = model_paths["rec_model_path"]
                if model_paths["rec_keys_path"]:
                    kwargs["rec_keys_path"] = model_paths["rec_keys_path"]

                self._engine = LegacyRapidOCR(**kwargs)
                self._engine_name = "rapidocr-onnxruntime (PP-OCRv4)"
                self._model_mode = "local_bundled" if has_local_bundle else "rapidocr_default"
                logger.info("Initialized %s in mode '%s'", self._engine_name, self._model_mode)
                return self._engine
            except ImportError as exc:
                raise OCRUnavailableError(
                    "RapidOCR is not installed. Run 'pip install rapidocr onnxruntime Pillow' "
                    "and pre-download local PP-OCRv4 weights with scripts/setup_ocr_models.ps1."
                ) from exc
            except Exception as exc:
                raise OCRUnavailableError(
                    f"Failed to initialize legacy rapidocr_onnxruntime engine: {exc}."
                ) from exc

    def extract_text_from_bytes(
        self,
        image_bytes: bytes,
        filename: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Validates an image in memory and extracts structured text offline."""
        image_array, meta = validate_and_preprocess_image(image_bytes, filename=filename)
        return self._run_ocr_on_array(image_array, meta)

    def extract_text_from_image(self, image_input: Any) -> Dict[str, Any]:
        """Runs OCR on a PIL Image or numpy RGB array (used by scanned PDF fallback)."""
        try:
            import numpy as np
            from PIL import Image
        except ImportError as exc:
            raise OCRUnavailableError(
                "Missing image processing dependencies (Pillow and numpy)."
            ) from exc

        if isinstance(image_input, Image.Image):
            rgb = image_input.convert("RGB") if image_input.mode != "RGB" else image_input
            arr = np.asarray(rgb)
            meta = {
                "format": "in_memory",
                "original_width": int(arr.shape[1]),
                "original_height": int(arr.shape[0]),
                "processed_width": int(arr.shape[1]),
                "processed_height": int(arr.shape[0]),
                "size_bytes": 0,
            }
            return self._run_ocr_on_array(arr, meta)

        arr = image_input
        meta = {
            "format": "in_memory",
            "original_width": int(arr.shape[1]),
            "original_height": int(arr.shape[0]),
            "processed_width": int(arr.shape[1]),
            "processed_height": int(arr.shape[0]),
            "size_bytes": 0,
        }
        return self._run_ocr_on_array(arr, meta)

    def _run_ocr_on_array(self, image_array: Any, meta: Dict[str, Any]) -> Dict[str, Any]:
        engine = self._ensure_loaded()
        started = time.perf_counter()
        raw_output = engine(image_array)
        elapsed_ms = int((time.perf_counter() - started) * 1000)

        blocks = _sort_blocks_reading_order(_normalize_rapidocr_output(raw_output))
        extracted_text = "\n".join(b["text"] for b in blocks).strip()
        avg_confidence = (
            round(sum(b["confidence"] for b in blocks) / len(blocks), 4)
            if blocks
            else 0.0
        )

        return {
            "extracted_text": extracted_text,
            "blocks": blocks,
            "blocks_count": len(blocks),
            "avg_confidence": avg_confidence,
            "elapsed_ms": elapsed_ms,
            "engine": self._engine_name,
            "model_mode": self._model_mode,
            "image": meta,
        }


def _detect_package_bundled_models() -> List[str]:
    """Finds .onnx model files bundled directly inside the installed rapidocr wheel."""
    try:
        import rapidocr  # type: ignore

        models_dir = Path(rapidocr.__file__).parent / "models"
        if models_dir.exists():
            return sorted(p.name for p in models_dir.glob("*.onnx") if p.is_file())
    except Exception:
        pass
    return []


def get_ocr_status() -> Dict[str, Any]:
    """Reports RapidOCR package availability and local/bundled ONNX model status."""
    package_name: Optional[str] = None
    try:
        import rapidocr  # noqa: F401
        package_name = "rapidocr"
    except ImportError:
        try:
            import rapidocr_onnxruntime  # noqa: F401
            package_name = "rapidocr_onnxruntime"
        except ImportError:
            package_name = None

    model_paths = resolve_local_ocr_model_paths()
    custom_bundle_ready = bool(model_paths["det_model_path"] and model_paths["rec_model_path"])
    package_models = _detect_package_bundled_models() if package_name == "rapidocr" else []
    bundled_ready = custom_bundle_ready or len(package_models) >= 2
    engine_label = (
        "rapidocr-onnx (custom local bundle)"
        if custom_bundle_ready
        else ("rapidocr-onnx (bundled PP-OCRv6 small)" if package_models else ("rapidocr-onnx" if package_name else "unavailable"))
    )
    return {
        "installed": package_name is not None,
        "package": package_name,
        "engine": engine_label,
        "models_dir": str(settings.OCR_MODELS_DIR),
        "local_models_bundled": bundled_ready,
        "package_bundled_models": package_models,
        "models": model_paths,
        "max_image_bytes": settings.OCR_MAX_IMAGE_BYTES,
        "pdf_fallback_enabled": settings.OCR_PDF_FALLBACK_ENABLED,
    }
