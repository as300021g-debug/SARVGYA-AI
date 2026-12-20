// ============================================================================
// SARVAGYA AI — GOOGLE GEMINI PROVIDER (`server/ai/providers/GeminiProvider.ts`)
// Wraps Google GenAI SDK with live search grounding, real-time web context injection,
// realistic timeouts, and seamless failover across verified Gemini models
// ============================================================================

import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import {
  executeGroundedQuery,
  mergeUniqueSources,
  prepareLivePromptForGemini,
  StrictWebGatekeeperError,
  type LiveSource,
} from "../../services/liveWebGrounding.ts";
import { apiUsageMetrics } from "../../services/apiUsageMetrics.ts";
import {
  evaluateStrictWebGatekeeper,
  extractGroundingPayload,
  type SearchSuggestionChip,
} from "../../services/liveResearchHelpers.ts";
import { buildMultimodalUserParts } from "../attachmentHelpers.ts";
import {
  buildGeminiCandidateModels,
  FAST_LIVE_FALLBACK_GEMINI_MODEL,
  getApiKeyValidation,
  getEffectiveCooldownDurationMs,
  getModelTimeoutMs,
  getNativeToolTimeoutMs,
  isModelRateLimited,
  isNativeSearchToolAvailable,
  isSearchToolFallbackError,
  isZeroQuotaError,
  LIVE_FLASH_LITE_POOL,
  LIVE_WORKHORSE_GEMINI_MODEL,
  markModelRateLimited,
  markNativeSearchToolUnavailable,
  PRIMARY_GEMINI_MODEL,
  prioritizeHealthyModels,
  QUOTA_COOLDOWN_MS,
  recordLiveModelFailure,
  recordLiveModelSuccess,
  sanitizeErrorReason,
  sanitizeGenerateConfig,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
  shouldCooldownModel,
  withTimeout,
} from "../quotaGuard.ts";
import type { ConnectivityState } from "../../services/globalConnectivityEngine.ts";
import { classifyErrorToState } from "../../services/globalConnectivityEngine.ts";
import type {
  AIProvider,
  AIProviderName,
  AIRequest,
  AIResult,
  AIStreamChunk,
  DetailedAvailability,
  ProviderHealth,
} from "./AIProvider.ts";

export class GeminiProvider implements AIProvider {
  public readonly name: AIProviderName = "gemini";
  public readonly defaultModel: string = PRIMARY_GEMINI_MODEL;

  private ai: GoogleGenAI | null = null;
  private apiKeyPresent: boolean = false;
  private keyValidationState: "CONFIGURED" | "CONFIGURATION_REQUIRED" | "PLACEHOLDER_VALUE" | "INVALID_CONFIGURATION" = "CONFIGURATION_REQUIRED";
  private keyValidationReason: string | null = null;
  private lastKeySeen: string = "";
  private authFailed: boolean = false;
  private reachable: boolean | null = null;
  private catalogCheckedAt: number = 0;
  private catalogVerified: boolean = false;
  private discoveredModels: string[] = [];
  private generationSucceeded: boolean | null = null;
  private lastSuccessAt: string | null = null;
  private lastError: string | null = null;

  constructor() {
    this.refreshClient();
  }

  public refreshClient(customKey?: string): void {
    const rawKey = (customKey !== undefined ? customKey : process.env.GEMINI_API_KEY || "").trim();
    const validation = getApiKeyValidation(rawKey, "gemini");
    if (rawKey !== this.lastKeySeen) {
      this.authFailed = false;
      this.reachable = null;
      this.catalogCheckedAt = 0;
      this.catalogVerified = false;
      this.discoveredModels = [];
      this.generationSucceeded = null;
      this.lastError = null;
      this.lastKeySeen = rawKey;
    }
    this.keyValidationState = validation.status;
    this.keyValidationReason = validation.reason || null;
    this.apiKeyPresent = validation.valid;
    this.ai = validation.valid
      ? new GoogleGenAI({
          apiKey: rawKey,
          apiVersion: "v1beta",
          httpOptions: {
            timeout: 30000,
            headers: {
              "User-Agent": "aistudio-build",
            },
          },
        })
      : null;
  }

  public async isAvailable(): Promise<boolean> {
    this.refreshClient();
    return this.apiKeyPresent && !this.authFailed;
  }

