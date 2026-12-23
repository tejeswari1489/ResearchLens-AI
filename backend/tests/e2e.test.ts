import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import express from "express";
import { apiRouter } from "../src/routes/api.js";
import { getDb } from "../src/db.js";
import { config } from "../src/config.js";

/**
 * Generates a minimal valid multi-page PDF 1.4 buffer with real extractable text streams.
 */
function buildRealTextPdf(pagesText: string[]): Buffer {
  const objects: string[] = [];
  const pageIds: number[] = [];

  // 1: Catalog, 2: Pages
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objects.push(""); // placeholder for Pages object
  const fontId = 3;
  objects.push(
    `${fontId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`
  );

  let nextId = 4;
  for (const pageText of pagesText) {
    const pageId = nextId++;
    const contentId = nextId++;
    pageIds.push(pageId);

    const lines = pageText.split("\n");
    const streamOps = ["BT", "/F1 11 Tf", "50 750 Td", "14 TL"];
    for (const line of lines) {
      const escaped = line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
      streamOps.push(`(${escaped}) Tj T*`);
    }
    streamOps.push("ET");
    const streamStr = streamOps.join("\n");

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(streamStr, "ascii")} >>\nstream\n${streamStr}\nendstream\nendobj\n`
    );
  }

  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>\nendobj\n`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, "ascii");
}

