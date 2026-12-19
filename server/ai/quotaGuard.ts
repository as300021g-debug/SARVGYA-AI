// ============================================================================
// SARVAGYA AI — SHARED MODEL QUOTA & COOLDOWN GUARD
// Verified live Google Gemini model IDs + strict key/config hygiene
// ============================================================================

const cooldownMap = new Map<string, number>();
let searchToolCooldownUntil = 0;
let mapsToolCooldownUntil = 0;

export const QUOTA_COOLDOWN_MS = 15 * 60_000;
export const TRANSIENT_COOLDOWN_MS = 90_000;
export const WORKHORSE_MAX_COOLDOWN_MS = 3_000;
export const SEARCH_TOOL_COOLDOWN_MS = 5 * 60_000;
export const MAPS_TOOL_COOLDOWN_MS = 5 * 60_000;

const degradedModelMap = new Map<string, number>();
const cooldownReasonMap = new Map<string, { message: string; status: number; recordedAt: number }>();
export const DEGRADED_MODEL_SHIFT_MS = 120_000;

export const PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen";
export const SECONDARY_WORKHORSE_GEMINI_MODEL = "gemini-3-flash-preview";
export const FAST_LIVE_FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const LIVE_WORKHORSE_GEMINI_MODEL = FAST_LIVE_FALLBACK_GEMINI_MODEL;
export const SECONDARY_GEMINI_MODEL = "gemini-3.1-pro-preview";

export const LIVE_FLASH_LITE_POOL = [
  FAST_LIVE_FALLBACK_GEMINI_MODEL,
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
  "gemini-3.1-flash-lite-preview",
] as const;

export const VERIFIED_GEMINI_TEXT_MODELS = [
  PRIMARY_GEMINI_MODEL,
  "gemini-4-neon",
  "gemini-4-carbon",
  "gemini-flash-lite-latest",
  SECONDARY_WORKHORSE_GEMINI_MODEL,
  FAST_LIVE_FALLBACK_GEMINI_MODEL,
  "gemini-3.1-flash-lite",
  SECONDARY_GEMINI_MODEL,
  "gemini-flash-latest",
  "gemini-pro-latest",
  "gemini-3.5-flash",
  "gemini-3.8-flash",
  "gemini-3.1-flash-lite-preview",
  "gemma-4-31b-it",
  "gemma-4-26b-a4b-it",
] as const;

export const VERIFIED_GEMINI_TTS_MODELS = [
  "gemini-3.8-flash-lite-tts",
  "gemini-3.8-flash-tts",
  "gemini-2.5-flash-preview-tts",
  "gemini-3.1-flash-tts-preview",
  "gemini-2.5-pro-preview-tts",
] as const;

export const VERIFIED_GEMINI_IMAGE_MODELS = [
  "gemini-nano-banana-2.1",
  "gemini-nano-banana-3",
  "gemini-3.1-flash-lite-image",
  "gemini-3.1-flash-image",
  "gemini-3.1-flash-image-preview",
  "gemini-2.5-flash-image",
  "gemini-3-pro-image",
  "gemini-3-pro-image-preview",
] as const;

export const ALLOWED_IMAGE_ASPECT_RATIOS = [
  "1:1",
  "16:9",
  "9:16",
  "4:3",
  "3:4",
  "3:2",
  "2:3",
  "21:9",
  "1:4",
  "4:1",
  "1:8",
  "8:1",
] as const;

const IMAGE_SIZE_CAPABLE_MODELS = new Set<string>([
  "gemini-nano-banana-3",
  "gemini-3-pro-image",
  "gemini-3-pro-image-preview",
]);

export function sanitizeImageAspectRatio(aspectRatio?: string): string {
  const clean = String(aspectRatio || "").trim();
  return (ALLOWED_IMAGE_ASPECT_RATIOS as readonly string[]).includes(clean) ? clean : "1:1";
}

export function buildImageGenerationConfig(
  model: string,
  aspectRatio?: string,
  imageSize?: string
): Record<string, any> {
  const resolvedAspectRatio = sanitizeImageAspectRatio(aspectRatio);
  const upperSize = String(imageSize || "").trim().toUpperCase();
  const supportsSize = IMAGE_SIZE_CAPABLE_MODELS.has(String(model || "").trim());
  const allowedSizes = String(model || "").trim() === "gemini-nano-banana-3"
    ? ["1K", "2K", "4K", "8K"]
    : ["1K", "2K", "4K"];
  const imageConfig: Record<string, any> = {
    aspectRatio: resolvedAspectRatio,
  };
  if (supportsSize && allowedSizes.includes(upperSize)) {
    imageConfig.imageSize = upperSize;
  }
  return {
    responseModalities: ["IMAGE", "TEXT"],
    imageConfig,
  };
}

