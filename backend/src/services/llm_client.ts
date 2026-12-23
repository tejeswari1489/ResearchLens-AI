import { config } from "../config.js";

export interface TokenUsage {
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
}

export interface LlmResult {
  ok: boolean;
  text?: string;
  error?: string;
  tokenUsage?: TokenUsage;
}

export function isLlmConfigured(): boolean {
  return config.llmApiKey.length > 0;
}

/**
 * Single-provider LLM client (Gemini REST API).
 * Reads LLM_API_KEY and LLM_MODEL from environment config.
 * Includes safe retry with backoff on transient 429/503/network errors and tracks token usage.
 */
export async function generateContent(
  systemInstruction: string,
  userPrompt: string,
  options: { jsonMode?: boolean; temperature?: number; timeoutMs?: number } = {}
): Promise<LlmResult> {
  if (!isLlmConfigured()) {
    return {
      ok: false,
      error: "LLM_API_KEY is not configured. AI extraction and synthesis are unavailable.",
    };
  }

  const model = config.llmModel || "gemini-3.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(config.llmApiKey)}`;

  const body: Record<string, unknown> = {
    system_instruction: {
      parts: [{ text: systemInstruction }],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: userPrompt }],
      },
    ],
    generationConfig: {
      temperature: options.temperature ?? 0.1,
      ...(options.jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 60000);

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        const isTransient = res.status === 429 || res.status === 503 || res.status === 502;
        if (isTransient && attempt < maxAttempts) {
          clearTimeout(timeout);
          await new Promise((r) => setTimeout(r, 1200 * attempt));
          continue;
        }
        return {
          ok: false,
          error: `Gemini API error (${res.status}): ${errText.slice(0, 300)}`,
        };
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          totalTokenCount?: number;
        };
      };

      const text =
        data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? "")
          .join("")
          .trim() ?? "";

      if (!text) {
        return { ok: false, error: "Empty response from Gemini API." };
      }

      const tokenUsage: TokenUsage | undefined = data.usageMetadata
        ? {
            promptTokens: data.usageMetadata.promptTokenCount ?? 0,
            candidatesTokens: data.usageMetadata.candidatesTokenCount ?? 0,
            totalTokens: data.usageMetadata.totalTokenCount ?? 0,
          }
        : undefined;

      return { ok: true, text, tokenUsage };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt < maxAttempts) {
        clearTimeout(timeout);
        await new Promise((r) => setTimeout(r, 1000 * attempt));
        continue;
      }
      return {
        ok: false,
        error: msg.includes("abort")
          ? "Gemini API request timed out."
          : `Gemini API request failed: ${msg}`,
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  return { ok: false, error: "Gemini API request failed after retries." };
}
