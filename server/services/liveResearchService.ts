import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import {
  buildEffectiveSearchQuery,
  buildLiveResearchSystemInstruction,
  evaluateStrictWebGatekeeper,
  extractGroundingPayload,
  extractUrlsFromText,
  resolveResearchMode,
  sanitizeChatHistoryForGemini,
  type ExtractedGroundingPayload,
  type GroundedWebSource,
  type ResearchSearchMode,
  type SearchSuggestionChip,
} from "./liveResearchHelpers.ts";
import { apiUsageMetrics } from "./apiUsageMetrics.ts";
import { fetchLiveWebIntelligence, StrictWebGatekeeperError } from "./liveWebGrounding.ts";
import { extractSearchSubQueries } from "./telemetryFetcher.ts";
import { extractDomain } from "./webSearchHelpers.ts";
import { fetchUrlSafely } from "../../src/server/ecosystemBridge.ts";
import {
  buildGeminiCandidateModels,
  FAST_LIVE_FALLBACK_GEMINI_MODEL,
  getApiKeyValidation,
  getEffectiveCooldownDurationMs,
  getModelTimeoutMs,
  getNativeToolTimeoutMs,
  getSanitizedGeminiApiKey,
  isModelRateLimited,
  isNativeSearchToolAvailable,
  isSearchToolFallbackError,
  LIVE_FLASH_LITE_POOL,
  markModelRateLimited,
  markNativeSearchToolUnavailable,
  PRIMARY_GEMINI_MODEL,
  prioritizeHealthyModels,
  recordLiveModelFailure,
  recordLiveModelSuccess,
  sanitizeGenerateConfig,
  SECONDARY_GEMINI_MODEL,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
  shouldCooldownModel,
  withTimeout,
} from "../ai/quotaGuard.ts";
import { solveUniversalQuery } from "./cognitiveEngine.ts";

