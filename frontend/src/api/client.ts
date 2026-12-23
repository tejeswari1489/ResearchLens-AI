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
} from "../types";

const BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(
  /\/$/,
  ""
);

const TOKEN_KEY = "researchlens_auth_token";

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(init?.headers || {});
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  register: (email: string, password: string, name?: string) =>
    request<{ token: string; user: AuthUser }>("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, name }),
    }),
  login: (email: string, password: string) =>
    request<{ token: string; user: AuthUser }>("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<{ user: AuthUser }>("/auth/me"),
  logout: () => request<{ loggedOut: boolean }>("/auth/logout", { method: "POST" }),
  health: () => request<HealthInfo>("/health"),
  dashboard: () => request<DashboardSummary>("/dashboard"),
  listAnalyses: () => request<{ analyses: AnalysisSummary[] }>("/analyses"),
  createAnalysis: (title: string) =>
    request<AnalysisSummary>("/analyses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    }),
  deleteAnalysis: (analysisId: string) =>
    request<{ deleted: boolean; id: string }>(`/analyses/${analysisId}`, {
      method: "DELETE",
    }),
  uploadPapers: (analysisId: string, files: File[]) => {
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    return request<{
      accepted: Array<{ id: string; filename: string; paper_label: string }>;
      rejected: Array<{ filename: string; reason: string }>;
    }>(`/analyses/${analysisId}/papers`, {
      method: "POST",
      body: form,
    });
  },
  deletePaper: (paperId: string) =>
    request<{ deleted: boolean }>(`/papers/${paperId}`, { method: "DELETE" }),
  processAnalysis: (analysisId: string) =>
    request<{ started: boolean }>(`/analyses/${analysisId}/process`, { method: "POST" }),
  retryPaper: (paperId: string) =>
    request<{ retrying: boolean }>(`/papers/${paperId}/retry`, { method: "POST" }),
  getAnalysis: (analysisId: string) =>
    request<{
      analysis: AnalysisSummary;
      papers: PaperRecord[];
      llmConfigured: boolean;
    }>(`/analyses/${analysisId}`),
  getPaper: (paperId: string) =>
    request<{
      paper: PaperRecord;
      evidence: EvidenceItem[];
    }>(`/papers/${paperId}`),
  getEvidence: (evidenceId: string) =>
    request<{ evidence: EvidenceItem }>(`/evidence/${evidenceId}`),
  getComparisons: (analysisId: string) =>
    request<CollectionComparisonResponse>(`/analyses/${analysisId}/comparisons`),
  compareTwo: (analysisId: string, paperAId: string, paperBId: string) =>
    request<TwoPaperCompareResponse>(`/analyses/${analysisId}/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paperAId, paperBId }),
    }),
  getGaps: (analysisId: string) =>
    request<GapAnalysisResponse>(`/analyses/${analysisId}/gaps`),
  semanticSearch: (analysisId: string, query: string, paperId?: string, topK = 5) =>
    request<{ query: string; results: SemanticSearchResult[] }>(
      `/analyses/${analysisId}/search`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, paperId, topK }),
      }
    ),
  askRag: (analysisId: string, question: string, paperId?: string, topK = 5) =>
    request<RagAnswerResponse>(`/analyses/${analysisId}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, paperId, topK }),
    }),
  getReport: (analysisId: string) =>
    request<{
      analysis: AnalysisSummary;
      papers: Array<{
        id: string;
        paperLabel: string;
        filename: string;
        title: string;
        authors: string;
        year: string;
        extracted: Record<string, string>;
      }>;
      comparison: CollectionComparisonResponse | null;
      gaps: GapAnalysisResponse;
      generatedAt: string;
    }>(`/analyses/${analysisId}/report`),
};