  public async listCatalogModels(force: boolean = false): Promise<{
    models: string[];
    verified: boolean;
    error?: string;
  }> {
    this.refreshClient();
    if (!this.apiKeyPresent) {
      return {
        models: [],
        verified: false,
        error: this.keyValidationReason || "GEMINI_API_KEY not configured",
      };
    }
    if (!force && this.catalogCheckedAt && Date.now() - this.catalogCheckedAt < 5 * 60_000) {
      return {
        models: [...this.discoveredModels],
        verified: this.catalogVerified,
        ...(this.lastError ? { error: this.lastError } : {}),
      };
    }

    try {
      if (!this.ai) {
        return { models: [], verified: false, error: this.keyValidationReason || "GEMINI_API_KEY not configured." };
      }
      const pager: any = await withTimeout(this.ai.models.list(), 5000, "GEMINI_CATALOG_TIMEOUT");
      this.catalogCheckedAt = Date.now();
      const ids: string[] = [];
      const items = Array.isArray(pager?.page) ? pager.page : Array.isArray(pager) ? pager : [];
      for (const m of items) {
        const name = String(m?.name || "").replace(/^models\//, "");
        if (name) ids.push(name);
      }
      if (ids.length === 0 && pager && typeof pager[Symbol.asyncIterator] === "function") {
        for await (const m of pager) {
          const name = String((m as any)?.name || "").replace(/^models\//, "");
          if (name) ids.push(name);
          if (ids.length >= 60) break;
        }
      }
      if (ids.length > 0) {
        this.discoveredModels = ids;
        this.catalogVerified = true;
        this.reachable = true;
        this.authFailed = false;
        this.lastError = null;
        this.lastSuccessAt = new Date().toISOString();
      } else {
        this.catalogVerified = false;
        this.lastError = "Gemini catalog returned zero models";
      }
    } catch (err: any) {
      this.catalogCheckedAt = Date.now();
      this.catalogVerified = false;
      const classified = classifyErrorToState(err);
      this.lastError = classified.message;
      if (classified.state === "AUTHENTICATION_FAILED") {
        this.authFailed = true;
        this.reachable = true;
      } else {
        this.reachable = false;
      }
    }
    return {
      models: [...this.discoveredModels],
      verified: this.catalogVerified,
      ...(this.lastError ? { error: this.lastError } : {}),
    };
  }

  public recordGenerationOutcome(success: boolean, err?: any): void {
    this.generationSucceeded = success;
    if (success) {
      this.reachable = true;
      this.authFailed = false;
      this.lastError = null;
      this.lastSuccessAt = new Date().toISOString();
    } else if (err) {
      const classified = classifyErrorToState(err);
      this.lastError = classified.message;
      if (classified.state === "AUTHENTICATION_FAILED") {
        this.authFailed = true;
      }
    }
  }

  public async getDetailedAvailability(requestedModel?: string): Promise<DetailedAvailability> {
    const nowIso = new Date().toISOString();
    this.refreshClient();
    if (this.apiKeyPresent && !this.catalogCheckedAt) {
      await this.listCatalogModels(false);
    }
    const targetModel = (requestedModel || this.defaultModel).trim();
    const requestedModelAvailable =
      this.catalogVerified && this.discoveredModels.length > 0
        ? this.discoveredModels.includes(targetModel)
        : null;

    let state: ConnectivityState = "UNAVAILABLE";
    if (!this.apiKeyPresent) {
      state =
        this.keyValidationState === "PLACEHOLDER_VALUE"
          ? "PLACEHOLDER_VALUE"
          : this.keyValidationState === "INVALID_CONFIGURATION"
          ? "INVALID_CONFIGURATION"
          : "CONFIGURATION_REQUIRED";
    } else if (this.authFailed) {
      state = "AUTHENTICATION_FAILED";
    } else if (this.lastError && /429|rate|quota/i.test(this.lastError)) {
      state = "RATE_LIMITED";
    } else if (this.reachable === false) {
      state = this.discoveredModels.length > 0 ? "STALE_DATA" : "CONNECTION_ERROR";
    } else if (this.catalogVerified || this.generationSucceeded === true) {
      state = "CONNECTED";
    } else {
      state = "UNAVAILABLE";
    }

    return {
      provider: "gemini",
      state,
      keyConfigured: this.apiKeyPresent,
      authSucceeded: !this.apiKeyPresent ? null : this.authFailed ? false : this.catalogVerified || this.generationSucceeded === true ? true : null,
      reachable: !this.apiKeyPresent ? null : this.reachable,
      catalogRetrieved: !this.apiKeyPresent ? null : this.catalogVerified,
      requestedModelAvailable,
      generationSucceeded: this.generationSucceeded,
      activeModel: targetModel,
      discoveredModels: this.discoveredModels.slice(0, 30),
      lastCheckedAt: nowIso,
      lastSuccessAt: this.lastSuccessAt,
      lastError: !this.apiKeyPresent ? this.keyValidationReason : this.lastError,
    };
  }

  public async getHealth(): Promise<ProviderHealth> {
    const detailed = await this.getDetailedAvailability(this.defaultModel);
    return {
      provider: "gemini",
      name: "Google Gemini Frontier Series",
      isConfigured: detailed.keyConfigured && !this.authFailed,
      isHealthy: detailed.state === "CONNECTED",
      state: detailed.state,
      preferredModel: this.defaultModel,
      supportedCapabilities: [
        "frontier_reasoning",
        "multimodal_vision_audio",
        "google_search_grounding",
        "google_maps_grounding",
        "code_execution",
        "high_thinking",
        "streaming",
      ],
      catalogVerified: this.catalogVerified,
      discoveredModels: this.discoveredModels.slice(0, 12),
      lastChecked: detailed.lastCheckedAt,
      lastError: detailed.lastError || undefined,
      detailedAvailability: detailed,
      statusMessage: !detailed.keyConfigured
        ? detailed.state === "PLACEHOLDER_VALUE"
          ? `GEMINI_API_KEY contains a placeholder value (${detailed.lastError || "replace with real key"})`
          : detailed.state === "INVALID_CONFIGURATION"
          ? `GEMINI_API_KEY is malformed (${detailed.lastError || "invalid key format"})`
          : "GEMINI_API_KEY not configured"
        : detailed.state === "AUTHENTICATION_FAILED"
        ? `Gemini authentication failed: ${detailed.lastError}`
        : detailed.state === "CONNECTED"
        ? `Connected & verified via live catalog (${this.discoveredModels.length} models)`
        : detailed.lastError || "Key configured — live verification pending",
    };
  }

  private buildContents(request: AIRequest, overridePromptText?: string): {
    contents: any[];
    systemSecuritySuffix: string;
    combinedPromptText: string;
  } {
    const contents: any[] = [];
    if (request.context && request.context.length > 0) {
      for (const msg of request.context) {
        const txt = String(msg.content || "").trim();
        if (!txt) continue;
        contents.push({
          role: msg.role === "assistant" || msg.role === "model" ? "model" : "user",
          parts: [{ text: txt }],
        });
      }
    }

    const built = buildMultimodalUserParts(
      overridePromptText !== undefined ? overridePromptText : request.message,
      request.attachments
    );
    contents.push({ role: "user", parts: built.parts });
    return {
      contents,
      systemSecuritySuffix: built.systemSecuritySuffix,
      combinedPromptText: built.combinedPromptText,
    };
  }

  private buildThinkingConfig(model: string, effort: string) {
    if (model.includes("flash-lite")) {
      return { thinkingLevel: ThinkingLevel.MINIMAL };
    }
    const isMax = effort === "xhigh" || effort === "max";
    const isHigh = effort === "high" || isMax;
    if (model.includes("pro")) {
      return {
        thinkingLevel: isHigh ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
      };
    }
    return { thinkingLevel: isHigh ? ThinkingLevel.HIGH : ThinkingLevel.LOW };
  }

  public async generate(request: AIRequest): Promise<AIResult> {
    const start = Date.now();
    const rawRequested = request.model || this.defaultModel;
    const allowCascade = request.allowFallback !== false || rawRequested === "auto";
    const baseCandidates = buildGeminiCandidateModels(rawRequested, { allowFallback: allowCascade });
    const candidateModels = allowCascade
      ? prioritizeHealthyModels([
          ...baseCandidates,
          ...LIVE_FLASH_LITE_POOL,
          "gemini-3.5-flash",
        ])
      : baseCandidates;

    const effort = request.reasoningEffort || "medium";
    const isMaxThinking = effort === "xhigh" || effort === "max";
    const isHighThinking = effort === "high" || isMaxThinking;
    const speedMaxTokens =
      typeof request.maxOutputTokens === "number"
        ? request.maxOutputTokens
        : request.speedTier === "ultrafast"
        ? 1200
        : request.speedTier === "fast"
        ? 2400
        : undefined;

    const strictWebOnly = Boolean(request.strictWebOnly);
    const rawBuilt = this.buildContents(request);
    const searchEnabled = strictWebOnly ? true : request.enableSearch !== false;
    const livePrepPromise = prepareLivePromptForGemini(
      rawBuilt.combinedPromptText || request.message,
      searchEnabled
    );
    let cachedLivePrep: Awaited<ReturnType<typeof prepareLivePromptForGemini>> | null = null;
    const getLivePrep = async (maxWaitMs?: number) => {
      if (cachedLivePrep) return cachedLivePrep;
      if (typeof maxWaitMs === "number") {
        const raced = await Promise.race([
          livePrepPromise,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), maxWaitMs)),
        ]);
        if (raced) {
          cachedLivePrep = raced;
          return raced;
        }
        return null;
      }
      cachedLivePrep = await livePrepPromise;
      return cachedLivePrep;
    };

