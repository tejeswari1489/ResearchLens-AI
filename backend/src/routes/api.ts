import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import multer from "multer";
import { config } from "../config.js";
import { getDb, runInTransaction } from "../db.js";
import { getUserFromRequest } from "./auth.js";
import { isLlmConfigured } from "../services/llm_client.js";
import { buildCollectionComparison, compareTwoPapers } from "../services/comparison.js";
import { computeGapAnalysis } from "../services/gaps.js";
import { answerQuestionWithRag, semanticSearch } from "../services/rag.js";
import {
  computeCollectionCacheKey,
  getCachedGapAnalysis,
  loadAnalysedPapers,
  runAnalysisPipeline,
  saveGapAnalysisCache,
} from "../services/pipeline.js";

export const apiRouter = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.maxFileMb * 1024 * 1024,
    files: config.maxFiles,
  },
});

export function validatePdfBuffer(
  filename: string,
  mimetype: string,
  buffer: Buffer
): string | null {
  if (!filename.toLowerCase().endsWith(".pdf")) {
    return "Invalid file extension: only .pdf files are accepted.";
  }
  const allowedMimes = ["application/pdf", "application/x-pdf", "application/octet-stream"];
  if (mimetype && !allowedMimes.includes(mimetype.toLowerCase())) {
    return `Invalid MIME type (${mimetype}): expected application/pdf.`;
  }
  if (buffer.length < 5 || buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    return "Invalid PDF signature: file header does not start with %PDF-.";
  }
  if (buffer.length > config.maxFileMb * 1024 * 1024) {
    return `File exceeds maximum size of ${config.maxFileMb} MB.`;
  }
  return null;
}

apiRouter.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    llmConfigured: isLlmConfigured(),
    llmModel: config.llmModel,
    limits: {
      maxFiles: config.maxFiles,
      maxFileMb: config.maxFileMb,
      maxPages: config.maxPages,
    },
  });
});