export function extractGeneratedImagePart(
  response: any
): { base64: string; mimeType: string } | null {
  const parts = response?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  for (const part of parts) {
    if (part?.thought === true) continue;
    if (part?.inlineData?.data) {
      return {
        base64: String(part.inlineData.data),
        mimeType: String(part.inlineData.mimeType || "image/png"),
      };
    }
  }
  return null;
}

export function extractErrorHttpStatus(err: any, fallbackStatus: number = 503): number {
  const explicit = Number(err?.status || err?.statusCode || err?.httpStatus);
  if (Number.isFinite(explicit) && explicit >= 400 && explicit < 600) {
    return explicit;
  }
  if (isQuotaOrRateLimitError(err)) return 429;
  const msg = String(err?.message || err || "").toLowerCase();
  if (msg.includes("403") || msg.includes("permission_denied") || msg.includes("forbidden")) return 403;
  if (msg.includes("404") || msg.includes("not_found")) return 404;
  if (msg.includes("400") || msg.includes("invalid_argument")) return 400;
  return fallbackStatus;
}

export function formatFriendlyGeminiError(err: any, fallback: string = "Gemini request failed."): string {
  const raw = String(err?.message || err || "").trim();
  if (!raw) return fallback;

  let extracted = raw;
  const parseJsonMessage = (candidate: string): string | null => {
    try {
      const parsed = JSON.parse(candidate);
      if (typeof parsed?.error?.message === "string") {
        return parseJsonMessage(parsed.error.message) ?? parsed.error.message;
      }
      if (typeof parsed?.message === "string") {
        return parseJsonMessage(parsed.message) ?? parsed.message;
      }
    } catch {
      return null;
    }
    return null;
  };

  if (raw.startsWith("{")) {
    extracted = parseJsonMessage(raw) ?? raw;
  }

  // Strip verbose multi-line quota violation bullet blocks while keeping the core guidance
  const firstSentence = extracted.split(/\n\*\s+Quota exceeded/i)[0].trim();
  if (isQuotaOrRateLimitError(err) || firstSentence.toLowerCase().includes("exceeded your current quota")) {
    const modelMatch = extracted.match(/model:\s*([a-z0-9.\-_]+)/i);
    const modelHint = modelMatch?.[1] ? ` for ${modelMatch[1]}` : "";
    if (extracted.includes("limit: 0")) {
      return `Google Gemini quota is 0${modelHint} on the current Free-Tier API key (HTTP 429). Enable billing on your Google AI Studio project to unlock this model.`;
    }
    return `Google Gemini rate limit reached${modelHint} (HTTP 429). Please wait a moment and retry, or check your Google AI Studio billing plan.`;
  }

  return firstSentence || fallback;
}

export const VERIFIED_GEMINI_VIDEO_MODELS = [
  "gemini-omni-1.2-flash",
] as const;

export const VERIFIED_GEMINI_MUSIC_MODELS = [
  "lyria-3-clip-preview",
  "lyria-3-pro-preview",
] as const;

export const VERIFIED_GEMINI_LIVE_AUDIO_MODELS = [
  "gemini-4-live",
  "gemini-4-live-translate",
  "gemini-3.8-live",
  "gemini-3.8-live-extended-thinking",
] as const;

export const VERIFIED_GEMINI_TRANSCRIBE_MODELS = [
  "gemini-3.5-transcribe",
  "gemini-3.5-transcribe-live",
  PRIMARY_GEMINI_MODEL,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
] as const;

import {
  type ApiKeyValidationResult,
  detectPlaceholderValue,
  validateApiKeyValue,
} from "../../src/lib/envConfigUtils.ts";

const ENV_VAR_BY_PROVIDER: Record<"gemini" | "openai" | "anthropic" | "deepseek", string> = {
  gemini: "GEMINI_API_KEY",
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
};

export function getApiKeyValidation(
  rawKey: string | undefined,
  provider: "gemini" | "openai" | "anthropic" | "deepseek"
): ApiKeyValidationResult {
  return validateApiKeyValue(rawKey, {
    envVarName: ENV_VAR_BY_PROVIDER[provider],
    provider,
  });
}