test("End-to-end API pipeline with 3 real text PDFs, 1 scanned PDF, 1 duplicate, and 1 non-PDF", async () => {
  const prevKey = config.llmApiKey;
  config.llmApiKey = "";
  getDb();
  const app = express();
  app.use(express.json());
  app.use("/api", apiRouter);

  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  const base = `http://127.0.0.1:${port}/api`;

  try {
    // 1. Create analysis
    const createRes = await fetch(`${base}/analyses`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "E2E Clinical NLP Test" }),
    });
    assert.equal(createRes.status, 201);
    const analysis = (await createRes.json()) as { id: string };

    // 2. Build 3 real PDFs + 1 scanned PDF + 1 duplicate + 1 non-PDF
    const pdf1 = buildRealTextPdf([
      "Transformer Models for Clinical Note Classification\nAlice Smith, Bob Lee (2023)\nAbstract\nWe evaluate a Transformer architecture on clinical electronic health record notes.",
      "Methodology\nWe fine-tuned a BERT Transformer model using cross-entropy loss.\nResults\nThe Transformer achieved 86.4% F1 score on MIMIC-III clinical notes.\nConclusion\nTransformer models provide strong accuracy on clinical text.",
    ]);
    const pdf2 = buildRealTextPdf([
      "Attention Mechanisms in Biomedical Document Triage\nCarol Chen (2024)\nAbstract\nThis paper applies self-attention and dense retrieval for biomedical triage.",
      "Methodology\nWe trained a self-attention Transformer model on clinical abstracts.\nResults\nOur approach reached 83.1% F1 score with 42 ms latency.\nConclusion\nSelf-attention improves biomedical triage efficiency.",
    ]);
    const pdf3 = buildRealTextPdf([
      "Graph Neural Networks for Patient Readmission Prediction\nDavid Kim (2022)\nAbstract\nWe study Graph Neural Networks on structured hospital visit graphs.",
      "Methodology\nWe constructed a Graph Neural Network (GNN) over patient encounter graphs.\nResults\nThe GNN achieved 79.5% AUROC on hospital readmission.\nConclusion\nGraph Neural Networks capture relational patient history.\nFuture Work\nEvaluating real-world deployment in hospital workflows remains open.",
    ]);
    const scannedPdf = buildRealTextPdf(["   "]);

    const form = new FormData();
    form.append("files", new Blob([new Uint8Array(pdf1)], { type: "application/pdf" }), "paper1.pdf");
    form.append("files", new Blob([new Uint8Array(pdf2)], { type: "application/pdf" }), "paper2.pdf");
    form.append("files", new Blob([new Uint8Array(pdf3)], { type: "application/pdf" }), "paper3.pdf");
    form.append("files", new Blob([new Uint8Array(pdf1)], { type: "application/pdf" }), "paper1_dup.pdf");
    form.append("files", new Blob([new Uint8Array(scannedPdf)], { type: "application/pdf" }), "scanned.pdf");
    form.append("files", new Blob(["hello"], { type: "text/plain" }), "notes.txt");

    const uploadRes = await fetch(`${base}/analyses/${analysis.id}/papers`, {
      method: "POST",
      body: form,
    });
    assert.equal(uploadRes.status, 201);
    const uploadJson = (await uploadRes.json()) as {
      accepted: Array<{ id: string; filename: string }>;
      rejected: Array<{ filename: string; reason: string }>;
    };
    assert.equal(uploadJson.accepted.length, 4); // 3 real + 1 scanned
    assert.equal(uploadJson.rejected.length, 2); // 1 duplicate + 1 non-pdf

    // 3. Process analysis
    const procRes = await fetch(`${base}/analyses/${analysis.id}/process`, { method: "POST" });
    assert.equal(procRes.status, 202);

    // Poll until completed
    interface PollState {
      analysis: { status: string; analysed_count: number; failed_count: number };
      papers: Array<{ id: string; paper_label: string; status: string }>;
    }
    let state: PollState | null = null;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 250));
      const getRes = await fetch(`${base}/analyses/${analysis.id}`);
      state = (await getRes.json()) as PollState;
      if (state.analysis.status !== "processing") break;
    }

    assert.ok(state);
    assert.equal(state.analysis.status, "completed");
    assert.equal(state.analysis.analysed_count, 3);
    assert.equal(state.analysis.failed_count, 1);

    const completed = state.papers.filter((p) => p.status === "completed");
    assert.equal(completed.length, 3);

    // 4. Verify comparisons & evidence link
    const compRes = await fetch(`${base}/analyses/${analysis.id}/comparisons`);
    const comp = (await compRes.json()) as {
      available: boolean;
      tables: Array<{ rows: Array<{ citations: Array<{ evidenceId: string }> }> }>;
    };
    assert.equal(comp.available, true);
    const firstEvId = comp.tables[0].rows[0].citations[0]?.evidenceId;
    assert.ok(firstEvId);
    const evRes = await fetch(`${base}/evidence/${firstEvId}`);
    assert.equal(evRes.status, 200);
    const evJson = (await evRes.json()) as {
      evidence: { paper_id: string; page_number: number; page_context: string };
    };
    assert.ok(evJson.evidence.page_context.length > 0);

    // 4b. Verify PDF file serving endpoint for Inspect -> Open PDF at page
    const pdfServeRes = await fetch(`${base}/papers/${evJson.evidence.paper_id}/pdf`);
    assert.equal(pdfServeRes.status, 200);
    assert.equal(pdfServeRes.headers.get("content-type"), "application/pdf");

    // 5. Verify two-paper comparison on two distinct pairs
    const pair1Res = await fetch(`${base}/analyses/${analysis.id}/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paperAId: completed[0].id, paperBId: completed[1].id }),
    });
    assert.equal(pair1Res.status, 200);
    const pair1 = (await pair1Res.json()) as { paperA: { id: string }; paperB: { id: string } };
    assert.equal(pair1.paperB.id, completed[1].id);

    const pair2Res = await fetch(`${base}/analyses/${analysis.id}/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paperAId: completed[0].id, paperBId: completed[2].id }),
    });
    assert.equal(pair2Res.status, 200);
    const pair2 = (await pair2Res.json()) as { paperB: { id: string } };
    assert.equal(pair2.paperB.id, completed[2].id);

    // 6. Verify gaps + R8 block
    const gapsRes = await fetch(`${base}/analyses/${analysis.id}/gaps`);
    const gaps = (await gapsRes.json()) as {
      analysedCount: number;
      gaps: Array<{ title: string; r8Block: { papersAnalysedText: string; disclaimer: string } }>;
    };
    assert.equal(gaps.analysedCount, 3);
    assert.ok(gaps.gaps.length >= 1);
    assert.ok(gaps.gaps[0].r8Block.papersAnalysedText.includes("Papers analysed: 3 (of 4 uploaded; 1 failed or skipped)"));
    assert.equal(gaps.gaps[0].r8Block.disclaimer, "Not a scientifically validated discovery.");

    // 7. Verify persistent storage in paper_summaries & collection_analyses
    const db = getDb();
    const summaryRow = db
      .prepare(`SELECT model_identifier, prompt_version FROM paper_summaries WHERE paper_id = ?`)
      .get(completed[0].id) as { model_identifier: string; prompt_version: string } | undefined;
    assert.ok(summaryRow, "Expected persistent paper_summaries row in SQLite");

    const collRow = db
      .prepare(`SELECT analysis_type, cache_key FROM collection_analyses WHERE analysis_id = ?`)
      .all(analysis.id) as Array<{ analysis_type: string; cache_key: string }>;
    assert.ok(collRow.length >= 2, "Expected cached comparison and gaps rows in collection_analyses");

    // 7b. Verify chunk_vectors storage, semantic search, and grounded RAG
    const vecCountRow = db
      .prepare(`SELECT COUNT(*) as cnt FROM chunk_vectors WHERE analysis_id = ?`)
      .get(analysis.id) as { cnt: number };
    assert.ok(vecCountRow.cnt >= 3, "Expected vector embeddings stored in chunk_vectors");

    const searchRes = await fetch(`${base}/analyses/${analysis.id}/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "Graph Neural Network hospital readmission", topK: 3 }),
    });
    assert.equal(searchRes.status, 200);
    const searchJson = (await searchRes.json()) as {
      results: Array<{ paperLabel: string; pageNumber: number; passage: string; score: number }>;
    };
    assert.ok(searchJson.results.length >= 1, "Expected semantic search results");
    assert.equal(searchJson.results[0].paperLabel, "P3");
    assert.ok(searchJson.results[0].pageNumber >= 1);

    const ragRes = await fetch(`${base}/analyses/${analysis.id}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "What AUROC did the Graph Neural Network achieve?" }),
    });
    assert.equal(ragRes.status, 200);
    const ragJson = (await ragRes.json()) as {
      sources: Array<{ paperLabel: string; pageNumber: number }>;
    };
    assert.ok(ragJson.sources.length >= 1, "Expected RAG response to return source passages");

    // 8. Verify cross-collection cache reuse when uploading an unchanged PDF to a new analysis
    const createRes2 = await fetch(`${base}/analyses`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Cache Reuse Test" }),
    });
    const analysis2 = (await createRes2.json()) as { id: string };
    const form2 = new FormData();
    form2.append("files", new Blob([new Uint8Array(pdf1)], { type: "application/pdf" }), "paper1_cached.pdf");
    await fetch(`${base}/analyses/${analysis2.id}/papers`, { method: "POST", body: form2 });
    await fetch(`${base}/analyses/${analysis2.id}/process`, { method: "POST" });

    interface PollState2 {
      analysis: { status: string };
      papers: Array<{ cache_hit: number; status: string }>;
    }
    let state2: PollState2 | null = null;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 200));
      const r2 = await fetch(`${base}/analyses/${analysis2.id}`);
      state2 = (await r2.json()) as PollState2;
      if (state2.analysis.status !== "processing") break;
    }
    assert.equal(state2?.analysis.status, "completed");
    assert.equal(state2?.papers[0].cache_hit, 1, "Expected unchanged PDF to reuse cached extraction & summary");

    // Cleanup test analyses
    await fetch(`${base}/analyses/${analysis2.id}`, { method: "DELETE" });
    await fetch(`${base}/analyses/${analysis.id}`, { method: "DELETE" });
  } finally {
    config.llmApiKey = prevKey;
    server.close();
  }
});