apiRouter.post("/analyses", (req, res) => {
  const db = getDb();
  const user = getUserFromRequest(req);
  const id = crypto.randomUUID();
  const title =
    typeof req.body?.title === "string" && req.body.title.trim()
      ? req.body.title.trim().slice(0, 120)
      : `Literature Analysis ${new Date().toLocaleDateString()}`;
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO analyses (id, user_id, title, created_at, updated_at, status, uploaded_count, analysed_count, failed_count)
     VALUES (?, ?, ?, ?, ?, 'draft', 0, 0, 0)`
  ).run(id, user?.id ?? null, title, createdAt, createdAt);

  res.status(201).json({
    id,
    user_id: user?.id ?? null,
    title,
    created_at: createdAt,
    status: "draft",
    uploaded_count: 0,
    analysed_count: 0,
    failed_count: 0,
  });
});

apiRouter.get("/analyses", (req, res) => {
  const db = getDb();
  const user = getUserFromRequest(req);
  const rows = user
    ? db
        .prepare(
          `SELECT * FROM analyses WHERE user_id = ? OR user_id IS NULL ORDER BY COALESCE(updated_at, created_at) DESC`
        )
        .all(user.id)
    : db
        .prepare(`SELECT * FROM analyses ORDER BY COALESCE(updated_at, created_at) DESC`)
        .all();
  res.json({ analyses: rows });
});

apiRouter.get("/dashboard", (req, res) => {
  const db = getDb();
  const user = getUserFromRequest(req);
  const userFilter = user ? `AND (a.user_id = ? OR a.user_id IS NULL)` : "";
  const params = user ? [user.id] : [];

  const papersRow = db
    .prepare(
      `SELECT COUNT(*) as cnt
       FROM papers p
       JOIN analyses a ON a.id = p.analysis_id
       WHERE p.status = 'completed' ${userFilter}`
    )
    .get(...params) as { cnt: number };

  const topicsRow = db
    .prepare(
      `SELECT COUNT(DISTINCT tc.theme_name) as cnt
       FROM theme_coverage tc
       JOIN analyses a ON a.id = tc.analysis_id
       WHERE 1=1 ${userFilter}`
    )
    .get(...params) as { cnt: number };

  const compRowCount = db
    .prepare(
      `SELECT COUNT(*) as cnt
       FROM comparisons c
       JOIN analyses a ON a.id = c.analysis_id
       WHERE 1=1 ${userFilter}`
    )
    .get(...params) as { cnt: number };

  const gapsRowCount = db
    .prepare(
      `SELECT COUNT(*) as cnt
       FROM potential_gaps g
       JOIN analyses a ON a.id = g.analysis_id
       WHERE g.status = 'potential_gap' ${userFilter}`
    )
    .get(...params) as { cnt: number };

  const latestCompleted = db
    .prepare(
      `SELECT a.id, a.title, a.analysed_count, a.uploaded_count, a.created_at
       FROM analyses a
       WHERE a.status = 'completed' AND a.analysed_count >= 1 ${userFilter}
       ORDER BY COALESCE(a.updated_at, a.created_at) DESC
       LIMIT 1`
    )
    .get(...params) as
    | {
        id: string;
        title: string;
        analysed_count: number;
        uploaded_count: number;
        created_at: string;
      }
    | undefined;

  let comparisonPreview: unknown = null;
  let gapPreview: unknown = null;
  let evidencePreview: unknown = null;

  if (latestCompleted) {
    const comp = db
      .prepare(`SELECT tables_json, summaries_json FROM comparisons WHERE analysis_id = ? LIMIT 1`)
      .get(latestCompleted.id) as
      | { tables_json: string; summaries_json: string }
      | undefined;
    if (comp) {
      const summaries = JSON.parse(comp.summaries_json || "{}");
      const paperRows = db
        .prepare(
          `SELECT id, paper_label, title, extracted_json
           FROM papers
           WHERE analysis_id = ? AND status = 'completed'
           ORDER BY created_at ASC
           LIMIT 3`
        )
        .all(latestCompleted.id) as Array<{
        id: string;
        paper_label: string;
        title: string | null;
        extracted_json: string | null;
      }>;

      comparisonPreview = {
        analysisId: latestCompleted.id,
        analysisTitle: latestCompleted.title,
        aiSummary: summaries.aiInterpretation || "",
        papers: paperRows.map((p) => {
          const ex = JSON.parse(p.extracted_json || "{}");
          return {
            paperLabel: p.paper_label,
            title: p.title || p.paper_label,
            objective: ex.objective || "Not specified in the paper",
            methodology: ex.methodology || "Not specified in the paper",
            dataset: ex.datasets || "Not specified in the paper",
            results: ex.results || "Not specified in the paper",
            limitations: ex.limitations || "Not specified in the paper",
          };
        }),
      };
    }

    const gapCache = db
      .prepare(
        `SELECT gaps_json FROM collection_analyses
         WHERE analysis_id = ? AND analysis_type = 'gaps'
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(latestCompleted.id) as { gaps_json: string | null } | undefined;

    if (gapCache?.gaps_json) {
      const parsedGaps = JSON.parse(gapCache.gaps_json);
      gapPreview = {
        analysisId: latestCompleted.id,
        analysisTitle: latestCompleted.title,
        analysedCount: parsedGaps.analysedCount ?? latestCompleted.analysed_count,
        themes: (parsedGaps.themes ?? []).slice(0, 6),
        gaps: (parsedGaps.gaps ?? []).slice(0, 2),
      };
    }

    const ev = db
      .prepare(
        `SELECT e.id, e.paper_id, e.page_number, e.section, e.field, e.passage,
                p.paper_label, p.filename, p.title as paper_title
         FROM evidence e
         JOIN papers p ON p.id = e.paper_id
         WHERE e.analysis_id = ? AND e.verified = 1 AND length(e.passage) >= 40
         ORDER BY e.page_number ASC
         LIMIT 1`
      )
      .get(latestCompleted.id);
    if (ev) {
      evidencePreview = ev;
    }
  }

  res.json({
    stats: {
      totalPapersAnalyzed: papersRow?.cnt ?? 0,
      researchTopicsIdentified: topicsRow?.cnt ?? 0,
      comparisonsGenerated: compRowCount?.cnt ?? 0,
      potentialResearchGaps: gapsRowCount?.cnt ?? 0,
    },
    latestCompletedAnalysis: latestCompleted ?? null,
    comparisonPreview,
    gapPreview,
    evidencePreview,
  });
});

