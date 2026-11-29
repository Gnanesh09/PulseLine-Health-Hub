/**
 * Groq model catalogue.
 *
 * Prices are Groq's published on-demand list prices (USD per 1M tokens) and are
 * used for cost observability. On the free tier the real bill is $0, but the
 * console still shows the "list price equivalent" so teams can plan scale.
 */
export type ModelTier = "primary" | "fast" | "reasoning" | "vision";

export type ModelInfo = {
  id: string;
  tier: ModelTier;
  inputPricePerM: number;
  outputPricePerM: number;
  json: boolean;
  vision?: boolean;
};

export const MODEL_CATALOG: ModelInfo[] = [
  { id: "openai/gpt-oss-120b", tier: "primary", inputPricePerM: 0.15, outputPricePerM: 0.6, json: true },
  {
    id: "qwen/qwen3.8-27b",
    tier: "reasoning",
    inputPricePerM: 0.29,
    outputPricePerM: 0.59,
    json: true,
    vision: true,
  },
  { id: "llama-3.3-70b-versatile", tier: "primary", inputPricePerM: 0.59, outputPricePerM: 0.79, json: true },
  { id: "qwen/qwen3-32b", tier: "reasoning", inputPricePerM: 0.29, outputPricePerM: 0.59, json: true },
  { id: "openai/gpt-oss-20b", tier: "fast", inputPricePerM: 0.075, outputPricePerM: 0.3, json: true },
  { id: "llama-3.1-8b-instant", tier: "fast", inputPricePerM: 0.05, outputPricePerM: 0.08, json: true },
  {
    id: "meta-llama/llama-4-scout-17b-16e-instruct",
    tier: "vision",
    inputPricePerM: 0.11,
    outputPricePerM: 0.34,
    json: true,
    vision: true,
  },
  {
    id: "meta-llama/llama-4-maverick-17b-128e-instruct",
    tier: "vision",
    inputPricePerM: 0.2,
    outputPricePerM: 0.6,
    json: true,
    vision: true,
  },
];

/**
 * Default text pool, in fallback order. Admins can reorder it in the console.
 * Models the Groq account cannot use are skipped at call time (see
 * `groqModels.ts`), so the pool can safely list models Groq has retired.
 */
export const DEFAULT_MODEL_POOL = [
  "openai/gpt-oss-120b",
  "qwen/qwen3.8-27b",
  "openai/gpt-oss-20b",
  "llama-3.3-70b-versatile",
  "qwen/qwen3-32b",
  "llama-3.1-8b-instant",
];

/** Models that accept images (record OCR), in fallback order. */
export const VISION_POOL = [
  "qwen/qwen3.8-27b",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "meta-llama/llama-4-maverick-17b-128e-instruct",
];

export function modelInfo(id: string): ModelInfo {
  return (
    MODEL_CATALOG.find((m) => m.id === id) ?? {
      id,
      tier: "primary",
      inputPricePerM: 0.5,
      outputPricePerM: 0.8,
      json: true,
    }
  );
}

export function costFor(model: string, inputTokens: number, outputTokens: number): number {
  const m = modelInfo(model);
  return (inputTokens * m.inputPricePerM + outputTokens * m.outputPricePerM) / 1_000_000;
}
