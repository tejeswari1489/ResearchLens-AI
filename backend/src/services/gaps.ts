import crypto from "node:crypto";
import { z } from "zod";
import { AnalysedPaperInput } from "./comparison.js";
import { cosineSimilarity, embedTextsBatch } from "./embeddings.js";
import { generateContent, isLlmConfigured } from "./llm_client.js";

export type CoverageState = "present" | "not_found" | "unknown";
export type GapPriority = "HIGH PRIORITY" | "MODERATE PRIORITY" | "EXPLORATORY OPPORTUNITY";
export type GapNature =
  | "Explicitly identified limitation"
  | "Inferred research gap"
  | "Missing information"
  | "Contradictory evidence"
  | "Potential future opportunity";

export interface ThemeCoverageCell {
  paperId: string;
  paperLabel: string;
  state: CoverageState;
  evidenceIds: string[];
}

export interface ThemeRow {
  themeId: string;
  themeName: string;
  category: string;
  description: string;
  supportingPapers: string[];
  pageReferences: string[];
  aliases: string[];
  cells: ThemeCoverageCell[];
  presentCount: number;
  unknownCount: number;
  notFoundCount: number;
}

export interface GapEvidenceSnippet {
  evidenceId: string;
  paperLabel: string;
  paperTitle: string;
  pageNumber: number;
  passage: string;
}

export interface PotentialGapItem {
  id: string;
  title: string;
  category: string;
  kind:
    | "underrepresented_theme"
    | "raised_in_future_work"
    | "insufficient_evidence"
    | "common_limitation"
    | "methodology_gap"
    | "conflicting_findings"
    | "ai_synthesized_gap";
  priority: GapPriority;
  gapNature: GapNature;
  status: "potential_gap" | "insufficient_evidence";
  description: string;
  whyItMatters: string;
  supportingPapers: string[];
  pageReferences: string[];
  supportingPassages: GapEvidenceSnippet[];
  relatedLimitations: string[];
  suggestedDirection: string;
  confidenceLevel: "High" | "Moderate" | "Low";
  presentCount: number;
  unknownCount: number;
  analysedCount: number;
  uploadedCount: number;
  failedCount: number;
  supportingEvidenceIds: string[];
  limitations: string[];
  r8Block: {
    papersAnalysedText: string;
    papersWithEvidence: number;
    notDetermined: number;
    collectionScope: string;
    limitationStatement: string;
    disclaimer: string;
  };
}

export interface GapAnalysisResult {
  analysedCount: number;
  uploadedCount: number;
  failedCount: number;
  thresholdMaxPresent: number;
  commonThemesCount: number;
  uniqueThemesCount: number;
  themes: ThemeRow[];
  gaps: PotentialGapItem[];
  researchLimitations: PotentialGapItem[];
  methodologyGaps: PotentialGapItem[];
  futureWorkDirections: PotentialGapItem[];
  conflictingFindings: PotentialGapItem[];
  aiGapSynthesis: PotentialGapItem[];
  categorySummary: Array<{ category: string; count: number }>;
  notice: string;
}

const FORBIDDEN_CLAIMS_REGEX =
  /\b(novel|unexplored|first\s+ever|first\s+to|validated\s+discovery|proven\s+gap|groundbreaking|missing\s+from\s+all\s+literature)\b/gi;

const SYNONYM_GROUPS: Array<{ canonical: string; aliases: string[]; category: string }> = [
  {
    canonical: "Transformer / Attention Architectures",
    aliases: [
      "transformer",
      "self-attention",
      "attention mechanism",
      "bert",
      "llm",
      "large language model",
    ],
    category: "methods",
  },
  {
    canonical: "Graph Neural Networks",
    aliases: ["graph neural network", "gnn", "graph convolutional", "gcn"],
    category: "methods",
  },
  {
    canonical: "Retrieval-Augmented Generation",
    aliases: ["retrieval-augmented", "rag", "dense retrieval", "vector search"],
    category: "methods",
  },
  {
    canonical: "Clinical / Biomedical Datasets",
    aliases: ["clinical", "biomedical", "electronic health record", "ehr", "medical"],
    category: "data_types",
  },
  {
    canonical: "Multimodal Data",
    aliases: ["multimodal", "image and text", "vision-language", "cross-modal"],
    category: "data_types",
  },
  {
    canonical: "Latency & Inference Cost Evaluation",
    aliases: ["latency", "inference time", "throughput", "memory footprint", "compute cost"],
    category: "metrics",
  },
  {
    canonical: "Human / Expert Evaluation",
    aliases: ["human evaluation", "expert review", "user study", "clinician"],
    category: "metrics",
  },
  {
    canonical: "Real-World / Production Deployment",
    aliases: ["real-world deployment", "production", "edge device", "clinical workflow"],
    category: "deployment",
  },
  {
    canonical: "Clinical Prediction & Diagnostic Tasks",
    aliases: [
      "prediction",
      "seizure",
      "bladder",
      "diagnosis",
      "prognosis",
      "risk stratification",
      "readmission",
    ],
    category: "application_settings",
  },
];

