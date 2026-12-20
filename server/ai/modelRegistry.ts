// ============================================================================
// SARVAGYA AI — DYNAMIC LIVE MODEL CATALOG & CAPABILITY REGISTRY
// Queries live Google GenAI SDK catalog and enforces strict model verification
// (zero silent model substitutions unless allowFallback is explicitly true).
// ============================================================================

import { GoogleGenAI } from "@google/genai";
import { astraProvider } from "./providers/AstraProvider.ts";
import { claudeProvider } from "./providers/ClaudeProvider.ts";
import { deepseekProvider } from "./providers/DeepSeekProvider.ts";
import { geminiProvider } from "./providers/GeminiProvider.ts";
import {
  FAST_LIVE_FALLBACK_GEMINI_MODEL,
  LIVE_FLASH_LITE_POOL,
  PRIMARY_GEMINI_MODEL,
  SECONDARY_GEMINI_MODEL,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
  VERIFIED_GEMINI_IMAGE_MODELS,
  VERIFIED_GEMINI_TEXT_MODELS,
  VERIFIED_GEMINI_TTS_MODELS,
  formatFriendlyGeminiError,
  getEffectiveCooldownDurationMs,
  isLikelyValidApiKey,
  isModelRateLimited,
  isQuotaOrRateLimitError,
  isSearchToolFallbackError,
  isVerifiedGeminiTextModel,
  markModelRateLimited,
  prioritizeHealthyModels,
  recordLiveModelFailure,
  recordLiveModelSuccess,
  sanitizeGenerateConfig,
  shouldCooldownModel,
  withTimeout,
} from "./quotaGuard.ts";

export type ModelOperationType =
  | "text"
  | "stream"
  | "searchGrounding"
  | "tts"
  | "image"
  | "video"
  | "music"
  | "liveAudio"
  | "transcribe";

export interface OperationCapabilityStatus {
  supported: boolean;
  verified: boolean;
  lastTestedAt: string | null;
  lastLatencyMs: number | null;
  lastError: string | null;
}

export type CatalogStatus = "LIVE_VERIFIED" | "STALE_CACHE" | "UNAVAILABLE";

export interface VerifiedModelEntry {
  provider: "gemini" | "openai" | "anthropic" | "deepseek";
  actualModelId: string;
  displayName: string;
  providerAvailable: boolean;
  supportedOperations: ModelOperationType[];
  inputModalities: string[];
  outputModalities: string[];
  contextCapacity: number | null;
  outputLimit: number | null;
  availabilityVerified: boolean;
  stale?: boolean;
  lastSuccessfulTest: string | null;
  lastProviderError: string | null;
  operationStatus: Partial<Record<ModelOperationType, OperationCapabilityStatus>>;
}

export interface GeminiCatalogCache {
  fetchedAt: number;
  lastVerifiedAt: number | null;
  catalogStatus: CatalogStatus;
  models: VerifiedModelEntry[];
  lastError: string | null;
  rawCatalogVerified: boolean;
}

const CATALOG_TTL_MS = 5 * 60_000;

let catalogCache: GeminiCatalogCache = {
  fetchedAt: 0,
  lastVerifiedAt: null,
  catalogStatus: "UNAVAILABLE",
  models: [],
  lastError: null,
  rawCatalogVerified: false,
};

const operationStatusMemory = new Map<
  string,
  Partial<Record<ModelOperationType, OperationCapabilityStatus>>
>();
const modelTestMeta = new Map<
  string,
  { lastSuccessfulTest: string | null; lastProviderError: string | null }
>();

