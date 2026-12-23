import {
  FileText,
  Layers,
  GitCompare,
  Sparkles,
  BookOpen,
  FlaskConical,
  Database,
  BarChart3,
  Compass,
  ArrowRight,
  Upload,
  Cpu,
  Lightbulb,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { DashboardSummary } from "../types";

interface Props {
  dashboard: DashboardSummary | null;
  collectionsSection: React.ReactNode;
  onOpenCollection: (id: string, target?: "overview" | "comparisons" | "gaps") => void;
  onOpenEvidence: (id: string) => void;
}

export function HomeSections({
  dashboard,
  collectionsSection,
  onOpenCollection,
  onOpenEvidence,
}: Props) {
  const stats = dashboard?.stats ?? {
    totalPapersAnalyzed: 0,
    researchTopicsIdentified: 0,
    comparisonsGenerated: 0,
    potentialResearchGaps: 0,
  };

  const compPreview = dashboard?.comparisonPreview ?? null;
  const gapPreview = dashboard?.gapPreview ?? null;
  const evPreview = dashboard?.evidencePreview ?? null;

  const analyticsData = (gapPreview?.themes ?? []).map((t) => ({
    name: t.themeName,
    papers: t.presentCount,
  }));

  return (
    <div className="space-y-16">
      {/* 3. RESEARCH OVERVIEW DASHBOARD */}
      <section id="dashboard-overview" className="space-y-5 scroll-mt-24">
        <div>
          <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
            Your Research at a Glance
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Live summary across your saved literature collections.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              label: "Total Papers Analyzed",
              value: stats.totalPapersAnalyzed,
              sub: "Completed PDF extractions",
              icon: FileText,
            },
            {
              label: "Research Topics Identified",
              value: stats.researchTopicsIdentified,
              sub: "Distinct themes extracted",
              icon: Layers,
            },
            {
              label: "Comparisons Generated",
              value: stats.comparisonsGenerated,
              sub: "Collection-wide analyses",
              icon: GitCompare,
            },
            {
              label: "Potential Research Gaps",
              value: stats.potentialResearchGaps,
              sub: "Collection-scoped findings",
              icon: Sparkles,
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="bg-white/90 backdrop-blur-sm rounded-2xl p-6 shadow-sm border border-white/80 hover:shadow-md transition-all"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {card.label}
                  </span>
                  <div className="w-9 h-9 rounded-xl bg-fuchsia-50 text-fuchsia-700 flex items-center justify-center">
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-3xl font-bold text-slate-950 mt-3">{card.value}</div>
                <div className="text-xs text-slate-500 mt-1">{card.sub}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. PREVIOUS RESEARCH COLLECTIONS */}
      {collectionsSection}

      {/* 5. RESEARCHLENS CAPABILITIES */}
      <section id="features" className="space-y-6 scroll-mt-24">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
            Everything You Need to <span className="rl-gradient-text">Understand Research</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-600 mt-1.5">
            Structured, evidence-linked capabilities built for literature reviews and research
            teams.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            {
              title: "Abstract Analysis",
              desc: "Extract and summarize the research objectives, problem statements and key ideas.",
              icon: BookOpen,
            },
            {
              title: "Methodology Analysis",
              desc: "Identify research methods, approaches, techniques and experimental procedures.",
              icon: FlaskConical,
            },
            {
              title: "Dataset Identification",
              desc: "Extract dataset names, dataset characteristics and data sources mentioned in papers.",
              icon: Database,
            },
            {
              title: "Results & Findings",
              desc: "Identify important results, observations and conclusions from research papers.",
              icon: BarChart3,
            },
            {
              title: "Knowledge Gap Detection",
              desc: "Identify potential unexplored areas, limitations and missing research directions across the uploaded paper collection.",
              icon: Compass,
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="bg-white/90 backdrop-blur-sm rounded-2xl p-5 shadow-sm border border-white/80 hover:shadow-md transition-all flex flex-col gap-3"
              >
                <div className="w-10 h-10 rounded-xl bg-fuchsia-50 text-fuchsia-700 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-slate-950">{feat.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. PAPER COMPARISON PREVIEW */}
      <section className="bg-white/92 backdrop-blur-md rounded-[2rem] p-7 sm:p-10 shadow-sm border border-white/80 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-bold text-slate-950">
                Compare Research Papers Intelligently
              </h2>
              {!compPreview && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 text-xs font-semibold border border-amber-200">
                  Illustrative Demo
                </span>
              )}
            </div>
            <p className="text-sm text-slate-600 mt-1">
              {compPreview
                ? `Live preview from "${compPreview.analysisTitle}"`
                : "Example of how ResearchLens compares objectives, methods, datasets, results, and limitations."}
            </p>
          </div>

          {compPreview && (
            <button
              onClick={() => onOpenCollection(compPreview.analysisId, "comparisons")}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full rl-gradient-btn text-white text-sm font-semibold"
            >
              Explore Comparison
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {compPreview ? (
          <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
            <table className="w-full text-sm text-left bg-white">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Paper</th>
                  <th className="px-4 py-3">Research Objective</th>
                  <th className="px-4 py-3">Methodology</th>
                  <th className="px-4 py-3">Dataset</th>
                  <th className="px-4 py-3">Results</th>
                  <th className="px-4 py-3">Limitations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {compPreview.papers.map((p) => (
                  <tr key={p.paperLabel} className="align-top">
                    <td className="px-4 py-3 font-bold text-fuchsia-700 whitespace-nowrap">
                      {p.paperLabel}
                    </td>
                    <td className="px-4 py-3 text-slate-700 line-clamp-3 max-w-xs">
                      {p.objective.slice(0, 110)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-xs">
                      {p.methodology.slice(0, 110)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-xs">
                      {p.dataset.slice(0, 90)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-xs">
                      {p.results.slice(0, 100)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs">
                      {p.limitations.slice(0, 100)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
            <table className="w-full text-sm text-left bg-white">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Demo Paper A</th>
                  <th className="px-4 py-3">Demo Paper B</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">Research Objective</td>
                  <td className="px-4 py-3">Classify clinical notes using fine-tuned encoders</td>
                  <td className="px-4 py-3">Predict hospital readmission via patient graphs</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">Methodology</td>
                  <td className="px-4 py-3">Transformer fine-tuning with cross-entropy</td>
                  <td className="px-4 py-3">Graph Neural Network over encounter histories</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">Dataset</td>
                  <td className="px-4 py-3">MIMIC-III clinical text notes</td>
                  <td className="px-4 py-3">Structured EHR encounter graph</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">Results</td>
                  <td className="px-4 py-3">86.4% F1 score</td>
                  <td className="px-4 py-3">79.5% AUROC</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">Limitations</td>
                  <td className="px-4 py-3">Single-center dataset; no latency benchmark</td>
                  <td className="px-4 py-3">Lacks unstructured clinical note fusion</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 7. KNOWLEDGE GAP EXPLORER PREVIEW & 8. EVIDENCE PREVIEW */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white/92 backdrop-blur-md rounded-[2rem] p-7 shadow-sm border border-white/80 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-slate-950">
                Discover What’s Missing in Research
              </h2>
              {gapPreview && (
                <button
                  onClick={() => onOpenCollection(gapPreview.analysisId, "gaps")}
                  className="text-xs font-semibold text-fuchsia-700 hover:underline inline-flex items-center gap-1"
                >
                  Open Gap Explorer <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {gapPreview ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {gapPreview.themes.map((t) => (
                    <span
                      key={t.themeId}
                      className={`px-3 py-1 rounded-full text-xs font-medium ${
                        t.presentCount <= 1
                          ? "bg-rose-50 text-rose-700 border border-rose-200"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {t.themeName} ({t.presentCount}/{gapPreview.analysedCount})
                    </span>
                  ))}
                </div>

                {gapPreview.gaps[0] && (
                  <div className="rounded-xl bg-slate-50 p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-fuchsia-700">
                        {gapPreview.gaps[0].gapNature || "Collection-Scoped Gap"}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {gapPreview.gaps[0].supportingPapers?.join(", ")}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900">
                      {gapPreview.gaps[0].title}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {gapPreview.gaps[0].description}
                    </p>
                  </div>
                )}

                <div className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 rounded-xl p-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    Based strictly on uploaded papers in "{gapPreview.analysisTitle}". Not a claim
                    about global scientific literature.
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Upload and analyse 3 or more PDFs to see frequently researched themes, less explored
                areas, and collection-scoped opportunities here.
              </p>
            )}
          </div>
        </section>

        {/* 8. EVIDENCE & CITATION PREVIEW */}
        <section className="bg-white/92 backdrop-blur-md rounded-[2rem] p-7 shadow-sm border border-white/80 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-slate-950">Every Insight Backed by Evidence</h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Page-Verified
              </span>
            </div>

            {evPreview ? (
              <div className="space-y-3">
                <div className="text-xs text-slate-500 flex flex-wrap gap-2">
                  <span className="font-semibold text-slate-800">
                    {evPreview.paper_label} • {evPreview.filename}
                  </span>
                  <span>• Page {evPreview.page_number}</span>
                  <span>• Section: {evPreview.section}</span>
                </div>
                <blockquote className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700 leading-relaxed border-l-4 border-fuchsia-500">
                  “{evPreview.passage}”
                </blockquote>
                <button
                  onClick={() => onOpenEvidence(evPreview.id)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full rl-gradient-btn text-white text-xs font-semibold"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Inspect Evidence & Open PDF
                </button>
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Every extracted claim is verified in code against the exact PDF page before it is
                shown. Analyse a collection to inspect verified passages here.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* 9. HOW IT WORKS */}
      <section id="how-it-works" className="space-y-6 scroll-mt-24">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
            How ResearchLens AI Works
          </h2>
          <p className="text-sm sm:text-base text-slate-600 mt-1">
            Three transparent steps from raw PDFs to verified research insights.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              step: "Step 1",
              title: "Upload Research Papers",
              desc: "Upload multiple PDF research documents into a research collection.",
              icon: Upload,
            },
            {
              step: "Step 2",
              title: "AI-Powered Analysis",
              desc: "The system extracts information, processes documents and identifies important research insights.",
              icon: Cpu,
            },
            {
              step: "Step 3",
              title: "Discover Research Insights",
              desc: "Receive structured summaries, paper comparisons, evidence-linked findings and potential knowledge gaps.",
              icon: Lightbulb,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="bg-white/90 backdrop-blur-sm rounded-2xl p-6 shadow-sm border border-white/80 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="px-3 py-1 rounded-full bg-fuchsia-50 text-fuchsia-700 text-xs font-bold">
                    {item.step}
                  </span>
                  <Icon className="w-5 h-5 text-slate-700" />
                </div>
                <h3 className="text-base font-semibold text-slate-950">{item.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 10. RESEARCH ANALYTICS PREVIEW */}
      <section className="bg-white/92 backdrop-blur-md rounded-[2rem] p-7 sm:p-10 shadow-sm border border-white/80 space-y-5">
        <div>
          <h2 className="text-xl font-bold text-slate-950">Research Analytics Preview</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            {gapPreview
              ? `Topic coverage distribution from "${gapPreview.analysisTitle}"`
              : "Topic distribution across your processed research papers."}
          </p>
        </div>

        {analyticsData.length > 0 ? (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analyticsData} layout="vertical" margin={{ left: 10, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                <YAxis type="category" dataKey="name" width={190} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="papers" fill="#c026d3" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">
            No processed analytics yet. Start a collection above to visualize research topic
            distribution.
          </div>
        )}
      </section>

      {/* 11. FOOTER */}
      <footer className="border-t border-white/60 pt-8 pb-4 text-center text-xs text-slate-600 space-y-1">
        <div className="font-semibold text-slate-800">
          ResearchLens AI — Evidence-Linked Literature Intelligence
        </div>
        <div>
          Analysis reflects uploaded papers only. Not a peer reviewer or scientific validation
          engine.
        </div>
      </footer>
    </div>
  );
}
