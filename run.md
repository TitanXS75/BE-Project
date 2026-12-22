# Quick Start Guide: Running AXIOM Platform

This guide covers running the local FastAPI backend, Ollama inference daemon, Vite + React 19 web app, optional Supabase ERP sync, and `.rssh` course packaging CLI.

---

## Prerequisites

* **Node.js** (v18.x or higher) and **npm**
* **Python** (v3.11, v3.12, or v3.13)
* **Ollama** (recommended for offline local inference and embeddings: [ollama.com](https://ollama.com))

---

## 1. Environment Variables (Optional Cloud Sync)

Axiom runs 100% offline by default using local SQLite authentication (`app.db`) and browser `localStorage` for ERP records. To configure optional Supabase Auth/ERP sync, storage bucket keys, or API hardening flags:

* Root template: `.env.example`
* Frontend template: `apps/web/.env.example` (copy to `apps/web/.env`)
* Backend template: `apps/local-api/.env.example` (copy to `apps/local-api/.env`)

For live Supabase ERP tables and Row Level Security, execute the topic-wise SQL files in `supabase/migrations/` (`001` through `007`) in order; see `supabase/README.md`.

---

## 2. Local Ollama Model Setup

Verify that Ollama is running and check which models are needed for your laptop RAM:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/setup_ollama.ps1
```

To download missing models automatically (`all-minilm` for embeddings plus the RAM-matched chat model):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/setup_ollama.ps1 -Pull
```

Manual equivalent:

```bash
ollama serve
ollama pull all-minilm
# 16 GB+ RAM
ollama pull qwen2.5-coder:7b
# 8 GB RAM
ollama pull llama3.2:3b
# Under 8 GB RAM
ollama pull gemma2:2b
```

---

## 3. Start the Local Backend API (FastAPI)

### Windows (PowerShell)
```powershell
cd d:\BE-Project\apps\local-api
python -m uvicorn app.main:app --reload --port 8000
```

### macOS / Linux
```bash
cd apps/local-api
python3 -m uvicorn app.main:app --reload --port 8000
```

* **Health check**: http://127.0.0.1:8000/api/v1/health
* **Auth status**: http://127.0.0.1:8000/api/v1/auth/status
* **Swagger docs**: http://127.0.0.1:8000/docs (disable in production with `AXIOM_DISABLE_DOCS=true`)

---

## 4. Start the Frontend Web App (Vite + React 19)

```bash
npm install
npm run dev:web
```

Open http://localhost:7575 in your browser.

---

## 5. Build and Verify a `.rssh` Subject Archive

Once you have a folder of course PDFs/DOCX/PPTX/TXT/MD files and Ollama running with `all-minilm`:

```bash
python scripts/build_rssh.py --input path/to/course-folder --id dbms-2026 --name "Database Management Systems" --verify
```

Add `--install --overwrite` to mount the verified archive directly into the local Axiom subjects store.

---

## Port Reference Summary

| Service | Technology | Default URL / Port |
| :--- | :--- | :--- |
| **Web Frontend** | Vite (React 19) | `http://localhost:7575` |
| **Backend API** | FastAPI (Python) | `http://127.0.0.1:8000` |
| **Interactive Docs** | OpenAPI / Swagger | `http://127.0.0.1:8000/docs` |
| **Local LLM Engine** | Ollama | `http://127.0.0.1:11434` |
