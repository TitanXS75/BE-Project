"""Phase 10 Verification Tests: Offline RapidOCR Engine & API Integration."""

from __future__ import annotations

import io
import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.rag.ingestion.ocr import (  # noqa: E402
    LocalOCREngine,
    OCRImageTooLargeError,
    OCRUnavailableError,
    OCRValidationError,
    _normalize_rapidocr_output,
    _sort_blocks_reading_order,
    get_ocr_status,
    resolve_local_ocr_model_paths,
    validate_and_preprocess_image,
)


def _make_minimal_png_bytes(width: int = 8, height: int = 8) -> bytes:
    """Creates a minimal valid PNG without requiring Pillow."""
    import struct
    import zlib

    def chunk(chunk_type: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)

    raw_rows = b"".join(b"\x00" + (b"\xff\xff\xff" * width) for _ in range(height))
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw_rows))
        + chunk(b"IEND", b"")
    )


class TestPhase10OCR(unittest.TestCase):
    def test_empty_and_invalid_image_rejected(self):
        with self.assertRaises(OCRValidationError):
            validate_and_preprocess_image(b"", filename="empty.png")

        with self.assertRaises(OCRValidationError):
            validate_and_preprocess_image(b"not an image", filename="fake.png")

        with self.assertRaises(OCRValidationError):
            validate_and_preprocess_image(_make_minimal_png_bytes(), filename="script.exe")

    def test_oversized_image_rejected(self):
        data = _make_minimal_png_bytes()
        with self.assertRaises(OCRImageTooLargeError):
            validate_and_preprocess_image(data, filename="big.png", max_bytes=len(data) - 1)

    def test_normalize_rapidocr_v3_object_output(self):
        fake_result = SimpleNamespace(
            boxes=[
                [[10, 40], [100, 40], [100, 60], [10, 60]],
                [[10, 5], [100, 5], [100, 25], [10, 25]],
            ],
            txts=["Second line", "First line"],
            scores=[0.91234, 0.98765],
        )
        blocks = _sort_blocks_reading_order(_normalize_rapidocr_output(fake_result))
        self.assertEqual([b["text"] for b in blocks], ["First line", "Second line"])
        self.assertAlmostEqual(blocks[0]["confidence"], 0.9877, places=4)
        self.assertEqual(len(blocks[0]["bbox"]), 4)

    def test_normalize_legacy_rapidocr_tuple_output(self):
        legacy_output = (
            [
                [[[0, 0], [80, 0], [80, 20], [0, 20]], "Explain overfitting", 0.95],
                [[[0, 28], [80, 28], [80, 48], [0, 48]], "with an example.", 0.89],
            ],
            [0.01, 0.02, 0.03],
        )
        blocks = _sort_blocks_reading_order(_normalize_rapidocr_output(legacy_output))
        self.assertEqual([b["text"] for b in blocks], ["Explain overfitting", "with an example."])

    def test_resolve_local_model_paths_discovers_bundle(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            det = tmp_path / "ch_PP-OCRv4_det_infer.onnx"
            cls = tmp_path / "ch_ppocr_mobile_v2.0_cls_infer.onnx"
            rec = tmp_path / "en_PP-OCRv4_rec_infer.onnx"
            keys = tmp_path / "en_dict.txt"
            for f in (det, cls, rec, keys):
                f.write_bytes(b"stub")

            with patch("app.rag.ingestion.ocr.settings.OCR_MODELS_DIR", tmp_path), \
                 patch("app.rag.ingestion.ocr.settings.OCR_DET_MODEL_PATH", ""), \
                 patch("app.rag.ingestion.ocr.settings.OCR_CLS_MODEL_PATH", ""), \
                 patch("app.rag.ingestion.ocr.settings.OCR_REC_MODEL_PATH", ""), \
                 patch("app.rag.ingestion.ocr.settings.OCR_REC_KEYS_PATH", ""):
                resolved = resolve_local_ocr_model_paths()
                self.assertEqual(resolved["det_model_path"], str(det))
                self.assertEqual(resolved["cls_model_path"], str(cls))
                self.assertEqual(resolved["rec_model_path"], str(rec))
                self.assertEqual(resolved["rec_keys_path"], str(keys))

    def test_engine_extract_with_mocked_rapidocr(self):
        engine = LocalOCREngine()
        engine._engine = lambda _arr: SimpleNamespace(
            boxes=[[[5, 5], [120, 5], [120, 25], [5, 25]]],
            txts=["State Bayes Theorem"],
            scores=[0.96],
        )
        engine._engine_name = "rapidocr-onnx (PP-OCRv4)"
        engine._model_mode = "local_bundled"

        result = engine._run_ocr_on_array(
            image_array=None,
            meta={"format": "png", "original_width": 200, "original_height": 80, "processed_width": 200, "processed_height": 80, "size_bytes": 123},
        )
        self.assertEqual(result["extracted_text"], "State Bayes Theorem")
        self.assertEqual(result["blocks_count"], 1)
        self.assertAlmostEqual(result["avg_confidence"], 0.96, places=2)
        self.assertEqual(result["model_mode"], "local_bundled")

    def test_status_shape(self):
        status = get_ocr_status()
        for key in ("installed", "engine", "models_dir", "local_models_bundled", "max_image_bytes", "pdf_fallback_enabled"):
            self.assertIn(key, status)

    def test_real_preprocessing_if_pillow_installed(self):
        try:
            from PIL import Image  # noqa: F401
        except ImportError:
            self.skipTest("Pillow is not installed in this Python environment.")

        buf = io.BytesIO()
        Image.new("RGBA", (3000, 1500), (255, 255, 255, 255)).save(buf, format="PNG")
        arr, meta = validate_and_preprocess_image(buf.getvalue(), filename="large.png", max_dim=1000)
        self.assertEqual(meta["format"], "png")
        self.assertEqual(max(meta["processed_width"], meta["processed_height"]), 1000)
        self.assertEqual(arr.shape[2], 3)

    def test_unavailable_error_when_rapidocr_missing(self):
        engine = LocalOCREngine()
        with patch.dict(sys.modules, {"rapidocr": None, "rapidocr_onnxruntime": None}):
            with self.assertRaises(OCRUnavailableError):
                engine._ensure_loaded()


if __name__ == "__main__":
    unittest.main()
