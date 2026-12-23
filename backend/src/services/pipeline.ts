import crypto from "node:crypto";
import { config } from "../config.js";
import { getDb, runInTransaction } from "../db.js";
import { ExtractedPaperData } from "../schemas.js";
import { parsePdfFile } from "./pdf.js";
import { extractPaperProfile } from "./extraction.js";
import { isLlmConfigured } from "./llm_client.js";
import { AnalysedPaperInput, buildCollectionComparison } from "./comparison.js";
import { computeGapAnalysis, GapAnalysisResult } from "./gaps.js";
import { indexPaperVectors } from "./rag.js";

const runningAnalyses = new Set<string>();

export function isAnalysisRunning(analysisId: string): boolean {
  return runningAnalyses.has(analysisId);
}

export function getActiveModelIdentifier(): string {
  return isLlmConfigured() ? config.llmModel : "deterministic-fallback";
}

export function computeCollectionCacheKey(analysisId: string): string {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT sha256_hash FROM papers
       WHERE analysis_id = ? AND status = 'completed'
       ORDER BY sha256_hash ASC`
    )
    .all(analysisId) as Array<{ sha256_hash: string }>;

  const payload = `${rows.map((r) => r.sha256_hash).join(",")}|${getActiveModelIdentifier()}|${
    config.promptVersion
  }|${config.analysisVersion}`;
  return crypto.createHash("sha256").update(payload).digest("hex");
}

function setAnalysisProgress(analysisId: string, percent: number, stage: string) {
  const db = getDb();
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  db.prepare(
    `UPDATE analyses SET progress_percent = ?, progress_stage = ?, updated_at = ? WHERE id = ?`
  ).run(clamped, stage, new Date().toISOString(), analysisId);
}

function updateAnalysisCounts(analysisId: string) {
  const db = getDb();
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) as uploaded,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as analysed,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed
      FROM papers WHERE analysis_id = ?`
    )
    .get(analysisId) as { uploaded: number; analysed: number; failed: number };

  db.prepare(
    `UPDATE analyses
     SET uploaded_count = ?, analysed_count = ?, failed_count = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    counts.uploaded ?? 0,
    counts.analysed ?? 0,
    counts.failed ?? 0,
    new Date().toISOString(),
    analysisId
  );
}

export function loadAnalysedPapers(analysisId: string): AnalysedPaperInput[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, paper_label, filename, title, authors, year, extracted_json
       FROM papers
       WHERE analysis_id = ? AND status = 'completed'
       ORDER BY created_at ASC`
    )
    .all(analysisId) as Array<{
    id: string;
    paper_label: string;
    filename: string;
    title: string | null;
    authors: string | null;
    year: string | null;
    extracted_json: string | null;
  }>;

  return rows.map((r) => {
    const extracted = JSON.parse(r.extracted_json || "{}") as ExtractedPaperData;
    const evRows = db
      .prepare(
        `SELECT id, paper_id, page_number, section, field, passage
         FROM evidence WHERE paper_id = ? AND verified = 1`
      )
      .all(r.id) as Array<{
      id: string;
      paper_id: string;
      page_number: number;
      section: string;
      field: string;
      passage: string;
    }>;

    return {
      id: r.id,
      paperLabel: r.paper_label,
      filename: r.filename,
      title: r.title || extracted.title || r.filename,
      authors: r.authors || extracted.authors || "Not specified in the paper",
      year: r.year || extracted.year || "Not specified in the paper",
      extracted,
      evidence: evRows.map((e) => ({
        id: e.id,
        paperId: e.paper_id,
        pageNumber: e.page_number,
        section: e.section,
        field: e.field,
        passage: e.passage,
      })),
    };
  });
}

