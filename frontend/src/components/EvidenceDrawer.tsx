import { useState } from "react";
import { X, FileText, CheckCircle2, ExternalLink, ChevronDown, ChevronUp } from "lucide-react";
import { EvidenceItem } from "../types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(
  /\/$/,
  ""
);

interface Props {
  evidence: EvidenceItem | null;
  loading: boolean;
  onClose: () => void;
}

export function EvidenceDrawer({ evidence, loading, onClose }: Props) {
  const [showFullPage, setShowFullPage] = useState(false);

  if (!evidence && !loading) return null;

  const pdfUrl = evidence
    ? `${API_BASE}/papers/${evidence.paper_id}/pdf#page=${evidence.page_number}`
    : "";

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[2px] no-print">
      <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col">
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-slate-900 font-semibold text-base">
            <FileText className="w-5 h-5 text-indigo-700" />
            <span>Source Evidence</span>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            aria-label="Close evidence drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {loading ? (
            <p className="text-sm text-slate-500">Loading verified passage...</p>
          ) : evidence ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 text-xs font-semibold">
                    {evidence.paper_label || "Paper"} • Page {evidence.page_number}
                  </span>
                  <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium">
                    {evidence.section}
                  </span>
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verified
                  </span>
                </div>

                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-700 text-white text-xs font-semibold hover:bg-indigo-800 transition-colors"
                >
                  Open PDF p.{evidence.page_number}
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Document
                </div>
                <div className="text-base font-semibold text-slate-900 mt-1">
                  {evidence.paper_title || evidence.filename}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Extracted field: <span className="font-mono">{evidence.field}</span>
                </div>
              </div>

              <div className="rounded-2xl bg-indigo-50/50 p-5 space-y-2">
                <div className="text-xs font-semibold text-indigo-900 uppercase tracking-wider">
                  Verbatim Passage
                </div>
                <blockquote className="text-[15px] leading-relaxed text-slate-800 whitespace-pre-wrap">
                  “{evidence.passage}”
                </blockquote>
              </div>

              {evidence.page_context && (
                <div className="rounded-2xl bg-slate-50 p-4">
                  <button
                    type="button"
                    onClick={() => setShowFullPage((v) => !v)}
                    className="w-full flex items-center justify-between text-xs font-semibold text-slate-700"
                  >
                    <span>Full Extracted Text — Page {evidence.page_number}</span>
                    {showFullPage ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {showFullPage && (
                    <div className="mt-3 text-sm leading-relaxed text-slate-600 whitespace-pre-wrap max-h-72 overflow-y-auto">
                      {evidence.page_context}
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