export function getSanitizedGeminiApiKey(rawKey: string | undefined = process.env.GEMINI_API_KEY): string {
  const res = getApiKeyValidation(rawKey, "gemini");
  return res.valid ? String(rawKey || "").trim() : "";
}

export function isLikelyValidApiKey(
  rawKey: string | undefined,
  provider: "gemini" | "openai" | "anthropic" | "deepseek"
): boolean {
  return getApiKeyValidation(rawKey, provider).valid;
}

/**
 * Only falls back to default OpenAI model for unset/placeholder env strings.
 * Preserves explicit model IDs (e.g. gpt-4o) without silently rewriting them.
 */
export function sanitizeOpenAIModel(rawModel?: string): string {
  const trimmed = (rawModel || "").trim();
  if (!trimmed || detectPlaceholderValue(trimmed, "OPENAI_MODEL").isPlaceholder) {
    return "gpt-4o";
  }
  return trimmed;
}

export function sanitizeAnthropicModel(rawModel?: string): string {
  const trimmed = (rawModel || "").trim();
  if (!trimmed || detectPlaceholderValue(trimmed, "ANTHROPIC_MODEL").isPlaceholder) {
    return "claude-sonnet-4-20250514";
  }
  return trimmed;
}

export function sanitizeDeepSeekModel(rawModel?: string): string {
  const trimmed = (rawModel || "").trim();
  if (!trimmed || detectPlaceholderValue(trimmed, "DEEPSEEK_MODEL").isPlaceholder) {
    return "deepseek-chat";
  }
  return trimmed;
}

export function isQuotaOrRateLimitError(err: any): boolean {
  if (!err) return false;
  const msg = String(err?.message || err?.status || err?.code || err).toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("resource_exhausted") ||
    msg.includes("too many requests") ||
    msg.includes("quota") ||
    msg.includes("rate limit") ||
    msg.includes("rate_limit")
  );
}

export function isZeroQuotaError(err: any): boolean {
  if (!err) return false;
  const msg = String(err?.message || err || "").toLowerCase();
  return (
    msg.includes("limit: 0") ||
    msg.includes("limit:0") ||
    msg.includes("no longer available to new users") ||
    msg.includes("not available on free tier")
  );
}

export function isLiveFlashLiteModel(model?: string): boolean {
  return Boolean(model && (LIVE_FLASH_LITE_POOL as readonly string[]).includes(model));
}

export function isTimeoutOrUnavailableError(err: any): boolean {
  if (!err) return false;
  const msg = String(err?.message || err?.status || err?.code || err).toLowerCase();
  return (
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("call_timeout") ||
    msg.includes("stream_timeout") ||
    msg.includes("generation_timeout") ||
    msg.includes("search_timeout") ||
    msg.includes("pillar_timeout") ||
    msg.includes("404") ||
    msg.includes("403") ||
    msg.includes("400") ||
    msg.includes("503") ||
    msg.includes("permission") ||
    msg.includes("forbidden") ||
    msg.includes("interaction") ||
    msg.includes("not_found") ||
    msg.includes("not found") ||
    msg.includes("unavailable") ||
    msg.includes("aborted") ||
    msg.includes("etimedout") ||
    msg.includes("econnreset")
  );
}

export function isPermanentModelUnavailableError(err: any): boolean {
  if (!err) return false;
  const msg = String(err?.message || err?.status || err?.code || err).toLowerCase();
  return (
    msg.includes("404") ||
    msg.includes("not_found") ||
    msg.includes("not found") ||
    msg.includes("403") ||
    msg.includes("permission_denied") ||
    msg.includes("permission") ||
    msg.includes("forbidden") ||
    msg.includes("not supported for generatecontent")
  );
}

export function isNativeSearchToolAvailable(): boolean {
  if (!searchToolCooldownUntil) return true;
  if (Date.now() >= searchToolCooldownUntil) {
    searchToolCooldownUntil = 0;
    return true;
  }
  return false;
}

export function markNativeSearchToolUnavailable(
  durationMs?: number,
  err?: any
): void {
  const effectiveMs =
    durationMs ?? (isZeroQuotaError(err) ? QUOTA_COOLDOWN_MS : SEARCH_TOOL_COOLDOWN_MS);
  searchToolCooldownUntil = Date.now() + effectiveMs;
}

export function clearNativeSearchToolCooldown(): void {
  searchToolCooldownUntil = 0;
}