async function tryReuseCachedPaper(paper: {
  id: string;
  analysis_id: string;
  sha256_hash: string;
}): Promise<boolean> {
  const db = getDb();
  const modelId = getActiveModelIdentifier();

  const cached = db
    .prepare(
      `SELECT p.id as source_paper_id, p.page_count, p.title, p.authors, p.year, p.abstract,
              p.extracted_json, p.warnings_json,
              s.objectives, s.problem_statement, s.methodology, s.algorithms_models,
              s.datasets, s.metrics, s.results, s.limitations, s.future_work,
              s.structured_summary_json, s.token_usage_json
       FROM papers p
       JOIN paper_summaries s ON s.paper_id = p.id
       WHERE p.sha256_hash = ?
         AND p.status = 'completed'
         AND p.id != ?
         AND s.model_identifier = ?
         AND s.prompt_version = ?
       ORDER BY s.created_at DESC
       LIMIT 1`
    )
    .get(
      paper.sha256_hash,
      paper.id,
      modelId,
      config.promptVersion
    ) as Record<string, string | number | null> | undefined;

  if (!cached) return false;

  const sourcePaperId = String(cached.source_paper_id);
  const sourceChunks = db
    .prepare(`SELECT id, page_number, section, text FROM chunks WHERE paper_id = ?`)
    .all(sourcePaperId) as Array<{
    id: string;
    page_number: number;
    section: string;
    text: string;
  }>;

  const sourceEvidence = db
    .prepare(
      `SELECT page_number, section, field, passage, chunk_id, verified
       FROM evidence WHERE paper_id = ?`
    )
    .all(sourcePaperId) as Array<{
    page_number: number;
    section: string;
    field: string;
    passage: string;
    chunk_id: string | null;
    verified: number;
  }>;

  if (sourceChunks.length === 0) return false;

  const clonedChunks: Array<{ id: string; pageNumber: number; section: string; text: string }> = [];

  runInTransaction((tx) => {
    tx.prepare(`DELETE FROM chunks WHERE paper_id = ?`).run(paper.id);
    tx.prepare(`DELETE FROM evidence WHERE paper_id = ?`).run(paper.id);
    tx.prepare(`DELETE FROM paper_summaries WHERE paper_id = ?`).run(paper.id);

    const chunkMap = new Map<string, string>();
    const insertChunk = tx.prepare(
      `INSERT INTO chunks (id, paper_id, page_number, section, text) VALUES (?, ?, ?, ?, ?)`
    );
    for (const ch of sourceChunks) {
      const newChunkId = crypto.randomUUID();
      chunkMap.set(ch.id, newChunkId);
      insertChunk.run(newChunkId, paper.id, ch.page_number, ch.section, ch.text);
      clonedChunks.push({
        id: newChunkId,
        pageNumber: ch.page_number,
        section: ch.section,
        text: ch.text,
      });
    }

    const insertEv = tx.prepare(
      `INSERT INTO evidence (id, paper_id, analysis_id, page_number, section, field, passage, chunk_id, verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const ev of sourceEvidence) {
      const mappedChunkId = ev.chunk_id ? (chunkMap.get(ev.chunk_id) ?? null) : null;
      insertEv.run(
        crypto.randomUUID(),
        paper.id,
        paper.analysis_id,
        ev.page_number,
        ev.section,
        ev.field,
        ev.passage,
        mappedChunkId,
        ev.verified
      );
    }

    tx.prepare(
      `INSERT INTO paper_summaries (
        id, paper_id, sha256_hash, objectives, problem_statement, methodology,
        algorithms_models, datasets, metrics, results, limitations, future_work,
        structured_summary_json, model_identifier, prompt_version, token_usage_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      paper.id,
      paper.sha256_hash,
      cached.objectives,
      cached.problem_statement,
      cached.methodology,
      cached.algorithms_models,
      cached.datasets,
      cached.metrics,
      cached.results,
      cached.limitations,
      cached.future_work,
      cached.structured_summary_json,
      modelId,
      config.promptVersion,
      cached.token_usage_json,
      new Date().toISOString()
    );

    tx.prepare(
      `UPDATE papers
       SET status = 'completed',
           extraction_status = 'completed',
           cache_hit = 1,
           page_count = ?,
           title = ?,
           authors = ?,
           year = ?,
           abstract = ?,
           extracted_json = ?,
           warnings_json = ?
       WHERE id = ?`
    ).run(
      cached.page_count,
      cached.title,
      cached.authors,
      cached.year,
      cached.abstract,
      cached.extracted_json,
      cached.warnings_json,
      paper.id
    );
  });

  await indexPaperVectors(paper.id, paper.analysis_id, paper.sha256_hash, clonedChunks);
  return true;
}

async function processSinglePaper(
  paper: {
    id: string;
    analysis_id: string;
    file_path: string;
    filename: string;
    sha256_hash: string;
  },
  forceReextract = false
) {
  const db = getDb();

  try {
    if (!forceReextract && (await tryReuseCachedPaper(paper))) {
      updateAnalysisCounts(paper.analysis_id);
      return;
    }

    db.prepare(
      `UPDATE papers SET status = 'extracting', extraction_status = 'extracting', cache_hit = 0, error_message = NULL WHERE id = ?`
    ).run(paper.id);

    const parsed = await parsePdfFile(paper.file_path, paper.id, config.maxPages);

    if (parsed.isScannedLikely) {
      db.prepare(
        `UPDATE papers
         SET status = 'failed',
             extraction_status = 'failed',
             page_count = ?,
             error_message = ?,
             warnings_json = ?
         WHERE id = ?`
      ).run(
        parsed.pageCount,
        "Scanned or image-only PDF: insufficient extractable text and OCR is disabled.",
        JSON.stringify(parsed.warnings),
        paper.id
      );
      updateAnalysisCounts(paper.analysis_id);
      return;
    }

    db.prepare(
      `UPDATE papers SET status = 'analysing', extraction_status = 'analysing', page_count = ? WHERE id = ?`
    ).run(parsed.pageCount, paper.id);

    const extraction = await extractPaperProfile(
      paper.id,
      paper.analysis_id,
      parsed.pages,
      parsed.chunks
    );

    const allWarnings = [...parsed.warnings, ...extraction.warnings];
    const modelId = extraction.usedLlm ? config.llmModel : "deterministic-fallback";

    await indexPaperVectors(paper.id, paper.analysis_id, paper.sha256_hash, parsed.chunks);

    runInTransaction((tx) => {
      tx.prepare(`DELETE FROM chunks WHERE paper_id = ?`).run(paper.id);
      const insertChunk = tx.prepare(
        `INSERT INTO chunks (id, paper_id, page_number, section, text) VALUES (?, ?, ?, ?, ?)`
      );
      for (const ch of parsed.chunks) {
        insertChunk.run(ch.id, paper.id, ch.pageNumber, ch.section, ch.text);
      }

      tx.prepare(`DELETE FROM evidence WHERE paper_id = ?`).run(paper.id);
      const insertEv = tx.prepare(
        `INSERT INTO evidence (id, paper_id, analysis_id, page_number, section, field, passage, chunk_id, verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const ev of extraction.evidence) {
        insertEv.run(
          ev.id,
          ev.paperId,
          ev.analysisId,
          ev.pageNumber,
          ev.section,
          ev.field,
          ev.passage,
          ev.chunkId,
          ev.verified ? 1 : 0
        );
      }

      tx.prepare(`DELETE FROM paper_summaries WHERE paper_id = ?`).run(paper.id);
      tx.prepare(
        `INSERT INTO paper_summaries (
          id, paper_id, sha256_hash, objectives, problem_statement, methodology,
          algorithms_models, datasets, metrics, results, limitations, future_work,
          structured_summary_json, model_identifier, prompt_version, token_usage_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        paper.id,
        paper.sha256_hash,
        extraction.data.objective,
        extraction.data.problem_statement,
        extraction.data.methodology,
        extraction.data.algorithms_models,
        extraction.data.datasets,
        extraction.data.metrics,
        extraction.data.results,
        extraction.data.limitations,
        extraction.data.future_work,
        JSON.stringify(extraction.data),
        modelId,
        config.promptVersion,
        extraction.tokenUsage ? JSON.stringify(extraction.tokenUsage) : null,
        new Date().toISOString()
      );

      tx.prepare(
        `UPDATE papers
         SET status = 'completed',
             extraction_status = 'completed',
             cache_hit = 0,
             title = ?,
             authors = ?,
             year = ?,
             abstract = ?,
             extracted_json = ?,
             warnings_json = ?
         WHERE id = ?`
      ).run(
        extraction.data.title,
        extraction.data.authors,
        extraction.data.year,
        extraction.data.abstract,
        JSON.stringify(extraction.data),
        JSON.stringify(allWarnings),
        paper.id
      );
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    db.prepare(
      `UPDATE papers SET status = 'failed', extraction_status = 'failed', error_message = ? WHERE id = ?`
    ).run(msg, paper.id);
  } finally {
    updateAnalysisCounts(paper.analysis_id);
  }
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length > 0) {
      const next = queue.shift();
      if (next) await worker(next);
    }
  });
  await Promise.all(workers);
}

export function getCachedGapAnalysis(analysisId: string): GapAnalysisResult | null {
  const db = getDb();
  const cacheKey = computeCollectionCacheKey(analysisId);
  const row = db
    .prepare(
      `SELECT gaps_json FROM collection_analyses
       WHERE analysis_id = ? AND analysis_type = 'gaps' AND cache_key = ?
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(analysisId, cacheKey) as { gaps_json: string | null } | undefined;

  if (!row?.gaps_json) return null;
  try {
    return JSON.parse(row.gaps_json) as GapAnalysisResult;
  } catch {
    return null;
  }
}

export function saveGapAnalysisCache(analysisId: string, gapResult: GapAnalysisResult) {
  const db = getDb();
  const cacheKey = computeCollectionCacheKey(analysisId);
  runInTransaction((tx) => {
    tx.prepare(
      `DELETE FROM collection_analyses WHERE analysis_id = ? AND analysis_type = 'gaps'`
    ).run(analysisId);
    tx.prepare(
      `INSERT INTO collection_analyses (
        id, analysis_id, analysis_type, cache_key, gaps_json, analysis_version, created_at
      ) VALUES (?, ?, 'gaps', ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      analysisId,
      cacheKey,
      JSON.stringify(gapResult),
      config.analysisVersion,
      new Date().toISOString()
    );
  });
}