const STATIC_MODEL_SEED: Array<{
  actualModelId: string;
  displayName: string;
  supportedOperations: ModelOperationType[];
  inputModalities: string[];
  outputModalities: string[];
  contextCapacity: number;
  outputLimit: number;
}> = [
  {
    actualModelId: PRIMARY_GEMINI_MODEL,
    displayName: "Gemini 4 Hydrogen",
    supportedOperations: ["text", "stream", "searchGrounding"],
    inputModalities: ["text", "image", "audio", "video", "pdf"],
    outputModalities: ["text"],
    contextCapacity: 1_048_576,
    outputLimit: 65_536,
  },
  {
    actualModelId: "gemini-4-neon",
    displayName: "Gemini 4 Neon",
    supportedOperations: ["text", "stream", "searchGrounding"],
    inputModalities: ["text", "image", "audio", "video", "pdf"],
    outputModalities: ["text"],
    contextCapacity: 1_048_576,
    outputLimit: 65_536,
  },
  {
    actualModelId: "gemini-4-carbon",
    displayName: "Gemini 4 Carbon",
    supportedOperations: ["text", "stream", "searchGrounding"],
    inputModalities: ["text", "image", "audio", "video", "pdf"],
    outputModalities: ["text"],
    contextCapacity: 1_048_576,
    outputLimit: 65_536,
  },
  {
    actualModelId: SECONDARY_WORKHORSE_GEMINI_MODEL,
    displayName: "Gemini 3 Flash Preview",
    supportedOperations: ["text", "stream", "searchGrounding"],
    inputModalities: ["text", "image", "audio", "video", "pdf"],
    outputModalities: ["text"],
    contextCapacity: 1_048_576,
    outputLimit: 65_536,
  },
  {
    actualModelId: FAST_LIVE_FALLBACK_GEMINI_MODEL,
    displayName: "Gemini 3.5 Flash-Lite",
    supportedOperations: ["text", "stream", "searchGrounding"],
    inputModalities: ["text", "image", "audio", "video", "pdf"],
    outputModalities: ["text"],
    contextCapacity: 1_048_576,
    outputLimit: 65_536,
  },
  {
    actualModelId: SECONDARY_GEMINI_MODEL,
    displayName: "Gemini 3.1 Pro Preview",
    supportedOperations: ["text", "stream", "searchGrounding"],
    inputModalities: ["text", "image", "audio", "video", "pdf"],
    outputModalities: ["text"],
    contextCapacity: 1_048_576,
    outputLimit: 65_536,
  },
  {
    actualModelId: "gemini-flash-latest",
    displayName: "Gemini Flash Latest",
    supportedOperations: ["text", "stream", "searchGrounding"],
    inputModalities: ["text", "image", "audio", "video", "pdf"],
    outputModalities: ["text"],
    contextCapacity: 1_048_576,
    outputLimit: 65_536,
  },
  {
    actualModelId: "gemini-pro-latest",
    displayName: "Gemini Pro Latest",
    supportedOperations: ["text", "stream", "searchGrounding"],
    inputModalities: ["text", "image", "audio", "video", "pdf"],
    outputModalities: ["text"],
    contextCapacity: 1_048_576,
    outputLimit: 65_536,
  },
  {
    actualModelId: "gemini-3.8-flash",
    displayName: "Gemini 3.8 Flash",
    supportedOperations: ["text", "stream", "searchGrounding"],
    inputModalities: ["text", "image", "audio", "video", "pdf"],
    outputModalities: ["text"],
    contextCapacity: 1_048_576,
    outputLimit: 65_536,
  },
  {
    actualModelId: "gemini-4-live",
    displayName: "Gemini 4 Live",
    supportedOperations: ["text", "stream", "liveAudio"],
    inputModalities: ["text", "audio", "image"],
    outputModalities: ["audio", "text"],
    contextCapacity: 131_072,
    outputLimit: 16_384,
  },
  {
    actualModelId: "gemini-4-live-translate",
    displayName: "Gemini 4 Live Translate",
    supportedOperations: ["liveAudio", "transcribe"],
    inputModalities: ["audio"],
    outputModalities: ["audio", "text"],
    contextCapacity: 131_072,
    outputLimit: 16_384,
  },
  {
    actualModelId: "gemini-3.8-live",
    displayName: "Gemini 3.8 Live",
    supportedOperations: ["text", "stream", "liveAudio"],
    inputModalities: ["text", "audio", "image"],
    outputModalities: ["audio", "text"],
    contextCapacity: 131_072,
    outputLimit: 16_384,
  },
  {
    actualModelId: "gemini-3.8-live-extended-thinking",
    displayName: "Gemini 3.8 Live Extended Thinking",
    supportedOperations: ["text", "stream", "liveAudio"],
    inputModalities: ["text", "audio", "image"],
    outputModalities: ["audio", "text"],
    contextCapacity: 131_072,
    outputLimit: 16_384,
  },
  {
    actualModelId: "gemini-3.5-live-translate-preview",
    displayName: "Gemini 3.5 Live Translate Preview",
    supportedOperations: ["liveAudio", "transcribe"],
    inputModalities: ["audio"],
    outputModalities: ["audio", "text"],
    contextCapacity: 131_072,
    outputLimit: 16_384,
  },
  {
    actualModelId: "gemini-3.5-transcribe-live",
    displayName: "Gemini 3.5 Transcribe Live",
    supportedOperations: ["transcribe", "liveAudio"],
    inputModalities: ["audio"],
    outputModalities: ["text", "audio"],
    contextCapacity: 131_072,
    outputLimit: 16_384,
  },
  {
    actualModelId: "gemma-4-31b-it",
    displayName: "Gemma 4 31B IT",
    supportedOperations: ["text", "stream"],
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    contextCapacity: 131_072,
    outputLimit: 8_192,
  },
  {
    actualModelId: "gemma-4-26b-a4b-it",
    displayName: "Gemma 4 26B A4B IT",
    supportedOperations: ["text", "stream"],
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    contextCapacity: 131_072,
    outputLimit: 8_192,
  },
  {
    actualModelId: "gemini-3.1-flash-lite",
    displayName: "Gemini 3.1 Flash-Lite",
    supportedOperations: ["text", "stream", "searchGrounding"],
    inputModalities: ["text", "image", "audio", "video", "pdf"],
    outputModalities: ["text"],
    contextCapacity: 1_048_576,
    outputLimit: 65_536,
  },
  {
    actualModelId: "gemini-flash-lite-latest",
    displayName: "Gemini Flash-Lite Latest",
    supportedOperations: ["text", "stream", "searchGrounding"],
    inputModalities: ["text", "image", "audio", "video", "pdf"],
    outputModalities: ["text"],
    contextCapacity: 1_048_576,
    outputLimit: 65_536,
  },
  {
    actualModelId: "gemini-3.5-transcribe",
    displayName: "Gemini 3.5 Transcribe",
    supportedOperations: ["transcribe"],
    inputModalities: ["audio"],
    outputModalities: ["text"],
    contextCapacity: 131_072,
    outputLimit: 16_384,
  },
  {
    actualModelId: "gemini-nano-banana-2.1",
    displayName: "Nano Banana 2.1",
    supportedOperations: ["image"],
    inputModalities: ["text", "image"],
    outputModalities: ["image", "text"],
    contextCapacity: 32_768,
    outputLimit: 8_192,
  },
  {
    actualModelId: "gemini-nano-banana-3",
    displayName: "Nano Banana 3 (Ultra HD 4K Image)",
    supportedOperations: ["image"],
    inputModalities: ["text", "image"],
    outputModalities: ["image", "text"],
    contextCapacity: 32_768,
    outputLimit: 8_192,
  },
  {
    actualModelId: "gemini-3.1-flash-lite-image",
    displayName: "Gemini 3.1 Flash-Lite Image",
    supportedOperations: ["image"],
    inputModalities: ["text", "image"],
    outputModalities: ["image", "text"],
    contextCapacity: 32_768,
    outputLimit: 8_192,
  },
  {
    actualModelId: "gemini-2.5-flash-image",
    displayName: "Gemini 2.5 Flash Image",
    supportedOperations: ["image"],
    inputModalities: ["text", "image"],
    outputModalities: ["image", "text"],
    contextCapacity: 32_768,
    outputLimit: 8_192,
  },
  {
    actualModelId: "gemini-3.1-flash-image",
    displayName: "Gemini 3.1 Flash Image",
    supportedOperations: ["image"],
    inputModalities: ["text", "image"],
    outputModalities: ["image", "text"],
    contextCapacity: 32_768,
    outputLimit: 8_192,
  },
  {
    actualModelId: "gemini-omni-1.2-flash",
    displayName: "Gemini Omni 1.2 Flash",
    supportedOperations: ["video"],
    inputModalities: ["text", "image", "video"],
    outputModalities: ["video"],
    contextCapacity: 131_072,
    outputLimit: 8_192,
  },
  {
    actualModelId: "gemini-3.8-flash-lite-tts",
    displayName: "Gemini 3.8 Flash-Lite TTS",
    supportedOperations: ["tts"],
    inputModalities: ["text"],
    outputModalities: ["audio"],
    contextCapacity: 32_768,
    outputLimit: 16_384,
  },
  {
    actualModelId: "gemini-3.8-flash-tts",
    displayName: "Gemini 3.8 Flash TTS",
    supportedOperations: ["tts"],
    inputModalities: ["text"],
    outputModalities: ["audio"],
    contextCapacity: 32_768,
    outputLimit: 16_384,
  },
  {
    actualModelId: "gemini-2.5-flash-preview-tts",
    displayName: "Gemini 2.5 Flash Preview TTS",
    supportedOperations: ["tts"],
    inputModalities: ["text"],
    outputModalities: ["audio"],
    contextCapacity: 32_768,
    outputLimit: 16_384,
  },
  {
    actualModelId: "gemini-3.1-flash-tts-preview",
    displayName: "Gemini 3.1 Flash TTS Preview",
    supportedOperations: ["tts"],
    inputModalities: ["text"],
    outputModalities: ["audio"],
    contextCapacity: 32_768,
    outputLimit: 16_384,
  },
  {
    actualModelId: "lyria-3-clip-preview",
    displayName: "Lyria 3 Clip Preview (30s)",
    supportedOperations: ["music"],
    inputModalities: ["text", "image"],
    outputModalities: ["audio"],
    contextCapacity: 32_768,
    outputLimit: 16_384,
  },
  {
    actualModelId: "lyria-3-pro-preview",
    displayName: "Lyria 3 Pro Preview (Full Track)",
    supportedOperations: ["music"],
    inputModalities: ["text", "image"],
    outputModalities: ["audio"],
    contextCapacity: 32_768,
    outputLimit: 16_384,
  },
];

