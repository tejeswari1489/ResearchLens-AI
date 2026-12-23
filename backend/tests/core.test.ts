import test from "node:test";
import assert from "node:assert/strict";
import { verifyPassageOnPage } from "../src/services/evidence.js";
import { computeGapAnalysis } from "../src/services/gaps.js";
import { validatePdfBuffer } from "../src/routes/api.js";
import type { AnalysedPaperInput } from "../src/services/comparison.js";

test("verifyPassageOnPage matches exact normalized text and rejects fabricated numbers", () => {
  const pages = [
    {
      pageNumber: 2,
      normalizedText:
        "We trained a Transformer model on MIMIC-III achieving 84.2% F1 score across 12,000 clinical notes. Latency was 45 ms per note.",
    },
  ];
  const chunks = [
    {
      id: "chunk-1",
      pageNumber: 2,
      section: "Results",
      text: pages[0].normalizedText,
    },
  ];

  // Valid passage
  const ok = verifyPassageOnPage(
    "achieving 84.2% F1 score across 12,000 clinical notes",
    2,
    pages,
    chunks
  );
  assert.equal(ok.verified, true);
  assert.equal(ok.pageNumber, 2);
  assert.equal(ok.section, "Results");

  // Fabricated number (94.2% instead of 84.2%) must be rejected
  const badNum = verifyPassageOnPage(
    "We trained a Transformer model on MIMIC-III achieving 94.2% F1 score across 12,000 clinical notes.",
    2,
    pages,
    chunks
  );
  assert.equal(badNum.verified, false);

  // Wrong page must be rejected
  const wrongPage = verifyPassageOnPage(
    "achieving 84.2% F1 score",
    5,
    pages,
    chunks
  );
  assert.equal(wrongPage.verified, false);
});

test("validatePdfBuffer enforces extension, MIME type, and %PDF- magic bytes", () => {
  const validBuf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n", "ascii");
  assert.equal(validatePdfBuffer("paper.pdf", "application/pdf", validBuf), null);

  assert.ok(validatePdfBuffer("paper.txt", "text/plain", validBuf)?.includes(".pdf"));
  assert.ok(validatePdfBuffer("paper.pdf", "text/plain", validBuf)?.includes("MIME"));

  const fakeBuf = Buffer.from("NOT A PDF FILE", "ascii");
  assert.ok(validatePdfBuffer("paper.pdf", "application/pdf", fakeBuf)?.includes("%PDF-"));
});

function makePaper(label: string, methodology: string, datasets: string, futureWork = "Not specified in the paper"): AnalysedPaperInput {
  return {
    id: `id-${label}`,
    paperLabel: label,
    filename: `${label}.pdf`,
    title: `Paper ${label}`,
    authors: "Author A",
    year: "2024",
    extracted: {
      title: `Paper ${label}`,
      authors: "Author A",
      year: "2024",
      abstract: `Abstract for ${label}`,
      objective: `Objective for ${label}`,
      methodology,
      algorithms_models: methodology,
      datasets,
      metrics: "F1 score",
      results: "82% F1",
      conclusion: "Concluding remarks",
      limitations: "Small sample size",
      future_work: futureWork,
      themes: [],
      evidence_citations: [],
    },
    evidence: [
      {
        id: `ev-${label}`,
        paperId: `id-${label}`,
        pageNumber: 1,
        section: "Methodology",
        field: "methodology",
        passage: methodology,
      },
    ],
  };
}

test("computeGapAnalysis requires N >= 3 and enforces R5/R8 thresholds", async () => {
  const twoPapers = [
    makePaper("P1", "Transformer model", "Clinical EHR"),
    makePaper("P2", "Transformer model", "Clinical EHR"),
  ];
  const resTwo = await computeGapAnalysis(twoPapers, 2, 0);
  assert.equal(resTwo.gaps[0].status, "insufficient_evidence");
  assert.ok(resTwo.gaps[0].r8Block.papersAnalysedText.includes("Papers analysed: 2"));

  // With 3 papers, threshold is floor(3/3) = 1.
  // Graph Neural Networks appears in 1 of 3 papers -> potential_gap
  const threePapers = [
    makePaper("P1", "Transformer model", "Clinical EHR"),
    makePaper("P2", "Transformer model", "Clinical EHR"),
    makePaper("P3", "Graph Neural Network", "Clinical EHR", "Evaluate real-world deployment in hospitals"),
  ];
  const resThree = await computeGapAnalysis(threePapers, 3, 0);
  const gnnGap = resThree.gaps.find((g) => g.title.includes("Graph Neural Networks"));
  assert.ok(gnnGap, "Expected Graph Neural Networks to be flagged as potentially underrepresented (1/3)");
  assert.equal(gnnGap.status, "potential_gap");
  assert.equal(gnnGap.r8Block.papersWithEvidence, 1);
  assert.equal(gnnGap.r8Block.disclaimer, "Not a scientifically validated discovery.");
  assert.equal(resThree.futureWorkDirections.length, 1);

  // If P2 has partial extraction ("Could not be extracted"), unknown=1, so present+unknown = 2 > 1 -> insufficient_evidence
  const partialPaper = makePaper("P2", "Could not be extracted", "Clinical EHR");
  const resPartial = await computeGapAnalysis([threePapers[0], partialPaper, threePapers[2]], 3, 0);
  const gnnPartial = resPartial.gaps.find((g) => g.title.includes("Graph Neural Networks"));
  assert.ok(gnnPartial);
  assert.equal(gnnPartial.status, "insufficient_evidence");
});
