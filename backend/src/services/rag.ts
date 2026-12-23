import crypto from "node:crypto";
import { config } from "../config.js";
import { getDb, runInTransaction } from "../db.js";
import { cosineSimilarity, embedTextsBatch } from "./embeddings.js";
import { generateContent, isLlmConfigured, TokenUsage } from "./llm_client.js";
import { PaperChunkInput } from "./pdf.js";

export interface SemanticSearchResult {
  chunkId: string;
  paperId: string;
  paperLabel: string;
  paperTitle: string;
  pageNumber: number;
  section: string;
  passage: string;
  score: number;
  embeddingModel: string;
}

export interface RagAnswerResponse {
  question: string;
  answer: string;
  grounded: boolean;
  embeddingModel: string;
  tokenUsage?: TokenUsage;
  sources: SemanticSearchResult[];
}

export async function indexPaperVectors(
  paperId: string,
  analysisId: string,
  sha256Hash: string,
  chunks: PaperChunkInput[]
): Promise<{ count: number; modelUsed: string; cacheHit: boolean }> {
  if (chunks.length === 0) {
    return { count: 0, modelUsed: "none", cacheHit: false };
  }

  const db = getDb();
  const preferredModel = isLlmConfigured()
    ? config.geminiEmbeddingModel
    : "local-embedding";

  // Check if vectors already exist for this unchanged document + model + version
  const existing = db
    .prepare(
      `SELECT page_number, section, text, embedding_json, embedding_model
       FROM chunk_vectors
       WHERE sha256_hash = ? AND embedding_version = ?
         AND (embedding_model = ? OR ? = 'local-embedding')
       ORDER BY page_number ASC`
    )
    .all(sha256Hash, config.embeddingVersion, preferredModel, preferredModel) as Array<{
    page_number: number;
    section: string;
    text: string;
    embedding_json: string;
    embedding_model: string;
  }>;

  if (existing.length > 0 && existing.length === chunks.length) {
    runInTransaction((tx) => {
      tx.prepare(`DELETE FROM chunk_vectors WHERE paper_id = ?`).run(paperId);
      const ins = tx.prepare(
        `INSERT INTO chunk_vectors (
          id, chunk_id, paper_id, analysis_id, sha256_hash, page_number, section, text,
          embedding_json, embedding_model, embedding_version, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const now = new Date().toISOString();
      for (let i = 0; i < existing.length; i++) {
        const src = existing[i];
        const ch = chunks[i];
        ins.run(
          crypto.randomUUID(),
          ch.id,
          paperId,
          analysisId,
          sha256Hash,
          src.page_number,
          src.section,
          src.text,
          src.embedding_json,
          src.embedding_model,
          config.embeddingVersion,
          now
        );
      }
    });
    return {
      count: existing.length,
      modelUsed: existing[0].embedding_model,
      cacheHit: true,
    };
  }

  // Generate fresh embeddings in batch
  const { vectors, modelUsed } = await embedTextsBatch(
    chunks.map((c) => c.text),
    true
  );

  runInTransaction((tx) => {
    tx.prepare(`DELETE FROM chunk_vectors WHERE paper_id = ?`).run(paperId);
    const ins = tx.prepare(
      `INSERT INTO chunk_vectors (
        id, chunk_id, paper_id, analysis_id, sha256_hash, page_number, section, text,
        embedding_json, embedding_model, embedding_version, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const now = new Date().toISOString();
    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      ins.run(
        crypto.randomUUID(),
        ch.id,
        paperId,
        analysisId,
        sha256Hash,
        ch.pageNumber,
        ch.section,
        ch.text,
        JSON.stringify(vectors[i] ?? []),
        modelUsed,
        config.embeddingVersion,
        now
      );
    }
  });

  return { count: chunks.length, modelUsed, cacheHit: false };
}

export async function semanticSearch(
  analysisId: string,
  query: string,
  options: { paperId?: string; topK?: number } = {}
): Promise<SemanticSearchResult[]> {
  const db = getDb();
  const topK = Math.max(1, Math.min(20, options.topK ?? config.ragTopK));

  const rows = options.paperId
    ? (db
        .prepare(
          `SELECT cv.chunk_id, cv.paper_id, p.paper_label, p.title as paper_title,
                  cv.page_number, cv.section, cv.text, cv.embedding_json, cv.embedding_model
           FROM chunk_vectors cv
           JOIN papers p ON p.id = cv.paper_id
           WHERE cv.analysis_id = ? AND cv.paper_id = ?`
        )
        .all(analysisId, options.paperId) as Array<{
        chunk_id: string;
        paper_id: string;
        paper_label: string;
        paper_title: string | null;
        page_number: number;
        section: string;
        text: string;
        embedding_json: string;
        embedding_model: string;
      }>)
    : (db
        .prepare(
          `SELECT cv.chunk_id, cv.paper_id, p.paper_label, p.title as paper_title,
                  cv.page_number, cv.section, cv.text, cv.embedding_json, cv.embedding_model
           FROM chunk_vectors cv
           JOIN papers p ON p.id = cv.paper_id
           WHERE cv.analysis_id = ?`
        )
        .all(analysisId) as Array<{
        chunk_id: string;
        paper_id: string;
        paper_label: string;
        paper_title: string | null;
        page_number: number;
        section: string;
        text: string;
        embedding_json: string;
        embedding_model: string;
      }>);

  if (rows.length === 0) return [];

  const usesGeminiVectors = rows[0].embedding_model === config.geminiEmbeddingModel;
  const { vectors } = await embedTextsBatch([query], usesGeminiVectors);
  const queryVec = vectors[0] ?? [];

  const scored: SemanticSearchResult[] = rows.map((r) => {
    const vec = JSON.parse(r.embedding_json) as number[];
    const score =
      vec.length === queryVec.length
        ? Number(cosineSimilarity(queryVec, vec).toFixed(4))
        : 0;
    return {
      chunkId: r.chunk_id,
      paperId: r.paper_id,
      paperLabel: r.paper_label,
      paperTitle: r.paper_title || r.paper_label,
      pageNumber: r.page_number,
      section: r.section,
      passage: r.text,
      score,
      embeddingModel: r.embedding_model,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

export async function answerQuestionWithRag(
  analysisId: string,
  question: string,
  options: { paperId?: string; topK?: number } = {}
): Promise<RagAnswerResponse> {
  const sources = await semanticSearch(analysisId, question, options);
  const embeddingModel = sources[0]?.embeddingModel ?? "none";

  if (sources.length === 0 || sources[0].score < 0.12) {
    return {
      question,
      answer:
        "Insufficient supporting evidence in the uploaded collection to answer this question reliably.",
      grounded: false,
      embeddingModel,
      sources,
    };
  }

  if (!isLlmConfigured()) {
    return {
      question,
      answer:
        "LLM_API_KEY is not configured. Showing the most relevant retrieved passages below without AI synthesis.",
      grounded: true,
      embeddingModel,
      sources,
    };
  }

  const evidenceContext = sources
    .map(
      (s, idx) =>
        `[Source ${idx + 1}: ${s.paperLabel} (${s.paperTitle}), Page ${s.pageNumber}, Section: ${s.section}]\n${s.passage}`
    )
    .join("\n\n---\n\n");

  const llmRes = await generateContent(
    `You are a strict RAG research assistant. Answer the user's question using ONLY the provided evidence passages.
Rules:
1. Cite every factual claim inline using [P#, p.#] (for example, [P1, p.2]).
2. If the provided passages do not contain enough evidence to answer, state: "Insufficient supporting evidence in the uploaded collection."
3. Never invent facts, numbers, or page numbers.`,
    `Question: ${question}\n\nRetrieved Evidence Passages:\n\n${evidenceContext}`,
    { temperature: 0.1, timeoutMs: 25000 }
  );

  if (!llmRes.ok || !llmRes.text) {
    return {
      question,
      answer: `Could not generate grounded response: ${llmRes.error || "LLM error"}. Retrieved passages are shown below.`,
      grounded: false,
      embeddingModel,
      sources,
    };
  }

  return {
    question,
    answer: llmRes.text,
    grounded: true,
    embeddingModel,
    tokenUsage: llmRes.tokenUsage,
    sources,
  };
}