export function isNativeMapsToolAvailable(): boolean {
  if (!mapsToolCooldownUntil) return true;
  if (Date.now() >= mapsToolCooldownUntil) {
    mapsToolCooldownUntil = 0;
    return true;
  }
  return false;
}

export function markNativeMapsToolUnavailable(durationMs: number = MAPS_TOOL_COOLDOWN_MS): void {
  mapsToolCooldownUntil = Date.now() + durationMs;
}

export function clearNativeMapsToolCooldown(): void {
  mapsToolCooldownUntil = 0;
}

export function isSearchToolFallbackError(err: any): boolean {
  if (!err) return false;
  const msg = String(err?.message || err?.status || err?.code || err).toLowerCase();
  return (
    isQuotaOrRateLimitError(err) ||
    msg.includes("google_search") ||
    msg.includes("search grounding") ||
    msg.includes("grounding") ||
    msg.includes("search_timeout") ||
    msg.includes("stream_timeout") ||
    msg.includes("call_timeout") ||
    msg.includes("generation_timeout") ||
    msg.includes("timed out") ||
    msg.includes("503") ||
    msg.includes("unavailable") ||
    msg.includes("400") ||
    msg.includes("invalid_argument") ||
    msg.includes("not supported")
  );
}

export function isMapsToolFallbackError(err: any): boolean {
  if (!err) return false;
  const msg = String(err?.message || err?.status || err?.code || err).toLowerCase();
  return (
    isQuotaOrRateLimitError(err) ||
    msg.includes("google_maps") ||
    msg.includes("maps grounding") ||
    msg.includes("grounding") ||
    msg.includes("503") ||
    msg.includes("unavailable") ||
    msg.includes("400") ||
    msg.includes("invalid_argument") ||
    msg.includes("not supported") ||
    msg.includes("maps_ground_timeout")
  );
}

export function shouldCooldownModel(err: any): boolean {
  return isQuotaOrRateLimitError(err) || isTimeoutOrUnavailableError(err);
}

export function getCooldownDurationMs(err: any, model?: string): number {
  if (model === PRIMARY_GEMINI_MODEL || model === SECONDARY_WORKHORSE_GEMINI_MODEL) {
    return WORKHORSE_MAX_COOLDOWN_MS;
  }
  return isQuotaOrRateLimitError(err) ? QUOTA_COOLDOWN_MS : TRANSIENT_COOLDOWN_MS;
}

export function getEffectiveCooldownDurationMs(err: any, model?: string): number {
  if (isZeroQuotaError(err)) {
    return QUOTA_COOLDOWN_MS;
  }
  if (isLiveFlashLiteModel(model)) {
    return isPermanentModelUnavailableError(err) ? QUOTA_COOLDOWN_MS : WORKHORSE_MAX_COOLDOWN_MS;
  }
  if (
    model === PRIMARY_GEMINI_MODEL ||
    model === SECONDARY_WORKHORSE_GEMINI_MODEL
  ) {
    return WORKHORSE_MAX_COOLDOWN_MS;
  }
  if (isQuotaOrRateLimitError(err) || isPermanentModelUnavailableError(err)) {
    return QUOTA_COOLDOWN_MS;
  }
  return TRANSIENT_COOLDOWN_MS;
}

export function getModelTimeoutMs(model: string, requestedMs?: number): number {
  if (model === PRIMARY_GEMINI_MODEL || model === SECONDARY_WORKHORSE_GEMINI_MODEL) {
    return Math.max(requestedMs ?? 18_000, 15_000);
  }
  if (
    model === FAST_LIVE_FALLBACK_GEMINI_MODEL ||
    isLiveFlashLiteModel(model) ||
    model === SECONDARY_GEMINI_MODEL ||
    model.startsWith("gemini-2.5-") ||
    model.startsWith("gemini-3-") ||
    model.startsWith("gemini-3.1-") ||
    model.startsWith("gemini-4-")
  ) {
    return Math.max(requestedMs ?? 24_000, 18_000);
  }
  return Math.max(requestedMs ?? 18_000, 15_000);
}

export function getNativeToolTimeoutMs(model: string): number {
  if (model === PRIMARY_GEMINI_MODEL || model === SECONDARY_WORKHORSE_GEMINI_MODEL) {
    return 10_000;
  }
  return 12_000;
}

export function sanitizeErrorReason(err: any): string {
  if (isQuotaOrRateLimitError(err)) return "capacity_shift";
  if (isTimeoutOrUnavailableError(err)) return "latency_timeout";
  return "transient_fallback";
}

