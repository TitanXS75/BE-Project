# AXIOM Project - System Audit & Phase Roadmap (Synced 2026-12-24)

This document summarizes the verified status of every phase in the Axiom monorepo (`d:\BE-Project`). Detailed audit items and the complete remaining-requirements checklist live in [REMAINING_WORK_2026-12-09.txt](file:///d:/BE-Project/REMAINING_WORK_2026-12-09.txt).

---

## Completed Phases

| Phase / Area | Status | Key Deliverables |
| :--- | :---: | :--- |
| **Part 1: Critical Bug Fixes** | **Done** (`4ddad6f`) | Canonical exam blueprint fields, fixed `.rssh` download URL, `.docx`/`.pptx` ingestion, missing imports, 384-dim embeddings. |
| **Part 2: Zero-Mock Logic & ERP Purge** | **Done** (`a4b29c9`, `577f3a7`) | Grounded Student/Teacher generators via `llm_client.py`, removed `setTimeout` simulations, `ErpApi.getExamMarks`/`saveExamMarks`, emptied `INITIAL_ERP_DATA`, removed deprecated Flashcards and extracted `StudyPlanner`. |
| **Part 3: Desktop Shell, Monorepo & Overlaps** | **Done** (`a4b29c9`, `459bf84`) | Electron assets/daemon/main fixes, `@axiom/common` & `@axiom/ui` wired into `apps/web`, z-index and header overlap fixes. |
| **Part 4: Mobile & Tablet Responsiveness** | **Done** (`25acfd4`) | Mobile slide-over sidebar drawer, `100dvh`/`w-full`, responsive modals, scrollable PYQ table, `ResizeObserver` on stepper. |
| **Part 5 (Pipeline & Integrity)** | **Done** (`25acfd4`) | `scripts/build_rssh.py` CLI compiler, SHA-256 manifest checksums, Zip-Slip protection, SQLite + LanceDB row checks, Electron `.rssh` IPC importer, `all-minilm` alignment & opt-in hash fallback. |
| **Part 6: Fallback Stragglers Removed** | **Done** (`25acfd4`) | Removed synthetic welcome sources/confidence, random `CS-xxxx` codes, hardcoded RAM/CPU fallbacks, and empty-unit exam synthesis. |
| **Part 7: Auth, Hardening & ERP Templates** | **Done** (`fe85141`) | Salted PBKDF2-SHA256 SQLite auth (`/api/v1/auth/*`), real `AuthScreen.tsx` (local SQLite + optional Supabase Auth), `DEBUG=False`, security headers, optional `AXIOM_REQUIRE_AUTH` mutation guard, topic-wise Supabase migrations (`supabase/migrations/001..007`), and `.env.example` templates. |
| **Part 8: Icons, Docs, Setup & CI** | **Done** (`fe85141`) | Valid ICO/PNG web favicons, `scripts/setup_ollama.ps1`, refreshed `run.md`, `apps/web/tests/design_and_env.test.mjs`, and `.github/workflows/ci.yml`. |
| **Part 9: Final Offline Audit & Hardening** | **Done** (`fe85141`) | Added `lancedb`, `pyarrow`, and `psutil` to both `requirements.txt` files; converted `/assets/3d/*` paths to `./assets/3d/*` for Electron `file://`; removed last hardcoded quiz fallback & `-2026.rssh` labels; added `getAuthHeaders()` to all remaining mutating/chat/quiz/teacher requests; wired session restore & real user display in sidebar; added `validate_package_id()` to remaining read/download routes; removed unused Next.js starter SVGs; expanded Node guard tests. |
| **Part 10: Offline OCR for Student Image Inputs** | **Done** (`30a29ae`) | Added 100% air-gapped OCR via `rapidocr 3.10.1` (package-bundled PP-OCRv6 small ONNX, ~30.3 MB total, Apache-2.0, zero runtime downloads) in `apps/local-api/app/rag/ingestion/ocr.py`, `GET /api/v1/student/ocr/status` & `POST /api/v1/student/ocr`, `ocr_context` grounding in `POST /api/v1/chat/stream`, image upload/paste/drag-and-drop with editable OCR preview in `StudentWorkspace.tsx`, scanned-PDF & image fallback in `extractor.py`, `scripts/setup_ocr_models.ps1`, and `tests/test_phase10_ocr.py`. |
| **Part 11: Final Code, Security & Air-Gap Closure** | **Done** (working tree) | Added `validate_package_id()` to remaining teacher, student, and chat endpoints + resolved containment check in `download_teacher_material`; removed silent RAM/CPU fallbacks in `health.py` (with nullable `@axiom/common` types & UI guards); auto-generated per-session `AXIOM_LOCAL_API_TOKEN` + `AXIOM_REQUIRE_AUTH=1` in Electron `daemon.js` with origin-checked IPC token delivery to renderer; removed external Google Fonts CDN links for strict air-gapped operation; removed legacy `NEXT_PUBLIC_*` env fallbacks; added `apps/local-api/tests/test_path_traversal.py` (also wired into CI) and expanded `design_and_env.test.mjs` to 8 tests. |

---

## Remaining Requirements to Be 100% Production-Ready

1. **Real Backend / Cloud Credentials (Excluded by Request - Optional for Cloud Mode)**
   - Create a live Supabase project and run `supabase/migrations/001..007` in order (see `supabase/README.md`).
   - Copy `.env.example`, `apps/web/.env.example`, and `apps/local-api/.env.example` to `.env` and populate real Supabase keys, object storage bucket credentials (`STORAGE_BUCKET_KEY`, `STORAGE_BUCKET_SECRET`), and optional cloud LLM keys.
   - Leave Supabase blank to stay in 100% offline local SQLite mode.
2. **Real Course Content & Local AI Runtime**
   - Install Ollama and run `.\scripts\setup_ollama.ps1 -Pull` to pull `all-minilm` + a RAM-matched local chat model.
   - Collect real university syllabus PDFs/DOCX/PPTX/PYQs and compile verified `.rssh` packages using `scripts/build_rssh.py --verify`.
3. **Production Builds, Packaging & Live Smoke Test (Requires Explicit Approval per `AGENTS.md`)**
   - Rebuild `apps/web/dist` (`npm run build:web`) so the compiled bundle includes Parts 4–11 fixes, OCR UI, air-gapped fonts, and `./assets/*` paths.
   - Package and smoke-test the Windows installer (`npm run package:desktop`) and host `Axiom-Setup-1.0.0.exe` for `DownloadScreen.tsx`.
   - Run a live end-to-end click-through with Vite + FastAPI + Ollama + Electron.
4. **Optional Enhancements**
   - Drop self-hosted `.woff2` files into `apps/web/public/fonts/` if custom typography is desired in zero-internet mode (system font stacks are already active with zero external CDN requests).
   - Add Playwright/Vitest browser E2E specs for interactive UI flows.
   - Optional math-formula OCR add-on (Pix2TeX / `LaTeX-OCR`, MIT, ~40–50 MB) for handwritten/printed equations.