    const todayStr = new Date().toISOString().split("T")[0];
    const buildSystemInstruction = (groundingRule?: string) =>
      [
        request.systemInstructions,
        groundingRule ||
          (searchEnabled
            ? `CRITICAL ACCURACY RULE (Today: ${todayStr}): Use live Google Search to ground current facts and cite sources.`
            : `Today's date is ${todayStr}.`),
        strictWebOnly
          ? "STRICT WEB-ONLY GATEKEEPER: You MUST ground every factual claim in live Google Search or verified live web sources. Do NOT answer from static training memory."
          : "",
        rawBuilt.systemSecuritySuffix,
      ]
        .filter(Boolean)
        .join("\n\n");

    const hasHealthyCandidate = candidateModels.some((m) => !isModelRateLimited(m));

    for (let idx = 0; idx < candidateModels.length; idx++) {
      const model = candidateModels[idx];
      if (candidateModels.length > 1 && hasHealthyCandidate && isModelRateLimited(model)) {
        continue;
      }

      const tryNativeSearch =
        (strictWebOnly || searchEnabled) && isNativeSearchToolAvailable();
      const searchModes = tryNativeSearch ? [true, false] : [false];

      for (const withSearch of searchModes) {
        const callStarted = Date.now();
        try {
          const livePrep = withSearch
            ? null
            : await getLivePrep(strictWebOnly ? undefined : 650);
          const targetBuilt =
            !withSearch && livePrep && livePrep.liveSources.length > 0
              ? this.buildContents(request, livePrep.enhancedUserText)
              : rawBuilt;

          const rawConfig: any = {
            systemInstruction: buildSystemInstruction(livePrep?.groundingRule) || undefined,
            temperature: request.temperature ?? 0.5,
            ...(typeof request.topP === "number" ? { topP: request.topP } : {}),
            ...(typeof speedMaxTokens === "number" ? { maxOutputTokens: speedMaxTokens } : {}),
            thinkingConfig: this.buildThinkingConfig(model, effort),
          };

          if (withSearch) {
            rawConfig.tools = [{ googleSearch: {} }];
          }

          const config = sanitizeGenerateConfig(model, rawConfig);
          const hasFallbackRemaining = idx < candidateModels.length - 1;
          const isExplicitHighThinking = effort === "high" || effort === "xhigh" || effort === "max";
          const baseTimeoutMs = withSearch ? getNativeToolTimeoutMs(model) : getModelTimeoutMs(model);
          const timeoutMs = hasFallbackRemaining
            ? Math.min(baseTimeoutMs, isExplicitHighThinking ? 7_500 : 5_000)
            : baseTimeoutMs;
          const targetContents = targetBuilt.contents;

          if (!this.ai) {
            throw new Error(this.keyValidationReason || "GEMINI_API_KEY is not configured.");
          }
          const response: any = await withTimeout(
            this.ai.models.generateContent({
              model,
              contents: targetContents,
              ...(config ? { config } : {}),
            }),
            timeoutMs,
            withSearch ? "SEARCH_TIMEOUT" : "CALL_TIMEOUT"
          );

          const latencyMs = Date.now() - callStarted;
          const text = String(response.text || "").trim();
          if (!text) continue;

          const extracted = extractGroundingPayload(response);
          const nativeSources: LiveSource[] = extracted.sources.map((s) => ({
            title: s.title || s.url,
            uri: s.url,
          }));

          const settledPrep = livePrep || (await getLivePrep(strictWebOnly ? undefined : 450));
          const sources = mergeUniqueSources(nativeSources, settledPrep?.liveSources);
          apiUsageMetrics.recordCall({ serviceId: "google_gemini_api", ok: true, latencyMs });
          if (sources.length > 0 || extracted.webSearchQueries.length > 0) {
            apiUsageMetrics.recordCall({ serviceId: "google_search_grounding", ok: true, latencyMs });
          }

          const gate = evaluateStrictWebGatekeeper(
            {
              sources: sources.map((s) => ({ url: s.uri })),
              webSearchQueries: extracted.webSearchQueries,
              urlContextStatuses: extracted.urlContextStatuses,
            },
            strictWebOnly
          );
          if (!gate.passed) {
            continue;
          }

          recordLiveModelSuccess(model);
          this.recordGenerationOutcome(true);
          return {
            provider: "gemini",
            model,
            text,
            sources,
            webSearchQueries: extracted.webSearchQueries,
            searchSuggestions: extracted.searchSuggestions,
            latencyMs: Date.now() - start,
            executionMode:
              sources.length > 0 ? "live_gemini_search_grounded" : "live_gemini_inference",
            reasoningSummary: isHighThinking
              ? `${model} High Thinking Verified`
              : `${model} Multimodal Inference`,
          };
        } catch (err: any) {
          apiUsageMetrics.recordCall({
            serviceId: "google_gemini_api",
            ok: false,
            latencyMs: Date.now() - callStarted,
            statusCode: err?.status || err?.statusCode,
            error: sanitizeErrorReason(err),
          });
          const errMsg = String(err?.message || err?.status || err?.code || err).toLowerCase();
          const isExplicitToolUnsupported =
            withSearch &&
            (errMsg.includes("google_search") ||
              errMsg.includes("search grounding") ||
              errMsg.includes("invalid_argument") ||
              errMsg.includes("not supported"));
          if (isExplicitToolUnsupported) {
            markNativeSearchToolUnavailable(undefined, err);
            console.debug(`[GeminiProvider] Native search tool shifted cleanly to live web injection`);
            continue;
          }
          if (withSearch && isSearchToolFallbackError(err)) {
            markNativeSearchToolUnavailable(undefined, err);
            console.debug(`[GeminiProvider] Native search tool shifted cleanly to live web injection`);
            continue;
          }
          if (shouldCooldownModel(err)) {
            markModelRateLimited(model, getEffectiveCooldownDurationMs(err, model), err);
            const isHardFail = isZeroQuotaError(err) || /timeout|404|403|not_found|permission|forbidden/i.test(errMsg);
            recordLiveModelFailure(model, isZeroQuotaError(err) ? QUOTA_COOLDOWN_MS : isHardFail ? 5 * 60_000 : undefined);
            console.debug(`[GeminiProvider] ${model} shifted (${sanitizeErrorReason(err)})`);
            break;
          }
          recordLiveModelFailure(model);
          console.debug(`[GeminiProvider] ${model} fallback (${sanitizeErrorReason(err)})`);
        }
      }
    }

