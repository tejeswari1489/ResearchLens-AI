import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, "../../.env");
dotenv.config({ path: rootEnvPath });
dotenv.config();

export const config = {
  port: Number(process.env.PORT || 8000),
  llmApiKey: (process.env.LLM_API_KEY || process.env.GEMINI_API_KEY || "").trim(),
  llmModel: (process.env.LLM_MODEL || "gemini-3.5-flash-lite").trim(),
  embeddingModel: (process.env.EMBEDDING_MODEL || "Xenova/all-MiniLM-L6-v2").trim(),
  geminiEmbeddingModel: (process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001").trim(),
  chunkSize: Math.max(300, Number(process.env.CHUNK_SIZE || 1000)),
  chunkOverlap: Math.max(0, Number(process.env.CHUNK_OVERLAP || 180)),
  ragTopK: Math.max(1, Number(process.env.RAG_TOP_K || 5)),
  embeddingVersion: "v1.0",
  databaseUrl: path.resolve(
    process.env.DATABASE_URL || path.resolve(__dirname, "../data/researchlens.db")
  ),
  uploadDir: path.resolve(
    process.env.UPLOAD_DIR || path.resolve(__dirname, "../data/uploads")
  ),
  maxFiles: Math.max(1, Number(process.env.MAX_FILES || 10)),
  maxFileMb: Math.max(1, Number(process.env.MAX_FILE_MB || 20)),
  maxPages: Math.max(1, Number(process.env.MAX_PAGES || 40)),
  llmConcurrency: Math.max(1, Number(process.env.LLM_CONCURRENCY || 2)),
  promptVersion: "v2.0",
  analysisVersion: "v3.3",
  corsOrigins: (process.env.CORS_ORIGINS || "http://localhost:5173,http://localhost:5174")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
};
