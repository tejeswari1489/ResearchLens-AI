import fs from "node:fs";
import crypto from "node:crypto";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { config } from "../config.js";

export interface PageText {
  pageNumber: number;
  rawText: string;
  normalizedText: string;
  charCount: number;
}

export interface PaperChunkInput {
  id: string;
  pageNumber: number;
  section: string;
  text: string;
}

export interface ParsedPdfResult {
  pageCount: number;
  pages: PageText[];
  chunks: PaperChunkInput[];
  isScannedLikely: boolean;
  warnings: string[];
}

const SECTION_HEADING_PATTERNS: Array<{ pattern: RegExp; section: string }> = [
  { pattern: /^abstract\b/i, section: "Abstract" },
  { pattern: /^(\d+\.?\s*)?(introduction|background|overview)\b/i, section: "Introduction" },
  { pattern: /^(\d+\.?\s*)?(related\s+work|literature\s+review)\b/i, section: "Related Work" },
  {
    pattern:
      /^(\d+\.?\s*)?(methodology|methods?|materials\s+and\s+methods|proposed\s+(approach|method|framework|system)|approach|architecture)\b/i,
    section: "Methodology",
  },
  {
    pattern: /^(\d+\.?\s*)?(experiments?|experimental\s+setup|evaluation|implementation)\b/i,
    section: "Experiments",
  },
  {
    pattern: /^(\d+\.?\s*)?(results?|findings|experimental\s+results|results\s+and\s+discussion)\b/i,
    section: "Results",
  },
  { pattern: /^(\d+\.?\s*)?(discussion|analysis)\b/i, section: "Discussion" },
  { pattern: /^(\d+\.?\s*)?(limitations?|threats\s+to\s+validity)\b/i, section: "Limitations" },
  {
    pattern: /^(\d+\.?\s*)?(conclusions?|conclusion\s+and\s+future\s+work|summary)\b/i,
    section: "Conclusion",
  },
  { pattern: /^(\d+\.?\s*)?(future\s+work|future\s+directions)\b/i, section: "Future Work" },
  { pattern: /^(\d+\.?\s*)?(references|bibliography)\b/i, section: "References" },
];