    const fallbackPrep = await getLivePrep(1200);
    const grounded = await executeGroundedQuery({
      prompt: rawBuilt.combinedPromptText || request.message,
      preferredModel: PRIMARY_GEMINI_MODEL,
      systemInstruction: buildSystemInstruction(fallbackPrep?.groundingRule) || undefined,
      temperature: request.temperature,
      topP: request.topP,
      maxOutputTokens: request.maxOutputTokens,
      enableNativeSearch: strictWebOnly ? true : request.enableSearch !== false,
      strictWebOnly,
      attachments: request.attachments,
      chatHistory: request.context
        ?.filter((c) => c.content)
        .map((c) => ({
          role: c.role === "model" || c.role === "assistant" ? "model" : "user",
          parts: [{ text: c.content }],
        })),
    });

    const finalSources = mergeUniqueSources(grounded.sources, fallbackPrep?.liveSources);
    const finalGate = evaluateStrictWebGatekeeper(
      {
        sources: finalSources.map((s) => ({ url: s.uri })),
        webSearchQueries: grounded.webSearchQueries,
      },
      strictWebOnly
    );
    if (!finalGate.passed) {
      throw new StrictWebGatekeeperError(finalGate.reason);
    }

    this.recordGenerationOutcome(true);
    return {
      provider: "gemini",
      model: grounded.modelUsed,
      text: grounded.reply,
      sources: finalSources,
      webSearchQueries: grounded.webSearchQueries,
      searchSuggestions: grounded.searchSuggestions,
      latencyMs: Date.now() - start,
      executionMode: grounded.executionMode as any,
      reasoningSummary: "SARVAGYA Live Grounded Intelligence Synthesis",
    };
  }

  public async generateStream(
    request: AIRequest,
    onChunk: (chunk: AIStreamChunk) => void
  ): Promise<AIResult> {
    const start = Date.now();
    const requestId = request.requestId || `req-gemini-${Date.now()}`;
    let sequence = 0;
    const rawRequested = request.model || this.defaultModel;
    const allowCascade = request.allowFallback !== false || rawRequested === "auto";
    const baseCandidates = buildGeminiCandidateModels(rawRequested, { allowFallback: allowCascade });
    const candidateModels = allowCascade
      ? prioritizeHealthyModels([
          ...baseCandidates,
          ...LIVE_FLASH_LITE_POOL,
          "gemini-3.5-flash",
        ])
      : baseCandidates;

    const effort = request.reasoningEffort || "medium";
    const speedMaxTokens =
      typeof request.maxOutputTokens === "number"
        ? request.maxOutputTokens
        : request.speedTier === "ultrafast"
        ? 1200
        : request.speedTier === "fast"
        ? 2400
        : undefined;

    const strictWebOnly = Boolean(request.strictWebOnly);
    const rawBuilt = this.buildContents(request);
    const searchEnabled = strictWebOnly ? true : request.enableSearch !== false;
    const livePrepPromise = prepareLivePromptForGemini(
      rawBuilt.combinedPromptText || request.message,
      searchEnabled
    );
    let cachedLivePrep: Awaited<ReturnType<typeof prepareLivePromptForGemini>> | null = null;
    const getLivePrep = async (maxWaitMs?: number) => {
      if (cachedLivePrep) return cachedLivePrep;
      if (typeof maxWaitMs === "number") {
        const raced = await Promise.race([
          livePrepPromise,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), maxWaitMs)),
        ]);
        if (raced) {
          cachedLivePrep = raced;
          return raced;
        }
        return null;
      }
      cachedLivePrep = await livePrepPromise;
      return cachedLivePrep;
    };

    const todayStr = new Date().toISOString().split("T")[0];
    const buildSystemInstruction = (groundingRule?: string) =>
      [
        request.systemInstructions,
        groundingRule ||
          (searchEnabled
            ? `CRITICAL ACCURACY RULE (Today: ${todayStr}): Use live Google Search to ground current facts and cite sources.`
            : `Today's date is ${todayStr}.`),
        strictWebOnly
          ? "STRICT WEB-ONLY GATEKEEPER: You MUST ground every factual claim in live Google Search or verified live web sources. Do NOT answer from static training memory."
          : "",
        rawBuilt.systemSecuritySuffix,
      ]
        .filter(Boolean)
        .join("\n\n");

    const hasHealthyCandidate = candidateModels.some((m) => !isModelRateLimited(m));

    for (let idx = 0; idx < candidateModels.length; idx++) {
      const model = candidateModels[idx];
      if (candidateModels.length > 1 && hasHealthyCandidate && isModelRateLimited(model)) {
        continue;
      }

      const tryNativeSearch =
        (strictWebOnly || searchEnabled) && isNativeSearchToolAvailable();
      const searchModes = tryNativeSearch ? [true, false] : [false];

      for (const withSearch of searchModes) {
        const callStarted = Date.now();
        try {
          const livePrep = withSearch
            ? null
            : await getLivePrep(strictWebOnly ? undefined : 650);
          const targetBuilt =
            !withSearch && livePrep && livePrep.liveSources.length > 0
              ? this.buildContents(request, livePrep.enhancedUserText)
              : rawBuilt;

          const rawConfig: any = {
            systemInstruction: buildSystemInstruction(livePrep?.groundingRule) || undefined,
            temperature: request.temperature ?? 0.5,
            ...(typeof request.topP === "number" ? { topP: request.topP } : {}),
            ...(typeof speedMaxTokens === "number" ? { maxOutputTokens: speedMaxTokens } : {}),
            thinkingConfig: this.buildThinkingConfig(model, effort),
          };

          if (withSearch) {
            rawConfig.tools = [{ googleSearch: {} }];
          }

          const config = sanitizeGenerateConfig(model, rawConfig);
          const hasFallbackRemaining = idx < candidateModels.length - 1;
          const isExplicitHighThinking = effort === "high" || effort === "xhigh" || effort === "max";
          const baseTimeoutMs = withSearch ? getNativeToolTimeoutMs(model) : getModelTimeoutMs(model);
          const firstStepTimeoutMs = hasFallbackRemaining
            ? Math.min(baseTimeoutMs, isExplicitHighThinking ? 6_500 : 4_500)
            : baseTimeoutMs;
          const targetContents = targetBuilt.contents;

          if (!this.ai) {
            throw new Error(this.keyValidationReason || "GEMINI_API_KEY is not configured.");
          }
          const responseStream = await withTimeout(
            this.ai.models.generateContentStream({
              model,
              contents: targetContents,
              ...(config ? { config } : {}),
            }),
            firstStepTimeoutMs,
            withSearch ? "SEARCH_TIMEOUT" : "STREAM_TIMEOUT"
          );

          const iterator = responseStream[Symbol.asyncIterator]();
          const firstStep = await withTimeout(
            iterator.next(),
            firstStepTimeoutMs,
            withSearch ? "SEARCH_TIMEOUT" : "STREAM_TIMEOUT"
          );

          let accumulated = "";
          const bufferedTokens: string[] = [];
          let flushedStrict = !strictWebOnly || Boolean(livePrep && livePrep.liveSources.length > 0);
          const nativeSources: LiveSource[] = [];
          const webSearchQueries = new Set<string>();
          const suggestionMap = new Map<string, SearchSuggestionChip>();

          const flushBuffered = () => {
            flushedStrict = true;
            for (const tok of bufferedTokens) {
              sequence++;
              onChunk({
                requestId,
                sequence,
                provider: "gemini",
                model,
                token: tok,
              });
            }
            bufferedTokens.length = 0;
          };

          const processChunk = (chunk: any) => {
            if (!chunk) return;
            const extracted = extractGroundingPayload(chunk);
            for (const q of extracted.webSearchQueries) webSearchQueries.add(q);
            for (const src of extracted.sources) {
              if (!nativeSources.some((s) => s.uri === src.url)) {
                nativeSources.push({ title: src.title || src.url, uri: src.url });
              }
            }
            for (const chip of extracted.searchSuggestions) {
              if (!suggestionMap.has(chip.url)) suggestionMap.set(chip.url, chip);
            }

            if (!flushedStrict && (nativeSources.length > 0 || webSearchQueries.size > 0)) {
              flushBuffered();
            }

            const textChunk = chunk.text || "";
            if (textChunk) {
              accumulated += textChunk;
              if (flushedStrict) {
                sequence++;
                onChunk({
                  requestId,
                  sequence,
                  provider: "gemini",
                  model,
                  token: textChunk,
                });
              } else {
                bufferedTokens.push(textChunk);
              }
            }
          };

          if (!firstStep.done) {
            processChunk(firstStep.value);
            while (true) {
              const step = await withTimeout(iterator.next(), 20_000, "STREAM_TIMEOUT");
              if (step.done) break;
              processChunk(step.value);
            }
          }

          const latencyMs = Date.now() - callStarted;
          if (!accumulated.trim()) {
            throw new Error("No tokens yielded by generateContentStream");
          }

          const settledPrep =
            livePrep || (await getLivePrep(strictWebOnly && nativeSources.length === 0 ? undefined : 450));
          const mergedSources = mergeUniqueSources(nativeSources, settledPrep?.liveSources);
          const queriesList = Array.from(webSearchQueries);
          const suggestionsList = Array.from(suggestionMap.values());

          const gate = evaluateStrictWebGatekeeper(
            {
              sources: mergedSources.map((s) => ({ url: s.uri })),
              webSearchQueries: queriesList,
            },
            strictWebOnly
          );
          if (!gate.passed) {
            apiUsageMetrics.recordCall({
              serviceId: "google_search_grounding",
              ok: false,
              latencyMs,
              error: "Strict Web-Only stream produced zero proof",
            });
            continue;
          }

          if (bufferedTokens.length > 0) flushBuffered();

          apiUsageMetrics.recordCall({ serviceId: "google_gemini_api", ok: true, latencyMs });
          if (mergedSources.length > 0 || queriesList.length > 0) {
            apiUsageMetrics.recordCall({ serviceId: "google_search_grounding", ok: true, latencyMs });
          }

          onChunk({
            requestId,
            sequence: sequence + 1,
            provider: "gemini",
            model,
            isComplete: true,
            sources: mergedSources,
            webSearchQueries: queriesList,
            searchSuggestions: suggestionsList,
          });

          recordLiveModelSuccess(model);
          this.recordGenerationOutcome(true);
          return {
            provider: "gemini",
            model,
            text: accumulated,
            sources: mergedSources,
            webSearchQueries: queriesList,
            searchSuggestions: suggestionsList,
            latencyMs: Date.now() - start,
            executionMode:
              mergedSources.length > 0
                ? "live_gemini_search_grounded_stream"
                : "live_gemini_stream",
          };
        } catch (err: any) {
          apiUsageMetrics.recordCall({
            serviceId: "google_gemini_api",
            ok: false,
            latencyMs: Date.now() - callStarted,
            statusCode: err?.status || err?.statusCode,
            error: sanitizeErrorReason(err),
          });
          const errMsg = String(err?.message || err?.status || err?.code || err).toLowerCase();
          const isExplicitToolUnsupported =
            withSearch &&
            (errMsg.includes("google_search") ||
              errMsg.includes("search grounding") ||
              errMsg.includes("invalid_argument") ||
              errMsg.includes("not supported"));
          if (isExplicitToolUnsupported) {
            markNativeSearchToolUnavailable(undefined, err);
            console.debug(`[GeminiProvider] Stream search tool shifted cleanly to live web injection`);
            continue;
          }
          if (withSearch && isSearchToolFallbackError(err)) {
            markNativeSearchToolUnavailable(undefined, err);
            console.debug(`[GeminiProvider] Stream search tool shifted cleanly to live web injection`);
            continue;
          }
          if (shouldCooldownModel(err)) {
            markModelRateLimited(model, getEffectiveCooldownDurationMs(err, model), err);
            const isHardFail = isZeroQuotaError(err) || /timeout|404|403|not_found|permission|forbidden/i.test(errMsg);
            recordLiveModelFailure(model, isZeroQuotaError(err) ? QUOTA_COOLDOWN_MS : isHardFail ? 5 * 60_000 : undefined);
            console.debug(`[GeminiProvider] Stream ${model} shifted (${sanitizeErrorReason(err)})`);
            break;
          }
          if (withSearch && isSearchToolFallbackError(err)) {
            markNativeSearchToolUnavailable();
            console.debug(`[GeminiProvider] Stream search tool shifted cleanly to live web injection`);
            continue;
          }
          recordLiveModelFailure(model);
          console.debug(`[GeminiProvider] Stream ${model} fallback (${sanitizeErrorReason(err)})`);
        }
      }
    }

    const fallbackPrep = await getLivePrep(1200);
    const grounded = await executeGroundedQuery({
      prompt: rawBuilt.combinedPromptText || request.message,
      preferredModel: PRIMARY_GEMINI_MODEL,
      systemInstruction: buildSystemInstruction(fallbackPrep?.groundingRule) || undefined,
      temperature: request.temperature,
      topP: request.topP,
      maxOutputTokens: request.maxOutputTokens,
      enableNativeSearch: strictWebOnly ? true : request.enableSearch !== false,
      strictWebOnly,
      attachments: request.attachments,
      chatHistory: request.context
        ?.filter((c) => c.content)
        .map((c) => ({
          role: c.role === "model" || c.role === "assistant" ? "model" : "user",
          parts: [{ text: c.content }],
        })),
    });

    const mergedFallbackSources = mergeUniqueSources(grounded.sources, fallbackPrep?.liveSources);
    const finalGate = evaluateStrictWebGatekeeper(
      {
        sources: mergedFallbackSources.map((s) => ({ url: s.uri })),
        webSearchQueries: grounded.webSearchQueries,
      },
      strictWebOnly
    );
    if (!finalGate.passed) {
      throw new StrictWebGatekeeperError(finalGate.reason);
    }

    const staticResult: AIResult = {
      provider: "gemini",
      model: grounded.modelUsed,
      text: grounded.reply,
      sources: mergedFallbackSources,
      webSearchQueries: grounded.webSearchQueries,
      searchSuggestions: grounded.searchSuggestions,
      latencyMs: Date.now() - start,
      executionMode: grounded.executionMode as any,
      reasoningSummary: "SARVAGYA Live Grounded Intelligence Synthesis",
    };

    const textToStream = staticResult.text || "";
    if (textToStream) {
      sequence++;
      onChunk({
        requestId,
        sequence,
        provider: "gemini",
        model: staticResult.model || PRIMARY_GEMINI_MODEL,
        token: textToStream,
      });
    }

    onChunk({
      requestId,
      sequence: sequence + 1,
      provider: "gemini",
      model: staticResult.model || PRIMARY_GEMINI_MODEL,
      isComplete: true,
      sources: staticResult.sources || [],
      webSearchQueries: staticResult.webSearchQueries,
      searchSuggestions: staticResult.searchSuggestions,
    });

    this.recordGenerationOutcome(true);
    return staticResult;
  }
}

export const geminiProvider = new GeminiProvider();