export function markModelRateLimited(model: string, durationMs?: number, err?: any): void {
  const effectiveDuration = isZeroQuotaError(err)
    ? QUOTA_COOLDOWN_MS
    : model === PRIMARY_GEMINI_MODEL ||
      model === SECONDARY_WORKHORSE_GEMINI_MODEL ||
      isLiveFlashLiteModel(model)
    ? Math.min(durationMs ?? WORKHORSE_MAX_COOLDOWN_MS, WORKHORSE_MAX_COOLDOWN_MS)
    : (durationMs ?? TRANSIENT_COOLDOWN_MS);
  cooldownMap.set(model, Date.now() + effectiveDuration);
  if (err) {
    cooldownReasonMap.set(model, {
      message: String(err?.message || err || "Model temporarily rate-limited."),
      status: extractErrorHttpStatus(err, 429),
      recordedAt: Date.now(),
    });
  }
}

export function getCooldownReason(model: string): { message: string; status: number } | null {
  if (!isModelRateLimited(model)) {
    cooldownReasonMap.delete(model);
    return null;
  }
  const entry = cooldownReasonMap.get(model);
  return entry ? { message: entry.message, status: entry.status } : null;
}

export function isModelRateLimited(model: string): boolean {
  const until = cooldownMap.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    cooldownMap.delete(model);
    cooldownReasonMap.delete(model);
    return false;
  }
  return true;
}

export function clearModelCooldown(model: string): void {
  cooldownMap.delete(model);
  degradedModelMap.delete(model);
  cooldownReasonMap.delete(model);
}

export function recordLiveModelFailure(model: string, durationMs: number = DEGRADED_MODEL_SHIFT_MS): void {
  if (!model) return;
  degradedModelMap.set(model, Date.now() + durationMs);
}

export function recordLiveModelSuccess(model: string): void {
  if (!model) return;
  degradedModelMap.delete(model);
}

export function isLiveModelDegraded(model: string): boolean {
  const until = degradedModelMap.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    degradedModelMap.delete(model);
    return false;
  }
  return true;
}

export function prioritizeHealthyModels(models: string[]): string[] {
  const unique = Array.from(new Set(models.filter(Boolean)));
  const healthy: string[] = [];
  const degraded: string[] = [];
  for (const m of unique) {
    if (isLiveModelDegraded(m)) {
      degraded.push(m);
    } else {
      healthy.push(m);
    }
  }
  return [...healthy, ...degraded];
}

export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string = "CALL_TIMEOUT"
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(label)), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function isVerifiedGeminiTextModel(model: string): boolean {
  return VERIFIED_GEMINI_TEXT_MODELS.includes(model as any);
}

export function resolveGeminiTargetModel(
  requested?: string,
  options: { allowFallback?: boolean } = {}
): string {
  const raw = (requested || "").replace(/\s*\(High Thinking\)\s*/i, "").trim();
  if (!raw || raw === "auto") return PRIMARY_GEMINI_MODEL;

  if (
    VERIFIED_GEMINI_TEXT_MODELS.includes(raw as any) ||
    VERIFIED_GEMINI_TTS_MODELS.includes(raw as any) ||
    VERIFIED_GEMINI_IMAGE_MODELS.includes(raw as any)
  ) {
    return raw;
  }

  if (options.allowFallback) {
    return PRIMARY_GEMINI_MODEL;
  }

  throw Object.assign(
    new Error(`Unverified Gemini model ID '${raw}' rejected (allowFallback is false).`),
    { code: "UNVERIFIED_MODEL", httpStatus: 422 }
  );
}

export function buildGeminiCandidateModels(
  preferred?: string,
  options: { allowFallback?: boolean; extraVerified?: boolean } = { allowFallback: true }
): string[] {
  const clean = (preferred || "").replace(/\s*\(High Thinking\)\s*/i, "").trim();
  if (!clean || clean === "auto") {
    return [
      PRIMARY_GEMINI_MODEL,
      SECONDARY_WORKHORSE_GEMINI_MODEL,
      FAST_LIVE_FALLBACK_GEMINI_MODEL,
      SECONDARY_GEMINI_MODEL,
    ];
  }

  const isKnown = isVerifiedGeminiTextModel(clean) || Boolean(options.extraVerified);
  if (!isKnown && !options.allowFallback) {
    throw Object.assign(
      new Error(`Unverified Gemini model ID '${clean}' rejected (allowFallback is false).`),
      { code: "UNVERIFIED_MODEL", httpStatus: 422 }
    );
  }

  const primary = isKnown ? clean : PRIMARY_GEMINI_MODEL;
  if (options.allowFallback === false) {
    return [primary];
  }

  return Array.from(
    new Set([
      primary,
      PRIMARY_GEMINI_MODEL,
      SECONDARY_WORKHORSE_GEMINI_MODEL,
      FAST_LIVE_FALLBACK_GEMINI_MODEL,
      SECONDARY_GEMINI_MODEL,
    ])
  );
}