const ai = new GoogleGenAI({
  apiKey: getSanitizedGeminiApiKey(),
  apiVersion: "v1beta",
  httpOptions: {
    timeout: 45000,
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const LIVE_RESEARCH_MODELS = [
  SECONDARY_WORKHORSE_GEMINI_MODEL,
  ...LIVE_FLASH_LITE_POOL,
  PRIMARY_GEMINI_MODEL,
  SECONDARY_GEMINI_MODEL,
] as const;
const LIVE_SYNTHESIS_FALLBACK_MODELS = [
  ...LIVE_FLASH_LITE_POOL,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
  PRIMARY_GEMINI_MODEL,
  SECONDARY_GEMINI_MODEL,
  "gemini-3.5-flash",
] as const;

export interface LiveResearchTurnRequest {
  prompt: string;
  mode?: ResearchSearchMode;
  history?: Array<{ role?: string; content?: string }>;
  preferredModel?: string;
  strictWebOnly?: boolean;
}

export interface LiveResearchResponsePayload extends ExtractedGroundingPayload {
  answer: string;
  modelUsed: string;
  mode: ResearchSearchMode;
  detectedUrls: string[];
  groundingMode: "native_google_search" | "live_web_fallback";
  timestamp: string;
}

function buildConfigForModel(
  model: string,
  systemInstruction: string,
  mode: ResearchSearchMode,
  includeTools: boolean
): Record<string, any> {
  const cfg: Record<string, any> = {
    systemInstruction,
  };

  if (includeTools) {
    cfg.tools = [{ googleSearch: {} }, { urlContext: {} }];
  }

  if (model === SECONDARY_GEMINI_MODEL || model === "gemini-pro-latest") {
    cfg.thinkingConfig = {
      thinkingLevel: mode === "fact-check" ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
    };
  } else if (!model.includes("flash-lite")) {
    cfg.thinkingConfig = {
      thinkingLevel: ThinkingLevel.LOW,
    };
  }

  return sanitizeGenerateConfig(model, cfg) || cfg;
}

function selectModelSequence(preferredModel: string | undefined, list: readonly string[]): string[] {
  const clean = String(preferredModel || "").trim();
  const base = !clean || clean === "auto"
    ? [...list]
    : list.includes(clean)
    ? [clean, ...list.filter((m) => m !== clean)]
    : Array.from(new Set([...buildGeminiCandidateModels(preferredModel), ...list]));
  return prioritizeHealthyModels(base);
}

function isInvalidApiKeyError(err: any): boolean {
  const msg = String(err?.message || err || "").toLowerCase();
  return msg.includes("api_key_invalid") || msg.includes("api key not valid");
}

function formatReadableUpstreamError(err: any): { status: number; message: string } {
  const raw = String(err?.message || err || "Live Google Search request failed.");
  const lower = raw.toLowerCase();
  if (lower.includes("api_key_invalid") || lower.includes("api key not valid")) {
    return {
      status: 400,
      message: "Gemini API key is invalid or not configured. Check Settings > Secrets.",
    };
  }
  if (lower.includes("permission_denied") || lower.includes("403")) {
    return {
      status: 403,
      message: "API access denied (403). Please verify your Gemini API key permissions in Settings > Secrets.",
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("429") || lower.includes("quota")) {
    return {
      status: 429,
      message: "Gemini rate limit or quota reached (429). Please retry shortly or check quota settings.",
    };
  }
  return {
    status: 502,
    message: raw.length > 260 ? `${raw.slice(0, 260)}...` : raw,
  };
}

async function gatherLiveFallbackContext(
  prompt: string,
  mode: ResearchSearchMode,
  detectedUrls: string[]
): Promise<{
  groundedPrompt: string;
  extracted: ExtractedGroundingPayload;
}> {
  const cleanSearchQuery = buildEffectiveSearchQuery(prompt, detectedUrls);
  const modeHint =
    mode === "news"
      ? `${cleanSearchQuery} latest news`
      : mode === "technical"
      ? `${cleanSearchQuery} documentation specifications`
      : mode === "fact-check"
      ? `${cleanSearchQuery} official statement status`
      : cleanSearchQuery;

  const subQueries = Array.from(
    new Set([modeHint, ...extractSearchSubQueries(cleanSearchQuery)].filter(Boolean))
  ).slice(0, 4);

  const [liveIntel, ...urlResults] = await Promise.all([
    fetchLiveWebIntelligence(cleanSearchQuery, subQueries).catch(() => ({
      query: cleanSearchQuery,
      timestamp: new Date().toISOString(),
      groundingContext: "",
      sources: [],
    })),
    ...detectedUrls.slice(0, 5).map(async (targetUrl) => {
      try {
        const fetched = await fetchUrlSafely(targetUrl);
        return { url: targetUrl, ok: true as const, ...fetched };
      } catch (err: any) {
        return {
          url: targetUrl,
          ok: false as const,
          error: err?.message || "Failed to fetch live URL",
        };
      }
    }),
  ]);

  const sourceMap = new Map<string, GroundedWebSource>();
  const urlContextStatuses: Array<{ retrievedUrl: string; status: string }> = [];
  const inspectedUrlSections: string[] = [];

  for (const r of urlResults) {
    if (r.ok) {
      urlContextStatuses.push({ retrievedUrl: r.finalUrl || r.url, status: "URL_RETRIEVAL_STATUS_SUCCESS" });
      const finalHref = r.finalUrl || r.url;
      const domain = extractDomain(finalHref);
      sourceMap.set(finalHref, {
        id: `ucon_${sourceMap.size + 1}`,
        title: r.title || domain,
        url: finalHref,
        domain,
        sourceOrigin: "url_context",
        retrievalStatus: "URL_RETRIEVAL_STATUS_SUCCESS",
      });
      inspectedUrlSections.push(
        `### INSPECTED LIVE WEBPAGE: ${r.title || domain} (${finalHref})\n${r.textContent.slice(0, 5000)}`
      );
    } else {
      urlContextStatuses.push({ retrievedUrl: r.url, status: "URL_RETRIEVAL_STATUS_ERROR" });
      inspectedUrlSections.push(
        `### URL INSPECTION FAILED FOR ${r.url}: ${r.error}`
      );
    }
  }

  for (const s of liveIntel.sources || []) {
    const uri = String(s?.uri || "").trim();
    if (!/^https?:\/\//i.test(uri) || sourceMap.has(uri)) continue;
    const domain = extractDomain(uri);
    sourceMap.set(uri, {
      id: `lweb_${sourceMap.size + 1}`,
      title: String(s.title || domain).trim(),
      url: uri,
      domain,
      sourceOrigin: "google_search",
    });
  }

  const contextParts = [
    liveIntel.groundingContext ? liveIntel.groundingContext : "",
    inspectedUrlSections.length > 0 ? inspectedUrlSections.join("\n\n") : "",
    `============================================================\nUSER QUERY (Ground strictly in the live retrieved web sources and inspected webpages above):\n${prompt}\n============================================================`,
  ].filter(Boolean);

  return {
    groundedPrompt: contextParts.join("\n\n"),
    extracted: {
      sources: Array.from(sourceMap.values()),
      webSearchQueries: subQueries,
      urlContextStatuses,
      searchSuggestions: [],
    },
  };
}

async function buildTier3LiveFallbackPayload(
  prompt: string,
  mode: ResearchSearchMode,
  nowIso: string,
  detectedUrls: string[],
  fallback: {
    groundedPrompt: string;
    extracted: ExtractedGroundingPayload;
  }
): Promise<LiveResearchResponsePayload | null> {
  const solved = await solveUniversalQuery(prompt).catch(() => null);
  const mergedMap = new Map<string, GroundedWebSource>();
  for (const s of fallback.extracted.sources) {
    mergedMap.set(s.url, s);
  }
  const isNewsPrompt = /\b(news|headline|headlines|breaking|today|latest)\b/i.test(prompt);
  if (!isNewsPrompt || mergedMap.size === 0) {
    for (const s of solved?.sources || []) {
      const uri = String(s?.uri || "").trim();
      if (!/^https?:\/\//i.test(uri) || mergedMap.has(uri)) continue;
      mergedMap.set(uri, {
        id: `cog_${mergedMap.size + 1}`,
        title: String(s.title || extractDomain(uri)).trim(),
        url: uri,
        domain: extractDomain(uri),
        sourceOrigin: "google_search",
      });
    }
  }

  const mergedSources = Array.from(mergedMap.values());
  const rawSolvedText = solved?.text?.trim() || "";
  const isErrorNotice = rawSolvedText.startsWith("I could not reach an active AI model") || rawSolvedText.startsWith("Could not reach an active live");

  if (mergedSources.length === 0 && (!rawSolvedText || isErrorNotice)) {
    return null;
  }

  const parts: string[] = [];
  if (rawSolvedText && !isErrorNotice) {
    parts.push(rawSolvedText);
  }
  if (mergedSources.length > 0 && (!rawSolvedText || isErrorNotice)) {
    parts.push(
      `### Live Retrieved Web Sources (${nowIso.split("T")[0]})\n\n` +
        mergedSources
          .slice(0, 8)
          .map((s, idx) => `${idx + 1}. **[${s.title}](${s.url})** — \`${s.domain}\``)
          .join("\n")
    );
  }

  parts.push(
    `\n---\n*Notice: Upstream Gemini inference reported temporary high demand (503); this response was synthesized directly from live retrieved web feeds and RSS/Wikipedia/API sources at ${nowIso}.*`
  );

  return {
    answer: parts.join("\n\n"),
    modelUsed: "sarvagya-live-web-synthesizer",
    mode,
    detectedUrls,
    groundingMode: "live_web_fallback",
    timestamp: nowIso,
    sources: mergedSources,
    webSearchQueries: fallback.extracted.webSearchQueries,
    urlContextStatuses: fallback.extracted.urlContextStatuses,
    searchSuggestions: fallback.extracted.searchSuggestions || [],
  };
}

export async function runLiveResearch(req: LiveResearchTurnRequest): Promise<LiveResearchResponsePayload> {
  const prompt = String(req.prompt || "").trim();
  if (!prompt) {
    throw Object.assign(new Error("Search prompt is required."), { httpStatus: 400 });
  }
  const keyValidation = getApiKeyValidation(process.env.GEMINI_API_KEY, "gemini");
  if (!keyValidation.valid) {
    throw Object.assign(
      new Error(keyValidation.reason || "GEMINI_API_KEY is not configured on the server."),
      { httpStatus: 503 }
    );
  }

  const mode = resolveResearchMode(req.mode);
  const strictWebOnly = Boolean(req.strictWebOnly);
  const nowIso = new Date().toISOString();
  const detectedUrls = extractUrlsFromText(prompt);
  const systemInstruction = buildLiveResearchSystemInstruction(mode, nowIso, detectedUrls, strictWebOnly);
  const sanitizedHistory = sanitizeChatHistoryForGemini(req.history || []);
  const contents = [...sanitizedHistory, { role: "user", parts: [{ text: prompt }] }];

  const models = selectModelSequence(req.preferredModel, LIVE_RESEARCH_MODELS);
  let lastError: any = null;

  // Tier 1: Native @google/genai googleSearch + urlContext
  if (isNativeSearchToolAvailable()) {
    for (const model of models) {
      if (isModelRateLimited(model)) continue;
      const callStarted = Date.now();
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents,
            config: buildConfigForModel(model, systemInstruction, mode, true),
          }),
          getNativeToolTimeoutMs(model),
          "NATIVE_RESEARCH_TIMEOUT"
        );

        const latencyMs = Date.now() - callStarted;
        const answer = String(response.text || "").trim();
        if (!answer) {
          apiUsageMetrics.recordCall({
            serviceId: "google_search_grounding",
            ok: false,
            latencyMs,
            error: `Model ${model} returned an empty response.`,
          });
          lastError = new Error(`Model ${model} returned an empty response.`);
          continue;
        }

        const extracted = extractGroundingPayload(response);
        apiUsageMetrics.recordCall({ serviceId: "google_gemini_api", ok: true, latencyMs });
        apiUsageMetrics.recordCall({
          serviceId: "google_search_grounding",
          ok: extracted.sources.length > 0 || extracted.webSearchQueries.length > 0,
          latencyMs,
          ...(extracted.sources.length === 0 && extracted.webSearchQueries.length === 0
            ? { error: "No native grounding sources returned" }
            : {}),
        });

        const gate = evaluateStrictWebGatekeeper(extracted, strictWebOnly);
        if (!gate.passed) {
          console.warn(`[LiveResearch] Strict Web-Only gatekeeper deferred ${model} reply with zero web proof to Tier 2 live feeds.`);
          lastError = new StrictWebGatekeeperError(gate.reason);
          break;
        }

        return {
          answer,
          modelUsed: model,
          mode,
          detectedUrls,
          groundingMode: "native_google_search",
          timestamp: nowIso,
          ...extracted,
        };
      } catch (err: any) {
        const latencyMs = Date.now() - callStarted;
        apiUsageMetrics.recordCall({
          serviceId: "google_search_grounding",
          ok: false,
          latencyMs,
          statusCode: err?.status || err?.statusCode,
          error: String(err?.message || "Native research failed"),
        });
        if (isInvalidApiKeyError(err)) {
          const mapped = formatReadableUpstreamError(err);
          throw Object.assign(new Error(mapped.message), { httpStatus: mapped.status });
        }
        lastError = err;
        if (isSearchToolFallbackError(err)) {
          markNativeSearchToolUnavailable(undefined, err);
          console.warn(`[LiveResearch] Native search tool shifted to live web fallback (${String(err?.message || "").slice(0, 100)})`);
          break;
        }
        if (shouldCooldownModel(err)) {
          markModelRateLimited(model, getEffectiveCooldownDurationMs(err, model), err);
        }
        console.warn(`[LiveResearch] Native tool call on ${model} shifted (${String(err?.message || "").slice(0, 120)})`);
      }
    }
  }

  // Tier 2: Real-Time Server-Side Web & URL Fetch Grounding + @google/genai Synthesis
  const fallback = await gatherLiveFallbackContext(prompt, mode, detectedUrls);
  const tier2Gate = evaluateStrictWebGatekeeper(
    {
      sources: fallback.extracted.sources,
      urlContextStatuses: fallback.extracted.urlContextStatuses,
    },
    strictWebOnly
  );
  if (fallback.extracted.sources.length > 0) {
    apiUsageMetrics.recordCall({ serviceId: "google_search_grounding", ok: true, latencyMs: 1 });
  }

  if (tier2Gate.passed) {
    const fallbackContents = [
      ...sanitizedHistory,
      { role: "user", parts: [{ text: fallback.groundedPrompt }] },
    ];
    const tier2DeadlineMs = Date.now() + 12_000;

    for (const model of selectModelSequence(req.preferredModel, LIVE_SYNTHESIS_FALLBACK_MODELS)) {
      if (isModelRateLimited(model)) continue;
      const remainingMs = tier2DeadlineMs - Date.now();
      if (remainingMs < 1500) break;
      const callStarted = Date.now();
      try {
        const stepTimeoutMs = Math.min(getModelTimeoutMs(model), 6000, remainingMs);
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: fallbackContents,
            config: buildConfigForModel(model, systemInstruction, mode, false),
          }),
          stepTimeoutMs,
          "FALLBACK_RESEARCH_TIMEOUT"
        );

        const answer = String(response.text || "").trim();
        if (!answer) {
          lastError = new Error(`Model ${model} returned an empty response.`);
          continue;
        }

        recordLiveModelSuccess(model);
        apiUsageMetrics.recordCall({
          serviceId: "google_gemini_api",
          ok: true,
          latencyMs: Date.now() - callStarted,
        });

        return {
          answer,
          modelUsed: model,
          mode,
          detectedUrls,
          groundingMode: "live_web_fallback",
          timestamp: nowIso,
          ...fallback.extracted,
        };
      } catch (err: any) {
        apiUsageMetrics.recordCall({
          serviceId: "google_gemini_api",
          ok: false,
          latencyMs: Date.now() - callStarted,
          statusCode: err?.status || err?.statusCode,
          error: String(err?.message || ""),
        });
        recordLiveModelFailure(model);
        if (shouldCooldownModel(err)) {
          markModelRateLimited(model, getEffectiveCooldownDurationMs(err, model), err);
        }
        lastError = err;
      }
    }
  }

  // Tier 3: Direct Live Web Feed Synthesis when all upstream Gemini models experience transient capacity spikes
  const tier3Payload = await buildTier3LiveFallbackPayload(prompt, mode, nowIso, detectedUrls, fallback);
  if (tier3Payload) {
    const tier3Gate = evaluateStrictWebGatekeeper(
      {
        sources: tier3Payload.sources,
        urlContextStatuses: tier3Payload.urlContextStatuses,
      },
      strictWebOnly
    );
    if (tier3Gate.passed) {
      return tier3Payload;
    }
  }

  if (strictWebOnly) {
    const blocked = new StrictWebGatekeeperError(
      "Strict Web-Only gatekeeper could not retrieve verified live web sources or Google Search grounding proof for this query. Try broadening your query or retrying in a moment."
    );
    throw blocked;
  }

  const mapped = formatReadableUpstreamError(lastError);
  throw Object.assign(new Error(mapped.message), { httpStatus: mapped.status });
}

