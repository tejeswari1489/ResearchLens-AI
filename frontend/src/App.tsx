import { useEffect, useState, useCallback } from "react";
import { jsPDF } from "jspdf";
import {
  BookOpen,
  Upload,
  FileText,
  GitCompare,
  Sparkles,
  Printer,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  Trash2,
  RefreshCw,
  ArrowRight,
  Download,
  ChevronDown,
  ChevronUp,
  Layers,
  LogOut,
  Search,
} from "lucide-react";
import { api, getAuthToken, setAuthToken } from "./api/client";
import {
  AnalysisSummary,
  AuthUser,
  CollectionComparisonResponse,
  DashboardSummary,
  EvidenceItem,
  GapAnalysisResponse,
  HealthInfo,
  PaperRecord,
  RagAnswerResponse,
  SemanticSearchResult,
  TwoPaperCompareResponse,
} from "./types";
import { EvidenceDrawer } from "./components/EvidenceDrawer";
import { Visualizations } from "./components/Visualizations";
import { CompareAllView, TwoPaperView } from "./components/CompareViews";
import { GapExplorerView } from "./components/GapExplorerView";
import { SearchQaView } from "./components/SearchQaView";
import { AuthScreen } from "./components/AuthScreen";
import { HomeSections } from "./components/HomeSections";

type Screen =
  | "home"
  | "upload"
  | "processing"
  | "overview"
  | "profile"
  | "comparisons"
  | "two-paper"
  | "gaps"
  | "search"
  | "report";

