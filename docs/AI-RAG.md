# 🧠 AI & RAG Design

This document details the local Retrieval-Augmented Generation (RAG) pipeline, local hybrid search, local AI provider integration (Ollama), and offline evaluation metrics.

---

## 🔍 Local Retrieval & Inference Architecture

To ensure 100% offline functionality and zero data leakage, the RAG query pipeline executes completely on the user's computer:

```text
User Question ("Explain overfitting according to Unit 3")
      │
      ▼
Query Understanding (Extract subject, unit, terms)
      │
      ▼
Active Subject Mapping (Point to active imported workspace folder)
      │
      ▼
Metadata Filtering (Filter SQLite records by unit/chapter)
      │
      ▼
Hybrid Search Execution
 ├── Vector Search (LanceDB similarity comparison)
 └── Keyword Search (SQLite FTS5 query)
      │
      ▼
Reciprocal Rank Fusion (RRF) & Reranking (Sort best matches)
      │
      ▼
Context Prompt Construction (Format context chunks + user question)
      │
      ▼
Local LLM Execution (Post prompt to local Ollama service)
      │
      ▼
Streaming Response + Source Citation Verification (Match text to SQLite sources)
```

---

## 📚 RAG Processing Pipeline: Compilation vs. Reading

The platform splits RAG processing into a compilation phase (Teacher Mode) and a reading/query phase (Student Mode).

### 1. Compilation Phase (Teacher Mode)
* **Ingestion:** Teacher imports files (`PDF`, `DOCX`, `TXT`, etc.).
* **Semantic Chunking:** Text is split semantically while preserving hierarchy (`Subject ➔ Unit ➔ Section ➔ Chunk`). Chunks keep metadata records (original file name, page numbers, associated units).
* **Local Embedding Generation:** Chunks are converted into 384-dimensional or 768-dimensional vectors using a fast, local embedding model (e.g., `all-MiniLM-L6-v2` run via ONNX Runtime or local Ollama).
* **Package Packaging:** Relational records are written to a local SQLite database file, vector indexes are compiled in LanceDB, and everything is packaged into the portable **`.rssh`** container.

### 2. Query Phase (Student Mode)
* **Instant Mount:** The student imports the `.rssh` package. The app instantly mounts the SQLite database and links the vector store. **No embedding generation or document parsing occurs on the student's machine during import.**
* **Image Input OCR Pre-Processing (Planned):** When a student attaches or pastes an image (photo of a question, textbook excerpt, whiteboard, or screenshot), the local backend runs **RapidOCR (`rapidocr` + ONNX Runtime)** with pre-bundled **PP-OCRv4 mobile** weights (`det` ~4.7 MB, `cls` ~1 MB, `en_rec` ~7.5 MB; Apache-2.0, zero PyTorch/PaddlePaddle dependency, 100% air-gapped). Extracted text is returned with per-block confidence so the student can review/edit it before Hybrid RAG retrieval and local Ollama inference. The same engine can act as a fallback for scanned PDF pages during Teacher ingestion.
  * *Optional Math Tier:* For dedicated handwritten/printed equation-to-LaTeX extraction, **Pix2TeX (`LaTeX-OCR`, MIT, ~40–50 MB)** may be added later as an opt-in plugin.
* **Local Retrieval:** Chunks matching the user's query (or OCR-extracted text) are fetched instantly from the pre-computed local indexes.

---

## 🔍 Local Hybrid Search

To deliver high-precision answers on lightweight hardware, we merge two search methodologies:
1. **Vector Search (Semantic):** Handles conceptual matches (e.g., searching for "regularization" retrieves sections discussing "overfitting prevention" or L1/L2 penalties). Powered locally by **LanceDB** or the **sqlite-vec** extension.
2. **Keyword Search (Exact):** Uses **SQLite FTS5 (Full-Text Search)** to match exact technical definitions, formulas, acronyms, and question headings inside PYQs.
3. **Fusion (RRF):** Blends vector similarity and FTS rank scores to produce a single, unified list of high-priority context chunks.

---

## 🧠 Local AI Backend Structure

The AI-specific backend logic lives in the `local-api` app:

```text
apps/local-api/app/
│
├── ai/
│   ├── providers/        # Client connectors for local Ollama APIs and remote fallback LLMs
│   ├── embeddings/       # Local embedding generators (ONNX Runtime, sentence-transformers)
│   ├── prompts/          # Localized system templates (tutor guidelines, quiz formatting, slide generation)
│   └── generation/       # Offline exporters (generating PPTX, PDF exam papers, revision guides)
│
└── rag/
    ├── ingestion/        # Document extraction, table parsers, semantic chunkers
    ├── retrieval/        # Local LanceDB vector queries + SQLite FTS5 search builders
    ├── packaging/        # ZIP packaging routines to compile and extract .rssh files
    └── citations/        # Post-processing string matching to verify Ollama references against SQLite chunks
```

---

## 📊 Local RAG Evaluation Metrics

Because the system runs offline, evaluation scripts run locally against validation datasets to measure accuracy:

### 1. Retrieval Accuracy
* **Recall@K:** Check if target textbook paragraphs appear in the top K retrieved chunks.
* **FTS vs. Vector Balance:** Verify that keyword queries (like formula variables) prioritize FTS results, while conceptual queries prioritize vector results.

### 2. Local LLM Generation Quality
* **Groundedness (Faithfulness):** Ensure the answer generated by Qwen, Gemma, Llama, or Mistral contains *only* facts present in the retrieved context chunks.
* **Constraint Compliance:** Verify that prompts requesting specific answer formats (e.g. "a 5-mark answer" or "explain in 3 bullet points") are correctly formatted by the local model.
* **Citation Matching:** Verify that page numbers cited in the output match actual page entries in the SQLite chunk records.

