import { useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { ChevronDown, ChevronUp } from "lucide-react";
import { GapAnalysisResponse, PaperPairSimilarity, PaperRecord } from "../types";

interface Props {
  gapsData: GapAnalysisResponse | null;
  pairSimilarities?: PaperPairSimilarity[];
  papers?: PaperRecord[];
  mode?: "overview" | "gaps" | "similarity";
}

function isSpecified(val: string | undefined): boolean {
  return (
    Boolean(val) &&
    val !== "Not specified in the paper" &&
    val !== "Could not be extracted"
  );
}

function heatColor(score: number): string {
  if (score >= 0.75) return "bg-indigo-700 text-white";
  if (score >= 0.55) return "bg-indigo-500 text-white";
  if (score >= 0.35) return "bg-indigo-200 text-indigo-950";
  return "bg-slate-100 text-slate-700";
}

/**
 * Theme Coverage Horizontal Bar Chart (untruncated labels, high-contrast Not Found, rich tooltip, expandable explanations)
 */
function ThemeCoverageChart({ gapsData }: { gapsData: GapAnalysisResponse }) {
  const themes = gapsData.themes ?? [];

  if (themes.length === 0) {
    return (
      <div className="bg-white/95 rounded-2xl p-6 shadow-sm border border-white/80">
        <h3 className="text-base font-semibold text-slate-950">
          Theme Coverage Across Uploaded Papers
        </h3>
        <p className="text-sm text-slate-500 mt-2">
          Insufficient theme data extracted from the uploaded papers to render this chart.
        </p>
      </div>
    );
  }

  const data = themes.slice(0, 10).map((t) => ({
    themeId: t.themeId,
    name: t.themeName,
    description:
      t.description ||
      `Category: ${t.category.replace(/_/g, " ")}. Related terms: ${t.aliases
        .slice(0, 3)
        .join(", ")}`,
    supportingPapers: t.supportingPapers ?? [],
    pageReferences: t.pageReferences ?? [],
    Present: t.presentCount,
    Unknown: t.unknownCount,
    "Not Found": t.notFoundCount,
  }));

  const chartHeight = Math.max(250, data.length * 46);

  return (
    <div className="bg-white/95 rounded-2xl p-6 shadow-sm border border-white/80 space-y-5 flex flex-col justify-between h-full">
      <div>
        <h3 className="text-base font-semibold text-slate-950">
          Theme Coverage Across Uploaded Papers
        </h3>
        <p className="text-sm text-slate-500 mt-0.5">
          Shows papers where each theme is <strong>Present</strong>,{" "}
          <strong>Not Found</strong>, or <strong>Unknown</strong>.
        </p>
      </div>

      <div style={{ height: chartHeight }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ left: 10, right: 20, top: 4, bottom: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
            <XAxis
              type="number"
              allowDecimals={false}
              domain={[0, Math.max(1, gapsData.analysedCount)]}
              tick={{ fontSize: 12, fill: "#334155" }}
              label={{
                value: `Number of Analysed Papers (N = ${gapsData.analysedCount})`,
                position: "insideBottom",
                offset: -8,
                fontSize: 12,
                fill: "#475569",
              }}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={215}
              tick={{ fontSize: 12, fill: "#0f172a", fontWeight: 500 }}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as (typeof data)[number];
                return (
                  <div className="bg-white rounded-xl shadow-xl ring-1 ring-slate-200 p-3.5 max-w-xs text-xs space-y-2 z-50">
                    <div className="font-bold text-slate-900 text-sm">{row.name}</div>
                    <div className="text-slate-600 leading-relaxed">{row.description}</div>
                    <div className="pt-1.5 border-t border-slate-100 grid grid-cols-3 gap-2 font-semibold">
                      <span className="text-indigo-700">Present: {row.Present}</span>
                      <span className="text-amber-700">Unknown: {row.Unknown}</span>
                      <span className="text-slate-700">Not Found: {row["Not Found"]}</span>
                    </div>
                  </div>
                );
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
              formatter={(value) => <span className="text-slate-800 font-medium">{value}</span>}
            />
            <Bar dataKey="Present" stackId="a" fill="#4338ca" />
            <Bar dataKey="Unknown" stackId="a" fill="#f59e0b" />
            <Bar dataKey="Not Found" stackId="a" fill="#94a3b8" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ExtractedThemeExplanations({ gapsData }: { gapsData: GapAnalysisResponse }) {
  const [expandedThemes, setExpandedThemes] = useState<Record<string, boolean>>({});
  const themes = gapsData.themes ?? [];
  if (themes.length === 0) return null;

  const data = themes.slice(0, 10).map((t) => ({
    themeId: t.themeId,
    name: t.themeName,
    description:
      t.description ||
      `Category: ${t.category.replace(/_/g, " ")}. Related terms: ${t.aliases
        .slice(0, 3)
        .join(", ")}`,
    supportingPapers: t.supportingPapers ?? [],
    pageReferences: t.pageReferences ?? [],
    Present: t.presentCount,
  }));

  return (
    <div className="bg-white/95 rounded-2xl p-6 shadow-sm border border-white/80 space-y-3">
      <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        Extracted Theme Explanations
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {data.map((row) => {
          const isOpen = Boolean(expandedThemes[row.themeId]);
          return (
            <div key={row.themeId} className="rounded-xl bg-slate-50 px-4 py-3 text-xs space-y-1.5">
              <button
                type="button"
                onClick={() =>
                  setExpandedThemes((prev) => ({
                    ...prev,
                    [row.themeId]: !prev[row.themeId],
                  }))
                }
                className="w-full flex items-center justify-between gap-2 text-left"
              >
                <span className="font-semibold text-slate-900 text-sm">{row.name}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 font-semibold">
                    {row.Present} of {gapsData.analysedCount} papers
                  </span>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </div>
              </button>

              <div className="text-slate-600 leading-relaxed">{row.description}</div>

              {isOpen && (
                <div className="pt-2 border-t border-slate-200/70 space-y-1 text-slate-700">
                  {row.supportingPapers.length > 0 && (
                    <div>
                      <strong>Supporting papers:</strong> {row.supportingPapers.join(" • ")}
                    </div>
                  )}
                  {row.pageReferences.length > 0 && (
                    <div>
                      <strong>Page references:</strong> {row.pageReferences.join(", ")}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Pairwise Similarity Heatmap / Matrix
 */
function SimilarityHeatmap({
  pairSimilarities,
  papers,
}: {
  pairSimilarities: PaperPairSimilarity[];
  papers: PaperRecord[];
}) {
  const [selectedPair, setSelectedPair] = useState<PaperPairSimilarity | null>(
    pairSimilarities[0] ?? null
  );

  const completed = papers.filter((p) => p.status === "completed");
  if (pairSimilarities.length === 0 || completed.length < 2) {
    return (
      <div className="bg-white/95 rounded-2xl p-6 shadow-sm border border-white/80">
        <h3 className="text-base font-semibold text-slate-950">Pairwise Text Similarity Matrix</h3>
        <p className="text-sm text-slate-500 mt-2">
          At least two analysed papers are required to compute pairwise similarity.
        </p>
      </div>
    );
  }

  const findPair = (idA: string, idB: string) =>
    pairSimilarities.find(
      (p) =>
        (p.paperAId === idA && p.paperBId === idB) ||
        (p.paperAId === idB && p.paperBId === idA)
    );

  return (
    <div className="bg-white/95 rounded-2xl p-6 shadow-sm border border-white/80 space-y-5">
      <div>
        <h3 className="text-base font-semibold text-slate-950">
          Pairwise Text Similarity Heatmap
        </h3>
        <p className="text-sm text-slate-500 mt-0.5">
          Cosine similarity (0.00–1.00) across paper pairs. Click any cell to inspect section
          scores.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm border-separate border-spacing-1.5">
          <thead>
            <tr>
              <th className="p-2 text-left text-xs text-slate-500">Paper</th>
              {completed.map((p) => (
                <th key={p.id} className="p-2 text-center text-xs font-bold text-slate-700">
                  {p.paper_label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {completed.map((rowP) => (
              <tr key={rowP.id}>
                <td className="p-2 text-xs font-bold text-slate-800">{rowP.paper_label}</td>
                {completed.map((colP) => {
                  if (rowP.id === colP.id) {
                    return (
                      <td
                        key={colP.id}
                        className="p-3 text-center rounded-lg bg-slate-50 text-slate-400 text-xs"
                      >
                        —
                      </td>
                    );
                  }
                  const pair = findPair(rowP.id, colP.id);
                  if (!pair) {
                    return (
                      <td
                        key={colP.id}
                        className="p-3 text-center rounded-lg bg-slate-50 text-slate-400 text-xs"
                      >
                        N/A
                      </td>
                    );
                  }
                  return (
                    <td key={colP.id} className="p-0">
                      <button
                        type="button"
                        onClick={() => setSelectedPair(pair)}
                        className={`w-full p-3 rounded-lg text-xs font-bold transition-transform hover:scale-[1.03] ${heatColor(
                          pair.overallScore
                        )}`}
                      >
                        {pair.overallScore.toFixed(2)}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedPair && (
        <div className="rounded-xl bg-slate-50 p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-800">
            Breakdown for {selectedPair.pairLabel} (Overall: {selectedPair.overallScore.toFixed(3)})
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {[
              ["Abstract", selectedPair.abstractScore],
              ["Objective", selectedPair.objectiveScore],
              ["Methodology", selectedPair.methodologyScore],
              ["Conclusion", selectedPair.conclusionScore],
            ].map(([lbl, val]) => (
              <div key={String(lbl)} className="bg-white rounded-lg p-2.5 ring-1 ring-slate-200">
                <div className="text-slate-500">{lbl}</div>
                <div className="font-bold text-slate-900 mt-0.5">
                  {val !== null ? Number(val).toFixed(3) : "Not available"}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Research Coverage & Gap Distribution Donut Chart (enforces N >= 3, consistent 3 categories + %)
 */
function GapDistributionDonut({ gapsData }: { gapsData: GapAnalysisResponse }) {
  const themes = gapsData.themes ?? [];
  const N = gapsData.analysedCount;

  if (themes.length === 0) {
    return (
      <div className="bg-white/95 rounded-2xl p-6 shadow-sm border border-white/80">
        <h3 className="text-base font-semibold text-slate-950">
          Research Coverage & Gap Distribution
        </h3>
        <p className="text-sm text-slate-500 mt-2">
          No extracted themes available to classify coverage distribution.
        </p>
      </div>
    );
  }

  if (N < 3 || gapsData.thresholdMaxPresent === 0) {
    const sharedCount = themes.filter((t) => t.presentCount === N).length;
    const partialCount = themes.filter((t) => t.presentCount > 0 && t.presentCount < N).length;
    const totalObs = Math.max(1, themes.length);
    const obsCategories = [
      {
        name: `All ${N} Papers`,
        value: sharedCount,
        pct: Math.round((sharedCount / totalObs) * 100),
        color: "#4338ca",
      },
      {
        name: `Partial (< ${N} Papers)`,
        value: partialCount,
        pct: Math.round((partialCount / totalObs) * 100),
        color: "#0ea5e9",
      },
    ];
    const obsSlices = obsCategories.filter((d) => d.value > 0);

    return (
      <div className="bg-white/95 rounded-2xl p-6 shadow-sm border border-white/80 flex flex-col justify-between space-y-4 h-full">
        <div>
          <h3 className="text-base font-semibold text-slate-950">
            Observed Theme Distribution
          </h3>
          <p className="text-sm text-slate-500 mt-0.5">
            Coverage across {N} analysed papers. Add 1 more paper (N ≥ 3) to enable gap
            classification.
          </p>
        </div>

        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={obsSlices}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={52}
                outerRadius={82}
                paddingAngle={3}
              >
                {obsSlices.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const item = payload[0].payload as (typeof obsCategories)[number];
                  return (
                    <div className="bg-white rounded-xl shadow-lg ring-1 ring-slate-200 px-3.5 py-2.5 text-xs space-y-0.5">
                      <div className="font-bold text-slate-900">{item.name}</div>
                      <div className="text-slate-600">
                        Count: <strong>{item.value}</strong> ({item.pct}%)
                      </div>
                    </div>
                  );
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
          {obsCategories.map((cat) => (
            <div
              key={cat.name}
              className="rounded-xl bg-slate-50 px-3 py-2.5 flex items-center gap-2.5 text-xs"
            >
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: cat.color }}
              />
              <div className="min-w-0">
                <div className="font-semibold text-slate-800 truncate">{cat.name}</div>
                <div className="text-slate-500">
                  {cat.value} ({cat.pct}%)
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const threshold = gapsData.thresholdMaxPresent;
  const uncertain = themes.filter((t) => t.unknownCount > 0).length;
  const wellCovered = themes.filter((t) => t.unknownCount === 0 && t.presentCount > threshold).length;
  const underrepresented = themes.filter(
    (t) => t.unknownCount === 0 && t.presentCount >= 1 && t.presentCount <= threshold
  ).length;
  const total = Math.max(1, themes.length);

  const allCategories = [
    {
      name: "Well-Covered Themes",
      value: wellCovered,
      pct: Math.round((wellCovered / total) * 100),
      color: "#4338ca",
    },
    {
      name: "Underrepresented Themes",
      value: underrepresented,
      pct: Math.round((underrepresented / total) * 100),
      color: "#f43f5e",
    },
    {
      name: "Uncertain Themes",
      value: uncertain,
      pct: Math.round((uncertain / total) * 100),
      color: "#f59e0b",
    },
  ];

  const pieSlices = allCategories.filter((d) => d.value > 0);

  return (
    <div className="bg-white/95 rounded-2xl p-6 shadow-sm border border-white/80 space-y-4 flex flex-col justify-between">
      <div>
        <h3 className="text-base font-semibold text-slate-950">
          Research Coverage & Gap Distribution
        </h3>
        <p className="text-sm text-slate-500 mt-0.5">
          Breakdown across {themes.length} themes: Well-Covered (&gt; {threshold} paper),
          Underrepresented (≤ {threshold} paper), and Uncertain (unknown extraction).
        </p>
      </div>

      <div className="h-60">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={pieSlices}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={56}
              outerRadius={88}
              paddingAngle={3}
            >
              {pieSlices.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const item = payload[0].payload as (typeof allCategories)[number];
                return (
                  <div className="bg-white rounded-xl shadow-lg ring-1 ring-slate-200 px-3.5 py-2.5 text-xs space-y-0.5">
                    <div className="font-bold text-slate-900">{item.name}</div>
                    <div className="text-slate-600">
                      Count: <strong>{item.value}</strong> ({item.pct}%)
                    </div>
                  </div>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      {/* Consistent 3-Category Legend with Exact Counts & Percentages */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
        {allCategories.map((cat) => (
          <div
            key={cat.name}
            className="rounded-xl bg-slate-50 px-3 py-2.5 flex items-center gap-2.5 text-xs"
          >
            <span
              className="w-3 h-3 rounded-full shrink-0"
              style={{ backgroundColor: cat.color }}
            />
            <div className="min-w-0">
              <div className="font-semibold text-slate-800 truncate">{cat.name}</div>
              <div className="text-slate-500">
                {cat.value} ({cat.pct}%)
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Methodology, Dataset & Findings Visual Matrices
 */
function StructuredMatrices({ papers }: { papers: PaperRecord[] }) {
  const completed = papers.filter((p) => p.status === "completed" && p.extracted);
  if (completed.length === 0) return null;

  return (
    <div className="space-y-6">
      <div className="bg-white/95 rounded-2xl p-6 shadow-sm border border-white/80 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-950">
            Methodology & Algorithm Comparison Matrix
          </h3>
          <p className="text-sm text-slate-500">
            Methods, research approaches, and models/theories reported by each paper.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Paper</th>
                <th className="px-4 py-2.5">Approach</th>
                <th className="px-4 py-2.5">Models / Theories</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {completed.map((p) => (
                <tr key={p.id} className="align-top">
                  <td className="px-4 py-3 font-bold text-indigo-800 whitespace-nowrap">
                    {p.paper_label}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {isSpecified(p.extracted?.research_approach)
                      ? p.extracted!.research_approach
                      : isSpecified(p.extracted?.methodology)
                        ? p.extracted!.methodology.slice(0, 180)
                        : "Not specified in paper"}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {isSpecified(p.extracted?.algorithms_models)
                      ? p.extracted!.algorithms_models
                      : "Not specified in paper"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white/95 rounded-2xl p-6 shadow-sm border border-white/80 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-950">
            Dataset & Evaluation Summary
          </h3>
          <p className="text-sm text-slate-500">
            Datasets, experimental setups, and evaluation metrics extracted from each paper.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Paper</th>
                <th className="px-4 py-2.5">Datasets</th>
                <th className="px-4 py-2.5">Evaluation Metrics</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {completed.map((p) => (
                <tr key={p.id} className="align-top">
                  <td className="px-4 py-3 font-bold text-indigo-800 whitespace-nowrap">
                    {p.paper_label}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {isSpecified(p.extracted?.datasets) ? (
                      p.extracted!.datasets
                    ) : (
                      <span className="text-slate-400 italic">Not specified in paper</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {isSpecified(p.extracted?.metrics) ? (
                      p.extracted!.metrics
                    ) : (
                      <span className="text-slate-400 italic">Not specified in paper</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white/95 rounded-2xl p-6 shadow-sm border border-white/80 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-950">
            Research Findings & Reported Numerical Results
          </h3>
          <p className="text-sm text-slate-500">
            Reported outcomes and extracted quantitative figures (no values invented when absent).
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {completed.map((p) => {
            const resText = p.extracted?.results || "";
            const nums = resText.match(/\d+(?:\.\d+)?%?/g) ?? [];
            return (
              <div key={p.id} className="rounded-xl bg-slate-50 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-800">{p.paper_label}</span>
                  {nums.length > 0 ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
                      {nums.slice(0, 2).join(", ")}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400">Qualitative findings</span>
                  )}
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {isSpecified(resText) ? resText.slice(0, 200) : "Not specified in paper"}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function Visualizations({
  gapsData,
  pairSimilarities = [],
  papers = [],
  mode = "gaps",
}: Props) {
  if (mode === "similarity") {
    return <SimilarityHeatmap pairSimilarities={pairSimilarities} papers={papers} />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        {gapsData && <ThemeCoverageChart gapsData={gapsData} />}
        {gapsData && <GapDistributionDonut gapsData={gapsData} />}
      </div>
      {gapsData && <ExtractedThemeExplanations gapsData={gapsData} />}
      {mode === "overview" && (
        <>
          {pairSimilarities.length > 0 && papers.length >= 2 && (
            <SimilarityHeatmap pairSimilarities={pairSimilarities} papers={papers} />
          )}
          <StructuredMatrices papers={papers} />
        </>
      )}
    </div>
  );
}
