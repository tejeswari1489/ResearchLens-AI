import { z } from "zod";
import { ExtractedPaperData } from "../schemas.js";
import { cosineSimilarity, embedTextsBatch, getEmbeddingEngineLabel } from "./embeddings.js";
import { generateContent, isLlmConfigured } from "./llm_client.js";

export interface AnalysedPaperInput {
  id: string;
  paperLabel: string;
  filename: string;
  title: string;
  authors: string;
  year: string;
  extracted: ExtractedPaperData;
  evidence: Array<{
    id: string;
    paperId: string;
    pageNumber: number;
    section: string;
    field: string;
    passage: string;
  }>;
}

export interface ComparisonTableRow {
  paperId: string;
  paperLabel: string;
  title: string;
  value: string;
  citations: Array<{
    label: string;
    evidenceId: string;
    pageNumber: number;
  }>;
}

export interface ComparisonTable {
  id: string;
  title: string;
  field: string;
  rows: ComparisonTableRow[];
}

export interface SemanticFinding {
  id: string;
  kind: "similarity" | "difference";
  dimension: string;
  paperAId: string;
  paperALabel: string;
  paperBId: string;
  paperBLabel: string;
  similarityScore: number;
  scoreLabel: "computational text similarity";
  summary: string;
  significance?: string;
  citations: Array<{
    label: string;
    evidenceId: string;
    paperId: string;
    pageNumber: number;
  }>;
}

export interface PaperPairSimilarity {
  pairLabel: string;
  paperAId: string;
  paperALabel: string;
  paperBId: string;
  paperBLabel: string;
  overallScore: number;
  abstractScore: number | null;
  objectiveScore: number | null;
  methodologyScore: number | null;
  conclusionScore: number | null;
}

export interface StructuredSynthesisItem {
  id: string;
  category:
    | "Overall Collection Summary"
    | "Common Research Themes"
    | "Major Methodological Differences"
    | "Strongest Research Contributions"
    | "Important Limitations"
    | "Conflicting Findings"
    | "Identified Knowledge Gaps"
    | "Recommended Future Directions";
  claim: string;
  explanation: string;
  supportingPaper: string;
  pageNumber: number | null;
  evidencePassage: string;
  evidenceId: string | null;
  interpretation: string;
}

export interface PlainEnglishComparison {
  overallResearchObjective: string;
  paperByPaper: Array<{
    paperId: string;
    paperLabel: string;
    title: string;
    mainFocus: string;
    researchObjective: string;
    approachUsed: string;
    theoriesAndModels: string;
    importantTechnicalFactors: string;
    mainFindings: string;
    technicalMethodology: string;
    evidenceId: string | null;
    pageNumber: number | null;
  }>;
  researchMethodologySummary: Array<{
    paperLabel: string;
    methodSummary: string;
    evidenceId: string | null;
    pageNumber: number | null;
  }>;
  importantTheoriesAndConcepts: Array<{
    term: string;
    explanation: string;
    papers: string[];
  }>;
  similaritiesBetweenPapers: Array<{
    point: string;
    citations: Array<{ label: string; evidenceId: string; pageNumber: number }>;
  }>;
  differencesBetweenPapers: {
    explanation: string;
    paperCards: Array<{
      paperLabel: string;
      focus: string;
      method: string;
      theories: string;
      datasets: string;
      findings: string;
      evidenceId: string | null;
      pageNumber: number | null;
    }>;
  };
  researchLimitations: {
    perPaper: Array<{
      paperLabel: string;
      heading: string;
      explanation: string;
      significance: string;
      sourceType: "Explicitly stated in paper" | "AI-inferred by Gemini";
      evidenceId: string | null;
      pageNumber: number | null;
    }>;
    sharedLimitations: string[];
  };
  keyFindingsAndInsights: {
    collectivelyEstablish: string;
    keyFindings: string[];
    remainsUnexploredInCollection: string;
    futureDirections: string[];
  };
}

export interface CollectionComparisonResult {
  embeddingEngine: string;
  similarityDisclaimer: string;
  tables: ComparisonTable[];
  similarities: SemanticFinding[];
  differences: SemanticFinding[];
  pairSimilarities: PaperPairSimilarity[];
  mostSimilarPair: PaperPairSimilarity | null;
  leastSimilarPair: PaperPairSimilarity | null;
  summaries: {
    reportedFacts: string[];
    aiInterpretation: string;
  };
  structuredSynthesis: StructuredSynthesisItem[];
  plainComparison: PlainEnglishComparison;
}

