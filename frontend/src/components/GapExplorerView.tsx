import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, FileText, Sparkles } from "lucide-react";
import { GapAnalysisResponse, PaperPairSimilarity } from "../types";
import { Visualizations } from "./Visualizations";

type GapTab =
  | "theme_coverage"
  | "limitations"
  | "methodology"
  | "questions"
  | "conflicts"
  | "ai_synthesis";

interface Props {
  gapsData: GapAnalysisResponse | null;
  pairSimilarities?: PaperPairSimilarity[];
  llmConfigured: boolean;
  onOpenEvidence: (id: string) => void;
}

export function GapExplorerView({
  gapsData,
  pairSimilarities,
  llmConfigured,
  onOpenEvidence,
}: Props) {
  const [gapTab, setGapTab] = useState<GapTab>("theme_coverage");
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [showMatrix, setShowMatrix] = useState(false);

  if (!gapsData) {
    return (
      <div className="bg-white rounded-2xl p-10 text-center shadow-sm ring-1 ring-slate-200/70">
        <p className="text-base text-slate-600">Loading Knowledge Gap Explorer...</p>
      </div>
    );
  }

  const tabs: Array<{ id: GapTab; label: string; count: number }> = [
    { id: "theme_coverage", label: "Theme Coverage", count: gapsData.gaps.length },
    {
      id: "limitations",
      label: "Research Limitations",
      count: gapsData.researchLimitations?.length ?? 0,
    },
    {
      id: "methodology",
      label: "Methodology Gaps",
      count: gapsData.methodologyGaps?.length ?? 0,
    },
    {
      id: "questions",
      label: "Unanswered Questions",
      count: gapsData.futureWorkDirections.length,
    },
    {
      id: "conflicts",
      label: "Conflicting Findings",
      count: gapsData.conflictingFindings?.length ?? 0,
    },
    {
      id: "ai_synthesis",
      label: "AI Gap Synthesis",
      count: gapsData.aiGapSynthesis?.length ?? 0,
    },
  ];

  const activeList =
    gapTab === "theme_coverage"
      ? gapsData.gaps
      : gapTab === "limitations"
        ? (gapsData.researchLimitations ?? [])
        : gapTab === "methodology"
          ? (gapsData.methodologyGaps ?? [])
          : gapTab === "questions"
            ? gapsData.futureWorkDirections
            : gapTab === "conflicts"
              ? (gapsData.conflictingFindings ?? [])
              : (gapsData.aiGapSynthesis ?? []);

  const themes = gapsData.themes ?? [];
  const totalThemes = themes.length;
  const meetsThreshold = gapsData.analysedCount >= 3 && gapsData.thresholdMaxPresent > 0;
  const threshold = gapsData.thresholdMaxPresent;
  const uncertainThemes = meetsThreshold
    ? themes.filter((t) => t.unknownCount > 0).length
    : 0;
  const wellCoveredThemes = meetsThreshold
    ? themes.filter((t) => t.unknownCount === 0 && t.presentCount > threshold).length
    : 0;
  const underrepresentedThemes = meetsThreshold
    ? themes.filter(
        (t) => t.unknownCount === 0 && t.presentCount >= 1 && t.presentCount <= threshold
      ).length
    : 0;
  const pct = (count: number) =>
    totalThemes > 0 ? `${Math.round((count / totalThemes) * 100)}%` : "0%";

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
          <Sparkles className="w-7 h-7 text-indigo-700" />
          Knowledge Gap Explorer
        </h1>
        <p className="text-base text-slate-600 mt-1">
          {meetsThreshold
            ? `Analysed ${gapsData.analysedCount} papers • Underrepresentation threshold: 1 ≤ present ≤ ${threshold} (floor(N/3), N ≥ 3).`
            : `Analysed ${gapsData.analysedCount} of 3 minimum papers • Theme gap classification requires N ≥ 3 (1 ≤ present ≤ floor(N/3)).`}
        </p>
      </div>

      <div className="rounded-2xl bg-amber-50/90 p-5 ring-1 ring-amber-200/80 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <p className="text-sm text-amber-950 leading-relaxed">
          <strong>Collection Scope Notice:</strong> {gapsData.notice}
        </p>
      </div>

      {/* Key Research Insights */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-950">Key Research Insights</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white/95 rounded-2xl p-5 shadow-sm border border-white/80">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Research Themes Identified
            </div>
            <div className="text-3xl font-bold text-slate-950 mt-2">{totalThemes}</div>
            <div className="text-xs text-slate-500 mt-1">
              Extracted from {gapsData.analysedCount} analysed paper(s)
            </div>
          </div>

          <div className="bg-white/95 rounded-2xl p-5 shadow-sm border border-white/80">
            <div className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
              Well-Covered Themes
            </div>
            <div className="text-3xl font-bold text-slate-950 mt-2">
              {meetsThreshold ? wellCoveredThemes : "—"}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {meetsThreshold
                ? `${pct(wellCoveredThemes)} of themes (> ${threshold} paper)`
                : "Requires ≥ 3 analysed papers"}
            </div>
          </div>

          <div className="bg-white/95 rounded-2xl p-5 shadow-sm border border-white/80">
            <div className="text-xs font-semibold uppercase tracking-wider text-rose-700">
              Underrepresented Themes
            </div>
            <div className="text-3xl font-bold text-slate-950 mt-2">
              {meetsThreshold ? underrepresentedThemes : "—"}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {meetsThreshold
                ? `${pct(underrepresentedThemes)} of themes (≤ ${threshold} paper)`
                : "Requires ≥ 3 analysed papers"}
            </div>
          </div>

          <div className="bg-white/95 rounded-2xl p-5 shadow-sm border border-white/80">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-700">
              Uncertain Themes
            </div>
            <div className="text-3xl font-bold text-slate-950 mt-2">
              {meetsThreshold ? uncertainThemes : "—"}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {meetsThreshold
                ? `${pct(uncertainThemes)} with unknown extraction`
                : "Requires ≥ 3 analysed papers"}
            </div>
          </div>
        </div>
      </section>

      <Visualizations gapsData={gapsData} pairSimilarities={pairSimilarities} mode="gaps" />

      {/* Pill Navigation */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setGapTab(t.id)}
            className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
              gapTab === t.id
                ? "bg-indigo-700 text-white shadow-sm"
                : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
            }`}
          >
            {t.label} <span className="opacity-75 ml-1">({t.count})</span>
          </button>
        ))}
      </div>

      {/* Gap Cards with Progressive Disclosure */}
      <div className="space-y-4">
        {activeList.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center text-sm text-slate-500 shadow-sm ring-1 ring-slate-200/70">
            {gapTab === "conflicts"
              ? "No conflicting or strongly diverging findings were detected in this collection."
              : gapTab === "ai_synthesis" && !llmConfigured
                ? "AI Gap Synthesis requires LLM_API_KEY in the backend environment."
                : "No items identified in this category for the current collection."}
          </div>
        ) : (
          activeList.map((g) => {
            const expanded = Boolean(expandedCards[g.id]);
            return (
              <div
                key={g.id}
                className="bg-white/95 rounded-2xl p-6 shadow-sm border border-blue-900/25 border-l-4 border-l-blue-900 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {g.priority && (
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            g.priority === "HIGH PRIORITY"
                              ? "bg-rose-50 text-rose-700"
                              : g.priority === "MODERATE PRIORITY"
                                ? "bg-amber-50 text-amber-800"
                                : "bg-sky-50 text-sky-700"
                          }`}
                        >
                          {g.priority}
                        </span>
                      )}
                      <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-medium">
                        {g.gapNature || "Potential gap"}
                      </span>
                      {g.confidenceLevel && (
                        <span className="text-xs text-slate-500">
                          Confidence: <strong>{g.confidenceLevel}</strong>
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-semibold text-slate-900">{g.title}</h3>
                  </div>

                  <span className="text-xs font-medium text-slate-500 bg-slate-100 px-3 py-1 rounded-full">
                    {g.r8Block.papersWithEvidence} of {g.analysedCount} papers
                  </span>
                </div>

                <p className="text-[15px] text-slate-700 leading-relaxed">{g.description}</p>

                {/* Compact R8 Collection Scope Footer (always visible) */}
                <div className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600 space-y-1">
                  <div className="font-medium text-slate-800">
                    {g.r8Block.papersAnalysedText} • Papers with evidence:{" "}
                    {g.r8Block.papersWithEvidence} • Not determined: {g.r8Block.notDetermined}
                  </div>
                  <div>
                    Scope: {g.r8Block.collectionScope} — {g.r8Block.limitationStatement}{" "}
                    <strong className="text-amber-900">{g.r8Block.disclaimer}</strong>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExpandedCards((prev) => ({ ...prev, [g.id]: !prev[g.id] }))
                  }
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:underline"
                >
                  {expanded ? "Hide Evidence & Reasoning" : "View Evidence & Details"}
                  {expanded ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>

                {expanded && (
                  <div className="pt-3 border-t border-slate-100 space-y-3 text-sm text-slate-700">
                    {g.whyItMatters && (
                      <div>
                        <strong className="text-slate-900">Why it matters:</strong> {g.whyItMatters}
                      </div>
                    )}
                    {g.suggestedDirection && (
                      <div>
                        <strong className="text-slate-900">Suggested direction:</strong>{" "}
                        {g.suggestedDirection}
                      </div>
                    )}
                    {g.supportingPapers && g.supportingPapers.length > 0 && (
                      <div>
                        <strong className="text-slate-900">Supporting papers:</strong>{" "}
                        {g.supportingPapers.join(" • ")}{" "}
                        {g.pageReferences?.length ? `(${g.pageReferences.join(", ")})` : ""}
                      </div>
                    )}
                    {g.supportingPassages && g.supportingPassages.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Supporting Evidence Passages
                        </div>
                        {g.supportingPassages.map((sp) => (
                          <div
                            key={sp.evidenceId}
                            className="rounded-xl bg-slate-50 p-3.5 flex items-start justify-between gap-3"
                          >
                            <div className="text-sm text-slate-700">
                              <span className="font-semibold text-indigo-800">
                                [{sp.paperLabel}, p.{sp.pageNumber}]
                              </span>{" "}
                              “{sp.passage}”
                            </div>
                            <button
                              onClick={() => onOpenEvidence(sp.evidenceId)}
                              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Inspect
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Collapsible Coverage Matrix */}
      {gapsData.themes.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/70 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowMatrix((v) => !v)}
            className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50/70"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Theme-by-Paper Coverage Matrix ({gapsData.themes.length} themes)
              </h2>
              <p className="text-xs text-slate-500">
                Inspect exact theme presence across every paper in the collection.
              </p>
            </div>
            {showMatrix ? (
              <ChevronUp className="w-5 h-5 text-slate-500" />
            ) : (
              <ChevronDown className="w-5 h-5 text-slate-500" />
            )}
          </button>

          {showMatrix && (
            <div className="overflow-x-auto border-t border-slate-100">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3">Theme</th>
                    {gapsData.themes[0]?.cells.map((c) => (
                      <th key={c.paperId} className="px-3 py-3 text-center">
                        {c.paperLabel}
                      </th>
                    ))}
                    <th className="px-3 py-3 text-center">Present</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gapsData.themes.map((row) => (
                    <tr key={row.themeId}>
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{row.themeName}</div>
                        {row.description && (
                          <div className="text-xs text-slate-500 mt-0.5">{row.description}</div>
                        )}
                      </td>
                      {row.cells.map((c) => (
                        <td key={c.paperId} className="px-3 py-3 text-center">
                          {c.state === "present" ? (
                            <button
                              onClick={() => c.evidenceIds[0] && onOpenEvidence(c.evidenceIds[0])}
                              className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100"
                            >
                              present
                            </button>
                          ) : c.state === "unknown" ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs">
                              unknown
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      ))}
                      <td className="px-3 py-3 text-center font-semibold text-slate-800">
                        {row.presentCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
