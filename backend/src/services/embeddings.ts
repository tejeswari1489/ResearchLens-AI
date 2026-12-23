import { config } from "../config.js";
import { isLlmConfigured } from "./llm_client.js";

type EmbedderFn = (text: string) => Promise<number[]>;

let cachedEmbedder: EmbedderFn | null = null;
let embedderMode: "sentence-transformers" | "tfidf-fallback" = "tfidf-fallback";

/**
 * Deterministic local TF-hashed embedding fallback (384-d) when HuggingFace model download is unavailable.
 */
function localHashedEmbedding(text: string, dims = 384): number[] {
  const vec = new Float64Array(dims);
  const tokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    // Unigrams + bigrams for better semantic overlap
    const grams = i + 1 < tokens.length ? [tok, `${tok}_${tokens[i + 1]}`] : [tok];
    for (const g of grams) {
      let h = 2166136261;
      for (let c = 0; c < g.length; c++) {
        h ^= g.charCodeAt(c);
        h = Math.imul(h, 16777619);
      }
      const idx = Math.abs(h) % dims;
      vec[idx] += 1;
    }
  }

  let norm = 0;
  for (let i = 0; i < dims; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  return Array.from(vec, (v) => v / norm);
}

async function getEmbedder(): Promise<EmbedderFn> {
  if (cachedEmbedder) return cachedEmbedder;

  try {
    const { pipeline } = await import("@huggingface/transformers");
    const extractor = await pipeline("feature-extraction", config.embeddingModel);
    embedderMode = "sentence-transformers";
    cachedEmbedder = async (text: string) => {
      const output = await extractor(text.slice(0, 1000), {
        pooling: "mean",
        normalize: true,
      });
      return Array.from(output.data as Float32Array);
    };
    return cachedEmbedder;
  } catch {
    embedderMode = "tfidf-fallback";
    cachedEmbedder = async (text: string) => localHashedEmbedding(text);
    return cachedEmbedder;
  }
}

export async function embedText(text: string): Promise<number[]> {
  const fn = await getEmbedder();
  return fn(text);
}

export function getEmbeddingEngineLabel(): string {
  return embedderMode === "sentence-transformers"
    ? `${config.embeddingModel} (local)`
    : "Local hashed n-gram cosine similarity (offline fallback)";
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : Math.max(0, Math.min(1, dot / denom));
}

export interface BatchEmbeddingResult {
  vectors: number[][];
  modelUsed: string;
}

/**
 * Generates embeddings via Gemini batchEmbedContents API when LLM_API_KEY is configured,
 * with batching, retry/backoff, and automatic fallback to local embeddings when unavailable.
 */
export async function embedTextsBatch(
  texts: string[],
  preferGemini = true
): Promise<BatchEmbeddingResult> {
  if (texts.length === 0) {
    return { vectors: [], modelUsed: "none" };
  }

  if (preferGemini && isLlmConfigured()) {
    const model = config.geminiEmbeddingModel || "gemini-embedding-001";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:batchEmbedContents?key=${encodeURIComponent(config.llmApiKey)}`;

    const batchSize = 50;
    const allVectors: number[][] = [];
    let geminiOk = true;

    for (let i = 0; i < texts.length; i += batchSize) {
      const slice = texts.slice(i, i + batchSize);
      const requests = slice.map((t) => ({
        model: `models/${model}`,
        content: { parts: [{ text: t.slice(0, 4000) }] },
      }));

      let success = false;
      for (let attempt = 1; attempt <= 2; attempt++) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 30000);
        try {
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ requests }),
            signal: controller.signal,
          });
          if (!res.ok) {
            if ((res.status === 429 || res.status === 503) && attempt < 2) {
              clearTimeout(timeout);
              await new Promise((r) => setTimeout(r, 1200));
              continue;
            }
            break;
          }
          const data = (await res.json()) as {
            embeddings?: Array<{ values?: number[] }>;
          };
          if (data.embeddings && data.embeddings.length === slice.length) {
            for (const emb of data.embeddings) {
              allVectors.push(emb.values ?? []);
            }
            success = true;
            break;
          }
          break;
        } catch {
          if (attempt < 2) {
            clearTimeout(timeout);
            await new Promise((r) => setTimeout(r, 800));
            continue;
          }
        } finally {
          clearTimeout(timeout);
        }
      }

      if (!success) {
        geminiOk = false;
        break;
      }
    }

    if (geminiOk && allVectors.length === texts.length) {
      return { vectors: allVectors, modelUsed: model };
    }
  }

  // Fallback to local embeddings
  const localVectors: number[][] = [];
  for (const t of texts) {
    localVectors.push(await embedText(t));
  }
  return { vectors: localVectors, modelUsed: getEmbeddingEngineLabel() };
}