const COMPARE_DIMENSIONS: Array<{ key: keyof ExtractedPaperData; label: string }> = [
  { key: "objective", label: "Research Objectives" },
  { key: "problem_statement", label: "Problem Statements" },
  { key: "research_approach", label: "Research Approaches" },
  { key: "methodology", label: "Methodologies" },
  { key: "algorithms_models", label: "Algorithms & Models" },
  { key: "datasets", label: "Datasets" },
  { key: "experimental_setup", label: "Experimental Setup" },
  { key: "metrics", label: "Evaluation Metrics" },
  { key: "results", label: "Research Findings" },
  { key: "limitations", label: "Limitations" },
  { key: "future_work", label: "Future Research Directions" },
];

const SIMILARITY_DIMENSIONS: Array<keyof ExtractedPaperData> = [
  "abstract",
  "objective",
  "methodology",
  "conclusion",
];

const TABLE_SPECS: Array<{ id: string; title: string; field: keyof ExtractedPaperData }> = [
  { id: "overview", title: "Overview & Abstract", field: "abstract" },
  { id: "objective", title: "Research Objectives & Problem Statements", field: "objective" },
  { id: "methodology", title: "Research Approaches, Methodologies & Models", field: "methodology" },
  { id: "datasets", title: "Datasets & Experimental Setup", field: "datasets" },
  { id: "results", title: "Research Findings & Metrics (Unranked)", field: "results" },
  { id: "limitations", title: "Limitations & Future Research Directions", field: "limitations" },
];

function isSpecified(val: string | undefined): boolean {
  return (
    Boolean(val) &&
    val !== "Not specified in the paper" &&
    val !== "Could not be extracted"
  );
}

function getCitationsForField(paper: AnalysedPaperInput, field: string) {
  const matched = paper.evidence.filter((e) => e.field === field);
  const fallback = matched.length > 0 ? matched : paper.evidence.slice(0, 1);
  return fallback.map((e) => ({
    label: `[${paper.paperLabel}, p.${e.pageNumber}]`,
    evidenceId: e.id,
    paperId: paper.id,
    pageNumber: e.pageNumber,
  }));
}

function buildStructuredSynthesisFallback(
  papers: AnalysedPaperInput[],
  similarities: SemanticFinding[],
  differences: SemanticFinding[]
): StructuredSynthesisItem[] {
  const items: StructuredSynthesisItem[] = [];

  const first = papers[0];
  const firstEv = first?.evidence[0];
  items.push({
    id: "syn-overall",
    category: "Overall Collection Summary",
    claim: `The collection comprises ${papers.length} analysed research papers (${papers
      .map((p) => p.paperLabel)
      .join(", ")}).`,
    explanation: `Each paper was parsed page-by-page with verified passage citations.`,
    supportingPaper: first ? `${first.paperLabel}: ${first.title}` : "Collection",
    pageNumber: firstEv?.pageNumber ?? null,
    evidencePassage:
      firstEv?.passage ?? "Insufficient supporting evidence in the uploaded collection.",
    evidenceId: firstEv?.id ?? null,
    interpretation:
      "Observations reflect only the uploaded documents and should not be generalized beyond this set.",
  });

  if (similarities[0]) {
    const s = similarities[0];
    const cite = s.citations[0];
    const p = papers.find((x) => x.id === cite?.paperId);
    const ev = p?.evidence.find((e) => e.id === cite?.evidenceId);
    items.push({
      id: "syn-common-theme",
      category: "Common Research Themes",
      claim: `${s.paperALabel} and ${s.paperBLabel} align on ${s.dimension} (computational text similarity: ${s.similarityScore}).`,
      explanation: s.summary,
      supportingPaper: p ? `${p.paperLabel}: ${p.title}` : s.paperALabel,
      pageNumber: ev?.pageNumber ?? null,
      evidencePassage:
        ev?.passage ?? "Insufficient supporting evidence in the uploaded collection.",
      evidenceId: ev?.id ?? null,
      interpretation:
        "Shared terminology indicates topical overlap, though underlying experimental assumptions may still differ.",
    });
  }

  if (differences[0]) {
    const d = differences[0];
    const cite = d.citations[0];
    const p = papers.find((x) => x.id === cite?.paperId);
    const ev = p?.evidence.find((e) => e.id === cite?.evidenceId);
    items.push({
      id: "syn-method-diff",
      category: "Major Methodological Differences",
      claim: `${d.paperALabel} and ${d.paperBLabel} diverge in ${d.dimension}.`,
      explanation: d.summary,
      supportingPaper: p ? `${p.paperLabel}: ${p.title}` : d.paperALabel,
      pageNumber: ev?.pageNumber ?? null,
      evidencePassage:
        ev?.passage ?? "Insufficient supporting evidence in the uploaded collection.",
      evidenceId: ev?.id ?? null,
      interpretation:
        d.significance ??
        "Different designs or datasets prevent direct numerical ranking across these papers.",
    });
  }

  for (const p of papers.slice(0, 2)) {
    const resEv = p.evidence.find((e) => e.field === "results") ?? p.evidence[0];
    if (isSpecified(p.extracted.results)) {
      items.push({
        id: `syn-contrib-${p.id}`,
        category: "Strongest Research Contributions",
        claim: `${p.paperLabel} reports findings: ${p.extracted.results.slice(0, 180)}`,
        explanation: `Extracted from ${p.paperLabel}'s results section.`,
        supportingPaper: `${p.paperLabel}: ${p.title}`,
        pageNumber: resEv?.pageNumber ?? null,
        evidencePassage:
          resEv?.passage ?? "Insufficient supporting evidence in the uploaded collection.",
        evidenceId: resEv?.id ?? null,
        interpretation:
          "Reported metrics are specific to the paper's evaluation setup and dataset.",
      });
    }
    const limEv = p.evidence.find((e) => e.field === "limitations") ?? p.evidence[0];
    if (isSpecified(p.extracted.limitations)) {
      items.push({
        id: `syn-lim-${p.id}`,
        category: "Important Limitations",
        claim: `${p.paperLabel} notes limitation: ${p.extracted.limitations.slice(0, 180)}`,
        explanation: `Explicitly stated limitation within ${p.paperLabel}.`,
        supportingPaper: `${p.paperLabel}: ${p.title}`,
        pageNumber: limEv?.pageNumber ?? null,
        evidencePassage:
          limEv?.passage ?? "Insufficient supporting evidence in the uploaded collection.",
        evidenceId: limEv?.id ?? null,
        interpretation:
          "Shared or unaddressed limitations help motivate follow-up validation studies.",
      });
    }
  }

  return items;
}