apiRouter.post("/analyses/:id/papers", (req, res) => {
  upload.array("files", config.maxFiles)(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message });
    }

    const analysisId = String(req.params.id);
    const db = getDb();
    const analysis = db.prepare(`SELECT id FROM analyses WHERE id = ?`).get(analysisId);
    if (!analysis) {
      return res.status(404).json({ error: "Analysis not found." });
    }

    const files = (req.files as Express.Multer.File[]) ?? [];
    if (files.length === 0) {
      return res.status(400).json({ error: "No PDF files provided." });
    }

    const existingPapers = db
      .prepare(`SELECT id, sha256_hash FROM papers WHERE analysis_id = ?`)
      .all(analysisId) as Array<{ id: string; sha256_hash: string }>;

    const existingHashes = new Set(existingPapers.map((p) => p.sha256_hash));
    let currentCount = existingPapers.length;

    const accepted: Array<Record<string, unknown>> = [];
    const rejected: Array<{ filename: string; reason: string }> = [];

    for (const file of files) {
      if (currentCount >= config.maxFiles) {
        rejected.push({
          filename: file.originalname,
          reason: `Maximum limit of ${config.maxFiles} files per analysis reached.`,
        });
        continue;
      }

      const validationErr = validatePdfBuffer(file.originalname, file.mimetype, file.buffer);
      if (validationErr) {
        rejected.push({ filename: file.originalname, reason: validationErr });
        continue;
      }

      const sha256 = crypto.createHash("sha256").update(file.buffer).digest("hex");
      if (existingHashes.has(sha256)) {
        rejected.push({
          filename: file.originalname,
          reason: "Duplicate file detected (matching SHA-256 content hash).",
        });
        continue;
      }

      existingHashes.add(sha256);
      currentCount++;

      const paperId = crypto.randomUUID();
      const paperLabel = `P${currentCount}`;
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
      const filePath = path.join(config.uploadDir, `${paperId}_${safeName}`);
      fs.writeFileSync(filePath, file.buffer);

      db.prepare(
        `INSERT INTO papers (id, analysis_id, filename, paper_label, sha256_hash, file_path, file_size_bytes, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?)`
      ).run(
        paperId,
        analysisId,
        file.originalname,
        paperLabel,
        sha256,
        filePath,
        file.size,
        new Date().toISOString()
      );

      accepted.push({
        id: paperId,
        filename: file.originalname,
        paper_label: paperLabel,
        status: "queued",
        file_size_bytes: file.size,
      });
    }

    db.prepare(`UPDATE analyses SET uploaded_count = ? WHERE id = ?`).run(currentCount, analysisId);

    res.status(accepted.length > 0 ? 201 : 200).json({
      accepted,
      rejected,
    });
  });
});

apiRouter.delete("/papers/:paperId", (req, res) => {
  const db = getDb();
  const paper = db
    .prepare(`SELECT id, analysis_id, file_path FROM papers WHERE id = ?`)
    .get(String(req.params.paperId)) as
    | { id: string; analysis_id: string; file_path: string }
    | undefined;

  if (!paper) {
    return res.status(404).json({ error: "Paper not found." });
  }

  try {
    if (fs.existsSync(paper.file_path)) fs.unlinkSync(paper.file_path);
  } catch {
    // Ignore file cleanup errors
  }

  db.prepare(`DELETE FROM papers WHERE id = ?`).run(paper.id);
  const countRow = db
    .prepare(`SELECT COUNT(*) as cnt FROM papers WHERE analysis_id = ?`)
    .get(paper.analysis_id) as { cnt: number };
  db.prepare(`UPDATE analyses SET uploaded_count = ? WHERE id = ?`).run(
    countRow.cnt,
    paper.analysis_id
  );

  res.json({ deleted: true, id: paper.id });
});

apiRouter.post("/analyses/:id/process", (req, res) => {
  const analysisId = String(req.params.id);
  const db = getDb();
  const analysis = db.prepare(`SELECT id FROM analyses WHERE id = ?`).get(analysisId);
  if (!analysis) {
    return res.status(404).json({ error: "Analysis not found." });
  }

  const paperCount = db
    .prepare(`SELECT COUNT(*) as cnt FROM papers WHERE analysis_id = ?`)
    .get(analysisId) as { cnt: number };
  if (paperCount.cnt === 0) {
    return res.status(400).json({ error: "Upload at least one PDF before starting analysis." });
  }

  void runAnalysisPipeline(analysisId);
  res.status(202).json({ started: true, analysisId });
});