const AiGapArraySchema = z.object({
  gaps: z
    .array(
      z.object({
        title: z.string(),
        category: z.string().default("AI Synthesis"),
        priority: z.enum(["HIGH PRIORITY", "MODERATE PRIORITY", "EXPLORATORY OPPORTUNITY"]),
        gapNature: z.enum([
          "Explicitly identified limitation",
          "Inferred research gap",
          "Missing information",
          "Contradictory evidence",
          "Potential future opportunity",
        ]),
        description: z.string(),
        whyItMatters: z.string(),
        supportingPaperLabels: z.array(z.string()).default([]),
        confidenceLevel: z.enum(["High", "Moderate", "Low"]).default("Moderate"),
        suggestedDirection: z.string(),
      })
    )
    .default([]),
});

function sanitizeCautiousText(text: string): string {
  return text.replace(FORBIDDEN_CLAIMS_REGEX, "potentially underrepresented");
}

function isSpecified(val: string | undefined): boolean {
  return (
    Boolean(val) &&
    val !== "Not specified in the paper" &&
    val !== "Could not be extracted"
  );
}

function buildSpecificLimits(papers: AnalysedPaperInput[]): string[] {
  const limits: string[] = [];
  const years = papers
    .map((p) => Number(p.year))
    .filter((y) => Number.isFinite(y) && y > 1950 && y <= 2030);
  if (years.length > 0) {
    limits.push(`Collection publication year span: ${Math.min(...years)}–${Math.max(...years)}.`);
  }
  const partialCount = papers.filter((p) =>
    Object.values(p.extracted).some(
      (v) => typeof v === "string" && v === "Could not be extracted"
    )
  ).length;
  if (partialCount > 0) {
    limits.push(`${partialCount} paper(s) had partial section extraction.`);
  }
  limits.push("Requires further literature review and expert validation.");
  return limits;
}

function makeR8Block(
  analysedCount: number,
  uploadedCount: number,
  failedCount: number,
  presentCount: number,
  unknownCount: number
) {
  return {
    papersAnalysedText: `Papers analysed: ${analysedCount} (of ${uploadedCount} uploaded; ${failedCount} failed or skipped)`,
    papersWithEvidence: presentCount,
    notDetermined: unknownCount,
    collectionScope: "uploaded papers only",
    limitationStatement:
      "This observation reflects a small, user-selected collection and may change with more or different papers.",
    disclaimer: "Not a scientifically validated discovery.",
  };
}