export async function buildCollectionComparison(
  papers: AnalysedPaperInput[]
): Promise<CollectionComparisonResult> {
  const tables: ComparisonTable[] = TABLE_SPECS.map((spec) => ({
    id: spec.id,
    title: spec.title,
    field: spec.field,
    rows: papers.map((p) => {
      let val = String(p.extracted[spec.field] ?? "Not specified in the paper");
      if (spec.id === "objective" && isSpecified(p.extracted.problem_statement)) {
        val = `${val} | Problem: ${p.extracted.problem_statement}`;
      }
      if (spec.id === "methodology") {
        const extras: string[] = [];
        if (isSpecified(p.extracted.research_approach))
          extras.push(`Approach: ${p.extracted.research_approach}`);
        if (isSpecified(p.extracted.algorithms_models))
          extras.push(`Models: ${p.extracted.algorithms_models}`);
        if (extras.length) val = `${val} | ${extras.join(" | ")}`;
      }
      if (spec.id === "datasets" && isSpecified(p.extracted.experimental_setup)) {
        val = `${val} | Setup: ${p.extracted.experimental_setup}`;
      }
      if (spec.id === "results" && isSpecified(p.extracted.metrics)) {
        val = `${val} | Metrics: ${p.extracted.metrics}`;
      }
      if (spec.id === "limitations" && isSpecified(p.extracted.future_work)) {
        val = `${val} | Future Work: ${p.extracted.future_work}`;
      }
      return {
        paperId: p.id,
        paperLabel: p.paperLabel,
        title: p.title,
        value: val,
        citations: getCitationsForField(p, spec.field).map((c) => ({
          label: c.label,
          evidenceId: c.evidenceId,
          pageNumber: c.pageNumber,
        })),
      };
    }),
  }));

  const similarities: SemanticFinding[] = [];
  const differences: SemanticFinding[] = [];
  const pairSimilarities: PaperPairSimilarity[] = [];

  const fieldEmbeddings = new Map<string, number[]>();
  const allDims = Array.from(
    new Set([...COMPARE_DIMENSIONS.map((d) => d.key), ...SIMILARITY_DIMENSIONS])
  );
  const embedKeys: string[] = [];
  const embedTextsList: string[] = [];
  for (const p of papers) {
    for (const key of allDims) {
      const val = String(p.extracted[key] ?? "");
      if (isSpecified(val)) {
        embedKeys.push(`${p.id}:${key}`);
        embedTextsList.push(val);
      }
    }
  }
  const batchRes = await embedTextsBatch(embedTextsList, true);
  embedKeys.forEach((k, idx) => {
    if (batchRes.vectors[idx]) fieldEmbeddings.set(k, batchRes.vectors[idx]);
  });

  for (let i = 0; i < papers.length; i++) {
    for (let j = i + 1; j < papers.length; j++) {
      const pA = papers[i];
      const pB = papers[j];

      const simDimScore = (key: keyof ExtractedPaperData): number | null => {
        const a = fieldEmbeddings.get(`${pA.id}:${key}`);
        const b = fieldEmbeddings.get(`${pB.id}:${key}`);
        if (!a || !b) return null;
        return Number(cosineSimilarity(a, b).toFixed(3));
      };

      const absS = simDimScore("abstract");
      const objS = simDimScore("objective");
      const methS = simDimScore("methodology");
      const concS = simDimScore("conclusion");
      const validScores = [absS, objS, methS, concS].filter(
        (v): v is number => v !== null
      );
      const overall =
        validScores.length > 0
          ? Number(
              (validScores.reduce((acc, v) => acc + v, 0) / validScores.length).toFixed(3)
            )
          : 0;

      pairSimilarities.push({
        pairLabel: `${pA.paperLabel} vs ${pB.paperLabel}`,
        paperAId: pA.id,
        paperALabel: pA.paperLabel,
        paperBId: pB.id,
        paperBLabel: pB.paperLabel,
        overallScore: overall,
        abstractScore: absS,
        objectiveScore: objS,
        methodologyScore: methS,
        conclusionScore: concS,
      });

      for (const dim of COMPARE_DIMENSIONS) {
        const valA = String(pA.extracted[dim.key] ?? "");
        const valB = String(pB.extracted[dim.key] ?? "");
        if (!isSpecified(valA) || !isSpecified(valB)) continue;

        const embA = fieldEmbeddings.get(`${pA.id}:${dim.key}`)!;
        const embB = fieldEmbeddings.get(`${pB.id}:${dim.key}`)!;
        const sim = Number(cosineSimilarity(embA, embB).toFixed(3));

        const cites = [
          ...getCitationsForField(pA, dim.key).slice(0, 1),
          ...getCitationsForField(pB, dim.key).slice(0, 1),
        ];
        const citeTags = cites.map((c) => c.label).join(" ");

        if (sim >= 0.42) {
          similarities.push({
            id: `sim-${pA.paperLabel}-${pB.paperLabel}-${dim.key}`,
            kind: "similarity",
            dimension: dim.label,
            paperAId: pA.id,
            paperALabel: pA.paperLabel,
            paperBId: pB.id,
            paperBLabel: pB.paperLabel,
            similarityScore: sim,
            scoreLabel: "computational text similarity",
            summary: `${pA.paperLabel} and ${pB.paperLabel} show aligned ${dim.label.toLowerCase()} concepts (computational text similarity: ${sim}). ${citeTags}`,
            citations: cites,
          });
        } else {
          differences.push({
            id: `diff-${pA.paperLabel}-${pB.paperLabel}-${dim.key}`,
            kind: "difference",
            dimension: dim.label,
            paperAId: pA.id,
            paperALabel: pA.paperLabel,
            paperBId: pB.id,
            paperBLabel: pB.paperLabel,
            similarityScore: sim,
            scoreLabel: "computational text similarity",
            summary: `${pA.paperLabel} and ${pB.paperLabel} diverge in ${dim.label.toLowerCase()} (computational text similarity: ${sim}). ${pA.paperLabel} reports "${valA.slice(0, 100)}..." whereas ${pB.paperLabel} reports "${valB.slice(0, 100)}...". ${citeTags}`,
            significance: `Divergence in ${dim.label.toLowerCase()} means findings between ${pA.paperLabel} and ${pB.paperLabel} cannot be directly equated without controlling for this difference.`,
            citations: cites,
          });
        }
      }
    }
  }

  similarities.sort((a, b) => b.similarityScore - a.similarityScore);
  differences.sort((a, b) => a.similarityScore - b.similarityScore);
  pairSimilarities.sort((a, b) => b.overallScore - a.overallScore);

  const mostSimilarPair = pairSimilarities[0] ?? null;
  const leastSimilarPair =
    pairSimilarities.length > 0 ? pairSimilarities[pairSimilarities.length - 1] : null;

  const reportedFacts = papers.map((p) => {
    const absCite = getCitationsForField(p, "abstract")[0]?.label ?? `[${p.paperLabel}, p.1]`;
    const methCite = getCitationsForField(p, "methodology")[0]?.label ?? absCite;
    return `${p.paperLabel} (${p.year}): ${p.title}. Methodology: ${String(
      p.extracted.methodology
    ).slice(0, 160)} ${methCite}`;
  });

  let aiInterpretation =
    "AI synthesis is unavailable because LLM_API_KEY is not configured. Review the verified evidence tables and computational text similarity scores above.";

  if (isLlmConfigured() && papers.length >= 2) {
    const context = papers
      .map(
        (p) =>
          `${p.paperLabel} (${p.title}):\nObjective: ${p.extracted.objective}\nProblem: ${p.extracted.problem_statement}\nMethodology: ${p.extracted.methodology}\nDatasets: ${p.extracted.datasets}\nResults: ${p.extracted.results}\nLimitations: ${p.extracted.limitations}`
      )
      .join("\n\n");

    const llmRes = await generateContent(
      "You are a cautious academic synthesis assistant. Summarize key similarities and methodological differences across the supplied papers ONLY. Keep units intact, do not rank papers on incomparable metrics, and include paper labels like [P1], [P2].",
      `Synthesize these ${papers.length} papers in 1 short paragraph:\n\n${context.slice(0, 16000)}`,
      { temperature: 0.2 }
    );
    if (llmRes.ok && llmRes.text) {
      aiInterpretation = llmRes.text;
    } else if (llmRes.error) {
      aiInterpretation = `AI synthesis failed: ${llmRes.error}`;
    }
  }

  const structuredSynthesis = buildStructuredSynthesisFallback(
    papers,
    similarities,
    differences
  );

  const plainComparison = await buildPlainEnglishComparison(
    papers,
    similarities,
    differences
  );

  return {
    embeddingEngine: getEmbeddingEngineLabel(),
    similarityDisclaimer:
      "Scores measure computational text similarity (cosine similarity of text representations), NOT scientific accuracy or methodological equivalence.",
    tables,
    similarities: similarities.slice(0, 20),
    differences: differences.slice(0, 20),
    pairSimilarities,
    mostSimilarPair,
    leastSimilarPair,
    summaries: {
      reportedFacts,
      aiInterpretation,
    },
    structuredSynthesis,
    plainComparison,
  };
}