function inferOperationsFromModelId(id: string, actions: string[]): ModelOperationType[] {
  const lower = id.toLowerCase();
  if (lower.includes("-tts")) return ["tts"];
  if (lower.includes("-image") || lower.includes("nano-banana")) return ["image"];
  if (lower.includes("lyria")) return ["music"];
  if (lower.includes("omni") || lower.includes("veo")) return ["video"];
  if (lower.includes("transcribe")) {
    return lower.includes("live") ? ["transcribe", "liveAudio"] : ["transcribe"];
  }
  if (lower.includes("live") || actions.includes("bidiGenerateContent")) {
    return ["text", "stream", "liveAudio"];
  }
  if (lower.startsWith("gemma-")) {
    return ["text", "stream"];
  }
  if (lower.includes("gemini-")) {
    return ["text", "stream", "searchGrounding"];
  }
  return ["text"];
}

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!isLikelyValidApiKey(apiKey, "gemini")) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      timeout: 30000,
      headers: { "User-Agent": "aistudio-build" },
    },
  });
}

export async function refreshGeminiCatalog(force: boolean = false): Promise<GeminiCatalogCache> {
  if (
    !force &&
    catalogCache.fetchedAt &&
    catalogCache.rawCatalogVerified &&
    Date.now() - catalogCache.fetchedAt < CATALOG_TTL_MS
  ) {
    return catalogCache;
  }

  const ai = getGenAIClient();
  if (!ai) {
    const seeded: VerifiedModelEntry[] = STATIC_MODEL_SEED.map((s) => ({
      provider: "gemini",
      actualModelId: s.actualModelId,
      displayName: s.displayName,
      providerAvailable: false,
      supportedOperations: s.supportedOperations,
      inputModalities: s.inputModalities,
      outputModalities: s.outputModalities,
      contextCapacity: s.contextCapacity,
      outputLimit: s.outputLimit,
      availabilityVerified: false,
      stale: false,
      lastSuccessfulTest: null,
      lastProviderError: "GEMINI_API_KEY not configured on server.",
      operationStatus: {},
    }));
    catalogCache = {
      fetchedAt: Date.now(),
      lastVerifiedAt: null,
      catalogStatus: "UNAVAILABLE",
      models: seeded,
      lastError: "GEMINI_API_KEY not configured on server.",
      rawCatalogVerified: false,
    };
    return catalogCache;
  }

  try {
    const pager: any = await withTimeout(ai.models.list(), 8000, "GEMINI_CATALOG_TIMEOUT");
    const rawItems: any[] = [];
    if (Array.isArray(pager?.page)) {
      rawItems.push(...pager.page);
    } else if (Array.isArray(pager)) {
      rawItems.push(...pager);
    }
    if (rawItems.length === 0 && pager && typeof pager[Symbol.asyncIterator] === "function") {
      for await (const m of pager) {
        rawItems.push(m);
        if (rawItems.length >= 250) break;
      }
    }

    const mapped: VerifiedModelEntry[] = [];
    const seen = new Set<string>();
    for (const raw of rawItems) {
      const id = String(raw?.name || "").replace(/^models\//, "").trim();
      if (!id || seen.has(id)) continue;
      if (id.includes("embedding") || id.includes("imagen") || id.includes("aqa")) continue;
      seen.add(id);

      const actions = Array.isArray(raw?.supportedActions)
        ? raw.supportedActions.map((a: any) => String(a))
        : Array.isArray(raw?.supportedGenerationMethods)
        ? raw.supportedGenerationMethods.map((a: any) => String(a))
        : [];
      const ops = inferOperationsFromModelId(id, actions);
      const seedMatch = STATIC_MODEL_SEED.find((s) => s.actualModelId === id);
      const meta = modelTestMeta.get(id);

      mapped.push({
        provider: "gemini",
        actualModelId: id,
        displayName: String(raw?.displayName || seedMatch?.displayName || id),
        providerAvailable: true,
        supportedOperations: ops,
        inputModalities:
          seedMatch?.inputModalities ||
          (ops.includes("tts") || ops.includes("music") ? ["text"] : ["text", "image"]),
        outputModalities:
          seedMatch?.outputModalities ||
          (ops.includes("tts") || ops.includes("music")
            ? ["audio"]
            : ops.includes("image")
            ? ["image", "text"]
            : ["text"]),
        contextCapacity:
          typeof raw?.inputTokenLimit === "number"
            ? raw.inputTokenLimit
            : seedMatch?.contextCapacity ?? null,
        outputLimit:
          typeof raw?.outputTokenLimit === "number"
            ? raw.outputTokenLimit
            : seedMatch?.outputLimit ?? null,
        availabilityVerified: true,
        stale: false,
        lastSuccessfulTest: meta?.lastSuccessfulTest ?? null,
        lastProviderError: meta?.lastProviderError ?? null,
        operationStatus: operationStatusMemory.get(id) || {},
      });
    }

    if (mapped.length > 0) {
      const now = Date.now();
      catalogCache = {
        fetchedAt: now,
        lastVerifiedAt: now,
        catalogStatus: "LIVE_VERIFIED",
        models: mapped,
        lastError: null,
        rawCatalogVerified: true,
      };
      return catalogCache;
    }

    throw new Error("Live Gemini catalog discovery returned zero models");
  } catch (err: any) {
    const errMsg = String(err?.message || "Failed to list Gemini models");
    const hasStaleVerified = Boolean(catalogCache.lastVerifiedAt && catalogCache.models.some((m) => m.availabilityVerified));
    if (hasStaleVerified) {
      catalogCache = {
        fetchedAt: Date.now(),
        lastVerifiedAt: catalogCache.lastVerifiedAt,
        catalogStatus: "STALE_CACHE",
        models: catalogCache.models.map((m) => ({
          ...m,
          providerAvailable: false,
          availabilityVerified: false,
          stale: true,
          lastProviderError: errMsg,
        })),
        lastError: errMsg,
        rawCatalogVerified: false,
      };
      return catalogCache;
    }

    const fallbackModels: VerifiedModelEntry[] = STATIC_MODEL_SEED.map((s) => {
      const meta = modelTestMeta.get(s.actualModelId);
      return {
        provider: "gemini",
        actualModelId: s.actualModelId,
        displayName: s.displayName,
        providerAvailable: false,
        supportedOperations: s.supportedOperations,
        inputModalities: s.inputModalities,
        outputModalities: s.outputModalities,
        contextCapacity: s.contextCapacity,
        outputLimit: s.outputLimit,
        availabilityVerified: false,
        stale: false,
        lastSuccessfulTest: meta?.lastSuccessfulTest ?? null,
        lastProviderError: meta?.lastProviderError ?? errMsg,
        operationStatus: operationStatusMemory.get(s.actualModelId) || {},
      };
    });
    catalogCache = {
      fetchedAt: Date.now(),
      lastVerifiedAt: null,
      catalogStatus: "UNAVAILABLE",
      models: fallbackModels,
      lastError: errMsg,
      rawCatalogVerified: false,
    };
    return catalogCache;
  }
}

export function getCachedCatalogModels(): VerifiedModelEntry[] {
  if (catalogCache.models.length > 0) return catalogCache.models;
  const geminiConfigured = isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini");
  return STATIC_MODEL_SEED.map((s) => ({
    provider: "gemini",
    actualModelId: s.actualModelId,
    displayName: s.displayName,
    providerAvailable: false,
    supportedOperations: s.supportedOperations,
    inputModalities: s.inputModalities,
    outputModalities: s.outputModalities,
    contextCapacity: s.contextCapacity,
    outputLimit: s.outputLimit,
    availabilityVerified: false,
    stale: false,
    lastSuccessfulTest: null,
    lastProviderError: geminiConfigured
      ? "Live catalog discovery has not verified this model yet."
      : "GEMINI_API_KEY not configured",
    operationStatus: operationStatusMemory.get(s.actualModelId) || {},
  }));
}

export function getCatalogMeta(): {
  catalogStatus: CatalogStatus;
  rawCatalogVerified: boolean;
  fetchedAt: number;
  lastVerifiedAt: number | null;
  lastError: string | null;
} {
  return {
    catalogStatus: catalogCache.catalogStatus,
    rawCatalogVerified: catalogCache.rawCatalogVerified,
    fetchedAt: catalogCache.fetchedAt,
    lastVerifiedAt: catalogCache.lastVerifiedAt,
    lastError: catalogCache.lastError,
  };
}

export interface ModelEvolutionSummary {
  totalCatalogModels: number;
  verifiedLiveCount: number;
  newlyDiscoveredModels: string[];
  latestFrontierModelId: string | null;
  autoRefreshIntervalMs: number;
  lastCatalogVerifiedAt: string | null;
}

/**
 * Scores a Gemini text model ID so newer generations and higher-tier
 * general-purpose releases rank ahead of legacy or specialized models.
 */
export function parseGeminiModelVersionScore(modelId: string): number {
  const id = String(modelId || "").toLowerCase().trim();
  if (!id.startsWith("gemini-")) return -1;
  if (
    id.includes("embedding") ||
    id.includes("tts") ||
    id.includes("image") ||
    id.includes("video") ||
    id.includes("omni") ||
    id.includes("live") ||
    id.includes("transcribe") ||
    id.includes("decision") ||
    id.includes("lyria") ||
    id.includes("genie")
  ) {
    return -1;
  }
  const match = id.match(/^gemini-(\d+)(?:\.(\d+))?/);
  if (!match) {
    if (id === "gemini-pro-latest") return 299;
    if (id === "gemini-flash-latest") return 298;
    return 0;
  }
  const major = Number(match[1]) || 0;
  const minor = Number(match[2]) || 0;
  const tierBonus = id.includes("hydrogen")
    ? 40
    : id.includes("ultra")
    ? 38
    : id.includes("pro")
    ? 32
    : id.includes("carbon") || id.includes("neon")
    ? 30
    : id.includes("flash-lite")
    ? 12
    : id.includes("flash")
    ? 22
    : 15;
  const previewPenalty = id.includes("exp") ? -3 : id.includes("preview") ? -1 : 0;
  return major * 1000 + minor * 100 + tierBonus + previewPenalty;
}

export function computeModelEvolutionSummary(
  models: VerifiedModelEntry[],
  seedIds: ReadonlySet<string>,
  lastVerifiedAt: number | null,
  autoRefreshIntervalMs: number = CATALOG_TTL_MS
): ModelEvolutionSummary {
  const geminiModels = models.filter((m) => m.provider === "gemini");
  const verifiedLiveCount = geminiModels.filter((m) => m.availabilityVerified).length;
  const newlyDiscoveredModels = geminiModels
    .filter((m) => m.availabilityVerified && !seedIds.has(m.actualModelId))
    .map((m) => m.actualModelId)
    .sort();

  const textCandidates = geminiModels
    .filter(
      (m) =>
        m.supportedOperations.includes("text") &&
        (verifiedLiveCount === 0 || m.availabilityVerified)
    )
    .map((m) => ({
      id: m.actualModelId,
      score: parseGeminiModelVersionScore(m.actualModelId),
    }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  return {
    totalCatalogModels: geminiModels.length,
    verifiedLiveCount,
    newlyDiscoveredModels,
    latestFrontierModelId: textCandidates[0]?.id ?? null,
    autoRefreshIntervalMs,
    lastCatalogVerifiedAt: lastVerifiedAt ? new Date(lastVerifiedAt).toISOString() : null,
  };
}

export function getModelEvolutionSummary(): ModelEvolutionSummary {
  const seedIds = new Set(STATIC_MODEL_SEED.map((s) => s.actualModelId));
  return computeModelEvolutionSummary(
    getCachedCatalogModels(),
    seedIds,
    catalogCache.lastVerifiedAt,
    CATALOG_TTL_MS
  );
}

export function __setCatalogCacheForTesting(next: Partial<GeminiCatalogCache>): void {
  catalogCache = {
    ...catalogCache,
    ...next,
    fetchedAt: next.fetchedAt ?? Date.now(),
  };
}

export function __resetCatalogCacheForTesting(): void {
  catalogCache = {
    fetchedAt: 0,
    lastVerifiedAt: null,
    catalogStatus: "UNAVAILABLE",
    models: [],
    lastError: null,
    rawCatalogVerified: false,
  };
}

export function isVerifiedCatalogModelId(
  modelId: string,
  options: { allowStaleCache?: boolean } = {}
): boolean {
  const clean = String(modelId || "").trim();
  if (!clean) return false;
  if (catalogCache.rawCatalogVerified) {
    return catalogCache.models.some(
      (m) => m.actualModelId === clean && m.availabilityVerified
    );
  }
  if (options.allowStaleCache && catalogCache.catalogStatus === "STALE_CACHE") {
    return catalogCache.models.some((m) => m.actualModelId === clean && Boolean(m.stale));
  }
  return false;
}

export interface ModelResolutionResult {
  ok: boolean;
  provider: "gemini" | "astra" | "claude" | "deepseek";
  requestedModel: string;
  actualModelId: string;
  fallbackUsed: boolean;
  catalogVerified?: boolean;
  code?: "UNVERIFIED_MODEL" | "PROVIDER_UNCONFIGURED" | "UNSUPPORTED_OPERATION" | "CATALOG_UNAVAILABLE";
  httpStatus?: number;
  error?: string;
  envVarRequired?: string;
}

export async function resolveRequestedModel(params: {
  requestedModel?: string;
  providerHint?: string;
  allowFallback?: boolean;
  operation?: ModelOperationType;
}): Promise<ModelResolutionResult> {
  const rawModel = String(params.requestedModel || "").trim();
  const cleanRequested = rawModel || PRIMARY_GEMINI_MODEL;
  const allowFallback = Boolean(params.allowFallback);
  const lower = cleanRequested.toLowerCase();
  const hint = String(params.providerHint || "").toLowerCase();

  // Check if external provider requested
  const isOpenAI =
    hint === "openai" ||
    hint === "astra" ||
    lower.startsWith("gpt-") ||
    /^o[134](-|$)/i.test(lower);
  const isAnthropic =
    hint === "anthropic" ||
    hint === "claude" ||
    lower.startsWith("claude-");
  const isDeepSeek =
    hint === "deepseek" ||
    lower.startsWith("deepseek-");

  if (isOpenAI) {
    const available = await astraProvider.isAvailable();
    if (!available && !allowFallback) {
      return {
        ok: false,
        provider: "astra",
        requestedModel: cleanRequested,
        actualModelId: cleanRequested,
        fallbackUsed: false,
        code: "PROVIDER_UNCONFIGURED",
        httpStatus: 424,
        envVarRequired: "OPENAI_API_KEY",
        error: `Model '${cleanRequested}' requires OPENAI_API_KEY configured on the server.`,
      };
    }
    if (!available && allowFallback) {
      return {
        ok: true,
        provider: "gemini",
        requestedModel: cleanRequested,
        actualModelId: PRIMARY_GEMINI_MODEL,
        fallbackUsed: true,
      };
    }
    return {
      ok: true,
      provider: "astra",
      requestedModel: cleanRequested,
      actualModelId: cleanRequested,
      fallbackUsed: false,
    };
  }

  if (isAnthropic) {
    const available = await claudeProvider.isAvailable();
    if (!available && !allowFallback) {
      return {
        ok: false,
        provider: "claude",
        requestedModel: cleanRequested,
        actualModelId: cleanRequested,
        fallbackUsed: false,
        code: "PROVIDER_UNCONFIGURED",
        httpStatus: 424,
        envVarRequired: "ANTHROPIC_API_KEY",
        error: `Model '${cleanRequested}' requires ANTHROPIC_API_KEY configured on the server.`,
      };
    }
    if (!available && allowFallback) {
      return {
        ok: true,
        provider: "gemini",
        requestedModel: cleanRequested,
        actualModelId: PRIMARY_GEMINI_MODEL,
        fallbackUsed: true,
      };
    }
    return {
      ok: true,
      provider: "claude",
      requestedModel: cleanRequested,
      actualModelId: cleanRequested,
      fallbackUsed: false,
    };
  }

  if (isDeepSeek) {
    const available = await deepseekProvider.isAvailable();
    if (!available && !allowFallback) {
      return {
        ok: false,
        provider: "deepseek",
        requestedModel: cleanRequested,
        actualModelId: cleanRequested,
        fallbackUsed: false,
        code: "PROVIDER_UNCONFIGURED",
        httpStatus: 424,
        envVarRequired: "DEEPSEEK_API_KEY",
        error: `Model '${cleanRequested}' requires DEEPSEEK_API_KEY configured on the server.`,
      };
    }
    if (!available && allowFallback) {
      return {
        ok: true,
        provider: "gemini",
        requestedModel: cleanRequested,
        actualModelId: PRIMARY_GEMINI_MODEL,
        fallbackUsed: true,
      };
    }
    return {
      ok: true,
      provider: "deepseek",
      requestedModel: cleanRequested,
      actualModelId: cleanRequested,
      fallbackUsed: false,
    };
  }

  // Gemini / Gemma / Auto path
  if (!rawModel || lower === "auto") {
    return {
      ok: true,
      provider: "gemini",
      requestedModel: cleanRequested,
      actualModelId: PRIMARY_GEMINI_MODEL,
      fallbackUsed: false,
    };
  }

  // Ensure live catalog has been inspected at least once when API key is configured
  // (with a 15s cooldown after a recent catalog failure so callers aren't blocked hammering models.list)
  const recentlyFailed =
    catalogCache.catalogStatus === "UNAVAILABLE" &&
    Boolean(catalogCache.lastError) &&
    Date.now() - catalogCache.fetchedAt < 15_000;
  if (!catalogCache.rawCatalogVerified && !recentlyFailed && isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
    await refreshGeminiCatalog(false).catch(() => null);
  }

  const normalized = cleanRequested.replace(/\s*\(High Thinking\)\s*/i, "").trim();
  const catalogFailed = !catalogCache.rawCatalogVerified && Boolean(catalogCache.lastError);
  const inCatalog =
    isVerifiedCatalogModelId(normalized) ||
    (!catalogFailed && isVerifiedGeminiTextModel(normalized));

  if (!inCatalog) {
    if (!allowFallback) {
      return {
        ok: false,
        provider: "gemini",
        requestedModel: cleanRequested,
        actualModelId: normalized,
        fallbackUsed: false,
        catalogVerified: catalogCache.rawCatalogVerified,
        code: catalogFailed ? "CATALOG_UNAVAILABLE" : "UNVERIFIED_MODEL",
        httpStatus: catalogFailed ? 503 : 422,
        error: catalogFailed
          ? `Live Gemini catalog verification failed (${catalogCache.lastError}); refusing unverified model '${cleanRequested}'.`
          : `Model '${cleanRequested}' is not present in the verified live server catalog. Pass an explicit verified catalog model ID or set allowFallback: true.`,
      };
    }
    return {
      ok: true,
      provider: "gemini",
      requestedModel: cleanRequested,
      actualModelId: PRIMARY_GEMINI_MODEL,
      fallbackUsed: true,
    };
  }

  if (params.operation) {
    const entry = getCachedCatalogModels().find((m) => m.actualModelId === normalized);
    if (entry && !entry.supportedOperations.includes(params.operation)) {
      if (!allowFallback) {
        return {
          ok: false,
          provider: "gemini",
          requestedModel: cleanRequested,
          actualModelId: normalized,
          fallbackUsed: false,
          code: "UNSUPPORTED_OPERATION",
          httpStatus: 422,
          error: `Model '${normalized}' does not support operation '${params.operation}'. Supported: ${entry.supportedOperations.join(", ")}.`,
        };
      }
      const fallbackOpModel =
        params.operation === "tts"
          ? VERIFIED_GEMINI_TTS_MODELS[0]
          : params.operation === "image"
          ? VERIFIED_GEMINI_IMAGE_MODELS[0]
          : PRIMARY_GEMINI_MODEL;
      return {
        ok: true,
        provider: "gemini",
        requestedModel: cleanRequested,
        actualModelId: fallbackOpModel,
        fallbackUsed: true,
      };
    }
  }

  return {
    ok: true,
    provider: "gemini",
    requestedModel: cleanRequested,
    actualModelId: normalized,
    fallbackUsed: false,
  };
}

function recordOperationTestResult(
  modelId: string,
  operation: ModelOperationType,
  success: boolean,
  latencyMs: number,
  error: string | null
) {
  const nowIso = new Date().toISOString();
  const currentOps = operationStatusMemory.get(modelId) || {};
  currentOps[operation] = {
    supported: true,
    verified: success,
    lastTestedAt: nowIso,
    lastLatencyMs: latencyMs,
    lastError: error,
  };
  operationStatusMemory.set(modelId, currentOps);

  const meta = modelTestMeta.get(modelId) || {
    lastSuccessfulTest: null,
    lastProviderError: null,
  };
  if (success) {
    meta.lastSuccessfulTest = nowIso;
    meta.lastProviderError = null;
  } else {
    meta.lastProviderError = error;
  }
  modelTestMeta.set(modelId, meta);
}

export async function testModelOperation(params: {
  provider: string;
  model?: string;
  operation?: ModelOperationType;
}): Promise<{
  success: boolean;
  provider: string;
  model: string;
  operation: ModelOperationType;
  latencyMs: number;
  message: string;
  sampleResponse?: string;
  error?: string;
}> {
  const start = Date.now();
  const providerKey = String(params.provider || "gemini").toLowerCase();
  const operation: ModelOperationType = params.operation || "text";

  if (providerKey === "gemini") {
    const ai = getGenAIClient();
    if (!ai) {
      return {
        success: false,
        provider: "gemini",
        model: params.model || PRIMARY_GEMINI_MODEL,
        operation,
        latencyMs: Date.now() - start,
        message: "GEMINI_API_KEY is missing or invalid on the server.",
        error: "GEMINI_API_KEY_MISSING",
      };
    }

    if (!catalogCache.rawCatalogVerified) {
      await refreshGeminiCatalog(false).catch(() => null);
    }

    const defaultModelForOp =
      operation === "tts"
        ? VERIFIED_GEMINI_TTS_MODELS[0]
        : operation === "image"
        ? VERIFIED_GEMINI_IMAGE_MODELS[0]
        : operation === "text" || operation === "stream" || operation === "searchGrounding"
        ? FAST_LIVE_FALLBACK_GEMINI_MODEL
        : PRIMARY_GEMINI_MODEL;
    const requestedModel = String(params.model || defaultModelForOp).trim();

    if (!isVerifiedCatalogModelId(requestedModel)) {
      return {
        success: false,
        provider: "gemini",
        model: requestedModel,
        operation,
        latencyMs: Date.now() - start,
        message: catalogCache.rawCatalogVerified
          ? `Model '${requestedModel}' is not in the verified live Gemini catalog.`
          : `Live Gemini catalog unavailable (${catalogCache.lastError || "unverified"}); cannot verify '${requestedModel}'.`,
        error: catalogCache.rawCatalogVerified ? "UNVERIFIED_MODEL" : "CATALOG_UNAVAILABLE",
      };
    }

    try {
      if (operation === "video") {
        const catalog = await refreshGeminiCatalog(true);
        const videoModels = catalog.models.filter((m) => m.supportedOperations.includes("video"));
        const supported = videoModels.length > 0;
        const msg = supported
          ? `Verified video model(s): ${videoModels.map((v) => v.actualModelId).join(", ")}`
          : "No Veo/video generation models are enabled in this API key's live catalog.";
        recordOperationTestResult(requestedModel, "video", supported, Date.now() - start, supported ? null : msg);
        return {
          success: supported,
          provider: "gemini",
          model: videoModels[0]?.actualModelId || requestedModel,
          operation,
          latencyMs: Date.now() - start,
          message: msg,
          ...(supported ? {} : { error: "VIDEO_MODEL_NOT_IN_CATALOG" }),
        };
      }

      if (operation === "liveAudio") {
        const catalog = await refreshGeminiCatalog(true);
        const liveModels = catalog.models.filter((m) => m.supportedOperations.includes("liveAudio"));
        const supported = liveModels.length > 0;
        const msg = supported
          ? `Verified live audio bidi model(s): ${liveModels.map((v) => v.actualModelId).join(", ")}`
          : "No bidi live-audio Gemini model is available in this API key's live catalog.";
        recordOperationTestResult(requestedModel, "liveAudio", supported, Date.now() - start, supported ? null : msg);
        return {
          success: supported,
          provider: "gemini",
          model: liveModels[0]?.actualModelId || requestedModel,
          operation,
          latencyMs: Date.now() - start,
          message: msg,
          ...(supported ? {} : { error: "LIVE_AUDIO_MODEL_NOT_IN_CATALOG" }),
        };
      }

      if (operation === "tts") {
        const res: any = await withTimeout(
          ai.models.generateContent({
            model: requestedModel,
            contents: [{ parts: [{ text: "Test." }] }],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } },
              },
            },
          }),
          15000,
          "TTS_TEST_TIMEOUT"
        );
        const audioPart = res.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
        const ok = Boolean(audioPart?.inlineData?.data);
        const latencyMs = Date.now() - start;
        recordOperationTestResult(requestedModel, "tts", ok, latencyMs, ok ? null : "No audio returned");
        return {
          success: ok,
          provider: "gemini",
          model: requestedModel,
          operation,
          latencyMs,
          message: ok
            ? `Live Gemini TTS audio verified (${requestedModel}, ${latencyMs}ms)`
            : "Gemini TTS returned no inline audio",
        };
      }

      if (operation === "image") {
        const res: any = await withTimeout(
          ai.models.generateContent({
            model: requestedModel,
            contents: [{ parts: [{ text: "A clean minimal white geometric cube on slate background." }] }],
            config: {
              responseModalities: ["IMAGE", "TEXT"],
            },
          }),
          20000,
          "IMAGE_TEST_TIMEOUT"
        );
        const imgPart = res.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
        const ok = Boolean(imgPart?.inlineData?.data);
        const latencyMs = Date.now() - start;
        recordOperationTestResult(requestedModel, "image", ok, latencyMs, ok ? null : "No image bytes returned");
        return {
          success: ok,
          provider: "gemini",
          model: requestedModel,
          operation,
          latencyMs,
          message: ok
            ? `Live Gemini image generation verified (${requestedModel}, ${latencyMs}ms)`
            : "Gemini image generation returned no image data",
        };
      }

      if (operation === "searchGrounding") {
        const searchCandidates = params.model
          ? [requestedModel]
          : prioritizeHealthyModels([
              ...LIVE_FLASH_LITE_POOL,
              SECONDARY_WORKHORSE_GEMINI_MODEL,
              PRIMARY_GEMINI_MODEL,
            ]).filter((m) => isVerifiedCatalogModelId(m));
        let lastSearchErr: any = null;
        for (const candidateModel of searchCandidates.length > 0 ? searchCandidates : [requestedModel]) {
          try {
            const cfg = sanitizeGenerateConfig(candidateModel, { tools: [{ googleSearch: {} }] });
            const res: any = await withTimeout(
              ai.models.generateContent({
                model: candidateModel,
                contents: "What is the current UTC date? Reply briefly.",
                ...(cfg ? { config: cfg } : {}),
              }),
              10000,
              "SEARCH_TEST_TIMEOUT"
            );
            const text = String(res.text || "").trim();
            const hasGroundingMeta = Boolean(
              res.candidates?.[0]?.groundingMetadata?.groundingChunks?.length ||
                res.candidates?.[0]?.groundingMetadata?.webSearchQueries?.length
            );
            const latencyMs = Date.now() - start;
            recordOperationTestResult(candidateModel, "searchGrounding", Boolean(text), latencyMs, null);
            if (text) {
              geminiProvider.recordGenerationOutcome(true);
              return {
                success: true,
                provider: "gemini",
                model: candidateModel,
                operation,
                latencyMs,
                sampleResponse: text.slice(0, 120),
                message: hasGroundingMeta
                  ? `Live Gemini Google Search grounding verified (${candidateModel}, ${latencyMs}ms)`
                  : `Gemini responded (${latencyMs}ms); native Google Search grounding metadata absent — web grounding fallback remains active`,
              };
            }
          } catch (candidateErr: any) {
            lastSearchErr = candidateErr;
            if (!shouldCooldownModel(candidateErr) && !isSearchToolFallbackError(candidateErr)) {
              throw candidateErr;
            }
          }
        }
        if (lastSearchErr) throw lastSearchErr;
        throw new Error("Gemini search grounding returned empty text");
      }

      if (operation === "music") {
        const res: any = await withTimeout(
          ai.models.generateContent({
            model: requestedModel,
            contents: "Minimal ambient synth texture, 90 BPM, instrumental.",
          }),
          20000,
          "MUSIC_TEST_TIMEOUT"
        );
        const audioPart = res.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
        const ok = Boolean(audioPart?.inlineData?.data);
        const latencyMs = Date.now() - start;
        recordOperationTestResult(requestedModel, "music", ok, latencyMs, ok ? null : "No music audio returned");
        return {
          success: ok,
          provider: "gemini",
          model: requestedModel,
          operation,
          latencyMs,
          message: ok
            ? `Live Gemini Lyria music generation verified (${requestedModel}, ${latencyMs}ms)`
            : "Lyria music generation returned no audio data",
        };
      }

      if (operation === "stream") {
        const streamCandidates = params.model
          ? [requestedModel]
          : prioritizeHealthyModels([...LIVE_FLASH_LITE_POOL]);
        let lastStreamErr: any = null;
        for (const candidateModel of streamCandidates) {
          if (streamCandidates.length > 1 && isModelRateLimited(candidateModel)) continue;
          try {
            const streamConfig = sanitizeGenerateConfig(candidateModel, {
              thinkingConfig: { thinkingLevel: "MINIMAL" },
            });
            const stream = await withTimeout(
              ai.models.generateContentStream({
                model: candidateModel,
                contents: "Say STREAM_OK cleanly.",
                ...(streamConfig ? { config: streamConfig } : {}),
              }),
              12000,
              "STREAM_TEST_TIMEOUT"
            );
            let text = "";
            for await (const chunk of stream) {
              if (chunk?.text) text += chunk.text;
              if (text.length >= 24) break;
            }
            const ok = text.trim().length > 0;
            const latencyMs = Date.now() - start;
            recordOperationTestResult(candidateModel, "stream", ok, latencyMs, ok ? null : "Empty stream");
            if (ok) {
              recordLiveModelSuccess(candidateModel);
              return {
                success: true,
                provider: "gemini",
                model: candidateModel,
                operation,
                latencyMs,
                sampleResponse: text.trim().slice(0, 80),
                message: `Live Gemini SSE stream verified (${candidateModel}, ${latencyMs}ms)`,
              };
            }
          } catch (candidateErr: any) {
            lastStreamErr = candidateErr;
            if (shouldCooldownModel(candidateErr)) {
              markModelRateLimited(candidateModel, getEffectiveCooldownDurationMs(candidateErr, candidateModel), candidateErr);
            }
            recordLiveModelFailure(candidateModel);
            if (!isQuotaOrRateLimitError(candidateErr) && params.model) throw candidateErr;
          }
        }
        if (lastStreamErr) throw lastStreamErr;
        return {
          success: false,
          provider: "gemini",
          model: requestedModel,
          operation,
          latencyMs: Date.now() - start,
          message: "Gemini stream yielded no text",
        };
      }

      // Default: text probe
      const textCandidates = params.model
        ? [requestedModel]
        : prioritizeHealthyModels([...LIVE_FLASH_LITE_POOL]);
      let lastTextErr: any = null;
      for (const candidateModel of textCandidates) {
        if (textCandidates.length > 1 && isModelRateLimited(candidateModel)) continue;
        try {
          const textConfig = sanitizeGenerateConfig(candidateModel, {
            thinkingConfig: { thinkingLevel: "MINIMAL" },
          });
          const res: any = await withTimeout(
            ai.models.generateContent({
              model: candidateModel,
              contents: "Reply with exactly READY.",
              ...(textConfig ? { config: textConfig } : {}),
            }),
            12000,
            "TEXT_TEST_TIMEOUT"
          );
          const text = String(res.text || "").trim();
          const ok = text.length > 0;
          const latencyMs = Date.now() - start;
          recordOperationTestResult(candidateModel, "text", ok, latencyMs, ok ? null : "Empty text response");
          if (ok) {
            recordLiveModelSuccess(candidateModel);
            geminiProvider.recordGenerationOutcome(true);
            return {
              success: true,
              provider: "gemini",
              model: candidateModel,
              operation,
              latencyMs,
              sampleResponse: text.slice(0, 100),
              message: `Live Gemini verified (${candidateModel}, ${latencyMs}ms): "${text.slice(0, 60)}"`,
            };
          }
        } catch (candidateErr: any) {
          lastTextErr = candidateErr;
          if (shouldCooldownModel(candidateErr)) {
            markModelRateLimited(candidateModel, getEffectiveCooldownDurationMs(candidateErr, candidateModel), candidateErr);
          }
          recordLiveModelFailure(candidateModel);
          if (!isQuotaOrRateLimitError(candidateErr) && params.model) throw candidateErr;
        }
      }
      if (lastTextErr) throw lastTextErr;
      geminiProvider.recordGenerationOutcome(false);
      return {
        success: false,
        provider: "gemini",
        model: requestedModel,
        operation,
        latencyMs: Date.now() - start,
        message: "Gemini returned empty text",
      };
    } catch (err: any) {
      const msg = formatFriendlyGeminiError(err, "Gemini connection test failed.");
      const latencyMs = Date.now() - start;
      recordOperationTestResult(requestedModel, operation, false, latencyMs, msg);
      if (operation === "text" || operation === "stream") {
        geminiProvider.recordGenerationOutcome(false, err);
      }
      return {
        success: false,
        provider: "gemini",
        model: requestedModel,
        operation,
        latencyMs,
        message: msg,
        error: msg,
      };
    }
  }

  // External Providers (astra / openai / claude / anthropic / deepseek)
  if (providerKey === "astra" || providerKey === "openai") {
    const avail = await astraProvider.isAvailable();
    if (!avail) {
      return {
        success: false,
        provider: "astra",
        model: astraProvider.defaultModel,
        operation,
        latencyMs: Date.now() - start,
        message: "OPENAI_API_KEY not configured on server.",
        error: "PROVIDER_UNCONFIGURED",
      };
    }
    const r = await astraProvider.generate({
      message: "Reply with exactly READY.",
      allowFallback: false,
      model: params.model,
    });
    const ok = r.executionMode !== "UNCONFIGURED_NOTICE" && r.text.length > 0;
    return {
      success: ok,
      provider: "astra",
      model: r.model,
      operation,
      latencyMs: Date.now() - start,
      sampleResponse: r.text.slice(0, 100),
      message: ok ? `OpenAI live verified (${r.model})` : r.reasoningSummary || "OpenAI test failed",
    };
  }

  if (providerKey === "claude" || providerKey === "anthropic") {
    const avail = await claudeProvider.isAvailable();
    if (!avail) {
      return {
        success: false,
        provider: "claude",
        model: claudeProvider.defaultModel,
        operation,
        latencyMs: Date.now() - start,
        message: "ANTHROPIC_API_KEY not configured on server.",
        error: "PROVIDER_UNCONFIGURED",
      };
    }
    const r = await claudeProvider.generate({
      message: "Reply with exactly READY.",
      allowFallback: false,
      model: params.model,
    });
    const ok = r.executionMode !== "UNCONFIGURED_NOTICE" && r.text.length > 0;
    return {
      success: ok,
      provider: "claude",
      model: r.model,
      operation,
      latencyMs: Date.now() - start,
      sampleResponse: r.text.slice(0, 100),
      message: ok ? `Anthropic live verified (${r.model})` : r.reasoningSummary || "Anthropic test failed",
    };
  }

  if (providerKey === "deepseek") {
    const avail = await deepseekProvider.isAvailable();
    if (!avail) {
      return {
        success: false,
        provider: "deepseek",
        model: deepseekProvider.defaultModel,
        operation,
        latencyMs: Date.now() - start,
        message: "DEEPSEEK_API_KEY not configured on server.",
        error: "PROVIDER_UNCONFIGURED",
      };
    }
    const r = await deepseekProvider.generate({
      message: "Reply with exactly READY.",
      allowFallback: false,
      model: params.model,
    });
    const ok = r.executionMode !== "UNCONFIGURED_NOTICE" && r.text.length > 0;
    return {
      success: ok,
      provider: "deepseek",
      model: r.model,
      operation,
      latencyMs: Date.now() - start,
      sampleResponse: r.text.slice(0, 100),
      message: ok ? `DeepSeek live verified (${r.model})` : r.reasoningSummary || "DeepSeek test failed",
    };
  }

  return {
    success: false,
    provider: providerKey,
    model: params.model || "unknown",
    operation,
    latencyMs: Date.now() - start,
    message: `Unsupported provider '${providerKey}'.`,
    error: "UNSUPPORTED_PROVIDER",
  };
}
