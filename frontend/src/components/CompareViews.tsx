import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Sparkles,
  Columns2,
  FileText,
  Scale,
  CheckCircle2,
  GitCompare,
  AlertCircle,
  Lightbulb,
  BookMarked,
  FlaskConical,
} from "lucide-react";
import {
  CollectionComparisonResponse,
  PaperRecord,
  TwoPaperCompareResponse,
} from "../types";
import { Visualizations } from "./Visualizations";

interface CompareAllProps {
  comparison: CollectionComparisonResponse | null;
  papers: PaperRecord[];
  onOpenEvidence: (id: string) => void;
}

export function CompareAllView({ comparison, papers, onOpenEvidence }: CompareAllProps) {
  const [showDetailedTables, setShowDetailedTables] = useState(false);
  const [expandedTech, setExpandedTech] = useState<Record<string, boolean>>({});

  if (!comparison?.available) {
    return (
      <div className="bg-white rounded-2xl p-10 text-center shadow-sm ring-1 ring-slate-200/70">
        <p className="text-base text-slate-600">
          Comparison insights will appear here once at least one paper is processed.
        </p>
      </div>
    );
  }

  const plain = comparison.plainComparison;

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
          Structured Research Comparison
        </h1>
        <p className="text-base text-slate-500 mt-1">
          Organized by objective, paper-by-paper breakdown, methodology, theories, similarities,
          differences, limitations, and key findings.
        </p>
      </div>

      {/* 1. OVERALL RESEARCH OBJECTIVE */}
      <section className="bg-white/95 rounded-2xl p-6 sm:p-8 shadow-sm border-2 border-blue-900/25 border-l-4 border-l-blue-900 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">1. Overall Research Objective</h2>
        </div>
        <p className="text-base leading-relaxed text-slate-700">
          {plain?.overallResearchObjective || comparison.summaries.aiInterpretation}
        </p>
      </section>

      {/* 2. PAPER-BY-PAPER EXPLANATION */}
      {plain?.paperByPaper && plain.paperByPaper.length > 0 && (
        <section className="space-y-5">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">2. Paper-by-Paper Explanation</h2>
            <p className="text-sm text-slate-500">
              Each paper structured with descriptive side headings preserving technical terminology.
            </p>
          </div>

          <div className="space-y-5">
            {plain.paperByPaper.map((pbp) => {
              const showRaw = Boolean(expandedTech[pbp.paperId]);
              return (
                <div
                  key={pbp.paperId}
                  className="bg-white rounded-2xl p-6 sm:p-7 shadow-sm ring-1 ring-slate-200/70 space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 text-xs font-bold shrink-0">
                        {pbp.paperLabel}
                      </span>
                      <h3 className="text-lg font-semibold text-slate-900">{pbp.title}</h3>
                    </div>
                    {pbp.evidenceId && pbp.pageNumber && (
                      <button
                        onClick={() => onOpenEvidence(pbp.evidenceId!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold shrink-0"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        {pbp.paperLabel} – Page {pbp.pageNumber}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 text-sm">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-indigo-700 mb-1">
                        Main Focus
                      </div>
                      <p className="text-slate-700 leading-relaxed">{pbp.mainFocus}</p>
                    </div>
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-indigo-700 mb-1">
                        Research Objective
                      </div>
                      <p className="text-slate-700 leading-relaxed">{pbp.researchObjective}</p>
                    </div>
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-indigo-700 mb-1">
                        Approach Used
                      </div>
                      <p className="text-slate-700 leading-relaxed">{pbp.approachUsed}</p>
                    </div>
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-indigo-700 mb-1">
                        Theories and Models
                      </div>
                      <p className="text-slate-700 leading-relaxed">{pbp.theoriesAndModels}</p>
                    </div>
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-indigo-700 mb-1">
                        Important Technical Factors
                      </div>
                      <p className="text-slate-700 leading-relaxed">
                        {pbp.importantTechnicalFactors}
                      </p>
                    </div>
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-indigo-700 mb-1">
                        Main Findings
                      </div>
                      <p className="text-slate-700 leading-relaxed">{pbp.mainFindings}</p>
                    </div>
                  </div>

                  <div>
                    <button
                      onClick={() =>
                        setExpandedTech((prev) => ({
                          ...prev,
                          [pbp.paperId]: !prev[pbp.paperId],
                        }))
                      }
                      className="text-xs font-semibold text-indigo-700 hover:underline inline-flex items-center gap-1"
                    >
                      {showRaw ? "Hide full extracted methodology" : "View full extracted methodology"}
                      {showRaw ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {showRaw && (
                      <div className="mt-2.5 rounded-xl bg-slate-50 p-4 text-sm text-slate-700 leading-relaxed">
                        {pbp.technicalMethodology}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. RESEARCH METHODOLOGY */}
      {plain?.researchMethodologySummary && plain.researchMethodologySummary.length > 0 && (
        <section className="bg-white rounded-2xl p-6 sm:p-8 shadow-sm ring-1 ring-slate-200/70 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <FlaskConical className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900">3. Research Methodology</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {plain.researchMethodologySummary.map((m) => (
              <div key={m.paperLabel} className="rounded-xl bg-slate-50 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-800">{m.paperLabel}</span>
                  {m.evidenceId && m.pageNumber && (
                    <button
                      onClick={() => onOpenEvidence(m.evidenceId!)}
                      className="text-xs font-semibold text-indigo-700 hover:underline"
                    >
                      {m.paperLabel} – Page {m.pageNumber}
                    </button>
                  )}
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">{m.methodSummary}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. IMPORTANT THEORIES AND CONCEPTS */}
      {plain?.importantTheoriesAndConcepts && plain.importantTheoriesAndConcepts.length > 0 && (
        <section className="bg-white rounded-2xl p-6 sm:p-8 shadow-sm ring-1 ring-slate-200/70 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <BookMarked className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                4. Important Theories and Concepts
              </h2>
              <p className="text-xs text-slate-500">
                Key scientific terms preserved from the papers with clear explanations
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {plain.importantTheoriesAndConcepts.map((tc, idx) => (
              <div key={idx} className="rounded-xl bg-slate-50 p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 text-sm">{tc.term}</span>
                  {tc.papers.length > 0 && (
                    <span className="text-xs font-semibold text-indigo-700">
                      [{tc.papers.join(", ")}]
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">{tc.explanation}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. SIMILARITIES BETWEEN PAPERS */}
      {plain?.similaritiesBetweenPapers && plain.similaritiesBetweenPapers.length > 0 && (
        <section className="bg-white rounded-2xl p-6 sm:p-8 shadow-sm ring-1 ring-slate-200/70 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900">
              5. Similarities Between Papers
            </h2>
          </div>

          <ul className="space-y-2.5">
            {plain.similaritiesBetweenPapers.map((item, idx) => (
              <li
                key={idx}
                className="rounded-xl bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <span className="text-sm text-slate-800 leading-relaxed flex-1 min-w-[220px]">
                  • {item.point}
                </span>
                {item.citations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {item.citations.map((c, i) => (
                      <button
                        key={i}
                        onClick={() => onOpenEvidence(c.evidenceId)}
                        className="px-2.5 py-1 rounded-lg bg-white ring-1 ring-indigo-200 text-indigo-800 text-xs font-semibold hover:bg-indigo-50"
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 6. DIFFERENCES BETWEEN PAPERS */}
      {plain?.differencesBetweenPapers && plain.differencesBetweenPapers.paperCards.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <GitCompare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-slate-900">6. Differences Between Papers</h2>
              <p className="text-sm text-slate-500">{plain.differencesBetweenPapers.explanation}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {plain.differencesBetweenPapers.paperCards.map((card) => (
              <div
                key={card.paperLabel}
                className="bg-white rounded-2xl p-6 shadow-sm ring-1 ring-slate-200/70 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 text-xs font-bold">
                    PAPER {card.paperLabel}
                  </span>
                  {card.evidenceId && card.pageNumber && (
                    <button
                      onClick={() => onOpenEvidence(card.evidenceId!)}
                      className="text-xs font-semibold text-indigo-700 hover:underline"
                    >
                      {card.paperLabel} – Page {card.pageNumber}
                    </button>
                  )}
                </div>
                <ul className="space-y-2 text-sm text-slate-700">
                  <li>
                    <strong className="text-slate-900">Focus:</strong> {card.focus}
                  </li>
                  <li>
                    <strong className="text-slate-900">Method:</strong> {card.method}
                  </li>
                  <li>
                    <strong className="text-slate-900">Theories:</strong> {card.theories}
                  </li>
                  <li>
                    <strong className="text-slate-900">Datasets:</strong> {card.datasets}
                  </li>
                  <li>
                    <strong className="text-slate-900">Findings:</strong> {card.findings}
                  </li>
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7. RESEARCH LIMITATIONS */}
      {plain?.researchLimitations &&
        (plain.researchLimitations.perPaper.length > 0 ||
          plain.researchLimitations.sharedLimitations.length > 0) && (
          <section className="space-y-5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-semibold text-slate-900">7. Research Limitations</h2>
                <p className="text-sm text-slate-500">
                  Per-paper constraints and shared limitations, distinguishing explicit statements
                  from Gemini-inferred limits.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {plain.researchLimitations.perPaper.map((lim, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-2xl p-6 shadow-sm ring-1 ring-slate-200/70 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 text-xs font-bold">
                      {lim.paperLabel}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        lim.sourceType === "Explicitly stated in paper"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {lim.sourceType}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900">{lim.heading}</h3>
                  <p className="text-sm text-slate-700 leading-relaxed">{lim.explanation}</p>
                  <p className="text-sm text-slate-500 leading-relaxed">
                    <strong className="text-slate-700">Significance:</strong> {lim.significance}
                  </p>
                  {lim.evidenceId && lim.pageNumber && (
                    <button
                      onClick={() => onOpenEvidence(lim.evidenceId!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {lim.paperLabel} – Page {lim.pageNumber}
                    </button>
                  )}
                </div>
              ))}
            </div>

            {plain.researchLimitations.sharedLimitations.length > 0 && (
              <div className="bg-white rounded-2xl p-6 shadow-sm ring-1 ring-slate-200/70 space-y-2.5">
                <h3 className="text-base font-semibold text-slate-900">
                  Shared Limitations Across the Collection
                </h3>
                <ul className="space-y-1.5 text-sm text-slate-700">
                  {plain.researchLimitations.sharedLimitations.map((s, i) => (
                    <li key={i}>• {s}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

      {/* 8. KEY FINDINGS AND INSIGHTS */}
      {plain?.keyFindingsAndInsights && (
        <section className="bg-white rounded-2xl p-6 sm:p-8 shadow-sm ring-1 ring-slate-200/70 space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <Lightbulb className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900">8. Key Findings and Insights</h2>
          </div>

          {plain.keyFindingsAndInsights.keyFindings.length > 0 && (
            <div className="rounded-xl bg-indigo-50/40 p-5 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-indigo-800">
                Highlighted Key Findings
              </div>
              <ul className="space-y-1.5 text-sm text-slate-800">
                {plain.keyFindingsAndInsights.keyFindings.map((kf, i) => (
                  <li key={i}>• {kf}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-xl bg-slate-50 p-5 space-y-1.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
                Collectively Established
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">
                {plain.keyFindingsAndInsights.collectivelyEstablish}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-5 space-y-1.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                Open Within This Collection
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">
                {plain.keyFindingsAndInsights.remainsUnexploredInCollection}
              </p>
            </div>
          </div>

          {plain.keyFindingsAndInsights.futureDirections.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Potential Future Research Directions
              </div>
              <ul className="space-y-1.5 text-sm text-slate-700">
                {plain.keyFindingsAndInsights.futureDirections.map((dir, i) => (
                  <li key={i}>• {dir}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* SIMILARITY ANALYSIS */}
      {(comparison.pairSimilarities?.length ?? 0) > 0 && (
        <section className="space-y-5">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Computational Text Similarity
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {comparison.similarityDisclaimer} (Engine: {comparison.embeddingEngine})
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {comparison.pairSimilarities!.map((pair) => (
              <div
                key={pair.pairLabel}
                className="bg-white rounded-2xl p-6 shadow-sm ring-1 ring-slate-200/70 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-semibold text-slate-900">{pair.pairLabel}</span>
                  <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 text-sm font-bold">
                    {(pair.overallScore * 100).toFixed(0)}% overall
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  {[
                    ["Abstract", pair.abstractScore],
                    ["Objective", pair.objectiveScore],
                    ["Methodology", pair.methodologyScore],
                    ["Conclusion", pair.conclusionScore],
                  ].map(([label, val]) => (
                    <div key={String(label)} className="bg-slate-50 rounded-xl p-3 space-y-1.5">
                      <div className="flex justify-between text-slate-600 font-medium">
                        <span>{label}</span>
                        <span>{val !== null ? Number(val).toFixed(2) : "N/A"}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 rounded-full"
                          style={{ width: `${Math.round(Number(val || 0) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <Visualizations
            gapsData={null}
            pairSimilarities={comparison.pairSimilarities}
            papers={papers}
            mode="similarity"
          />
        </section>
      )}

      {/* DETAILED TABLES (Progressive Disclosure) */}
      <section className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/70 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowDetailedTables((v) => !v)}
          className="w-full px-6 py-5 flex items-center justify-between text-left hover:bg-slate-50/70 transition-colors"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Technical Field-by-Field Comparison Tables
            </h2>
            <p className="text-sm text-slate-500">
              Expand to inspect full raw extracted text and all page citations across{" "}
              {papers.length} papers.
            </p>
          </div>
          {showDetailedTables ? (
            <ChevronUp className="w-5 h-5 text-slate-500" />
          ) : (
            <ChevronDown className="w-5 h-5 text-slate-500" />
          )}
        </button>

        {showDetailedTables && (
          <div className="px-6 pb-6 space-y-6 border-t border-slate-100 pt-5">
            {comparison.tables.map((tbl) => (
              <div key={tbl.id} className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-800">{tbl.title}</h3>
                <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5 w-24">Paper</th>
                        <th className="px-4 py-2.5">Extracted Content</th>
                        <th className="px-4 py-2.5 w-36">Evidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tbl.rows.map((row) => (
                        <tr key={row.paperId} className="align-top">
                          <td className="px-4 py-3 font-semibold text-indigo-800">
                            {row.paperLabel}
                          </td>
                          <td className="px-4 py-3 text-slate-700 leading-relaxed">{row.value}</td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1.5">
                              {row.citations.map((c, idx) => (
                                <button
                                  key={idx}
                                  onClick={() => onOpenEvidence(c.evidenceId)}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-medium"
                                >
                                  {c.label}
                                </button>
                              ))}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

interface TwoPaperProps {
  completedPapers: PaperRecord[];
  pairA: string;
  pairB: string;
  onChangePairA: (id: string) => void;
  onChangePairB: (id: string) => void;
  pairResult: TwoPaperCompareResponse | null;
  pairLoading: boolean;
  onOpenEvidence: (id: string) => void;
}

export function TwoPaperView({
  completedPapers,
  pairA,
  pairB,
  onChangePairA,
  onChangePairB,
  pairResult,
  pairLoading,
  onOpenEvidence,
}: TwoPaperProps) {
  const [expandedFields, setExpandedFields] = useState<Record<string, boolean>>({});

  if (completedPapers.length < 2) {
    return (
      <div className="bg-white rounded-2xl p-10 text-center shadow-sm ring-1 ring-slate-200/70">
        <p className="text-base text-slate-600">
          At least <strong>two successfully analysed papers</strong> are required for side-by-side
          comparison. Currently analysed: {completedPapers.length}.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
          <Columns2 className="w-7 h-7 text-indigo-700" />
          Two-Paper Workspace
        </h1>
        <p className="text-base text-slate-500 mt-1">
          Focused side-by-side comparison of any two analysed papers.
        </p>
      </div>

      <div className="bg-white rounded-2xl p-5 shadow-sm ring-1 ring-slate-200/70 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
            Paper A
          </label>
          <select
            value={pairA}
            onChange={(e) => onChangePairA(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            {completedPapers.map((p) => (
              <option key={p.id} value={p.id} disabled={p.id === pairB}>
                {p.paper_label}: {p.title || p.filename}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
            Paper B
          </label>
          <select
            value={pairB}
            onChange={(e) => onChangePairB(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            {completedPapers.map((p) => (
              <option key={p.id} value={p.id} disabled={p.id === pairA}>
                {p.paper_label}: {p.title || p.filename}
              </option>
            ))}
          </select>
        </div>
      </div>

      {pairLoading && <p className="text-sm text-slate-500">Comparing selected papers...</p>}

      {pairResult && !pairLoading && (
        <div className="space-y-4">
          {pairResult.fields.map((f) => {
            const isLong = f.paperAValue.length > 220 || f.paperBValue.length > 220;
            const expanded = Boolean(expandedFields[f.field]);
            return (
              <div
                key={f.field}
                className="bg-white rounded-2xl p-6 shadow-sm ring-1 ring-slate-200/70 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Scale className="w-4 h-4 text-indigo-700" />
                    <h3 className="text-base font-semibold text-slate-900">{f.label}</h3>
                  </div>
                  {f.similarityScore !== null && (
                    <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium">
                      Text similarity: {f.similarityScore}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {[
                    {
                      label: pairResult.paperA.paperLabel,
                      val: f.paperAValue,
                      cites: f.paperACitations,
                    },
                    {
                      label: pairResult.paperB.paperLabel,
                      val: f.paperBValue,
                      cites: f.paperBCitations,
                    },
                  ].map((side) => (
                    <div key={side.label} className="rounded-xl bg-slate-50 p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-indigo-800">{side.label}</span>
                        <div className="flex flex-wrap gap-1.5">
                          {side.cites.map((c, idx) => (
                            <button
                              key={idx}
                              onClick={() => onOpenEvidence(c.evidenceId)}
                              className="px-2.5 py-0.5 rounded-lg bg-white ring-1 ring-indigo-200 text-indigo-800 text-xs font-medium hover:bg-indigo-50"
                            >
                              {c.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p
                        className={`text-sm text-slate-700 leading-relaxed ${
                          !expanded && isLong ? "line-clamp-3" : ""
                        }`}
                      >
                        {side.val}
                      </p>
                    </div>
                  ))}
                </div>

                {isLong && (
                  <button
                    onClick={() =>
                      setExpandedFields((prev) => ({ ...prev, [f.field]: !prev[f.field] }))
                    }
                    className="text-xs font-semibold text-indigo-700 hover:underline"
                  >
                    {expanded ? "Collapse full text" : "Show full text"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
