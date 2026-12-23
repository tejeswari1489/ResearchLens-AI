import { normalizePdfText } from "./pdf.js";

export interface PageLookup {
  pageNumber: number;
  normalizedText: string;
}

export interface ChunkLookup {
  id: string;
  pageNumber: number;
  section: string;
  text: string;
}

export interface VerifiedPassage {
  verified: boolean;
  passage: string;
  pageNumber: number;
  section: string;
  chunkId: string | null;
  reason?: string;
}

function canonicalizeForMatch(text: string): string {
  return normalizePdfText(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.%/-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractNumbers(text: string): string[] {
  return (text.match(/\d+(?:\.\d+)?%?/g) ?? []).sort();
}

function numbersAgree(a: string, b: string): boolean {
  const numsA = extractNumbers(a);
  const numsB = extractNumbers(b);
  if (numsA.length === 0 && numsB.length === 0) return true;
  if (numsA.length !== numsB.length) return false;
  return numsA.every((val, idx) => val === numsB[idx]);
}

function findMatchingChunk(
  chunks: ChunkLookup[],
  pageNumber: number,
  passage: string
): ChunkLookup | null {
  const pageChunks = chunks.filter((c) => c.pageNumber === pageNumber);
  if (pageChunks.length === 0) return null;

  const target = canonicalizeForMatch(passage).slice(0, 60);
  for (const ch of pageChunks) {
    if (canonicalizeForMatch(ch.text).includes(target)) {
      return ch;
    }
  }
  return pageChunks[0];
}

/**
 * Verifies in code that a quoted passage actually exists on the cited page.
 * Returns the stored source text from the PDF, never the LLM's paraphrased version.
 */
export function verifyPassageOnPage(
  quote: string,
  citedPage: number,
  pages: PageLookup[],
  chunks: ChunkLookup[]
): VerifiedPassage {
  const page = pages.find((p) => p.pageNumber === citedPage);
  if (!page || !page.normalizedText) {
    return {
      verified: false,
      passage: "",
      pageNumber: citedPage,
      section: "Unknown",
      chunkId: null,
      reason: `Cited page ${citedPage} has no extractable text.`,
    };
  }

  const cleanQuote = normalizePdfText(quote);
  if (cleanQuote.length < 8) {
    return {
      verified: false,
      passage: "",
      pageNumber: citedPage,
      section: "Unknown",
      chunkId: null,
      reason: "Quote too short to verify.",
    };
  }

  const pageNorm = page.normalizedText;
  const canonPage = canonicalizeForMatch(pageNorm);
  const canonQuote = canonicalizeForMatch(cleanQuote);

  // 1. Direct canonical substring match on the cited page
  const idx = canonPage.indexOf(canonQuote);
  if (idx !== -1) {
    const matchedSource = extractCorrespondingSourceSlice(pageNorm, cleanQuote);
    const chunk = findMatchingChunk(chunks, citedPage, matchedSource);
    return {
      verified: true,
      passage: matchedSource,
      pageNumber: citedPage,
      section: chunk?.section ?? "Body",
      chunkId: chunk?.id ?? null,
    };
  }

  // 2. Sentence-level fuzzy token overlap match (only if all numbers agree)
  const sentences = pageNorm
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);

  const quoteTokens = new Set(
    canonQuote
      .split(" ")
      .filter((t) => t.length > 2)
  );

  if (quoteTokens.size >= 3) {
    let bestSentence = "";
    let bestScore = 0;

    for (let i = 0; i < sentences.length; i++) {
      // Check single sentence and 2-sentence window
      const candidates = [sentences[i]];
      if (i + 1 < sentences.length) {
        candidates.push(`${sentences[i]} ${sentences[i + 1]}`);
      }

      for (const cand of candidates) {
        const candCanon = canonicalizeForMatch(cand);
        const candTokens = new Set(candCanon.split(" ").filter((t) => t.length > 2));
        let overlap = 0;
        for (const t of quoteTokens) {
          if (candTokens.has(t)) overlap++;
        }
        const recall = overlap / quoteTokens.size;
        if (recall > bestScore) {
          bestScore = recall;
          bestSentence = cand;
        }
      }
    }

    if (bestScore >= 0.78 && numbersAgree(cleanQuote, bestSentence)) {
      const chunk = findMatchingChunk(chunks, citedPage, bestSentence);
      return {
        verified: true,
        passage: bestSentence,
        pageNumber: citedPage,
        section: chunk?.section ?? "Body",
        chunkId: chunk?.id ?? null,
      };
    }
  }

  return {
    verified: false,
    passage: "",
    pageNumber: citedPage,
    section: "Unknown",
    chunkId: null,
    reason: "Unverified: no supporting passage found on cited page.",
  };
}

function extractCorrespondingSourceSlice(pageText: string, cleanQuote: string): string {
  const sentences = pageText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const canonQuote = canonicalizeForMatch(cleanQuote);
  for (let i = 0; i < sentences.length; i++) {
    if (canonicalizeForMatch(sentences[i]).includes(canonQuote)) {
      return sentences[i];
    }
    if (i + 1 < sentences.length) {
      const pair = `${sentences[i]} ${sentences[i + 1]}`;
      if (canonicalizeForMatch(pair).includes(canonQuote)) {
        return pair;
      }
    }
  }
  return cleanQuote;
}