export async function computeGapAnalysis(
  papers: AnalysedPaperInput[],
  uploadedCount: number,
  failedCount: number
): Promise<GapAnalysisResult> {
  const N = papers.length;
  const thresholdMaxPresent = N >= 3 ? Math.max(1, Math.floor(N / 3)) : 0;
  const specificLimits = buildSpecificLimits(papers);
  const notice =
    "Potential gaps are computed strictly from coverage across the uploaded papers. They indicate potentially underrepresented areas within the supplied collection only and do not claim absence from global scientific literature. Requires further literature review and expert validation.";

  // Build verified evidence lookup
  const allEvidenceMap = new Map<
    string,
    { paperLabel: string; paperTitle: string; pageNumber: number; passage: string; field: string }
  >();
  for (const p of papers) {
    for (const ev of p.evidence) {
      allEvidenceMap.set(ev.id, {
        paperLabel: p.paperLabel,
        paperTitle: p.title,
        pageNumber: ev.pageNumber,
        passage: ev.passage,
        field: ev.field,
      });
    }
  }

  const toSnippets = (ids: string[]): GapEvidenceSnippet[] =>
    ids
      .map((id) => {
        const info = allEvidenceMap.get(id);
        return info
          ? {
              evidenceId: id,
              paperLabel: info.paperLabel,
              paperTitle: info.paperTitle,
              pageNumber: info.pageNumber,
              passage: info.passage,
            }
          : null;
      })
      .filter((x): x is GapEvidenceSnippet => Boolean(x));

  const allLimitations = papers
    .map((p) =>
      isSpecified(p.extracted.limitations)
        ? `${p.paperLabel}: ${p.extracted.limitations.slice(0, 140)}`
        : null
    )
    .filter((x): x is string => Boolean(x));

  // =========================================================================
  // 1. THEME COVERAGE ANALYSIS (Preserved existing algorithm)
  // =========================================================================
  const themeMap = new Map<
    string,
    { themeName: string; category: string; aliases: Set<string>; terms: Set<string> }
  >();

  for (const grp of SYNONYM_GROUPS) {
    themeMap.set(grp.canonical.toLowerCase(), {
      themeName: grp.canonical,
      category: grp.category,
      aliases: new Set(grp.aliases),
      terms: new Set([grp.canonical.toLowerCase(), ...grp.aliases]),
    });
  }

  for (const p of papers) {
    for (const t of p.extracted.themes ?? []) {
      const rawName = t.name.trim();
      if (!rawName) continue;
      const lower = rawName.toLowerCase();

      let merged = false;
      for (const entry of themeMap.values()) {
        if (
          entry.themeName.toLowerCase() === lower ||
          Array.from(entry.terms).some((term) => lower.includes(term) || term.includes(lower))
        ) {
          entry.aliases.add(rawName);
          entry.terms.add(lower);
          merged = true;
          break;
        }
      }

      if (!merged) {
        themeMap.set(lower, {
          themeName: rawName,
          category: t.category || "other",
          aliases: new Set([rawName]),
          terms: new Set([lower]),
        });
      }
    }
  }

  const themeRows: ThemeRow[] = [];
  for (const entry of themeMap.values()) {
    const cells: ThemeCoverageCell[] = [];
    let presentCount = 0;
    let unknownCount = 0;
    let notFoundCount = 0;

    for (const p of papers) {
      const corpusFields = [
        p.extracted.abstract,
        p.extracted.objective,
        p.extracted.problem_statement,
        p.extracted.research_approach,
        p.extracted.methodology,
        p.extracted.algorithms_models,
        p.extracted.datasets,
        p.extracted.experimental_setup,
        p.extracted.metrics,
        p.extracted.results,
        p.extracted.conclusion,
      ];

      const hasUnknownExtraction = corpusFields.some((f) => f === "Could not be extracted");
      const combinedLower = corpusFields.join(" ").toLowerCase();
      const matchedTerms = Array.from(entry.terms).some((term) => combinedLower.includes(term));

      if (matchedTerms) {
        const matchingEv = p.evidence
          .filter((e) =>
            Array.from(entry.terms).some((term) => e.passage.toLowerCase().includes(term))
          )
          .map((e) => e.id);
        const evIds = matchingEv.length > 0 ? matchingEv : p.evidence.slice(0, 1).map((e) => e.id);
        cells.push({
          paperId: p.id,
          paperLabel: p.paperLabel,
          state: "present",
          evidenceIds: evIds,
        });
        presentCount++;
      } else if (hasUnknownExtraction) {
        cells.push({
          paperId: p.id,
          paperLabel: p.paperLabel,
          state: "unknown",
          evidenceIds: [],
        });
        unknownCount++;
      } else {
        cells.push({
          paperId: p.id,
          paperLabel: p.paperLabel,
          state: "not_found",
          evidenceIds: [],
        });
        notFoundCount++;
      }
    }

    if (presentCount > 0) {
      const presentCells = cells.filter((c) => c.state === "present");
      const presentPapers = presentCells.map((c) => c.paperLabel).join(", ");
      const supportingPapers = presentCells.map((c) => {
        const p = papers.find((x) => x.id === c.paperId);
        return p ? `${p.paperLabel}: ${p.title}` : c.paperLabel;
      });
      const pageRefs = Array.from(
        new Set(
          presentCells
            .flatMap((c) => c.evidenceIds)
            .map((id) => {
              const info = allEvidenceMap.get(id);
              return info ? `${info.paperLabel} p.${info.pageNumber}` : null;
            })
            .filter((x): x is string => Boolean(x))
        )
      );
      const catLabel = entry.category.replace(/_/g, " ");
      const aliasList = Array.from(entry.aliases);
      const description = `Category: ${catLabel}. Identified in ${presentPapers} (${presentCount} of ${N} papers). Related terms: ${aliasList
        .slice(0, 4)
        .join(", ")}.`;

      themeRows.push({
        themeId: crypto.createHash("md5").update(entry.themeName).digest("hex").slice(0, 10),
        themeName: entry.themeName,
        category: entry.category,
        description,
        supportingPapers,
        pageReferences: pageRefs,
        aliases: aliasList,
        cells,
        presentCount,
        unknownCount,
        notFoundCount,
      });
    }
  }

  themeRows.sort((a, b) => a.presentCount - b.presentCount);
  const commonThemesCount = themeRows.filter((t) => t.presentCount >= 2).length;
  const uniqueThemesCount = themeRows.filter((t) => t.presentCount === 1).length;

  const gaps: PotentialGapItem[] = [];
  if (N < 3) {
    gaps.push({
      id: "gap-insufficient-collection",
      title: "Insufficient collection size for theme coverage threshold (N < 3)",
      category: "Theme Coverage",
      kind: "insufficient_evidence",
      priority: "MODERATE PRIORITY",
      gapNature: "Missing information",
      status: "insufficient_evidence",
      description: `Only ${N} paper(s) were successfully analysed. Theme coverage requires N ≥ 3 before flagging underrepresented themes. Below, you can still inspect extracted limitations, methodology comparisons, and open questions.`,
      whyItMatters:
        "Evaluating collection-level underrepresentation requires at least three independent papers to avoid mistaking a single paper's scope for a broader gap.",
      supportingPapers: papers.map((p) => `${p.paperLabel}: ${p.title}`),
      pageReferences: [],
      supportingPassages: [],
      relatedLimitations: allLimitations,
      suggestedDirection: "Upload and process at least 3 valid PDF papers to enable theme coverage thresholds.",
      confidenceLevel: "Low",
      presentCount: 0,
      unknownCount: 0,
      analysedCount: N,
      uploadedCount,
      failedCount,
      supportingEvidenceIds: [],
      limitations: specificLimits,
      r8Block: makeR8Block(N, uploadedCount, failedCount, 0, 0),
    });
  } else {
    for (const row of themeRows) {
      if (row.presentCount >= 1 && row.presentCount <= thresholdMaxPresent) {
        const isInsufficient = row.presentCount + row.unknownCount > thresholdMaxPresent;
        const supportingIds = row.cells.flatMap((c) => c.evidenceIds);
        const supportingPapers = row.cells
          .filter((c) => c.state === "present")
          .map((c) => {
            const p = papers.find((x) => x.id === c.paperId);
            return p ? `${p.paperLabel}: ${p.title}` : c.paperLabel;
          });
        const supportingPassages = toSnippets(supportingIds).slice(0, 3);
        const pageRefs = supportingPassages.map((s) => `${s.paperLabel} p.${s.pageNumber}`);

        const priority: GapPriority = isInsufficient
          ? "MODERATE PRIORITY"
          : row.category === "methods" || row.category === "data_types"
            ? "HIGH PRIORITY"
            : "MODERATE PRIORITY";

        let description = isInsufficient
          ? `Insufficient evidence: "${row.themeName}" was found in ${row.presentCount} of ${N} analysed papers, but ${row.unknownCount} paper(s) had incomplete extraction, exceeding the threshold (${thresholdMaxPresent}).`
          : `Potentially underrepresented within the supplied collection: "${row.themeName}" appears in ${row.presentCount} of ${N} analysed papers (threshold ≤ ${thresholdMaxPresent}). Requires further literature review and expert validation.`;

        if (!isInsufficient && isLlmConfigured()) {
          const llmRes = await generateContent(
            "Write 1-2 cautious sentences explaining why this theme is potentially underrepresented within the supplied collection only. Never use words like novel, unexplored, first, or validated.",
            `Theme: ${row.themeName} (${row.category}). Present in ${row.presentCount} of ${N} papers; unknown in ${row.unknownCount}.`,
            { temperature: 0.2, timeoutMs: 15000 }
          );
          if (llmRes.ok && llmRes.text) {
            description = sanitizeCautiousText(llmRes.text);
          }
        }

        gaps.push({
          id: `gap-${row.themeId}`,
          title: isInsufficient
            ? `Insufficient evidence: ${row.themeName}`
            : `Potentially underrepresented: ${row.themeName}`,
          category: row.category,
          kind: isInsufficient ? "insufficient_evidence" : "underrepresented_theme",
          priority,
          gapNature: isInsufficient ? "Missing information" : "Inferred research gap",
          status: isInsufficient ? "insufficient_evidence" : "potential_gap",
          description,
          whyItMatters: `Only ${row.presentCount} of ${N} analysed papers cover "${row.themeName}", suggesting limited comparative evaluation across the rest of the supplied collection.`,
          supportingPapers,
          pageReferences: Array.from(new Set(pageRefs)),
          supportingPassages,
          relatedLimitations: allLimitations.slice(0, 3),
          suggestedDirection: `Investigate how "${row.themeName}" interacts with the methodologies and datasets used in the remaining ${N - row.presentCount} paper(s), subject to broader literature review.`,
          confidenceLevel: isInsufficient ? "Low" : row.unknownCount === 0 ? "High" : "Moderate",
          presentCount: row.presentCount,
          unknownCount: row.unknownCount,
          analysedCount: N,
          uploadedCount,
          failedCount,
          supportingEvidenceIds: supportingIds,
          limitations: specificLimits,
          r8Block: makeR8Block(N, uploadedCount, failedCount, row.presentCount, row.unknownCount),
        });
      }
    }
  }

  // =========================================================================
  // 2. RESEARCH LIMITATION ANALYSIS
  // =========================================================================
  const researchLimitations: PotentialGapItem[] = [];
  const papersWithLimits = papers.filter((p) => isSpecified(p.extracted.limitations));
  if (papersWithLimits.length >= 2) {
    const limEvIds = papersWithLimits
      .map((p) => p.evidence.find((e) => e.field === "limitations")?.id ?? p.evidence[0]?.id)
      .filter((x): x is string => Boolean(x));
    const limSnippets = toSnippets(limEvIds);
    researchLimitations.push({
      id: "lim-shared-collection",
      title: `Repeated & Unaddressed Limitations Across ${papersWithLimits.length} of ${N} Papers`,
      category: "Research Limitations",
      kind: "common_limitation",
      priority: "HIGH PRIORITY",
      gapNature: "Explicitly identified limitation",
      status: "potential_gap",
      description: sanitizeCautiousText(
        `${papersWithLimits.length} papers explicitly report limitations: ${papersWithLimits
          .map((p) => `${p.paperLabel} ("${p.extracted.limitations.slice(0, 100)}...")`)
          .join("; ")}. None of the other uploaded papers directly resolve all of these stated constraints.`
      ),
      whyItMatters:
        "Limitations explicitly acknowledged by multiple authors represent concrete, evidence-backed barriers within the current collection.",
      supportingPapers: papersWithLimits.map((p) => `${p.paperLabel}: ${p.title}`),
      pageReferences: limSnippets.map((s) => `${s.paperLabel} p.${s.pageNumber}`),
      supportingPassages: limSnippets,
      relatedLimitations: allLimitations,
      suggestedDirection:
        "Design validation studies or expanded evaluations that directly address these explicitly stated constraints.",
      confidenceLevel: "High",
      presentCount: papersWithLimits.length,
      unknownCount: 0,
      analysedCount: N,
      uploadedCount,
      failedCount,
      supportingEvidenceIds: limEvIds,
      limitations: specificLimits,
      r8Block: makeR8Block(N, uploadedCount, failedCount, papersWithLimits.length, 0),
    });
  } else if (papersWithLimits.length === 1) {
    const p = papersWithLimits[0];
    const evId = p.evidence.find((e) => e.field === "limitations")?.id ?? p.evidence[0]?.id;
    const snippets = evId ? toSnippets([evId]) : [];
    researchLimitations.push({
      id: `lim-single-${p.id}`,
      title: `Explicitly Stated Limitation in ${p.paperLabel} (Unaddressed Elsewhere)`,
      category: "Research Limitations",
      kind: "common_limitation",
      priority: "MODERATE PRIORITY",
      gapNature: "Explicitly identified limitation",
      status: "potential_gap",
      description: sanitizeCautiousText(
        `${p.paperLabel} explicitly reports: "${p.extracted.limitations.slice(0, 220)}". Other papers in the collection do not explicitly address this limitation.`
      ),
      whyItMatters:
        "A single paper's stated constraint may indicate an evaluation boundary not yet tested by the remaining papers.",
      supportingPapers: [`${p.paperLabel}: ${p.title}`],
      pageReferences: snippets.map((s) => `${s.paperLabel} p.${s.pageNumber}`),
      supportingPassages: snippets,
      relatedLimitations: allLimitations,
      suggestedDirection: `Verify whether the limitation in ${p.paperLabel} also affects the methods in the other uploaded papers.`,
      confidenceLevel: "Moderate",
      presentCount: 1,
      unknownCount: 0,
      analysedCount: N,
      uploadedCount,
      failedCount,
      supportingEvidenceIds: evId ? [evId] : [],
      limitations: specificLimits,
      r8Block: makeR8Block(N, uploadedCount, failedCount, 1, 0),
    });
  }

  // =========================================================================
  // 3. METHODOLOGY GAP ANALYSIS
  // =========================================================================
  const methodologyGaps: PotentialGapItem[] = [];
  const papersWithMeth = papers.filter((p) => isSpecified(p.extracted.methodology));
  if (papersWithMeth.length >= 2) {
    const methBatch = await embedTextsBatch(
      papersWithMeth.map((p) => p.extracted.methodology),
      true
    );
    const methEmbeddings = methBatch.vectors;
    let minSim = 1;
    let pair: [number, number] = [0, 1];
    for (let i = 0; i < papersWithMeth.length; i++) {
      for (let j = i + 1; j < papersWithMeth.length; j++) {
        const s = cosineSimilarity(methEmbeddings[i], methEmbeddings[j]);
        if (s < minSim) {
          minSim = s;
          pair = [i, j];
        }
      }
    }

    const pA = papersWithMeth[pair[0]];
    const pB = papersWithMeth[pair[1]];
    const evIds = [
      pA.evidence.find((e) => e.field === "methodology")?.id ?? pA.evidence[0]?.id,
      pB.evidence.find((e) => e.field === "methodology")?.id ?? pB.evidence[0]?.id,
    ].filter((x): x is string => Boolean(x));
    const snippets = toSnippets(evIds);

    methodologyGaps.push({
      id: `meth-gap-${pA.paperLabel}-${pB.paperLabel}`,
      title: `Uncompared Methodological Approaches: ${pA.paperLabel} vs ${pB.paperLabel}`,
      category: "Methodology Gaps",
      kind: "methodology_gap",
      priority: minSim < 0.35 ? "HIGH PRIORITY" : "MODERATE PRIORITY",
      gapNature: "Inferred research gap",
      status: "potential_gap",
      description: sanitizeCautiousText(
        `${pA.paperLabel} uses "${pA.extracted.methodology.slice(0, 110)}..." while ${pB.paperLabel} uses "${pB.extracted.methodology.slice(0, 110)}..." (methodology text similarity: ${minSim.toFixed(
          3
        )}). No paper in the collection benchmarks or combines both approaches under a unified setup.`
      ),
      whyItMatters:
        "Methodological divergence without direct cross-evaluation creates an opportunity to benchmark or combine complementary techniques.",
      supportingPapers: [`${pA.paperLabel}: ${pA.title}`, `${pB.paperLabel}: ${pB.title}`],
      pageReferences: snippets.map((s) => `${s.paperLabel} p.${s.pageNumber}`),
      supportingPassages: snippets,
      relatedLimitations: allLimitations.slice(0, 2),
      suggestedDirection: `Evaluate a hybrid or head-to-head comparison combining ${pA.paperLabel}'s methodology with ${pB.paperLabel}'s evaluation setting.`,
      confidenceLevel: "Moderate",
      presentCount: 2,
      unknownCount: 0,
      analysedCount: N,
      uploadedCount,
      failedCount,
      supportingEvidenceIds: evIds,
      limitations: specificLimits,
      r8Block: makeR8Block(N, uploadedCount, failedCount, 2, 0),
    });
  }

  // =========================================================================
  // 4. UNANSWERED RESEARCH QUESTIONS (Future Work & Open Directions)
  // =========================================================================
  const futureWorkDirections: PotentialGapItem[] = [];
  for (const p of papers) {
    const fw = p.extracted.future_work;
    if (isSpecified(fw)) {
      const fwCites = p.evidence.filter((e) => e.field === "future_work").map((e) => e.id);
      const snippets = toSnippets(fwCites.length ? fwCites : p.evidence.slice(0, 1).map((e) => e.id));
      futureWorkDirections.push({
        id: `fw-${p.id}`,
        title: `Open Direction Raised by ${p.paperLabel}`,
        category: "Unanswered Questions",
        kind: "raised_in_future_work",
        priority: "EXPLORATORY OPPORTUNITY",
        gapNature: "Potential future opportunity",
        status: "potential_gap",
        description: sanitizeCautiousText(
          `${p.paperLabel} raises as an unresolved direction: "${fw.slice(0, 240)}". Within the uploaded collection, this question remains open.`
        ),
        whyItMatters: `Explicitly identified by the authors of ${p.paperLabel} as an open question not resolved by the other uploaded papers.`,
        supportingPapers: [`${p.paperLabel}: ${p.title}`],
        pageReferences: snippets.map((s) => `${s.paperLabel} p.${s.pageNumber}`),
        supportingPassages: snippets,
        relatedLimitations: allLimitations.slice(0, 2),
        suggestedDirection: fw.slice(0, 220),
        confidenceLevel: "Moderate",
        presentCount: 1,
        unknownCount: 0,
        analysedCount: N,
        uploadedCount,
        failedCount,
        supportingEvidenceIds: fwCites,
        limitations: specificLimits,
        r8Block: makeR8Block(N, uploadedCount, failedCount, 1, 0),
      });
    }
  }

  // =========================================================================
  // 5. CONFLICTING FINDINGS ANALYSIS
  // =========================================================================
  const conflictingFindings: PotentialGapItem[] = [];
  const papersWithResults = papers.filter((p) => isSpecified(p.extracted.results));
  if (papersWithResults.length >= 2) {
    const resBatch = await embedTextsBatch(
      papersWithResults.map((p) => p.extracted.results),
      true
    );
    const resEmbeddings = resBatch.vectors;
    let minSim = 1;
    let pairIdx: [number, number] = [0, 1];
    for (let i = 0; i < papersWithResults.length; i++) {
      for (let j = i + 1; j < papersWithResults.length; j++) {
        const s = cosineSimilarity(resEmbeddings[i], resEmbeddings[j]);
        if (s < minSim) {
          minSim = s;
          pairIdx = [i, j];
        }
      }
    }

    if (minSim < 0.4) {
      const pA = papersWithResults[pairIdx[0]];
      const pB = papersWithResults[pairIdx[1]];
      const evIds = [
        pA.evidence.find((e) => e.field === "results")?.id ?? pA.evidence[0]?.id,
        pB.evidence.find((e) => e.field === "results")?.id ?? pB.evidence[0]?.id,
      ].filter((x): x is string => Boolean(x));
      const snippets = toSnippets(evIds);

      conflictingFindings.push({
        id: `conflict-${pA.paperLabel}-${pB.paperLabel}`,
        title: `Diverging Findings Between ${pA.paperLabel} and ${pB.paperLabel}`,
        category: "Conflicting Findings",
        kind: "conflicting_findings",
        priority: "MODERATE PRIORITY",
        gapNature: "Contradictory evidence",
        status: "potential_gap",
        description: sanitizeCautiousText(
          `${pA.paperLabel} and ${pB.paperLabel} report diverging outcomes (results text similarity: ${minSim.toFixed(
            3
          )}). ${pA.paperLabel} reports "${pA.extracted.results.slice(
            0,
            100
          )}..." whereas ${pB.paperLabel} reports "${pB.extracted.results.slice(
            0,
            100
          )}...". Note: differences may reflect distinct experimental setups rather than direct contradiction.`
        ),
        whyItMatters:
          "Divergent findings across papers indicate where differing assumptions, datasets, or metrics prevent a single unified conclusion.",
        supportingPapers: [`${pA.paperLabel}: ${pA.title}`, `${pB.paperLabel}: ${pB.title}`],
        pageReferences: snippets.map((s) => `${s.paperLabel} p.${s.pageNumber}`),
        supportingPassages: snippets,
        relatedLimitations: allLimitations.slice(0, 2),
        suggestedDirection: `Reconcile ${pA.paperLabel} and ${pB.paperLabel} under matched datasets and evaluation metrics.`,
        confidenceLevel: "Moderate",
        presentCount: 2,
        unknownCount: 0,
        analysedCount: N,
        uploadedCount,
        failedCount,
        supportingEvidenceIds: evIds,
        limitations: specificLimits,
        r8Block: makeR8Block(N, uploadedCount, failedCount, 2, 0),
      });
    }
  }

  // =========================================================================
  // 6. AI-POWERED GAP SYNTHESIS (Gemini API)
  // =========================================================================
  const aiGapSynthesis: PotentialGapItem[] = [];
  if (isLlmConfigured() && papers.length >= 2) {
    const context = papers
      .map(
        (p) =>
          `[${p.paperLabel}] ${p.title}\nObjective: ${p.extracted.objective}\nMethodology: ${p.extracted.methodology}\nDatasets: ${p.extracted.datasets}\nResults: ${p.extracted.results}\nLimitations: ${p.extracted.limitations}\nFuture Work: ${p.extracted.future_work}`
      )
      .join("\n\n");

    const llmRes = await generateContent(
      `You are a cautious academic research gap analyst. Analyze ONLY the provided papers and return valid JSON:
{ "gaps": [{ "title": string, "category": string, "priority": "HIGH PRIORITY"|"MODERATE PRIORITY"|"EXPLORATORY OPPORTUNITY", "gapNature": "Explicitly identified limitation"|"Inferred research gap"|"Missing information"|"Contradictory evidence"|"Potential future opportunity", "description": string, "whyItMatters": string, "supportingPaperLabels": ["P1", ...], "confidenceLevel": "High"|"Moderate"|"Low", "suggestedDirection": string }] }
Rules:
- Base gaps ONLY on the uploaded papers. Never claim a topic is missing from global literature.
- Never use words like novel, unexplored, first, or validated.
- Return 2 to 4 concrete, evidence-grounded collection gaps.`,
      `Identify potential collection-level gaps across these ${papers.length} papers:\n\n${context.slice(
        0,
        18000
      )}`,
      { jsonMode: true, temperature: 0.2, timeoutMs: 25000 }
    );

    if (llmRes.ok && llmRes.text) {
      try {
        const cleaned = llmRes.text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
        const parsed = AiGapArraySchema.safeParse(JSON.parse(cleaned));
        if (parsed.success) {
          for (let idx = 0; idx < parsed.data.gaps.length; idx++) {
            const g = parsed.data.gaps[idx];
            const matchedPapers = papers.filter((p) =>
              g.supportingPaperLabels.includes(p.paperLabel)
            );
            const targetPapers = matchedPapers.length > 0 ? matchedPapers : papers.slice(0, 2);
            const evIds = targetPapers
              .map((p) => p.evidence[0]?.id)
              .filter((x): x is string => Boolean(x));
            const snippets = toSnippets(evIds);

            aiGapSynthesis.push({
              id: `ai-gap-${idx + 1}`,
              title: sanitizeCautiousText(g.title),
              category: g.category,
              kind: "ai_synthesized_gap",
              priority: g.priority,
              gapNature: g.gapNature,
              status: "potential_gap",
              description: sanitizeCautiousText(g.description),
              whyItMatters: sanitizeCautiousText(g.whyItMatters),
              supportingPapers: targetPapers.map((p) => `${p.paperLabel}: ${p.title}`),
              pageReferences: snippets.map((s) => `${s.paperLabel} p.${s.pageNumber}`),
              supportingPassages: snippets,
              relatedLimitations: allLimitations.slice(0, 2),
              suggestedDirection: sanitizeCautiousText(g.suggestedDirection),
              confidenceLevel: g.confidenceLevel,
              presentCount: targetPapers.length,
              unknownCount: 0,
              analysedCount: N,
              uploadedCount,
              failedCount,
              supportingEvidenceIds: evIds,
              limitations: specificLimits,
              r8Block: makeR8Block(N, uploadedCount, failedCount, targetPapers.length, 0),
            });
          }
        }
      } catch {
        // If JSON parsing fails, keep aiGapSynthesis empty rather than fabricating
      }
    }
  }

  const categorySummary = [
    { category: "Theme Coverage", count: gaps.length },
    { category: "Research Limitations", count: researchLimitations.length },
    { category: "Methodology Gaps", count: methodologyGaps.length },
    { category: "Unanswered Questions", count: futureWorkDirections.length },
    { category: "Conflicting Findings", count: conflictingFindings.length },
    { category: "AI Gap Synthesis", count: aiGapSynthesis.length },
  ];

  return {
    analysedCount: N,
    uploadedCount,
    failedCount,
    thresholdMaxPresent,
    commonThemesCount,
    uniqueThemesCount,
    themes: themeRows,
    gaps,
    researchLimitations,
    methodologyGaps,
    futureWorkDirections,
    conflictingFindings,
    aiGapSynthesis,
    categorySummary,
    notice,
  };
}