export function normalizePdfText(text: string): string {
  return text
    .replace(/\uFB00/g, "ff")
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .replace(/\uFB03/g, "ffi")
    .replace(/\uFB04/g, "ffl")
    .replace(/\u00AD/g, "")
    .replace(/-\s*\r?\n\s*/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function detectHeading(line: string): string | null {
  const trimmed = line.trim();
  if (trimmed.length < 3 || trimmed.length > 90) return null;
  for (const { pattern, section } of SECTION_HEADING_PATTERNS) {
    if (pattern.test(trimmed)) {
      return section;
    }
  }
  return null;
}

interface TextItemLike {
  str: string;
  transform: number[];
  width?: number;
}

/**
 * Reconstructs reading order for single- and two-column academic PDFs.
 * Splits items into left/right columns when a clear vertical gutter exists near page center.
 */
function reconstructPageReadingOrder(items: TextItemLike[], pageWidth: number): string {
  const cleanItems = items.filter((it) => it.str && it.str.trim().length > 0 && Array.isArray(it.transform));
  if (cleanItems.length === 0) return "";

  const midX = pageWidth / 2;
  const leftItems: TextItemLike[] = [];
  const rightItems: TextItemLike[] = [];
  const spanningItems: TextItemLike[] = [];

  for (const item of cleanItems) {
    const x = item.transform[4] ?? 0;
    const w = item.width ?? 0;
    const endX = x + w;
    if (x < midX - 20 && endX > midX + 20) {
      spanningItems.push(item);
    } else if (x < midX) {
      leftItems.push(item);
    } else {
      rightItems.push(item);
    }
  }

  const isTwoColumn =
    leftItems.length >= 15 &&
    rightItems.length >= 15 &&
    leftItems.length / cleanItems.length > 0.2 &&
    rightItems.length / cleanItems.length > 0.2;

  const sortToLines = (group: TextItemLike[]): string[] => {
    const sorted = [...group].sort((a, b) => {
      const yDiff = (b.transform[5] ?? 0) - (a.transform[5] ?? 0);
      if (Math.abs(yDiff) > 4) return yDiff;
      return (a.transform[4] ?? 0) - (b.transform[4] ?? 0);
    });

    const lines: string[] = [];
    let currentLine: string[] = [];
    let lastY: number | null = null;

    for (const it of sorted) {
      const y = it.transform[5] ?? 0;
      if (lastY !== null && Math.abs(y - lastY) > 5) {
        lines.push(currentLine.join(" ").replace(/\s+/g, " ").trim());
        currentLine = [];
      }
      currentLine.push(it.str);
      lastY = y;
    }
    if (currentLine.length > 0) {
      lines.push(currentLine.join(" ").replace(/\s+/g, " ").trim());
    }
    return lines.filter(Boolean);
  };

  if (!isTwoColumn) {
    return sortToLines(cleanItems).join("\n");
  }

  const topSpanning = spanningItems.filter((it) => (it.transform[5] ?? 0) > 550);
  const bottomSpanning = spanningItems.filter((it) => (it.transform[5] ?? 0) <= 550);

  return [
    ...sortToLines(topSpanning),
    ...sortToLines(leftItems),
    ...sortToLines(rightItems),
    ...sortToLines(bottomSpanning),
  ]
    .filter(Boolean)
    .join("\n");
}

export async function parsePdfFile(
  filePath: string,
  paperId: string,
  maxPages: number
): Promise<ParsedPdfResult> {
  const bytes = new Uint8Array(fs.readFileSync(filePath));
  const loadingTask = pdfjsLib.getDocument({
    data: bytes,
    useSystemFonts: true,
    verbosity: 0,
  });

  const doc = await loadingTask.promise;
  const pageCount = doc.numPages;
  const warnings: string[] = [];

  if (pageCount > maxPages) {
    throw new Error(
      `PDF has ${pageCount} pages, which exceeds the configured limit of ${maxPages} pages.`
    );
  }

  const pages: PageText[] = [];
  const chunks: PaperChunkInput[] = [];
  let currentSection = "Header / Abstract";
  let totalChars = 0;
  let lowTextPages = 0;

  for (let p = 1; p <= pageCount; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();
    const rawText = reconstructPageReadingOrder(
      textContent.items as TextItemLike[],
      viewport.width
    );
    const normalizedText = normalizePdfText(rawText);
    const charCount = normalizedText.length;
    totalChars += charCount;
    if (charCount < 60) lowTextPages++;

    pages.push({
      pageNumber: p,
      rawText,
      normalizedText,
      charCount,
    });

    // Split page into overlapping section-aware chunks
    const lines = normalizedText.split("\n");
    let buffer: string[] = [];
    let bufferSection = currentSection;
    const maxLen = config.chunkSize;
    const overlapLen = config.chunkOverlap;

    const flushChunk = (keepOverlap: boolean) => {
      const text = buffer.join("\n").trim();
      if (text.length > 0) {
        chunks.push({
          id: crypto.randomUUID(),
          pageNumber: p,
          section: bufferSection,
          text,
        });
      }
      if (keepOverlap && overlapLen > 0 && text.length > overlapLen) {
        const tail = text.slice(-overlapLen);
        buffer = [tail];
      } else {
        buffer = [];
      }
    };

    for (const line of lines) {
      const heading = detectHeading(line);
      if (heading) {
        flushChunk(false);
        currentSection = heading;
        bufferSection = heading;
      }
      buffer.push(line);
      if (buffer.join("\n").length >= maxLen) {
        flushChunk(true);
      }
    }
    flushChunk(false);
  }

  const isScannedLikely = totalChars < 150 || (pageCount >= 2 && lowTextPages === pageCount);
  if (isScannedLikely) {
    warnings.push(
      "Scanned or image-only PDF detected (minimal extractable text). OCR is not enabled; this paper cannot be reliably analysed."
    );
  }

  return {
    pageCount,
    pages,
    chunks,
    isScannedLikely,
    warnings,
  };
}
