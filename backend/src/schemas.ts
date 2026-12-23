import { z } from "zod";

export const EvidenceCitationSchema = z.object({
  field: z.string(),
  page_number: z.number().int().min(1),
  section: z.string().default("Body"),
  quote: z.string().min(8),
});

export const ExtractedPaperSchema = z.object({
  title: z.string().default("Not specified in the paper"),
  authors: z.string().default("Not specified in the paper"),
  year: z.string().default("Not specified in the paper"),
  abstract: z.string().default("Not specified in the paper"),
  objective: z.string().default("Not specified in the paper"),
  problem_statement: z.string().default("Not specified in the paper"),
  research_approach: z.string().default("Not specified in the paper"),
  methodology: z.string().default("Not specified in the paper"),
  algorithms_models: z.string().default("Not specified in the paper"),
  datasets: z.string().default("Not specified in the paper"),
  experimental_setup: z.string().default("Not specified in the paper"),
  metrics: z.string().default("Not specified in the paper"),
  results: z.string().default("Not specified in the paper"),
  conclusion: z.string().default("Not specified in the paper"),
  limitations: z.string().default("Not specified in the paper"),
  future_work: z.string().default("Not specified in the paper"),
  references_summary: z.string().default("Not specified in the paper"),
  themes: z
    .array(
      z.object({
        name: z.string(),
        category: z.enum([
          "methods",
          "data_types",
          "application_settings",
          "metrics",
          "deployment",
          "other",
        ]),
        quote: z.string().optional(),
        page_number: z.number().int().min(1).optional(),
      })
    )
    .default([]),
  evidence_citations: z.array(EvidenceCitationSchema).default([]),
});

export type ExtractedPaperData = z.infer<typeof ExtractedPaperSchema>;

export const EXTRACTABLE_FIELDS = [
  "abstract",
  "objective",
  "problem_statement",
  "research_approach",
  "methodology",
  "algorithms_models",
  "datasets",
  "experimental_setup",
  "metrics",
  "results",
  "conclusion",
  "limitations",
  "future_work",
  "references_summary",
] as const;

export type ExtractableField = (typeof EXTRACTABLE_FIELDS)[number];