const PlainComparisonLlmSchema = z.object({
  overallResearchObjective: z.string(),
  paperByPaper: z
    .array(
      z.object({
        paperLabel: z.string(),
        title: z.string(),
        mainFocus: z.string(),
        researchObjective: z.string(),
        approachUsed: z.string(),
        theoriesAndModels: z.string(),
        importantTechnicalFactors: z.string(),
        mainFindings: z.string(),
      })
    )
    .default([]),
  researchMethodologySummary: z
    .array(
      z.object({
        paperLabel: z.string(),
        methodSummary: z.string(),
      })
    )
    .default([]),
  importantTheoriesAndConcepts: z
    .array(
      z.object({
        term: z.string(),
        explanation: z.string(),
        papers: z.array(z.string()).default([]),
      })
    )
    .default([]),
  similaritiesBetweenPapers: z.array(z.string()).default([]),
  differencesBetweenPapers: z.object({
    explanation: z.string(),
    paperCards: z
      .array(
        z.object({
          paperLabel: z.string(),
          focus: z.string(),
          method: z.string(),
          theories: z.string(),
          datasets: z.string(),
          findings: z.string(),
        })
      )
      .default([]),
  }),
  researchLimitations: z.object({
    perPaper: z
      .array(
        z.object({
          paperLabel: z.string(),
          heading: z.string(),
          explanation: z.string(),
          significance: z.string(),
          sourceType: z
            .enum(["Explicitly stated in paper", "AI-inferred by Gemini"])
            .default("Explicitly stated in paper"),
        })
      )
      .default([]),
    sharedLimitations: z.array(z.string()).default([]),
  }),
  keyFindingsAndInsights: z.object({
    collectivelyEstablish: z.string(),
    keyFindings: z.array(z.string()).default([]),
    remainsUnexploredInCollection: z.string(),
    futureDirections: z.array(z.string()).default([]),
  }),
});