apiRouter.post("/papers/:paperId/retry", (req, res) => {
  const db = getDb();
  const paper = db
    .prepare(`SELECT id, analysis_id FROM papers WHERE id = ?`)
    .get(String(req.params.paperId)) as { id: string; analysis_id: string } | undefined;

  if (!paper) {
    return res.status(404).json({ error: "Paper not found." });
  }

  db.prepare(`UPDATE papers SET status = 'queued', error_message = NULL WHERE id = ?`).run(paper.id);
  void runAnalysisPipeline(paper.analysis_id, paper.id);
  res.status(202).json({ retrying: true, paperId: paper.id });
});

apiRouter.get("/analyses/:id", (req, res) => {
  const db = getDb();
  const analysis = db
    .prepare(`SELECT * FROM analyses WHERE id = ?`)
    .get(String(req.params.id));

  if (!analysis) {
    return res.status(404).json({ error: "Analysis not found." });
  }

  const papers = db
    .prepare(
      `SELECT id, analysis_id, filename, paper_label, file_size_bytes, page_count, status, upload_status, extraction_status, cache_hit, error_message, warnings_json, title, authors, year, extracted_json, created_at
       FROM papers WHERE analysis_id = ? ORDER BY created_at ASC`
    )
    .all(String(req.params.id))
    .map((p: Record<string, unknown>) => ({
      ...p,
      warnings: JSON.parse(String(p.warnings_json || "[]")),
      extracted: p.extracted_json ? JSON.parse(String(p.extracted_json)) : null,
    }));

  res.json({
    analysis,
    papers,
    llmConfigured: isLlmConfigured(),
  });
});

apiRouter.get("/papers/:paperId", (req, res) => {
  const db = getDb();
  const paper = db
    .prepare(`SELECT * FROM papers WHERE id = ?`)
    .get(String(req.params.paperId)) as Record<string, unknown> | undefined;

  if (!paper) {
    return res.status(404).json({ error: "Paper not found." });
  }

  const evidence = db
    .prepare(`SELECT * FROM evidence WHERE paper_id = ? ORDER BY page_number ASC`)
    .all(String(req.params.paperId));

  const chunks = db
    .prepare(`SELECT id, page_number, section, text FROM chunks WHERE paper_id = ? ORDER BY page_number ASC`)
    .all(String(req.params.paperId));

  const summary = db
    .prepare(`SELECT * FROM paper_summaries WHERE paper_id = ?`)
    .get(String(req.params.paperId));

  res.json({
    paper: {
      ...paper,
      warnings: JSON.parse(String(paper.warnings_json || "[]")),
      extracted: paper.extracted_json ? JSON.parse(String(paper.extracted_json)) : null,
    },
    summary: summary ?? null,
    evidence,
    chunks,
  });
});

apiRouter.get("/evidence/:evidenceId", (req, res) => {
  const db = getDb();
  const ev = db
    .prepare(
      `SELECT e.*, p.paper_label, p.filename, p.title as paper_title
       FROM evidence e
       JOIN papers p ON p.id = e.paper_id
       WHERE e.id = ?`
    )
    .get(String(req.params.evidenceId)) as
    | { paper_id: string; page_number: number; [key: string]: unknown }
    | undefined;

  if (!ev) {
    return res.status(404).json({ error: "Evidence passage not found." });
  }

  const pageChunks = db
    .prepare(
      `SELECT section, text FROM chunks WHERE paper_id = ? AND page_number = ? ORDER BY rowid ASC`
    )
    .all(ev.paper_id, ev.page_number) as Array<{ section: string; text: string }>;

  res.json({
    evidence: {
      ...ev,
      page_context: pageChunks.map((c) => c.text).join("\n\n"),
    },
  });
});