/**
 * Normalizes a `@google/genai` `config` object to prevent 400 errors across
 * Gemini 2.5 (`gemini-2.5-*`), Gemini 3 (`gemini-3-flash-preview`), Flash-Lite, and googleMaps.
 */
export function sanitizeGenerateConfig(
  model: string,
  rawConfig?: Record<string, any>
): Record<string, any> | undefined {
  if (!rawConfig || typeof rawConfig !== "object") return undefined;
  const cfg: Record<string, any> = { ...rawConfig };

  if (Array.isArray(cfg.tools)) {
    const hasMaps = cfg.tools.some((t: any) => Boolean(t?.googleMaps));
    if (hasMaps) {
      cfg.tools = cfg.tools.filter((t: any) => !t?.googleSearch && !t?.urlContext);
      delete cfg.responseMimeType;
      delete cfg.responseSchema;
    }
  }

  if (model.startsWith("gemma-")) {
    delete cfg.thinkingConfig;
    delete cfg.tools;
    delete cfg.systemInstruction;
  } else if (model === "gemini-flash-lite-latest") {
    delete cfg.thinkingConfig;
  } else if (model.includes("flash-lite")) {
    if (cfg.thinkingConfig && typeof cfg.thinkingConfig === "object") {
      const level = String(cfg.thinkingConfig.thinkingLevel || "").toUpperCase();
      if (level !== "MINIMAL") {
        delete cfg.thinkingConfig;
      } else {
        cfg.thinkingConfig = { thinkingLevel: "MINIMAL" };
      }
    }
  } else if (model === SECONDARY_GEMINI_MODEL || model === "gemini-pro-latest") {
    if (cfg.thinkingConfig && typeof cfg.thinkingConfig === "object") {
      const nextThinking = { ...cfg.thinkingConfig };
      const lvl = String(nextThinking.thinkingLevel || "").toUpperCase();
      if (lvl === "MINIMAL" || lvl === "XHIGH") {
        nextThinking.thinkingLevel = lvl === "MINIMAL" ? "LOW" : "HIGH";
      }
      cfg.thinkingConfig = nextThinking;
    }
  } else if (model.startsWith("gemini-4-")) {
    delete cfg.temperature;
    delete cfg.topP;
    delete cfg.topK;
    delete cfg.candidateCount;
    if (cfg.thinkingConfig && typeof cfg.thinkingConfig === "object") {
      const nextThinking = { ...cfg.thinkingConfig };
      delete nextThinking.thinkingBudget;
      const lvl = String(nextThinking.thinkingLevel || "").toUpperCase();
      if (lvl === "MINIMAL") {
        nextThinking.thinkingLevel = "LOW";
      } else if (
        lvl === "XHIGH" &&
        model !== "gemini-4-hydrogen" &&
        model !== "gemini-4-neon" &&
        model !== "gemini-4-carbon"
      ) {
        nextThinking.thinkingLevel = "HIGH";
      }
      cfg.thinkingConfig = nextThinking;
    }
  } else if (
    model === SECONDARY_WORKHORSE_GEMINI_MODEL ||
    model === FAST_LIVE_FALLBACK_GEMINI_MODEL ||
    model === "gemini-flash-latest"
  ) {
    if (cfg.thinkingConfig && typeof cfg.thinkingConfig === "object") {
      const nextThinking = { ...cfg.thinkingConfig };
      const lvl = String(nextThinking.thinkingLevel || "").toUpperCase();
      if (lvl === "MINIMAL") {
        nextThinking.thinkingLevel = "LOW";
      } else if (lvl === "XHIGH") {
        nextThinking.thinkingLevel = "HIGH";
      }
      cfg.thinkingConfig = nextThinking;
    }
  }

  return Object.keys(cfg).length > 0 ? cfg : undefined;
}