async function buildPlainEnglishComparison(
  papers: AnalysedPaperInput[],
  similarities: SemanticFinding[],
  _differences: SemanticFinding[]
): Promise<PlainEnglishComparison> {
  const defaultPaperByPaper = papers.map((p) => {
    const methCite = getCitationsForField(p, "methodology")[0] ?? null;
    return {
      paperId: p.id,
      paperLabel: p.paperLabel,
      title: p.title,
      mainFocus: p.extracted.abstract,
      researchObjective: p.extracted.objective,
      approachUsed: p.extracted.research_approach || p.extracted.methodology,
      theoriesAndModels: p.extracted.algorithms_models,
      importantTechnicalFactors: p.extracted.experimental_setup || p.extracted.metrics,
      mainFindings: p.extracted.results,
      technicalMethodology: p.extracted.methodology,
      evidenceId: methCite?.evidenceId ?? null,
      pageNumber: methCite?.pageNumber ?? null,
    };
  });

  const defaultMethodologySummary = papers.map((p) => {
    const cite = getCitationsForField(p, "methodology")[0] ?? null;
    return {
      paperLabel: p.paperLabel,
      methodSummary: p.extracted.methodology,
      evidenceId: cite?.evidenceId ?? null,
      pageNumber: cite?.pageNumber ?? null,
    };
  });

  const defaultSimilar = similarities.slice(0, 4).map((s) => ({
    point: `${s.paperALabel} and ${s.paperBLabel} share overlapping characteristics in ${s.dimension.toLowerCase()}.`,
    citations: s.citations.map((c) => {
      const pLabel = papers.find((x) => x.id === c.paperId)?.paperLabel ?? "Paper";
      return {
        label: `${pLabel} – Page ${c.pageNumber}`,
        evidenceId: c.evidenceId,
        pageNumber: c.pageNumber,
      };
    }),
  }));

  const defaultDifferences: PlainEnglishComparison["differencesBetweenPapers"] = {
    explanation:
      "The uploaded papers differ in their core focus, methodologies, and evaluation setups.",
    paperCards: papers.map((p) => {
      const cite = getCitationsForField(p, "results")[0] ?? null;
      return {
        paperLabel: p.paperLabel,
        focus: p.extracted.objective.slice(0, 140),
        method: p.extracted.methodology.slice(0, 140),
        theories: p.extracted.algorithms_models.slice(0, 140),
        datasets: p.extracted.datasets.slice(0, 120),
        findings: p.extracted.results.slice(0, 140),
        evidenceId: cite?.evidenceId ?? null,
        pageNumber: cite?.pageNumber ?? null,
      };
    }),
  };

  const defaultLimitations: PlainEnglishComparison["researchLimitations"] = {
    perPaper: papers
      .filter((p) => isSpecified(p.extracted.limitations))
      .map((p) => {
        const cite = getCitationsForField(p, "limitations")[0] ?? null;
        return {
          paperLabel: p.paperLabel,
          heading: `Reported constraint in ${p.paperLabel}`,
          explanation: p.extracted.limitations,
          significance:
            "Defines the boundary conditions under which this paper's conclusions hold.",
          sourceType: "Explicitly stated in paper" as const,
          evidenceId: cite?.evidenceId ?? null,
          pageNumber: cite?.pageNumber ?? null,
        };
      }),
    sharedLimitations: [],
  };

  const fallback: PlainEnglishComparison = {
    overallResearchObjective: `This collection compares ${papers.length} papers (${papers
      .map((p) => p.paperLabel)
      .join(", ")}) across their research objectives, methodologies, theoretical frameworks, and findings.`,
    paperByPaper: defaultPaperByPaper,
    researchMethodologySummary: defaultMethodologySummary,
    importantTheoriesAndConcepts: [],
    similaritiesBetweenPapers: defaultSimilar,
    differencesBetweenPapers: defaultDifferences,
    researchLimitations: defaultLimitations,
    keyFindingsAndInsights: {
      collectivelyEstablish:
        "Together, the uploaded papers illustrate complementary approaches to the topic within this collection.",
      keyFindings: papers
        .filter((p) => isSpecified(p.extracted.results))
        .map((p) => `[${p.paperLabel}] ${p.extracted.results.slice(0, 180)}`),
      remainsUnexploredInCollection:
        "Cross-evaluating these approaches under shared benchmarks remains open within the uploaded papers.",
      futureDirections: papers
        .filter((p) => isSpecified(p.extracted.future_work))
        .map((p) => `[${p.paperLabel}] ${p.extracted.future_work.slice(0, 160)}`),
    },
  };

  if (!isLlmConfigured() || papers.length < 2) {
    return fallback;
  }

  const context = papers
    .map(
      (p) =>
        `[${p.paperLabel}] ${p.title}\nAbstract: ${p.extracted.abstract}\nObjective: ${p.extracted.objective}\nApproach: ${p.extracted.research_approach}\nMethodology: ${p.extracted.methodology}\nModels/Theories: ${p.extracted.algorithms_models}\nDatasets: ${p.extracted.datasets}\nSetup/Metrics: ${p.extracted.experimental_setup} | ${p.extracted.metrics}\nResults: ${p.extracted.results}\nConclusion: ${p.extracted.conclusion}\nLimitations: ${p.extracted.limitations}\nFuture Work: ${p.extracted.future_work}`
    )
    .join("\n\n");

  const llmRes = await generateContent(
    `You are a senior AI research explainer. Transform dense academic content into a deeply structured, readable comparison WITHOUT dropping important scientific terminology, theories, technical factors, or findings.
Return ONLY valid JSON matching this schema:
{
  "overallResearchObjective": "Clear explanation of the overarching objective across the uploaded papers.",
  "paperByPaper": [{
    "paperLabel": "P1",
    "title": "Paper title",
    "mainFocus": "Concise, informative explanation of main focus",
    "researchObjective": "What the paper aims to establish or test",
    "approachUsed": "Research approach used",
    "theoriesAndModels": "Exact theories, models, or algorithms preserved",
    "importantTechnicalFactors": "Key technical factors, parameters, or experimental conditions preserved",
    "mainFindings": "Core findings with [P1] reference"
  }],
  "researchMethodologySummary": [{ "paperLabel": "P1", "methodSummary": "Structured explanation of methodology preserving technical terms" }],
  "importantTheoriesAndConcepts": [{ "term": "Technical term or theory", "explanation": "Simple explanation of what it means", "papers": ["P1", "P2"] }],
  "similaritiesBetweenPapers": ["Shared characteristic with [P1] [P2] references", ...],
  "differencesBetweenPapers": {
    "explanation": "Brief overview of how the papers diverge",
    "paperCards": [{ "paperLabel": "P1", "focus": "short phrase", "method": "short phrase", "theories": "short phrase", "datasets": "short phrase", "findings": "short phrase" }]
  },
  "researchLimitations": {
    "perPaper": [{ "paperLabel": "P1", "heading": "Meaningful heading", "explanation": "What the limitation is", "significance": "Why it matters", "sourceType": "Explicitly stated in paper"|"AI-inferred by Gemini" }],
    "sharedLimitations": ["Limitation shared across multiple papers"]
  },
  "keyFindingsAndInsights": {
    "collectivelyEstablish": "What the papers establish together",
    "keyFindings": ["Key finding with [P#] reference", ...],
    "remainsUnexploredInCollection": "What remains open within this collection only (never claim a global literature gap)",
    "futureDirections": ["Potential direction for future research", ...]
  }
}`,
    `Create a structured, technical-preserving comparison for these ${papers.length} papers:\n\n${context.slice(
      0,
      18000
    )}`,
    { jsonMode: true, temperature: 0.2, timeoutMs: 30000 }
  );

  if (!llmRes.ok || !llmRes.text) {
    return fallback;
  }

  try {
    const cleaned = llmRes.text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = PlainComparisonLlmSchema.safeParse(JSON.parse(cleaned));
    if (!parsed.success) return fallback;

    const d = parsed.data;
    return {
      overallResearchObjective: d.overallResearchObjective,
      paperByPaper: papers.map((p, idx) => {
        const ai = d.paperByPaper.find((x) => x.paperLabel === p.paperLabel) ?? d.paperByPaper[idx];
        const methCite = getCitationsForField(p, "methodology")[0] ?? null;
        return {
          paperId: p.id,
          paperLabel: p.paperLabel,
          title: ai?.title || p.title,
          mainFocus: ai?.mainFocus || p.extracted.abstract,
          researchObjective: ai?.researchObjective || p.extracted.objective,
          approachUsed: ai?.approachUsed || p.extracted.research_approach || p.extracted.methodology,
          theoriesAndModels: ai?.theoriesAndModels || p.extracted.algorithms_models,
          importantTechnicalFactors:
            ai?.importantTechnicalFactors || p.extracted.experimental_setup || p.extracted.metrics,
          mainFindings: ai?.mainFindings || p.extracted.results,
          technicalMethodology: p.extracted.methodology,
          evidenceId: methCite?.evidenceId ?? null,
          pageNumber: methCite?.pageNumber ?? null,
        };
      }),
      researchMethodologySummary: papers.map((p, idx) => {
        const ai =
          d.researchMethodologySummary.find((x) => x.paperLabel === p.paperLabel) ??
          d.researchMethodologySummary[idx];
        const cite = getCitationsForField(p, "methodology")[0] ?? null;
        return {
          paperLabel: p.paperLabel,
          methodSummary: ai?.methodSummary || p.extracted.methodology,
          evidenceId: cite?.evidenceId ?? null,
          pageNumber: cite?.pageNumber ?? null,
        };
      }),
      importantTheoriesAndConcepts: d.importantTheoriesAndConcepts,
      similaritiesBetweenPapers: d.similaritiesBetweenPapers.map((point, idx) => {
        const simCite = similarities[idx]?.citations ?? similarities[0]?.citations ?? [];
        return {
          point,
          citations: simCite.map((c) => {
            const pLabel = papers.find((x) => x.id === c.paperId)?.paperLabel ?? "Paper";
            return {
              label: `${pLabel} – Page ${c.pageNumber}`,
              evidenceId: c.evidenceId,
              pageNumber: c.pageNumber,
            };
          }),
        };
      }),
      differencesBetweenPapers: {
        explanation: d.differencesBetweenPapers.explanation,
        paperCards: papers.map((p, idx) => {
          const ai =
            d.differencesBetweenPapers.paperCards.find((x) => x.paperLabel === p.paperLabel) ??
            d.differencesBetweenPapers.paperCards[idx];
          const cite = getCitationsForField(p, "results")[0] ?? null;
          return {
            paperLabel: p.paperLabel,
            focus: ai?.focus || p.extracted.objective.slice(0, 120),
            method: ai?.method || p.extracted.methodology.slice(0, 120),
            theories: ai?.theories || p.extracted.algorithms_models.slice(0, 120),
            datasets: ai?.datasets || p.extracted.datasets.slice(0, 120),
            findings: ai?.findings || p.extracted.results.slice(0, 120),
            evidenceId: cite?.evidenceId ?? null,
            pageNumber: cite?.pageNumber ?? null,
          };
        }),
      },
      researchLimitations: {
        perPaper: d.researchLimitations.perPaper.map((lim) => {
          const p = papers.find((x) => x.paperLabel === lim.paperLabel) ?? papers[0];
          const cite = p ? getCitationsForField(p, "limitations")[0] ?? null : null;
          return {
            ...lim,
            evidenceId: cite?.evidenceId ?? null,
            pageNumber: cite?.pageNumber ?? null,
          };
        }),
        sharedLimitations: d.researchLimitations.sharedLimitations,
      },
      keyFindingsAndInsights: d.keyFindingsAndInsights,
    };
  } catch {
    return fallback;
  }
}