apiRouter.get("/papers/:paperId/pdf", (req, res) => {
  const db = getDb();
  const paper = db
    .prepare(`SELECT file_path, filename FROM papers WHERE id = ?`)
    .get(String(req.params.paperId)) as { file_path: string; filename: string } | undefined;

  if (!paper || !fs.existsSync(paper.file_path)) {
    return res.status(404).json({ error: "PDF file not found." });
  }

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `inline; filename="${paper.filename.replace(/"/g, "")}"`
  );
  res.sendFile(path.resolve(paper.file_path));
});

apiRouter.get("/analyses/:id/comparisons", async (req, res) => {
  const analysisId = String(req.params.id);
  const db = getDb();
  const cacheKey = computeCollectionCacheKey(analysisId);

  const cachedRow = db
    .prepare(
      `SELECT comparison_json FROM collection_analyses
       WHERE analysis_id = ? AND analysis_type = 'comparison' AND cache_key = ?
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(analysisId, cacheKey) as { comparison_json: string | null } | undefined;

  if (cachedRow?.comparison_json) {
    const parsed = JSON.parse(cachedRow.comparison_json);
    return res.json({ available: true, ...parsed });
  }

  const analysed = loadAnalysedPapers(analysisId);
  if (analysed.length === 0) {
    return res.json({
      available: false,
      tables: [],
      similarities: [],
      differences: [],
      summaries: { reportedFacts: [], aiInterpretation: "" },
    });
  }

  const comparison = await buildCollectionComparison(analysed);
  runInTransaction((tx) => {
    tx.prepare(`DELETE FROM comparisons WHERE analysis_id = ?`).run(analysisId);
    tx.prepare(
      `INSERT INTO comparisons (id, analysis_id, tables_json, similarities_json, differences_json, summaries_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      analysisId,
      JSON.stringify(comparison.tables),
      JSON.stringify(comparison.similarities),
      JSON.stringify(comparison.differences),
      JSON.stringify({
        ...comparison.summaries,
        embeddingEngine: comparison.embeddingEngine,
        similarityDisclaimer: comparison.similarityDisclaimer,
        pairSimilarities: comparison.pairSimilarities,
        mostSimilarPair: comparison.mostSimilarPair,
        leastSimilarPair: comparison.leastSimilarPair,
        structuredSynthesis: comparison.structuredSynthesis,
        plainComparison: comparison.plainComparison,
      }),
      new Date().toISOString()
    );

    tx.prepare(
      `DELETE FROM collection_analyses WHERE analysis_id = ? AND analysis_type = 'comparison'`
    ).run(analysisId);
    tx.prepare(
      `INSERT INTO collection_analyses (
        id, analysis_id, analysis_type, cache_key, comparison_json, similarity_json, ai_synthesis_json, analysis_version, created_at
      ) VALUES (?, ?, 'comparison', ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      analysisId,
      cacheKey,
      JSON.stringify(comparison),
      JSON.stringify(comparison.pairSimilarities),
      JSON.stringify(comparison.structuredSynthesis),
      config.analysisVersion,
      new Date().toISOString()
    );
  });

  res.json({ available: true, ...comparison });
});

apiRouter.post("/analyses/:id/compare", async (req, res) => {
  const analysisId = String(req.params.id);
  const { paperAId, paperBId } = req.body as { paperAId?: string; paperBId?: string };

  if (!paperAId || !paperBId) {
    return res.status(400).json({ error: "Both paperAId and paperBId are required." });
  }
  if (paperAId === paperBId) {
    return res.status(400).json({ error: "Please select two different papers to compare." });
  }

  const analysed = loadAnalysedPapers(analysisId);
  if (analysed.length < 2) {
    return res.status(400).json({
      error: "At least two successfully analysed papers are required for side-by-side comparison.",
    });
  }

  const paperA = analysed.find((p) => p.id === paperAId);
  const paperB = analysed.find((p) => p.id === paperBId);
  if (!paperA || !paperB) {
    return res.status(404).json({ error: "One or both selected papers were not found." });
  }

  const result = await compareTwoPapers(paperA, paperB);
  res.json(result);
});

apiRouter.post("/analyses/:id/search", async (req, res) => {
  const analysisId = String(req.params.id);
  const { query, paperId, topK } = req.body as {
    query?: string;
    paperId?: string;
    topK?: number;
  };
  if (!query || !query.trim()) {
    return res.status(400).json({ error: "Search query is required." });
  }
  const results = await semanticSearch(analysisId, query.trim(), {
    paperId: paperId || undefined,
    topK: typeof topK === "number" ? topK : undefined,
  });
  res.json({ query: query.trim(), results });
});

apiRouter.post("/analyses/:id/ask", async (req, res) => {
  const analysisId = String(req.params.id);
  const { question, paperId, topK } = req.body as {
    question?: string;
    paperId?: string;
    topK?: number;
  };
  if (!question || !question.trim()) {
    return res.status(400).json({ error: "Question is required." });
  }
  const response = await answerQuestionWithRag(analysisId, question.trim(), {
    paperId: paperId || undefined,
    topK: typeof topK === "number" ? topK : undefined,
  });
  res.json(response);
});

apiRouter.get("/analyses/:id/gaps", async (req, res) => {
  const analysisId = String(req.params.id);
  const db = getDb();
  const analysis = db
    .prepare(`SELECT uploaded_count, analysed_count, failed_count FROM analyses WHERE id = ?`)
    .get(analysisId) as
    | { uploaded_count: number; analysed_count: number; failed_count: number }
    | undefined;

  if (!analysis) {
    return res.status(404).json({ error: "Analysis not found." });
  }

  const cached = getCachedGapAnalysis(analysisId);
  if (cached) {
    return res.json(cached);
  }

  const analysed = loadAnalysedPapers(analysisId);
  const gapResult = await computeGapAnalysis(
    analysed,
    analysis.uploaded_count,
    analysis.failed_count
  );
  saveGapAnalysisCache(analysisId, gapResult);
  res.json(gapResult);
});

apiRouter.get("/analyses/:id/report", async (req, res) => {
  const analysisId = String(req.params.id);
  const db = getDb();
  const analysis = db.prepare(`SELECT * FROM analyses WHERE id = ?`).get(analysisId) as
    | {
        id: string;
        title: string;
        created_at: string;
        status: string;
        uploaded_count: number;
        analysed_count: number;
        failed_count: number;
      }
    | undefined;

  if (!analysis) {
    return res.status(404).json({ error: "Analysis not found." });
  }

  const analysed = loadAnalysedPapers(analysisId);
  const compRow = db
    .prepare(`SELECT * FROM comparisons WHERE analysis_id = ?`)
    .get(analysisId) as Record<string, unknown> | undefined;
  const gaps = await computeGapAnalysis(
    analysed,
    analysis.uploaded_count,
    analysis.failed_count
  );

  res.json({
    analysis,
    papers: analysed,
    comparison: compRow
      ? {
          tables: JSON.parse(String(compRow.tables_json || "[]")),
          similarities: JSON.parse(String(compRow.similarities_json || "[]")),
          differences: JSON.parse(String(compRow.differences_json || "[]")),
          summaries: JSON.parse(String(compRow.summaries_json || "{}")),
        }
      : null,
    gaps,
    generatedAt: new Date().toISOString(),
  });
});

apiRouter.delete("/analyses/:id", (req, res) => {
  const analysisId = String(req.params.id);
  const db = getDb();

  const existing = db.prepare(`SELECT id FROM analyses WHERE id = ?`).get(analysisId);
  if (!existing) {
    return res.status(404).json({ error: "Research collection not found." });
  }

  const papers = db
    .prepare(`SELECT id, file_path FROM papers WHERE analysis_id = ?`)
    .all(analysisId) as Array<{ id: string; file_path: string }>;

  runInTransaction((tx) => {
    // Foreign keys with ON DELETE CASCADE remove papers, paper_summaries,
    // chunks, chunk_vectors, evidence, comparisons, collection_analyses,
    // theme_coverage, and potential_gaps belonging strictly to this analysis_id.
    tx.prepare(`DELETE FROM analyses WHERE id = ?`).run(analysisId);
  });

  // Delete uploaded PDF files only if not referenced by any other collection
  for (const p of papers) {
    try {
      const stillReferenced = db
        .prepare(`SELECT 1 FROM papers WHERE file_path = ? LIMIT 1`)
        .get(p.file_path);
      if (!stillReferenced && fs.existsSync(p.file_path)) {
        fs.unlinkSync(p.file_path);
      }
    } catch {
      // Ignore file cleanup errors
    }
  }

  res.json({ deleted: true, id: analysisId });
});