export function App() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [screen, setScreen] = useState<Screen>("home");
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [analysesList, setAnalysesList] = useState<AnalysisSummary[]>([]);

  const [analysis, setAnalysis] = useState<AnalysisSummary | null>(null);
  const [papers, setPapers] = useState<PaperRecord[]>([]);
  const [llmConfigured, setLlmConfigured] = useState<boolean>(true);
  const [titleInput, setTitleInput] = useState("");

  const [uploadErrors, setUploadErrors] = useState<Array<{ filename: string; reason: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(null);
  const [profileEvidence, setProfileEvidence] = useState<EvidenceItem[]>([]);
  const [expandedOverviewPapers, setExpandedOverviewPapers] = useState<Record<string, boolean>>({});

  const [comparison, setComparison] = useState<CollectionComparisonResponse | null>(null);
  const [gapsData, setGapsData] = useState<GapAnalysisResponse | null>(null);

  const [pairA, setPairA] = useState<string>("");
  const [pairB, setPairB] = useState<string>("");
  const [pairResult, setPairResult] = useState<TwoPaperCompareResponse | null>(null);
  const [pairLoading, setPairLoading] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchPaperId, setSearchPaperId] = useState<string>("");
  const [searchTopK, setSearchTopK] = useState<number>(5);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<SemanticSearchResult[] | null>(null);
  const [ragResponse, setRagResponse] = useState<RagAnswerResponse | null>(null);

  const [showAllHistory, setShowAllHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [historySort, setHistorySort] = useState<"recent" | "papers" | "title">("recent");
  const [dashboardData, setDashboardData] = useState<DashboardSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AnalysisSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [drawerEvidence, setDrawerEvidence] = useState<EvidenceItem | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);

  const openEvidence = async (evidenceId: string) => {
    setDrawerLoading(true);
    setDrawerEvidence(null);
    try {
      const res = await api.getEvidence(evidenceId);
      setDrawerEvidence(res.evidence);
    } catch (e) {
      setGlobalError(e instanceof Error ? e.message : "Could not load evidence passage.");
    } finally {
      setDrawerLoading(false);
    }
  };

  const refreshAnalysis = useCallback(async (id: string) => {
    const res = await api.getAnalysis(id);
    setAnalysis(res.analysis);
    setPapers(res.papers);
    setLlmConfigured(res.llmConfigured);
    return res;
  }, []);

  useEffect(() => {
    api.health().then(setHealth).catch(() => {});
    const token = getAuthToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    api
      .me()
      .then((r) => setAuthUser(r.user))
      .catch(() => setAuthToken(null))
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (authUser && screen === "home") {
      api
        .listAnalyses()
        .then((r) => {
          const seen = new Set<string>();
          setAnalysesList(
            r.analyses.filter((item) => {
              if (seen.has(item.id)) return false;
              seen.add(item.id);
              return true;
            })
          );
        })
        .catch(() => {});
      api.dashboard().then(setDashboardData).catch(() => {});
    }
  }, [screen, authUser]);

  useEffect(() => {
    if (!analysis || analysis.status !== "processing") return;
    const timer = setInterval(async () => {
      try {
        const res = await refreshAnalysis(analysis.id);
        if (res.analysis.status !== "processing") {
          clearInterval(timer);
          if (screen === "processing") setScreen("overview");
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [analysis, screen, refreshAnalysis]);

  useEffect(() => {
    if (!analysis) return;
    if (
      screen === "overview" ||
      screen === "comparisons" ||
      screen === "gaps" ||
      screen === "report"
    ) {
      api.getComparisons(analysis.id).then(setComparison).catch(() => {});
      api.getGaps(analysis.id).then(setGapsData).catch(() => {});
    }
  }, [screen, analysis]);

  const completedPapers = papers.filter((p) => p.status === "completed");

  useEffect(() => {
    if (completedPapers.length >= 2) {
      if (!pairA || !completedPapers.some((p) => p.id === pairA)) {
        setPairA(completedPapers[0].id);
      }
      if (!pairB || !completedPapers.some((p) => p.id === pairB) || pairB === pairA) {
        const second = completedPapers.find((p) => p.id !== (pairA || completedPapers[0].id));
        if (second) setPairB(second.id);
      }
    }
  }, [completedPapers, pairA, pairB]);

  useEffect(() => {
    if (screen !== "two-paper" || !analysis || !pairA || !pairB || pairA === pairB) return;
    setPairLoading(true);
    api
      .compareTwo(analysis.id, pairA, pairB)
      .then(setPairResult)
      .catch((e) => setGlobalError(e.message))
      .finally(() => setPairLoading(false));
  }, [screen, analysis, pairA, pairB]);

  const handleStartNew = async () => {
    setGlobalError(null);
    setSuccessMessage(null);
    setUploadErrors([]);
    try {
      const created = await api.createAnalysis(
        titleInput.trim() || `Literature Review (${new Date().toLocaleDateString()})`
      );
      setAnalysis(created);
      setPapers([]);
      setComparison(null);
      setGapsData(null);
      setPairResult(null);
      setSearchResults(null);
      setRagResponse(null);
      setTitleInput("");
      setScreen("upload");
    } catch (e) {
      setGlobalError(e instanceof Error ? e.message : "Failed to create analysis.");
    }
  };

  const handleOpenExisting = async (
    id: string,
    targetScreen?: "overview" | "comparisons" | "gaps"
  ) => {
    setGlobalError(null);
    setSuccessMessage(null);
    try {
      const res = await refreshAnalysis(id);
      if (targetScreen && res.analysis.status === "completed") {
        setScreen(targetScreen);
      } else if (res.analysis.status === "draft") {
        setScreen("upload");
      } else if (res.analysis.status === "processing") {
        setScreen("processing");
      } else {
        setScreen("overview");
      }
    } catch (e) {
      setGlobalError(e instanceof Error ? e.message : "Failed to open analysis.");
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || !analysis) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploading(true);
    setUploadErrors([]);
    setGlobalError(null);
    try {
      const res = await api.uploadPapers(analysis.id, files);
      if (res.rejected?.length) setUploadErrors(res.rejected);
      await refreshAnalysis(analysis.id);
    } catch (e) {
      setGlobalError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleRemovePaper = async (paperId: string) => {
    if (!analysis) return;
    await api.deletePaper(paperId);
    await refreshAnalysis(analysis.id);
  };

  const handleStartProcessing = async () => {
    if (!analysis) return;
    setGlobalError(null);
    try {
      await api.processAnalysis(analysis.id);
      await refreshAnalysis(analysis.id);
      setScreen("processing");
    } catch (e) {
      setGlobalError(e instanceof Error ? e.message : "Failed to start processing.");
    }
  };

  const handleRetryPaper = async (paperId: string) => {
    if (!analysis) return;
    await api.retryPaper(paperId);
    await refreshAnalysis(analysis.id);
  };

  const openPaperProfile = async (paperId: string) => {
    setSelectedPaperId(paperId);
    setScreen("profile");
    const res = await api.getPaper(paperId);
    setProfileEvidence(res.evidence);
  };

  const handleDownloadHtmlReport = () => {
    if (!analysis) return;
    const esc = (s: string) =>
      String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(analysis.title)} — ResearchLens AI Report</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; max-width: 960px; margin: 40px auto; padding: 0 20px; color: #0f172a; line-height: 1.5; }
  h1, h2, h3 { color: #1e1b4b; }
  .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; margin-bottom: 14px; }
  .warn { background: #fffbeb; border: 1px solid #fde68a; padding: 12px; border-radius: 8px; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px; }
  th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; vertical-align: top; }
  th { background: #f8fafc; }
</style>
</head>
<body>
  <h1>ResearchLens AI — Literature Comparison & Knowledge Gap Report</h1>
  <p><strong>Title:</strong> ${esc(analysis.title)}<br/>
  <strong>Uploaded:</strong> ${analysis.uploaded_count} | <strong>Analysed:</strong> ${analysis.analysed_count} | <strong>Failed/Skipped:</strong> ${analysis.failed_count}<br/>
  <strong>Generated:</strong> ${new Date().toISOString()}</p>
  <div class="warn"><strong>Disclaimer:</strong> Observations reflect only the uploaded papers. Identified gaps indicate potentially underrepresented areas within the supplied collection and are not scientifically validated discoveries.</div>
  <h2>1. Analysed Papers</h2>
  ${completedPapers
    .map(
      (p) => `<div class="box">
      <h3>${esc(p.paper_label)}: ${esc(p.title || p.filename)} (${esc(p.year || "N/A")})</h3>
      <p><strong>Authors:</strong> ${esc(p.authors || "Not specified")}</p>
      <p><strong>Abstract:</strong> ${esc(p.extracted?.abstract || "")}</p>
      <p><strong>Objective:</strong> ${esc(p.extracted?.objective || "")}</p>
      <p><strong>Methodology:</strong> ${esc(p.extracted?.methodology || "")}</p>
      <p><strong>Datasets:</strong> ${esc(p.extracted?.datasets || "")}</p>
      <p><strong>Results:</strong> ${esc(p.extracted?.results || "")}</p>
      <p><strong>Limitations:</strong> ${esc(p.extracted?.limitations || "")}</p>
    </div>`
    )
    .join("")}
  ${
    gapsData
      ? `<h2>2. Potential Knowledge Gaps</h2>
      ${[...gapsData.gaps, ...gapsData.futureWorkDirections]
        .map(
          (g) => `<div class="box">
          <h3>${esc(g.title)} [${esc(g.priority || g.status)}]</h3>
          <p>${esc(g.description)}</p>
          <p style="font-size:12px;color:#475569">${esc(g.r8Block.papersAnalysedText)} | Scope: ${esc(
            g.r8Block.collectionScope
          )} | ${esc(g.r8Block.disclaimer)}</p>
        </div>`
        )
        .join("")}`
      : ""
  }
</body>
</html>`;

    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${analysis.title.replace(/[^a-zA-Z0-9_-]/g, "_")}_report.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdfReport = () => {
    if (!analysis) return;
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const margin = 44;
    const maxWidth = doc.internal.pageSize.getWidth() - margin * 2;
    const pageHeight = doc.internal.pageSize.getHeight();
    let y = 50;

    const addLine = (
      text: string,
      size = 10,
      bold = false,
      color: [number, number, number] = [15, 23, 42]
    ) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(size);
      doc.setTextColor(...color);
      const lines = doc.splitTextToSize(String(text || ""), maxWidth) as string[];
      for (const line of lines) {
        if (y > pageHeight - 50) {
          doc.addPage();
          y = 50;
        }
        doc.text(line, margin, y);
        y += size * 1.4;
      }
      y += 4;
    };

    addLine("ResearchLens AI — Collection Comparison & Knowledge Gap Report", 16, true, [30, 27, 75]);
    addLine(`Analysis Title: ${analysis.title}`, 11, true);
    addLine(
      `Papers Uploaded: ${analysis.uploaded_count} | Analysed: ${analysis.analysed_count} | Failed/Skipped: ${analysis.failed_count}`,
      9
    );
    addLine(
      "Disclaimer: Observations reflect only the uploaded papers. Identified gaps indicate potentially underrepresented areas within the supplied collection and are not scientifically validated discoveries.",
      9,
      false,
      [146, 64, 14]
    );
    y += 6;

    addLine("1. Analysed Papers", 13, true, [30, 27, 75]);
    for (const p of completedPapers) {
      addLine(`${p.paper_label}: ${p.title || p.filename} (${p.year || "N/A"})`, 10.5, true);
      addLine(`Authors: ${p.authors || "Not specified"}`, 9);
      addLine(`Abstract: ${p.extracted?.abstract || ""}`, 9);
      addLine(`Objective: ${p.extracted?.objective || ""}`, 9);
      addLine(`Methodology: ${p.extracted?.methodology || ""}`, 9);
      addLine(`Datasets: ${p.extracted?.datasets || ""}`, 9);
      addLine(`Results: ${p.extracted?.results || ""}`, 9);
      addLine(`Limitations: ${p.extracted?.limitations || ""}`, 9);
      y += 4;
    }

    if (comparison?.available) {
      addLine("2. Semantic Similarity & Synthesis", 13, true, [30, 27, 75]);
      if (comparison.similarityDisclaimer) {
        addLine(comparison.similarityDisclaimer, 9, false, [71, 85, 105]);
      }
      for (const pair of comparison.pairSimilarities ?? []) {
        addLine(
          `${pair.pairLabel} — Overall: ${pair.overallScore} (Abstract: ${pair.abstractScore ?? "N/A"}, Methodology: ${pair.methodologyScore ?? "N/A"})`,
          9
        );
      }
      if (comparison.summaries.aiInterpretation) {
        addLine(`AI Synthesis: ${comparison.summaries.aiInterpretation}`, 9.5);
      }
      for (const syn of comparison.structuredSynthesis ?? []) {
        addLine(`[${syn.category}] ${syn.claim}`, 9.5, true);
        addLine(
          `Supporting: ${syn.supportingPaper}${syn.pageNumber ? ` (p.${syn.pageNumber})` : ""} — "${syn.evidencePassage}"`,
          8.5
        );
      }
      y += 4;
    }

    if (gapsData) {
      addLine("3. Potential Knowledge Gaps (Collection Scope Only)", 13, true, [30, 27, 75]);
      for (const g of [...gapsData.gaps, ...gapsData.futureWorkDirections]) {
        addLine(`${g.title} [${g.priority || g.status}]`, 10.5, true);
        addLine(g.description, 9);
        if (g.whyItMatters) addLine(`Why it matters: ${g.whyItMatters}`, 9);
        if (g.pageReferences?.length) {
          addLine(`Evidence references: ${g.pageReferences.join(", ")}`, 8.5);
        }
        addLine(
          `${g.r8Block.papersAnalysedText} | Scope: ${g.r8Block.collectionScope} | ${g.r8Block.disclaimer}`,
          8.5,
          false,
          [71, 85, 105]
        );
        y += 4;
      }
    }

    doc.save(`${analysis.title.replace(/[^a-zA-Z0-9_-]/g, "_")}_report.pdf`);
  };

  const selectedPaper = papers.find((p) => p.id === selectedPaperId) || null;

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // Ignore logout network error
    }
    setAuthToken(null);
    setAuthUser(null);
    setAnalysis(null);
    setPapers([]);
    setScreen("home");
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-600">
        Loading ResearchLens AI...
      </div>
    );
  }

  if (!authUser) {
    return <AuthScreen onAuthenticated={(u) => setAuthUser(u)} />;
  }

  return (
    <div className="min-h-screen flex flex-col text-slate-900">
      {/* Top SaaS Navigation */}
      <header className="bg-white/90 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-30 shadow-xs no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            onClick={() => setScreen("home")}
            className="flex items-center gap-3 text-left shrink-0"
          >
            <div className="w-9 h-9 rounded-full rl-gradient-btn text-white flex items-center justify-center shadow-sm">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold text-slate-950 leading-tight text-base">
                ResearchLens AI
              </div>
              <div className="text-[11px] text-slate-500 leading-tight hidden sm:block">
                Evidence-linked literature intelligence
              </div>
            </div>
          </button>

          {analysis ? (
            <nav className="flex items-center gap-1 overflow-x-auto bg-slate-100/80 px-2 py-1 rounded-full border border-slate-200/70">
              {[
                { id: "upload", label: "Upload" },
                { id: "overview", label: "Overview" },
                { id: "comparisons", label: "Compare All" },
                { id: "two-paper", label: "Two-Paper" },
                { id: "gaps", label: "Gap Explorer" },
                { id: "search", label: "Search & Q&A" },
                { id: "report", label: "Report" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setScreen(tab.id as Screen)}
                  className={`px-3.5 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap transition-all ${
                    screen === tab.id
                      ? "rl-gradient-btn text-white shadow-sm"
                      : "text-slate-600 hover:bg-white hover:text-slate-950"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          ) : (
            <nav className="hidden md:flex items-center gap-1 bg-slate-100/80 px-2 py-1 rounded-full border border-slate-200/70">
              {[
                { href: "#dashboard-overview", label: "Dashboard" },
                { href: "#collections", label: "Research Collections" },
                { href: "#features", label: "Features" },
                { href: "#how-it-works", label: "How It Works" },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="px-3.5 py-1.5 rounded-full text-sm font-medium text-slate-600 hover:bg-white hover:text-slate-950 transition-all"
                >
                  {link.label}
                </a>
              ))}
            </nav>
          )}

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden md:inline-block text-xs font-medium text-slate-700 bg-sky-50 px-3 py-1 rounded-full border border-slate-200">
              {authUser.email}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors"
              title="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Banners */}
      {!llmConfigured && analysis && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-sm text-amber-900 no-print">
          <div className="max-w-7xl mx-auto flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              <strong>AI synthesis unavailable:</strong> <code>LLM_API_KEY</code> is not set.
              Showing deterministic extraction and local similarity.
            </span>
          </div>
        </div>
      )}

      {globalError && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 pt-5 no-print">
          <div className="rounded-2xl bg-rose-50 ring-1 ring-rose-200 px-5 py-3.5 text-sm text-rose-800 flex items-center justify-between">
            <span>{globalError}</span>
            <button onClick={() => setGlobalError(null)} className="text-xs font-semibold underline">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {successMessage && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 pt-5 no-print">
          <div className="rounded-2xl bg-emerald-50 ring-1 ring-emerald-200 px-5 py-3.5 text-sm text-emerald-800 flex items-center justify-between">
            <span>{successMessage}</span>
            <button
              onClick={() => setSuccessMessage(null)}
              className="text-xs font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {/* 1. HOME */}
        {screen === "home" && (
          <div className="space-y-12">
            <section className="bg-white/92 backdrop-blur-md rounded-[2.25rem] p-8 sm:p-14 shadow-xl border border-white/80 text-center">
              <div className="max-w-3xl mx-auto space-y-5">
                <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-fuchsia-50 text-fuchsia-700 text-xs font-semibold border border-fuchsia-200/70">
                  <Sparkles className="w-3.5 h-3.5" />
                  AI-Powered Literature Analysis
                </span>
                <h1 className="text-3xl sm:text-5xl font-bold text-slate-950 tracking-tight leading-tight">
                  Understand Research.{" "}
                  <span className="rl-gradient-text">Compare Evidence</span> Instantly!
                </h1>
                <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl mx-auto">
                  Upload research PDFs to extract structured insights, compare methodologies with
                  page-verified evidence, and discover potential gaps within your collection.
                </p>

                <div className="pt-3 flex flex-col sm:flex-row gap-3 max-w-2xl mx-auto">
                  <input
                    type="text"
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    placeholder="Name your research collection (e.g., Clinical NLP Review)"
                    className="flex-1 rounded-full border border-slate-300 bg-white px-5 py-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
                  />
                  <button
                    onClick={handleStartNew}
                    className="inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-full rl-gradient-btn text-white text-base font-semibold transition-all"
                  >
                    Get Started
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </section>

            <HomeSections
              dashboard={dashboardData}
              onOpenCollection={(id, target) => handleOpenExisting(id, target)}
              onOpenEvidence={openEvidence}
              collectionsSection={
                <section id="collections" className="space-y-5 scroll-mt-24">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
                  Previous Researches ({analysesList.length})
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Search collections..."
                      className="rounded-full border border-slate-300 bg-white pl-9 pr-4 py-1.5 text-sm text-slate-800 focus:outline-none focus:border-slate-900"
                    />
                  </div>
                  <select
                    value={historySort}
                    onChange={(e) =>
                      setHistorySort(e.target.value as "recent" | "papers" | "title")
                    }
                    className="rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-sm text-slate-700"
                  >
                    <option value="recent">Sort: Recent</option>
                    <option value="papers">Sort: Most Papers</option>
                    <option value="title">Sort: Title (A–Z)</option>
                  </select>
                  {analysesList.length > 6 && (
                    <button
                      onClick={() => setShowAllHistory((v) => !v)}
                      className="text-sm font-semibold text-fuchsia-700 hover:underline ml-1"
                    >
                      {showAllHistory ? "Show Recent (6)" : `View All (${analysesList.length})`}
                    </button>
                  )}
                </div>
              </div>

              {(() => {
                const filtered = analysesList
                  .filter((a) =>
                    a.title.toLowerCase().includes(historySearch.trim().toLowerCase())
                  )
                  .sort((a, b) => {
                    if (historySort === "papers") return b.analysed_count - a.analysed_count;
                    if (historySort === "title") return a.title.localeCompare(b.title);
                    return (
                      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
                    );
                  });

                if (filtered.length === 0) {
                  return (
                    <div className="bg-white/90 rounded-2xl p-10 text-center shadow-sm border border-white/80">
                      <p className="text-base text-slate-500">
                        {analysesList.length === 0
                          ? "No previous researches yet. Start a new research collection above to upload PDFs."
                          : "No research collections match your search."}
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {(showAllHistory ? filtered : filtered.slice(0, 6)).map((a) => {
                      const statusLabel =
                        a.status === "completed"
                          ? "Completed"
                          : a.status === "failed"
                            ? "Failed"
                            : a.status === "processing"
                              ? "Processing"
                              : "Draft";
                      const statusClass =
                        a.status === "completed"
                          ? "bg-emerald-50 text-emerald-700"
                          : a.status === "failed"
                            ? "bg-rose-50 text-rose-700"
                            : a.status === "processing"
                              ? "bg-indigo-50 text-indigo-700"
                              : "bg-slate-100 text-slate-600";

                      return (
                        <div
                          key={a.id}
                          className="bg-white/92 rounded-2xl p-5 shadow-sm border border-white/80 hover:shadow-md transition-all flex flex-col justify-between gap-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <button
                              onClick={() => handleOpenExisting(a.id)}
                              className="text-left space-y-2 flex-1 min-w-0"
                            >
                              <div className="text-base font-semibold text-slate-900 line-clamp-2">
                                {a.title}
                              </div>
                              <div className="text-sm text-slate-500">
                                {a.analysed_count} of {a.uploaded_count} papers analysed
                              </div>
                              <div className="text-xs text-slate-400">
                                {new Date(a.created_at).toLocaleDateString(undefined, {
                                  year: "numeric",
                                  month: "short",
                                  day: "numeric",
                                })}
                              </div>
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusClass}`}
                              >
                                {statusLabel}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteTarget(a);
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                title="Delete research"
                                aria-label={`Delete ${a.title}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {a.status === "failed" && (
                            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                              <span className="text-xs text-rose-600 truncate">
                                {a.error_message || "Analysis failed"}
                              </span>
                              <button
                                onClick={async () => {
                                  try {
                                    await api.processAnalysis(a.id);
                                    await refreshAnalysis(a.id);
                                    setScreen("processing");
                                  } catch (e) {
                                    setGlobalError(
                                      e instanceof Error ? e.message : "Retry failed."
                                    );
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 shrink-0"
                              >
                                <RefreshCw className="w-3 h-3" />
                                Retry
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
                </section>
              }
            />
          </div>
        )}

        {/* 2. UPLOAD */}
        {screen === "upload" && analysis && (
          <div className="max-w-4xl mx-auto space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">{analysis.title}</h1>
                <p className="text-sm text-slate-500 mt-1">
                  Upload up to {health?.limits.maxFiles ?? 10} PDFs (max{" "}
                  {health?.limits.maxFileMb ?? 20} MB, {health?.limits.maxPages ?? 40} pages each).
                  Use 3+ papers for Gap Explorer.
                </p>
              </div>
              <button
                onClick={handleStartProcessing}
                disabled={papers.length === 0 || uploading}
                className="inline-flex items-center gap-2 px-7 py-3 rounded-full rl-gradient-btn text-white text-sm font-semibold disabled:opacity-50 shadow-md transition-all"
              >
                Start Processing ({papers.length})
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFilesSelected(e.dataTransfer.files);
              }}
              className={`rounded-3xl p-12 text-center transition-all bg-white shadow-sm ring-2 ring-dashed ${
                dragActive ? "ring-indigo-600 bg-indigo-50/30" : "ring-slate-300"
              }`}
            >
              <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto mb-4">
                <Upload className="w-7 h-7" />
              </div>
              <div className="text-lg font-semibold text-slate-900">
                Drop your PDF research papers here
              </div>
              <p className="text-sm text-slate-500 mt-1 mb-6">
                Text-based PDFs only. Duplicates and non-PDF files are automatically filtered.
              </p>
              <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer transition-colors">
                <span>Choose PDF Files</span>
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => handleFilesSelected(e.target.files)}
                />
              </label>
              {uploading && (
                <p className="text-sm text-indigo-700 font-medium mt-4">Uploading files...</p>
              )}
            </div>

            {uploadErrors.length > 0 && (
              <div className="rounded-2xl bg-rose-50 ring-1 ring-rose-200 p-5 space-y-1.5">
                <div className="text-sm font-semibold text-rose-900">Rejected Files</div>
                {uploadErrors.map((err, idx) => (
                  <div key={idx} className="text-sm text-rose-700">
                    <strong>{err.filename}:</strong> {err.reason}
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3">
              <h2 className="text-base font-semibold text-slate-800">
                Uploaded Papers ({papers.length})
              </h2>
              {papers.length === 0 ? (
                <div className="bg-white rounded-2xl p-8 text-center text-sm text-slate-500 shadow-sm ring-1 ring-slate-200/70">
                  No PDFs uploaded yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {papers.map((p) => (
                    <div
                      key={p.id}
                      className="bg-white rounded-2xl px-5 py-4 shadow-sm ring-1 ring-slate-200/70 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-xs font-bold">
                          {p.paper_label}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {p.filename}
                          </div>
                          <div className="text-xs text-slate-500">
                            {(p.file_size_bytes / (1024 * 1024)).toFixed(2)} MB •{" "}
                            <span className="capitalize">{p.status}</span>
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => handleRemovePaper(p.id)}
                        className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                        title="Remove file"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. PROCESSING */}
        {screen === "processing" && analysis && (() => {
          const stagePct = (status: PaperRecord["status"]) =>
            status === "completed" || status === "failed"
              ? 100
              : status === "analysing"
                ? 70
                : status === "extracting"
                  ? 35
                  : 10;

          const overallPct =
            analysis.status !== "processing"
              ? 100
              : typeof analysis.progress_percent === "number"
                ? analysis.progress_percent
                : 5;
          const stageLabel =
            analysis.status !== "processing"
              ? "Collection processing complete"
              : analysis.progress_stage || "Starting paper extraction...";

          return (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
                    Processing Collection
                  </h1>
                  <p className="text-sm text-slate-500 mt-1">
                    Extracting pages, verifying passages, and generating structured profiles.
                  </p>
                </div>
                {analysis.status !== "processing" && (
                  <button
                    onClick={() => setScreen("overview")}
                    className="px-5 py-2.5 rounded-xl bg-indigo-700 text-white text-sm font-semibold hover:bg-indigo-800"
                  >
                    Open Overview
                  </button>
                )}
              </div>

              {/* Overall Collection Progress Bar */}
              <div className="bg-white/95 rounded-2xl p-6 shadow-sm border border-blue-900/25 border-t-4 border-t-blue-900 space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-800">{stageLabel}</span>
                  <span className="font-bold text-blue-900 text-base">{overallPct}%</span>
                </div>
                <div className="h-3 rounded-full bg-rose-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      overallPct === 100 ? "bg-emerald-600" : "rl-gradient-btn"
                    }`}
                    style={{ width: `${overallPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-3">
                {papers.map((p) => {
                  const pct = stagePct(p.status);
                  return (
                    <div
                      key={p.id}
                      className="bg-white rounded-2xl p-5 shadow-sm ring-1 ring-slate-200/70 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3.5 min-w-0">
                          {p.status === "completed" && (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                          )}
                          {p.status === "failed" && (
                            <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                          )}
                          {(p.status === "queued" ||
                            p.status === "extracting" ||
                            p.status === "analysing") && (
                            <Loader2 className="w-5 h-5 text-indigo-700 animate-spin shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {p.paper_label}: {p.filename}
                            </div>
                            <div className="text-xs text-slate-500">
                              <span className="capitalize font-medium">{p.status}</span>
                              {p.page_count > 0 ? ` • ${p.page_count} pages` : ""}
                            </div>
                            {p.error_message && (
                              <div className="text-xs text-rose-600 mt-1">{p.error_message}</div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                              p.status === "completed"
                                ? "bg-emerald-50 text-emerald-700"
                                : p.status === "failed"
                                  ? "bg-rose-50 text-rose-700"
                                  : "bg-indigo-50 text-indigo-700"
                            }`}
                          >
                            {pct}%
                          </span>
                          {p.status === "failed" && (
                            <button
                              onClick={() => handleRetryPaper(p.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Retry
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            p.status === "completed"
                              ? "bg-emerald-500"
                              : p.status === "failed"
                                ? "bg-rose-500"
                                : "bg-indigo-600"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* 4. OVERVIEW */}
        {screen === "overview" && analysis && (
          <div className="space-y-10">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">{analysis.title}</h1>
                <p className="text-sm text-slate-500 mt-1">
                  Collection overview, key themes, and expandable paper summaries.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setScreen("comparisons")}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-700 text-white text-sm font-semibold hover:bg-indigo-800"
                >
                  <GitCompare className="w-4 h-4" />
                  Compare All
                </button>
                <button
                  onClick={() => setScreen("gaps")}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white ring-1 ring-slate-200 text-slate-800 text-sm font-semibold hover:bg-slate-50"
                >
                  <Sparkles className="w-4 h-4 text-indigo-700" />
                  Gap Explorer
                </button>
              </div>
            </div>

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: "Uploaded Papers", value: analysis.uploaded_count },
                { label: "Analysed Successfully", value: analysis.analysed_count },
                { label: "Themes Detected", value: gapsData?.themes.length ?? 0 },
                {
                  label: "Potential Gaps",
                  value:
                    (gapsData?.gaps.length ?? 0) +
                    (gapsData?.researchLimitations?.length ?? 0) +
                    (gapsData?.methodologyGaps?.length ?? 0),
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="bg-white/95 rounded-2xl p-5 shadow-sm border border-blue-900/20 border-t-4 border-t-blue-900"
                >
                  <div className="text-xs font-semibold text-blue-900/70 uppercase tracking-wider">
                    {stat.label}
                  </div>
                  <div className="text-3xl font-bold text-blue-950 mt-1">{stat.value}</div>
                </div>
              ))}
            </div>

            {/* AI Key Observations & Main Themes */}
            {comparison?.available && (
              <div className="bg-white/95 rounded-2xl p-6 sm:p-8 shadow-sm border-2 border-blue-900/25 space-y-4">
                <div className="flex items-center gap-2 text-base font-semibold text-blue-950">
                  <Layers className="w-5 h-5 text-blue-900" />
                  <span>Key Observations</span>
                </div>
                <p className="text-[15px] text-slate-700 leading-relaxed">
                  {comparison.summaries.aiInterpretation}
                </p>
                {gapsData && gapsData.themes.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {gapsData.themes.slice(0, 8).map((t) => (
                      <span
                        key={t.themeId}
                        className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 text-xs font-medium"
                      >
                        {t.themeName} ({t.presentCount}/{gapsData.analysedCount})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <Visualizations
              gapsData={gapsData}
              pairSimilarities={comparison?.pairSimilarities}
              papers={papers}
              mode="overview"
            />

            {/* Expandable Paper Summaries */}
            <div className="space-y-4">
              <h2 className="text-xl font-semibold text-slate-900">Papers in This Collection</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {papers.map((p) => {
                  const isExpanded = Boolean(expandedOverviewPapers[p.id]);
                  return (
                    <div
                      key={p.id}
                      className="bg-white rounded-2xl p-6 shadow-sm ring-1 ring-slate-200/70 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 text-xs font-bold">
                            {p.paper_label}
                          </span>
                          <span
                            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                              p.status === "completed"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {p.status}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-slate-900">
                          {p.title || p.filename}
                        </h3>
                        <div className="text-xs text-slate-500">
                          {p.authors || "Authors N/A"} • {p.year || "Year N/A"} • {p.page_count}{" "}
                          pages
                        </div>

                        {p.error_message && (
                          <div className="text-xs text-rose-700 bg-rose-50 p-3 rounded-xl">
                            {p.error_message}
                          </div>
                        )}

                        {isExpanded && p.extracted && (
                          <div className="pt-3 border-t border-slate-100 space-y-2 text-sm text-slate-600">
                            <p>
                              <strong className="text-slate-800">Abstract:</strong>{" "}
                              {p.extracted.abstract}
                            </p>
                            <p>
                              <strong className="text-slate-800">Methodology:</strong>{" "}
                              {p.extracted.methodology}
                            </p>
                            <p>
                              <strong className="text-slate-800">Results:</strong>{" "}
                              {p.extracted.results}
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                        {p.status === "completed" ? (
                          <>
                            <button
                              onClick={() =>
                                setExpandedOverviewPapers((prev) => ({
                                  ...prev,
                                  [p.id]: !prev[p.id],
                                }))
                              }
                              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                            >
                              {isExpanded ? "Hide Summary" : "Quick Summary"}
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              onClick={() => openPaperProfile(p.id)}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:underline"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Full Profile & Evidence
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => handleRetryPaper(p.id)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:underline"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Retry Paper
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* 5. PAPER PROFILE */}
        {screen === "profile" && selectedPaper && (
          <div className="max-w-4xl mx-auto space-y-6">
            <div>
              <button
                onClick={() => setScreen("overview")}
                className="text-sm font-medium text-indigo-700 hover:underline mb-2"
              >
                ← Back to Overview
              </button>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
                {selectedPaper.paper_label}: {selectedPaper.title || selectedPaper.filename}
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                {selectedPaper.authors} • {selectedPaper.year} • {selectedPaper.page_count} pages
              </p>
            </div>

            {selectedPaper.warnings.length > 0 && (
              <div className="rounded-2xl bg-amber-50 ring-1 ring-amber-200 p-4 text-xs text-amber-900 space-y-1">
                {selectedPaper.warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}

            {selectedPaper.extracted && (
              <div className="space-y-4">
                {(
                  [
                    ["Abstract", "abstract"],
                    ["Objective", "objective"],
                    ["Problem Statement", "problem_statement"],
                    ["Research Approach", "research_approach"],
                    ["Methodology", "methodology"],
                    ["Algorithms / Models", "algorithms_models"],
                    ["Datasets", "datasets"],
                    ["Experimental Setup", "experimental_setup"],
                    ["Evaluation Metrics", "metrics"],
                    ["Results", "results"],
                    ["Conclusion", "conclusion"],
                    ["Limitations", "limitations"],
                    ["Future Work", "future_work"],
                    ["References Summary", "references_summary"],
                  ] as const
                ).map(([label, key]) => {
                  const fieldEvidence = profileEvidence.filter((e) => e.field === key);
                  return (
                    <div
                      key={key}
                      className="bg-white rounded-2xl p-6 shadow-sm ring-1 ring-slate-200/70 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-base font-semibold text-slate-900">{label}</h3>
                        <div className="flex flex-wrap gap-1.5">
                          {fieldEvidence.map((ev) => (
                            <button
                              key={ev.id}
                              onClick={() => openEvidence(ev.id)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold"
                            >
                              [{selectedPaper.paper_label}, p.{ev.page_number}]
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="text-[15px] text-slate-700 leading-relaxed whitespace-pre-wrap">
                        {selectedPaper.extracted![key] || "Not specified in the paper"}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 6. COMPARE ALL */}
        {screen === "comparisons" && analysis && (
          <CompareAllView
            comparison={comparison}
            papers={papers}
            onOpenEvidence={openEvidence}
          />
        )}

        {/* 7. TWO-PAPER */}
        {screen === "two-paper" && analysis && (
          <TwoPaperView
            completedPapers={completedPapers}
            pairA={pairA}
            pairB={pairB}
            onChangePairA={setPairA}
            onChangePairB={setPairB}
            pairResult={pairResult}
            pairLoading={pairLoading}
            onOpenEvidence={openEvidence}
          />
        )}

        {/* 8. GAP EXPLORER */}
        {screen === "gaps" && analysis && (
          <GapExplorerView
            gapsData={gapsData}
            pairSimilarities={comparison?.pairSimilarities}
            llmConfigured={llmConfigured}
            onOpenEvidence={openEvidence}
          />
        )}

        {/* 9. SEARCH & Q&A */}
        {screen === "search" && analysis && (
          <SearchQaView
            completedPapers={completedPapers}
            searchQuery={searchQuery}
            onChangeQuery={setSearchQuery}
            searchPaperId={searchPaperId}
            onChangePaperId={setSearchPaperId}
            searchTopK={searchTopK}
            onChangeTopK={setSearchTopK}
            loading={searchLoading}
            ragResponse={ragResponse}
            searchResults={searchResults}
            onAskRag={async () => {
              setSearchLoading(true);
              setGlobalError(null);
              try {
                const res = await api.askRag(
                  analysis.id,
                  searchQuery.trim(),
                  searchPaperId || undefined,
                  searchTopK
                );
                setRagResponse(res);
                setSearchResults(res.sources);
              } catch (e) {
                setGlobalError(e instanceof Error ? e.message : "RAG request failed.");
              } finally {
                setSearchLoading(false);
              }
            }}
            onSearchOnly={async () => {
              setSearchLoading(true);
              setGlobalError(null);
              setRagResponse(null);
              try {
                const res = await api.semanticSearch(
                  analysis.id,
                  searchQuery.trim(),
                  searchPaperId || undefined,
                  searchTopK
                );
                setSearchResults(res.results);
              } catch (e) {
                setGlobalError(e instanceof Error ? e.message : "Search failed.");
              } finally {
                setSearchLoading(false);
              }
            }}
          />
        )}

        {/* 10. REPORT EXPORT */}
        {screen === "report" && analysis && (
          <div className="max-w-5xl mx-auto space-y-8">
            <div className="bg-white rounded-2xl p-6 sm:p-8 shadow-sm ring-1 ring-slate-200/70 flex flex-wrap items-center justify-between gap-4 no-print">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Export Research Report</h1>
                <p className="text-sm text-slate-500 mt-1">
                  Download a structured academic report containing comparisons, similarity,
                  limitations, gaps, and evidence references.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleDownloadPdfReport}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-700 text-white text-sm font-semibold hover:bg-indigo-800"
                >
                  <Download className="w-4 h-4" />
                  Download PDF
                </button>
                <button
                  onClick={handleDownloadHtmlReport}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white ring-1 ring-slate-200 text-slate-800 text-sm font-semibold hover:bg-slate-50"
                >
                  <Download className="w-4 h-4" />
                  Export HTML
                </button>
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white ring-1 ring-slate-200 text-slate-800 text-sm font-semibold hover:bg-slate-50"
                >
                  <Printer className="w-4 h-4" />
                  Print
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-8 shadow-sm ring-1 ring-slate-200/70 space-y-8">
              <div className="border-b border-slate-100 pb-6">
                <h2 className="text-2xl font-bold text-slate-900">{analysis.title}</h2>
                <p className="text-sm text-slate-500 mt-1">
                  Papers uploaded: {analysis.uploaded_count} • Analysed: {analysis.analysed_count}{" "}
                  • Failed/Skipped: {analysis.failed_count}
                </p>
              </div>

              <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
                <strong>Disclaimer:</strong> Observations reflect only the uploaded papers.
                Suggested gaps indicate potentially underrepresented areas within the supplied
                collection and are not scientifically validated discoveries.
              </div>

              <section className="space-y-4">
                <h3 className="text-lg font-bold text-slate-900">Analysed Papers</h3>
                {completedPapers.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl bg-slate-50 p-5 text-sm space-y-1.5 print-break-inside-avoid"
                  >
                    <div className="font-semibold text-slate-900">
                      {p.paper_label}: {p.title || p.filename} ({p.year})
                    </div>
                    <div className="text-slate-500 text-xs">Authors: {p.authors}</div>
                    <p className="text-slate-700">
                      <strong>Methodology:</strong> {p.extracted?.methodology}
                    </p>
                    <p className="text-slate-700">
                      <strong>Results:</strong> {p.extracted?.results}
                    </p>
                  </div>
                ))}
              </section>

              {gapsData && (
                <section className="space-y-4">
                  <h3 className="text-lg font-bold text-slate-900">
                    Potential Underrepresented Areas
                  </h3>
                  {gapsData.gaps.map((g) => (
                    <div
                      key={g.id}
                      className="rounded-xl bg-slate-50 p-5 text-sm space-y-2 print-break-inside-avoid"
                    >
                      <div className="font-semibold text-slate-900">{g.title}</div>
                      <p className="text-slate-700">{g.description}</p>
                      <div className="text-xs text-slate-500">
                        {g.r8Block.papersAnalysedText} • Scope: {g.r8Block.collectionScope} •{" "}
                        {g.r8Block.disclaimer}
                      </div>
                    </div>
                  ))}
                </section>
              )}
            </div>
          </div>
        )}
      </main>

      <EvidenceDrawer
        evidence={drawerEvidence}
        loading={drawerLoading}
        onClose={() => {
          setDrawerEvidence(null);
          setDrawerLoading(false);
        }}
      />

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4 no-print">
          <div className="bg-white rounded-2xl shadow-xl ring-1 ring-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Are you sure you want to delete this research?
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  This will permanently delete <strong>{deleteTarget.title}</strong> and its
                  associated uploaded papers, summaries, embeddings, evidence passages, and analysis
                  results.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  setGlobalError(null);
                  setSuccessMessage(null);
                  try {
                    await api.deleteAnalysis(deleteTarget.id);
                    if (analysis?.id === deleteTarget.id) {
                      setAnalysis(null);
                      setPapers([]);
                      setComparison(null);
                      setGapsData(null);
                      setPairResult(null);
                    }
                    const refreshed = await api.listAnalyses();
                    setAnalysesList(refreshed.analyses);
                    setSuccessMessage(`Deleted "${deleteTarget.title}" permanently.`);
                    setDeleteTarget(null);
                  } catch (e) {
                    setGlobalError(
                      e instanceof Error ? e.message : "Failed to delete research collection."
                    );
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