export async function compareTwoPapers(
  paperA: AnalysedPaperInput,
  paperB: AnalysedPaperInput
) {
  const fields: Array<{
    field: string;
    label: string;
    paperAValue: string;
    paperBValue: string;
    paperACitations: Array<{ label: string; evidenceId: string; pageNumber: number }>;
    paperBCitations: Array<{ label: string; evidenceId: string; pageNumber: number }>;
    similarityScore: number | null;
  }> = [];

  const similarities: SemanticFinding[] = [];
  const differences: SemanticFinding[] = [];

  const compareVals: Array<{ idx: number; valA: string; valB: string }> = [];
  const compareTexts: string[] = [];
  COMPARE_DIMENSIONS.forEach((dim, idx) => {
    const valA = String(paperA.extracted[dim.key] ?? "Not specified in the paper");
    const valB = String(paperB.extracted[dim.key] ?? "Not specified in the paper");
    if (isSpecified(valA) && isSpecified(valB)) {
      compareVals.push({ idx, valA, valB });
      compareTexts.push(valA, valB);
    }
  });
  const pairBatch = await embedTextsBatch(compareTexts, true);
  const pairScoreByIdx = new Map<number, number>();
  compareVals.forEach((item, pos) => {
    const embA = pairBatch.vectors[pos * 2] ?? [];
    const embB = pairBatch.vectors[pos * 2 + 1] ?? [];
    pairScoreByIdx.set(item.idx, Number(cosineSimilarity(embA, embB).toFixed(3)));
  });

  for (let idx = 0; idx < COMPARE_DIMENSIONS.length; idx++) {
    const dim = COMPARE_DIMENSIONS[idx];
    const valA = String(paperA.extracted[dim.key] ?? "Not specified in the paper");
    const valB = String(paperB.extracted[dim.key] ?? "Not specified in the paper");
    const citesA = getCitationsForField(paperA, dim.key);
    const citesB = getCitationsForField(paperB, dim.key);

    let sim: number | null = pairScoreByIdx.get(idx) ?? null;
    if (sim !== null) {
      const combinedCites = [...citesA.slice(0, 1), ...citesB.slice(0, 1)];
      const finding: SemanticFinding = {
        id: `pair-${paperA.paperLabel}-${paperB.paperLabel}-${dim.key}`,
        kind: sim >= 0.42 ? "similarity" : "difference",
        dimension: dim.label,
        paperAId: paperA.id,
        paperALabel: paperA.paperLabel,
        paperBId: paperB.id,
        paperBLabel: paperB.paperLabel,
        similarityScore: sim,
        scoreLabel: "computational text similarity",
        summary:
          sim >= 0.42
            ? `${paperA.paperLabel} and ${paperB.paperLabel} share overlapping ${dim.label.toLowerCase()} focus (computational text similarity: ${sim}).`
            : `${paperA.paperLabel} and ${paperB.paperLabel} differ in ${dim.label.toLowerCase()} (computational text similarity: ${sim}).`,
        significance:
          sim < 0.42
            ? `Differences in ${dim.label.toLowerCase()} should be weighed before comparing outcomes.`
            : undefined,
        citations: combinedCites,
      };
      if (finding.kind === "similarity") similarities.push(finding);
      else differences.push(finding);
    }

    fields.push({
      field: dim.key,
      label: dim.label,
      paperAValue: valA,
      paperBValue: valB,
      paperACitations: citesA.map((c) => ({
        label: c.label,
        evidenceId: c.evidenceId,
        pageNumber: c.pageNumber,
      })),
      paperBCitations: citesB.map((c) => ({
        label: c.label,
        evidenceId: c.evidenceId,
        pageNumber: c.pageNumber,
      })),
      similarityScore: sim,
    });
  }

  return {
    paperA: {
      id: paperA.id,
      paperLabel: paperA.paperLabel,
      title: paperA.title,
      authors: paperA.authors,
      year: paperA.year,
    },
    paperB: {
      id: paperB.id,
      paperLabel: paperB.paperLabel,
      title: paperB.title,
      authors: paperB.authors,
      year: paperB.year,
    },
    embeddingEngine: getEmbeddingEngineLabel(),
    fields,
    similarities,
    differences,
  };
}
