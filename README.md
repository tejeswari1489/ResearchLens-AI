# ResearchLens AI

**Understand research. Compare evidence. Discover what may be missing.**

ResearchLens AI is an evidence-linked research paper comparison and collection gap-exploration platform. It processes uploaded PDF research papers, extracts structured profiles with page-verified passages, computes semantic similarities and differences across papers, and identifies potentially underrepresented areas strictly within the supplied collection.

## Architecture
- **Backend (`backend/`):** Node.js 24, TypeScript, Express, Zod, built-in `node:sqlite`, `pdfjs-dist`, local embeddings (`@huggingface/transformers` `Xenova/all-MiniLM-L6-v2` with offline hashed n-gram cosine fallback), and a single-provider Gemini `llm_client`.
- **Frontend (`frontend/`):** React, TypeScript, Vite, Tailwind CSS, Lucide Icons.

## Environment Setup
Copy `.env.example` to `.env` at the repository root and configure:
```env
PORT=8000
LLM_API_KEY=your_gemini_api_key_here
LLM_MODEL=gemini-2.5-flash
EMBEDDING_MODEL=Xenova/all-MiniLM-L6-v2
DATABASE_URL=./data/researchlens.db
UPLOAD_DIR=./data/uploads
MAX_FILES=10
MAX_FILE_MB=20
MAX_PAGES=40
CORS_ORIGINS=http://localhost:5173
VITE_API_BASE_URL=http://localhost:8000/api
```

> **Note:** If `LLM_API_KEY` is omitted, the app clearly informs the user and runs in deterministic section-extraction + local computational text similarity mode without AI synthesis.

## Run Commands

### 1. Start Backend
```powershell
cd backend
npm install
npm run dev
```
Backend runs on `http://localhost:8000`.

### 2. Start Frontend
```powershell
cd frontend
npm install
npm run dev
```
Frontend runs on `http://localhost:5173`.

### 3. Run Automated Tests
```powershell
cd backend
npm test
```
