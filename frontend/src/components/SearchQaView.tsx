import { useState } from "react";
import {
  Search,
  MessageSquareText,
  Loader2,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from "lucide-react";
import { PaperRecord, RagAnswerResponse, SemanticSearchResult } from "../types";

interface Props {
  completedPapers: PaperRecord[];
  searchQuery: string;
  onChangeQuery: (q: string) => void;
  searchPaperId: string;
  onChangePaperId: (id: string) => void;
  searchTopK: number;
  onChangeTopK: (k: number) => void;
  loading: boolean;
  ragResponse: RagAnswerResponse | null;
  searchResults: SemanticSearchResult[] | null;
  onAskRag: () => void;
  onSearchOnly: () => void;
}

const SUGGESTED_QUESTIONS = [
  "What are the main methodologies compared across these papers?",
  "What datasets and evaluation metrics are used?",
  "What limitations or unresolved questions do the authors report?",
  "Where do the papers agree or disagree in their findings?",
];

export function SearchQaView({
  completedPapers,
  searchQuery,
  onChangeQuery,
  searchPaperId,
  onChangePaperId,
  searchTopK,
  onChangeTopK,
  loading,
  ragResponse,
  searchResults,
  onAskRag,
  onSearchOnly,
}: Props) {
  const [expandedPassages, setExpandedPassages] = useState<Record<string, boolean>>({});

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
          <Sparkles className="w-7 h-7 text-indigo-700" />
          Research Assistant (Search & Q&A)
        </h1>
        <p className="text-base text-slate-500 mt-1">
          Ask questions grounded strictly in your uploaded papers using vector retrieval and Gemini.
        </p>
      </div>

      <div className="bg-white/95 rounded-2xl p-6 shadow-sm border-2 border-blue-900/25 space-y-4">
        <textarea
          rows={2}
          value={searchQuery}
          onChange={(e) => onChangeQuery(e.target.value)}
          placeholder="Ask a research question about your uploaded papers..."
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 resize-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={searchPaperId}
              onChange={(e) => onChangePaperId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"
            >
              <option value="">All analysed papers</option>
              {completedPapers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.paper_label}: {p.title || p.filename}
                </option>
              ))}
            </select>

            <select
              value={searchTopK}
              onChange={(e) => onChangeTopK(Number(e.target.value))}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"
            >
              {[3, 5, 8, 10].map((k) => (
                <option key={k} value={k}>
                  Top {k} passages
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              disabled={!searchQuery.trim() || loading}
              onClick={onSearchOnly}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <Search className="w-4 h-4" />
              Search Passages
            </button>
            <button
              disabled={!searchQuery.trim() || loading}
              onClick={onAskRag}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-700 text-white text-sm font-semibold hover:bg-indigo-800 disabled:opacity-50 transition-colors"
            >
              <MessageSquareText className="w-4 h-4" />
              Ask AI
            </button>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100">
          <div className="text-xs font-medium text-slate-400 mb-2">Suggested questions</div>
          <div className="flex flex-wrap gap-2">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onChangeQuery(q)}
                className="text-xs px-3 py-1.5 rounded-full bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-800 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2.5 text-sm text-indigo-700 font-medium">
          <Loader2 className="w-4 h-4 animate-spin" />
          Retrieving relevant passages and generating grounded answer...
        </div>
      )}

      {ragResponse && !loading && (
        <div className="bg-white rounded-2xl p-6 sm:p-8 shadow-sm ring-1 ring-indigo-200/80 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 text-xs font-semibold">
              Grounded AI Answer
            </span>
            <span className="text-xs text-slate-400">Model: {ragResponse.embeddingModel}</span>
          </div>
          <p className="text-base text-slate-800 leading-relaxed whitespace-pre-wrap">
            {ragResponse.answer}
          </p>
        </div>
      )}

      {searchResults && !loading && (
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Supporting Passages ({searchResults.length})
          </h2>
          {searchResults.length === 0 ? (
            <div className="bg-white rounded-2xl p-6 text-sm text-slate-500 shadow-sm ring-1 ring-slate-200/70">
              No indexed passages found. Process papers first to generate embeddings.
            </div>
          ) : (
            searchResults.map((r) => {
              const expanded = Boolean(expandedPassages[r.chunkId]);
              return (
                <div
                  key={r.chunkId}
                  className="bg-white rounded-2xl p-5 shadow-sm ring-1 ring-slate-200/70 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 text-xs font-bold">
                        {r.paperLabel} • Page {r.pageNumber}
                      </span>
                      <span className="text-xs text-slate-500">{r.section}</span>
                      <span className="text-xs font-medium text-slate-700 truncate max-w-sm">
                        {r.paperTitle}
                      </span>
                    </div>
                    <span className="text-xs text-slate-400">Similarity: {r.score}</span>
                  </div>

                  <p
                    className={`text-sm text-slate-700 leading-relaxed whitespace-pre-wrap ${
                      expanded ? "" : "line-clamp-3"
                    }`}
                  >
                    {r.passage}
                  </p>

                  <button
                    onClick={() =>
                      setExpandedPassages((prev) => ({ ...prev, [r.chunkId]: !prev[r.chunkId] }))
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
                  >
                    {expanded ? "Collapse passage" : "Expand full passage"}
                    {expanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