export async function runAnalysisPipeline(analysisId: string, onlyPaperId?: string) {
  if (runningAnalyses.has(analysisId)) return;
  runningAnalyses.add(analysisId);
  const db = getDb();

  try {
    db.prepare(
      `UPDATE analyses SET status = 'processing', progress_percent = 5, progress_stage = 'Starting paper extraction...', error_message = NULL, updated_at = ? WHERE id = ?`
    ).run(new Date().toISOString(), analysisId);

    const papersToProcess = onlyPaperId
      ? (db
          .prepare(
            `SELECT id, analysis_id, file_path, filename, sha256_hash FROM papers WHERE id = ? AND analysis_id = ?`
          )
          .all(onlyPaperId, analysisId) as Array<{
          id: string;
          analysis_id: string;
          file_path: string;
          filename: string;
          sha256_hash: string;
        }>)
      : (db
          .prepare(
            `SELECT id, analysis_id, file_path, filename, sha256_hash FROM papers
             WHERE analysis_id = ? AND status IN ('queued', 'failed')
             ORDER BY created_at ASC`
          )
          .all(analysisId) as Array<{
          id: string;
          analysis_id: string;
          file_path: string;
          filename: string;
          sha256_hash: string;
        }>);

    let finishedPapers = 0;
    const totalToProcess = Math.max(1, papersToProcess.length);
    await runWithConcurrency(papersToProcess, config.llmConcurrency, async (p) => {
      await processSinglePaper(p, Boolean(onlyPaperId));
      finishedPapers++;
      const pct = 5 + Math.round((finishedPapers / totalToProcess) * 60);
      setAnalysisProgress(
        analysisId,
        pct,
        `Processed ${finishedPapers} of ${totalToProcess} paper(s)...`
      );
    });

    updateAnalysisCounts(analysisId);

    const counts = db
      .prepare(`SELECT uploaded_count, analysed_count, failed_count FROM analyses WHERE id = ?`)
      .get(analysisId) as {
      uploaded_count: number;
      analysed_count: number;
      failed_count: number;
    };

    const analysedPapers = loadAnalysedPapers(analysisId);

    if (analysedPapers.length >= 1) {
      const cacheKey = computeCollectionCacheKey(analysisId);
      setAnalysisProgress(analysisId, 72, "Computing embeddings & paper comparisons...");

      // Check cached collection comparison
      const cachedComp = db
        .prepare(
          `SELECT comparison_json FROM collection_analyses
           WHERE analysis_id = ? AND analysis_type = 'comparison' AND cache_key = ?
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(analysisId, cacheKey) as { comparison_json: string | null } | undefined;

      if (!cachedComp?.comparison_json) {
        const comparison = await buildCollectionComparison(analysedPapers);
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
      }

      // Compute or reuse gap analysis
      setAnalysisProgress(analysisId, 88, "Analyzing knowledge gaps & coverage matrix...");
      let gapResult = getCachedGapAnalysis(analysisId);
      if (!gapResult) {
        gapResult = await computeGapAnalysis(
          analysedPapers,
          counts.uploaded_count,
          counts.failed_count
        );
        saveGapAnalysisCache(analysisId, gapResult);
      }

      runInTransaction((tx) => {
        tx.prepare(`DELETE FROM theme_coverage WHERE analysis_id = ?`).run(analysisId);
        const insertCov = tx.prepare(
          `INSERT INTO theme_coverage (id, analysis_id, theme_id, theme_name, category, aliases_json, paper_id, state, evidence_ids_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const theme of gapResult!.themes) {
          for (const cell of theme.cells) {
            insertCov.run(
              crypto.randomUUID(),
              analysisId,
              theme.themeId,
              theme.themeName,
              theme.category,
              JSON.stringify(theme.aliases),
              cell.paperId,
              cell.state,
              JSON.stringify(cell.evidenceIds)
            );
          }
        }

        tx.prepare(`DELETE FROM potential_gaps WHERE analysis_id = ?`).run(analysisId);
        const insertGap = tx.prepare(
          `INSERT INTO potential_gaps (id, analysis_id, title, category, kind, description, present_count, unknown_count, analysed_count, uploaded_count, failed_count, supporting_evidence_ids_json, limitations_json, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        for (const g of [...gapResult!.gaps, ...gapResult!.futureWorkDirections]) {
          insertGap.run(
            `${analysisId}:${g.id}`,
            analysisId,
            g.title,
            g.category,
            g.kind,
            g.description,
            g.presentCount,
            g.unknownCount,
            g.analysedCount,
            g.uploadedCount,
            g.failedCount,
            JSON.stringify(g.supportingEvidenceIds),
            JSON.stringify(g.limitations),
            g.status
          );
        }
      });
    }

    db.prepare(
      `UPDATE analyses SET status = 'completed', progress_percent = 100, progress_stage = 'Completed', updated_at = ? WHERE id = ?`
    ).run(new Date().toISOString(), analysisId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    db.prepare(
      `UPDATE analyses SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ?`
    ).run(msg, new Date().toISOString(), analysisId);
  } finally {
    runningAnalyses.delete(analysisId);
  }
}