export async function streamLiveResearch(
  req: LiveResearchTurnRequest,
  handlers: {
    onChunk: (textChunk: string) => void;
    onDone: (payload: LiveResearchResponsePayload) => void;
    onError: (err: { status: number; message: string }) => void;
  }
): Promise<void> {
  const prompt = String(req.prompt || "").trim();
  if (!prompt) {
    handlers.onError({ status: 400, message: "Search prompt is required." });
    return;
  }
  const keyValidation = getApiKeyValidation(process.env.GEMINI_API_KEY, "gemini");
  if (!keyValidation.valid) {
    handlers.onError({
      status: 503,
      message: keyValidation.reason || "GEMINI_API_KEY is not configured on the server.",
    });
    return;
  }

  const mode = resolveResearchMode(req.mode);
  const strictWebOnly = Boolean(req.strictWebOnly);
  const nowIso = new Date().toISOString();
  const detectedUrls = extractUrlsFromText(prompt);
  const systemInstruction = buildLiveResearchSystemInstruction(mode, nowIso, detectedUrls, strictWebOnly);
  const sanitizedHistory = sanitizeChatHistoryForGemini(req.history || []);
  const contents = [...sanitizedHistory, { role: "user", parts: [{ text: prompt }] }];

  const models = selectModelSequence(req.preferredModel, LIVE_RESEARCH_MODELS);
  let lastError: any = null;

  // Tier 1: Stream directly with native @google/genai googleSearch + urlContext
  if (isNativeSearchToolAvailable()) {
    for (const model of models) {
      if (isModelRateLimited(model)) continue;
      const callStarted = Date.now();
      try {
        const streamPromise = ai.models.generateContentStream({
          model,
          contents,
          config: buildConfigForModel(model, systemInstruction, mode, true),
        });
        const responseStream = await withTimeout(
          streamPromise,
          getNativeToolTimeoutMs(model),
          "NATIVE_STREAM_OPEN_TIMEOUT"
        );

        let fullAnswer = "";
        const bufferedChunks: string[] = [];
        let flushedBuffer = false;
        const mergedQueries = new Set<string>();
        const mergedSourceMap = new Map<string, GroundedWebSource>();
        const mergedUrlStatuses = new Map<string, { retrievedUrl: string; status: string }>();
        const mergedSuggestionMap = new Map<string, SearchSuggestionChip>();

        const consumeStream = async () => {
          for await (const chunk of responseStream) {
            const extracted = extractGroundingPayload(chunk);
            for (const q of extracted.webSearchQueries) mergedQueries.add(q);
            for (const src of extracted.sources) {
              if (!mergedSourceMap.has(src.url)) {
                mergedSourceMap.set(src.url, src);
              } else if (src.retrievalStatus) {
                mergedSourceMap.get(src.url)!.retrievalStatus = src.retrievalStatus;
              }
            }
            for (const st of extracted.urlContextStatuses) {
              mergedUrlStatuses.set(st.retrievedUrl, st);
            }
            for (const chip of extracted.searchSuggestions) {
              if (!mergedSuggestionMap.has(chip.url)) mergedSuggestionMap.set(chip.url, chip);
            }

            const piece = chunk.text;
            if (piece) {
              fullAnswer += piece;
              if (!strictWebOnly || flushedBuffer) {
                handlers.onChunk(piece);
              } else {
                const proofNow = evaluateStrictWebGatekeeper(
                  {
                    sources: Array.from(mergedSourceMap.values()),
                    webSearchQueries: Array.from(mergedQueries),
                    urlContextStatuses: Array.from(mergedUrlStatuses.values()),
                  },
                  true
                );
                if (proofNow.passed) {
                  flushedBuffer = true;
                  for (const prev of bufferedChunks) handlers.onChunk(prev);
                  bufferedChunks.length = 0;
                  handlers.onChunk(piece);
                } else {
                  bufferedChunks.push(piece);
                }
              }
            }
          }
        };

        await withTimeout(
          consumeStream(),
          getNativeToolTimeoutMs(model) + 6000,
          "NATIVE_STREAM_READ_TIMEOUT"
        );

        const latencyMs = Date.now() - callStarted;

        if (!fullAnswer.trim()) {
          lastError = new Error(`Model ${model} streamed an empty response.`);
          continue;
        }

        const finalTier1Payload: LiveResearchResponsePayload = {
          answer: fullAnswer,
          modelUsed: model,
          mode,
          detectedUrls,
          groundingMode: "native_google_search",
          timestamp: nowIso,
          sources: Array.from(mergedSourceMap.values()),
          webSearchQueries: Array.from(mergedQueries),
          urlContextStatuses: Array.from(mergedUrlStatuses.values()),
          searchSuggestions: Array.from(mergedSuggestionMap.values()),
        };

        const gate = evaluateStrictWebGatekeeper(finalTier1Payload, strictWebOnly);
        if (!gate.passed) {
          apiUsageMetrics.recordCall({
            serviceId: "google_search_grounding",
            ok: false,
            latencyMs,
            error: "Strict Web-Only stream received zero grounding proof; escalating to live feeds.",
          });
          lastError = new StrictWebGatekeeperError(gate.reason);
          break;
        }

        if (bufferedChunks.length > 0) {
          for (const prev of bufferedChunks) handlers.onChunk(prev);
        }

        apiUsageMetrics.recordCall({ serviceId: "google_gemini_api", ok: true, latencyMs });
        apiUsageMetrics.recordCall({
          serviceId: "google_search_grounding",
          ok: finalTier1Payload.sources.length > 0 || finalTier1Payload.webSearchQueries.length > 0,
          latencyMs,
        });

        handlers.onDone(finalTier1Payload);
        return;
      } catch (err: any) {
        apiUsageMetrics.recordCall({
          serviceId: "google_search_grounding",
          ok: false,
          latencyMs: Date.now() - callStarted,
          statusCode: err?.status || err?.statusCode,
          error: String(err?.message || ""),
        });
        if (isInvalidApiKeyError(err)) {
          handlers.onError(formatReadableUpstreamError(err));
          return;
        }
        lastError = err;
        if (isSearchToolFallbackError(err)) {
          markNativeSearchToolUnavailable();
          break;
        }
        if (shouldCooldownModel(err)) {
          markModelRateLimited(model, getEffectiveCooldownDurationMs(err, model), err);
        }
      }
    }
  }

  // Tier 2: Real-Time Server-Side Web & URL Fetch Grounding + @google/genai Streaming
  const fallback = await withTimeout(
    gatherLiveFallbackContext(prompt, mode, detectedUrls),
    5000,
    "FALLBACK_WEB_GATHER_TIMEOUT"
  ).catch(() => ({
    groundedPrompt: prompt,
    extracted: {
      sources: [],
      webSearchQueries: [prompt],
      urlContextStatuses: [],
      searchSuggestions: [],
    },
  }));

  const tier2Gate = evaluateStrictWebGatekeeper(
    {
      sources: fallback.extracted.sources,
      urlContextStatuses: fallback.extracted.urlContextStatuses,
    },
    strictWebOnly
  );
  if (fallback.extracted.sources.length > 0) {
    apiUsageMetrics.recordCall({ serviceId: "google_search_grounding", ok: true, latencyMs: 1 });
  }

  if (tier2Gate.passed) {
    const fallbackContents = [
      ...sanitizedHistory,
      { role: "user", parts: [{ text: fallback.groundedPrompt }] },
    ];
    const streamTier2DeadlineMs = Date.now() + 14_000;

    for (const model of selectModelSequence(req.preferredModel, LIVE_SYNTHESIS_FALLBACK_MODELS)) {
      if (isModelRateLimited(model)) continue;
      const remainingMs = streamTier2DeadlineMs - Date.now();
      if (remainingMs < 1500) break;
      const callStarted = Date.now();
      try {
        const responseStream = await withTimeout(
          ai.models.generateContentStream({
            model,
            contents: fallbackContents,
            config: buildConfigForModel(model, systemInstruction, mode, false),
          }),
          Math.min(6000, remainingMs),
          "FALLBACK_STREAM_OPEN_TIMEOUT"
        );

        let fullAnswer = "";
        const consumeFallback = async () => {
          for await (const chunk of responseStream) {
            const piece = chunk.text;
            if (piece) {
              fullAnswer += piece;
              handlers.onChunk(piece);
            }
          }
        };

        await withTimeout(
          consumeFallback(),
          Math.min(getModelTimeoutMs(model), 12000),
          "FALLBACK_STREAM_READ_TIMEOUT"
        );

        if (!fullAnswer.trim()) {
          lastError = new Error(`Model ${model} streamed an empty response.`);
          continue;
        }

        recordLiveModelSuccess(model);
        apiUsageMetrics.recordCall({
          serviceId: "google_gemini_api",
          ok: true,
          latencyMs: Date.now() - callStarted,
        });

        handlers.onDone({
          answer: fullAnswer,
          modelUsed: model,
          mode,
          detectedUrls,
          groundingMode: "live_web_fallback",
          timestamp: nowIso,
          ...fallback.extracted,
        });
        return;
      } catch (err: any) {
        apiUsageMetrics.recordCall({
          serviceId: "google_gemini_api",
          ok: false,
          latencyMs: Date.now() - callStarted,
          statusCode: err?.status || err?.statusCode,
          error: String(err?.message || ""),
        });
        recordLiveModelFailure(model);
        if (shouldCooldownModel(err)) {
          markModelRateLimited(model, getEffectiveCooldownDurationMs(err, model), err);
        }
        lastError = err;
      }
    }
  }

  // Tier 3: Direct Live Web Feed Synthesis when all upstream Gemini models experience transient capacity spikes
  const tier3Payload = await buildTier3LiveFallbackPayload(prompt, mode, nowIso, detectedUrls, fallback);
  if (tier3Payload) {
    const tier3Gate = evaluateStrictWebGatekeeper(
      {
        sources: tier3Payload.sources,
        urlContextStatuses: tier3Payload.urlContextStatuses,
      },
      strictWebOnly
    );
    if (tier3Gate.passed) {
      handlers.onChunk(tier3Payload.answer);
      handlers.onDone(tier3Payload);
      return;
    }
  }

  if (strictWebOnly) {
    handlers.onError({
      status: 422,
      message:
        "Strict Web-Only gatekeeper blocked ungrounded output: no verified live web sources or Google Search grounding proof could be retrieved for this query.",
    });
    return;
  }

  handlers.onError(formatReadableUpstreamError(lastError));
}
