# ResearchLens AI — Architecture & Task Plan

## Stack Adaptation Note
Python is not installed in the current environment (only Node.js v24.21.0 and npm 11.19.0 are available). To deliver a fully runnable, tested application without missing runtime dependencies, the backend uses **Node.js 24 + TypeScript + Express + Zod + built-in `node:sqlite` + `pdfjs-dist`** while preserving the exact API contract, strict schema validation, local embeddings (`@huggingface/transformers` `Xenova/all-MiniLM-L6-v2` with offline TF-IDF cosine fallback), and single-provider `llm_client` (Gemini API via `LLM_API_KEY` and `LLM_MODEL`).

## Directory Structure
- `backend/` — Express + TypeScript API, SQLite persistence, PDF chunking, evidence verifier, embeddings, comparison, gap coverage engine, and unit/integration tests.
- `frontend/` — React + TypeScript + Vite + Tailwind CSS application with all 9 screens, Evidence Drawer, and print-friendly report.
- `sample_papers/` — Real, legally usable sample PDFs generated/downloaded for end-to-end verification.

## Core Pipeline
1. **Upload (R1):** Validate `.pdf` extension, MIME type, `%PDF-` magic bytes, size (`MAX_FILE_MB`), and SHA-256 duplicate detection.
2. **PDF Extraction (R2):** Page-by-page extraction with `pdfjs-dist`, two-column reading-order reconstruction, ligature/hyphenation normalization, and scanned-PDF detection.
3. **Structured Extraction & Evidence Verification (R2, Evidence Rules):** Per-paper LLM extraction (or honest structured fallback when `LLM_API_KEY` is absent) validated with Zod; every cited passage is verified against the actual page text in code before storage.
4. **Embeddings & Comparison (R3, R4):** Local embeddings + cosine similarity ("computational text similarity"), comparative tables, and evidence-linked summaries with `[P#, p.#]` citations.
5. **Theme Coverage & Gaps (R5, R6, R8):** Deterministic theme-by-paper matrix (`present` / `not_found` / `unknown`), strict threshold (`N >= 3`, `1 <= present <= max(1, floor(N/3))`, `present + unknown <= threshold`), forbidden-claim filter, and mandatory R8 metadata block on every gap card.
6. **Two-Paper Compare & Report (R7):** Dynamic pair selector with side-by-side fields, similarities, differences, and passages from both papers, plus browser-print report.
