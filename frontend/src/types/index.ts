export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface DashboardSummary {
  stats: {
    totalPapersAnalyzed: number;
    researchTopicsIdentified: number;
    comparisonsGenerated: number;
    potentialResearchGaps: number;
  };
  latestCompletedAnalysis: {
    id: string;
    title: string;
    analysed_count: number;
    uploaded_count: number;
    created_at: string;
  } | null;
  comparisonPreview: {
    analysisId: string;
    analysisTitle: string;
    aiSummary: string;
    papers: Array<{
      paperLabel: string;
      title: string;
      objective: string;
      methodology: string;
      dataset: string;
      results: string;
      limitations: string;
    }>;
  } | null;
  gapPreview: {
    analysisId: string;
    analysisTitle: string;
    analysedCount: number;
    themes: ThemeRow[];
    gaps: PotentialGapItem[];
  } | null;
  evidencePreview: EvidenceItem | null;
}

export interface HealthInfo {
  status: string;
  llmConfigured: boolean;
  llmModel: string;
  limits: {
    maxFiles: number;
    maxFileMb: number;
    maxPages: number;
  };
}

export interface AnalysisSummary {
  id: string;
  title: string;
  created_at: string;
  status: "draft" | "processing" | "completed" | "failed";
  progress_percent?: number;
  progress_stage?: string | null;
  uploaded_count: number;
  analysed_count: number;
  failed_count: number;
  error_message?: string | null;
}

export interface ExtractedPaperData {
  title: string;
  authors: string;
  year: string;
  abstract: string;
  objective: string;
  problem_statement?: string;
  research_approach?: string;
  methodology: string;
  algorithms_models: string;
  datasets: string;
  experimental_setup?: string;
  metrics: string;
  results: string;
  conclusion: string;
  limitations: string;
  future_work: string;
  references_summary?: string;
}

export interface PaperRecord {
  id: string;
  analysis_id: string;
  filename: string;
  paper_label: string;
  file_size_bytes: number;
  page_count: number;
  status: "queued" | "extracting" | "analysing" | "completed" | "failed";
  error_message?: string | null;
  warnings: string[];
  title: string | null;
  authors: string | null;
  year: string | null;
  extracted: ExtractedPaperData | null;
  created_at: string;
}

export interface EvidenceItem {
  id: string;
  paper_id: string;
  analysis_id: string;
  page_number: number;
  section: string;
  field: string;
  passage: string;
  chunk_id: string | null;
  verified: number;
  paper_label?: string;
  filename?: string;
  paper_title?: string;
  page_context?: string;
}

export interface CitationLink {
  label: string;
  evidenceId: string;
  pageNumber: number;
  paperId?: string;
}

export interface ComparisonTable {
  id: string;
  title: string;
  field: string;
  rows: Array<{
    paperId: string;
    paperLabel: string;
    title: string;
    value: string;
    citations: CitationLink[];
  }>;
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
  citations: CitationLink[];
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
  category: string;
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

export interface CollectionComparisonResponse {
  available: boolean;
  embeddingEngine?: string;
  similarityDisclaimer?: string;
  tables: ComparisonTable[];
  similarities: SemanticFinding[];
  differences: SemanticFinding[];
  pairSimilarities?: PaperPairSimilarity[];
  mostSimilarPair?: PaperPairSimilarity | null;
  leastSimilarPair?: PaperPairSimilarity | null;
  structuredSynthesis?: StructuredSynthesisItem[];
  plainComparison?: PlainEnglishComparison | null;
  summaries: {
    reportedFacts: string[];
    aiInterpretation: string;
  };
}

export interface TwoPaperCompareResponse {
  paperA: { id: string; paperLabel: string; title: string; authors: string; year: string };
  paperB: { id: string; paperLabel: string; title: string; authors: string; year: string };
  embeddingEngine: string;
  fields: Array<{
    field: string;
    label: string;
    paperAValue: string;
    paperBValue: string;
    paperACitations: CitationLink[];
    paperBCitations: CitationLink[];
    similarityScore: number | null;
  }>;
  similarities: SemanticFinding[];
  differences: SemanticFinding[];
}

export interface ThemeRow {
  themeId: string;
  themeName: string;
  category: string;
  description?: string;
  supportingPapers?: string[];
  pageReferences?: string[];
  aliases: string[];
  cells: Array<{
    paperId: string;
    paperLabel: string;
    state: "present" | "not_found" | "unknown";
    evidenceIds: string[];
  }>;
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
  priority?: "HIGH PRIORITY" | "MODERATE PRIORITY" | "EXPLORATORY OPPORTUNITY";
  gapNature?: string;
  status: "potential_gap" | "insufficient_evidence";
  description: string;
  whyItMatters?: string;
  supportingPapers?: string[];
  pageReferences?: string[];
  supportingPassages?: GapEvidenceSnippet[];
  relatedLimitations?: string[];
  suggestedDirection?: string;
  confidenceLevel?: "High" | "Moderate" | "Low";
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

export interface GapAnalysisResponse {
  analysedCount: number;
  uploadedCount: number;
  failedCount: number;
  thresholdMaxPresent: number;
  commonThemesCount?: number;
  uniqueThemesCount?: number;
  themes: ThemeRow[];
  gaps: PotentialGapItem[];
  researchLimitations?: PotentialGapItem[];
  methodologyGaps?: PotentialGapItem[];
  futureWorkDirections: PotentialGapItem[];
  conflictingFindings?: PotentialGapItem[];
  aiGapSynthesis?: PotentialGapItem[];
  categorySummary?: Array<{ category: string; count: number }>;
  notice: string;
}

export interface SemanticSearchResult {
  chunkId: string;
  paperId: string;
  paperLabel: string;
  paperTitle: string;
  pageNumber: number;
  section: string;
  passage: string;
  score: number;
  embeddingModel: string;
}

export interface RagAnswerResponse {
  question: string;
  answer: string;
  grounded: boolean;
  embeddingModel: string;
  sources: SemanticSearchResult[];
}
