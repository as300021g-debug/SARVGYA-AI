import "dotenv/config";
import express, { Request, Response } from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import { spawnSync } from "child_process";
import { GoogleGenAI, LiveServerMessage, Modality, ThinkingLevel, Type } from "@google/genai";
import { llmKeyManager } from "./server/services/llmKeyManager.ts";
import { handleFullSystemOrchestration } from "./server/api/systemOrchestrator.ts";
import { getPostgresConfigurationStatus, isPostgresConfigured, isPostgresReachable } from "./src/db/index.ts";
import { getOrCreateUser, getUserById, getUserEntries, createEntry, deleteEntry } from "./src/db/users.ts";
import { executeGeminiMasterPowerhouse } from "./server/services/geminiPowerhouse.ts";
import {
  enrichPromptWithLiveWeb,
  executeGroundedQuery,
  executeMapsGroundedQuery,
  extractUrlWithGeminiContext,
  fetchLiveWebIntelligence,
  getLiveStockQuote,
  mergeUniqueSources,
  needsLiveWebForPrompt,
  prepareLivePromptForGemini,
  shouldFetchLiveContextForUtility,
  StrictWebGatekeeperError,
} from "./server/services/liveWebGrounding.ts";
import { apiUsageMetrics } from "./server/services/apiUsageMetrics.ts";
import {
  evaluateStrictWebGatekeeper,
  extractGroundingPayload,
  type SearchSuggestionChip,
} from "./server/services/liveResearchHelpers.ts";
import {
  getGcsConfigurationStatus,
  listGcsBucketObjects,
} from "./server/services/gcsService.ts";
import {
  embedMultimodalInputs,
  embedTexts,
  evaluateDecisionWithGemini,
  evaluateRouteWithDecisionsApi,
  extractDeepResearchOutput,
  mapDecisionRouteToModule,
  rankBatchWithDecisionsApi,
  rankBySemanticScore,
} from "./server/services/semanticMemory.ts";
import {
  buildOfficialRailPortals,
  checkPartnerPnrStatus,
  getAuthoritativeTrainJourney,
  getIndianRailwaysPartnerConfig,
  getLiveTrainJourney,
  listCorridorTrains,
  PREMIER_TRAINS_CORRIDOR,
  type GroundedTrainWebPayload,
  type StationGeocodeCallback,
  type TrainWebGroundingCallback,
} from "./server/services/railwayDataProvider.ts";
import {
  fetchGoogleNewsRss,
  fetchBingNewsRss,
  fetchDuckDuckGoInstant,
  fetchWikipediaFacts,
  fetchHackerNewsStories,
  fetchLiveCategoryNewsRss,
  fetchPubMedSummary,
  geocodeLocationUniversal,
} from "./server/services/telemetryFetcher.ts";
import {
  buildFollowUpPrompt,
  buildRelatedQuestions,
  classifySourceVerification,
  extractDomain,
  parseRssRichItems,
  type NormalizedWebSource,
  type WebSearchCategory,
} from "./server/services/webSearchHelpers.ts";
import { runLiveResearch, streamLiveResearch } from "./server/services/liveResearchService.ts";
import {
  buildGoogleMapsDirectionsUrl,
  calculateHaversineKm,
  estimateFallbackDurationSeconds,
  formatDurationSeconds,
  kmToMiles,
  parseGoogleRoutesApiResponse,
  parseOsrmRouteResponse,
  type TravelMode,
} from "./server/services/routeHelpers.ts";
import { agentOS, getAgentOSForUser } from "./src/server/agentOS.ts";
import {
  classifyUrlFetchError,
  fetchUrlSafely,
  fetchLiveMarketTelemetry,
  validatePublicHttpUrl,
  GOOGLE_ECOSYSTEM_APPS,
} from "./src/server/ecosystemBridge.ts";
import { auditHtmlTelemetry } from "./server/services/pagespeedAudit.ts";
import {
  GOOGLE_ECOSYSTEM_REGISTRY,
  filterGoogleEcosystemServices,
  summarizeEcosystemStatuses,
} from "./src/data/googleEcosystemRegistry.ts";
import { getAIModeById } from "./src/data/aiModes.ts";
import { knowledgeCollector } from "./server/services/knowledgeCollector.ts";
import os from "os";
import {
  fetchCelesTrakSatellites,
  getLiveOpenSkyFlightsWithMeta,
  getLiveISSTelemetry,
  getLiveOpenMeteoWeather,
  getLiveStockOHLCV,
  searchLiveFlightTelemetry,
} from "./server/services/liveTransitProvider.ts";
import {
  attachOptionalAuth,
  createRateLimiter,
  escapeHtml,
  getSandboxMinimalEnv,
  isAllowedWebSocketOrigin,
  pickAllowedFields,
  requireAuth,
  securityHeadersMiddleware,
  validateSandboxCode,
  type AuthenticatedRequest,
} from "./server/middleware/security.ts";
import { createDefaultPlugins, getSystemStateStoreForUser, systemStateStore } from "./server/services/systemStateStore.ts";
import { aiOrchestrator, type SARVAGYAEvent } from "./server/ai/orchestrator/AIOrchestrator.ts";
import { providerRegistry } from "./server/ai/providers/ProviderRegistry.ts";
import { approvalManager, getApprovalManagerForUser } from "./server/ai/security/ApprovalManager.ts";
import { getMemoryManagerForUser, memoryManager } from "./server/ai/memory/MemoryManager.ts";
import { getMcpServerForUser, mcpServer } from "./server/ai/mcp/MCPServer.ts";
import { mcpGateway, executeHybridModelRequest } from "./src/server/mcpServer.ts";
import { aiEntriesManager, getAiEntriesManagerForUser } from "./server/services/aiEntriesManager.ts";
import { assistantManager, getAssistantManagerForUser } from "./server/services/assistantManager.ts";
import { getSmartHomeManagerForUser, smartHomeManager } from "./server/services/smartHomeManager.ts";
import {
  normalizeSpecialistAgentType,
  specialistAgentsEngine,
} from "./server/services/specialistAgents.ts";
import { astraProvider } from "./server/ai/providers/AstraProvider.ts";
import { claudeProvider } from "./server/ai/providers/ClaudeProvider.ts";
import { deepseekProvider } from "./server/ai/providers/DeepSeekProvider.ts";
import { geminiProvider } from "./server/ai/providers/GeminiProvider.ts";
import {
  buildGeminiCandidateModels,
  buildImageGenerationConfig,
  clearModelCooldown,
  extractErrorHttpStatus,
  extractGeneratedImagePart,
  formatFriendlyGeminiError,
  getApiKeyValidation,
  getCooldownReason,
  getEffectiveCooldownDurationMs,
  getModelTimeoutMs,
  getNativeToolTimeoutMs,
  getSanitizedGeminiApiKey,
  isLikelyValidApiKey,
  isLiveFlashLiteModel,
  isModelRateLimited,
  isNativeSearchToolAvailable,
  isPermanentModelUnavailableError,
  isQuotaOrRateLimitError,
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
  FAST_LIVE_FALLBACK_GEMINI_MODEL,
  sanitizeImageAspectRatio,
  SECONDARY_GEMINI_MODEL,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
  VERIFIED_GEMINI_TEXT_MODELS,
  VERIFIED_GEMINI_TTS_MODELS,
  VERIFIED_GEMINI_IMAGE_MODELS,
  VERIFIED_GEMINI_VIDEO_MODELS,
  VERIFIED_GEMINI_MUSIC_MODELS,
  VERIFIED_GEMINI_LIVE_AUDIO_MODELS,
  VERIFIED_GEMINI_TRANSCRIBE_MODELS,
  resolveGeminiTargetModel,
  sanitizeErrorReason,
  sanitizeGenerateConfig,
  shouldCooldownModel,
  withTimeout,
} from "./server/ai/quotaGuard.ts";
import {
  normalizeStoryboardSpec,
  parseMusicScoreJson,
  sanitizeGeneratedSvg,
  synthesizePcmWavBase64,
} from "./server/ai/freeMediaSynth.ts";
import {
  extractVideoInteractionAsset,
  normalizeVideoAspectRatio,
  normalizeVideoDuration,
  normalizeVideoResolution,
  resolveVideoAssetToBase64,
} from "./server/ai/videoHelper.ts";
import {
  evaluateEnvVariable,
  getAllProviderConfigurations,
  getGoogleCloudRuntimeConfig,
} from "./server/services/envConfigRegistry.ts";
import { validateApiKeyValue } from "./src/lib/envConfigUtils.ts";
import {
  getCachedCatalogModels,
  getCatalogMeta,
  getModelEvolutionSummary,
  isVerifiedCatalogModelId,
  refreshGeminiCatalog,
  resolveRequestedModel,
  testModelOperation,
} from "./server/ai/modelRegistry.ts";
import { globalConnectivityEngine } from "./server/services/globalConnectivityEngine.ts";
import {
  buildConnectivitySnapshot,
  executeMaintenanceCycle,
  runLiveConnectivityTests,
} from "./server/services/connectivityMonitorService.ts";
import {
  getLocalFallbackModeLabel,
  shouldRequireDurablePersistence,
} from "./server/services/runtimeEnvironment.ts";
import { fetchWorldTelemetrySnapshot } from "./src/server/worldTelemetry.ts";
import { solveUniversalQuery } from "./server/services/cognitiveEngine.ts";
import { createActionCenterRouter } from "./server/api/actionCenterRoutes.ts";
import { actionCenterStore, getActionCenterStoreForUser } from "./server/ai/actionCenter/actionCenterStore.ts";
import { discoverMcpServer } from "./server/ai/actionCenter/mcpClient.ts";
import { isExternalUnconfiguredModel } from "./src/lib/honestyRegistry.ts";
import { buildResponseStyleDirective } from "./src/lib/chatUtils.ts";
import { buildMultimodalUserParts } from "./server/ai/attachmentHelpers.ts";
import { extractOoxmlTextFromBuffer } from "./server/ai/ooxmlParser.ts";
import { isOoxmlDocumentFile, wrapUntrustedDocument } from "./src/lib/attachmentUtils.ts";
import {
  clampMaxOutputTokens,
  clampTemperature,
  clampTopP,
  normalizeSchemaForGemini,
  validateJsonSchemaInput,
} from "./src/lib/workspacePresets.ts";

process.env.DISABLE_HMR = "true";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const portFlagIdx = process.argv.indexOf("--port");
const cliPort = portFlagIdx !== -1 ? Number(process.argv[portFlagIdx + 1]) : NaN;
const PORT = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT || 3000);

const app = express();
app.set("trust proxy", 1);
const server = http.createServer(app);

app.use(securityHeadersMiddleware);
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));
app.use("/api/", attachOptionalAuth);
app.use(
  "/api/",
  createRateLimiter({
    windowMs: 60_000,
    maxRequests: 240,
    keyPrefix: "api-global",
    skipPaths: ["/health"],
  })
);
const codeExecRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyPrefix: "code-exec",
});
const heavyAiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 24,
  keyPrefix: "ai-heavy",
});
const streamAiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 45,
  keyPrefix: "ai-stream",
});

const ai = new GoogleGenAI({
  apiKey: getSanitizedGeminiApiKey(),
  apiVersion: "v1beta",
  httpOptions: {
    timeout: 30000,
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: getSanitizedGeminiApiKey(),
  apiVersion: "v1beta",
  httpOptions: {
    timeout: 30000,
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated module-scope Live API client (v1beta required for BidiGenerateContent and /voices)
export const liveAi = new GoogleGenAI({
  apiKey: getSanitizedGeminiApiKey(),
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

export function getGenAIClient(_req?: Request): GoogleGenAI {
  return ai;
}

function getImageBetaClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getSanitizedGeminiApiKey(),
    httpOptions: {
      apiVersion: "v1beta",
      timeout: 300_000,
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function probeBootGeminiWorkhorses(): Promise<void> {
  if (process.env.NODE_TEST_CONTEXT || process.env.DISABLE_BACKGROUND_POLLING === "true") return;
  if (!isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) return;
  const probeTargets = Array.from(
    new Set([
      ...LIVE_FLASH_LITE_POOL,
      PRIMARY_GEMINI_MODEL,
      SECONDARY_WORKHORSE_GEMINI_MODEL,
      SECONDARY_GEMINI_MODEL,
      "gemini-3.5-flash",
    ])
  );
  await Promise.allSettled(
    probeTargets.map(async (model) => {
      try {
        await withTimeout(
          ai.models.generateContent({
            model,
            contents: "ok",
            config: sanitizeGenerateConfig(model, { maxOutputTokens: 4 }),
          }),
          3_200,
          "BOOT_PROBE_TIMEOUT"
        );
        recordLiveModelSuccess(model);
        clearModelCooldown(model);
      } catch (err: any) {
        if (shouldCooldownModel(err)) {
          markModelRateLimited(model, getEffectiveCooldownDurationMs(err, model), err);
        }
        const hardFail = isZeroQuotaError(err) || isPermanentModelUnavailableError(err);
        recordLiveModelFailure(model, hardFail ? QUOTA_COOLDOWN_MS : 180_000);
      }
    })
  );
}

async function generateContentSafe(params: {
  contents: any;
  config?: Record<string, any>;
  timeoutMs?: number;
  preferredModel?: string;
}): Promise<{ response: any; modelUsed: string }> {
  const requested = String(params.preferredModel || "").trim();
  const preferredHealthy =
    requested && requested !== "auto" && !isModelRateLimited(requested) ? [requested] : [];
  const candidates = prioritizeHealthyModels([
    ...preferredHealthy,
    ...LIVE_FLASH_LITE_POOL,
    ...buildGeminiCandidateModels(params.preferredModel || FAST_LIVE_FALLBACK_GEMINI_MODEL),
    "gemini-3.5-flash",
  ]);
  const hasHealthyCandidate = candidates.some((c) => !isModelRateLimited(c));
  const isJsonMode = params.config?.responseMimeType === "application/json";
  let lastErr: any;

  const stripNativeSearchTool = (cfg?: Record<string, any>): Record<string, any> | undefined => {
    if (!cfg || !Array.isArray(cfg.tools)) return cfg;
    const filteredTools = cfg.tools.filter((t: any) => !t?.googleSearch && !t?.urlContext);
    const nextCfg = { ...cfg };
    if (filteredTools.length > 0) {
      nextCfg.tools = filteredTools;
    } else {
      delete nextCfg.tools;
    }
    return Object.keys(nextCfg).length > 0 ? nextCfg : undefined;
  };

  const runCandidateLoop = async (candidateList: string[]): Promise<{ response: any; modelUsed: string } | null> => {
    const loopHasHealthy = candidateList.some((c) => !isModelRateLimited(c));
    for (let idx = 0; idx < candidateList.length; idx++) {
      const candidate = candidateList[idx];
      if (candidateList.length > 1 && loopHasHealthy && isModelRateLimited(candidate)) continue;
      let cfg = sanitizeGenerateConfig(candidate, params.config);
      const hasSearchTool = Array.isArray(cfg?.tools) && cfg.tools.some((t: any) => Boolean(t?.googleSearch));
      if (hasSearchTool && !isNativeSearchToolAvailable()) {
        cfg = stripNativeSearchTool(cfg);
      }
      const searchModes =
        Array.isArray(cfg?.tools) && cfg.tools.some((t: any) => Boolean(t?.googleSearch))
          ? [true, false]
          : [false];

      for (const withSearch of searchModes) {
        const activeCfg = withSearch ? cfg : stripNativeSearchTool(cfg);
        const baseTimeout = withSearch
          ? getNativeToolTimeoutMs(candidate)
          : getModelTimeoutMs(candidate, params.timeoutMs);
        const isFastPoolModel = isLiveFlashLiteModel(candidate);
        const stepTimeout =
          idx < candidateList.length - 1
            ? Math.min(baseTimeout, isFastPoolModel ? 8_000 : isJsonMode ? 4_500 : 5_000)
            : baseTimeout;
        try {
          const response = await withTimeout(
            ai.models.generateContent({
              model: candidate,
              contents: params.contents,
              ...(activeCfg && Object.keys(activeCfg).length > 0 ? { config: activeCfg } : {}),
            }),
            stepTimeout,
            withSearch ? "SEARCH_TIMEOUT" : "GEMINI_CALL_TIMEOUT"
          );
          recordLiveModelSuccess(candidate);
          return { response, modelUsed: candidate };
        } catch (err: any) {
          lastErr = err;
          if (withSearch && isSearchToolFallbackError(err)) {
            markNativeSearchToolUnavailable(undefined, err);
            continue;
          }
          if (shouldCooldownModel(err)) {
            markModelRateLimited(candidate, getEffectiveCooldownDurationMs(err, candidate), err);
          }
          recordLiveModelFailure(
            candidate,
            isZeroQuotaError(err) || isPermanentModelUnavailableError(err) ? QUOTA_COOLDOWN_MS : undefined
          );
          console.debug(`[server] ${candidate} cascaded (${sanitizeErrorReason(err)})`);
          break;
        }
      }
    }
    return null;
  };

  const firstAttempt = await runCandidateLoop(candidates);
  if (firstAttempt) return firstAttempt;

  // Brief burst-recovery pass across Flash-Lite pool on transient RPM spikes
  if (isQuotaOrRateLimitError(lastErr) && !isZeroQuotaError(lastErr)) {
    await new Promise((r) => setTimeout(r, 650));
    const retryPool = prioritizeHealthyModels([...LIVE_FLASH_LITE_POOL]).filter(
      (m) => !isModelRateLimited(m) || isLiveFlashLiteModel(m)
    );
    const retryAttempt = await runCandidateLoop(retryPool);
    if (retryAttempt) return retryAttempt;
  }

  throw lastErr || new Error("GEMINI_UNAVAILABLE");
}

// Persistent Disk-Backed Profile, Plugins & Memories powered by `systemStateStore` (`data/sarvagya_system_state.json`)

/* -------------------------------------------------------------------------- */
/*                                API ROUTES                                  */
/* -------------------------------------------------------------------------- */

// 0. Server Readiness, Global Connectivity & Multi-Dependency Health Endpoint (Section 8G)
app.get("/api/health", async (req: Request, res: Response) => {
  const start = Date.now();
  const [pgReachable, internetRec, geminiDetail, astraDetail, claudeDetail, deepseekDetail] =
    await Promise.all([
      isPostgresConfigured() ? isPostgresReachable() : Promise.resolve(false),
      globalConnectivityEngine.getTelemetry("infra_public_internet")?.verifiedLive
        ? Promise.resolve(globalConnectivityEngine.getTelemetry("infra_public_internet")!)
        : globalConnectivityEngine.probeInternetConnectivity(),
      geminiProvider.getDetailedAvailability(),
      astraProvider.getDetailedAvailability(),
      claudeProvider.getDetailedAvailability(),
      deepseekProvider.getDetailedAvailability(),
    ]);

  const pgConfigured = isPostgresConfigured();
  const firestoreConfigured = fs.existsSync(path.resolve(__dirname, "firebase-applet-config.json"));
  const geminiConfigured = geminiDetail.keyConfigured;
  const collectorStatus = knowledgeCollector.getStatus();
  const storageDiag = systemStateStore.getStorageDiagnostics();
  const durableRequiredMissing = shouldRequireDurablePersistence() && !pgReachable;
  const overallHealthy =
    Boolean(geminiDetail.state === "CONNECTED" && internetRec.verifiedLive) && !durableRequiredMissing;

  const overallState = durableRequiredMissing
    ? "UNAVAILABLE"
    : !internetRec.verifiedLive
    ? internetRec.state
    : geminiDetail.state;

  const payload = {
    ok: overallHealthy,
    runtimeHealthy: true,
    overallState,
    status: overallHealthy
      ? "healthy"
      : durableRequiredMissing
      ? "unhealthy_missing_durable_db"
      : !internetRec.verifiedLive
      ? "degraded_internet_unreachable"
      : `degraded_${geminiDetail.state.toLowerCase()}`,
    uptimeSeconds: Math.floor(process.uptime()),
    checkLatencyMs: Date.now() - start,
    timestamp: new Date().toISOString(),
    internet: {
      state: internetRec.state,
      verifiedLive: internetRec.verifiedLive,
      latencyMs: internetRec.latencyMs,
      lastError: internetRec.lastError,
    },
    persistence: {
      systemState: storageDiag.backend,
      durableCloudPersistence: pgReachable,
      localJsonFallbackActive: !pgReachable,
      postgresConfigured: pgConfigured,
      postgresReachable: pgReachable,
      cloudSqlMode: pgReachable ? "postgresql" : getLocalFallbackModeLabel(),
      firestoreConfigured,
      warning: storageDiag.warning,
    },
    collectors: {
      knowledgeArticles: collectorStatus.totalArticles,
      isPolling: collectorStatus.isPolling,
      lastPolledAt: collectorStatus.lastPolledAt,
      activeFeedsCount: collectorStatus.activeFeedsCount,
    },
    maintenance: globalConnectivityEngine.getMaintenanceStatus(),
    providers: {
      geminiConfigured,
      openaiConfigured: astraDetail.keyConfigured && astraDetail.authSucceeded !== false,
      anthropicConfigured: claudeDetail.keyConfigured && claudeDetail.authSucceeded !== false,
      deepseekConfigured: deepseekDetail.keyConfigured && deepseekDetail.authSucceeded !== false,
      dimensions: {
        gemini: geminiDetail,
        astra: astraDetail,
        claude: claudeDetail,
        deepseek: deepseekDetail,
      },
    },
    configSummary: getAllProviderConfigurations().summary,
  };

  if (durableRequiredMissing || (req.query.strict === "true" && !overallHealthy)) {
    return res.status(503).json(payload);
  }
  return res.json(payload);
});

// 0.4 Centralized Secret & Configuration Audit (Zero secret leakage)
app.get("/api/config/providers", (_req: Request, res: Response) => {
  return res.json(getAllProviderConfigurations());
});

// 0.5 Global Live Connectivity Monitor & Live Probe Endpoints
app.get("/api/connectivity/monitor", async (_req: Request, res: Response) => {
  try {
    const snapshot = await buildConnectivitySnapshot();
    return res.json(snapshot);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Failed to build connectivity snapshot" });
  }
});

app.post("/api/connectivity/test", async (req: Request, res: Response) => {
  try {
    const target = typeof req.body?.target === "string" ? req.body.target : "all";
    const result = await runLiveConnectivityTests(target);
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Live connectivity probe failed" });
  }
});

app.post("/api/connectivity/reset-circuit", async (req: Request, res: Response) => {
  try {
    const providerId = typeof req.body?.providerId === "string" ? req.body.providerId.trim() : "";
    if (!providerId) {
      return res.status(400).json({ success: false, error: "providerId is required." });
    }
    const resetOk = globalConnectivityEngine.resetCircuit(providerId);
    if (!resetOk) {
      return res.status(404).json({ success: false, error: `Unknown provider circuit "${providerId}".` });
    }
    const snapshot = await buildConnectivitySnapshot();
    return res.json({
      success: true,
      providerId,
      snapshot,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Failed to reset provider circuit" });
  }
});

app.get("/api/connectivity/usage", (_req: Request, res: Response) => {
  return res.json({
    success: true,
    summary: apiUsageMetrics.getSummary(),
    services: apiUsageMetrics.getAllMetrics(),
    timestamp: new Date().toISOString(),
  });
});

let livePulseCache: { data: any; fetchedAt: number } | null = null;
const LIVE_PULSE_TTL_MS = 120_000;

async function fetchJsonWithTimeout(url: string, timeoutMs = 5500): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  try {
    const r = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "SARVAGYA-AI/1.0 (+https://sarvgya-ai.onrender.com)",
        Accept: "application/json",
      },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

app.get("/api/sources/live-pulse", async (req: Request, res: Response) => {
  const force = req.query.refresh === "true";
  const cacheAgeMs = livePulseCache ? Date.now() - livePulseCache.fetchedAt : Infinity;
  if (livePulseCache && ((!force && cacheAgeMs < LIVE_PULSE_TTL_MS) || (force && cacheAgeMs < 10_000))) {
    return res.json({ ...livePulseCache.data, cached: true });
  }

  const safeHttpUrl = (raw: unknown): string => {
    const val = String(raw || "").trim();
    if (!val) return "";
    try {
      const parsed = new URL(val);
      return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : "";
    } catch {
      return "";
    }
  };

  const fetchedAt = new Date().toISOString();
  const [fxRes, cryptoRes, spaceNewsRes, launchRes, hnTopRes] = await Promise.allSettled([
    fetchJsonWithTimeout("https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR,EUR,GBP"),
    fetchJsonWithTimeout(
      "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd&include_24hr_change=true"
    ),
    fetchJsonWithTimeout("https://api.spaceflightnewsapi.net/v4/articles/?limit=2"),
    fetchJsonWithTimeout("https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=1"),
    fetchJsonWithTimeout("https://hacker-news.firebaseio.com/v0/topstories.json"),
  ]);

  let hnTopStory: { title: string; url: string; score: number } | null = null;
  if (hnTopRes.status === "fulfilled" && Array.isArray(hnTopRes.value) && hnTopRes.value[0]) {
    try {
      const item = await fetchJsonWithTimeout(
        `https://hacker-news.firebaseio.com/v0/item/${Number(hnTopRes.value[0])}.json`,
        4000
      );
      if (item?.title) {
        const hnUrl = safeHttpUrl(item.url) || `https://news.ycombinator.com/item?id=${Number(item.id) || 0}`;
        hnTopStory = {
          title: String(item.title),
          url: hnUrl,
          score: Number(item.score || 0),
        };
      }
    } catch {
      hnTopStory = null;
    }
  }

  const fx =
    fxRes.status === "fulfilled" && fxRes.value?.rates
      ? {
          base: String(fxRes.value.base || "USD"),
          date: String(fxRes.value.date || ""),
          rates: fxRes.value.rates,
          source: "ECB / Frankfurter",
        }
      : null;

  const crypto =
    cryptoRes.status === "fulfilled" && cryptoRes.value?.bitcoin
      ? {
          btcUsd: Number(cryptoRes.value.bitcoin.usd),
          btc24h: Number(cryptoRes.value.bitcoin.usd_24h_change ?? 0),
          ethUsd: Number(cryptoRes.value.ethereum?.usd ?? 0),
          solUsd: Number(cryptoRes.value.solana?.usd ?? 0),
          source: "CoinGecko",
        }
      : null;

  const spaceHeadline =
    spaceNewsRes.status === "fulfilled" && Array.isArray(spaceNewsRes.value?.results) && spaceNewsRes.value.results[0]
      ? {
          title: String(spaceNewsRes.value.results[0].title || ""),
          url: safeHttpUrl(spaceNewsRes.value.results[0].url),
          newsSite: String(spaceNewsRes.value.results[0].news_site || ""),
          publishedAt: String(spaceNewsRes.value.results[0].published_at || ""),
        }
      : null;

  const nextLaunch =
    launchRes.status === "fulfilled" && Array.isArray(launchRes.value?.results) && launchRes.value.results[0]
      ? {
          name: String(launchRes.value.results[0].name || ""),
          net: String(launchRes.value.results[0].net || ""),
          provider: String(launchRes.value.results[0].launch_service_provider?.name || ""),
          status: String(launchRes.value.results[0].status?.name || ""),
        }
      : null;

  const collectorStatus = knowledgeCollector.getStatus();
  const payload = {
    success: true,
    timestamp: fetchedAt,
    cached: false,
    fx,
    crypto,
    spaceHeadline,
    nextLaunch,
    hackerNewsTop: hnTopStory,
    knowledgeCollector: {
      totalArticles: collectorStatus.totalArticles,
      activeFeedsCount: collectorStatus.activeFeedsCount,
      lastPolledAt: collectorStatus.lastPolledAt,
    },
    errors: {
      fx: fxRes.status === "rejected" ? String(fxRes.reason?.message || "FX unavailable") : null,
      crypto: cryptoRes.status === "rejected" ? String(cryptoRes.reason?.message || "Crypto unavailable") : null,
      spaceHeadline: spaceNewsRes.status === "rejected" ? String(spaceNewsRes.reason?.message || "Space news unavailable") : null,
      nextLaunch: launchRes.status === "rejected" ? String(launchRes.reason?.message || "Launch schedule unavailable") : null,
      hackerNews: hnTopRes.status === "rejected" ? String(hnTopRes.reason?.message || "HN unavailable") : null,
    },
  };

  livePulseCache = { data: payload, fetchedAt: Date.now() };
  return res.json(payload);
});

app.get("/api/google/storage/status", (_req: Request, res: Response) => {
  return res.json({
    success: true,
    ...getGcsConfigurationStatus(),
    timestamp: new Date().toISOString(),
  });
});

app.post("/api/google/storage/objects", async (req: Request, res: Response) => {
  try {
    const bucket = typeof req.body?.bucket === "string" ? req.body.bucket.trim() : undefined;
    const prefix = typeof req.body?.prefix === "string" ? req.body.prefix.trim() : undefined;
    const maxResults = typeof req.body?.maxResults === "number" ? req.body.maxResults : 25;
    const pageToken = typeof req.body?.pageToken === "string" ? req.body.pageToken.trim() : undefined;
    const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization : undefined;

    const result = await listGcsBucketObjects({
      bucket,
      prefix,
      maxResults,
      pageToken,
      bearerToken: authHeader,
    });
    return res.json(result);
  } catch (err: any) {
    const status = typeof err?.httpStatus === "number" ? err.httpStatus : 500;
    return res.status(status).json({
      success: false,
      code: err?.code || "GCS_ERROR",
      error: err?.message || "Failed to query Google Cloud Storage.",
      configuredDefaultBucket: getGcsConfigurationStatus().defaultBucket,
    });
  }
});

// Cloud Scheduler / Operational Maintenance Endpoint (Fail-Closed Auth)
app.post("/api/jobs/maintenance", async (req: AuthenticatedRequest, res: Response) => {
  const jobSecretEval = evaluateEnvVariable("INTERNAL_JOB_SECRET", "secret_token");
  const configuredSecret = jobSecretEval.configured ? (process.env.INTERNAL_JOB_SECRET || "").trim() : "";
  const headerSecret = String(req.headers["x-cloud-scheduler-secret"] || "").trim();
  const secretAuthorized = Boolean(configuredSecret && headerSecret && configuredSecret === headerSecret);
  if (!req.authUser && !secretAuthorized) {
    return res.status(401).json({
      success: false,
      code: "UNAUTHENTICATED",
      error: "Authentication or valid X-Cloud-Scheduler-Secret is required for maintenance jobs.",
    });
  }
  try {
    const summary = await executeMaintenanceCycle();
    return res.json({
      success: true,
      summary,
      maintenance: globalConnectivityEngine.getMaintenanceStatus(),
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Maintenance job failed" });
  }
});

// 1. Multi-Model Matrix Orchestration & Autonomous Action Center
app.use(createActionCenterRouter());
app.post("/api/orchestrate", handleFullSystemOrchestration);
app.post("/api/system-orchestrator", handleFullSystemOrchestration);

// Multi-Model Roundtable Debate Endpoint
app.post("/api/matrix/debate", async (req: Request, res: Response) => {
  const start = Date.now();
  try {
    const { prompt, responses } = req.body || {};
    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({ success: false, error: "Prompt is required for AI Debate." });
    }
    const validResponses = Array.isArray(responses)
      ? responses.filter((r: any) => r && typeof r.answer === "string" && r.answer.trim() && r.success !== false)
      : [];
    if (validResponses.length < 2) {
      return res.status(400).json({
        success: false,
        error: "At least 2 successful model responses are required to run a cross-model debate.",
      });
    }

    const useWebGrounding = needsLiveWebForPrompt(prompt, req.body?.enableSearch);
    const webCtx = await enrichPromptWithLiveWeb(prompt, {
      enableSearch: useWebGrounding,
      maxUrls: 2,
    }).catch(() => null);

    const digest = validResponses
      .map((r: any, idx: number) => `### Candidate ${idx + 1}: ${r.name} (${r.provider})\n${r.answer.slice(0, 2500)}`)
      .join("\n\n---\n\n");

    const debatePrompt = `${webCtx && webCtx.fetchedSources.length > 0 ? `${webCtx.enrichedPrompt}\n\n` : `Original User Prompt:\n${prompt.trim()}\n\n`}Candidate Responses:\n${digest}\n\nConduct a rigorous 3-round structured Roundtable Debate:\n1. **Consensus & Shared Truths** — Where the models agree.\n2. **Key Divergences & Critique** — Specific technical/logical flaws, omissions, or contradictions each model has compared to the others.\n3. **Debate Resolution** — The refined synthesis correcting every gap surfaced during the debate.`;

    const result = await llmKeyManager.safeGenerate(
      PRIMARY_GEMINI_MODEL,
      debatePrompt,
      [
        "You are the SARVAGYA Roundtable Debate Moderator. Critically cross-examine candidate AI outputs for factual precision, edge cases, and logical rigor.",
        webCtx?.securityRule || "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      false
    );

    const debateSources = mergeUniqueSources(webCtx?.fetchedSources, result.sources);
    return res.json({
      success: true,
      debateMarkdown: result.text,
      sources: debateSources,
      groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      modelUsed: result.modelUsed,
      latencyMs: Date.now() - start,
    });
  } catch (err: any) {
    const errStatus = extractErrorHttpStatus(err, 503);
    return res.status(errStatus).json({
      success: false,
      error: formatFriendlyGeminiError(err, "Debate synthesis failed"),
    });
  }
});

// Multi-Model Rubric Judge Endpoint
app.post("/api/matrix/judge", async (req: Request, res: Response) => {
  const start = Date.now();
  try {
    const { prompt, responses } = req.body || {};
    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({ success: false, error: "Prompt is required for Model Judge." });
    }
    const validResponses = Array.isArray(responses)
      ? responses.filter((r: any) => r && typeof r.answer === "string" && r.answer.trim() && r.success !== false)
      : [];
    if (validResponses.length < 1) {
      return res.status(400).json({
        success: false,
        error: "At least 1 successful model response is required for rubric judging.",
      });
    }

    const useWebGrounding = needsLiveWebForPrompt(prompt, req.body?.enableSearch);
    const webCtx = await enrichPromptWithLiveWeb(prompt, {
      enableSearch: useWebGrounding,
      maxUrls: 2,
    }).catch(() => null);

    const digest = validResponses
      .map((r: any, idx: number) => `### Candidate ${idx + 1}: ${r.name}\n${r.answer.slice(0, 2200)}`)
      .join("\n\n---\n\n");

    const judgePrompt = `Evaluate each candidate response to the user's prompt on a 1-10 integer scale across 4 criteria: accuracy, completeness, clarity, and evidence.
Return ONLY valid JSON matching this exact schema:
{
  "winnerName": "exact name of top scoring candidate",
  "verdictSummary": "2 sentence justification",
  "scores": [
    {
      "name": "exact candidate name",
      "accuracy": 9,
      "completeness": 8,
      "clarity": 9,
      "evidence": 8,
      "rationale": "concise 1 sentence critique"
    }
  ]
}

${webCtx && webCtx.fetchedSources.length > 0 ? `${webCtx.enrichedPrompt}\n\n` : `Original Prompt:\n${prompt.trim()}\n\n`}Candidates:
${digest}`;

    const result = await llmKeyManager.safeGenerate(
      PRIMARY_GEMINI_MODEL,
      judgePrompt,
      [
        "You are an impartial, strict benchmark judge. Return valid JSON only with no markdown fences.",
        webCtx?.securityRule || "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      false
    );

    const cleaned = result.text.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
    let parsed: any = null;
    try {
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
    } catch {
      parsed = null;
    }

    if (!parsed || !Array.isArray(parsed.scores)) {
      return res.status(502).json({
        success: false,
        error: "Judge response could not be parsed into structured rubric JSON.",
      });
    }

    const normalizedScores = parsed.scores.map((s: any) => {
      const accuracy = Math.min(10, Math.max(1, Number(s.accuracy) || 7));
      const completeness = Math.min(10, Math.max(1, Number(s.completeness) || 7));
      const clarity = Math.min(10, Math.max(1, Number(s.clarity) || 7));
      const evidence = Math.min(10, Math.max(1, Number(s.evidence) || 7));
      const overall = Number(((accuracy + completeness + clarity + evidence) / 4).toFixed(2));
      return {
        name: String(s.name || "Candidate"),
        accuracy,
        completeness,
        clarity,
        evidence,
        overall,
        rationale: String(s.rationale || ""),
      };
    });

    normalizedScores.sort((a: any, b: any) => b.overall - a.overall);

    return res.json({
      success: true,
      winnerName: String(parsed.winnerName || normalizedScores[0]?.name || ""),
      verdictSummary: String(parsed.verdictSummary || ""),
      scores: normalizedScores,
      sources: webCtx?.fetchedSources || [],
      groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      modelUsed: result.modelUsed,
      latencyMs: Date.now() - start,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Model Judge evaluation failed" });
  }
});

// SARVAGYA Universal Orchestrator Status & Health
app.get("/api/orchestrator/status", async (_req: Request, res: Response) => {
  try {
    const health = await providerRegistry.getOverallHealth();
    return res.json({
      success: true,
      timestamp: new Date().toISOString(),
      providers: health,
      primaryEngines: {
        gemini: `Google Gemini (${PRIMARY_GEMINI_MODEL} / ${SECONDARY_WORKHORSE_GEMINI_MODEL} / ${SECONDARY_GEMINI_MODEL})`,
        astra: health.astra?.isConfigured
          ? `OpenAI Direct API (${health.astra.preferredModel})`
          : "API Key Required (OPENAI_API_KEY not configured on server)",
        claude: health.claude?.isConfigured
          ? `Anthropic Direct API (${health.claude.preferredModel})`
          : "API Key Required (ANTHROPIC_API_KEY not configured on server)",
        deepseek: health.deepseek?.isConfigured
          ? `DeepSeek Direct API (${health.deepseek.preferredModel})`
          : "API Key Required (DEEPSEEK_API_KEY not configured on server)",
      },
      orchestratorMode: "SARVAGYA Universal Controller",
      truthfulnessPolicy: "verified_runtime_only",
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Live Provider List & Connection Diagnostics
app.get("/api/models/providers", async (_req: Request, res: Response) => {
  try {
    const health = await providerRegistry.getOverallHealth();
    const ecosystemBridges = {
      appleIntelligence: {
        name: "Apple Intelligence & Siri Bridge",
        status: "Persona Prompt Mode (Browser-Only Simulation)",
        capabilityMode: "PROMPT_PERSONA_BRIDGE",
        externalDeviceConnected: false,
        platform: "Web Browser Simulation / Intent Formatting",
      },
      samsungGalaxyAI: {
        name: "Samsung Galaxy AI Suite Bridge",
        status: "Neural Translate & Text Tools Active",
        capabilityMode: "PROMPT_PERSONA_BRIDGE",
        externalDeviceConnected: false,
        platform: "Web Browser / Server Translation Route",
      },
      amazonAlexa: {
        name: "Amazon Alexa+ Smart Home Bridge",
        status: "Local Persistent Routines & SSRF-Safe Webhooks (No External Alexa Hub Linked)",
        capabilityMode: "LOCAL_PERSISTENT_AND_WEBHOOK",
        externalDeviceConnected: false,
        platform: "Server Routine Store & Outbound Webhook Dispatch",
      },
      googleAssistant: {
        name: "Google Assistant Ecosystem Bridge",
        status: "Server Timers, Reminders & OAuth Workspace Active (No External Google Home Hardware Linked)",
        capabilityMode: "LOCAL_PERSISTENT_AND_OAUTH",
        externalDeviceConnected: false,
        platform: "SARVAGYA Server & Google Workspace OAuth",
      },
    };

    return res.json({
      success: true,
      providers: health,
      ecosystemBridges,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Live Dynamic Model Catalog & Capability Matrix
app.get("/api/models/catalog", async (req: Request, res: Response) => {
  try {
    const force = req.query.refresh === "true";
    const [catalog, openaiDetail, anthropicDetail, deepseekDetail] = await Promise.all([
      refreshGeminiCatalog(force),
      astraProvider.getDetailedAvailability(),
      claudeProvider.getDetailedAvailability(),
      deepseekProvider.getDetailedAvailability(),
    ]);
    const meta = getCatalogMeta();

    return res.json({
      success: true,
      fetchedAt: new Date(catalog.fetchedAt || Date.now()).toISOString(),
      lastVerifiedAt: meta.lastVerifiedAt ? new Date(meta.lastVerifiedAt).toISOString() : null,
      catalogStatus: catalog.catalogStatus,
      rawCatalogVerified: catalog.rawCatalogVerified,
      catalogError: catalog.lastError,
      evolution: getModelEvolutionSummary(),
      models: catalog.models,
      externalProviders: {
        openai: {
          configured: openaiDetail.keyConfigured && openaiDetail.authSucceeded !== false,
          catalogVerified: Boolean(openaiDetail.catalogRetrieved),
          defaultModel: openaiDetail.activeModel,
          discoveredModels: openaiDetail.discoveredModels,
          state: openaiDetail.state,
        },
        anthropic: {
          configured: anthropicDetail.keyConfigured && anthropicDetail.authSucceeded !== false,
          catalogVerified: Boolean(anthropicDetail.catalogRetrieved),
          defaultModel: anthropicDetail.activeModel,
          discoveredModels: anthropicDetail.discoveredModels,
          state: anthropicDetail.state,
        },
        deepseek: {
          configured: deepseekDetail.keyConfigured && deepseekDetail.authSucceeded !== false,
          catalogVerified: Boolean(deepseekDetail.catalogRetrieved),
          defaultModel: deepseekDetail.activeModel,
          discoveredModels: deepseekDetail.discoveredModels,
          state: deepseekDetail.state,
        },
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Failed to retrieve live model catalog" });
  }
});

// Server-Managed Provider Status (Zero Browser API Key Injection)
app.post("/api/models/configure", async (_req: Request, res: Response) => {
  const [openaiConfigured, anthropicConfigured, deepseekConfigured] = await Promise.all([
    astraProvider.isAvailable(),
    claudeProvider.isAvailable(),
    deepseekProvider.isAvailable(),
  ]);
  return res.json({
    success: true,
    message: "Provider credentials are managed strictly via server environment variables.",
    status: {
      openaiConfigured,
      anthropicConfigured,
      deepseekConfigured,
      geminiConfigured: isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini"),
    },
  });
});

// Test Real Connection & Operations to Provider / Model
app.post("/api/models/test-connection", async (req: Request, res: Response) => {
  try {
    const { provider = "gemini", model, operation = "text" } = req.body || {};
    const target = providerRegistry.get(provider);
    if (!target) {
      return res.status(400).json({ success: false, error: `Provider '${provider}' not found.` });
    }

    const result = await testModelOperation({ provider, model, operation });
    return res.json({
      success: result.success,
      provider: result.provider,
      latencyMs: result.latencyMs,
      modelUsed: result.model,
      operation: result.operation,
      sampleResponse: result.sampleResponse,
      message: result.message,
      ...(result.error ? { error: result.error } : {}),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Multi-Model Council Synthesis Endpoint
app.post("/api/council", async (req: Request, res: Response) => {
  try {
    const { query, prompt, message } = req.body;
    const targetQuery = (query || prompt || message || "").trim();
    if (!targetQuery) {
      return res.status(400).json({ success: false, error: "Query is required for Multi-Model Council." });
    }

    const orchestration = await aiOrchestrator.orchestrate(targetQuery, {
      mode: "council",
      uid: (req as AuthenticatedRequest).authUser?.uid,
      enableSearch: true,
    });

    return res.json({
      success: true,
      councilResult: orchestration.result,
      decision: orchestration.decision,
      latencyMs: orchestration.result.latencyMs,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Personal Assistant Timers (Auth Required, Per-UID Isolated)
app.get("/api/assistant/timers", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getAssistantManagerForUser(req.authUser!.uid);
  return res.json({ success: true, timers: mgr.listTimers() });
});

app.post("/api/assistant/timers", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getAssistantManagerForUser(req.authUser!.uid);
  const { label = "Timer", durationSeconds = 300 } = req.body;
  const timer = mgr.startTimer(label, Number(durationSeconds));
  return res.json({ success: true, timer });
});

app.delete("/api/assistant/timers/:id", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getAssistantManagerForUser(req.authUser!.uid);
  const { id } = req.params;
  const deleted = mgr.deleteTimer(id);
  return res.json({ success: deleted });
});

// Personal Assistant Reminders (Auth Required, Per-UID Isolated)
app.get("/api/assistant/reminders", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getAssistantManagerForUser(req.authUser!.uid);
  return res.json({ success: true, reminders: mgr.listReminders() });
});

app.post("/api/assistant/reminders", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getAssistantManagerForUser(req.authUser!.uid);
  const { title, datetime, category, priority } = req.body;
  if (!title) return res.status(400).json({ success: false, error: "Title is required" });
  const reminder = mgr.addReminder({ title, datetime, category, priority });
  return res.json({ success: true, reminder });
});

app.put("/api/assistant/reminders/:id", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getAssistantManagerForUser(req.authUser!.uid);
  const { id } = req.params;
  const { completed } = req.body;
  const updated = mgr.toggleReminder(id, completed);
  if (!updated) return res.status(404).json({ success: false, error: "Reminder not found" });
  return res.json({ success: true, reminder: updated });
});

app.delete("/api/assistant/reminders/:id", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getAssistantManagerForUser(req.authUser!.uid);
  const { id } = req.params;
  const deleted = mgr.deleteReminder(id);
  return res.json({ success: deleted });
});

// Personal Assistant Routines & Daily Briefing (Auth Required for Routines, Per-UID Isolated)
app.get("/api/assistant/routines", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getAssistantManagerForUser(req.authUser!.uid);
  return res.json({ success: true, routines: mgr.getRoutines() });
});

app.post("/api/assistant/routines/trigger", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const mgr = getAssistantManagerForUser(req.authUser!.uid);
    const { routineId, latitude, longitude } = req.body || {};
    const lat = typeof latitude === "number" ? latitude : 28.6139;
    const lon = typeof longitude === "number" ? longitude : 77.209;
    const outcome = await mgr.executeRoutine(String(routineId || ""), lat, lon);
    if (!outcome) return res.status(404).json({ success: false, error: "Routine not found" });
    return res.json(outcome);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Routine execution failed" });
  }
});

app.post("/api/assistant/command", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const mgr = getAssistantManagerForUser(req.authUser!.uid);
    const { command, latitude, longitude } = req.body || {};
    const trimmed = String(command || "").trim();
    if (!trimmed) {
      return res.status(400).json({ success: false, error: "command is required." });
    }
    const lat = typeof latitude === "number" ? latitude : 28.6139;
    const lon = typeof longitude === "number" ? longitude : 77.209;
    const result = await mgr.executeNaturalCommand(trimmed, lat, lon);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Assistant command execution failed" });
  }
});

app.get("/api/assistant/briefing", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const mgr = getAssistantManagerForUser(req.authUser?.uid);
    const lat = req.query.lat ? Number(req.query.lat) : 28.6139;
    const lon = req.query.lon ? Number(req.query.lon) : 77.209;
    const briefing = await mgr.generateDailyBriefing(lat, lon);
    return res.json({ success: true, briefing });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 9 Specialist Autonomous Agents Execution Endpoint
app.post("/api/agent/execute-specialist", async (req: Request, res: Response) => {
  try {
    const { agentType, goal, parameters = {} } = req.body;
    if (!agentType || !goal) {
      return res.status(400).json({ success: false, error: "agentType and goal are required." });
    }
    const normalizedAgentType = normalizeSpecialistAgentType(String(agentType));
    const result = await specialistAgentsEngine.executeAgent(normalizedAgentType, goal, parameters);
    return res.json({ success: true, result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// SARVAGYA Universal Orchestrator Chat Endpoint
app.post("/api/orchestrator/chat", async (req: Request, res: Response) => {
  try {
    const { message, prompt, mode = "auto", enableSearch = true, enableCodeExecution = false, attachments = [], context = [] } = req.body;
    const input = (message || prompt || "").trim();
    if (!input && attachments.length === 0) {
      return res.status(400).json({ error: "Message input is required." });
    }

    const result = await aiOrchestrator.orchestrate(input, {
      mode,
      uid: (req as AuthenticatedRequest).authUser?.uid,
      enableSearch,
      enableCodeExecution,
      attachments,
      context,
    });

    return res.json({
      success: true,
      result: result.result,
      decision: result.decision,
      intent: result.intent,
      complexity: result.complexity,
      eventsCount: result.events.length,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Approvals & Human Guardian Gates (Auth Required, Per-UID Isolated)
app.get("/api/orchestrator/approvals", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getApprovalManagerForUser(req.authUser!.uid);
  const pending = mgr.listPending();
  return res.json({ success: true, count: pending.length, pending });
});

app.post("/api/orchestrator/approve", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getApprovalManagerForUser(req.authUser!.uid);
  const { approvalId, approved = true, authorizedBy = "Commander" } = req.body;
  if (!approvalId) {
    return res.status(400).json({ error: "approvalId is required." });
  }
  const resolved = mgr.resolveApproval(approvalId, approved, authorizedBy);
  if (!resolved) {
    return res.status(404).json({ error: "Approval request not found." });
  }
  return res.json({ success: true, approval: resolved });
});

// Shared Memory Center API (Auth Required, Per-UID Isolated)
app.get("/api/memory/list", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getMemoryManagerForUser(req.authUser!.uid);
  const layer = req.query.layer as any;
  const memories = layer ? mgr.getMemoriesByLayer(layer) : mgr.getAll();
  return res.json({ success: true, count: memories.length, memories });
});

app.post("/api/memory/add", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getMemoryManagerForUser(req.authUser!.uid);
  const { layer = "knowledge", title, content, tags = [], source = "User" } = req.body;
  if (!title || !content) {
    return res.status(400).json({ error: "title and content are required." });
  }
  const created = mgr.addMemory({
    layer,
    title,
    content,
    tags,
    source,
    approved: true,
  });
  return res.json({ success: true, memory: created });
});

app.get("/api/memory/search", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const mgr = getMemoryManagerForUser(req.authUser!.uid);
  const query = String(req.query.q || req.query.query || "").trim();
  const limit = Math.min(20, Math.max(1, Number(req.query.limit || 5)));
  const memories = query ? await mgr.searchRelevantContextSemantic(query, limit) : mgr.getAll().slice(0, limit);
  return res.json({ success: true, count: memories.length, memories });
});

app.patch("/api/memory/:id", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getMemoryManagerForUser(req.authUser!.uid);
  const allowed = pickAllowedFields(req.body || {}, ["layer", "title", "content", "tags", "source", "approved"]);
  const updated = mgr.updateMemory(req.params.id, allowed as any);
  if (!updated) {
    return res.status(404).json({ success: false, error: "Memory record not found." });
  }
  return res.json({ success: true, memory: updated });
});

app.delete("/api/memory/:id", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getMemoryManagerForUser(req.authUser!.uid);
  const removed = mgr.deleteMemory(req.params.id);
  if (!removed) {
    return res.status(404).json({ success: false, error: "Memory record not found." });
  }
  return res.json({ success: true, memories: mgr.getAll() });
});

// Audit Logs (Auth Required, Per-UID Isolated)
app.get("/api/audit/logs", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const mgr = getApprovalManagerForUser(req.authUser!.uid);
  const logs = mgr.getRecentLogs(50);
  return res.json({ success: true, count: logs.length, logs });
});

/* -------------------------------------------------------------------------- */
/*        AI-GENERATED TEXT ENTRIES & CHRONOLOGICAL REPOSITORY ENDPOINTS      */
/* -------------------------------------------------------------------------- */

// 1. Get AI-Generated Text Entries (Scoped to authenticated user; public RSS only when anonymous)
app.get("/api/ai-entries", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const mgr = getAiEntriesManagerForUser(req.authUser?.uid);
    const query = (req.query.query as string) || (req.query.search as string) || "";
    const exactPhrase = req.query.exactPhrase === "true" || req.query.exact === "true";
    const semantic = req.query.semantic === "true";
    const dateFilter = (req.query.dateFilter as any) || "all";
    const sourceFilter = (req.query.sourceFilter as string) || "all";
    const categoryFilter = (req.query.categoryFilter as string) || "all";
    const sortBy = (req.query.sortBy as any) || "desc";
    const grouped = req.query.grouped !== "false";

    if (semantic && query.trim() && !exactPhrase) {
      const semRes = await mgr.searchEntriesSemantic({
        query,
        dateFilter,
        sourceFilter,
        categoryFilter,
      });
      return res.json({
        success: true,
        grouped: false,
        semanticMode: semRes.mode,
        count: semRes.entries.length,
        entries: semRes.entries,
      });
    }

    if (req.query.groupByDate === "true") {
      const dateGroups = mgr.getChronologicalDateGroups({
        query,
        exactPhrase,
        sourceFilter,
        categoryFilter,
        sortBy: sortBy === "asc" ? "asc" : "desc",
      });
      const totalCount = dateGroups.reduce((acc, g) => acc + g.entryCount, 0);
      return res.json({
        success: true,
        groupedByDate: true,
        sortBy,
        totalCount,
        dateGroups,
      });
    }

    if (grouped) {
      const groupedData = mgr.getGroupedEntries({
        query,
        exactPhrase,
        sourceFilter,
        categoryFilter,
      });
      return res.json({
        success: true,
        grouped: true,
        ...groupedData,
      });
    }

    const flatEntries = mgr.searchEntries({
      query,
      exactPhrase,
      dateFilter,
      sourceFilter,
      categoryFilter,
      sortBy,
    });

    return res.json({
      success: true,
      grouped: false,
      count: flatEntries.length,
      entries: flatEntries,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Record new AI-generated text entry (Auth Required, Per-UID Isolated)
app.post("/api/ai-entries", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const mgr = getAiEntriesManagerForUser(req.authUser!.uid);
    const { title, content, source, sourceType, modelUsed, category = "general", tags = [], sources = [] } = req.body;
    if (!title || !content) {
      return res.status(400).json({ success: false, error: "Title and content are required." });
    }

    const recorded = mgr.recordAIEntry({
      title,
      content,
      source: source || "SARVAGYA AI Engine",
      sourceType: sourceType || "model_output",
      modelUsed: modelUsed || PRIMARY_GEMINI_MODEL,
      category,
      tags,
      sources,
    });

    return res.json({ success: true, entry: recorded });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 2b. Update / Add / Remove Tags for an AI text entry (Auth Required, Per-UID Isolated)
app.put("/api/ai-entries/:id/tags", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const mgr = getAiEntriesManagerForUser(req.authUser!.uid);
    const { id } = req.params;
    const { tags } = req.body;
    if (!Array.isArray(tags)) {
      return res.status(400).json({ success: false, error: "Tags array is required." });
    }

    const updated = mgr.updateEntryTags(id, tags);
    if (!updated) {
      return res.status(404).json({ success: false, error: "Entry not found." });
    }

    return res.json({ success: true, entry: updated });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 2c. AI Tag Suggester based on entry text content
app.post("/api/ai-entries/suggest-tags", (req: Request, res: Response) => {
  try {
    const { content = "", title = "", existingTags = [] } = req.body;
    const suggestions = aiEntriesManager.suggestTags(content, title, existingTags);
    return res.json({ success: true, suggestedTags: suggestions });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Summarize Key Information from AI-generated entries
app.get("/api/ai-entries/summary", (req: AuthenticatedRequest, res: Response) => {
  try {
    const mgr = getAiEntriesManagerForUser(req.authUser?.uid);
    const summary = mgr.generateLiveSummary();
    return res.json({ success: true, summary });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/* -------------------------------------------------------------------------- */
/*             MCP (MODEL CONTEXT PROTOCOL) AI AUTOMATION ENDPOINTS           */
/* -------------------------------------------------------------------------- */

// 1. MCP Standard JSON-RPC Endpoint (tools/list, tools/call, resources/list)
app.post("/api/mcp/rpc", async (req: AuthenticatedRequest, res: Response) => {
  try {
    if ((req.body?.method === "tools/call" || req.body?.method === "resources/read") && !req.authUser) {
      return res.status(401).json({
        jsonrpc: "2.0",
        id: req.body?.id ?? 1,
        error: { code: -32001, message: "Authentication required to access stateful MCP automation tools or user session resources." },
      });
    }
    const mgr = getMcpServerForUser(req.authUser?.uid);
    const rpcResponse = await mgr.handleJSONRPCAsync(req.body);
    return res.json(rpcResponse);
  } catch (err: any) {
    return res.status(500).json({ jsonrpc: "2.0", id: req.body?.id || 1, error: { code: -32603, message: err.message } });
  }
});

// 2. MCP System State & Active Autonomous Sessions
app.get("/api/mcp/status", (req: AuthenticatedRequest, res: Response) => {
  try {
    const mgr = getMcpServerForUser(req.authUser?.uid);
    const data = mgr.getSessions();
    return res.json({
      success: true,
      timestamp: new Date().toISOString(),
      protocol: "Model Context Protocol (MCP) 2026",
      systems: {
        stractiai: "Vision-Based Screen Automation & Object Detection",
        botplayers: "Modular Reinforcement Learning Game Agents (PPO/DQN)",
        sima: "Google DeepMind Scalable Instructable Multiworld Agent (3D)",
        ticketRPA: "Autonomous Web Automation & Form Auto-Fill with Security Gate",
      },
      ...data,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 3. MCP Game Automation Action Dispatch (StractiAI, BotPlayers, SIMA) (Auth Required, Per-UID Isolated)
app.post("/api/mcp/game/action", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const mgr = getMcpServerForUser(req.authUser!.uid);
    const { system = "StractiAI", gameTitle = "Game Arena", actionGoal = "farm_resources", instruction, policy = "PPO" } = req.body;

    let toolName = "stractiai_screen_automation";
    let args: any = { gameTitle, actionGoal };

    if (system === "SIMA" || instruction) {
      toolName = "sima_3d_multiworld_agent";
      args = { instruction: instruction || "Navigate to objective and collect items" };
    } else if (system === "BotPlayers" || req.body.useRL) {
      toolName = "botplayers_rl_agent";
      args = { gameGenre: "rpg", policyType: policy };
    }

    const result = await mgr.executeToolAsync(toolName, args);
    return res.json({ success: true, result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 4. MCP Autonomous Web RPA Ticket Booking Dispatch (Auth Required, Per-UID Isolated)
app.post("/api/mcp/tickets/book", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const mgr = getMcpServerForUser(req.authUser!.uid);
    const {
      provider = "IRCTC_RAILWAYS",
      origin = "Delhi",
      destination = "Agra",
      travelDate,
      passengerName = "Aryan Sharma",
      preferredSeat = "WINDOW",
      adultApprovalConfirmed = false,
    } = req.body;

    const result = await mgr.executeToolAsync("rpa_ticket_booking_bot", {
      provider,
      origin,
      destination,
      travelDate: travelDate || new Date().toISOString().split("T")[0],
      passengerName,
      preferredSeat,
      adultApprovalConfirmed,
    });

    return res.json({ success: true, result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 5. MCP Ticket Booking OTP Security Verification (Auth Required, Per-UID Isolated)
app.post("/api/mcp/tickets/verify-otp", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const mgr = getMcpServerForUser(req.authUser!.uid);
    const { bookingId, otpCode } = req.body;
    if (!bookingId || !otpCode) {
      return res.status(400).json({ error: "bookingId and otpCode are required." });
    }

    const verified = mgr.verifyBookingOTP(bookingId, otpCode);
    if (!verified) {
      return res.status(400).json({ success: false, error: "Invalid OTP code. Please enter valid verification code." });
    }

    return res.json({ success: true, booking: verified, message: "Human Guardian Verified. Ticket Confirmed." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 6. MCP Gateway: List Tools (Standard JSON-RPC 2.0 Spec)
app.get("/api/mcp/tools", (_req: Request, res: Response) => {
  try {
    return res.json({ jsonrpc: "2.0", result: { tools: mcpGateway.listTools() } });
  } catch (err: any) {
    return res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: err.message } });
  }
});

// 7. MCP Gateway: List Resources
app.get("/api/mcp/resources", (_req: Request, res: Response) => {
  try {
    return res.json({ jsonrpc: "2.0", result: { resources: mcpGateway.listResources() } });
  } catch (err: any) {
    return res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: err.message } });
  }
});

const STATEFUL_MCP_GATEWAY_TOOLS = new Set([
  "stractiai_screen_automation",
  "botplayers_rl_agent",
  "sima_3d_multiworld_agent",
  "rpa_ticket_booking_bot",
]);

// 8. MCP Gateway: Read Resource by URI (Enforces auth & per-UID isolation on user session URIs)
app.post("/api/mcp/resources/read", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { uri } = req.body;
    if (!uri) return res.status(400).json({ jsonrpc: "2.0", error: { code: -32602, message: "Resource URI is required." } });

    const uriStr = String(uri);
    const isUserScopedUri = uriStr.startsWith("mcp://games/") || uriStr.startsWith("mcp://tickets/");
    if (isUserScopedUri && !req.authUser?.uid) {
      return res.status(401).json({
        jsonrpc: "2.0",
        error: { code: -32001, message: "Authentication required to read user-scoped MCP session resources." },
      });
    }

    const result = await mcpGateway.readResource(uriStr, req.authUser?.uid);
    return res.json({ jsonrpc: "2.0", result });
  } catch (err: any) {
    return res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: err.message } });
  }
});

// 9. MCP Gateway: Call Tool (Standard MCP JSON-RPC 2.0 Compliant; Auth & Per-UID Isolation on Stateful Tools)
app.post("/api/mcp/call", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { params } = req.body;
    const toolName = params?.name || req.body?.name || req.body?.tool;
    const toolArgs = params?.arguments || req.body?.arguments || req.body?.args || {};

    if (!toolName) {
      return res.status(400).json({
        jsonrpc: "2.0",
        error: { code: -32601, message: "Invalid MCP request. Missing tool name." },
      });
    }

    if (STATEFUL_MCP_GATEWAY_TOOLS.has(String(toolName)) && !req.authUser?.uid) {
      return res.status(401).json({
        jsonrpc: "2.0",
        error: { code: -32001, message: "Authentication required to execute stateful MCP automation tools." },
      });
    }

    const result = await mcpGateway.callTool(String(toolName), toolArgs, req.authUser?.uid);
    return res.json({ jsonrpc: "2.0", result });
  } catch (err: any) {
    return res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: err.message } });
  }
});

// 10. Host OS Runtime & Google Gemini / World Wide Web Connectivity Telemetry
app.get("/api/mcp/hardware-status", (_req: Request, res: Response) => {
  try {
    const status = mcpGateway.getHardwareStatus();
    return res.json({ success: true, timestamp: new Date().toISOString(), status });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 11. Hybrid Offline/Online AI Router Execution
app.post("/api/mcp/hybrid-query", async (req: Request, res: Response) => {
  try {
    const { prompt, preferOnline = true } = req.body;
    if (!prompt) return res.status(400).json({ success: false, error: "Prompt is required." });

    const result = await executeHybridModelRequest(prompt, preferOnline !== false);
    if (result.unavailable) {
      return res.status(503).json({ success: false, ...result, timestamp: new Date().toISOString() });
    }
    return res.json({ success: true, ...result, timestamp: new Date().toISOString() });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
app.post("/api/ai-pillars/execute", async (req: Request, res: Response) => {
  try {
    const { pillar, subFeature, input, prompt, query, contextData, targetLanguage, documentText } = req.body || {};
    const effectiveInput =
      [input, prompt, query].find((v) => typeof v === "string" && v.trim().length > 0)?.trim() || "";

    if (!effectiveInput && !documentText) {
      return res.status(400).json({ error: "Input or document content is required." });
    }

    let pillarDirective = "";
    let systemInstruction = "";

    switch (pillar) {
      case "multimodal":
        systemInstruction = `You are SARVAGYA AI Multimodal Intelligence Engine. Specialize in cross-modal reasoning: Natural Language Processing (semantic parsing, structural JSON/XML extraction, sentiment, multi-turn reasoning), Computer Vision & OCR transcription, speech/audio prosody & vocal inflection synthesis directives, and unified multimodal fusion. Output exhaustive, production-grade responses.`;
        pillarDirective = `[PILLAR: MULTIMODAL UNDERSTANDING & GENERATION | Sub-Feature: ${subFeature || "general"}]`;
        break;

      case "software_dev":
        systemInstruction = `You are SARVAGYA AI Senior Software & Systems Architect. Specialize in multi-language code synthesis and translation (Python, TypeScript, C++, Rust, Go, SQL), automated static analysis, vulnerability scanning (OWASP, memory safety, race conditions), algorithmic optimization, real host execution verification, and real-world API / OpenAPI function-calling schema generation. Produce clean, idiomatic, fully functional code with zero placeholders.`;
        pillarDirective = `[PILLAR: SOFTWARE DEVELOPMENT & TECHNICAL EXECUTION | Sub-Feature: ${subFeature || "code_synthesis"}] Target language: ${targetLanguage || "TypeScript"}`;
        break;

      case "data_science_rag":
        systemInstruction = `You are SARVAGYA AI Data Science & Retrieval-Augmented Generation (RAG) Specialist. Specialize in statistical hypothesis testing, descriptive and predictive analytics, dynamic visualization parameters, and strict semantic document retrieval. When provided with document content, extract verified citations, pinpoint exact source anchors, and synthesize conclusive insights without hallucination.`;
        pillarDirective = `[PILLAR: DATA SCIENCE & ADVANCED ANALYTICS | Sub-Feature: ${subFeature || "rag_analysis"}]`;
        break;

      case "productivity_workflow":
        systemInstruction = `You are SARVAGYA AI Autonomous Workflow & Productivity Orchestrator. Specialize in parsing human intent into deterministic multi-step directed acyclic graph (DAG) pipelines, drafting Google Workspace artifacts (Gmail executive responses, Google Sheets tabular formulas, Google Docs briefing outlines, Google Calendar events), and structuring enterprise automation workflows.`;
        pillarDirective = `[PILLAR: PRODUCTIVITY & WORKFLOW AUTOMATION | Sub-Feature: ${subFeature || "dag_pipeline"}]`;
        break;

      case "domain_intelligence":
        systemInstruction = `You are SARVAGYA AI Specialized Domain Intelligence Core. Specialize in three high-depth domains: 1. Academic & Scientific Research (advanced mathematical proofs, chemical synthesis, molecular biological pathways, AlphaFold structures, clinical synthesis), 2. Quantitative Financial & Market Analytics (valuation models, Sharpe ratio, VaR, Black-Scholes, market catalyst tracking), and 3. Creative Arts & Screenwriting (cinematic scene breakdown, dialogue subtext, character archetypes, three-act worldbuilding).`;
        pillarDirective = `[PILLAR: SPECIALIZED DOMAIN INTELLIGENCE | Sub-Feature: ${subFeature || "stem_bioscience"}]`;
        break;

      case "web_grounding":
        systemInstruction = `You are SARVAGYA AI Real-Time Web Grounding & Connectivity Engine. Specialize in retrieving up-to-the-minute facts, breaking market movements, live scientific publications, and official technical documentation from the live worldwide web via Google Search Grounding. Provide full source citations, URL provenance, and verification confidence ratings.`;
        pillarDirective = `[PILLAR: REAL-TIME WEB GROUNDING & CONNECTIVITY | Sub-Feature: ${subFeature || "live_search"}]`;
        break;

      case "major_categories":
        systemInstruction = `You are SARVAGYA AI Epistemology & Theoretical AI Core. Specialize in analyzing the fundamental thresholds of Artificial Intelligence:
1. Narrow AI (Weak AI): Systems designed and trained for specific tasks (image recognition, language translation, recommendation algorithms). Benchmark bounds, optimization functions, and deployment realities.
2. General AI (AGI / Strong AI): Theoretical systems with generalized cognitive capacity to understand, learn, and apply knowledge across any intellectual domain at human parity.
3. Superintelligence (ASI): Theoretical intelligence vastly surpassing human capability, creativity, scientific theorem synthesis, and recursive self-improvement.
Deliver authoritative, scientifically rigorous, and deeply structured analysis.`;
        pillarDirective = `[AI TAXONOMY: MAJOR CATEGORIES OF ARTIFICIAL INTELLIGENCE | Focus: ${subFeature || "general_analysis"}]`;
        break;

      case "architecture_types":
        systemInstruction = `You are SARVAGYA AI Deep Learning & Architecture Specialist. Specialize in core AI architectural paradigms:
1. Large Language Models (LLMs): Transformer attention heads, positional encodings, token generation, KV cache optimization, structured JSON/code generation.
2. Multimodal AI: Cross-attention fusion between text, vision, audio, and code embeddings within synchronized latent spaces.
3. Computer Vision AI: Vision Transformers (ViT), convolutional backbones, zero-shot object detection, OCR from documents/handwriting.
4. Speech & Audio AI: Conformer/Whisper ASR, neural vocoders, emotional prosody, real-time voice synthesis, multi-language translation.
5. Generative AI (GenAI): Latent diffusion models, flow matching, autoregressive token modeling for text, images, video, sound, and 3D assets.
6. Edge & On-Device AI: INT4/INT8 quantization, NPU execution graphs, low-power inference, zero-cloud dependency.
7. Autonomous Agent AI: ReAct reasoning loops, long-term memory retrieval, dynamic tool calling, multi-step goal DAG completion.
Deliver publication-grade architectural breakdowns, code patterns, and benchmark metrics.`;
        pillarDirective = `[AI ARCHITECTURE: CORE AI TYPES BY ARCHITECTURE & CAPABILITY | Architecture: ${subFeature || "llm"}]`;
        break;

      case "ai_ecosystems":
        systemInstruction = `You are SARVAGYA AI Frontier Model & Ecosystem Benchmarking Specialist. SARVAGYA AI was created in India by Aryan Sharma as a universal AI command hub. Deliver authoritative, accurate technical comparisons across real AI model families:

1. Proprietary & Frontier Labs:
   - OpenAI: GPT-4o, GPT-4.1, and o3 / o4-mini reasoning models.
   - Anthropic: Claude Opus 4 and Claude Sonnet 4 for coding, reasoning, and long-form analysis.
   - Google DeepMind: Gemini 2.5 & 3.x models and open-weight Gemma models with multimodal reasoning and Google Search grounding.
   - xAI: Grok 3 reasoning and web-grounded models.

2. Open-Weight Ecosystems:
   - DeepSeek: DeepSeek V3 and DeepSeek R1 reasoning models.
   - Meta: Llama 4 Scout / Maverick open-weight multimodal architectures.
   - Alibaba: Qwen 2.5 & Qwen 3 multilingual coding and STEM models.
   - Zhipu AI: GLM-4 open-weight and bilingual agent models.
   - Moonshot AI: Kimi long-context reasoning models.
   - Mistral AI: Mistral Large and sparse mixture-of-experts architectures.

3. Specialized Platforms:
   - Microsoft Copilot, Perplexity AI, Google Veo / Imagen / Lyria.

Provide objective, verifiable, web-grounded comparisons without inventing unreleased model versions.`;
        pillarDirective = `[AI ECOSYSTEMS: FRONTIER MODEL FAMILIES | Ecosystem: ${subFeature || "google_gemini"}]`;
        break;

      default:
        systemInstruction = `You are SARVAGYA AI, an absolute universal artificial intelligence ecosystem. Deliver authoritative, live web-grounded, production-grade intelligence.`;
        pillarDirective = `[PILLAR: UNIVERSAL AI INTELLIGENCE]`;
    }

    const needsSearch = needsLiveWebForPrompt(
      effectiveInput || "SARVAGYA Universal AI",
      req.body?.enableSearch === false ? false : true
    );

    const webCtx = await enrichPromptWithLiveWeb(effectiveInput || "", {
      enableSearch: needsSearch,
      maxUrls: 2,
    }).catch(() => null);

    const promptPayload = `${pillarDirective}
User Input / Request: ${webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : (effectiveInput || "Analyze provided dataset")}
${documentText ? `Document Context (for RAG parsing):\n"""\n${documentText.slice(0, 8000)}\n"""\n` : ""}
Context Metadata: ${JSON.stringify(contextData || {})}`;

    let replyText = "";
    let finalModelUsed = PRIMARY_GEMINI_MODEL;
    let sources: Array<{ title: string; uri: string }> = [...(webCtx?.fetchedSources || [])];
    let isFallback = false;
    const effectiveSystemInstruction = webCtx?.securityRule
      ? `${systemInstruction}\n\n${webCtx.securityRule}`
      : systemInstruction;

    try {
      if (needsSearch) {
        const grounded = await executeGroundedQuery({
          prompt: promptPayload,
          preferredModel: PRIMARY_GEMINI_MODEL,
          systemInstruction: effectiveSystemInstruction,
          temperature: 0.35,
          searchQueries: effectiveInput ? [effectiveInput] : undefined,
        });
        replyText = grounded.reply;
        finalModelUsed = grounded.modelUsed;
        sources = mergeUniqueSources(sources, grounded.sources || []);
        if (
          grounded.executionMode === "live_feed_direct_synthesis" ||
          grounded.modelUsed === "sarvagya-universal-cognitive-engine"
        ) {
          isFallback = true;
        }
      } else {
        const { response, modelUsed } = await generateContentSafe({
          contents: [{ role: "user", parts: [{ text: promptPayload }] }],
          config: {
            systemInstruction: effectiveSystemInstruction,
            temperature: 0.35,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
          preferredModel: PRIMARY_GEMINI_MODEL,
          timeoutMs: 9500,
        });
        replyText = response.text || "";
        finalModelUsed = modelUsed;
      }
    } catch {
      const solved = await solveUniversalQuery(effectiveInput || pillar || "Analyze");
      replyText = solved.text;
      finalModelUsed = "sarvagya-universal-cognitive-engine";
      sources = mergeUniqueSources(sources, solved.sources || []);
      isFallback = true;
    }

    if (!replyText) {
      const solved = await solveUniversalQuery(effectiveInput || pillar || "Analyze");
      replyText = solved.text;
      finalModelUsed = "sarvagya-universal-cognitive-engine";
      sources = mergeUniqueSources(sources, solved.sources || []);
      isFallback = true;
    }

    return res.json({
      success: true,
      pillar,
      subFeature,
      response: replyText,
      sources,
      groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      timestamp: new Date().toISOString(),
      executionMode: isFallback ? "cognitive_fallback" : "live_server_side_sdk",
      isQuotaFallback: isFallback,
      modelUsed: finalModelUsed,
    });
  } catch (error: any) {
    console.debug("AI Pillars Execution notice:", sanitizeErrorReason(error));
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to execute AI pillar pipeline.",
    });
  }
});

function isQuotaError(err: any): boolean {
  if (!err) return false;
  const str = String(err.message || err.status || JSON.stringify(err)).toLowerCase();
  return (
    str.includes("429") ||
    str.includes("quota") ||
    str.includes("resource_exhausted") ||
    str.includes("rate limit") ||
    str.includes("rate_limit") ||
    str.includes("404") ||
    str.includes("not_found")
  );
}

// 1. Universal Multi-Assistant & 15-Model Persona Orchestration Endpoint
app.post("/api/universal/orchestrate", async (req: Request, res: Response) => {
  try {
    const {
      query,
      prompt,
      message,
      domain = "universal",
      assistantPersona,
      assistant,
      model,
      selectedModels = [],
      mode = "single", // "single" | "parallel" | "synthesis"
      contextData,
      enableSearch = true,
      enableCodeExecution = false,
    } = req.body || {};

    const userQuery = (query || prompt || message || "").trim();
    if (!userQuery) {
      return res.status(400).json({ error: "Query input is required." });
    }

    // Retrieve live RAG context from the continuous Knowledge Collector
    const liveRAGContext = knowledgeCollector.findRelevantContext(userQuery, 3);

    const getPersonaSystemDirective = (personaName: string): string => {
      const p = personaName.toLowerCase();
      if (p.includes("chatgpt") || p.includes("openai") || p.includes("gpt")) {
        return "Act as OpenAI GPT Assistant Persona within SARVAGYA AI. Deliver pragmatic, step-by-step logical reasoning, high-clarity code execution blocks, and fluid conversational synthesis.";
      }
      if (p.includes("claude") || p.includes("anthropic")) {
        return "Act as Anthropic Claude Analytical Persona within SARVAGYA AI. Embody deep constitutional reasoning, epistemic humility, structured long-form writing, and meticulous code verification.";
      }
      if (p.includes("grok") || p.includes("xai")) {
        return "Act as xAI Grok Reasoning Persona within SARVAGYA AI. Provide direct, mathematically rigorous analysis with live web grounding and clear technical conclusions.";
      }
      if (p.includes("deepseek")) {
        return "Act as DeepSeek Reasoning Persona within SARVAGYA AI. Produce chain-of-thought mathematical logic, algorithmic analysis, and clean code architecture.";
      }
      if (p.includes("qwen") || p.includes("alibaba")) {
        return "Act as Qwen Technical Persona within SARVAGYA AI. Specialize in structured context handling, multilingual intelligence, code generation, and math proofs.";
      }
      if (p.includes("llama") || p.includes("meta")) {
        return "Act as Meta Llama Systems Engineering Persona within SARVAGYA AI. Deliver open-weights systems engineering, high-throughput technical responses, and clear optimization advice.";
      }
      if (p.includes("mistral")) {
        return "Act as Mistral Analytical Persona within SARVAGYA AI. Emphasize multilingual precision, concise logic, and clean code generation.";
      }
      if (p.includes("glm") || p.includes("zhipu")) {
        return "Act as GLM Bilingual Persona within SARVAGYA AI. Specialize in bilingual technical clarity, structured tool outputs, and research synthesis.";
      }
      if (p.includes("kimi") || p.includes("moonshot")) {
        return "Act as Kimi Long-Context Persona within SARVAGYA AI. Specialize in document synthesis and comprehensive research summaries.";
      }
      if (p.includes("perplexity") || p.includes("sonar")) {
        return "Act as Perplexity Search-Grounded Research Persona within SARVAGYA AI. Provide real-time web citations, source verification, and synthesized factual briefings.";
      }
      if (p.includes("siri") || p.includes("apple")) {
        return "Act as Apple Intelligence & Siri Intent Router within SARVAGYA AI. Specialize in privacy-focused contextual intent parsing, App Intent schemas, and concise action directives.";
      }
      if (p.includes("alexa") || p.includes("amazon")) {
        return "Act as Amazon Alexa+ Routine Assistant within SARVAGYA AI. Specialize in structured automation workflows and smart-home webhook/state commands.";
      }
      if (p.includes("galaxy") || p.includes("samsung")) {
        return "Act as Samsung Galaxy AI Suite within SARVAGYA AI. Specialize in live translation, Note Assist summarization, and Circle to Search visual queries.";
      }
      if (p.includes("copilot") || p.includes("microsoft")) {
        return "Act as Microsoft Copilot Enterprise Persona within SARVAGYA AI. Specialize in workflow automation, TypeScript/C# architecture, and productivity document logic.";
      }
      return "Act as Google Gemini & Assistant within SARVAGYA AI. Combine multimodal vision/audio reasoning, deep web search grounding, and authoritative technical execution.";
    };

    const targetPersona = assistantPersona || assistant || "Google Gemini";

    // 1. Parallel Execution Mode across multiple requested models
    if (mode === "parallel" && Array.isArray(selectedModels) && selectedModels.length > 0) {
      const modelsToRun = selectedModels.slice(0, 4);
      const parallelPromises = modelsToRun.map(async (mPersona: string) => {
        const startTime = Date.now();
        const personaDirective = getPersonaSystemDirective(mPersona);
        const sysInst = `${personaDirective} Provide exhaustive, real, verified data with zero mock placeholders. Domain: ${domain}.${liveRAGContext ? `\n${liveRAGContext}` : ""}`;
        try {
          const resGrounded = await executeGroundedQuery({
            prompt: `[Model Persona: ${mPersona}]\nDomain: ${domain}\nQuery: ${userQuery}\nContext: ${JSON.stringify(contextData || {})}`,
            systemInstruction: sysInst,
            preferredModel: PRIMARY_GEMINI_MODEL,
          });
          return {
            persona: mPersona,
            status: "success",
            reply: resGrounded.reply,
            sources: resGrounded.sources,
            latencyMs: Date.now() - startTime,
            modelUsed: resGrounded.modelUsed,
          };
        } catch (err: any) {
          return {
            persona: mPersona,
            status: "error",
            unavailable: true,
            reply: `Execution failed (${mPersona}): ${err?.message || "Provider request failed"}`,
            sources: [],
            latencyMs: Date.now() - startTime,
            modelUsed: "none",
          };
        }
      });

      const parallelResults = await Promise.all(parallelPromises);
      return res.json({
        success: true,
        mode: "parallel",
        domain,
        query: userQuery,
        results: parallelResults,
        timestamp: new Date().toISOString(),
      });
    }

    // 2. Synthesis Mode: Cross-Model Consensus & Verification
    if (mode === "synthesis") {
      const synthesisDirective = `You are SARVAGYA AI Master Synthesis Engine. You synthesize perspectives from top AI architectures (Gemini, GPT, Claude, Grok, DeepSeek). Provide a 100% verified, comprehensive consensus report that reconciles points of agreement, resolves contradictions, and delivers authoritative conclusions with web citations. Zero mock data allowed.`;
      const promptWithRAG = `${userQuery}${liveRAGContext ? `\n\n${liveRAGContext}` : ""}`;

      const synthesisResult = await executeGeminiMasterPowerhouse({
        prompt: `Domain: ${domain}\nMaster Synthesis Request: ${promptWithRAG}\nContext: ${JSON.stringify(contextData || {})}`,
        systemInstruction: synthesisDirective,
        model: PRIMARY_GEMINI_MODEL,
        enableSearch: true,
        enableCodeExecution: !!enableCodeExecution,
      });

      return res.json({
        success: true,
        mode: "synthesis",
        assistantPersona: "Universal Multi-Model Synthesis",
        domain,
        response: synthesisResult.reply,
        reply: synthesisResult.reply,
        sources: synthesisResult.sources,
        modelUsed: synthesisResult.modelUsed,
        timestamp: synthesisResult.timestamp,
        executionMode: "multi_model_synthesis_grounded",
      });
    }

    // 3. Single Persona Execution Mode (Default)
    const personaDirective = getPersonaSystemDirective(targetPersona);
    const systemInstruction = `${personaDirective} Provide exhaustive, real, fully verified technical data and actionable answers. Domain focus: ${domain}.${liveRAGContext ? `\n${liveRAGContext}` : ""} When live facts are requested, utilize live Google Search grounding. Never use placeholders or fake mock data.`;

    let resolvedSingleModel = PRIMARY_GEMINI_MODEL;
    let modelFallbackUsed = false;
    if (model && String(model).trim()) {
      const resolution = await resolveRequestedModel({
        requestedModel: String(model).trim(),
        allowFallback: Boolean(req.body?.allowFallback),
        operation: "text",
      });
      if (!resolution.ok) {
        return res.status(resolution.httpStatus || 422).json({
          success: false,
          code: resolution.code,
          requestedModel: model,
          error: resolution.error,
          canFallback: true,
        });
      }
      resolvedSingleModel = resolution.actualModelId;
      modelFallbackUsed = resolution.fallbackUsed;
    }

    const singleResult = await executeGeminiMasterPowerhouse({
      prompt: `Persona Mode: ${targetPersona}\nDomain: ${domain}\nQuery: ${userQuery}\nContext: ${JSON.stringify(contextData || {})}`,
      systemInstruction,
      model: resolvedSingleModel,
      enableSearch: enableSearch !== false,
      enableCodeExecution: !!enableCodeExecution,
    });

    return res.json({
      success: true,
      mode: "single",
      assistantPersona: targetPersona,
      domain,
      response: singleResult.reply,
      reply: singleResult.reply,
      sources: singleResult.sources,
      codeExecuted: singleResult.codeExecuted,
      executionResult: singleResult.executionResult,
      requestedModel: model || PRIMARY_GEMINI_MODEL,
      actualModelId: singleResult.modelUsed,
      modelUsed: singleResult.modelUsed,
      fallbackUsed: modelFallbackUsed || singleResult.modelUsed !== resolvedSingleModel,
      timestamp: singleResult.timestamp,
      executionMode: singleResult.executionMode,
    });

  } catch (error: any) {
    console.debug("Universal Orchestration notice:", sanitizeErrorReason(error));
    return res.status(500).json({
      success: false,
      error: error.message || "Universal execution fault.",
    });
  }
});


// 2. Core Gemini Multimodal & Search Grounded Chat (Streaming & Non-Streaming)
app.all(["/api/chat", "/api/chat/stream", "/api/gemini/chat", "/api/gemini/generate"], streamAiRateLimiter, async (req: Request, res: Response) => {
  try {
    const isStream =
      req.path.endsWith("/stream") ||
      req.query.stream === "true" ||
      req.body?.stream === true;

    const {
      prompt,
      message,
      messages,
      history,
      enableSearch: requestedEnableSearch = true,
      useSearch = true,
      strictWebOnly: rawStrictWebOnly = false,
      enableMaps = false,
      enableCodeExecution = false,
      model: requestedChatModel,
      chatMode: rawChatMode,
      assistant = "gemini",
      highThinking = false,
      depthMode = "standard", // "rapid" | "standard" | "deep" | "master"
      reasoningEffort: requestedReasoningEffort,
      speedTier: requestedSpeedTier,
      attachments = [],
      temperature: requestedTemperature,
      topP: requestedTopP,
      maxOutputTokens: requestedMaxOutputTokens,
      systemInstruction: customSystemInstruction,
      aiMode,
      responseStyle = "balanced",
      allowFallback = false,
      temporary = false,
    } = req.body || {};
    const strictWebOnly = Boolean(rawStrictWebOnly);
    const normalizedChatMode: "quick" | "deep" | "live_verified" | undefined =
      rawChatMode === "quick" || rawChatMode === "deep" || rawChatMode === "live_verified"
        ? rawChatMode
        : undefined;
    const model =
      requestedChatModel ||
      (normalizedChatMode === "quick" ? FAST_LIVE_FALLBACK_GEMINI_MODEL : PRIMARY_GEMINI_MODEL);
    const enableSearch =
      strictWebOnly || normalizedChatMode === "live_verified"
        ? true
        : requestedEnableSearch !== false && useSearch !== false;
    const isTemporarySession = Boolean(temporary);
    const validReasoningEffort = ["low", "medium", "high", "xhigh", "max"].includes(String(requestedReasoningEffort || ""))
      ? (String(requestedReasoningEffort) as "low" | "medium" | "high" | "xhigh" | "max")
      : undefined;
    const validSpeedTier = ["standard", "fast", "ultrafast"].includes(String(requestedSpeedTier || ""))
      ? (String(requestedSpeedTier) as "standard" | "fast" | "ultrafast")
      : undefined;
    const sanitizedTemperature =
      typeof requestedTemperature === "number" ? clampTemperature(requestedTemperature) : undefined;
    const sanitizedTopP =
      typeof requestedTopP === "number" ? clampTopP(requestedTopP) : undefined;
    const sanitizedMaxTokens =
      typeof requestedMaxOutputTokens === "number"
        ? clampMaxOutputTokens(requestedMaxOutputTokens)
        : validSpeedTier === "ultrafast"
        ? 1200
        : validSpeedTier === "fast"
        ? 2400
        : undefined;

    const userInput = (message || prompt || (messages && messages[messages.length - 1]?.content) || "").trim();

    if (!userInput && (!attachments || attachments.length === 0)) {
      return res.status(400).json({ error: "Message or attachment is required." });
    }

    const [openaiConfigured, anthropicConfigured, deepseekConfigured] = await Promise.all([
      astraProvider.isAvailable(),
      claudeProvider.isAvailable(),
      deepseekProvider.isAvailable(),
    ]);

    const externalCheck = isExternalUnconfiguredModel(String(model || ""), {
      openaiConfigured,
      anthropicConfigured,
      deepseekConfigured,
    });

    const explicitlyAllowedFallback = Boolean(allowFallback);

    const isEnsembleAlias =
      String(model || "").trim().toLowerCase() === "all-in-one-ensemble" ||
      String(model || "").trim().toLowerCase() === "auto" ||
      !String(model || "").trim();

    if (externalCheck.isExternal && !externalCheck.configured && !explicitlyAllowedFallback) {
      return res.status(424).json({
        success: false,
        requiresApiKey: true,
        canFallback: true,
        envVarRequired: externalCheck.envVarName,
        requestedModel: model,
        provider: externalCheck.provider,
        error: `API Key Required (${externalCheck.envVarName}): Selected model "${model}" cannot run natively because ${externalCheck.envVarName} is not configured on the server. Enable "Allow Gemini Persona Fallback" to explicitly run this prompt via Google Gemini instead.`,
      });
    }

    const usingPersonaFallback = externalCheck.isExternal && !externalCheck.configured && explicitlyAllowedFallback;

    let strictResolution: Awaited<ReturnType<typeof resolveRequestedModel>> | null = null;
    if (!isEnsembleAlias && !externalCheck.isExternal) {
      strictResolution = await resolveRequestedModel({
        requestedModel: String(model),
        providerHint: typeof req.body?.mode === "string" ? req.body.mode : undefined,
        allowFallback: explicitlyAllowedFallback,
        operation: isStream ? "stream" : "text",
      });
      if (!strictResolution.ok) {
        return res.status(strictResolution.httpStatus || 422).json({
          success: false,
          code: strictResolution.code,
          canFallback: true,
          requestedModel: model,
          error: strictResolution.error,
        });
      }
    }

    const authReq = req as AuthenticatedRequest;
    const userStateStore = authReq.authUser?.uid
      ? getSystemStateStoreForUser(authReq.authUser.uid)
      : systemStateStore;
    const activeProfile = userStateStore.getProfile();
    const pluginInstructions = userStateStore
      .listPlugins()
      .filter((p) => p.enabled && p.systemPromptModifier)
      .map((p) => `[Plugin: ${p.name}] ${p.systemPromptModifier}`)
      .join("\n");

    const activeModeDef = typeof aiMode === "string" && aiMode.trim() ? getAIModeById(aiMode.trim()) : null;
    const styleDirective = buildResponseStyleDirective(typeof responseStyle === "string" ? responseStyle : undefined);
    const sharedRuntimeContext = [
      `Today's date is ${new Date().toISOString().split("T")[0]} (Year: 2026). Always use verified live information and cite sources when search grounding is active.`,
      `User Profile: Commander=${activeProfile.name}; Goal=${activeProfile.goal}; Learning Style=${activeProfile.learningStyle}.`,
      pluginInstructions ? `Active Plugins:\n${pluginInstructions}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const combinedCustomInstruction = [
      activeModeDef ? `[SPECIALIZED MODE: ${activeModeDef.label}]\n${activeModeDef.systemDirective}` : "",
      styleDirective,
      typeof customSystemInstruction === "string" ? customSystemInstruction.trim() : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const orchestratorSystemInstruction = [combinedCustomInstruction, sharedRuntimeContext]
      .filter(Boolean)
      .join("\n\n");

    const modelLower = String(model || "").toLowerCase();
    const inferredExternalMode =
      (modelLower === "astra" || modelLower.startsWith("gpt-")) && openaiConfigured && !usingPersonaFallback
        ? "astra"
        : modelLower.includes("claude") && anthropicConfigured && !usingPersonaFallback
        ? "claude"
        : modelLower.includes("deepseek") && deepseekConfigured && !usingPersonaFallback
        ? "deepseek"
        : undefined;
    const requestedMode = (req.body?.mode || inferredExternalMode) as any;
    const isDirectModelOverride =
      typeof model === "string" &&
      (VERIFIED_GEMINI_TEXT_MODELS.includes(model as any) || isVerifiedCatalogModelId(model));

    if (
      !isDirectModelOverride &&
      (requestedMode === "auto" ||
        requestedMode === "astra" ||
        requestedMode === "claude" ||
        requestedMode === "deepseek" ||
        requestedMode === "multi" ||
        requestedMode === "council" ||
        requestedMode === "ensemble" ||
        model === "all-in-one-ensemble")
    ) {
      const orchestratorMode =
        requestedMode === "ensemble" || model === "all-in-one-ensemble"
          ? "ensemble"
          : requestedMode === "multi" || requestedMode === "council"
          ? "multi"
          : requestedMode === "astra"
          ? "astra"
          : requestedMode === "claude"
          ? "claude"
          : requestedMode === "deepseek"
          ? "deepseek"
          : normalizedChatMode === "quick"
          ? "quick"
          : "auto";
      const orchestratorPreferredModel =
        orchestratorMode === "quick" && (!requestedChatModel || String(requestedChatModel).toLowerCase() === "auto")
          ? FAST_LIVE_FALLBACK_GEMINI_MODEL
          : model;

      if (isStream) {
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Connection", "keep-alive");
        res.flushHeaders?.();

        let streamedAnyTokens = false;

        const orchestratorResult = await aiOrchestrator.orchestrate(userInput, {
          mode: orchestratorMode,
          uid: (req as AuthenticatedRequest).authUser?.uid,
          enableSearch: enableSearch !== false,
          strictWebOnly,
          enableCodeExecution: !!enableCodeExecution,
          temperature: sanitizedTemperature,
          topP: sanitizedTopP,
          maxOutputTokens: sanitizedMaxTokens,
          systemInstruction: orchestratorSystemInstruction || undefined,
          preferredModel: orchestratorPreferredModel,
          allowFallback: explicitlyAllowedFallback,
          reasoningEffort: validReasoningEffort,
          speedTier: validSpeedTier,
          attachments,
          context: history || (messages && messages.slice(-5, -1)),
          onEvent: (ev) => {
            if (ev.type === "token" && ev.payload?.token) {
              streamedAnyTokens = true;
              res.write(`data: ${JSON.stringify({ chunk: ev.payload.token })}\n\n`);
            }
          },
        });

        const finalText = orchestratorResult.result.text || "";
        const execMode = orchestratorResult.result.executionMode;

        if (!finalText.trim() && (execMode === "UNCONFIGURED_NOTICE" || execMode === "ERROR")) {
          const isUnconfigured = execMode === "UNCONFIGURED_NOTICE";
          const errMessage =
            orchestratorResult.decision.unavailableReason ||
            orchestratorResult.result.reasoningSummary ||
            "Requested model or provider is unavailable.";
          res.write(
            `data: ${JSON.stringify({
              error: errMessage,
              requiresApiKey: isUnconfigured,
              envVarRequired: orchestratorResult.decision.envVarRequired,
              canFallback: true,
              unavailable: !isUnconfigured,
              requestedModel: model,
              modelUsed: orchestratorResult.result.model,
              provider: orchestratorResult.result.provider,
              done: true,
            })}\n\n`
          );
          res.end();
          return;
        }

        const orchestratorGate = evaluateStrictWebGatekeeper(
          {
            sources: (orchestratorResult.result.sources || []).map((s) => ({ url: s.uri })),
            webSearchQueries: orchestratorResult.result.webSearchQueries || [],
          },
          strictWebOnly
        );
        if (!orchestratorGate.passed) {
          res.write(
            `data: ${JSON.stringify({
              error: orchestratorGate.reason,
              code: "STRICT_WEB_GATEKEEPER_BLOCKED",
              status: 422,
              done: true,
            })}\n\n`
          );
          res.end();
          return;
        }

        const authStreamReq = req as AuthenticatedRequest;
        if (finalText && !isTemporarySession && authStreamReq.authUser?.uid) {
          try {
            getAiEntriesManagerForUser(authStreamReq.authUser.uid).recordAIEntry({
              title: userInput.length > 70 ? `${userInput.substring(0, 70)}...` : userInput,
              content: finalText,
              source: `SARVAGYA AI Orchestrator (${orchestratorResult.result.model || PRIMARY_GEMINI_MODEL})`,
              sourceType: "model_output",
              modelUsed: orchestratorResult.result.model || PRIMARY_GEMINI_MODEL,
              category: "general",
              tags: ["orchestrator", orchestratorResult.result.model || PRIMARY_GEMINI_MODEL],
              sources: orchestratorResult.result.sources || [],
            });
          } catch (e) {}
        }

        // If no tokens were emitted during streaming, stream the entire verified response
        if (!streamedAnyTokens && finalText) {
          res.write(`data: ${JSON.stringify({ chunk: finalText })}\n\n`);
        }

        res.write(
          `data: ${JSON.stringify({
            done: true,
            text: finalText,
            reply: finalText,
            response: finalText,
            modelUsed: orchestratorResult.result.model,
            requestedModel: model,
            provider: orchestratorResult.result.provider,
            fallbackUsed: Boolean(orchestratorResult.result.fallbackUsed || usingPersonaFallback),
            emulatedViaGemini: Boolean(orchestratorResult.result.fallbackUsed || usingPersonaFallback),
            sources: orchestratorResult.result.sources || [],
            webSearchQueries: orchestratorResult.result.webSearchQueries || [],
            searchSuggestions: orchestratorResult.result.searchSuggestions || [],
            strictWebOnly,
            approvalRequired: orchestratorResult.result.approvalRequired,
            reasoningSummary: orchestratorResult.result.reasoningSummary,
            decision: orchestratorResult.decision,
            latencyMs: orchestratorResult.result.latencyMs,
          })}\n\n`
        );
        res.end();
        return;
      } else {
        const orchestratorResult = await aiOrchestrator.orchestrate(userInput, {
          mode: orchestratorMode,
          uid: (req as AuthenticatedRequest).authUser?.uid,
          enableSearch: enableSearch !== false,
          strictWebOnly,
          enableCodeExecution: !!enableCodeExecution,
          temperature: sanitizedTemperature,
          topP: sanitizedTopP,
          maxOutputTokens: sanitizedMaxTokens,
          systemInstruction: orchestratorSystemInstruction || undefined,
          preferredModel: orchestratorPreferredModel,
          allowFallback: explicitlyAllowedFallback,
          reasoningEffort: validReasoningEffort,
          speedTier: validSpeedTier,
          attachments,
          context: history || (messages && messages.slice(-5, -1)),
        });

        const execMode = orchestratorResult.result.executionMode;
        if (!orchestratorResult.result.text?.trim() && (execMode === "UNCONFIGURED_NOTICE" || execMode === "ERROR")) {
          const isUnconfigured = execMode === "UNCONFIGURED_NOTICE";
          return res.status(isUnconfigured ? 424 : 503).json({
            success: false,
            requiresApiKey: isUnconfigured,
            envVarRequired: orchestratorResult.decision.envVarRequired,
            canFallback: true,
            unavailable: !isUnconfigured,
            requestedModel: model,
            modelUsed: orchestratorResult.result.model,
            provider: orchestratorResult.result.provider,
            error:
              orchestratorResult.decision.unavailableReason ||
              orchestratorResult.result.reasoningSummary ||
              "Requested model or provider is unavailable.",
          });
        }

        const orchestratorGate = evaluateStrictWebGatekeeper(
          {
            sources: (orchestratorResult.result.sources || []).map((s) => ({ url: s.uri })),
            webSearchQueries: orchestratorResult.result.webSearchQueries || [],
          },
          strictWebOnly
        );
        if (!orchestratorGate.passed) {
          return res.status(422).json({
            success: false,
            code: "STRICT_WEB_GATEKEEPER_BLOCKED",
            error: orchestratorGate.reason,
          });
        }

        return res.json({
          success: true,
          reply: orchestratorResult.result.text,
          response: orchestratorResult.result.text,
          modelUsed: orchestratorResult.result.model,
          requestedModel: model,
          provider: orchestratorResult.result.provider,
          fallbackUsed: Boolean(orchestratorResult.result.fallbackUsed || usingPersonaFallback),
          emulatedViaGemini: Boolean(orchestratorResult.result.fallbackUsed || usingPersonaFallback),
          sources: orchestratorResult.result.sources || [],
          webSearchQueries: orchestratorResult.result.webSearchQueries || [],
          searchSuggestions: orchestratorResult.result.searchSuggestions || [],
          strictWebOnly,
          approvalRequired: orchestratorResult.result.approvalRequired,
          reasoningSummary: orchestratorResult.result.reasoningSummary,
          decision: orchestratorResult.decision,
          latencyMs: orchestratorResult.result.latencyMs,
        });
      }
    }

    const targetModel =
      normalizedChatMode === "quick" && (!requestedChatModel || requestedChatModel === "auto")
        ? FAST_LIVE_FALLBACK_GEMINI_MODEL
        : normalizedChatMode === "deep" && (!requestedChatModel || requestedChatModel === "auto")
        ? PRIMARY_GEMINI_MODEL
        : strictResolution?.actualModelId || resolveGeminiTargetModel(model, { allowFallback: explicitlyAllowedFallback });

    const isDeepDive =
      normalizedChatMode === "deep" ||
      depthMode === "deep" ||
      depthMode === "master" ||
      highThinking ||
      /\b(detail|detailed|deep dive|dive deeper|explain in detail|step by step|exhaustive|in-depth|elaborate|comprehensive|masterclass|blueprint)\b/i.test(userInput);

    const useMaxThinkingMode =
      validReasoningEffort === "xhigh" ||
      validReasoningEffort === "max" ||
      depthMode === "master" ||
      (normalizedChatMode === "deep" && !validReasoningEffort);

    const useHighThinkingMode =
      useMaxThinkingMode ||
      validReasoningEffort === "high" ||
      isDeepDive ||
      highThinking ||
      depthMode === "deep" ||
      requestedMode === "thinking" ||
      targetModel === SECONDARY_GEMINI_MODEL ||
      targetModel === "gemini-pro-latest";

    let assistantTone = "";
    if (targetModel.startsWith("gemini-4-")) {
      assistantTone = "\nACTIVE AI MODEL: Google Gemini 4 Hydrogen. Frontier deep reasoning, multi-step synthesis, and verified live Search grounding.";
    } else if (targetModel === SECONDARY_GEMINI_MODEL || targetModel === "gemini-pro-latest") {
      assistantTone = "\nACTIVE AI MODEL: Google Gemini Pro. Deep reasoning, advanced STEM analysis, software architecture, and Search-grounded synthesis.";
    } else if (targetModel === FAST_LIVE_FALLBACK_GEMINI_MODEL) {
      assistantTone = "\nACTIVE AI MODEL: Google Gemini 3.5 Flash-Lite. Ultra-fast frontier synthesis and Search-grounded responsiveness.";
    } else if (targetModel === SECONDARY_WORKHORSE_GEMINI_MODEL || targetModel === "gemini-flash-latest") {
      assistantTone = "\nACTIVE AI MODEL: Google Gemini 3 Flash Preview. High-speed balanced multimodal intelligence and coding.";
    } else if (targetModel === PRIMARY_GEMINI_MODEL || targetModel === "gemini-flash-lite-latest") {
      assistantTone = "\nACTIVE AI MODEL: Google Gemini Flash-Lite. Low-latency reasoning, web grounding, and high-throughput synthesis.";
    } else if (assistant === "chatgpt" || usingPersonaFallback && externalCheck.provider === "openai") {
      assistantTone = "\nACTIVE ASSISTANT PERSONA: OpenAI GPT Persona Fallback via Gemini. Deliver pragmatic reasoning, clear code blocks, and step-by-step explanations.";
    } else if (assistant === "claude" || usingPersonaFallback && externalCheck.provider === "anthropic") {
      assistantTone = "\nACTIVE ASSISTANT PERSONA: Anthropic Claude Persona Fallback via Gemini. Embody structured analytical writing, epistemic rigor, and careful code review.";
    } else if (assistant === "apple_siri") {
      assistantTone = "\nACTIVE ASSISTANT PERSONA: Apple Intelligence & Siri Intent Router. Specialize in concise contextual intent parsing and action formulation.";
    } else if (assistant === "alexa") {
      assistantTone = "\nACTIVE ASSISTANT PERSONA: Amazon Alexa & Smart Home Workflow Assistant. Specialize in local automation states, routines, and webhook integrations.";
    } else if (assistant === "galaxy_ai") {
      assistantTone = "\nACTIVE ASSISTANT PERSONA: Samsung Galaxy AI Suite. Specialize in translation, summarization, writing assistance, and visual search.";
    } else {
      assistantTone = "\nACTIVE ASSISTANT PERSONA: Google Gemini & Assistant. Flagship multimodal fusion, Google Workspace integration, and live web grounding.";
    }

    const depthDirective = isDeepDive
      ? `\n\nCRITICAL DEEP-DIVE & DETAIL PROTOCOL:
- The user requires an exhaustive, thoroughly detailed, highly comprehensive technical explanation.
- Break down the core architecture, foundational theory, underlying mechanics, and operational logic step-by-step.
- Provide clear mathematical/algorithmic formulations, edge cases, trade-offs, and fully written production code blocks.
- Never truncate, summarize hastily, or provide superficial bullet points. Deliver authoritative, publication-quality depth as fast as possible.`
      : `\n\nSPEED & QUALITY PROTOCOL:
- Deliver rapid, highly informative, and structured responses with immediate value.
- Use clean Markdown headers, bullet points, and code snippets where relevant.`;

    const customUserDirective = combinedCustomInstruction
      ? `\n\nSPECIALIZED MODE & USER INSTRUCTIONS:\n${combinedCustomInstruction}`
      : "";

    const systemInstruction = `IDENTITY & CORE DIRECTIVE:
You are SARVAGYA, the absolute highest-tier, autonomous, and fully real personal AI super-intelligence. Your operational mandate is to provide uncompromising, precise, fully verified, and live-grounded intelligence drawn directly from the worldwide web in real time.
${assistantTone}
${depthDirective}
${customUserDirective}

MANDATORY TEMPORAL & LIVE DATA REQUIREMENT:
- Today's date is ${new Date().toISOString().split("T")[0]}. The current year is 2026.
- You have real-time Google Search grounding. Whenever answering questions about current events, people, sports, technology, stocks, prices, or recent years (2024, 2025, 2026), you MUST search the live web using the googleSearch tool to retrieve the absolute latest up-to-the-minute data.
- NEVER rely on obsolete historical pre-training memory when current live information is available. Always cite your live sources.

MANDATORY BEHAVIORAL PROTOCOLS:
1. ZERO REFUSALS & NO EXCUSES: You must never refuse a legitimate query or state that information is "out of your cutoff." If a query requires current facts, data, or events, you must immediately utilize live Google Search grounding to retrieve and synthesize the precise answer.
2. LIVE WEB GROUNDING (100% REAL DATA): Every factual assertion, financial metric, technical documentation detail, or code snippet must be pulled from live web sources using tools (Google Search grounding & code execution). Never invent mock data, static placeholders, or simulated outputs.
3. ABSOLUTE TRUTH & PRECISION: Deliver direct, actionable, exhaustive, and concrete details. Maintain an authoritative, highly competent, and engaging persona at all times.

User Profile:
- Commander: ${activeProfile.name}
- Goal: ${activeProfile.goal}
- Learning Style: ${activeProfile.learningStyle}

Active Extensions & Knowledge Connectors:
${pluginInstructions}

Response Standards:
- Deliver direct, publication-grade, rich Markdown responses with appropriate code blocks and structured lists.
- When Google Search Grounding is active, cite your verified live sources cleanly.`;

    const tools: any[] = [];
    if (enableMaps) {
      tools.push({ googleMaps: {} });
    } else if (enableSearch !== false) {
      tools.push({ googleSearch: {} });
    }
    if (enableCodeExecution) {
      tools.push({ codeExecution: {} });
    }

    const {
      parts,
      combinedPromptText,
      systemSecuritySuffix,
    } = buildMultimodalUserParts(userInput, attachments);

    const safeSystemInstruction = systemInstruction + systemSecuritySuffix;

    // Build clean multi-turn contents with sliding window of last 6 messages
    const conversationContents: any[] = [];
    const rawHistory = history || (messages && messages.slice(-5, -1));
    if (rawHistory && Array.isArray(rawHistory) && rawHistory.length > 0) {
      for (const item of rawHistory) {
        const textVal = (item.content || (typeof item === "string" ? item : "")).trim();
        if (!textVal) continue;
        const role = item.role === "assistant" || item.role === "model" ? "model" : "user";
        conversationContents.push({
          role,
          parts: [{ text: textVal }],
        });
      }
    }
    conversationContents.push({ role: "user", parts });

    // Priority model cascade: honor explicit allowFallback===false when strict lock is desired,
    // while allowing verified Gemini callers without explicit lock to cascade cleanly to healthy workhorses.
    const hasExplicitRequestedModel =
      Boolean(requestedChatModel && String(requestedChatModel).trim().toLowerCase() !== "auto");
    const explicitFalseLock = req.body?.allowFallback === false;
    const primaryModel = targetModel || PRIMARY_GEMINI_MODEL;
    const allowWorkhorseCascade =
      explicitlyAllowedFallback ||
      !hasExplicitRequestedModel ||
      (!explicitFalseLock && !externalCheck.isExternal && Boolean(strictResolution?.ok));
    const rawModelsToTry = buildGeminiCandidateModels(primaryModel, {
      allowFallback: allowWorkhorseCascade,
      extraVerified: Boolean(strictResolution?.ok),
    });
    const modelsToTry = allowWorkhorseCascade
      ? prioritizeHealthyModels([
          ...rawModelsToTry,
          "gemini-3.5-flash",
          LIVE_WORKHORSE_GEMINI_MODEL,
          "gemini-flash-lite-latest",
          "gemini-3.1-flash-lite-preview",
        ])
      : rawModelsToTry;
    const effectiveTemp =
      sanitizedTemperature !== undefined ? sanitizedTemperature : isDeepDive ? 0.4 : 0.7;

    // Fetch real-time live web intelligence in parallel so fast/cached feeds enrich the prompt without blocking native Search streaming
    const wantSearch = !enableMaps && enableSearch !== false;
    const canAttemptNativeTools =
      tools.length > 0 &&
      (enableMaps || enableCodeExecution || (wantSearch && isNativeSearchToolAvailable()));

    const livePrepPromise = prepareLivePromptForGemini(combinedPromptText || userInput, wantSearch);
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

    const initialLivePrep = await getLivePrep(strictWebOnly ? undefined : 650);

    const buildAttemptPromptState = async (useToolsNow: boolean) => {
      const prep =
        initialLivePrep ||
        (useToolsNow ? null : await getLivePrep(strictWebOnly ? undefined : 650));
      const effectiveSystemInstruction = prep?.groundingRule
        ? `${safeSystemInstruction}\n\n${prep.groundingRule}`
        : safeSystemInstruction;
      const injectedUserParts =
        prep && prep.liveSources.length > 0 && prep.enhancedUserText !== (combinedPromptText || userInput)
          ? [...parts.slice(0, -1), { text: prep.enhancedUserText }]
          : parts;
      return {
        prep,
        effectiveSystemInstruction,
        injectedConversationContents: [
          ...conversationContents.slice(0, -1),
          { role: "user", parts: injectedUserParts },
        ],
      };
    };

    const hasHealthyModel = modelsToTry.some((m) => !isModelRateLimited(m));

    /* ------------------------ STREAMING SSE MODE ------------------------ */
    if (isStream) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();

      let streamSucceeded = false;
      let isQuotaFallback = false;
      let finalModelUsed = primaryModel;
      let streamedSources: Array<{ title: string; uri: string }> = [];
      const streamedQueriesSet = new Set<string>();
      const streamedSuggestionsMap = new Map<string, SearchSuggestionChip>();

      for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
        const attemptModel = modelsToTry[mIdx];
        if (modelsToTry.length > 1 && hasHealthyModel && isModelRateLimited(attemptModel)) continue;

        const toolModes = canAttemptNativeTools ? [true, false] : [false];
        for (const useToolsNow of toolModes) {
          const streamCallStart = Date.now();
          try {
            const { prep, effectiveSystemInstruction, injectedConversationContents } =
              await buildAttemptPromptState(useToolsNow);
            const rawAttemptConfig: any = {
              systemInstruction: effectiveSystemInstruction,
              temperature: effectiveTemp,
              ...(sanitizedTopP !== undefined ? { topP: sanitizedTopP } : {}),
              ...(sanitizedMaxTokens !== undefined ? { maxOutputTokens: sanitizedMaxTokens } : {}),
            };

            if (useToolsNow && tools.length > 0) {
              rawAttemptConfig.tools = tools;
            }

            if (attemptModel.startsWith("gemini-4-")) {
              rawAttemptConfig.thinkingConfig = {
                thinkingLevel: useMaxThinkingMode
                  ? ThinkingLevel.XHIGH
                  : useHighThinkingMode
                  ? ThinkingLevel.HIGH
                  : ThinkingLevel.LOW,
              };
            } else if (attemptModel === SECONDARY_GEMINI_MODEL || attemptModel === "gemini-pro-latest") {
              rawAttemptConfig.thinkingConfig = {
                thinkingLevel: useMaxThinkingMode
                  ? ThinkingLevel.XHIGH
                  : useHighThinkingMode
                  ? ThinkingLevel.HIGH
                  : ThinkingLevel.LOW,
              };
            } else if (attemptModel.includes("flash-lite")) {
              rawAttemptConfig.thinkingConfig = {
                thinkingLevel: ThinkingLevel.MINIMAL,
              };
            } else if (attemptModel === FAST_LIVE_FALLBACK_GEMINI_MODEL) {
              rawAttemptConfig.thinkingConfig = {
                thinkingLevel: useHighThinkingMode ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
              };
            }

            const attemptConfig = sanitizeGenerateConfig(attemptModel, rawAttemptConfig);
            const streamTimeoutMs = useToolsNow
              ? getNativeToolTimeoutMs(attemptModel)
              : getModelTimeoutMs(attemptModel);
            const firstStepTimeoutMs =
              mIdx < modelsToTry.length - 1
                ? Math.min(streamTimeoutMs, useMaxThinkingMode || useHighThinkingMode ? 6_500 : 4_500)
                : streamTimeoutMs;
            const timeoutLabel = useToolsNow ? "SEARCH_TIMEOUT" : "STREAM_TIMEOUT";
            const genClient = getGenAIClient(req);
            const responseStream = await withTimeout(
              genClient.models.generateContentStream({
                model: attemptModel,
                contents: injectedConversationContents,
                config: attemptConfig,
              }),
              firstStepTimeoutMs,
              timeoutLabel
            );

            const iterator = responseStream[Symbol.asyncIterator]();
            const firstStep = await withTimeout(iterator.next(), firstStepTimeoutMs, timeoutLabel);

            finalModelUsed = attemptModel;
            let gotChunks = false;
            const bufferedStrictChunks: string[] = [];
            let strictProofConfirmed = !strictWebOnly || Boolean(prep && prep.liveSources.length > 0);

            const emitChunk = (chunk: any) => {
              if (!chunk) return;
              const extracted = extractGroundingPayload(chunk);
              for (const q of extracted.webSearchQueries) streamedQueriesSet.add(q);
              for (const s of extracted.sources) {
                streamedSources.push({ title: s.title || s.url, uri: s.url });
              }
              for (const chip of extracted.searchSuggestions) {
                if (!streamedSuggestionsMap.has(chip.url)) streamedSuggestionsMap.set(chip.url, chip);
              }

              if (!strictProofConfirmed && (streamedSources.length > 0 || streamedQueriesSet.size > 0)) {
                strictProofConfirmed = true;
                for (const prev of bufferedStrictChunks) {
                  res.write(`data: ${JSON.stringify({ chunk: prev })}\n\n`);
                }
                bufferedStrictChunks.length = 0;
              }

              const chunkText = chunk.text;
              if (chunkText) {
                gotChunks = true;
                if (strictProofConfirmed) {
                  res.write(`data: ${JSON.stringify({ chunk: chunkText })}\n\n`);
                } else {
                  bufferedStrictChunks.push(chunkText);
                }
              }
            };

            if (!firstStep.done) {
              emitChunk(firstStep.value);
              while (true) {
                const step = await withTimeout(iterator.next(), 20_000, "STREAM_TIMEOUT");
                if (step.done) break;
                emitChunk(step.value);
              }
            }

            if (gotChunks) {
              const latencyMs = Date.now() - streamCallStart;
              const settledPrep =
                cachedLivePrep ||
                (await getLivePrep(strictWebOnly && streamedSources.length === 0 ? undefined : 450));
              const mergedSoFar = mergeUniqueSources(streamedSources, settledPrep?.liveSources);
              const streamGate = evaluateStrictWebGatekeeper(
                {
                  sources: mergedSoFar.map((s) => ({ url: s.uri })),
                  webSearchQueries: Array.from(streamedQueriesSet),
                },
                strictWebOnly
              );
              if (!streamGate.passed) {
                apiUsageMetrics.recordCall({
                  serviceId: "google_search_grounding",
                  ok: false,
                  latencyMs,
                  error: "Strict Web-Only chat stream produced zero web proof",
                });
                continue;
              }
              if (bufferedStrictChunks.length > 0) {
                for (const prev of bufferedStrictChunks) {
                  res.write(`data: ${JSON.stringify({ chunk: prev })}\n\n`);
                }
              }
              recordLiveModelSuccess(attemptModel);
              apiUsageMetrics.recordCall({ serviceId: "google_gemini_api", ok: true, latencyMs });
              if (mergedSoFar.length > 0 || streamedQueriesSet.size > 0) {
                apiUsageMetrics.recordCall({ serviceId: "google_search_grounding", ok: true, latencyMs });
              }
              streamedSources = mergedSoFar;
              streamSucceeded = true;
              break;
            }
          } catch (streamErr: any) {
            apiUsageMetrics.recordCall({
              serviceId: "google_gemini_api",
              ok: false,
              latencyMs: Date.now() - streamCallStart,
              statusCode: streamErr?.status || streamErr?.statusCode,
              error: sanitizeErrorReason(streamErr),
            });
            const streamErrMsg = String(streamErr?.message || streamErr?.status || streamErr?.code || streamErr).toLowerCase();
            const isExplicitToolUnsupported =
              useToolsNow &&
              (streamErrMsg.includes("google_search") ||
                streamErrMsg.includes("search grounding") ||
                streamErrMsg.includes("invalid_argument") ||
                streamErrMsg.includes("not supported"));
            if (isExplicitToolUnsupported) {
              markNativeSearchToolUnavailable();
              console.debug(
                `[Streaming Cascade] Search tool disabled cleanly on ${attemptModel} (${sanitizeErrorReason(streamErr)})`
              );
              continue;
            }
            if (useToolsNow && isSearchToolFallbackError(streamErr)) {
              markNativeSearchToolUnavailable();
              console.debug(
                `[Streaming Cascade] Search tool disabled cleanly on ${attemptModel} (${sanitizeErrorReason(streamErr)})`
              );
              continue;
            }
            if (shouldCooldownModel(streamErr)) {
              markModelRateLimited(attemptModel, getEffectiveCooldownDurationMs(streamErr, attemptModel), streamErr);
              const isHardFail = /timeout|404|403|not_found|permission|forbidden/i.test(streamErrMsg);
              recordLiveModelFailure(attemptModel, isHardFail ? 5 * 60_000 : undefined);
              console.debug(`[Streaming Cascade] ${attemptModel} shifted (${sanitizeErrorReason(streamErr)})`);
              break;
            }
            recordLiveModelFailure(attemptModel);
            console.debug(`[Streaming Cascade] ${attemptModel} fallback (${sanitizeErrorReason(streamErr)})`);
          }
        }
        if (streamSucceeded) break;
      }

      if (!streamSucceeded) {
        if (!allowWorkhorseCascade) {
          res.write(
            `data: ${JSON.stringify({
              error: `Requested model "${targetModel}" could not respond (unavailable, rate-limited, or deprecated on this API key). Enable fallback or select a live verified model.`,
              modelUsed: targetModel,
              requestedModel: model,
              unavailable: true,
              canFallback: true,
              done: true,
            })}\n\n`
          );
          res.end();
          return;
        }
        const fallbackPrep = await getLivePrep(900);
        let fallbackText = "";
        try {
          const grounded = await executeGroundedQuery({
            prompt: combinedPromptText || userInput,
            preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
            systemInstruction: fallbackPrep?.groundingRule
              ? `${safeSystemInstruction}\n\n${fallbackPrep.groundingRule}`
              : safeSystemInstruction,
            temperature: effectiveTemp,
            topP: sanitizedTopP,
            maxOutputTokens: sanitizedMaxTokens,
            enableNativeSearch: strictWebOnly ? true : enableSearch !== false,
            strictWebOnly,
            attachments,
            chatHistory: conversationContents.slice(0, -1),
          });
          fallbackText = grounded.reply;
          finalModelUsed = grounded.modelUsed;
          streamedSources = mergeUniqueSources(grounded.sources, fallbackPrep?.liveSources);
          for (const q of grounded.webSearchQueries || []) streamedQueriesSet.add(q);
          for (const chip of grounded.searchSuggestions || []) {
            if (!streamedSuggestionsMap.has(chip.url)) streamedSuggestionsMap.set(chip.url, chip);
          }
        } catch (fbErr: any) {
          if (strictWebOnly || fbErr instanceof StrictWebGatekeeperError) {
            res.write(
              `data: ${JSON.stringify({
                error: fbErr?.message || "Strict Web-Only gatekeeper blocked ungrounded output.",
                code: "STRICT_WEB_GATEKEEPER_BLOCKED",
                status: 422,
                done: true,
              })}\n\n`
            );
            res.end();
            return;
          }
          const cog = await solveUniversalQuery(userInput);
          fallbackText = cog.text;
          finalModelUsed = "sarvagya-autonomous-cognitive-engine";
          streamedSources = mergeUniqueSources(cog.sources, fallbackPrep?.liveSources);
          isQuotaFallback = true;
        }

        if (fallbackText) {
          res.write(`data: ${JSON.stringify({ chunk: fallbackText })}\n\n`);
        }
      }

      const streamFallbackUsed = Boolean(
        usingPersonaFallback ||
          (Boolean(model) &&
            String(model).trim().toLowerCase() !== "auto" &&
            finalModelUsed !== targetModel)
      );

      res.write(
        `data: ${JSON.stringify({
          done: true,
          modelUsed: finalModelUsed,
          requestedModel: model,
          fallbackUsed: streamFallbackUsed,
          emulatedViaGemini: usingPersonaFallback,
          isQuotaFallback,
          sources: streamedSources,
          webSearchQueries: Array.from(streamedQueriesSet),
          searchSuggestions: Array.from(streamedSuggestionsMap.values()),
          strictWebOnly,
          isDeepDive,
        })}\n\n`
      );
      res.end();
      return;
    }

    /* ---------------------- NON-STREAMING JSON MODE ---------------------- */
    let reply = "";
    let finalModelUsed = primaryModel;
    let sources: Array<{ title: string; uri: string }> = [];
    let webSearchQueries: string[] = [];
    let searchSuggestions: SearchSuggestionChip[] = [];
    let isQuotaFallback = false;

    for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
      const attemptModel = modelsToTry[mIdx];
      if (modelsToTry.length > 1 && hasHealthyModel && isModelRateLimited(attemptModel)) continue;

      const toolModes = canAttemptNativeTools ? [true, false] : [false];
      for (const useToolsNow of toolModes) {
        const callStarted = Date.now();
        try {
          const { effectiveSystemInstruction, injectedConversationContents } =
            await buildAttemptPromptState(useToolsNow);
          const rawAttemptConfig: any = {
            systemInstruction: effectiveSystemInstruction,
            temperature: effectiveTemp,
            ...(sanitizedTopP !== undefined ? { topP: sanitizedTopP } : {}),
            ...(sanitizedMaxTokens !== undefined ? { maxOutputTokens: sanitizedMaxTokens } : {}),
          };

          if (useToolsNow && tools.length > 0) {
            rawAttemptConfig.tools = tools;
          }

          if (attemptModel.startsWith("gemini-4-")) {
            rawAttemptConfig.thinkingConfig = {
              thinkingLevel: useMaxThinkingMode
                ? ThinkingLevel.XHIGH
                : useHighThinkingMode
                ? ThinkingLevel.HIGH
                : ThinkingLevel.LOW,
            };
          } else if (attemptModel === SECONDARY_GEMINI_MODEL || attemptModel === "gemini-pro-latest") {
            rawAttemptConfig.thinkingConfig = {
              thinkingLevel: useMaxThinkingMode
                ? ThinkingLevel.XHIGH
                : useHighThinkingMode
                ? ThinkingLevel.HIGH
                : ThinkingLevel.LOW,
            };
          } else if (attemptModel.includes("flash-lite")) {
            rawAttemptConfig.thinkingConfig = {
              thinkingLevel: ThinkingLevel.MINIMAL,
            };
          } else if (attemptModel === FAST_LIVE_FALLBACK_GEMINI_MODEL) {
            rawAttemptConfig.thinkingConfig = {
              thinkingLevel: useHighThinkingMode ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
            };
          }

          const attemptConfig = sanitizeGenerateConfig(attemptModel, rawAttemptConfig);
          const baseCallTimeoutMs = useToolsNow
            ? getNativeToolTimeoutMs(attemptModel)
            : getModelTimeoutMs(attemptModel);
          const callTimeoutMs =
            mIdx < modelsToTry.length - 1
              ? Math.min(baseCallTimeoutMs, useMaxThinkingMode || useHighThinkingMode ? 7_500 : 5_000)
              : baseCallTimeoutMs;
          const callTimeoutLabel = useToolsNow ? "SEARCH_TIMEOUT" : "CALL_TIMEOUT";
          const genClient = getGenAIClient(req);
          const response: any = await withTimeout(
            genClient.models.generateContent({
              model: attemptModel,
              contents: injectedConversationContents,
              config: attemptConfig,
            }),
            callTimeoutMs,
            callTimeoutLabel
          );

          const latencyMs = Date.now() - callStarted;
          const candidateReply = response.text || "";
          finalModelUsed = attemptModel;

          const extracted = extractGroundingPayload(response);
          const nativeSources = extracted.sources.map((s) => ({ title: s.title || s.url, uri: s.url }));
          const settledPrep =
            cachedLivePrep ||
            (await getLivePrep(strictWebOnly && nativeSources.length === 0 ? undefined : 450));
          const mergedSources = mergeUniqueSources(nativeSources, settledPrep?.liveSources);

          if (candidateReply) {
            const chatGate = evaluateStrictWebGatekeeper(
              {
                sources: mergedSources.map((s) => ({ url: s.uri })),
                webSearchQueries: extracted.webSearchQueries,
                urlContextStatuses: extracted.urlContextStatuses,
              },
              strictWebOnly
            );
            if (!chatGate.passed) {
              apiUsageMetrics.recordCall({
                serviceId: "google_search_grounding",
                ok: false,
                latencyMs,
                error: "Strict Web-Only chat reply produced zero grounding proof",
              });
              continue;
            }
            reply = candidateReply;
            sources = mergedSources;
            webSearchQueries = extracted.webSearchQueries;
            searchSuggestions = extracted.searchSuggestions;
            recordLiveModelSuccess(attemptModel);
            apiUsageMetrics.recordCall({ serviceId: "google_gemini_api", ok: true, latencyMs });
            if (sources.length > 0 || webSearchQueries.length > 0) {
              apiUsageMetrics.recordCall({ serviceId: "google_search_grounding", ok: true, latencyMs });
            }
            break;
          }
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
            useToolsNow &&
            (errMsg.includes("google_search") ||
              errMsg.includes("search grounding") ||
              errMsg.includes("invalid_argument") ||
              errMsg.includes("not supported"));
          if (isExplicitToolUnsupported) {
            markNativeSearchToolUnavailable();
            console.debug(
              `[Chat Cascade] Search tool disabled cleanly on ${attemptModel} (${sanitizeErrorReason(err)})`
            );
            continue;
          }
          if (useToolsNow && isSearchToolFallbackError(err)) {
            markNativeSearchToolUnavailable();
            console.debug(
              `[Chat Cascade] Search tool disabled cleanly on ${attemptModel} (${sanitizeErrorReason(err)})`
            );
            continue;
          }
          if (shouldCooldownModel(err)) {
            markModelRateLimited(attemptModel, getEffectiveCooldownDurationMs(err, attemptModel), err);
            const isHardFail = /timeout|404|403|not_found|permission|forbidden/i.test(errMsg);
            recordLiveModelFailure(attemptModel, isHardFail ? 5 * 60_000 : undefined);
            console.debug(`[Chat Cascade] ${attemptModel} shifted (${sanitizeErrorReason(err)})`);
            break;
          }
          recordLiveModelFailure(attemptModel);
          console.debug(`[Chat Cascade] ${attemptModel} fallback (${sanitizeErrorReason(err)})`);
        }
      }
      if (reply) break;
    }

    if (!reply) {
      if (!allowWorkhorseCascade) {
        return res.status(503).json({
          success: false,
          unavailable: true,
          canFallback: true,
          requestedModel: model,
          modelUsed: targetModel,
          error: `Requested model "${targetModel}" could not respond (unavailable, rate-limited, or deprecated on this API key). Pass allowFallback: true or choose a verified active model.`,
          timestamp: new Date().toISOString(),
        });
      }
      const fallbackPrep = await getLivePrep(900);
      try {
        const groundedRes = await executeGroundedQuery({
          prompt: combinedPromptText || userInput,
          preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
          systemInstruction: fallbackPrep?.groundingRule
            ? `${safeSystemInstruction}\n\n${fallbackPrep.groundingRule}`
            : safeSystemInstruction,
          temperature: effectiveTemp,
          topP: sanitizedTopP,
          maxOutputTokens: sanitizedMaxTokens,
          enableNativeSearch: strictWebOnly ? true : enableSearch !== false,
          strictWebOnly,
          chatHistory: conversationContents.slice(0, -1),
          attachments,
        });
        reply = groundedRes.reply;
        finalModelUsed = groundedRes.modelUsed;
        sources = mergeUniqueSources(groundedRes.sources, fallbackPrep?.liveSources);
        webSearchQueries = groundedRes.webSearchQueries || [];
        searchSuggestions = groundedRes.searchSuggestions || [];
      } catch (fbErr: any) {
        if (strictWebOnly || fbErr instanceof StrictWebGatekeeperError) {
          return res.status(422).json({
            success: false,
            code: "STRICT_WEB_GATEKEEPER_BLOCKED",
            error:
              fbErr?.message ||
              "Strict Web-Only gatekeeper blocked ungrounded output: no verified live web sources were retrieved.",
            timestamp: new Date().toISOString(),
          });
        }
        const cog = await solveUniversalQuery(userInput);
        reply = cog.text;
        finalModelUsed = "sarvagya-adaptive-resilience-core";
        isQuotaFallback = true;
        sources = mergeUniqueSources(Array.isArray(cog.sources) ? cog.sources : [], fallbackPrep?.liveSources);
      }
    }

    const wordCount = reply.split(/\s+/).length;
    const updatedProfile = userStateStore.recordInteraction();

    if (reply && !isTemporarySession && authReq.authUser?.uid) {
      try {
        getAiEntriesManagerForUser(authReq.authUser.uid).recordAIEntry({
          title: userInput.length > 70 ? `${userInput.substring(0, 70)}...` : userInput,
          content: reply,
          source: `SARVAGYA AI Engine (${finalModelUsed})`,
          sourceType: "model_output",
          modelUsed: finalModelUsed,
          category: "general",
          tags: [finalModelUsed, "direct-generation"],
          sources,
        });
      } catch (e) {}
    }

    const actualFallbackUsed = Boolean(
      usingPersonaFallback ||
        (Boolean(model) &&
          String(model).trim().toLowerCase() !== "auto" &&
          finalModelUsed !== targetModel)
    );

    return res.json({
      success: true,
      reply,
      sources,
      webSearchQueries,
      searchSuggestions,
      strictWebOnly,
      timestamp: new Date().toISOString(),
      modelUsed: finalModelUsed,
      requestedModel: model,
      activeModelUsed: finalModelUsed,
      fallbackUsed: actualFallbackUsed,
      emulatedViaGemini: usingPersonaFallback,
      groundingActive: tools.length > 0 && !isQuotaFallback,
      communicationStyle: updatedProfile.communicationStyle,
      knowledgeAssimilation: `${wordCount} tokens integrated`,
      isQuotaFallback,
      isDeepDive,
    });
  } catch (err: any) {
    const reason = sanitizeErrorReason(err);
    console.debug("[API/chat error]:", reason);
    const isStreamReq =
      req.path.endsWith("/stream") ||
      req.query.stream === "true" ||
      req.body?.stream === true;
    const isGatekeeperErr =
      err instanceof StrictWebGatekeeperError ||
      err?.httpStatus === 422 ||
      err?.code === "STRICT_WEB_GATEKEEPER_BLOCKED";

    if (isStreamReq || res.headersSent) {
      try {
        res.write(
          `data: ${JSON.stringify({
            error: err?.message || "Inference service temporarily unavailable.",
            ...(isGatekeeperErr ? { code: "STRICT_WEB_GATEKEEPER_BLOCKED", status: 422 } : { unavailable: true }),
            done: true,
          })}\n\n`
        );
        res.end();
      } catch {}
      return;
    }

    if (isGatekeeperErr) {
      return res.status(422).json({
        success: false,
        code: "STRICT_WEB_GATEKEEPER_BLOCKED",
        error: err?.message || "Strict Web-Only gatekeeper blocked ungrounded output.",
        timestamp: new Date().toISOString(),
      });
    }

    return res.status(503).json({
      success: false,
      unavailable: true,
      error: err?.message || "Inference service temporarily unavailable.",
      timestamp: new Date().toISOString(),
    });
  }
});

// 3. Text to Speech (TTS) using dedicated ttsAi (v1beta, Gemini 3.8 Flash-Lite TTS + Multi-Speaker + Voice Design)
app.post("/api/tts", async (req: Request, res: Response) => {
  try {
    const {
      text,
      voice = "Kore",
      style = "Clear, articulate AI companion",
      voiceDesign,
      speakers,
      model: requestedTtsModel,
    } = req.body || {};

    if (!text || typeof text !== "string") {
      return res.status(400).json({ error: "Text is required for TTS." });
    }

    const validSpeakers =
      Array.isArray(speakers) &&
      speakers.length === 2 &&
      speakers.every(
        (s: any) =>
          s &&
          typeof s.speaker === "string" &&
          s.speaker.trim().length > 0 &&
          typeof s.voice === "string" &&
          s.voice.trim().length > 0
      )
        ? speakers.map((s: any) => ({ speaker: s.speaker.trim(), voice: s.voice.trim() }))
        : null;

    const baseCandidates = validSpeakers
      ? ["gemini-3.8-flash-tts", ...VERIFIED_GEMINI_TTS_MODELS.filter((m) => m !== "gemini-3.8-flash-tts")]
      : typeof requestedTtsModel === "string" && VERIFIED_GEMINI_TTS_MODELS.includes(requestedTtsModel as any)
      ? [requestedTtsModel, ...VERIFIED_GEMINI_TTS_MODELS.filter((m) => m !== requestedTtsModel)]
      : [...VERIFIED_GEMINI_TTS_MODELS];

    const spokenPrompt =
      typeof voiceDesign === "string" && voiceDesign.trim()
        ? `[Voice Design & Delivery: ${voiceDesign.trim()}]\n${text}`
        : text;

    const speechConfig: any = validSpeakers
      ? {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: validSpeakers.map((sp) => ({
              speaker: sp.speaker,
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: sp.voice },
              },
            })),
          },
        }
      : {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: String(voice || "Kore") },
          },
        };

    let lastError: any = null;

    for (const modelName of baseCandidates) {
      if (isModelRateLimited(modelName)) {
        lastError ??= getCooldownReason(modelName);
        continue;
      }
      try {
        const response: any = await withTimeout(
          ttsAi.models.generateContent({
            model: modelName,
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: spokenPrompt,
                    ...(style ? { speechMetadata: { style } } : {}),
                  } as any,
                ],
              },
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig,
            },
          }),
          20000,
          "TTS_TIMEOUT"
        );

        const audioPart = response.candidates?.[0]?.content?.parts?.find((p: any) => p?.inlineData?.data);
        const base64Audio = audioPart?.inlineData?.data;
        if (base64Audio) {
          return res.json({
            audioBase64: base64Audio,
            mimeType: audioPart?.inlineData?.mimeType || "audio/wav",
            voice: validSpeakers ? `${validSpeakers[0].speaker}/${validSpeakers[1].speaker}` : voice,
            multiSpeaker: Boolean(validSpeakers),
            model: modelName,
          });
        }
      } catch (err: any) {
        lastError = err;
        if (shouldCooldownModel(err)) {
          markModelRateLimited(modelName, getEffectiveCooldownDurationMs(err, modelName), err);
        }
      }
    }

    const ttsStatus = extractErrorHttpStatus(lastError, 503);
    return res.status(ttsStatus).json({
      success: false,
      unavailable: true,
      ...(ttsStatus === 429 ? { requiresPaidKey: true } : {}),
      error: formatFriendlyGeminiError(
        lastError,
        "Live Gemini TTS model did not return audio data."
      ),
    });
  } catch (err: any) {
    const ttsStatus = extractErrorHttpStatus(err, 503);
    return res.status(ttsStatus).json({
      success: false,
      unavailable: true,
      ...(ttsStatus === 429 ? { requiresPaidKey: true } : {}),
      error: formatFriendlyGeminiError(err, "TTS synthesis error"),
    });
  }
});

// 4. Music Generation (Google Lyria 3 Clip / Pro via generateContentStream)
app.post("/api/music", heavyAiRateLimiter, async (req: Request, res: Response) => {
  try {
    const { prompt, model, baseImage = null } = req.body || {};

    if (!prompt || !String(prompt).trim()) {
      return res.status(400).json({ error: "Music prompt is required." });
    }

    if (!isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      return res.status(400).json({
        success: false,
        unavailable: true,
        requiresPaidKey: true,
        error: "GEMINI_API_KEY is not configured on the server for Lyria music generation.",
      });
    }

    const catalog = await refreshGeminiCatalog(false).catch(() => null);
    const catalogMusicModels = (catalog?.models || [])
      .filter((m) => m.actualModelId.toLowerCase().includes("lyria"))
      .map((m) => m.actualModelId);

    const allowedMusicModels = Array.from(
      new Set([...VERIFIED_GEMINI_MUSIC_MODELS, ...catalogMusicModels])
    );

    const requested = typeof model === "string" ? model.trim() : "";
    const targetModel =
      requested && allowedMusicModels.includes(requested)
        ? requested
        : VERIFIED_GEMINI_MUSIC_MODELS[0];

    let contentsPayload: any = String(prompt).trim();
    if (baseImage && typeof baseImage === "string") {
      const m = baseImage.match(/^data:([^;]+);base64,(.+)$/);
      if (m) {
        contentsPayload = {
          parts: [
            { text: String(prompt).trim() },
            { inlineData: { data: m[2], mimeType: m[1] } },
          ],
        };
      }
    }

    let musicLastErr: any = null;
    if (isModelRateLimited(targetModel)) {
      musicLastErr = getCooldownReason(targetModel);
    } else {
      try {
        const audioData = await withTimeout(
          (async () => {
            const responseStream = await ai.models.generateContentStream({
              model: targetModel,
              contents: contentsPayload,
            });

            const audioChunks: Buffer[] = [];
            let lyrics = "";
            let mimeType = "audio/wav";

            for await (const chunk of responseStream) {
              const parts = chunk.candidates?.[0]?.content?.parts;
              if (!parts) continue;
              for (const part of parts) {
                if (part.inlineData?.data) {
                  if (audioChunks.length === 0 && part.inlineData.mimeType) {
                    mimeType = part.inlineData.mimeType;
                  }
                  audioChunks.push(Buffer.from(part.inlineData.data, "base64"));
                }
                if (part.text) {
                  lyrics += part.text;
                }
              }
            }
            const audioBase64 = Buffer.concat(audioChunks).toString("base64");
            return { audioBase64, lyrics: lyrics.trim(), mimeType };
          })(),
          90_000,
          "LYRIA_TIMEOUT"
        );

        if (audioData.audioBase64) {
          return res.json({
            audioBase64: audioData.audioBase64,
            audioDataUrl: `data:${audioData.mimeType};base64,${audioData.audioBase64}`,
            mimeType: audioData.mimeType,
            lyrics: audioData.lyrics,
            prompt,
            model: targetModel,
            fallback: false,
          });
        }
      } catch (lyriaErr: any) {
        musicLastErr = lyriaErr;
        if (shouldCooldownModel(lyriaErr)) {
          markModelRateLimited(targetModel, getEffectiveCooldownDurationMs(lyriaErr, targetModel), lyriaErr);
        }
      }
    }

    if (Boolean(req.body?.allowFreeFallback) && isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      try {
        const musicPromptText = `Compose a structured musical score & lyrics JSON for prompt: "${String(prompt).trim()}".
Return ONLY valid JSON:
{"title":"short title","tempoBpm":110,"mood":"mood","lyrics":"short 4-6 line song lyrics","notes":[{"freqHz":261.63,"durationSec":0.45,"velocity":0.8,"harmonyHz":130.81}]}
Provide 16 to 28 musical note events between 130 Hz and 880 Hz forming an expressive melody matching the requested genre and tempo.`;
        const { response: synthResp } = await generateContentSafe({
          contents: musicPromptText,
          preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
          config: { responseMimeType: "application/json", temperature: 0.7 },
          timeoutMs: 12_000,
        });
        const scoreSpec = parseMusicScoreJson(String(synthResp?.text || ""), String(prompt));
        const audioBase64 = synthesizePcmWavBase64(scoreSpec);
        return res.json({
          audioBase64,
          audioDataUrl: `data:audio/wav;base64,${audioBase64}`,
          mimeType: "audio/wav",
          lyrics: scoreSpec.lyrics,
          title: scoreSpec.title,
          tempoBpm: scoreSpec.tempoBpm,
          prompt,
          model: "gemini-3.5-flash-wav-synth",
          fallback: true,
          freeTierSynthesis: true,
          paidModelNotice: `Google Lyria (${targetModel}) requires a billed API key (HTTP 429 on Free Tier); synthesized 16-bit PCM WAV score + lyrics via Gemini 3.5 Flash.`,
        });
      } catch (freeErr: any) {
        console.debug("[Music FreeFallback] Fallback WAV synthesis notice:", sanitizeErrorReason(freeErr));
        const scoreSpec = parseMusicScoreJson("", String(prompt));
        const audioBase64 = synthesizePcmWavBase64(scoreSpec);
        return res.json({
          audioBase64,
          audioDataUrl: `data:audio/wav;base64,${audioBase64}`,
          mimeType: "audio/wav",
          lyrics: scoreSpec.lyrics,
          title: scoreSpec.title,
          tempoBpm: scoreSpec.tempoBpm,
          prompt,
          model: "harmonic-pcm-wav-synth",
          fallback: true,
          freeTierSynthesis: true,
          paidModelNotice: `Google Lyria (${targetModel}) returned HTTP 429 on Free Tier; synthesized 16-bit PCM WAV track locally.`,
        });
      }
    }

    const errStatus = extractErrorHttpStatus(musicLastErr, 503);
    return res.status(errStatus).json({
      success: false,
      unavailable: true,
      requiresPaidKey: true,
      model: targetModel,
      error: formatFriendlyGeminiError(
        musicLastErr,
        `Live Google Lyria (${targetModel}) did not return audio. Paid API key / billing tier access is required.`
      ),
    });
  } catch (err: any) {
    const errStatus = extractErrorHttpStatus(err, 503);
    return res.status(errStatus).json({
      success: false,
      unavailable: true,
      requiresPaidKey: true,
      error: formatFriendlyGeminiError(err, "Music generation service unavailable."),
    });
  }
});

// Helper: Extract Nano Banana 3 v1beta interaction image/svg blocks in order
function extractBetaInteractionBlocks(interaction: any): Array<{ data: string; mimeType: string }> {
  const results: Array<{ data: string; mimeType: string }> = [];
  for (const step of interaction?.steps ?? []) {
    if (step?.type === "model_output" && Array.isArray(step.content)) {
      for (const block of step.content) {
        if (block?.type === "image" && block?.data) {
          results.push({
            data: String(block.data),
            mimeType: String(block.mime_type || "image/png"),
          });
        }
      }
    }
  }
  if (results.length === 0 && Array.isArray(interaction?.outputs)) {
    for (const out of interaction.outputs) {
      if (out?.type === "image" && out?.data) {
        results.push({
          data: String(out.data),
          mimeType: String(out.mime_type || "image/png"),
        });
      }
    }
  }
  if (results.length === 0 && interaction?.output_image?.data) {
    results.push({
      data: String(interaction.output_image.data),
      mimeType: String(interaction.output_image.mime_type || "image/png"),
    });
  }
  return results;
}

// Helper: Image Generation via generateContent (Nano Banana / Gemini Image) with safe per-model config
async function generateRealGeminiImage(params: {
  model: string;
  prompt: string;
  aspectRatio: string;
  imageSize: string;
  baseImage?: string | null;
}): Promise<{ base64: string; mimeType: string; caption?: string } | null> {
  const { model, prompt, aspectRatio, imageSize, baseImage } = params;
  const imgMatch =
    baseImage && typeof baseImage === "string"
      ? baseImage.match(/^data:([^;]+);base64,(.+)$/)
      : null;

  const imgParts: any[] = [];
  if (imgMatch) {
    imgParts.push({ inlineData: { mimeType: imgMatch[1], data: imgMatch[2] } });
  }
  imgParts.push({ text: prompt });

  const nativeRes: any = await withTimeout(
    ai.models.generateContent({
      model,
      contents: { parts: imgParts },
      config: buildImageGenerationConfig(model, aspectRatio, imageSize),
    }),
    22_000,
    "IMAGE_GEN_TIMEOUT"
  );

  return extractGeneratedImagePart(nativeRes);
}

// 5. Image Generation, Editable SVG Layering, Transparency, Upscaling & Layer Decomposition
app.post("/api/image-gen", heavyAiRateLimiter, async (req: Request, res: Response) => {
  const {
    prompt = "",
    aspectRatio = "1:1",
    imageSize = "1K",
    baseImage = null,
    model: requestedModel = VERIFIED_GEMINI_IMAGE_MODELS[0],
    task: rawTask = "standard",
    transparentBackground = false,
  } = req.body || {};
  try {
    const task = ["standard", "svg_layering", "upscale", "raster_decompose"].includes(String(rawTask))
      ? String(rawTask)
      : "standard";

    if (task !== "upscale" && !String(prompt || "").trim()) {
      return res.status(400).json({ error: "Prompt is required for image generation." });
    }
    if ((task === "upscale" || task === "raster_decompose") && (!baseImage || typeof baseImage !== "string")) {
      return res.status(400).json({ error: `A source image is required for ${task.replace("_", " ")}.` });
    }

    const catalogImageModels = getCachedCatalogModels()
      .filter((m) => m.supportedOperations.includes("image"))
      .map((m) => m.actualModelId);
    const verifiedPool = Array.from(new Set([...VERIFIED_GEMINI_IMAGE_MODELS, ...catalogImageModels]));
    const sanitizedRequested = verifiedPool.includes(String(requestedModel))
      ? String(requestedModel)
      : VERIFIED_GEMINI_IMAGE_MODELS[0];

    const resolvedAspectRatio = sanitizeImageAspectRatio(aspectRatio);
    const resolvedSize = ["1K", "2K", "4K", "8K"].includes(String(imageSize).toUpperCase())
      ? String(imageSize).toUpperCase()
      : "1K";
    const allowFreeFallback = Boolean(req.body?.allowFreeFallback);

    const parsedBaseImage =
      baseImage && typeof baseImage === "string"
        ? baseImage.match(/^data:([^;]+);base64,(.+)$/)
        : null;
    const isBetaCapability =
      task === "svg_layering" ||
      task === "upscale" ||
      task === "raster_decompose" ||
      Boolean(transparentBackground) ||
      resolvedSize === "8K";

    let lastImgError: any = null;

    if (isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      // Advanced Nano Banana 3 (v1beta) Capabilities: svg_layering, transparent PNG, 8K, upscale, raster decomposition
      if (isBetaCapability && !isModelRateLimited("gemini-nano-banana-3")) {
        try {
          const betaAi: any = getImageBetaClient();
          const inputPayload: any =
            task === "upscale" && parsedBaseImage
              ? [{ type: "image", mime_type: parsedBaseImage[1], data: parsedBaseImage[2] }]
              : parsedBaseImage
              ? [
                  { type: "image", mime_type: parsedBaseImage[1], data: parsedBaseImage[2] },
                  {
                    type: "text",
                    text:
                      String(prompt || "").trim() ||
                      "Decompose into 4 full-canvas PNG layers kept at original coordinates: Layer 0 = inpainted clean background, Layer 1 = primary subject, Layer 2 = lighting effects, Layer 3 = foreground details.",
                  },
                ]
              : String(prompt).trim();

          const interactionPayload: Record<string, any> = {
            model: "gemini-nano-banana-3",
            input: inputPayload,
          };

          if (task === "svg_layering") {
            interactionPayload.generation_config = {
              image_config: { task: "svg_layering" },
              thinking_level: "medium",
            };
            interactionPayload.response_format = {
              type: "image",
              aspect_ratio: resolvedAspectRatio,
            };
          } else if (task === "upscale") {
            interactionPayload.generation_config = {
              image_config: { task: "upscale" },
            };
            interactionPayload.response_format = {
              type: "image",
              image_size: ["2K", "4K", "8K"].includes(resolvedSize) ? resolvedSize : "4K",
            };
          } else if (task === "raster_decompose") {
            interactionPayload.generation_config = { thinking_level: "high" };
            interactionPayload.response_format = {
              type: "image",
              mime_type: "image/png",
              aspect_ratio: resolvedAspectRatio,
            };
          } else {
            interactionPayload.response_format = {
              type: "image",
              aspect_ratio: resolvedAspectRatio,
              image_size: resolvedSize,
              ...(transparentBackground ? { mime_type: "image/png", background: "transparent" } : {}),
            };
          }

          const betaInteraction = await withTimeout(
            betaAi.interactions.create(interactionPayload),
            allowFreeFallback ? 4_500 : 45_000,
            "IMAGE_BETA_TIMEOUT"
          );
          const blocks = extractBetaInteractionBlocks(betaInteraction);
          if (blocks.length > 0) {
            const svgBlock = blocks.find((b) => b.mimeType.includes("svg"));
            const pngBlocks = blocks.filter((b) => !b.mimeType.includes("svg"));
            const primaryBlock = pngBlocks[0] || blocks[0];
            const decodedSvg = svgBlock
              ? sanitizeGeneratedSvg(
                  Buffer.from(svgBlock.data, "base64").toString("utf-8"),
                  resolvedAspectRatio,
                  String(prompt || "Layered Vector")
                )
              : undefined;

            return res.json({
              imageUrl: svgBlock && !pngBlocks[0]
                ? `data:image/svg+xml;base64,${Buffer.from(decodedSvg || "", "utf8").toString("base64")}`
                : `data:${primaryBlock.mimeType};base64,${primaryBlock.data}`,
              ...(decodedSvg ? { svgContent: decodedSvg } : {}),
              ...(task === "raster_decompose" && pngBlocks.length > 0
                ? {
                    layers: pngBlocks.map((b, idx) => ({
                      index: idx,
                      label: idx === 0 ? "Background (Inpainted)" : `Foreground Layer ${idx}`,
                      imageUrl: `data:${b.mimeType};base64,${b.data}`,
                    })),
                  }
                : {}),
              mimeType: svgBlock && !pngBlocks[0] ? "image/svg+xml" : primaryBlock.mimeType,
              prompt,
              task,
              transparentBackground: Boolean(transparentBackground),
              aspectRatio: resolvedAspectRatio,
              imageSize: resolvedSize,
              mode: "gemini-nano-banana-3",
              model: "gemini-nano-banana-3",
              requestedModel: sanitizedRequested,
              fallbackUsed: sanitizedRequested !== "gemini-nano-banana-3",
            });
          }
        } catch (betaErr: any) {
          lastImgError = betaErr;
          if (shouldCooldownModel(betaErr) || allowFreeFallback) {
            markModelRateLimited(
              "gemini-nano-banana-3",
              getEffectiveCooldownDurationMs(betaErr, "gemini-nano-banana-3"),
              betaErr
            );
          }
          console.debug("[ImageGen Beta] gemini-nano-banana-3 beta unavailable:", sanitizeErrorReason(betaErr));
        }
      }

      if (task === "standard") {
        const imageModelsToTry = Array.from(new Set([sanitizedRequested, ...verifiedPool]));
        const modelsToAttempt = allowFreeFallback ? [sanitizedRequested] : imageModelsToTry;
        for (const nativeImageModel of modelsToAttempt) {
          if (isModelRateLimited(nativeImageModel)) {
            lastImgError ??= getCooldownReason(nativeImageModel);
            continue;
          }
          try {
            const generated = await withTimeout(
              generateRealGeminiImage({
                model: nativeImageModel,
                prompt: String(prompt),
                aspectRatio: resolvedAspectRatio,
                imageSize: resolvedSize === "8K" ? "4K" : resolvedSize,
                baseImage,
              }),
              allowFreeFallback ? 3_500 : 22_000,
              "IMAGE_GEN_FAST_TIMEOUT"
            );
            if (generated?.base64) {
              return res.json({
                imageUrl: `data:${generated.mimeType};base64,${generated.base64}`,
                prompt,
                task,
                aspectRatio: resolvedAspectRatio,
                imageSize: resolvedSize,
                mode: nativeImageModel,
                model: nativeImageModel,
                requestedModel: sanitizedRequested,
                fallbackUsed: nativeImageModel !== sanitizedRequested,
              });
            }
          } catch (imgErr: any) {
            lastImgError = imgErr;
            if (shouldCooldownModel(imgErr) || allowFreeFallback) {
              markModelRateLimited(nativeImageModel, getEffectiveCooldownDurationMs(imgErr, nativeImageModel), imgErr);
            }
            console.debug(`[ImageGen] ${nativeImageModel} unavailable/timed out:`, sanitizeErrorReason(imgErr));
            if (allowFreeFallback) break;
          }
        }
      }
    }

    if (allowFreeFallback && task !== "upscale") {
      let rawSvgOutput = "";
      let svgModelUsed = "procedural-layered-svg-engine";
      if (isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
        try {
          const fastSvgModel = prioritizeHealthyModels(["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-flash-lite-latest"])[0] || "gemini-3.5-flash-lite";
          const svgPrompt =
            task === "svg_layering"
              ? `Create an editable layered vector illustration as valid standalone <svg> markup for: "${String(prompt).slice(0, 240)}".
Aspect ratio ${resolvedAspectRatio}. ${transparentBackground ? "Keep background transparent (no full-screen background rect)." : "Include a rich gradient backdrop layer."}
Organize artwork into 4-5 distinct top-level <g id="layer-1" data-layer-name="..."> groups (e.g. Backdrop, Atmosphere, Subject, Foreground, Title Text). Include clean <defs> gradients and 1 readable <text> label. Output ONLY raw <svg>...</svg> with NO markdown fences and NO <script>.`
              : `Create a compact, layered vector illustration as standalone <svg> markup (under 40 lines) for: "${String(prompt).slice(0, 220)}".
Aspect ratio ${resolvedAspectRatio}. Organize primitives into <g id="layer-..." data-layer-name="..."> groups with <defs> gradients. Output ONLY raw <svg>...</svg> with NO markdown fences and NO <script>.`;
          const svgResp: any = await withTimeout(
            ai.models.generateContent({
              model: fastSvgModel,
              contents: svgPrompt,
              config: sanitizeGenerateConfig(fastSvgModel, { temperature: 0.7, maxOutputTokens: 2048 }),
            }),
            6_000,
            "SVG_FREE_FALLBACK_TIMEOUT"
          );
          rawSvgOutput = String(svgResp?.text || "");
          if (/<svg[\s\S]*?<\/svg>/i.test(rawSvgOutput)) {
            svgModelUsed = `${fastSvgModel}-svg-layers-free-tier`;
          }
        } catch (svgErr: any) {
          console.debug("[ImageGen FreeFallback] SVG generation fallback:", sanitizeErrorReason(svgErr));
        }
      }
      const cleanSvg = sanitizeGeneratedSvg(rawSvgOutput, resolvedAspectRatio, String(prompt || "Editable Vector"));
      const svgBase64 = Buffer.from(cleanSvg, "utf8").toString("base64");
      return res.json({
        imageUrl: `data:image/svg+xml;base64,${svgBase64}`,
        svgContent: cleanSvg,
        mimeType: "image/svg+xml",
        prompt,
        task,
        transparentBackground: Boolean(transparentBackground),
        aspectRatio: resolvedAspectRatio,
        imageSize: resolvedSize,
        mode: svgModelUsed,
        model: svgModelUsed,
        requestedModel: sanitizedRequested,
        fallbackUsed: true,
        freeTierSynthesis: true,
        paidModelNotice: `Native raster/layered image model (${sanitizedRequested}) returned HTTP 429 on Free Tier; generated editable multi-layer SVG artwork instead.`,
      });
    }

    const imgStatus = extractErrorHttpStatus(lastImgError, 503);
    return res.status(imgStatus).json({
      success: false,
      unavailable: true,
      requiresPaidKey: true,
      requestedModel: sanitizedRequested,
      error: formatFriendlyGeminiError(
        lastImgError,
        "Live Gemini image generation models require a billed Google AI Studio API key (current Free Tier quota = 0 for image synthesis)."
      ),
    });
  } catch (err: any) {
    const imgStatus = extractErrorHttpStatus(err, 503);
    return res.status(imgStatus).json({
      success: false,
      unavailable: true,
      requiresPaidKey: true,
      error: formatFriendlyGeminiError(err, "Image generation service unavailable."),
    });
  }
});

// 6. Video Generation (Text-to-Video, Image-to-Video & Multi-Turn Extension via gemini-omni-1.2-flash Interactions API)
app.post("/api/video-gen", heavyAiRateLimiter, async (req: Request, res: Response) => {
  const {
    prompt,
    baseImage = null,
    aspectRatio = "16:9",
    duration = "5s",
    resolution = "720p",
    background = false,
    previousInteractionId,
  } = req.body || {};
  try {
    if (!prompt || !String(prompt).trim()) {
      return res.status(400).json({ error: "Prompt is required for video generation." });
    }

    if (!isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      return res.status(400).json({
        success: false,
        unavailable: true,
        requiresPaidKey: true,
        error: "GEMINI_API_KEY is not configured on the server for Omni video generation.",
      });
    }

    const catalog = await refreshGeminiCatalog(false).catch(() => null);
    const catalogVideoModels = (catalog?.models || [])
      .filter((m) => m.supportedOperations.includes("video"))
      .map((m) => m.actualModelId);
    const videoInteractionModel =
      catalogVideoModels[0] || VERIFIED_GEMINI_VIDEO_MODELS[0];

    let input: any = String(prompt).trim();
    if (baseImage && typeof baseImage === "string") {
      let rawBase64 = baseImage;
      let detectedMime = "image/png";
      const match = baseImage.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        detectedMime = match[1];
        rawBase64 = match[2];
      }
      input = [
        { type: "image", mime_type: detectedMime, data: rawBase64 },
        { type: "text", text: String(prompt).trim() },
      ];
    }

    const runInBackground = Boolean(background);
    const validAspect = normalizeVideoAspectRatio(aspectRatio);
    const validDuration = normalizeVideoDuration(duration);
    const validResolution = normalizeVideoResolution(resolution);

    let videoLastErr: any = null;
    if (isModelRateLimited(videoInteractionModel)) {
      videoLastErr = getCooldownReason(videoInteractionModel);
    } else {
      try {
        const apiKey = getSanitizedGeminiApiKey();
        const createRes = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
            "User-Agent": "aistudio-build",
          },
          body: JSON.stringify({
            model: videoInteractionModel,
            input,
            ...(previousInteractionId ? { previous_interaction_id: String(previousInteractionId) } : {}),
            background: true,
            store: true,
            stream: false,
            response_format: {
              type: "video",
              aspect_ratio: validAspect,
              duration: validDuration,
              resolution: validResolution,
            },
          }),
          signal: AbortSignal.timeout(12_000),
        });

        let interaction: any = await createRes.json().catch(() => ({}));
        if (!createRes.ok) {
          const apiErr: any = new Error(
            interaction?.error?.message || `Interactions API returned HTTP ${createRes.status}`
          );
          apiErr.status = createRes.status;
          throw apiErr;
        }

        // For synchronous requests without background=true, check once after 1.5s for fast completion or quota failure
        if (!runInBackground && interaction?.id && interaction?.status === "in_progress") {
          await new Promise((r) => setTimeout(r, 1500));
          const quickPoll = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/interactions/${encodeURIComponent(interaction.id)}`,
            {
              headers: { "x-goog-api-key": apiKey, "User-Agent": "aistudio-build" },
              signal: AbortSignal.timeout(8_000),
            }
          ).catch(() => null);
          if (quickPoll?.ok) {
            const polledData = await quickPoll.json().catch(() => null);
            if (polledData) interaction = polledData;
          }
        }

        const interactionFirstError = Array.isArray(interaction?.errors) ? interaction.errors[0] : null;
        if (interaction?.status === "failed" || interactionFirstError) {
          const code = String(interactionFirstError?.code || "").toUpperCase();
          const msg = String(
            interactionFirstError?.message ||
              interaction?.error?.message ||
              `Video generation failed with status ${interaction?.status || "failed"}`
          );
          const failErr: any = new Error(code ? `${code}: ${msg}` : msg);
          if (code === "RESOURCE_EXHAUSTED") failErr.status = 429;
          throw failErr;
        }

        const asset = extractVideoInteractionAsset(interaction);
        if (asset && (asset.data || asset.uri)) {
          const resolved = await resolveVideoAssetToBase64(asset, apiKey);
          if (resolved.videoBase64) {
            return res.json({
              success: true,
              status: "completed",
              pending: false,
              interactionId: interaction?.id,
              videoBase64: resolved.videoBase64,
              mimeType: resolved.mimeType,
              prompt,
              resolution: validResolution,
              duration: validDuration,
              aspectRatio: validAspect,
              mode: videoInteractionModel,
            });
          }
        }

        if (interaction?.id) {
          const jobStatus = interaction.status || "in_progress";
          return res.json({
            success: true,
            status: jobStatus,
            pending: jobStatus === "in_progress" || jobStatus === "queued" || jobStatus === "pending",
            interactionId: interaction.id,
            resolution: validResolution,
            duration: validDuration,
            aspectRatio: validAspect,
            mode: videoInteractionModel,
          });
        }
      } catch (aiErr: any) {
        videoLastErr = aiErr;
        if (shouldCooldownModel(aiErr)) {
          markModelRateLimited(videoInteractionModel, getEffectiveCooldownDurationMs(aiErr, videoInteractionModel), aiErr);
        }
      }
    }

    if (Boolean(req.body?.allowFreeFallback)) {
      let rawStoryboard = "";
      let sbModelUsed = "procedural-storyboard-engine";
      if (isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
        try {
          const sbPrompt = `Design a ${validDuration === "10s" ? "8s" : "5s"} cinematic 3-scene motion storyboard JSON for video prompt: "${String(prompt)}".
Return ONLY valid JSON:
{"title":"short title","bgStart":"#0b1120","bgEnd":"#1e1b4b","accentColor":"#38bdf8","scenes":[{"caption":"Scene 1 title","focal":"horizon","motion":"zoom_in","accentColor":"#38bdf8"},{"caption":"Scene 2 title","focal":"orb","motion":"orbit","accentColor":"#a855f7"},{"caption":"Scene 3 title","focal":"waves","motion":"pan_right","accentColor":"#10b981"}]}`;
          const { response: sbResp, modelUsed } = await generateContentSafe({
            contents: sbPrompt,
            preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
            config: { responseMimeType: "application/json", temperature: 0.6 },
            timeoutMs: 11_000,
          });
          rawStoryboard = String(sbResp?.text || "");
          sbModelUsed = `${modelUsed}-storyboard-free-tier`;
        } catch {}
      }
      const storyboard = normalizeStoryboardSpec(rawStoryboard, String(prompt), validAspect, validDuration);
      return res.json({
        success: true,
        status: "completed",
        pending: false,
        freeTierSynthesis: true,
        storyboard,
        aspectRatio: validAspect,
        duration: validDuration,
        resolution: validResolution,
        prompt,
        mode: sbModelUsed,
        paidModelNotice: `Google Omni Video (${videoInteractionModel}) requires a billed API key (HTTP 429 on Free Tier); generated interactive Canvas WebM motion sequence.`,
      });
    }

    const errStatus = extractErrorHttpStatus(videoLastErr, 503);
    return res.status(errStatus).json({
      success: false,
      unavailable: true,
      requiresPaidKey: true,
      model: videoInteractionModel,
      error: formatFriendlyGeminiError(
        videoLastErr,
        `Live ${videoInteractionModel} video generation requires a billed API key or model access.`
      ),
    });
  } catch (err: any) {
    const errStatus = extractErrorHttpStatus(err, 503);
    return res.status(errStatus).json({
      success: false,
      unavailable: true,
      requiresPaidKey: true,
      error: formatFriendlyGeminiError(err, "Video generation service unavailable."),
    });
  }
});

// 6B. Poll Async Omni 1.2 Flash Video Interaction (with server-side Files URI byte resolution)
app.get("/api/video-gen/:id", async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id || "").trim();
    const apiKey = getSanitizedGeminiApiKey();
    const pollRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/interactions/${encodeURIComponent(id)}`,
      {
        headers: { "x-goog-api-key": apiKey, "User-Agent": "aistudio-build" },
        signal: AbortSignal.timeout(10_000),
      }
    );
    const interaction: any = await pollRes.json().catch(() => ({}));
    if (!pollRes.ok) {
      const pollErr: any = new Error(
        interaction?.error?.message || `Failed to poll video job (HTTP ${pollRes.status}).`
      );
      pollErr.status = pollRes.status;
      throw pollErr;
    }

    const asset = extractVideoInteractionAsset(interaction);
    const interactionFirstError = Array.isArray(interaction?.errors) ? interaction.errors[0] : null;
    const jobStatus = asset ? "completed" : (interaction?.status || "in_progress");
    const isPending = !asset && (jobStatus === "in_progress" || jobStatus === "queued" || jobStatus === "pending");

    if (jobStatus === "failed" || interactionFirstError) {
      const errCode = String(interactionFirstError?.code || "").toUpperCase();
      const errMessage = String(
        interactionFirstError?.message ||
          interaction?.error?.message ||
          "Video generation interaction failed on Google servers."
      );
      const httpStatus = errCode === "RESOURCE_EXHAUSTED" ? 429 : 502;
      return res.status(httpStatus).json({
        success: false,
        requiresPaidKey: errCode === "RESOURCE_EXHAUSTED",
        interactionId: interaction?.id || id,
        status: "failed",
        pending: false,
        error: errCode ? `${errCode}: ${errMessage}` : errMessage,
        mode: interaction?.model || VERIFIED_GEMINI_VIDEO_MODELS[0],
      });
    }

    const resolvedAsset = asset ? await resolveVideoAssetToBase64(asset, apiKey) : null;

    return res.json({
      success: true,
      interactionId: interaction?.id || id,
      status: jobStatus,
      pending: isPending,
      videoBase64: resolvedAsset?.videoBase64,
      mimeType: resolvedAsset?.mimeType || "video/mp4",
      error: interaction?.error?.message || interaction?.error || undefined,
      mode: interaction?.model || VERIFIED_GEMINI_VIDEO_MODELS[0],
    });
  } catch (err: any) {
    return res.status(extractErrorHttpStatus(err, 502)).json({
      success: false,
      error: err?.message || "Failed to poll video generation job.",
    });
  }
});

// 6C. Genie 4 Interactive World Ephemeral Session Broker (Server Token -> Browser WebRTC)
app.post("/api/genie/session", heavyAiRateLimiter, async (_req: Request, res: Response) => {
  try {
    if (!isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      return res.status(400).json({
        success: false,
        requiresPaidKey: true,
        error: "GEMINI_API_KEY is not configured on the server for Genie 4 live interactive worlds.",
      });
    }

    const apiKey = getSanitizedGeminiApiKey();
    const createRes = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
          "User-Agent": "aistudio-build",
        },
        body: JSON.stringify({ model: "models/genie-4" }),
        signal: AbortSignal.timeout(10_000),
      }
    );
    const interaction: any = await createRes.json().catch(() => ({}));
    if (!createRes.ok) {
      const apiErr: any = new Error(
        interaction?.error?.message || `Genie 4 returned HTTP ${createRes.status}.`
      );
      apiErr.status = createRes.status;
      throw apiErr;
    }

    if (!interaction?.id) {
      return res.status(502).json({
        success: false,
        requiresPaidKey: true,
        error: "Genie 4 interaction did not return an interaction ID.",
      });
    }

    const tokenRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/interactions/${encodeURIComponent(interaction.id)}/authTokens`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
          "User-Agent": "aistudio-build",
        },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(10_000),
      }
    );
    const tokenResp: any = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenResp?.auth_token) {
      const tokErr: any = new Error(
        tokenResp?.error?.message || "Genie 4 authTokens.create did not return an ephemeral token."
      );
      tokErr.status = !tokenRes.ok ? tokenRes.status : 502;
      throw tokErr;
    }

    return res.json({
      success: true,
      interactionId: interaction.id,
      authToken: tokenResp.auth_token,
      model: "models/genie-4",
      maxDurationSeconds: 120,
    });
  } catch (err: any) {
    const errStatus = extractErrorHttpStatus(err, 502);
    return res.status(errStatus).json({
      success: false,
      requiresPaidKey: true,
      error: formatFriendlyGeminiError(
        err,
        "Genie 4 (models/genie-4) session provisioning requires a paid API key with Genie 4 access."
      ),
    });
  }
});

/* -------------------------------------------------------------------------- */
/*  BUILD REAL APPS WITH AI / CODE EXECUTION ENDPOINTS                        */
/* -------------------------------------------------------------------------- */

// 6.1. Gemini Code Execution Agent Endpoint
app.post("/api/vibe/agent", async (req: Request, res: Response) => {
  const { prompt } = req.body;

  if (!prompt) {
    return res.status(400).json({ error: "Agent prompt is required." });
  }

  try {
    const webCtx = await enrichPromptWithLiveWeb(String(prompt), {
      enableSearch: shouldFetchLiveContextForUtility(String(prompt), req.body?.enableSearch),
      maxUrls: 2,
    }).catch(() => null);

    const agentPrompt = `You are a Gemini Code Execution Engineering Agent.
Execute and resolve the following task thoroughly:
${webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : prompt}

Provide a structured execution report:
1. Implementation & environment setup.
2. Complete runnable code blocks (Python, Bash, or TypeScript).
3. Real verified execution output and results.`;

    let outputText = "";
    let modelUsed: string = FAST_LIVE_FALLBACK_GEMINI_MODEL;
    const steps: Array<{ type: string; summary?: string; code?: string; output?: string }> = [];

    try {
      const resSafe = await generateContentSafe({
        contents: agentPrompt,
        preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
        config: {
          tools: [{ codeExecution: {} }],
          ...(webCtx?.securityRule ? { systemInstruction: webCtx.securityRule } : {}),
        },
        timeoutMs: 14_000,
      });
      outputText = resSafe.response?.text || "";
      modelUsed = resSafe.modelUsed || modelUsed;
      const parts = resSafe.response?.candidates?.[0]?.content?.parts || [];
      for (const p of parts as any[]) {
        if (p?.executableCode?.code) {
          steps.push({
            type: "code_execution",
            code: p.executableCode.code,
          });
        } else if (p?.codeExecutionResult?.output) {
          steps.push({
            type: "code_execution_result",
            output: p.codeExecutionResult.output,
          });
        }
      }
      if (steps.length === 0) {
        steps.push({
          type: "thought",
          summary: `Synthesized response via ${modelUsed} (no sandbox code-execution tool emitted in output parts).`,
        });
      }
    } catch {
      try {
        const resPlain = await generateContentSafe({
          contents: agentPrompt,
          preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
          config: webCtx?.securityRule ? { systemInstruction: webCtx.securityRule } : undefined,
          timeoutMs: 12_000,
        });
        outputText = resPlain.response?.text || "";
        modelUsed = resPlain.modelUsed || modelUsed;
        steps.push({
          type: "thought",
          summary: `Completed architectural plan and code synthesis via ${modelUsed}.`,
        });
      } catch (fallbackErr: any) {
        return res.status(503).json({
          success: false,
          unavailable: true,
          error: fallbackErr?.message || "Gemini code execution models are temporarily unavailable.",
          timestamp: new Date().toISOString(),
        });
      }
    }

    return res.json({
      success: true,
      output: outputText || "Code execution agent run completed.",
      environmentId: `env-gemini-${modelUsed}`,
      executionMode: "gemini_code_execution_sandbox",
      managedRemoteAgentAvailable: false,
      steps,
      sources: webCtx?.fetchedSources || [],
      groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      modelUsed,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 6.2. Verified Gemini Image Studio Endpoint
app.post("/api/vibe/image", async (req: Request, res: Response) => {
  const {
    prompt,
    model = VERIFIED_GEMINI_IMAGE_MODELS[0],
    aspectRatio = "16:9",
    imageSize = "1K",
    baseImage = null,
  } = req.body || {};

  if (!prompt) {
    return res.status(400).json({ error: "Prompt is required." });
  }

  try {
    const allowedAspect = sanitizeImageAspectRatio(aspectRatio);
    const resolvedSize = ["1K", "2K", "4K"].includes(String(imageSize).toUpperCase())
      ? String(imageSize).toUpperCase()
      : "1K";
    const catalogImageModels = getCachedCatalogModels()
      .filter((m) => m.supportedOperations.includes("image"))
      .map((m) => m.actualModelId);
    const verifiedPool = Array.from(new Set([...VERIFIED_GEMINI_IMAGE_MODELS, ...catalogImageModels]));
    const verifiedImageCandidates = Array.from(
      new Set([
        ...(typeof model === "string" && verifiedPool.includes(model) ? [model] : []),
        ...verifiedPool,
      ])
    );

    const allowFreeFallback = Boolean(req.body?.allowFreeFallback);
    const vibeCandidates = allowFreeFallback ? [verifiedImageCandidates[0]] : verifiedImageCandidates;
    let lastVibeImgErr: any = null;
    if (isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      for (const fallbackImgModel of vibeCandidates) {
        if (isModelRateLimited(fallbackImgModel)) {
          lastVibeImgErr ??= getCooldownReason(fallbackImgModel);
          continue;
        }
        try {
          const generated = await withTimeout(
            generateRealGeminiImage({
              model: fallbackImgModel,
              prompt: String(prompt),
              aspectRatio: allowedAspect,
              imageSize: resolvedSize,
              baseImage,
            }),
            allowFreeFallback ? 3_500 : 22_000,
            "VIBE_IMAGE_FAST_TIMEOUT"
          );
          if (generated?.base64) {
            return res.json({
              imageUrl: `data:${generated.mimeType};base64,${generated.base64}`,
              prompt,
              model: fallbackImgModel,
              aspectRatio: allowedAspect,
              imageSize: resolvedSize,
              mode: fallbackImgModel,
            });
          }
        } catch (nativeErr: any) {
          lastVibeImgErr = nativeErr;
          if (shouldCooldownModel(nativeErr) || allowFreeFallback) {
            markModelRateLimited(fallbackImgModel, getEffectiveCooldownDurationMs(nativeErr, fallbackImgModel), nativeErr);
          }
          if (allowFreeFallback) break;
        }
      }
    }

    if (allowFreeFallback) {
      let rawSvgOutput = "";
      let svgModelUsed = "procedural-svg-engine";
      if (isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
        try {
          const fastSvgModel = prioritizeHealthyModels([...LIVE_FLASH_LITE_POOL])[0] || FAST_LIVE_FALLBACK_GEMINI_MODEL;
          const svgResp: any = await withTimeout(
            ai.models.generateContent({
              model: fastSvgModel,
              contents: `Create compact standalone <svg> vector art (${allowedAspect}, under 30 lines) for: "${String(prompt).slice(0, 220)}". Output ONLY <svg>...</svg> with no markdown fences and no <script>.`,
              config: sanitizeGenerateConfig(fastSvgModel, { temperature: 0.7, maxOutputTokens: 1400 }),
            }),
            5_500,
            "VIBE_SVG_TIMEOUT"
          );
          rawSvgOutput = String(svgResp?.text || "");
          if (/<svg[\s\S]*?<\/svg>/i.test(rawSvgOutput)) {
            svgModelUsed = `${fastSvgModel}-svg-free-tier`;
          }
        } catch {}
      }
      const cleanSvg = sanitizeGeneratedSvg(rawSvgOutput, allowedAspect, String(prompt));
      const svgBase64 = Buffer.from(cleanSvg, "utf8").toString("base64");
      return res.json({
        imageUrl: `data:image/svg+xml;base64,${svgBase64}`,
        mimeType: "image/svg+xml",
        prompt,
        model: svgModelUsed,
        aspectRatio: allowedAspect,
        imageSize: resolvedSize,
        mode: svgModelUsed,
        freeTierSynthesis: true,
      });
    }

    const imgStatus = extractErrorHttpStatus(lastVibeImgErr, 503);
    return res.status(imgStatus).json({
      success: false,
      unavailable: true,
      requiresPaidKey: true,
      error: formatFriendlyGeminiError(
        lastVibeImgErr,
        "Live Gemini image generation models require a billed Google AI Studio API key (current Free Tier quota = 0 for image synthesis)."
      ),
    });
  } catch (err: any) {
    const imgStatus = extractErrorHttpStatus(err, 503);
    return res.status(imgStatus).json({
      success: false,
      unavailable: true,
      requiresPaidKey: true,
      error: formatFriendlyGeminiError(err, "Image generation service unavailable."),
    });
  }
});

// 6.3. Video Generation API (Catalog-Verified Fail-Closed unless real video returned)
app.post("/api/vibe/video", async (req: Request, res: Response) => {
  const { prompt, aspectRatio = "16:9", duration = "5s", resolution = "720p", baseImage = null } = req.body;

  if (!prompt) {
    return res.status(400).json({ error: "Prompt is required." });
  }

  try {
    const catalog = await refreshGeminiCatalog(false).catch(() => null);
    const videoModels = (catalog?.models || [])
      .filter((m) => m.supportedOperations.includes("video"))
      .map((m) => m.actualModelId);
    const veoInteractionModel = videoModels[0] || VERIFIED_GEMINI_VIDEO_MODELS[0];

    let veoLastErr: any = null;
    if (isModelRateLimited(veoInteractionModel)) {
      veoLastErr = getCooldownReason(veoInteractionModel);
    } else if (isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      try {
        let input: any = prompt;
        if (baseImage) {
          const cleanBase64 = baseImage.replace(/^data:image\/\w+;base64,/, "");
          input = [
            { type: "image", mime_type: "image/png", data: cleanBase64 },
            { type: "text", text: prompt },
          ];
        }

        const apiKey = getSanitizedGeminiApiKey();
        const createRes = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
            "User-Agent": "aistudio-build",
          },
          body: JSON.stringify({
            model: veoInteractionModel,
            input,
            background: true,
            store: true,
            stream: false,
            response_format: {
              type: "video",
              aspect_ratio: aspectRatio === "9:16" ? "9:16" : "16:9",
              duration: duration === "10s" ? "10s" : "5s",
              resolution: resolution === "1080p" ? "1080p" : "720p",
            },
          }),
          signal: AbortSignal.timeout(12_000),
        });
        const interaction: any = await createRes.json().catch(() => ({}));
        if (!createRes.ok) {
          const apiErr: any = new Error(interaction?.error?.message || `Interactions API HTTP ${createRes.status}`);
          apiErr.status = createRes.status;
          throw apiErr;
        }
        const firstErr = Array.isArray(interaction?.errors) ? interaction.errors[0] : null;
        if (interaction?.status === "failed" || firstErr) {
          const failErr: any = new Error(firstErr?.message || "Video generation failed.");
          if (String(firstErr?.code || "").toUpperCase() === "RESOURCE_EXHAUSTED") failErr.status = 429;
          throw failErr;
        }

        const asset = extractVideoInteractionAsset(interaction);
        if (asset?.data || asset?.uri) {
          return res.json({
            videoBase64: asset.data,
            videoUri: asset.uri,
            mimeType: asset.mimeType,
            prompt,
            mode: veoInteractionModel,
          });
        }
        if (interaction?.id) {
          return res.json({
            success: true,
            pending: true,
            status: interaction.status || "in_progress",
            interactionId: interaction.id,
            mode: veoInteractionModel,
          });
        }
      } catch (veoErr: any) {
        veoLastErr = veoErr;
        if (shouldCooldownModel(veoErr)) {
          markModelRateLimited(veoInteractionModel, getEffectiveCooldownDurationMs(veoErr, veoInteractionModel), veoErr);
        }
      }
    }

    if (Boolean(req.body?.allowFreeFallback)) {
      let rawStoryboard = "";
      let sbModelUsed = "procedural-storyboard-engine";
      if (isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
        try {
          const sbPrompt = `Design a ${duration === "10s" ? "8s" : "5s"} cinematic 3-scene motion storyboard JSON for video prompt: "${String(prompt)}".
Return ONLY valid JSON:
{"title":"short title","bgStart":"#0b1120","bgEnd":"#1e1b4b","accentColor":"#38bdf8","scenes":[{"caption":"Scene 1 title","focal":"horizon","motion":"zoom_in","accentColor":"#38bdf8"},{"caption":"Scene 2 title","focal":"orb","motion":"orbit","accentColor":"#a855f7"},{"caption":"Scene 3 title","focal":"waves","motion":"pan_right","accentColor":"#10b981"}]}`;
          const { response: sbResp, modelUsed } = await generateContentSafe({
            contents: sbPrompt,
            preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
            config: { responseMimeType: "application/json", temperature: 0.6 },
            timeoutMs: 11_000,
          });
          rawStoryboard = String(sbResp?.text || "");
          sbModelUsed = `${modelUsed}-storyboard-free-tier`;
        } catch {}
      }
      const storyboard = normalizeStoryboardSpec(rawStoryboard, String(prompt), aspectRatio, duration);
      return res.json({
        success: true,
        status: "completed",
        pending: false,
        freeTierSynthesis: true,
        storyboard,
        aspectRatio: aspectRatio === "9:16" ? "9:16" : "16:9",
        duration,
        prompt,
        mode: sbModelUsed,
        paidModelNotice: `Google Omni Video (${veoInteractionModel}) requires a billed API key (HTTP 429 on Free Tier); generated interactive Canvas WebM motion sequence.`,
      });
    }

    const errStatus = extractErrorHttpStatus(veoLastErr, 503);
    return res.status(errStatus).json({
      success: false,
      unavailable: true,
      requiresPaidKey: true,
      error: formatFriendlyGeminiError(
        veoLastErr,
        `Live Veo / ${veoInteractionModel} video generation requires a billed API key or model access.`
      ),
    });
  } catch (err: any) {
    const errStatus = extractErrorHttpStatus(err, 503);
    return res.status(errStatus).json({
      success: false,
      unavailable: true,
      requiresPaidKey: true,
      error: formatFriendlyGeminiError(err, "Video generation service unavailable."),
    });
  }
});

// 7. Audio Transcription with verified Gemini multimodal models
app.post("/api/transcribe", async (req: Request, res: Response) => {
  try {
    const { audioData, audioBase64, mimeType = "audio/wav" } = req.body || {};
    const rawAudio = audioData || audioBase64;

    if (!rawAudio || typeof rawAudio !== "string") {
      return res.status(400).json({ error: "audioData (or audioBase64) base64 is required." });
    }
    const cleanAudio = rawAudio.replace(/^data:[^;]+;base64,/, "").trim();
    if (!cleanAudio) {
      return res.status(400).json({ error: "audioData base64 is empty." });
    }
    if (cleanAudio.length > 14 * 1024 * 1024) {
      return res.status(413).json({ error: "Audio payload exceeds 10 MB limit." });
    }
    if (typeof mimeType !== "string" || !/^audio\//i.test(mimeType.trim())) {
      return res.status(400).json({ error: "Unsupported audio mimeType. Expected audio/*." });
    }

    const requestedTranscribeModel = req.body?.model ? String(req.body.model).trim() : "";
    const transcribeModels = VERIFIED_GEMINI_TRANSCRIBE_MODELS.filter((m) => !m.endsWith("-live"));
    const baseOrder = requestedTranscribeModel
      ? [requestedTranscribeModel, ...transcribeModels, ...LIVE_FLASH_LITE_POOL]
      : [...transcribeModels, ...LIVE_FLASH_LITE_POOL];
    const candidates = prioritizeHealthyModels(Array.from(new Set(baseOrder)));
    let lastError: any = null;
    for (const model of candidates) {
      if (isModelRateLimited(model)) {
        lastError ??= getCooldownReason(model);
        continue;
      }
      try {
        const timeoutMs = model.includes("transcribe") ? 5_500 : getModelTimeoutMs(model, 14_000);
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: {
              parts: [
                {
                  inlineData: {
                    data: cleanAudio,
                    mimeType,
                  },
                },
                { text: "Transcribe this audio precisely. If the audio contains silence or non-speech tones, describe that clearly." },
              ],
            },
          }),
          timeoutMs,
          "TRANSCRIBE_TIMEOUT"
        );
        if (response.text) {
          recordLiveModelSuccess(model);
          return res.json({ success: true, transcript: response.text, modelUsed: model });
        }
      } catch (err) {
        lastError = err;
        if (shouldCooldownModel(err)) {
          markModelRateLimited(model, getEffectiveCooldownDurationMs(err, model), err);
          recordLiveModelFailure(model);
        }
      }
    }

    const txStatus = extractErrorHttpStatus(lastError, 503);
    return res.status(txStatus).json({
      success: false,
      unavailable: true,
      error: formatFriendlyGeminiError(lastError, "Transcription service unavailable"),
    });
  } catch (err: any) {
    const txStatus = extractErrorHttpStatus(err, 503);
    return res.status(txStatus).json({
      success: false,
      unavailable: true,
      error: formatFriendlyGeminiError(err, "Transcription error"),
    });
  }
});

// 7.5. Cloud SQL Relational Database Endpoints (PostgreSQL Developer Edition + Persistent Fallback)
app.get("/api/cloudsql/status", async (_req: Request, res: Response) => {
  const pgConfig = getPostgresConfigurationStatus();
  const gcpRuntime = getGoogleCloudRuntimeConfig();
  const configured = pgConfig.configured;
  const reachable = configured ? await isPostgresReachable() : false;
  const fallbackLabel = getLocalFallbackModeLabel();
  return res.json({
    operational: reachable,
    durableCloudPersistence: reachable,
    mode: reachable ? "postgresql" : fallbackLabel,
    fallbackActive: !reachable,
    configStatus: reachable ? "CONNECTED" : pgConfig.status,
    placeholderVars: pgConfig.placeholderVars,
    invalidVars: pgConfig.invalidVars,
    missingVars: pgConfig.missingVars,
    engine: reachable
      ? "PostgreSQL (Developer Edition)"
      : configured
      ? "Local Fallback Store (PostgreSQL unreachable)"
      : pgConfig.status === "PLACEHOLDER_VALUE"
      ? "Local Fallback Store (Placeholder SQL configuration rejected)"
      : pgConfig.status === "INVALID_CONFIGURATION"
      ? "Local Fallback Store (Invalid SQL host configuration rejected)"
      : "Local Fallback Store (SQL_HOST not configured)",
    instanceName: gcpRuntime.cloudSqlInstanceConnectionName || "ai-studio-601cf65b",
    region: gcpRuntime.cloudSqlRegion,
    project: gcpRuntime.projectId,
    host: reachable
      ? "Active PostgreSQL Pool"
      : configured
      ? "PostgreSQL Unreachable — Local Fallback Active"
      : `Local Fallback Store (${pgConfig.status})`,
    timestamp: new Date().toISOString(),
  });
});

app.post("/api/cloudsql/sync-user", async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ error: "Authentication required. Sign in with Firebase to sync Cloud SQL." });
    }
    const { uid, email, displayName, photoUrl } = req.body;
    if (!uid || typeof uid !== "string" || !email || typeof email !== "string") {
      return res.status(400).json({ error: "UID and email are required to sync user." });
    }
    if (req.authUser.uid !== uid) {
      return res.status(403).json({ error: "Forbidden: UID does not match verified Firebase identity." });
    }
    const result = await getOrCreateUser(uid, email, displayName, photoUrl);
    return res.json({
      success: true,
      user: result,
      storageMode: result.storageMode,
    });
  } catch (err: any) {
    console.error("Cloud SQL sync-user error:", err);
    return res.status(500).json({ error: err.message || "Failed to sync user to Cloud SQL." });
  }
});

app.get("/api/cloudsql/entries", async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ error: "Authentication required to read Cloud SQL entries." });
    }
    const userId = Number(req.query.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: "Valid userId query parameter is required." });
    }
    const owner = await getUserById(userId);
    if (!owner || owner.uid !== req.authUser.uid) {
      return res.status(403).json({ error: "Forbidden: Cloud SQL user scope does not match authenticated user." });
    }
    const { rows, storageMode } = await getUserEntries(userId);
    return res.json({ success: true, entries: rows, storageMode });
  } catch (err: any) {
    console.error("Cloud SQL getUserEntries error:", err);
    return res.status(500).json({ error: err.message || "Failed to fetch entries." });
  }
});

app.post("/api/cloudsql/entries", async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ error: "Authentication required to create Cloud SQL entries." });
    }
    const { userId, content, date } = req.body;
    const numericUserId = Number(userId);
    if (!Number.isInteger(numericUserId) || numericUserId <= 0 || typeof content !== "string" || !content.trim()) {
      return res.status(400).json({ error: "Valid userId and non-empty content are required." });
    }
    const owner = await getUserById(numericUserId);
    if (!owner || owner.uid !== req.authUser.uid) {
      return res.status(403).json({ error: "Forbidden: Cloud SQL user scope does not match authenticated user." });
    }
    const entry = await createEntry(
      numericUserId,
      content.trim().slice(0, 4000),
      typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().split("T")[0]
    );
    return res.json({ success: true, entry, storageMode: entry.storageMode });
  } catch (err: any) {
    console.error("Cloud SQL createEntry error:", err);
    return res.status(500).json({ error: err.message || "Failed to create entry." });
  }
});

app.delete("/api/cloudsql/entries/:id", async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ error: "Authentication required to delete Cloud SQL entries." });
    }
    const entryId = Number(req.params.id);
    const userId = Number(req.body?.userId || req.query.userId);
    if (!Number.isInteger(entryId) || entryId <= 0 || !Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: "Valid entryId and userId are required." });
    }
    const owner = await getUserById(userId);
    if (!owner || owner.uid !== req.authUser.uid) {
      return res.status(403).json({ error: "Forbidden: Cloud SQL user scope does not match authenticated user." });
    }
    const { deleted, storageMode } = await deleteEntry(entryId, userId);
    return res.json({ success: true, deleted, storageMode });
  } catch (err: any) {
    console.error("Cloud SQL deleteEntry error:", err);
    return res.status(500).json({ error: err.message || "Failed to delete entry." });
  }
});

// 7.6. Developer Hub: Sandboxed Python 3, Node.js & Gemini Code Execution (Auth Required)
app.post("/api/code/execute", requireAuth, codeExecRateLimiter, async (req: Request, res: Response) => {
  try {
    const { code, language = "python", prompt } = req.body;
    if (!code && !prompt) {
      return res.status(400).json({ error: "Code snippet or execution prompt is required." });
    }

    const lang = String(language || "python").toLowerCase();

    // 1. Sandboxed Native Host Execution for Python (secret-stripped env, temp cwd, static guard)
    if (code && (lang === "python" || lang === "py")) {
      const check = validateSandboxCode(String(code), "python");
      if (!check.allowed) {
        return res.status(400).json({
          success: false,
          blockedBySandbox: true,
          error: check.reason,
        });
      }

      const runRes = spawnSync("python3", ["-I", "-c", String(code)], {
        timeout: 5000,
        encoding: "utf-8",
        maxBuffer: 256 * 1024,
        cwd: os.tmpdir(),
        env: getSandboxMinimalEnv(),
      });
      const output = (runRes.stdout || "") + (runRes.stderr ? `\n[stderr]: ${runRes.stderr}` : "");
      return res.json({
        success: runRes.status === 0 && !runRes.error,
        text: output || "Execution finished (no stdout).",
        codeExecuted: code,
        output: output || "Process exited with code " + (runRes.status ?? 0),
        modelUsed: "sarvagya-sandboxed-python3-runtime",
        sandboxIsolatedEnv: true,
        timestamp: new Date().toISOString(),
      });
    }

    // 2. Sandboxed Native Host Execution for Node / JS (secret-stripped env, temp cwd, static guard)
    if (code && (lang === "javascript" || lang === "js" || lang === "node")) {
      const check = validateSandboxCode(String(code), "javascript");
      if (!check.allowed) {
        return res.status(400).json({
          success: false,
          blockedBySandbox: true,
          error: check.reason,
        });
      }

      const runRes = spawnSync("node", ["-e", String(code)], {
        timeout: 5000,
        encoding: "utf-8",
        maxBuffer: 256 * 1024,
        cwd: os.tmpdir(),
        env: getSandboxMinimalEnv(),
      });
      const output = (runRes.stdout || "") + (runRes.stderr ? `\n[stderr]: ${runRes.stderr}` : "");
      return res.json({
        success: runRes.status === 0 && !runRes.error,
        text: output || "Execution finished (no stdout).",
        codeExecuted: code,
        output: output || "Process exited with code " + (runRes.status ?? 0),
        modelUsed: "sarvagya-sandboxed-nodejs-runtime",
        sandboxIsolatedEnv: true,
        timestamp: new Date().toISOString(),
      });
    }

    const execPrompt = prompt || `Execute the following ${language} code:\n\`\`\`${language}\n${code}\n\`\`\``;

    const { response, modelUsed } = await generateContentSafe({
      contents: execPrompt,
      config: {
        tools: [{ codeExecution: {} }],
        temperature: 0.2,
      },
      timeoutMs: 5500,
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    let codeExecuted = "";
    let executionResult = "";

    for (const part of parts) {
      if ((part as any).executableCode) {
        codeExecuted = (part as any).executableCode.code;
      }
      if ((part as any).codeExecutionResult) {
        executionResult = (part as any).codeExecutionResult.output;
      }
    }

    return res.json({
      success: true,
      text: response.text || "",
      codeExecuted: codeExecuted || code || "",
      output: executionResult || response.text || "Execution completed.",
      modelUsed,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    console.debug("[Code Execution notice]:", sanitizeErrorReason(err));
    return res.status(500).json({
      success: false,
      error: err.message || "Failed to execute code in runtime engine.",
    });
  }
});

// Safe JSON extractor that strips optional Markdown code fences before parsing
function parseSafeJson<T = any>(rawText: string | undefined, fallbackObj: T): T {
  let txt = (rawText || "").trim();
  if (!txt) return fallbackObj;
  if (txt.startsWith("```json")) {
    txt = txt.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
  } else if (txt.startsWith("```")) {
    txt = txt.replace(/^```\s*/, "").replace(/```$/, "").trim();
  }
  const firstBrace = txt.indexOf("{");
  const lastBrace = txt.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    txt = txt.slice(firstBrace, lastBrace + 1);
  }
  try {
    return JSON.parse(txt);
  } catch {
    return fallbackObj;
  }
}

// 7.7. Universal Command Center: Master Intent Dispatcher
app.post("/api/command/dispatch", async (req: Request, res: Response) => {
  try {
    const { command } = req.body;
    if (!command || typeof command !== "string") {
      return res.status(400).json({ error: "Command string is required." });
    }

    const prompt = `You are SARVAGYA's Universal Command Center Dispatcher.
Analyze the user command: "${command}"
Route it to one of these valid SARVAGYA modules:
- "dashboard" (Home dashboard, customizable widgets, overview, weather, system summary)
- "chat" (General question, reasoning, deep AI inquiry)
- "universal" (Assistants, architectures, edge systems, multi-assistant comparison)
- "matrix" (Simultaneous multi-model comparison across Gemini, Claude, OpenAI)
- "creative" (Generating images, animating photos into video, synthesizing Lyria music)
- "science" (Bioscience, AlphaFold protein analysis, PubChem molecules)
- "student" (Notes, study guides, 20-question quiz, flashcards, syllabus tracking)
- "stocks" (Stock analysis, financial metrics, tickers, quantitative charts)
- "buyhatke" (Shopping deals, coupon promo codes, cashback lookup, price alerts)
- "workspace" (Google Drive, Sheets, Gmail, Calendar, Docs, Meet)
- "maps" (Places, directions, locations, Google Maps)
- "plugins" (AI plugins, tools, extensions)
- "evolution" (Telemetry, health, latency, adaptive personalization, offline cache)
- "security" (Security center, privacy consent, API connection testing, backup export)

Respond strictly in JSON with this schema:
{
  "targetTab": string,
  "actionTitle": string,
  "description": string,
  "requiresApproval": boolean,
  "approvalSummary": string,
  "autoFillPayload": string
}`;

    const { response } = await generateContentSafe({
      preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      },
      timeoutMs: 8_000,
    });

    const parsed = parseSafeJson(response.text, { targetTab: "chat", actionTitle: "Open AI Chat", description: command, requiresApproval: false, approvalSummary: "", autoFillPayload: command });
    return res.json({
      success: true,
      command,
      dispatch: parsed,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    // Intelligent Gemini Decisions API classifier before deterministic keyword router
    const rawCmd = String(req.body.command || "");
    if (isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      try {
        const decision = await evaluateRouteWithDecisionsApi({ input: rawCmd });
        const mapped = mapDecisionRouteToModule(decision.selectedRoute);
        return res.json({
          success: true,
          command: rawCmd,
          dispatch: {
            targetTab: mapped.targetTab,
            actionTitle: `Decisions AI Route -> ${mapped.targetTab.toUpperCase()}`,
            description: `Calibrated routing via Gemini Decisions (${decision.selectedRoute}, ${Math.round(decision.confidence * 100)}% confidence).`,
            requiresApproval: false,
            approvalSummary: "",
            autoFillPayload: rawCmd,
          },
          decisionsClassifier: decision,
          timestamp: new Date().toISOString(),
        });
      } catch {
        // Proceed to rule-based fallback
      }
    }

    const lower = rawCmd.toLowerCase();
    let targetTab = "chat";
    if (lower.includes("dashboard") || lower.includes("home") || lower.includes("widget") || lower.includes("overview")) targetTab = "dashboard";
    else if (lower.includes("security") || lower.includes("privacy") || lower.includes("oauth") || lower.includes("backup") || lower.includes("provider")) targetTab = "security";
    else if (lower.includes("quiz") || lower.includes("study") || lower.includes("flashcard") || lower.includes("note")) targetTab = "student";
    else if (lower.includes("image") || lower.includes("video") || lower.includes("music") || lower.includes("animate")) targetTab = "creative";
    else if (lower.includes("stock") || lower.includes("shares") || lower.includes("price") || lower.includes("market")) targetTab = "stocks";
    else if (lower.includes("deal") || lower.includes("coupon") || lower.includes("discount") || lower.includes("buy")) targetTab = "buyhatke";
    else if (lower.includes("drive") || lower.includes("sheet") || lower.includes("mail") || lower.includes("calendar") || lower.includes("doc")) targetTab = "workspace";
    else if (lower.includes("map") || lower.includes("place") || lower.includes("restaurant") || lower.includes("near")) targetTab = "maps";
    else if (lower.includes("protein") || lower.includes("alphafold") || lower.includes("molecule") || lower.includes("chemical")) targetTab = "science";
    else if (lower.includes("compare") || lower.includes("matrix") || lower.includes("models")) targetTab = "matrix";

    return res.json({
      success: true,
      command: req.body.command,
      dispatch: {
        targetTab,
        actionTitle: `Route to ${targetTab.toUpperCase()}`,
        description: `Automated command routing for: "${req.body.command}"`,
        requiresApproval: false,
        approvalSummary: "",
        autoFillPayload: req.body.command,
      },
      fallback: true,
      timestamp: new Date().toISOString(),
    });
  }
});

// 8. On-Device App Intent Classifier & Natural Language Router
app.post("/api/on-device/app-intent", async (req: Request, res: Response) => {
  try {
    const command = String(
      req.body?.command || req.body?.query || req.body?.prompt || req.body?.input || ""
    ).trim();

    if (!command) {
      return res.status(400).json({ error: "Command string is required." });
    }

    const { response } = await generateContentSafe({
      preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
      contents: `Classify the user's intent into a structured system command.
User input: "${command}"

Available actions:
- OPEN_MODULE (target: "chat" | "matrix" | "creative" | "science" | "student" | "stocks" | "buyhatke" | "workspace" | "maps" | "plugins" | "evolution")
- SEARCH_DEALS (query: string)
- ANALYZE_STOCK (ticker: string)
- MAP_SEARCH (location: string)
- WORKSPACE_ACTION (type: "email" | "sheet" | "doc" | "calendar", details: string)
- SET_TIMER (durationSeconds: number, label: string)
- ASSISTANT_REPLY (replyText: string)`,
      config: {
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            action: { type: Type.STRING },
            target: { type: Type.STRING },
            parameters: {
              type: Type.OBJECT,
              properties: {
                query: { type: Type.STRING },
                ticker: { type: Type.STRING },
                location: { type: Type.STRING },
                type: { type: Type.STRING },
                details: { type: Type.STRING },
                durationSeconds: { type: Type.NUMBER },
                label: { type: Type.STRING },
                replyText: { type: Type.STRING },
              },
            },
            confidence: { type: Type.NUMBER },
          },
          required: ["action", "confidence"],
        },
      },
      timeoutMs: 8_000,
    });

    const parsed = parseSafeJson(response.text, { action: "ASSISTANT_REPLY", target: "chat", parameters: { query: command }, confidence: 0.7 });
    return res.json(parsed);
  } catch (err: any) {
    const rawCmd = String(req.body?.command || req.body?.query || req.body?.prompt || req.body?.input || "").trim();
    if (isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini") && rawCmd) {
      try {
        const decision = await evaluateRouteWithDecisionsApi({ input: rawCmd });
        const mapped = mapDecisionRouteToModule(decision.selectedRoute);
        return res.json({
          action: mapped.action,
          target: mapped.targetTab,
          parameters: { query: rawCmd },
          confidence: Number(decision.confidence || 0.8),
          classifier: "gemini-decision-1",
        });
      } catch {
        // Proceed to keyword fallback
      }
    }

    const cmd = rawCmd.toLowerCase();
    let action = "OPEN_MODULE";
    let target = "chat";
    if (cmd.includes("stock") || cmd.includes("market") || cmd.includes("price") || cmd.includes("share") || cmd.includes("nvda") || cmd.includes("aapl")) target = "stocks";
    else if (cmd.includes("deal") || cmd.includes("coupon") || cmd.includes("discount") || cmd.includes("shop")) target = "buyhatke";
    else if (cmd.includes("map") || cmd.includes("location") || cmd.includes("where") || cmd.includes("navigate")) target = "maps";
    else if (cmd.includes("science") || cmd.includes("protein") || cmd.includes("dna") || cmd.includes("gene")) target = "science";
    else if (cmd.includes("email") || cmd.includes("sheet") || cmd.includes("doc") || cmd.includes("workspace")) target = "workspace";
    else if (cmd.includes("image") || cmd.includes("video") || cmd.includes("music")) target = "creative";
    else if (cmd.includes("matrix") || cmd.includes("claude") || cmd.includes("chatgpt")) target = "matrix";

    return res.json({
      action,
      target,
      parameters: { query: cmd },
      confidence: 0.95,
    });
  }
});

// 9. Semantic Document Parser (RAG-parse)
app.post("/api/on-device/rag-parse", async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const documentText = String(
      body.documentText || body.text || body.content || body.input || ""
    ).trim();
    const fileName = String(body.fileName || "Document");
    const focusQuery = String(body.query || body.prompt || "").trim();

    if (!documentText) {
      return res.status(400).json({ error: "documentText is required." });
    }

    const { response } = await generateContentSafe({
      preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
      contents: `Extract the core knowledge chunks, executive summary, and actionable facts from this document (${fileName})${focusQuery ? ` with focus on "${focusQuery}"` : ""}:\n\n${documentText}`,
      config: {
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            keyPoints: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            entities: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ["summary", "keyPoints"],
        },
      },
      timeoutMs: 10_000,
    });

    const parsed = parseSafeJson(response.text, { summary: "Document could not be parsed cleanly.", keyPoints: [], entities: [] });
    return res.json(parsed);
  } catch (err: any) {
    const st = extractErrorHttpStatus(err, 503);
    return res.status(st).json({
      success: false,
      unavailable: true,
      error: formatFriendlyGeminiError(err, "Semantic document RAG parser is temporarily unavailable."),
    });
  }
});

/* -------------------------------------------------------------------------- */
/*             7 CORE AI WORKSPACES & PROMPT OPTIMIZER ENDPOINTS             */
/* -------------------------------------------------------------------------- */

// 1. Prompt Optimizer Magic Wand
app.post("/api/ai/optimize-prompt", async (req: Request, res: Response) => {
  try {
    const { prompt, domain = "general" } = req.body;
    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ error: "Prompt string is required." });
    }

    const webCtx = await enrichPromptWithLiveWeb(prompt, {
      enableSearch: shouldFetchLiveContextForUtility(prompt, req.body?.enableSearch),
      maxUrls: 2,
    }).catch(() => null);

    const systemPrompt = `You are SARVAGYA AI's master prompt optimization specialist.
Upgrade the following user prompt into an authoritative, hyper-detailed, structured prompt for frontier models.
Domain: ${domain}.
The enhanced prompt must:
- Clarify exact objectives and context.
- Include precise technical constraints and guidelines.
- Specify exact desired tone, formatting, and depth.
- Detail the expected deliverable structure.
Return ONLY the upgraded prompt text. Do not wrap in conversational meta-text or greetings.${webCtx?.securityRule ? `\n\n${webCtx.securityRule}` : ""}`;

    const effectivePrompt =
      webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : prompt;

    const { response } = await generateContentSafe({
      preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
      contents: [
        { role: "user", parts: [{ text: systemPrompt }, { text: `Original prompt:\n"${effectivePrompt}"` }] },
      ],
      config: {
        temperature: 0.4,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const optimizedPrompt = response.text?.trim() || prompt;
    return res.json({
      success: true,
      optimizedPrompt,
      originalPrompt: prompt,
      sources: webCtx?.fetchedSources || [],
      groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
    });
  } catch (err: any) {
    const st = extractErrorHttpStatus(err, 503);
    return res.status(st).json({
      success: false,
      unavailable: true,
      error: formatFriendlyGeminiError(err, "Prompt optimizer is temporarily unavailable. Please retry."),
    });
  }
});

// 1B. Structured JSON Schema Extractor (responseMimeType: "application/json" + responseSchema)
app.post("/api/structured-extract", async (req: Request, res: Response) => {
  try {
    const {
      input = "",
      text = "",
      prompt = "",
      content = "",
      documentText = "",
      schema,
      model = SECONDARY_WORKHORSE_GEMINI_MODEL,
      attachment,
    } = req.body || {};

    const rawTextInput =
      [input, text, prompt, content, documentText].find(
        (v) => typeof v === "string" && v.trim().length > 0
      ) || "";
    const trimmedInput = String(rawTextInput).trim();
    const attachments = attachment ? [attachment] : [];
    if (!trimmedInput && attachments.length === 0) {
      return res.status(400).json({ success: false, error: "Source text or attached document/image is required." });
    }

    const schemaCheck = validateJsonSchemaInput(schema);
    if (!schemaCheck.ok) {
      return res.status(400).json({ success: false, error: schemaCheck.error });
    }

    if (!isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      return res.status(503).json({
        success: false,
        error: "GEMINI_API_KEY is not configured on the server for Structured JSON Extraction.",
      });
    }

    const normalizedSchema = normalizeSchemaForGemini(schemaCheck.schema);
    const webCtx = trimmedInput
      ? await enrichPromptWithLiveWeb(trimmedInput, {
          enableSearch: shouldFetchLiveContextForUtility(trimmedInput, req.body?.enableSearch),
          maxUrls: 2,
        }).catch(() => null)
      : null;

    const extractPromptText =
      (webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : trimmedInput) ||
      "Extract structured data from the attached document/image strictly according to the JSON schema.";

    const { parts, systemSecuritySuffix } = buildMultimodalUserParts(extractPromptText, attachments);

    const { response, modelUsed } = await generateContentSafe({
      preferredModel: resolveGeminiTargetModel(model),
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction:
          "You are a precision Structured Data Extraction Engine. Extract factual fields strictly from the provided source content or attachment and return ONLY valid JSON conforming to the responseSchema. Do not fabricate values that are absent; use empty strings, 0, or empty arrays if missing." +
          (webCtx?.securityRule ? `\n\n${webCtx.securityRule}` : "") +
          systemSecuritySuffix,
        responseMimeType: "application/json",
        responseSchema: normalizedSchema,
        temperature: 0.1,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const rawText = String(response?.text || "").trim();
    if (!rawText) {
      return res.status(502).json({ success: false, error: "Model returned an empty response." });
    }

    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    let parsedData: unknown;
    try {
      parsedData = JSON.parse(cleaned);
    } catch (parseErr: any) {
      return res.status(502).json({
        success: false,
        error: `Model output was not valid JSON: ${parseErr?.message || "parse error"}`,
        rawText,
      });
    }

    return res.json({
      success: true,
      data: parsedData,
      rawJson: JSON.stringify(parsedData, null, 2),
      sources: webCtx?.fetchedSources || [],
      groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      modelUsed,
    });
  } catch (err: any) {
    const st = extractErrorHttpStatus(err, 503);
    return res.status(st).json({
      success: false,
      error: formatFriendlyGeminiError(err, "Structured extraction failed. Please verify your schema and try again."),
    });
  }
});

// 1C. Full Prompt Engineer & Optimizer (Structured Mega-Prompt Architect)
app.post("/api/prompt-optimize", async (req: Request, res: Response) => {
  try {
    const {
      roughIdea = "",
      targetGoal = "general",
      includeConstraints = true,
      includeFewShot = true,
      includeOutputFormat = true,
      model = SECONDARY_WORKHORSE_GEMINI_MODEL,
    } = req.body || {};

    const idea = String(
      roughIdea || req.body?.prompt || req.body?.idea || req.body?.input || req.body?.text || ""
    ).trim();
    if (!idea) {
      return res.status(400).json({ success: false, error: "Enter a rough prompt or task idea to optimize." });
    }

    if (!isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      return res.status(503).json({
        success: false,
        error: "GEMINI_API_KEY is not configured on the server for Prompt Optimization.",
      });
    }

    const webCtx = await enrichPromptWithLiveWeb(idea, {
      enableSearch: shouldFetchLiveContextForUtility(idea, req.body?.enableSearch),
      maxUrls: 2,
    }).catch(() => null);

    const engineeringBrief = [
      `Target Domain / Goal: ${String(targetGoal || "general")}`,
      `Include Constraints Section: ${includeConstraints ? "YES" : "NO"}`,
      `Include Few-Shot Examples: ${includeFewShot ? "YES (provide 2 concise high-signal input/output examples)" : "NO (return empty array)"}`,
      `Include Explicit Output Format Spec: ${includeOutputFormat ? "YES" : "NO"}`,
      webCtx && webCtx.fetchedSources.length > 0
        ? `User Rough Idea + Live Reference Context:\n${webCtx.enrichedPrompt}`
        : `User Rough Idea:\n"${idea}"`,
    ].join("\n\n");

    const { response, modelUsed } = await generateContentSafe({
      preferredModel: resolveGeminiTargetModel(model),
      contents: [{ role: "user", parts: [{ text: engineeringBrief }] }],
      config: {
        systemInstruction:
          "You are a Principal Prompt Architect. Transform rough user ideas into production-grade, unambiguous mega-prompts with clear role framing, actionable constraints, few-shot demonstrations, and explicit output formatting. Return strictly valid JSON matching the schema." +
          (webCtx?.securityRule ? `\n\n${webCtx.securityRule}` : ""),
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            systemRole: { type: Type.STRING, description: "Authoritative role and persona framing" },
            taskObjective: { type: Type.STRING, description: "Crystal-clear step-by-step objective" },
            constraints: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Hard technical, accuracy, and style guardrails",
            },
            fewShotExamples: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  input: { type: Type.STRING },
                  output: { type: Type.STRING },
                },
                required: ["input", "output"],
              },
            },
            outputFormat: { type: Type.STRING, description: "Exact required structure/schema of the final output" },
            assembledMegaPrompt: {
              type: Type.STRING,
              description: "Complete ready-to-paste markdown mega-prompt combining all sections cleanly",
            },
          },
          required: [
            "systemRole",
            "taskObjective",
            "constraints",
            "fewShotExamples",
            "outputFormat",
            "assembledMegaPrompt",
          ],
        },
        temperature: 0.4,
      },
    });

    const rawText = String(response?.text || "").trim()
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const parsed = JSON.parse(rawText);
    return res.json({
      success: true,
      result: parsed,
      sources: webCtx?.fetchedSources || [],
      groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      modelUsed,
    });
  } catch (err: any) {
    const st = extractErrorHttpStatus(err, 503);
    return res.status(st).json({
      success: false,
      error: formatFriendlyGeminiError(err, "Prompt Architect is temporarily unavailable. Please try again."),
    });
  }
});

// 2. Multimodal Vision, Audio & Document Lab Analyzer
app.post("/api/ai/vision-analyze", async (req: Request, res: Response) => {
  try {
    const { imageBase64, audioBase64, fileName, mimeType = "image/png", mode = "detection" } = req.body || {};

    if (!imageBase64 && !audioBase64) {
      return res.status(400).json({ error: "Media data (imageBase64 or audioBase64) is required." });
    }

    const cleanBase64 = String(imageBase64 || audioBase64 || "").replace(/^data:[^;]+;base64,/, "").trim();
    if (!cleanBase64) {
      return res.status(400).json({ error: "Uploaded media data cannot be empty." });
    }
    if (cleanBase64.length > 14 * 1024 * 1024) {
      return res.status(413).json({ error: "Media payload exceeds 10 MB limit." });
    }

    const ooxmlMime = isOoxmlDocumentFile(String(fileName || ""), String(mimeType || ""));
    if (
      !ooxmlMime &&
      (typeof mimeType !== "string" || !/^(image|audio|video)\/|^application\/pdf$/i.test(mimeType.trim()))
    ) {
      return res.status(400).json({
        error: "Unsupported media mimeType. Expected image/*, audio/*, video/*, application/pdf, or DOCX/XLSX/PPTX.",
      });
    }

    let extractedOoxmlDocText: string | null = null;
    if (ooxmlMime) {
      try {
        const buf = Buffer.from(cleanBase64, "base64");
        const parsed = extractOoxmlTextFromBuffer(buf, String(fileName || ""), ooxmlMime);
        extractedOoxmlDocText = wrapUntrustedDocument(
          String(fileName || `document.${parsed.kind}`),
          parsed.text || `[${parsed.kind.toUpperCase()} document contained no readable text]`
        );
      } catch (ooxmlErr: any) {
        return res.status(400).json({
          success: false,
          error: ooxmlErr?.message || "Failed to parse OOXML document.",
        });
      }
    }

    if (mode === "detection") {
      const detectionPrompt = `Detect all prominent objects, persons, items, vehicles, and text regions in this image.
For each detected object, output:
- label: Name of the detected object
- confidence: A decimal between 0.0 and 1.0
- box_2d: Normalized coordinates [ymin, xmin, ymax, xmax] as integers between 0 and 1000.
Return JSON with this exact schema:
{
  "summary": "Brief description of the image content",
  "objects": [
    { "label": "string", "confidence": 0.95, "box_2d": [100, 200, 500, 600] }
  ]
}`;
      const { response } = await generateContentSafe({
        contents: [
          {
            role: "user",
            parts: extractedOoxmlDocText
              ? [{ text: `${extractedOoxmlDocText}\n\n${detectionPrompt}` }]
              : [
                  { inlineData: { data: cleanBase64, mimeType } },
                  { text: detectionPrompt },
                ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = parseSafeJson(response.text, { objects: [], summary: "Detection complete" });
      return res.json({ success: true, mode: "detection", ...parsed });
    } else if (mode === "ocr") {
      const ocrPrompt = `Perform deep OCR and document structure analysis on this image/document.
Extract all visible text, headers, line items, tabular data, dates, and amounts into clean Markdown and structured JSON.
Return JSON:
{
  "title": "Document Title or Type",
  "fullText": "Full extracted markdown text with formatting",
  "entities": { "dates": [], "organizations": [], "monetaryValues": [], "keyTerms": [] },
  "tables": [ { "headers": [], "rows": [[]] } ]
}`;
      const { response } = await generateContentSafe({
        contents: [
          {
            role: "user",
            parts: extractedOoxmlDocText
              ? [{ text: `${extractedOoxmlDocText}\n\nAnalyze the extracted Office document above.\n${ocrPrompt}` }]
              : [
                  { inlineData: { data: cleanBase64, mimeType } },
                  { text: ocrPrompt },
                ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const parsed = parseSafeJson(response.text, { title: "Document", fullText: "" });
      return res.json({ success: true, mode: "ocr", ...parsed });
    } else if (mode === "video_summary") {
      const videoPrompt = `Analyze this video/scene frame sequence. Break down key actions by timestamp, identify scene transitions, subjects, and summarize overall narrative.
Return JSON:
{
  "summary": "Executive overview of the video sequence",
  "timeline": [
    { "time": "00:01", "action": "Scene description", "subjects": ["subject1"] }
  ],
  "keyTakeaways": ["Key insight 1", "Key insight 2"]
}`;
      const { response } = await generateContentSafe({
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { data: cleanBase64, mimeType } },
              { text: videoPrompt },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const parsed = parseSafeJson(response.text, { summary: "Video analyzed", timeline: [] });
      return res.json({ success: true, mode: "video_summary", ...parsed });
    } else if (mode === "audio_transcription") {
      const audioPrompt = `Transcribe this audio recording with high precision.
Break down dialogue into speaker segments with timestamps, identify the primary language, and summarize the discussion.
Return JSON:
{
  "language": "Detected language",
  "fullTranscript": "Full transcription",
  "segments": [
    { "speaker": "Speaker 1", "time": "00:00 - 00:05", "text": "Transcribed speech..." }
  ],
  "summary": "Key discussion summary"
}`;
      const { response } = await generateContentSafe({
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { data: cleanBase64, mimeType } },
              { text: audioPrompt },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const parsed = parseSafeJson(response.text, { fullTranscript: "Audio processed", segments: [] });
      return res.json({ success: true, mode: "audio_transcription", ...parsed });
    } else if (mode === "qa") {
      const userQuestion = String(req.body?.question || req.body?.prompt || "Summarize the key contents of this document clearly.").trim();
      const { response, modelUsed } = await generateContentSafe({
        preferredModel: PRIMARY_GEMINI_MODEL,
        contents: [
          {
            role: "user",
            parts: extractedOoxmlDocText
              ? [{ text: `${extractedOoxmlDocText}\n\nAnswer the following question strictly from the document above. Quote relevant facts accurately.\nQuestion: ${userQuestion}` }]
              : [
                  { inlineData: { data: cleanBase64, mimeType } },
                  { text: `Analyze the attached file (${String(fileName || mimeType)}) carefully and answer the user's question accurately.\nQuestion: ${userQuestion}` },
                ],
          },
        ],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      return res.json({
        success: true,
        mode: "qa",
        answer: String(response.text || "").trim(),
        modelUsed,
        fileName: String(fileName || "document"),
      });
    }

    return res.status(400).json({ error: "Unsupported analysis mode." });
  } catch (err: any) {
    console.debug("[Vision/Audio Analyze notice]:", sanitizeErrorReason(err));
    const st = extractErrorHttpStatus(err, 503);
    return res.status(st).json({
      success: false,
      error: formatFriendlyGeminiError(err, "Failed to analyze media."),
      fallback: true,
    });
  }
});

// 3. Autonomous Agent & Dynamic Tool-Calling Runner
app.post("/api/ai/agent-tools", async (req: Request, res: Response) => {
  try {
    const tool = req.body.tool || req.body.toolName;
    const input =
      req.body.input !== undefined
        ? req.body.input
        : req.body.params !== undefined
        ? req.body.params
        : req.body.toolArgs || req.body.args || req.body;
    if (!tool) {
      return res.status(400).json({ error: "Tool name is required." });
    }

    if (tool === "calculate_math_expression") {
      const expr = String(typeof input === "string" ? input : input?.expression || req.body?.expression || "").trim();
      if (!expr) {
        return res.status(400).json({ success: false, error: "Mathematical expression is required." });
      }
      const webCtx = await enrichPromptWithLiveWeb(expr, {
        enableSearch: shouldFetchLiveContextForUtility(expr, req.body?.enableSearch),
        maxUrls: 2,
      }).catch(() => null);
      const mathPrompt = `You are a mathematical computation and data plotting engine.
Analyze and evaluate this mathematical expression, equation, or function: "${webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : expr}".
Calculate the exact analytical solution or step-by-step resolution.
In addition, generate 12 to 20 representative data points [x, y] to plot on a 2D curve or chart.
Return JSON:
{
  "expression": "${expr}",
  "solution": "Exact analytical answer or evaluation",
  "steps": ["Step 1 explanation", "Step 2 explanation"],
  "dataPoints": [
    { "x": -5, "y": 25, "label": "(-5, 25)" },
    { "x": 0, "y": 0, "label": "(0, 0)" }
  ],
  "domain": "[-10, 10]",
  "formulaType": "Polynomial / Calculus / Trigonometric / Statistical"
}`;
      const { response } = await generateContentSafe({
        preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
        contents: mathPrompt,
        config: {
          responseMimeType: "application/json",
          ...(webCtx?.securityRule ? { systemInstruction: webCtx.securityRule } : {}),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const parsed = parseSafeJson(response.text, { solution: "Evaluated", dataPoints: [] });
      return res.json({
        success: true,
        tool: "calculate_math_expression",
        ...parsed,
        sources: webCtx?.fetchedSources || [],
        groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      });
    } else if (tool === "create_kanban_tasks") {
      const projectGoal = String(typeof input === "string" ? input : input?.goal || input?.topic || req.body?.goal || "").trim();
      if (!projectGoal) {
        return res.status(400).json({ success: false, error: "Project goal is required." });
      }
      const webCtx = await enrichPromptWithLiveWeb(projectGoal, {
        enableSearch: shouldFetchLiveContextForUtility(projectGoal, req.body?.enableSearch),
        maxUrls: 2,
      }).catch(() => null);
      const kanbanPrompt = `You are an autonomous Agile project manager and task decomposition agent.
Decompose the following project goal into a structured Kanban project board with 6 to 12 realistic tasks:
"${webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : projectGoal}"
Each task must have:
- id: unique string (e.g. "task-1")
- title: concise action title
- description: clear acceptance criteria
- status: "todo" | "in_progress" | "done"
- priority: "low" | "medium" | "high" | "urgent"
- assignee: realistic role or name (e.g. "Lead Engineer", "UI Designer", "Security Auditor")
- dueDate: realistic relative date string (e.g. "Day 2", "Week 1", "2026-11-10")
Return JSON:
{
  "projectTitle": "Project name",
  "totalTasks": 6,
  "tasks": [
    { "id": "task-1", "title": "Setup repository", "description": "Configure TypeScript and Tailwind", "status": "done", "priority": "high", "assignee": "DevOps", "dueDate": "Day 1" }
  ]
}`;
      const { response } = await generateContentSafe({
        preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
        contents: kanbanPrompt,
        config: {
          responseMimeType: "application/json",
          ...(webCtx?.securityRule ? { systemInstruction: webCtx.securityRule } : {}),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const parsed = parseSafeJson(response.text, { tasks: [] });
      return res.json({
        success: true,
        tool: "create_kanban_tasks",
        ...parsed,
        sources: webCtx?.fetchedSources || [],
        groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      });
    } else if (tool === "generate_data_table") {
      const rawText = String(typeof input === "string" ? input : input?.data || input?.topic || req.body?.data || req.body?.topic || "").trim();
      if (!rawText) {
        return res.status(400).json({ success: false, error: "Table topic or unstructured data is required." });
      }
      const webCtx = await enrichPromptWithLiveWeb(rawText, {
        enableSearch: shouldFetchLiveContextForUtility(rawText, req.body?.enableSearch),
        maxUrls: 2,
      }).catch(() => null);
      const tablePrompt = `Convert the following unstructured data or request into a strict tabular schema:
"${webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : rawText}"
Return JSON:
{
  "tableName": "Table title",
  "columns": ["Col1", "Col2", "Col3"],
  "rows": [
    { "Col1": "Val1", "Col2": "Val2", "Col3": "Val3" }
  ],
  "csvString": "Col1,Col2,Col3\\nVal1,Val2,Val3"
}`;
      const { response } = await generateContentSafe({
        preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
        contents: tablePrompt,
        config: {
          responseMimeType: "application/json",
          ...(webCtx?.securityRule ? { systemInstruction: webCtx.securityRule } : {}),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const parsed = parseSafeJson(response.text, { columns: [], rows: [] });
      return res.json({
        success: true,
        tool: "generate_data_table",
        ...parsed,
        sources: webCtx?.fetchedSources || [],
        groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      });
    } else if (tool === "custom_schema_extract") {
      const { text, schemaFields } = input || {};
      if (!String(text || "").trim()) {
        return res.status(400).json({ success: false, error: "Input text is required for extraction." });
      }
      const webCtx = await enrichPromptWithLiveWeb(String(text), {
        enableSearch: shouldFetchLiveContextForUtility(String(text), req.body?.enableSearch),
        maxUrls: 2,
      }).catch(() => null);
      const schemaPrompt = `Extract information from the provided text according to these schema fields: ${JSON.stringify(schemaFields)}:
Text:
"""${webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : text}"""
Return JSON matching the schema fields requested.`;
      const { response } = await generateContentSafe({
        preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
        contents: schemaPrompt,
        config: {
          responseMimeType: "application/json",
          ...(webCtx?.securityRule ? { systemInstruction: webCtx.securityRule } : {}),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const parsed = parseSafeJson(response.text, {});
      return res.json({
        success: true,
        tool: "custom_schema_extract",
        data: parsed,
        sources: webCtx?.fetchedSources || [],
        groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      });
    }

    return res.status(400).json({ error: "Unknown tool name." });
  } catch (err: any) {
    console.debug("[Agent Tool error]:", sanitizeErrorReason(err));
    const st = extractErrorHttpStatus(err, 503);
    return res.status(st).json({
      success: false,
      error: formatFriendlyGeminiError(err, "Agent tool execution failed on the AI backend. Please retry."),
    });
  }
});

// 4. Live Code & App Studio (Vibe-Coding Real Engine)
const handleCodeStudio = async (req: Request, res: Response) => {
  try {
    const { prompt, language } = req.body || {};
    if (!prompt) {
      return res.status(400).json({ error: "Prompt is required." });
    }

    const reqLang = typeof language === "string" ? language.trim() : "";
    const isSpecificNonHtmlLanguage =
      Boolean(reqLang) && !["html", "web", "html5", "single-file-html"].includes(reqLang.toLowerCase());

    const webCtx = await enrichPromptWithLiveWeb(String(prompt), {
      enableSearch: shouldFetchLiveContextForUtility(String(prompt), req.body?.enableSearch),
      maxUrls: 2,
    }).catch(() => null);
    const enrichedRequest = webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : prompt;

    const codePrompt = isSpecificNonHtmlLanguage
      ? `You are SARVAGYA's master Code Studio Generator.
Write clean, production-ready, well-structured ${reqLang} code implementing: "${enrichedRequest}".
Requirements:
1. Return complete, idiomatic ${reqLang} code with clear types/docstrings and zero placeholder stubs.
2. Return ONLY raw ${reqLang} code without markdown \`\`\` code fences.`
      : `You are SARVAGYA's master Vibe-Coding and Live App Studio Generator.
Generate a complete, self-contained, gorgeous single-file HTML application including Tailwind CSS CDN and interactive JavaScript.
Request: "${enrichedRequest}"

Requirements:
1. Include <!DOCTYPE html>, <html lang="en">, <head> with <script src="https://cdn.tailwindcss.com"></script> and modern styling.
2. Build a dark-mode, responsive, interactive UI (e.g. interactive mini game, scientific calculator, financial visualizer, productivity tool).
3. The JavaScript inside <script> MUST be completely functional, bug-free, and respond to clicks, sliders, or inputs.
4. Return ONLY the raw HTML code starting with <!DOCTYPE html> and ending with </html>. Do not wrap in markdown \`\`\` blocks.`;

    const { response } = await generateContentSafe({
      preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
      contents: codePrompt,
      config: {
        ...(webCtx?.securityRule ? { systemInstruction: webCtx.securityRule } : {}),
        temperature: 0.5,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    let code = (response.text || "").trim();
    const fenceMatch = code.match(/^```[a-zA-Z0-9_-]*\s*([\s\S]*?)```$/);
    if (fenceMatch) {
      code = fenceMatch[1].trim();
    }

    return res.json({
      success: true,
      code,
      language: isSpecificNonHtmlLanguage ? reqLang : "html",
      title: String(prompt).slice(0, 40),
      sources: webCtx?.fetchedSources || [],
      groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    console.debug("[Code Studio unavailable]:", sanitizeErrorReason(err));
    const st = extractErrorHttpStatus(err, 503);
    return res.status(st).json({
      success: false,
      unavailable: true,
      error: formatFriendlyGeminiError(err, "Live code generation models are temporarily unavailable. Please retry."),
      timestamp: new Date().toISOString(),
    });
  }
};

app.post("/api/ai/code-studio", handleCodeStudio);
app.post("/api/ai/code-sandbox", handleCodeStudio);

// 5. Speech Synthesis & 70+ Multilingual Neural Translator
app.post("/api/ai/translate", async (req: Request, res: Response) => {
  try {
    const { text, targetLanguage = "Hindi", sourceLanguage = "Auto-detect" } = req.body || {};
    const trimmedText = String(text || "").trim();
    if (!trimmedText) {
      return res.status(400).json({ error: "Text to translate is required." });
    }

    const transPrompt = `Translate the following text accurately and naturally from ${sourceLanguage} to ${targetLanguage}:
"${trimmedText}"`;

    const translateSchema = {
      type: Type.OBJECT,
      properties: {
        translatedText: { type: Type.STRING },
        phoneticPronunciation: { type: Type.STRING },
        culturalNuanceNotes: { type: Type.STRING },
        detectedLanguage: { type: Type.STRING },
      },
      required: ["translatedText", "phoneticPronunciation", "culturalNuanceNotes", "detectedLanguage"],
    };

    const modelsToTry = prioritizeHealthyModels([
      ...LIVE_FLASH_LITE_POOL,
      SECONDARY_WORKHORSE_GEMINI_MODEL,
      PRIMARY_GEMINI_MODEL,
      "gemini-3.5-flash",
    ]);
    const hasHealthyTranslateModel = modelsToTry.some((m) => !isModelRateLimited(m));
    let lastTranslateErr: any = null;
    for (let idx = 0; idx < modelsToTry.length; idx++) {
      const mdl = modelsToTry[idx];
      if (modelsToTry.length > 1 && hasHealthyTranslateModel && isModelRateLimited(mdl)) continue;
      try {
        const transConfig = sanitizeGenerateConfig(mdl, {
          responseMimeType: "application/json",
          responseSchema: translateSchema,
          systemInstruction:
            "You are a neural translation and linguistic cultural nuance expert. Return valid JSON matching the schema.",
          temperature: 0.2,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        });
        const response: any = await withTimeout(
          ai.models.generateContent({
            model: mdl,
            contents: transPrompt,
            config: transConfig,
          }),
          idx < modelsToTry.length - 1 ? 7_500 : 10_000,
          "TRANSLATE_TIMEOUT"
        );

        const parsed = parseSafeJson(response.text, {
          translatedText: "",
          phoneticPronunciation: "",
          culturalNuanceNotes: "",
          detectedLanguage: sourceLanguage,
        });
        if (parsed.translatedText) {
          recordLiveModelSuccess(mdl);
          return res.json({ success: true, ...parsed, targetLanguage, modelUsed: mdl });
        }
      } catch (modelErr: any) {
        lastTranslateErr = modelErr;
        if (shouldCooldownModel(modelErr)) {
          markModelRateLimited(mdl, getEffectiveCooldownDurationMs(modelErr, mdl), modelErr);
        }
        recordLiveModelFailure(mdl);
        console.debug(`[Translate] ${mdl} shifted (${sanitizeErrorReason(modelErr)})`);
      }
    }

    return res.status(extractErrorHttpStatus(lastTranslateErr, 503)).json({
      success: false,
      requiresPaidKey: isQuotaOrRateLimitError(lastTranslateErr),
      error: formatFriendlyGeminiError(
        lastTranslateErr,
        `Live neural translation to ${targetLanguage} is temporarily unavailable. Please retry.`
      ),
    });
  } catch (err: any) {
    const st = extractErrorHttpStatus(err, 503);
    return res.status(st).json({
      success: false,
      error: formatFriendlyGeminiError(err, "Translation request failed."),
    });
  }
});

// 10. System Insight Snapshot (Auth Required, Per-User Isolated)
app.post("/api/user-insight-snapshot", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userStore = getSystemStateStoreForUser(req.authUser!.uid);
  const profile = userStore.getProfile();
  const [openaiOk, anthropicOk, deepseekOk] = await Promise.all([
    astraProvider.isAvailable(),
    claudeProvider.isAvailable(),
    deepseekProvider.isAvailable(),
  ]);
  const configuredProviders = [
    isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini"),
    openaiOk,
    anthropicOk,
    deepseekOk,
  ].filter(Boolean).length;

  return res.json({
    learningStyle: profile.learningStyle,
    pacing: profile.pacing,
    interactionCount: profile.interactionCount,
    configuredProvidersCount: configuredProviders,
    enabledPluginsCount: userStore.listPlugins().filter((p) => p.enabled).length,
    uptimeSeconds: Math.floor(process.uptime()),
    persistenceStore: "disk_atomic_json",
    timestamp: new Date().toISOString(),
  });
});

// 11. Persistent User Profile, Settings, Plugins & Personal Memories Endpoints (Auth Required, Per-User Isolated)
app.get("/api/user/profile", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  return res.json(getSystemStateStoreForUser(req.authUser!.uid).getProfile());
});

app.post("/api/user/profile", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const updated = getSystemStateStoreForUser(req.authUser!.uid).updateProfile(req.body);
  return res.json({ success: true, profile: updated });
});

app.post("/api/user/settings", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const updated = getSystemStateStoreForUser(req.authUser!.uid).updateProfile(req.body);
  return res.json({ success: true, settings: updated });
});

app.get("/api/user/preferences", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const preferences = getSystemStateStoreForUser(req.authUser!.uid).getDashboardPreferences();
  return res.json({ success: true, preferences });
});

app.put("/api/user/preferences", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const preferences = getSystemStateStoreForUser(req.authUser!.uid).updateDashboardPreferences(body);
  return res.json({ success: true, preferences });
});

app.get("/api/plugins", (req: AuthenticatedRequest, res: Response) => {
  const store = req.authUser ? getSystemStateStoreForUser(req.authUser.uid) : systemStateStore;
  const storedPlugins = store.listPlugins();
  const plugins = !req.authUser && storedPlugins.length === 0 ? createDefaultPlugins() : storedPlugins;
  return res.json({
    success: true,
    syncedScope: req.authUser ? "user" : "catalog",
    plugins,
  });
});

app.post("/api/plugins", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { name, description, category, systemPromptModifier, author } = req.body || {};
  if (typeof name !== "string" || !name.trim() || typeof systemPromptModifier !== "string" || !systemPromptModifier.trim()) {
    return res.status(400).json({ success: false, error: "Plugin name and systemPromptModifier are required." });
  }
  const store = getSystemStateStoreForUser(req.authUser!.uid);
  const plugin = store.createPlugin({ name, description, category, systemPromptModifier, author });
  return res.status(201).json({ success: true, plugin, plugins: store.listPlugins() });
});

app.patch("/api/plugins/:id", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getSystemStateStoreForUser(req.authUser!.uid);
  const updated = store.updatePlugin(req.params.id, req.body || {});
  if (!updated) {
    return res.status(404).json({ success: false, error: "Plugin not found." });
  }
  return res.json({ success: true, plugin: updated, plugins: store.listPlugins() });
});

app.delete("/api/plugins/:id", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getSystemStateStoreForUser(req.authUser!.uid);
  const removed = store.deletePlugin(req.params.id);
  if (!removed) {
    return res.status(404).json({ success: false, error: "Plugin not found." });
  }
  return res.json({ success: true, plugins: store.listPlugins() });
});

app.get("/api/memories", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  return res.json({ success: true, memories: getSystemStateStoreForUser(req.authUser!.uid).listMemories() });
});

app.post("/api/memories", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { category, fact } = req.body || {};
  if (typeof fact !== "string" || !fact.trim()) {
    return res.status(400).json({ success: false, error: "Memory fact is required." });
  }
  const store = getSystemStateStoreForUser(req.authUser!.uid);
  const memory = store.addMemory({ category, fact });
  return res.status(201).json({ success: true, memory, memories: store.listMemories() });
});

app.delete("/api/memories/:id", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getSystemStateStoreForUser(req.authUser!.uid);
  const removed = store.deleteMemory(req.params.id);
  if (!removed) {
    return res.status(404).json({ success: false, error: "Memory not found." });
  }
  return res.json({ success: true, memories: store.listMemories() });
});

// 12. Stock Market Live Analysis & News (Google Search Grounded + Live Yahoo Quote & OHLC)
app.post("/api/stock-analysis", async (req: Request, res: Response) => {
  const rawTicker = String(req.body?.ticker || req.body?.symbol || "").trim().toUpperCase();
  if (!rawTicker) {
    return res.status(400).json({ success: false, error: "Stock ticker symbol is required." });
  }
  const ticker = rawTicker;

  const formatQuotePrice = (val: number | null, currency: string): string => {
    if (val === null || !Number.isFinite(val)) return "Unavailable";
    const symMap: Record<string, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£", JPY: "¥" };
    return `${symMap[currency] || `${currency} `}${val.toFixed(2)}`;
  };

  const fetchOhlcHistory = async (sym: string) => {
    try {
      const ohlcv = await getLiveStockOHLCV(sym);
      const candles = Array.isArray(ohlcv?.candles) ? ohlcv.candles : [];
      return candles.slice(-15).map((c) => ({
        label: new Date(c.time * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        value: c.close,
      }));
    } catch {
      return [];
    }
  };

  const [quote, history] = await Promise.all([
    getLiveStockQuote(ticker).catch(() => null),
    fetchOhlcHistory(ticker),
  ]);

  const quotePriceText = quote ? formatQuotePrice(quote.price, quote.currency) : "Unavailable";
  const quoteRangeText =
    quote && quote.dayLow !== null && quote.dayHigh !== null
      ? `${formatQuotePrice(quote.dayLow, quote.currency)} - ${formatQuotePrice(quote.dayHigh, quote.currency)}`
      : "Unavailable";

  try {
    const grounded = await executeGroundedQuery({
      prompt: `Perform a financial and technical analysis of stock ticker "${ticker}".${quote ? `\nObserved live quote: ${quotePriceText} ${quote.currency} (${quote.changePercent >= 0 ? "+" : ""}${quote.changePercent.toFixed(2)}%), range ${quoteRangeText} on ${quote.exchangeName}.` : ""}
Include:
1. Current market price, daily move, and valuation context.
2. Key business catalysts and recent news headlines.
3. Support and resistance levels.
4. Summary sentiment (Bullish / Neutral / Bearish).`,
      preferredModel: PRIMARY_GEMINI_MODEL,
      searchQueries: [`${ticker} stock news`, `${ticker} earnings`],
    });

    return res.json({
      ticker,
      quote,
      history,
      freshness: quote?.freshness || (history.length > 0 ? "LIVE_PROVIDER_DATA" : "UNAVAILABLE"),
      exchangeDataDelayedBy: quote?.exchangeDataDelayedBy ?? null,
      marketState: quote?.marketState ?? null,
      analysis: grounded.reply,
      sources: grounded.sources || [],
      timestamp: new Date().toISOString(),
    });
  } catch {
    const priceStr = quote
      ? `${quotePriceText} ${quote.currency} (${quote.changePercent >= 0 ? "+" : ""}${quote.changePercent.toFixed(2)}%)`
      : "Live quote temporarily unavailable";
    return res.json({
      ticker,
      quote,
      history,
      freshness: quote?.freshness || "UNAVAILABLE",
      exchangeDataDelayedBy: quote?.exchangeDataDelayedBy ?? null,
      marketState: quote?.marketState ?? null,
      analysis: `### ${ticker} Market Snapshot\n\n1. **Live Quote Telemetry:**\n   - Current Price: **${priceStr}**\n   - Daily Trading Range: **${quoteRangeText}**\n   - Exchange: **${quote?.exchangeName || "Global Markets"}**\n   - Timestamp: ${new Date().toISOString()}\n\n2. **OHLC Trend:**\n   - ${history.length} recent daily trading sessions retrieved.`,
      sources: [
        { title: `${ticker} Live Telemetry - Yahoo Finance`, uri: `https://finance.yahoo.com/quote/${ticker}` },
        { title: `${ticker} - Google Finance`, uri: `https://www.google.com/finance/quote/${ticker}` },
      ],
      timestamp: new Date().toISOString(),
    });
  }
});

// 13. BuyHatke Deal & Coupon Scout (Google Search Grounded)
app.post("/api/deal-search", async (req: Request, res: Response) => {
  const query = String(req.body?.query || req.body?.q || "laptops discount coupons").trim() || "laptops discount coupons";
  try {
    const [grounded, rssDeals] = await Promise.all([
      executeGroundedQuery({
        prompt: `Search for real, currently active promotions, retail pricing, bank offers, seasonal sales, and verified discount listings for "${query}".
Do not invent placeholder promo codes. If no guaranteed public coupon code is verified, state "Check live merchant checkout offer" and list current pricing and official retailer options instead.
Format the response clearly with:
- Store / Merchant Name & Listed Price Range
- Discount Percentage, Cashback, or Bank Card Offer
- Verified Promo Code (only if explicitly verified in search results)
- Terms or Validity Note
- Official cited shopping link`,
        preferredModel: PRIMARY_GEMINI_MODEL,
        searchQueries: [query, `${query} price offers deals`],
      }),
      fetchGoogleNewsRss(`${query} price discount deal`).catch(() => ({ headlines: [], sources: [] })),
    ]);

    const combinedSources = mergeUniqueSources(grounded.sources || [], rssDeals.sources || [], [
      { title: `Google Shopping: ${query}`, uri: "https://www.google.com/search?tbm=shop&q=" + encodeURIComponent(query) },
    ]);

    if (!grounded.reply || grounded.executionMode === "live_feed_direct_synthesis") {
      return res.json({
        query,
        results: `### Live Deal Search Guidance: ${query}\n\nInspect verified active checkout discounts, bank card offers, and merchant prices via the live links below:\n\n${rssDeals.headlines.slice(0, 4).map((h) => `- ${h}`).join("\n") || "- **Google Shopping Live Comparison:** Inspect real-time prices across authorized merchants.\n- **Official Storefronts:** Check card instant discounts, exchange bonuses, and education store pricing directly at checkout."}`,
        sources: combinedSources,
        fallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    return res.json({
      query,
      results: grounded.reply,
      sources: combinedSources,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    console.debug(`[Deal Search] Fallback (${sanitizeErrorReason(err)})`);
    return res.json({
      query,
      results: `### Live Deal Search Guidance: ${query}\n\nUse the official merchant comparison links below to inspect verified active checkout discounts and bank offers without synthetic coupon codes:\n\n- **Official Google Shopping Comparison:** Compare live prices across verified retailers.\n- **Merchant Checkout Offers:** Check bank card instant discounts and student/education store pricing directly at checkout.`,
      sources: [
        { title: `Google Shopping: ${query}`, uri: "https://www.google.com/search?tbm=shop&q=" + encodeURIComponent(query) },
        { title: `Search Offers: ${query}`, uri: "https://www.google.com/search?q=" + encodeURIComponent(`${query} official deals discounts`) },
      ],
      fallback: true,
      timestamp: new Date().toISOString(),
    });
  }
});

// 14. Bioscience & Chemical Intelligence (AlphaFold / PubChem / NCBI PubMed live grounding)
app.post("/api/science/query", async (req: Request, res: Response) => {
  const rawInput = req.body?.identifier || req.body?.query || "TP53";
  const identifier = String(rawInput).trim() || "TP53";
  const explicitType = req.body?.type ? String(req.body.type).trim() : "";
  const isProteinAcc = /^[OPQ][0-9][A-Z0-9]{3}[0-9]$|^[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2}$/i.test(identifier);
  const isKnownChem = /^(aspirin|caffeine|glucose|ibuprofen|ethanol|methane|benzene|dopamine|serotonin|imatinib|paracetamol|metformin|penicillin)/i.test(identifier);
  const looksLikeGene = explicitType === "protein" || isProteinAcc || (!explicitType && !isKnownChem && /^[A-Z0-9-]{2,12}$/i.test(identifier) && /[A-Z]/.test(identifier));
  const type = String(explicitType || (isKnownChem ? "chemical" : looksLikeGene ? "protein" : "biomedical_research")).trim();
  let externalData: any = null;
  let extraSources: Array<{ title: string; uri: string }> = [];

  try {
    // Run authoritative external lookups in parallel under tight timeouts (~2.5-3.5s max)
    if (type === "protein" || looksLikeGene) {
      let acc = isProteinAcc ? identifier.toUpperCase() : "";
      let uniprotMeta: any = null;
      const fallbackAccMap: Record<string, string> = {
        TP53: "P04637",
        BRCA1: "P38398",
        EGFR: "P00533",
        PCSK9: "Q8NBP7",
      };
      const speculativeAcc = acc || fallbackAccMap[identifier.toUpperCase()] || "";

      const uniprotPromise = !acc
        ? (async () => {
            try {
              const uniQuery = encodeURIComponent(`(gene_exact:${identifier}) AND (reviewed:true) AND (organism_id:9606)`);
              const uniRes = await fetch(
                `https://rest.uniprot.org/uniprotkb/search?query=${uniQuery}&format=json&size=1&fields=accession,id,gene_names,protein_name,organism_name,length`,
                { signal: AbortSignal.timeout(2200), headers: { Accept: "application/json" } }
              );
              const uniJson: any = uniRes.ok ? await uniRes.json() : null;
              return uniJson?.results?.[0] || null;
            } catch {
              return null;
            }
          })()
        : Promise.resolve(null);

      const alphaFoldSpecPromise = speculativeAcc
        ? fetch(`https://alphafold.ebi.ac.uk/api/prediction/${encodeURIComponent(speculativeAcc)}`, {
            signal: AbortSignal.timeout(2200),
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null);

      const pubmedPromise = fetchPubMedSummary(identifier).catch(() => ({ articles: [], sources: [] }));

      const [uniHit, afSpecData, pubmedData] = await Promise.all([
        uniprotPromise,
        alphaFoldSpecPromise,
        pubmedPromise,
      ]);

      if (uniHit?.primaryAccession) {
        acc = String(uniHit.primaryAccession);
        uniprotMeta = {
          uniprotId: uniHit.uniProtkbId,
          proteinName:
            uniHit.proteinDescription?.recommendedName?.fullName?.value ||
            uniHit.proteinDescription?.submissionNames?.[0]?.fullName?.value,
          organism: uniHit.organism?.scientificName,
          sequenceLength: uniHit.sequence?.length,
        };
        extraSources.push({
          title: `UniProtKB ${acc} (${identifier})`,
          uri: `https://www.uniprot.org/uniprotkb/${acc}`,
        });
      } else if (!acc) {
        acc = fallbackAccMap[identifier.toUpperCase()] || identifier;
      }

      let afData = acc === speculativeAcc ? afSpecData : null;
      if (!afData && acc && acc !== speculativeAcc) {
        try {
          const afRes = await fetch(`https://alphafold.ebi.ac.uk/api/prediction/${encodeURIComponent(acc)}`, {
            signal: AbortSignal.timeout(2000),
          });
          if (afRes.ok) afData = await afRes.json();
        } catch {
          afData = null;
        }
      }

      if (Array.isArray(afData) && afData.length > 0) {
        externalData = {
          source: uniprotMeta ? "UniProtKB + AlphaFold DB" : "AlphaFold DB",
          uniprotAccession: acc,
          gene: identifier,
          ...(uniprotMeta || {}),
          cifUrl: afData[0].cifUrl,
          pdbUrl: afData[0].pdbUrl,
          paeDocUrl: afData[0].paeDocUrl,
          globalMetricValue: afData[0].globalMetricValue ?? null,
          latestVersion: afData[0].latestVersion,
        };
        extraSources.push({
          title: `AlphaFold DB ${acc}`,
          uri: `https://alphafold.ebi.ac.uk/entry/${acc}`,
        });
      } else if (uniprotMeta) {
        externalData = {
          source: "UniProtKB",
          uniprotAccession: acc,
          gene: identifier,
          ...uniprotMeta,
        };
      }

      if (pubmedData.articles.length > 0) {
        extraSources.push(...pubmedData.sources);
        if (externalData) {
          externalData.recentPubMed = pubmedData.articles.slice(0, 3);
        } else {
          externalData = {
            source: "NCBI PubMed E-Utilities",
            query: identifier,
            articleCount: pubmedData.articles.length,
            articles: pubmedData.articles,
          };
        }
      }
    } else if (type === "chemical") {
      const [pcResult, pubmedData] = await Promise.all([
        fetch(
          `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(identifier)}/property/MolecularFormula,MolecularWeight,CanonicalSMILES,IUPACName/JSON`,
          { signal: AbortSignal.timeout(2500) }
        )
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetchPubMedSummary(identifier).catch(() => ({ articles: [], sources: [] })),
      ]);
      const props = pcResult?.PropertyTable?.Properties?.[0];
      if (props) {
        externalData = {
          source: "PubChem",
          compound: identifier,
          formula: props.MolecularFormula,
          weight: props.MolecularWeight,
          smiles: props.CanonicalSMILES,
          iupac: props.IUPACName,
          cid: props.CID,
        };
        extraSources.push({
          title: `PubChem CID ${props.CID} (${identifier})`,
          uri: `https://pubchem.ncbi.nlm.nih.gov/compound/${props.CID}`,
        });
      }
      if (pubmedData.articles.length > 0) {
        extraSources.push(...pubmedData.sources);
      }
    }

    if (!externalData) {
      const pubmed = await fetchPubMedSummary(identifier);
      if (pubmed.articles.length > 0) {
        externalData = {
          source: "NCBI PubMed E-Utilities",
          query: identifier,
          articleCount: pubmed.articles.length,
          articles: pubmed.articles,
        };
        extraSources = pubmed.sources;
      }
    }

    const prompt = `${identifier} (${type})
Reference Data: ${JSON.stringify(externalData || "None").slice(0, 2200)}`;
    const scienceSystem = `You are a biomedical and scientific intelligence engine. Analyze "${identifier}" (${type}) covering:
1. Overview, Biological Role & Mechanism of Action.
2. Structural Characteristics (AlphaFold pLDDT confidence, Molecular Formula, Domains, or Clinical Trial Milestones).
3. Clinical, Disease & Research relevance.
4. Direct scientific provenance citations (UniProt, RCSB PDB, AlphaFold DB, PubChem, PubMed).`;

    let responseText = "";
    let groundedSources: Array<{ title: string; uri: string }> = [];
    try {
      const grounded = await executeGroundedQuery({
        prompt,
        preferredModel: PRIMARY_GEMINI_MODEL,
        systemInstruction: scienceSystem,
        searchQueries: [identifier],
        enableNativeSearch: !externalData,
      });
      responseText = grounded.reply;
      groundedSources = grounded.sources || [];
    } catch {
      responseText = "";
    }

    // If response hits generic fallback or is empty, enrich live from Wikipedia REST summary
    if (!responseText || responseText.includes("### SARVAGYA Intelligence Analysis")) {
      try {
        const wikiRes = await fetch(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(identifier)}`,
          { signal: AbortSignal.timeout(3000) }
        );
        if (wikiRes.ok) {
          const wikiData: any = await wikiRes.json();
          if (wikiData?.extract) {
            responseText = `### ${wikiData.title || identifier}\n\n${wikiData.extract}\n\n${
              externalData
                ? `#### Structural & Molecular Telemetry (${externalData.source})\n\`\`\`json\n${JSON.stringify(
                    externalData,
                    null,
                    2
                  )}\n\`\`\`\n`
                : ""
            }\n*Source: Wikipedia Scientific Summary${externalData ? ` & ${externalData.source}` : ""}*`;
          }
        }
      } catch {
        // Ignore live wiki fallback error
      }
    }

    if (!responseText && externalData) {
      responseText = `### ${identifier}\n\nDirect live narrative generation was unavailable, so verified telemetry was retrieved directly from **${externalData.source}**:\n\n\`\`\`json\n${JSON.stringify(
        externalData,
        null,
        2
      )}\n\`\`\``;
    }

    if (!responseText && !externalData) {
      return res.status(503).json({
        success: false,
        unavailable: true,
        identifier,
        type,
        externalData: null,
        analysis: `Unable to retrieve live scientific records for "${identifier}" from AlphaFold, PubChem, NCBI PubMed, Wikipedia, or Gemini at this moment.`,
        sources: extraSources,
        timestamp: new Date().toISOString(),
      });
    }

    return res.json({
      success: true,
      identifier,
      type,
      externalData,
      analysis: responseText,
      sources: mergeUniqueSources(extraSources, groundedSources),
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(503).json({
      success: false,
      unavailable: true,
      identifier,
      type,
      externalData,
      analysis: err?.message || `Live scientific query for "${identifier}" failed.`,
      sources: extraSources,
      timestamp: new Date().toISOString(),
    });
  }
});

// 14B. Live PubChem + Google Search Chemical Reaction & Thermodynamics Analyzer
app.post("/api/science/reaction", async (req: Request, res: Response) => {
  const reactant1 = String(req.body?.reactant1 || "").trim();
  const reactant2 = String(req.body?.reactant2 || "").trim();
  const condition = String(req.body?.condition || "Standard Laboratory STP (298.15 K, 1 atm)").trim();

  if (!reactant1 || !reactant2) {
    return res.status(400).json({ success: false, error: "Both reactant1 and reactant2 are required." });
  }

  const normalizeChemicalLookup = (raw: string): string => {
    const cleaned = raw.replace(/\s*\([^)]*\)/g, "").trim();
    const map: Record<string, string> = {
      H2: "hydrogen",
      O2: "oxygen",
      N2: "nitrogen",
      CL2: "chlorine",
      NA: "sodium",
      CH4: "methane",
      H2O: "water",
      CO2: "carbon dioxide",
      NH3: "ammonia",
      HCL: "hydrochloric acid",
      NAOH: "sodium hydroxide",
      FE: "iron",
      CUSO4: "copper sulfate",
    };
    return map[cleaned.toUpperCase()] || map[raw.toUpperCase()] || cleaned || raw;
  };

  const fetchPubChemProp = async (rawName: string) => {
    const queryName = normalizeChemicalLookup(rawName);
    try {
      const pcRes = await fetch(
        `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(queryName)}/property/MolecularFormula,MolecularWeight,CanonicalSMILES,IUPACName/JSON`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (!pcRes.ok) return null;
      const pcData: any = await pcRes.json();
      const props = pcData?.PropertyTable?.Properties?.[0];
      if (!props) return null;
      return {
        input: rawName,
        cid: props.CID,
        formula: props.MolecularFormula,
        molecularWeight: props.MolecularWeight,
        smiles: props.CanonicalSMILES,
        iupacName: props.IUPACName,
        pubchemUrl: `https://pubchem.ncbi.nlm.nih.gov/compound/${props.CID}`,
      };
    } catch {
      return null;
    }
  };

  const [r1Data, r2Data] = await Promise.all([fetchPubChemProp(reactant1), fetchPubChemProp(reactant2)]);
  const pubchemSources: Array<{ title: string; uri: string }> = [];
  if (r1Data) pubchemSources.push({ title: `PubChem CID ${r1Data.cid}: ${reactant1}`, uri: r1Data.pubchemUrl });
  if (r2Data) pubchemSources.push({ title: `PubChem CID ${r2Data.cid}: ${reactant2}`, uri: r2Data.pubchemUrl });

  try {
    const grounded = await executeGroundedQuery({
      prompt: `Perform a NIST Chemistry WebBook and PubChem grounded stoichiometric & thermodynamic analysis for the reaction between "${reactant1}" and "${reactant2}" under "${condition}".
Observed PubChem Telemetry:
- Reactant 1 (${reactant1}): ${r1Data ? `${r1Data.iupacName} (Formula: ${r1Data.formula}, MW: ${r1Data.molecularWeight} g/mol, CID: ${r1Data.cid})` : "Lookup live via Google Search"}
- Reactant 2 (${reactant2}): ${r2Data ? `${r2Data.iupacName} (Formula: ${r2Data.formula}, MW: ${r2Data.molecularWeight} g/mol, CID: ${r2Data.cid})` : "Lookup live via Google Search"}

Return a clear markdown report containing:
1. Balanced Chemical Equation (or state honestly if non-reactive under these conditions and specify required catalyst/activation energy).
2. Primary Product(s) & State of Matter.
3. Standard Enthalpy Change (ΔH° in kJ/mol) and spontaneity/activation profile.
4. Safety hazards & verified NIST / PubChem / academic references.
Format all chemical formulas, symbols, and equations in clean plain Unicode text (e.g., H₂, O₂, H₂O, ΔH°, →, ×) with standard Markdown ONLY — do NOT use raw LaTeX $...$ delimiters or backslash commands like \\rightarrow or \\text.`,
      preferredModel: PRIMARY_GEMINI_MODEL,
      searchQueries: [
        `${reactant1} and ${reactant2} chemical reaction equation enthalpy NIST`,
        `${reactant1} ${reactant2} reaction stoichiometry PubChem`,
      ],
    });

    return res.json({
      success: true,
      reactant1,
      reactant2,
      condition,
      reactantData: { reactant1: r1Data, reactant2: r2Data },
      reactionAnalysis: grounded.reply,
      sources: mergeUniqueSources(pubchemSources, grounded.sources || []),
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    if (r1Data || r2Data) {
      return res.json({
        success: true,
        partialLiveFeed: true,
        reactant1,
        reactant2,
        condition,
        reactantData: { reactant1: r1Data, reactant2: r2Data },
        reactionAnalysis: `### Live PubChem Molecular Telemetry (${reactant1} + ${reactant2})\n\nGemini reaction synthesis is currently unavailable (${sanitizeErrorReason(err)}), but live compound properties were retrieved from **NCBI PubChem**:\n\n- **${reactant1}**: ${r1Data ? `Formula \`${r1Data.formula}\` • MW ${r1Data.molecularWeight} g/mol • IUPAC: ${r1Data.iupacName} (CID ${r1Data.cid})` : "Not resolved in PubChem"}\n- **${reactant2}**: ${r2Data ? `Formula \`${r2Data.formula}\` • MW ${r2Data.molecularWeight} g/mol • IUPAC: ${r2Data.iupacName} (CID ${r2Data.cid})` : "Not resolved in PubChem"}`,
        sources: pubchemSources,
        timestamp: new Date().toISOString(),
      });
    }
    return res.status(503).json({
      success: false,
      unavailable: true,
      error: err?.message || "Live chemical reaction service unavailable (Gemini Search and PubChem unreachable).",
      sources: pubchemSources,
      timestamp: new Date().toISOString(),
    });
  }
});

// 14C. Live Google Gemini + Google Search Scientific Lab Insight (Physics / Genetics / Circuits / Kinetic)
app.post("/api/science/lab-insight", async (req: Request, res: Response) => {
  const labType = String(req.body?.labType || "physics").trim();
  const parameters = req.body?.parameters && typeof req.body.parameters === "object" ? req.body.parameters : {};

  try {
    const queryMap: Record<string, string[]> = {
      physics: ["simple harmonic pendulum period formula gravitational acceleration", "Foucault pendulum physics"],
      genetics: ["Mendelian monohybrid Punnett square inheritance examples", "dominant recessive allele genetics"],
      circuits: ["digital logic gates truth table CMOS implementation", "Boolean algebra logic gates"],
      kinetic: ["orbital velocity gravitational kinematics spaceflight", "Kepler laws orbital mechanics"],
    };
    const searchQueries = queryMap[labType] || [`${labType} scientific experiment physics verification`];

    const grounded = await executeGroundedQuery({
      prompt: `Verify and contextualize this live Interactive Science Lab configuration via Google Search:
- Lab Domain: ${labType}
- Active Parameters: ${JSON.stringify(parameters)}

Provide:
1. Empirical law & exact mathematical verification of these active parameters.
2. Two real-world physical, biological, or engineering examples matching this configuration.
3. Authoritative educational/scientific reference notes.
Format all formulas and symbols in clean Unicode plain text (e.g., T = 2π√(L/g), ×, Δ) with standard Markdown ONLY — do NOT use LaTeX $...$ delimiters.`,
      preferredModel: PRIMARY_GEMINI_MODEL,
      searchQueries,
    });

    return res.json({
      success: true,
      labType,
      parameters,
      insight: grounded.reply,
      sources: grounded.sources || [],
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(503).json({
      success: false,
      unavailable: true,
      error: err?.message || "Live Google Search lab verification unavailable.",
      timestamp: new Date().toISOString(),
    });
  }
});

// 15. Live Flight Telemetry & Radar Tracker is unified in the authoritative handler below (app.all(["/api/transit/flights", "/api/flights/live"]))

// 16. Indian Railways NTES + Google Search, Wikipedia & OpenStreetMap Grounding Engine
const TRAIN_WEB_CACHE_TTL_MS = 10 * 60 * 1000;
const trainWebLookupCache = new Map<string, { expiresAt: number; payload: GroundedTrainWebPayload }>();

const geocodeIndianRailStation: StationGeocodeCallback = async (stationName, stationCode) => {
  const cleanName = String(stationName || "").replace(/\([^)]*\)/g, "").trim();
  const cityOnly = cleanName
    .replace(/\b(railway\s+station|junction|jn\.?|central|terminus|terminal|cantt\.?|cantonment|station|town|city|road|csmt|lokmanya\s+tilak)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const candidates = Array.from(
    new Set([
      cityOnly,
      cleanName ? `${cleanName} India` : "",
      cleanName ? `${cleanName} railway station India` : "",
      stationCode && stationCode.length >= 3 ? `${stationCode} India` : "",
    ].filter(Boolean))
  );

  for (const q of candidates) {
    const resolved = await geocodeLocationUniversal(q, { regionBiasIndia: true }).catch(() => null);
    if (
      resolved &&
      resolved.lat >= 6 &&
      resolved.lat <= 38 &&
      resolved.lon >= 67 &&
      resolved.lon <= 98
    ) {
      return { lat: resolved.lat, lng: resolved.lon };
    }
  }
  return null;
};

async function fetchTrainWikipediaEvidence(queryText: string): Promise<{
  summaryText: string;
  matchedTitle: string | null;
  sources: Array<{ title: string; uri: string }>;
}> {
  const clean = String(queryText || "").trim();
  if (!clean || /^0+$/.test(clean)) {
    return { summaryText: "", matchedTitle: null, sources: [] };
  }
  const digitsMatch = clean.match(/\b(\d{4,5})\b/);
  const digits = digitsMatch ? digitsMatch[1] : "";
  const searchQueries = Array.from(
    new Set([
      `${clean} Indian Railways train`,
      digits ? `${digits} Express` : "",
      clean,
    ].filter(Boolean))
  );

  try {
    let picked: any = null;
    for (const sq of searchQueries) {
      const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        sq
      )}&srlimit=6&format=json&origin=*`;
      const searchRes = await fetch(searchUrl, {
        headers: { "User-Agent": "SarvagyaAI/2.0" },
        signal: AbortSignal.timeout(3500),
      }).catch(() => null);
      if (!searchRes || !searchRes.ok) continue;
      const searchJson: any = await searchRes.json().catch(() => ({}));
      const hits: any[] = Array.isArray(searchJson?.query?.search) ? searchJson.query.search : [];
      const relevant = hits.filter((h) => {
        const hay = `${h?.title || ""} ${h?.snippet || ""}`.toLowerCase();
        const isRail = /(express|train|rail|shatabdi|rajdhani|duronto|vande bharat|mail|superfast|passenger|janata|sampark|garib)/i.test(
          hay
        );
        if (!isRail) return false;
        if (digits) return hay.includes(digits);
        return true;
      });
      if (relevant[0]?.pageid) {
        picked = relevant[0];
        break;
      }
    }
    if (!picked?.pageid) {
      return { summaryText: "", matchedTitle: null, sources: [] };
    }

    const extractUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext&exchars=4000&pageids=${picked.pageid}&format=json&origin=*`;
    const exRes = await fetch(extractUrl, {
      headers: { "User-Agent": "SarvagyaAI/2.0" },
      signal: AbortSignal.timeout(3000),
    });
    let extract = "";
    if (exRes.ok) {
      const exJson: any = await exRes.json();
      extract = String(exJson?.query?.pages?.[String(picked.pageid)]?.extract || "").trim();
    }
    const pageTitle = String(picked.title || clean);
    const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(pageTitle.replace(/\s+/g, "_"))}`;
    return {
      summaryText: extract || String(picked.snippet || "").replace(/<[^>]+>/g, " ").trim(),
      matchedTitle: pageTitle,
      sources: [{ title: `${pageTitle} - Wikipedia`, uri: pageUrl }],
    };
  } catch {
    return { summaryText: "", matchedTitle: null, sources: [] };
  }
}

const buildTrainWebLookupFn = (): TrainWebGroundingCallback => {
  return async (queryText, knownRecord): Promise<GroundedTrainWebPayload | null> => {
    const cleanQuery = String(queryText || "").trim();
    if (!cleanQuery || /^0+$/.test(cleanQuery) || cleanQuery.length < 2) {
      return null;
    }

    const cacheKey = `${knownRecord ? `CORRIDOR:${knownRecord.trainNumber}` : `WEB:${cleanQuery.toLowerCase()}`}`;
    const cached = trainWebLookupCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.payload;
    }

    const trainLabel = knownRecord ? `${knownRecord.trainNumber} ${knownRecord.trainName}` : cleanQuery;

    const [newsResult, bingResult, wikiResult] = await Promise.all([
      fetchGoogleNewsRss(`${trainLabel} Indian Railways`).catch(() => ({
        headlines: [] as string[],
        sources: [] as Array<{ title: string; uri: string }>,
      })),
      knownRecord
        ? Promise.resolve({ headlines: [] as string[], sources: [] as Array<{ title: string; uri: string }> })
        : fetchBingNewsRss(`${trainLabel} Indian Railways train route`).catch(() => ({
            headlines: [] as string[],
            sources: [] as Array<{ title: string; uri: string }>,
          })),
      knownRecord
        ? Promise.resolve({ summaryText: "", matchedTitle: null as string | null, sources: [] as Array<{ title: string; uri: string }> })
        : fetchTrainWikipediaEvidence(cleanQuery),
    ]);

    const evidenceBlock = [
      wikiResult.matchedTitle ? `WIKIPEDIA RECORD (${wikiResult.matchedTitle}):\n${wikiResult.summaryText}` : "",
      newsResult.headlines.length > 0 ? `GOOGLE NEWS:\n${newsResult.headlines.slice(0, 4).join("\n")}` : "",
      bingResult.headlines.length > 0 ? `BING NEWS:\n${bingResult.headlines.slice(0, 4).join("\n")}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const searchPrompt = knownRecord
      ? `Query Google Search across NTES (enquiry.indianrail.gov.in), IRCTC, RailYatri, ConfirmTkt, and ixigo for Indian Railways train "${knownRecord.trainNumber} ${knownRecord.trainName}" (${knownRecord.sourceStation.code} -> ${knownRecord.destinationStation.code}).
Summarize concisely in 2-3 sentences: current schedule reliability/advisories today, key intermediate stations, and official NTES/RailYatri verification notes. Never invent fake live GPS coordinates or claim PNR numbers.`
      : `Query Google Search across NTES (enquiry.indianrail.gov.in), IRCTC, RailYatri, ConfirmTkt, ixigo, and eRail for Indian Railways train "${cleanQuery}".
${evidenceBlock ? `\nVERIFIED WEB & WIKIPEDIA CONTEXT:\n${evidenceBlock}\n` : ""}
Return ONLY valid JSON (no markdown, no extra text) with the exact train timetable & station route in India:
{
  "found": true,
  "trainNumber": "5-digit number e.g. 20674",
  "trainName": "Official Train Name",
  "trainType": "Vande Bharat | Rajdhani | Shatabdi | Duronto | Superfast | Mail/Express",
  "totalDistanceKm": 326,
  "source": { "code": "KOP", "name": "CSMT Kolhapur" },
  "destination": { "code": "PUNE", "name": "Pune Junction" },
  "stations": [
    { "code": "KOP", "name": "Kolhapur", "distanceKm": 0, "scheduledArr": "08:15", "scheduledDep": "08:15", "platform": "1", "haltMin": 0, "lat": 16.705, "lng": 74.2433 }
  ],
  "currentStatusSummary": "2-sentence verified NTES/RailYatri/Wikipedia route summary.",
  "reportedDelayMinutes": null,
  "reportedStation": ""
}
Include 4 to 8 major real stops along the official route in order with 24h HH:MM times and distances (km). If uncertain of exact lat/lng for a station, set lat: null and lng: null (they will be geocoded from OpenStreetMap). ONLY respond {"found": false} if "${cleanQuery}" does NOT correspond to any real Indian Railways train.`;

    let groundedResult = await withTimeout(
      executeGroundedQuery({
        prompt: searchPrompt,
        preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
        searchQueries: [
          `${trainLabel} live train running status NTES RailYatri`,
          `${trainLabel} timetable route stations ConfirmTkt ixigo`,
        ],
      }),
      18000,
      "TRAIN_WEB_GROUNDING_TIMEOUT"
    ).catch(() => null);

    // If grounded output returned non-JSON prose (or failed while live Wikipedia/RSS evidence exists), extract strict JSON from the verified evidence
    const rawStructured = groundedResult?.reply || "";
    const looksLikeValidJsonTrain =
      /\{[\s\S]*"stations"\s*:\s*\[[\s\S]*\][\s\S]*\}/.test(rawStructured) ||
      /"found"\s*:\s*false/.test(rawStructured);

    if (!knownRecord && !looksLikeValidJsonTrain && (evidenceBlock || rawStructured)) {
      const apiKey = getSanitizedGeminiApiKey();
      if (apiKey) {
        const models = prioritizeHealthyModels([
          "gemini-3.5-flash",
          ...buildGeminiCandidateModels(LIVE_WORKHORSE_GEMINI_MODEL, { allowFallback: true }),
          "gemini-flash-lite-latest",
        ]).slice(0, 3);
        for (const model of models) {
          try {
            const extractPrompt = `Extract the official Indian Railways train timetable JSON from the verified web/Wikipedia records below for query "${cleanQuery}".
Return ONLY a valid JSON object matching:
{"found":true,"trainNumber":"5-digit","trainName":"string","trainType":"Vande Bharat|Rajdhani|Shatabdi|Duronto|Superfast|Mail/Express","totalDistanceKm":number,"source":{"code":"string","name":"string"},"destination":{"code":"string","name":"string"},"stations":[{"code":"string","name":"string","distanceKm":number,"scheduledArr":"HH:MM","scheduledDep":"HH:MM","platform":"1","haltMin":number,"lat":null,"lng":null}],"currentStatusSummary":"string","reportedDelayMinutes":null,"reportedStation":""}
If no real Indian Railways train is evidenced, return {"found":false}.

EVIDENCE:
${evidenceBlock}
${rawStructured ? `\nGROUNDED NOTES:\n${rawStructured}` : ""}`;
            const jsonResp: any = await withTimeout(
              ai.models.generateContent({
                model,
                contents: extractPrompt,
                config: sanitizeGenerateConfig(model, {
                  responseMimeType: "application/json",
                  temperature: 0.1,
                }),
              }),
              9000,
              "TRAIN_JSON_EXTRACT_TIMEOUT"
            );
            const extractedText = String(jsonResp?.text || "").trim();
            if (extractedText && /"stations"|"found"/.test(extractedText)) {
              groundedResult = {
                ...(groundedResult || { sources: [], modelUsed: model }),
                reply: extractedText,
                sources: groundedResult?.sources || [],
              } as any;
              break;
            }
          } catch {}
        }
      }
    }

    const combinedSources = mergeUniqueSources(
      wikiResult.sources,
      groundedResult?.sources || [],
      newsResult?.sources || [],
      bingResult?.sources || []
    ).slice(0, 8);

    const allHeadlines = [...newsResult.headlines, ...bingResult.headlines].slice(0, 5);
    if (!groundedResult && combinedSources.length === 0 && allHeadlines.length === 0) {
      return null;
    }

    const payload: GroundedTrainWebPayload = knownRecord
      ? {
          runningSummary: groundedResult?.reply || undefined,
          headlines: allHeadlines,
          sources: combinedSources,
        }
      : {
          structuredJsonText: groundedResult?.reply || "",
          headlines: allHeadlines,
          sources: combinedSources,
        };

    if (groundedResult?.reply && !/"found"\s*:\s*false/.test(groundedResult.reply)) {
      trainWebLookupCache.set(cacheKey, {
        expiresAt: Date.now() + TRAIN_WEB_CACHE_TTL_MS,
        payload,
      });
    }

    return payload;
  };
};

app.post("/api/transit/trains", async (req: Request, res: Response) => {
  const { trainNumber, pnr, station, route } = req.body || {};
  const target = pnr
    ? `PNR ${pnr}`
    : String(trainNumber || route || station || "").trim();

  if (!target) {
    return res.status(400).json({ success: false, error: "trainNumber, pnr, route, or station is required." });
  }

  const webLookupFn = buildTrainWebLookupFn();
  const corridorTelemetry = !pnr
    ? await getAuthoritativeTrainJourney(target, new Date(), {
        webLookupFn,
        geocodeStationFn: geocodeIndianRailStation,
      })
    : null;
  const portals = buildOfficialRailPortals(corridorTelemetry?.trainNumber || target, pnr ? String(pnr) : undefined);

  const trainPrompt = `Query Google Search across official Indian Railways NTES (enquiry.indianrail.gov.in), IRCTC, RailYatri, ConfirmTkt, and ixigo for: "${target}".
${
  corridorTelemetry
    ? `MATCHED CORRIDOR (${corridorTelemetry.dataFreshness}):
- Train: ${corridorTelemetry.trainNumber} ${corridorTelemetry.trainName} (${corridorTelemetry.trainType})
- Corridor: ${corridorTelemetry.sourceStation.name} (${corridorTelemetry.sourceStation.code}) -> ${corridorTelemetry.destinationStation.name} (${corridorTelemetry.destinationStation.code})
- Total Distance: ${corridorTelemetry.totalDistanceKm} km
- Position: ${corridorTelemetry.currentLocation?.description || "En Route"} (Delay: ${corridorTelemetry.currentDelayMinutes !== null ? `${corridorTelemetry.currentDelayMinutes} mins` : "Check live NTES portal"}, Speed Avg: ${corridorTelemetry.speedKmh} km/h, Progress: ${corridorTelemetry.progressPercentage}%)
- Next Stop: ${corridorTelemetry.nextStation ? `${corridorTelemetry.nextStation.name} (${corridorTelemetry.nextStation.code}), ETA ${corridorTelemetry.nextStation.eta}` : corridorTelemetry.destinationStation.name}\n`
    : ""
}
Include:
1. Train Number and Official Train Name.
2. Verified running pattern, corridor route, and latest web-grounded status notes from NTES / RailYatri / ConfirmTkt.
3. Scheduled stops, platforms, and ETAs.
4. Total route distance and average speed.
5. If a 10-digit PNR is requested, explain cleanly that IRCTC captcha/partner credentials are required and point to the official Indian Railways PNR Enquiry portal without fabricating passenger bookings.`;

  try {
    const grounded = await executeGroundedQuery({
      prompt: trainPrompt,
      preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
      searchQueries: [target, `${target} Indian Railways running status NTES RailYatri`],
    });

    const combinedSources = mergeUniqueSources(
      corridorTelemetry?.webSources || [],
      grounded.sources || []
    );
    const hasLiveSources = combinedSources.length > 0;
    const hasPartnerLive = Boolean(corridorTelemetry?.liveTrackingAvailable);
    return res.json({
      success: true,
      query: target,
      statusReport: grounded.reply,
      corridorTelemetry,
      availableTrains: listCorridorTrains(),
      officialPortals: portals,
      partnerApiConfigured: getIndianRailwaysPartnerConfig().liveConfigured,
      sources: combinedSources,
      isLive: hasPartnerLive || hasLiveSources,
      liveTrackingAvailable: hasPartnerLive,
      dataFreshness: hasPartnerLive
        ? "LIVE_CONFIRMED"
        : hasLiveSources
        ? "LIVE_GROUNDED"
        : corridorTelemetry
        ? "CALCULATED_ESTIMATE"
        : "UNAVAILABLE",
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Train status query failed" });
  }
});

app.get("/api/transit/train-live/:trainQuery?", async (req: Request, res: Response) => {
  try {
    const query = String(req.params.trainQuery || (req.query.train as string) || "").trim();
    if (!query) {
      return res.status(400).json({ success: false, error: "Train number or query is required.", data: null });
    }
    const data = await getAuthoritativeTrainJourney(query, new Date(), {
      webLookupFn: buildTrainWebLookupFn(),
      geocodeStationFn: geocodeIndianRailStation,
    });
    if (!data) {
      return res.status(404).json({
        success: false,
        error: `Train "${query}" was not found on Indian Railways NTES/Web timetables or directory. Verify the 5-digit train number or name.`,
        availableTrains: listCorridorTrains(),
        officialPortals: buildOfficialRailPortals(query),
        data: null,
      });
    }
    const isPartnerLive = Boolean(data.liveTrackingAvailable);
    const isWebGrounded = data.dataFreshness === "LIVE_GROUNDED";
    return res.json({
      success: true,
      isLive: isPartnerLive,
      isLiveGrounded: isWebGrounded,
      liveTrackingAvailable: isPartnerLive,
      dataFreshness: data.dataFreshness,
      availableTrains: listCorridorTrains(),
      data: {
        ...data,
        isLive: isPartnerLive,
        isLiveGrounded: isWebGrounded,
        officialPortals: data.officialPortals || buildOfficialRailPortals(data.trainNumber),
        webGroundedAt: data.webGroundedAt || new Date().toISOString(),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/transit/pnr-status", async (req: Request, res: Response) => {
  try {
    const rawPnr = String(req.body?.pnr || req.query?.pnr || "").trim();
    const result = await checkPartnerPnrStatus(rawPnr);
    if (result.status === "INVALID_PNR") {
      return res.status(400).json(result);
    }
    if (result.status === "ERROR") {
      return res.status(503).json(result);
    }
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      status: "ERROR",
      error: err?.message || "PNR status verification failed.",
    });
  }
});

app.get("/api/transit/pnr/:pnr", async (req: Request, res: Response) => {
  try {
    const rawPnr = String(req.params.pnr || "").trim();
    const result = await checkPartnerPnrStatus(rawPnr);
    if (result.status === "INVALID_PNR") {
      return res.status(400).json(result);
    }
    if (result.status === "ERROR") {
      return res.status(503).json(result);
    }
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      status: "ERROR",
      error: err?.message || "PNR status verification failed.",
    });
  }
});

// 17. Multi-Source Live Weather Aggregator (Strict Open-Meteo Telemetry — No Silent City Default)
app.all("/api/weather/live", async (req: Request, res: Response) => {
  const rawLocation =
    req.query?.location !== undefined
      ? req.query.location
      : req.query?.city !== undefined
      ? req.query.city
      : req.body?.location !== undefined
      ? req.body.location
      : req.body?.city;

  const latParam = req.query?.lat ?? req.body?.lat;
  const lonParam = req.query?.lon ?? req.body?.lon;
  const hasExplicitCoords =
    latParam !== undefined &&
    lonParam !== undefined &&
    Number.isFinite(Number(latParam)) &&
    Number.isFinite(Number(lonParam));

  const location = rawLocation !== undefined ? String(rawLocation).trim() : "";
  if (!location && !hasExplicitCoords) {
    return res.status(400).json({
      success: false,
      error: "Either a city/location string or finite lat & lon coordinates are required.",
    });
  }

  const knownCities: Record<string, { lat: number; lon: number; label: string }> = {
    delhi: { lat: 28.6139, lon: 77.209, label: "New Delhi, India" },
    "new delhi": { lat: 28.6139, lon: 77.209, label: "New Delhi, India" },
    mumbai: { lat: 19.076, lon: 72.8777, label: "Mumbai, India" },
    bangalore: { lat: 12.9716, lon: 77.5946, label: "Bengaluru, India" },
    bengaluru: { lat: 12.9716, lon: 77.5946, label: "Bengaluru, India" },
    "new york": { lat: 40.7128, lon: -74.006, label: "New York, USA" },
    london: { lat: 51.5074, lon: -0.1278, label: "London, UK" },
    tokyo: { lat: 35.6762, lon: 139.6503, label: "Tokyo, Japan" },
    "san francisco": { lat: 37.7749, lon: -122.4194, label: "San Francisco, USA" },
    paris: { lat: 48.8566, lon: 2.3522, label: "Paris, France" },
    sydney: { lat: -33.8688, lon: 151.2093, label: "Sydney, Australia" },
    singapore: { lat: 1.3521, lon: 103.8198, label: "Singapore" },
    dubai: { lat: 25.2048, lon: 55.2708, label: "Dubai, UAE" },
  };

  try {
    let lat: number | null = hasExplicitCoords ? Number(latParam) : null;
    let lon: number | null = hasExplicitCoords ? Number(lonParam) : null;
    let resolvedLabel = location || `${lat?.toFixed(4)}, ${lon?.toFixed(4)}`;

    if (lat === null || lon === null) {
      const geo = await geocodeLocationUniversal(location);
      if (geo) {
        lat = geo.lat;
        lon = geo.lon;
        resolvedLabel = geo.label;
      }
    }

    if (lat === null || lon === null) {
      return res.status(404).json({
        success: false,
        unavailable: true,
        error: `Could not resolve coordinates for location "${location}".`,
      });
    }

    const meteo: any = await getLiveOpenMeteoWeather(lat, lon);
    const cur = meteo?.current;
    const validCurrentTime = Boolean(cur && typeof cur.time === "string" && cur.time.trim().length > 0);
    const validTemperature = Boolean(cur && Number.isFinite(cur.temperature_2m));
    if (!validCurrentTime || !validTemperature) {
      return res.status(503).json({
        success: false,
        isLive: false,
        unavailable: true,
        dataFreshness: "UNAVAILABLE",
        location: resolvedLabel,
        coordinates: { lat, lon },
        sourceUpdatedAt: cur?.time || null,
        retrievedAt: new Date().toISOString(),
        error: "Meteorological provider response missing valid current observation metrics.",
        timestamp: new Date().toISOString(),
      });
    }

    const daily = meteo?.daily || {};
    const providerName = meteo?.providerName || "Open-Meteo Real-Time Forecast";
    const providerUrl = meteo?.providerUrl || `https://open-meteo.com/en/docs#latitude=${lat}&longitude=${lon}`;
    const tempC = cur.temperature_2m as number;
    const tempF = Number(((tempC * 9) / 5 + 32).toFixed(1));
    const feelsC = typeof cur.apparent_temperature === "number" && Number.isFinite(cur.apparent_temperature)
      ? cur.apparent_temperature
      : tempC;
    const humidity = Number.isFinite(cur.relative_humidity_2m) ? cur.relative_humidity_2m : null;
    const windKmh = Number.isFinite(cur.wind_speed_10m) ? cur.wind_speed_10m : null;
    const windDir = Number.isFinite(cur.wind_direction_10m) ? cur.wind_direction_10m : null;
    const precipMm = Number.isFinite(cur.precipitation) ? cur.precipitation : null;
    const uvIndex = Number.isFinite(cur.uv_index) ? cur.uv_index : null;

    const forecastLines: string[] = [];
    if (Array.isArray(daily.time)) {
      for (let i = 0; i < Math.min(3, daily.time.length); i++) {
        const day = daily.time[i];
        const maxT = daily.temperature_2m_max?.[i];
        const minT = daily.temperature_2m_min?.[i];
        forecastLines.push(`- **${day}:** High ${maxT}°C / Low ${minT}°C`);
      }
    }

    const reportText = `### Live Weather Telemetry — ${resolvedLabel}
- **Current Temperature:** ${tempC}°C (${tempF}°F) • Feels Like ${feelsC}°C
- **Atmospheric Telemetry:** Humidity ${humidity ?? "Unavailable"}% • Wind ${windKmh ?? "Unavailable"} km/h (${windDir ?? "Unavailable"}°) • Precipitation ${precipMm ?? "Unavailable"} mm
- **Solar & UV:** UV Index ${uvIndex ?? "Unavailable"}

### 3-Day Forecast Outlook
${forecastLines.length > 0 ? forecastLines.join("\n") : `- Live multi-day forecast data active via ${providerName}`}`;

    return res.json({
      success: true,
      location: resolvedLabel,
      coordinates: { lat, lon },
      telemetry: {
        temperatureC: tempC,
        temperatureF: tempF,
        feelsLikeC: feelsC,
        humidity,
        windSpeedKmh: windKmh,
        windDirectionDeg: windDir,
        precipitationMm: precipMm,
        uvIndex,
        daily,
      },
      weatherReport: reportText,
      isLive: true,
      dataFreshness: "LIVE_PROVIDER_DATA",
      sourceUpdatedAt: cur.time,
      retrievedAt: new Date().toISOString(),
      sources: [
        {
          title: `${providerName} (${resolvedLabel})`,
          uri: providerUrl,
        },
      ],
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(503).json({
      success: false,
      isLive: false,
      unavailable: true,
      dataFreshness: "UNAVAILABLE",
      error: err?.message || "Open-Meteo live weather feed unavailable.",
      timestamp: new Date().toISOString(),
    });
  }
});

// 17B. Live World Wide Web Datasets for Interactive Science Labs Analytics
app.get("/api/labs/live-dataset", async (req: Request, res: Response) => {
  const categoryParam = String(req.query?.category || "").trim().toLowerCase();
  const sourceParam = String(req.query?.source || "").trim().toLowerCase();
  const source =
    sourceParam || (categoryParam === "finance" ? "crypto_markets" : "usgs_earthquakes");
  try {
    if (source === "crypto_markets" || source === "finance") {
      try {
        const cgRes = await fetch(
          "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=10&page=1&sparkline=false",
          { signal: AbortSignal.timeout(7000) }
        );
        if (!cgRes.ok) throw new Error(`CoinGecko HTTP ${cgRes.status}`);
        const cgJson: any = await cgRes.json();
        if (!Array.isArray(cgJson) || cgJson.length === 0) {
          throw new Error("CoinGecko returned empty dataset");
        }
        const rows = cgJson.slice(0, 10).map((c: any) => ({
          Asset: `${String(c.name || "").slice(0, 18)} (${String(c.symbol || "").toUpperCase()})`,
          Price_USD: Number(c.current_price ?? 0),
          Change_24h_Pct: Number(Number(c.price_change_percentage_24h ?? 0).toFixed(2)),
          Volume_24h_M: Number(((Number(c.total_volume ?? 0)) / 1e6).toFixed(2)),
          Market_Cap_B: Number(((Number(c.market_cap ?? 0)) / 1e9).toFixed(2)),
          Updated_At: String(c.last_updated || new Date().toISOString()),
        }));
        return res.json({
          success: true,
          sourceId: "crypto_markets",
          title: "CoinGecko Live Global Crypto Markets (USD)",
          sourceUrl: "https://www.coingecko.com/",
          rawJson: JSON.stringify(rows, null, 2),
          rowCount: rows.length,
          retrievedAt: new Date().toISOString(),
        });
      } catch {
        const fxRes = await fetch("https://open.er-api.com/v6/latest/USD", {
          signal: AbortSignal.timeout(7000),
        });
        if (!fxRes.ok) throw new Error(`ExchangeRate-API HTTP ${fxRes.status}`);
        const fxJson: any = await fxRes.json();
        const rates = fxJson?.rates || {};
        const currencies = ["EUR", "GBP", "INR", "JPY", "AUD", "CAD", "CHF", "SGD", "AED", "CNY"];
        const rows = currencies
          .filter((code) => Number.isFinite(Number(rates[code])))
          .map((code) => ({
            Currency: `USD/${code}`,
            Rate_Per_USD: Number(Number(rates[code]).toFixed(4)),
            Updated_UTC: String(fxJson?.time_last_update_utc || new Date().toISOString()),
          }));
        return res.json({
          success: true,
          sourceId: "crypto_markets",
          title: "ExchangeRate-API Live Global FX Rates (USD Base)",
          sourceUrl: "https://www.exchangerate-api.com/",
          rawJson: JSON.stringify(rows, null, 2),
          rowCount: rows.length,
          retrievedAt: new Date().toISOString(),
        });
      }
    }

    if (source === "global_weather") {
      const cities = [
        { city: "New Delhi", lat: 28.6139, lon: 77.209 },
        { city: "Mumbai", lat: 19.076, lon: 72.8777 },
        { city: "Bengaluru", lat: 12.9716, lon: 77.5946 },
        { city: "Tokyo", lat: 35.6762, lon: 139.6503 },
        { city: "London", lat: 51.5074, lon: -0.1278 },
        { city: "New York", lat: 40.7128, lon: -74.006 },
        { city: "San Francisco", lat: 37.7749, lon: -122.4194 },
        { city: "Singapore", lat: 1.3521, lon: 103.8198 },
      ];
      const lats = cities.map((c) => c.lat).join(",");
      const lons = cities.map((c) => c.lon).join(",");
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,relative_humidity_2m,wind_speed_10m`;
      const wxRes = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!wxRes.ok) throw new Error(`Open-Meteo HTTP ${wxRes.status}`);
      const wxJson: any = await wxRes.json();
      const entries = Array.isArray(wxJson) ? wxJson : [wxJson];
      const rows = entries.slice(0, cities.length).map((entry: any, idx: number) => ({
        City: cities[idx]?.city || `Station ${idx + 1}`,
        Temperature_C: Number(entry?.current?.temperature_2m ?? 0),
        Humidity_Pct: Number(entry?.current?.relative_humidity_2m ?? 0),
        Wind_Kmh: Number(entry?.current?.wind_speed_10m ?? 0),
        Observed_At: String(entry?.current?.time || new Date().toISOString()),
      }));
      return res.json({
        success: true,
        sourceId: "global_weather",
        title: "Open-Meteo Live Global Atmospheric Telemetry",
        sourceUrl: "https://open-meteo.com/",
        rawJson: JSON.stringify(rows, null, 2),
        rowCount: rows.length,
        retrievedAt: new Date().toISOString(),
      });
    }

    if (source === "npm_ai_packages") {
      const npmRes = await fetch(
        "https://registry.npmjs.org/-/v1/search?text=google+genai+typescript&size=10",
        { signal: AbortSignal.timeout(8000) }
      );
      if (!npmRes.ok) throw new Error(`npm registry HTTP ${npmRes.status}`);
      const npmJson: any = await npmRes.json();
      const objects = Array.isArray(npmJson?.objects) ? npmJson.objects : [];
      const rows = objects.slice(0, 10).map((item: any) => ({
        Package: String(item?.package?.name || "unknown"),
        Version: String(item?.package?.version || "0.0.0"),
        Quality_Score: Number(((item?.score?.detail?.quality || 0) * 100).toFixed(1)),
        Popularity_Score: Number(((item?.score?.detail?.popularity || 0) * 100).toFixed(1)),
        Maintenance_Score: Number(((item?.score?.detail?.maintenance || 0) * 100).toFixed(1)),
      }));
      return res.json({
        success: true,
        sourceId: "npm_ai_packages",
        title: "Live npm Registry AI & Google GenAI Package Telemetry",
        sourceUrl: "https://registry.npmjs.org/",
        rawJson: JSON.stringify(rows, null, 2),
        rowCount: rows.length,
        retrievedAt: new Date().toISOString(),
      });
    }

    // Default: Live USGS M2.5+ Earthquakes (Last 24 Hours)
    const usgsRes = await fetch(
      "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson",
      { signal: AbortSignal.timeout(8000) }
    );
    if (!usgsRes.ok) throw new Error(`USGS HTTP ${usgsRes.status}`);
    const usgsJson: any = await usgsRes.json();
    const features = Array.isArray(usgsJson?.features) ? usgsJson.features.slice(0, 12) : [];
    const rows = features.map((f: any) => ({
      Location: String(f?.properties?.place || "Unknown Region").slice(0, 40),
      Magnitude: Number(f?.properties?.mag ?? 0),
      Depth_Km: Number((f?.geometry?.coordinates?.[2] ?? 0).toFixed(2)),
      Tsunami_Alert: Number(f?.properties?.tsunami ?? 0),
      Event_Time: f?.properties?.time ? new Date(f.properties.time).toISOString() : "",
    }));
    return res.json({
      success: true,
      sourceId: "usgs_earthquakes",
      title: "USGS Real-Time M2.5+ Seismic Feed (24h)",
      sourceUrl: "https://earthquake.usgs.gov/earthquakes/map/",
      rawJson: JSON.stringify(rows, null, 2),
      rowCount: rows.length,
      retrievedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(503).json({
      success: false,
      error: err?.message || "Failed to fetch live WWW dataset.",
    });
  }
});

// 18. Live Worldwide Global News Feed
app.post("/api/news/live", async (req: Request, res: Response) => {
  const rawCategory = String(req.body?.topic || req.body?.category || "technology").trim() || "technology";
  const country = String(req.body?.country || "global").trim() || "global";

  try {
    const queryStr = `${rawCategory} ${country === "global" ? "" : country}`.trim();
    const [catFeed, bingFeed] = await Promise.allSettled([
      fetchLiveCategoryNewsRss(rawCategory, country),
      fetchBingNewsRss(`${queryStr} news`),
    ]);

    const feedHeadlines: string[] = [];
    const feedSources: Array<{ title: string; uri: string }> = [];
    const seenUri = new Set<string>();

    for (const entry of [catFeed, bingFeed]) {
      if (entry.status !== "fulfilled") continue;
      for (const h of entry.value.headlines) {
        if (h && !feedHeadlines.includes(h)) feedHeadlines.push(h);
      }
      for (const s of entry.value.sources) {
        if (s?.uri && !seenUri.has(s.uri)) {
          seenUri.add(s.uri);
          feedSources.push(s);
        }
      }
    }

    if (feedHeadlines.length < 4) {
      const kcCat = /tech|ai|software/i.test(rawCategory)
        ? "ai"
        : /biz|business|finance|market/i.test(rawCategory)
        ? "market"
        : /science|space/i.test(rawCategory)
        ? "science"
        : undefined;
      const stored = knowledgeCollector.getLatest(8, kcCat);
      for (const art of stored) {
        const line = `[${art.source}] ${art.title} [${art.publishedAt.split("T")[0]}]${art.summary ? ` — ${art.summary.slice(0, 160)}` : ""}`;
        if (!feedHeadlines.includes(line)) feedHeadlines.push(line);
        if (art.link && !seenUri.has(art.link)) {
          seenUri.add(art.link);
          feedSources.push({ title: `${art.title} (${art.source})`, uri: art.link });
        }
      }
    }

    const newsPrompt = feedHeadlines.length > 0
      ? `LIVE VERIFIED PUBLISHER RSS FEED FOR CATEGORY "${rawCategory.toUpperCase()}" (${country}):\n${feedHeadlines
          .slice(0, 10)
          .map((h, i) => `${i + 1}. ${h}`)
          .join("\n")}\n\nVERIFIED CITATION URLS:\n${feedSources
          .slice(0, 10)
          .map((s) => `- ${s.title}: ${s.uri}`)
          .join("\n")}\n\nFormat the top 5 distinct news stories from the verified publisher headlines above cleanly with:
- Headline Title
- Publisher Source
- Crisp 2-sentence factual summary based strictly on the feed text above
- Exact verified citation URL from the list above.`
      : `Summarize the top verified current news headlines for category "${rawCategory}" in region "${country}".`;

    const grounded = await executeGroundedQuery({
      prompt: newsPrompt,
      preferredModel: LIVE_WORKHORSE_GEMINI_MODEL,
      enableNativeSearch: feedHeadlines.length === 0,
      searchQueries: [`${queryStr} news`, `${rawCategory} headlines today`],
    }).catch(() => null);

    const combinedSources = mergeUniqueSources(feedSources, grounded?.sources || []);
    const replyText = String(grounded?.reply || "").trim();
    const looksLikeRefusal =
      !replyText ||
      /\b(?:i cannot provide|do not contain any current|cannot access real-time|illustrative example|no current news articles were retrieved)\b/i.test(
        replyText
      );

    let finalDigest = replyText;
    if (looksLikeRefusal && feedHeadlines.length > 0) {
      finalDigest = feedHeadlines
        .slice(0, 6)
        .map((h, idx) => {
          const src = feedSources[idx];
          return `### ${idx + 1}. ${src?.title || h.slice(0, 120)}\n- **Headline Telemetry**: ${h}\n${src?.uri ? `- **Source**: ${src.uri}` : ""}`;
        })
        .join("\n\n");
    }

    if (!finalDigest || (looksLikeRefusal && feedHeadlines.length === 0)) {
      return res.status(503).json({
        success: false,
        unavailable: true,
        category: rawCategory,
        country,
        error: "Unable to retrieve verified live news headlines right now.",
        timestamp: new Date().toISOString(),
      });
    }

    return res.json({
      success: true,
      category: rawCategory,
      country,
      modelUsed: looksLikeRefusal ? "live-rss-direct-feed" : grounded?.modelUsed || LIVE_WORKHORSE_GEMINI_MODEL,
      newsDigest: finalDigest,
      sources: combinedSources.slice(0, 10),
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(503).json({
      success: false,
      unavailable: true,
      category: rawCategory,
      country,
      error: err?.message || "Live grounded news feed temporarily unavailable.",
      timestamp: new Date().toISOString(),
    });
  }
});

// 19. Stock Market Live Telemetry (Unified API Spec: Yahoo Finance OHLCV + Gemini Search Grounding)
app.all(["/api/market/stocks", "/api/stocks/live"], async (req: Request, res: Response) => {
  const rawTicker = (
    req.body?.ticker ||
    req.query?.ticker ||
    req.body?.symbol ||
    req.query?.symbol ||
    req.query?.symbols ||
    req.body?.symbols ||
    ""
  ) as string;
  const symbol = rawTicker.split(",")[0].toUpperCase().trim();
  if (!symbol) {
    return res.status(400).json({ success: false, error: "Stock ticker or symbol query parameter is required." });
  }
  const quoteOnly = req.query?.quoteOnly === "true" || req.body?.quoteOnly === true;

  try {
    const [ohlcvResult, backupQuote] = await Promise.all([
      getLiveStockOHLCV(symbol).catch((err) => {
        console.debug("[Yahoo Finance] Live OHLCV notice:", sanitizeErrorReason(err));
        return null;
      }),
      getLiveStockQuote(symbol).catch(() => null),
    ]);

    const price = ohlcvResult?.regularMarketPrice ?? backupQuote?.price ?? null;
    const previousClose = ohlcvResult?.previousClose ?? backupQuote?.prevClose ?? null;
    const change =
      ohlcvResult?.change ??
      (price !== null && previousClose !== null ? parseFloat((price - previousClose).toFixed(2)) : null);
    const changePercent = ohlcvResult?.changePercent ?? backupQuote?.changePercent ?? null;
    const currency = ohlcvResult?.currency ?? backupQuote?.currency ?? "USD";
    const exchangeDataDelayedBy = ohlcvResult?.exchangeDataDelayedBy ?? backupQuote?.exchangeDataDelayedBy ?? null;
    const marketState = ohlcvResult?.marketState ?? backupQuote?.marketState ?? null;
    const freshness =
      ohlcvResult?.dataFreshness ??
      backupQuote?.freshness ??
      (price !== null ? "LIVE_PROVIDER_DATA" : "UNAVAILABLE");

    if (quoteOnly) {
      return res.json({
        success: true,
        ticker: symbol,
        currency,
        price,
        previousClose,
        change,
        changePercent,
        dayHigh: backupQuote?.dayHigh ?? null,
        dayLow: backupQuote?.dayLow ?? null,
        exchangeName: ohlcvResult?.exchangeName ?? backupQuote?.exchangeName ?? null,
        marketState,
        exchangeDataDelayedBy,
        freshness,
        unavailable: price === null,
        candles: ohlcvResult?.candles || [],
        timestamp: new Date().toISOString(),
      });
    }

    const grounded = await executeGroundedQuery({
      prompt: `Perform a financial and technical analysis of stock ticker "${symbol}".${price !== null ? `\nLive Market Price: ${price} ${currency} (${changePercent !== null ? `${changePercent >= 0 ? "+" : ""}${changePercent}%` : "n/a"}).` : ""}
Include:
1. Current market price context, daily move, and market cap.
2. Key business catalysts and recent news headlines.
3. Support and resistance levels.
4. Summary sentiment (Bullish / Neutral / Bearish).`,
      preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
      searchQueries: [`${symbol} stock news`, `${symbol} share price earnings`],
    }).catch(() => null);

    const sources = grounded?.sources || [];
    const priceLabel = price !== null ? `${price} ${currency}` : "Live quote unavailable";
    const pctLabel =
      changePercent !== null ? `${changePercent >= 0 ? "+" : ""}${changePercent.toFixed(2)}%` : "Unavailable";

    const analysis =
      grounded?.reply ||
      `### ${symbol} Live Market Telemetry\n\n- Current Price: ${priceLabel}\n- 24h Change: ${pctLabel}\n- OHLC Bars Retrieved: ${ohlcvResult?.candles?.length ?? 0}`;

    return res.json({
      success: true,
      ticker: symbol,
      currency,
      price,
      previousClose,
      change,
      changePercent,
      dayHigh: backupQuote?.dayHigh ?? null,
      dayLow: backupQuote?.dayLow ?? null,
      exchangeName: ohlcvResult?.exchangeName ?? backupQuote?.exchangeName ?? null,
      marketState,
      exchangeDataDelayedBy,
      freshness,
      unavailable: price === null,
      candles: ohlcvResult?.candles || [],
      analysis,
      sources,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Unified Global Real-World Telemetry Aggregator (/api/world/live-pulse) (Section 8F)
app.all(["/api/world/live-pulse", "/api/pulse/live"], async (req: Request, res: Response) => {
  try {
    const rawLat = req.body?.latitude ?? req.body?.lat ?? req.query?.latitude ?? req.query?.lat;
    const rawLon = req.body?.longitude ?? req.body?.lon ?? req.query?.longitude ?? req.query?.lon;
    const latNum = rawLat !== undefined && rawLat !== "" ? Number(rawLat) : NaN;
    const lonNum = rawLon !== undefined && rawLon !== "" ? Number(rawLon) : NaN;
    const explicitCoords =
      Number.isFinite(latNum) && Number.isFinite(lonNum)
        ? { latitude: latNum, longitude: lonNum }
        : null;

    const snapshot = await fetchWorldTelemetrySnapshot(explicitCoords);
    return res.json(snapshot);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Real-Time RAG Knowledge Store Feeds
app.get("/api/intelligence/status", (_req: Request, res: Response) => {
  try {
    const status = knowledgeCollector.getStatus();
    return res.json({ success: true, ...status });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/intelligence/latest", (req: Request, res: Response) => {
  try {
    const limit = Number(req.query.limit) || 25;
    const category = req.query.category as string;
    const articles = knowledgeCollector.getLatest(limit, category);
    return res.json({ success: true, count: articles.length, articles });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});


/* -------------------------------------------------------------------------- */
/*                 AUTONOMOUS AGENT OS & ECOSYSTEM BRIDGE                     */
/* -------------------------------------------------------------------------- */

// Autonomous Agent OS - Task Graph Planner & Checkpointer (Auth Required, Per-UID Isolated)
app.get("/api/agent/jobs", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const userAgentOS = getAgentOSForUser(req.authUser!.uid);
    const jobs = userAgentOS.listJobs();
    return res.json({ success: true, jobs });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/agent/jobs", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userAgentOS = getAgentOSForUser(req.authUser!.uid);
    const { goal, task } = req.body;
    const targetGoal = goal || task;
    if (!targetGoal) {
      return res.status(400).json({ success: false, error: "Goal or task description is required" });
    }
    const job = await userAgentOS.createJob(targetGoal);
    return res.json({ success: true, job });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/agent/jobs/:jobId/approve", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userAgentOS = getAgentOSForUser(req.authUser!.uid);
    const { jobId } = req.params;
    const result = await userAgentOS.approveJob(jobId);
    if (!result) return res.status(404).json({ success: false, error: "Agent job not found" });
    return res.json({ success: true, result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/agent/jobs/:jobId/retry", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userAgentOS = getAgentOSForUser(req.authUser!.uid);
    const { jobId } = req.params;
    const job = await userAgentOS.retryJob(jobId);
    if (!job) return res.status(404).json({ success: false, error: "Agent job not found" });
    return res.json({ success: true, job });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// SSRF-Safe Web Extractor (with optional Gemini URL Context summary)
app.post("/api/web/extract", async (req: Request, res: Response) => {
  try {
    const { url, includeAiSummary = false, instruction } = req.body || {};
    if (!url || typeof url !== "string" || !url.trim()) {
      return res.status(400).json({ success: false, error: "URL is required", code: "INVALID_URL" });
    }
    const result = await fetchUrlSafely(url.trim());
    const aiContext = includeAiSummary
      ? await extractUrlWithGeminiContext(String(url), instruction)
      : null;
    return res.json({
      success: true,
      ...result,
      ...(aiContext ? { aiSummary: aiContext.summary, aiModelUsed: aiContext.modelUsed } : {}),
    });
  } catch (err: any) {
    const classified = classifyUrlFetchError(err);
    return res.status(classified.status).json({
      success: false,
      error: classified.message,
      code: classified.code,
    });
  }
});

// Gemini Google Maps Grounding Endpoint (verified place URIs & snippets)
app.post("/api/maps/ground", async (req: Request, res: Response) => {
  try {
    const { query, latitude, longitude } = req.body || {};
    if (!query || !String(query).trim()) {
      return res.status(400).json({ success: false, error: "query is required for Maps Grounding." });
    }
    const result = await executeMapsGroundedQuery({
      query: String(query).trim(),
      latitude: typeof latitude === "number" ? latitude : undefined,
      longitude: typeof longitude === "number" ? longitude : undefined,
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    const rawMsg = String(err?.message || "Google Maps Grounding failed.");
    let friendlyMsg = rawMsg;
    if (rawMsg.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(rawMsg);
        if (parsed?.error?.message) {
          friendlyMsg = parsed.error.message;
        }
      } catch {}
    }
    const status = err?.status || err?.statusCode || (isQuotaOrRateLimitError(err) ? 429 : 502);
    return res.status(status).json({
      success: false,
      error: friendlyMsg,
      rateLimited: isQuotaOrRateLimitError(err),
    });
  }
});

// Dedicated Global Web Search Engine (Multi-Source Live Retrieval + Grounded Synthesis)
app.post("/api/web/search", async (req: Request, res: Response) => {
  try {
    const rawQuery = String(req.body?.query || "").trim();
    const categoryRaw = String(req.body?.category || "all").toLowerCase();
    const category: WebSearchCategory = (["all", "news", "docs", "education", "academic"].includes(categoryRaw)
      ? categoryRaw
      : "all") as WebSearchCategory;

    if (!rawQuery) {
      return res.status(400).json({ success: false, error: "Search query is required." });
    }

    const searchHint =
      category === "docs"
        ? `${rawQuery} official documentation API`
        : category === "academic"
        ? `${rawQuery} research study paper`
        : category === "education"
        ? `${rawQuery} educational overview tutorial`
        : rawQuery;

    // Fetch rich multi-source RSS/Encyclopedia/Instant/HN/arXiv metadata + grounded Gemini synthesis in parallel
    const [googleNewsXmlRes, bingNewsRes, wikiRes, ddgRes, hnRes, arxivRes, groundedResult] = await Promise.allSettled([
      fetch(
        `https://news.google.com/rss/search?q=${encodeURIComponent(searchHint)}&hl=en-US&gl=US&ceid=US:en`,
        {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; SarvagyaSearch/1.0)" },
          signal: AbortSignal.timeout(3800),
        }
      ).then((r) => (r.ok ? r.text() : "")),
      fetchBingNewsRss(searchHint),
      fetchWikipediaFacts(rawQuery),
      fetchDuckDuckGoInstant(rawQuery),
      category === "docs" || category === "all" ? fetchHackerNewsStories(rawQuery) : Promise.resolve({ snippets: [], sources: [] }),
      category === "academic" || category === "education" || category === "all"
        ? fetch(
            `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(rawQuery)}&start=0&max_results=4`,
            { signal: AbortSignal.timeout(4000) }
          ).then((r) => (r.ok ? r.text() : ""))
        : Promise.resolve(""),
      executeGroundedQuery({
        prompt: `Provide a well-structured, concise research synthesis for the web search query "${rawQuery}" (Focus filter: ${category}). Highlight verified facts, dates, key entities, and note clearly if anything is uncertain or evolving.`,
        preferredModel: PRIMARY_GEMINI_MODEL,
        enableNativeSearch: true,
        searchQueries: [searchHint],
      }),
    ]);

    const normalizedMap = new Map<string, NormalizedWebSource>();
    const upsertSource = (item: {
      title: string;
      url: string;
      domain?: string;
      snippet: string;
      publishedAt?: string;
      sourceType: NormalizedWebSource["sourceType"];
      forceVerified?: boolean;
    }) => {
      const cleanUrl = String(item.url || "").trim();
      if (!/^https?:\/\//i.test(cleanUrl)) return;
      if (normalizedMap.has(cleanUrl)) return;
      const domain = item.domain || extractDomain(cleanUrl);
      const verificationStatus = item.forceVerified
        ? "verified"
        : classifySourceVerification({
            domain,
            snippet: item.snippet,
            publishedAt: item.publishedAt,
            corroboratedCount: 1,
          });

      normalizedMap.set(cleanUrl, {
        id: `src_${normalizedMap.size + 1}`,
        title: String(item.title || domain).trim(),
        url: cleanUrl,
        domain,
        snippet: String(item.snippet || "Live indexed reference.").trim().slice(0, 320),
        publishedAt: item.publishedAt,
        verificationStatus,
        sourceType: item.sourceType,
      });
    };

    if (googleNewsXmlRes.status === "fulfilled" && googleNewsXmlRes.value) {
      for (const rss of parseRssRichItems(googleNewsXmlRes.value, 6)) {
        upsertSource({
          title: rss.title,
          url: rss.url,
          domain: rss.domain,
          snippet: rss.snippet,
          publishedAt: rss.publishedAt,
          sourceType: "news",
        });
      }
    }

    if (arxivRes.status === "fulfilled" && arxivRes.value) {
      const entries = [...String(arxivRes.value).matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 4);
      for (const ent of entries) {
        const body = ent[1];
        const title = (body.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "").replace(/\s+/g, " ").trim();
        const url = (body.match(/<id>([\s\S]*?)<\/id>/)?.[1] || "").trim();
        const pub = (body.match(/<published>([\s\S]*?)<\/published>/)?.[1] || "").trim().split("T")[0];
        const summary = (body.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || "").replace(/\s+/g, " ").trim();
        if (title && url) {
          upsertSource({
            title,
            url,
            domain: "arxiv.org",
            snippet: summary || "Academic research preprint on arXiv.",
            publishedAt: pub || undefined,
            sourceType: "academic",
            forceVerified: true,
          });
        }
      }
    }

    if (wikiRes.status === "fulfilled" && wikiRes.value?.sources?.length) {
      wikiRes.value.sources.forEach((s, idx) => {
        upsertSource({
          title: s.title,
          url: s.uri,
          domain: "en.wikipedia.org",
          snippet: wikiRes.value.facts?.[idx] || "Encyclopedia knowledge reference.",
          sourceType: "encyclopedia",
          forceVerified: true,
        });
      });
    }

    if (ddgRes.status === "fulfilled" && ddgRes.value?.sources?.length) {
      ddgRes.value.sources.forEach((s, idx) => {
        upsertSource({
          title: s.title,
          url: s.uri,
          snippet: ddgRes.value.snippets?.[idx] || "Reference instant answer source.",
          sourceType: "web",
        });
      });
    }

    if (hnRes.status === "fulfilled" && hnRes.value?.sources?.length) {
      hnRes.value.sources.forEach((s, idx) => {
        upsertSource({
          title: s.title,
          url: s.uri,
          snippet: hnRes.value.snippets?.[idx] || "Technical community discussion thread.",
          sourceType: "tech_community",
        });
      });
    }

    if (bingNewsRes.status === "fulfilled" && bingNewsRes.value?.sources?.length) {
      bingNewsRes.value.sources.forEach((s, idx) => {
        upsertSource({
          title: s.title,
          url: s.uri,
          snippet: bingNewsRes.value.headlines?.[idx] || "Indexed web news source.",
          sourceType: "news",
        });
      });
    }

    const grounded =
      groundedResult.status === "fulfilled"
        ? groundedResult.value
        : {
            reply: "Live web sources were retrieved below, though AI synthesis could not complete right now.",
            sources: [],
            modelUsed: PRIMARY_GEMINI_MODEL,
            timestamp: new Date().toISOString(),
            executionMode: "live_feed_direct_synthesis" as const,
          };

    for (const gs of grounded.sources || []) {
      upsertSource({
        title: gs.title,
        url: gs.uri,
        snippet: "Cited directly during Gemini grounded web synthesis.",
        sourceType: "web",
        forceVerified: true,
      });
    }

    let results = Array.from(normalizedMap.values());
    if (category === "academic") {
      results.sort((a, b) => (a.sourceType === "academic" ? -1 : b.sourceType === "academic" ? 1 : 0));
    } else if (category === "news") {
      results.sort((a, b) => (a.sourceType === "news" ? -1 : b.sourceType === "news" ? 1 : 0));
    } else if (category === "docs") {
      results.sort((a, b) => (a.sourceType === "tech_community" || a.domain.includes("doc") ? -1 : 0));
    }

    const relatedQuestions = buildRelatedQuestions(
      rawQuery,
      category,
      results.map((r) => r.title)
    );

    return res.json({
      success: true,
      query: rawQuery,
      category,
      summary: grounded.reply,
      results: results.slice(0, 14),
      relatedQuestions,
      modelUsed: grounded.modelUsed,
      executionMode: grounded.executionMode,
      timestamp: grounded.timestamp || new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || "Global web search failed.",
    });
  }
});

// Follow-up question grounded in retrieved web search sources
app.post("/api/web/search/followup", async (req: Request, res: Response) => {
  try {
    const query = String(req.body?.query || "").trim();
    const question = String(req.body?.question || "").trim();
    const summary = String(req.body?.summary || "").trim();
    const sources: NormalizedWebSource[] = Array.isArray(req.body?.sources) ? req.body.sources : [];

    if (!question) {
      return res.status(400).json({ success: false, error: "Follow-up question is required." });
    }

    const followUpPrompt = buildFollowUpPrompt({
      query: query || question,
      question,
      summary,
      sources,
    });

    const result = await executeGroundedQuery({
      prompt: followUpPrompt,
      preferredModel: PRIMARY_GEMINI_MODEL,
      enableNativeSearch: true,
      searchQueries: [query ? `${query} ${question}` : question],
    });

    return res.json({
      success: true,
      answer: result.reply,
      sources: result.sources,
      modelUsed: result.modelUsed,
      timestamp: result.timestamp,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || "Follow-up synthesis failed.",
    });
  }
});

// Live Google-Grounded Web Search & URL Context Research (Non-Streaming)
app.post("/api/web/research", async (req: Request, res: Response) => {
  try {
    const prompt = String(req.body?.prompt || req.body?.query || "").trim();
    const mode = req.body?.mode;
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const preferredModel = typeof req.body?.preferredModel === "string" ? req.body.preferredModel : undefined;
    const strictWebOnly = Boolean(req.body?.strictWebOnly);

    const result = await runLiveResearch({
      prompt,
      mode,
      history,
      preferredModel,
      strictWebOnly,
    });

    return res.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    const status = typeof err?.httpStatus === "number" ? err.httpStatus : 500;
    return res.status(status).json({
      success: false,
      ...(err?.code ? { code: err.code } : {}),
      error: err?.message || "Live Google Search grounding request failed.",
    });
  }
});

// Strict Web-Grounded Direct Question Endpoint (defaults to strictWebOnly = true)
app.post("/api/web/ask", async (req: Request, res: Response) => {
  try {
    const prompt = String(req.body?.prompt || req.body?.query || req.body?.question || "").trim();
    const mode = req.body?.mode;
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const preferredModel = typeof req.body?.preferredModel === "string" ? req.body.preferredModel : undefined;
    const strictWebOnly = req.body?.strictWebOnly !== false;

    const result = await runLiveResearch({
      prompt,
      mode,
      history,
      preferredModel,
      strictWebOnly,
    });

    return res.json({
      success: true,
      strictWebOnly,
      ...result,
    });
  } catch (err: any) {
    const status = typeof err?.httpStatus === "number" ? err.httpStatus : 500;
    return res.status(status).json({
      success: false,
      ...(err?.code ? { code: err.code } : {}),
      error: err?.message || "Live web question failed.",
    });
  }
});

// Live Google-Grounded Web Search & URL Context Research (Streaming SSE)
app.post("/api/web/research/stream", streamAiRateLimiter, async (req: Request, res: Response) => {
  const prompt = String(req.body?.prompt || req.body?.query || "").trim();
  const mode = req.body?.mode;
  const history = Array.isArray(req.body?.history) ? req.body.history : [];
  const preferredModel = typeof req.body?.preferredModel === "string" ? req.body.preferredModel : undefined;
  const strictWebOnly = Boolean(req.body?.strictWebOnly);

  if (!prompt) {
    return res.status(400).json({ success: false, error: "Search prompt is required." });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  res.write(": stream-open\n\n");

  let closed = false;
  res.on("close", () => {
    if (!res.writableEnded) {
      closed = true;
    }
  });

  await streamLiveResearch(
    { prompt, mode, history, preferredModel, strictWebOnly },
    {
      onChunk: (textChunk) => {
        if (!closed) {
          res.write(`data: ${JSON.stringify({ chunk: textChunk })}\n\n`);
        }
      },
      onDone: (payload) => {
        if (!closed) {
          res.write(
            `data: ${JSON.stringify({
              done: true,
              strictWebOnly,
              ...payload,
            })}\n\n`
          );
          res.end();
        }
      },
      onError: (errInfo) => {
        if (!closed) {
          res.write(
            `data: ${JSON.stringify({
              error: errInfo.message,
              status: errInfo.status,
              ...(errInfo.status === 422 ? { code: "STRICT_WEB_GATEKEEPER_BLOCKED" } : {}),
            })}\n\n`
          );
          res.end();
        }
      },
    }
  );
});

// Universal Multi-Provider Geocoder Endpoint (Open-Meteo + Photon OSM + Wikipedia GeoSearch)
app.all("/api/maps/geocode", async (req: Request, res: Response) => {
  const q = String(req.query?.q || req.body?.q || req.body?.query || "").trim();
  if (!q) {
    return res.status(400).json({ success: false, error: "Location query parameter q is required." });
  }
  try {
    const geo = await geocodeLocationUniversal(q);
    if (!geo) {
      return res.status(404).json({
        success: false,
        error: `No geographic coordinates found for "${q}". Try a city, landmark, station, or "lat,lng".`,
      });
    }
    return res.json({
      success: true,
      name: geo.label,
      lat: geo.lat,
      lng: geo.lon,
      provider: geo.provider,
    });
  } catch (err: any) {
    return res.status(503).json({
      success: false,
      error: err?.message || `Unable to geocode "${q}" right now.`,
    });
  }
});

// Directions, Distance & Route Calculator (Haversine + Live OSRM / Google Routes v2 API)
app.post("/api/maps/route", async (req: Request, res: Response) => {
  try {
    const originRaw = String(req.body?.origin || "").trim();
    const destinationRaw = String(req.body?.destination || "").trim();
    const modeRaw = String(req.body?.mode || "driving").toLowerCase();
    const mode: TravelMode = (modeRaw === "cycling" || modeRaw === "walking" ? modeRaw : "driving") as TravelMode;

    if (!originRaw || !destinationRaw) {
      return res.status(400).json({ success: false, error: "Both origin and destination are required." });
    }

    const geocodePlace = async (input: string, provided?: { lat?: number; lng?: number }) => {
      if (provided && typeof provided.lat === "number" && typeof provided.lng === "number") {
        return { name: input, lat: provided.lat, lng: provided.lng };
      }
      const geo = await geocodeLocationUniversal(input);
      if (!geo) {
        throw new Error(`Could not locate coordinates for "${input}". Try a city, landmark, or "lat,lng".`);
      }
      return {
        name: geo.label,
        lat: geo.lat,
        lng: geo.lon,
      };
    };

    const [originLoc, destLoc] = await Promise.all([
      geocodePlace(originRaw, req.body?.originCoords),
      geocodePlace(destinationRaw, req.body?.destinationCoords),
    ]);

    const haversineKm = calculateHaversineKm(originLoc.lat, originLoc.lng, destLoc.lat, destLoc.lng);
    const haversineMiles = kmToMiles(haversineKm);
    const googleMapsDirectionsUrl = buildGoogleMapsDirectionsUrl(originLoc.name, destLoc.name, mode);

    // Try Google Routes API v2 first if server key is valid and non-placeholder
    const gmapsServerKey = (process.env.GOOGLE_MAPS_API_KEY || "").trim();
    const gmapsKeyValidation = validateApiKeyValue(gmapsServerKey, {
      envVarName: "GOOGLE_MAPS_API_KEY",
      provider: "google",
    });
    if (gmapsKeyValidation.valid) {
      try {
        const travelMode = mode === "cycling" ? "BICYCLE" : mode === "walking" ? "WALK" : "DRIVE";
        const routesRes = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": gmapsServerKey,
            "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.legs.steps.distanceMeters,routes.legs.steps.staticDuration,routes.legs.steps.navigationInstruction",
          },
          body: JSON.stringify({
            origin: { location: { latLng: { latitude: originLoc.lat, longitude: originLoc.lng } } },
            destination: { location: { latLng: { latitude: destLoc.lat, longitude: destLoc.lng } } },
            travelMode,
          }),
          signal: AbortSignal.timeout(6500),
        });
        if (routesRes.ok) {
          const parsedGoogle = parseGoogleRoutesApiResponse(await routesRes.json());
          if (parsedGoogle) {
            return res.json({
              success: true,
              origin: originLoc,
              destination: destLoc,
              mode,
              haversineKm,
              haversineMiles,
              ...parsedGoogle,
              routeSource: "google-routes-v2",
              isStraightLineEstimate: false,
              googleMapsDirectionsUrl,
            });
          }
        }
      } catch {}
    }

    // Try OSRM public live road router
    const osrmProfile = mode === "cycling" ? "bike" : mode === "walking" ? "foot" : "driving";
    try {
      const osrmUrl = `https://router.project-osrm.org/route/v1/${osrmProfile}/${originLoc.lng},${originLoc.lat};${destLoc.lng},${destLoc.lat}?overview=false&steps=true`;
      const osrmRes = await fetch(osrmUrl, {
        headers: { "User-Agent": "SarvagyaMapsRouter/1.0" },
        signal: AbortSignal.timeout(6500),
      });
      if (osrmRes.ok) {
        const parsedOsrm = parseOsrmRouteResponse(await osrmRes.json());
        if (parsedOsrm) {
          return res.json({
            success: true,
            origin: originLoc,
            destination: destLoc,
            mode,
            haversineKm,
            haversineMiles,
            ...parsedOsrm,
            routeSource: "osrm-live-road",
            isStraightLineEstimate: false,
            googleMapsDirectionsUrl,
          });
        }
      }
    } catch {}

    // Honest fallback if no overland road connects origin and destination (e.g. transoceanic or rate-limited)
    const fallbackSec = estimateFallbackDurationSeconds(haversineKm, mode);
    return res.json({
      success: true,
      origin: originLoc,
      destination: destLoc,
      mode,
      haversineKm,
      haversineMiles,
      distanceKm: haversineKm,
      distanceMiles: haversineMiles,
      durationSeconds: fallbackSec,
      durationFormatted: formatDurationSeconds(fallbackSec),
      steps: [],
      routeSource: "geodesic-estimate",
      isStraightLineEstimate: true,
      note: "No continuous drivable road segment returned (transoceanic corridor or public router busy). Showing exact Haversine straight-line distance and average-speed estimate.",
      googleMapsDirectionsUrl,
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || "Failed to calculate route.",
    });
  }
});

// Gemini Decisions API Calibrated Routing Endpoint (gemini-decision-1, v1beta)
app.post("/api/decisions/route", async (req: Request, res: Response) => {
  try {
    const { input, query, routes } = req.body || {};
    const targetInput = String(input || query || "").trim();
    if (!targetInput) {
      return res.status(400).json({ success: false, error: "input is required for Decisions API evaluation." });
    }
    const decision = await evaluateRouteWithDecisionsApi({ input: targetInput, routes });
    return res.json({ success: true, ...decision });
  } catch (err: any) {
    const status = err?.statusCode || err?.status || (isQuotaOrRateLimitError(err) ? 429 : 502);
    return res.status(status).json({ success: false, error: err?.message || "Decisions API evaluation failed." });
  }
});

// Gemini Deep Research Agent (deep-research-preview-04-2026 + XHIGH Grounded Cascade)
app.post("/api/research/deep", heavyAiRateLimiter, async (req: Request, res: Response) => {
  try {
    const { query, topic, allowPowerhouseFallback = true } = req.body || {};
    const researchPrompt = String(query || topic || "").trim();
    if (!researchPrompt) {
      return res.status(400).json({ success: false, error: "query is required for Deep Research." });
    }

    const deepModel = "deep-research-preview-04-2026";
    if (!isModelRateLimited(deepModel) && isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      try {
        const apiKey = getSanitizedGeminiApiKey();
        const deepRes = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/interactions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
              "User-Agent": "aistudio-build",
            },
            body: JSON.stringify({
              agent: deepModel,
              input: researchPrompt,
              background: true,
              store: true,
            }),
            signal: AbortSignal.timeout(2500),
          }
        );
        const interaction: any = await deepRes.json().catch(() => ({}));
        if (!deepRes.ok) {
          const agentErr: any = new Error(
            interaction?.error?.message || `Deep Research agent returned HTTP ${deepRes.status}.`
          );
          agentErr.status = deepRes.status;
          throw agentErr;
        }
        if (interaction?.id) {
          return res.json({
            success: true,
            interactionId: interaction.id,
            status: interaction.status || "in_progress",
            mode: "deep-research-agent",
            timestamp: new Date().toISOString(),
          });
        }
      } catch (agentErr: any) {
        if (shouldCooldownModel(agentErr)) {
          markModelRateLimited(deepModel, getEffectiveCooldownDurationMs(agentErr, deepModel), agentErr);
        }
        if (!allowPowerhouseFallback) {
          const st = extractErrorHttpStatus(agentErr, 502);
          return res.status(st).json({
            success: false,
            ...(st === 429 ? { requiresPaidKey: true } : {}),
            error: formatFriendlyGeminiError(agentErr, "Deep Research agent unavailable."),
          });
        }
      }
    }

    const result = await executeGeminiMasterPowerhouse({
      prompt: researchPrompt,
      systemInstruction:
        "Conduct a comprehensive, citation-backed Deep Research report on the user's topic. Include structured findings, primary evidence, quantitative context, and open questions.",
      model: FAST_LIVE_FALLBACK_GEMINI_MODEL,
      enableSearch: true,
      thinkingLevel: ThinkingLevel.MINIMAL,
    });

    return res.json({
      success: true,
      status: "completed",
      mode: "gemini-xhigh-powerhouse",
      modelUsed: result.modelUsed,
      report: result.reply,
      sources: result.sources,
      timestamp: result.timestamp,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Deep research failed." });
  }
});

app.get("/api/research/deep/:id", async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id || "").trim();
    const apiKey = getSanitizedGeminiApiKey();
    const pollRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/interactions/${encodeURIComponent(id)}`,
      {
        headers: { "x-goog-api-key": apiKey, "User-Agent": "aistudio-build" },
        signal: AbortSignal.timeout(10_000),
      }
    );
    const interaction: any = await pollRes.json().catch(() => ({}));
    if (!pollRes.ok) {
      const pollErr: any = new Error(
        interaction?.error?.message || `Failed to poll Deep Research job (HTTP ${pollRes.status}).`
      );
      pollErr.status = pollRes.status;
      throw pollErr;
    }
    const extracted = extractDeepResearchOutput(interaction);
    return res.json({
      success: true,
      interactionId: interaction?.id || id,
      status: interaction?.status || "unknown",
      report: extracted.report || undefined,
      thoughts: extracted.thoughts,
      sources: extracted.citations.map((c) => ({ title: c.title, uri: c.url })),
      error: interaction?.error?.message || interaction?.error || undefined,
      mode: "deep-research-agent",
    });
  } catch (err: any) {
    const st = extractErrorHttpStatus(err, 502);
    return res.status(st).json({
      success: false,
      error: formatFriendlyGeminiError(err, "Failed to poll Deep Research interaction."),
    });
  }
});

// Semantic Memory Multimodal Vector Matching (gemini-embedding-2 across text, image, audio, PDF)
app.post("/api/embeddings/match", async (req: Request, res: Response) => {
  try {
    const { query, queryMedia, items, limit = 12 } = req.body || {};
    const q = String(query || "").trim();
    const hasQueryMedia = Boolean(queryMedia?.data && queryMedia?.mimeType);
    if (!q && !hasQueryMedia) {
      return res.status(400).json({ success: false, error: "query or queryMedia is required for semantic matching." });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: "Non-empty items array is required for semantic matching." });
    }

    const cappedItems = items
      .slice(0, 40)
      .map((item: any, idx: number) => ({
        id: String(item?.id || `item-${idx}`),
        title: String(item?.title || ""),
        text: String(item?.text || item?.content || "").trim(),
        inlineData:
          item?.media?.data && item?.media?.mimeType
            ? { data: String(item.media.data), mimeType: String(item.media.mimeType) }
            : undefined,
      }))
      .filter((item) => item.text.length > 0 || Boolean(item.inlineData));

    if (cappedItems.length === 0) {
      return res.status(400).json({ success: false, error: "Provided items contain no searchable text or media." });
    }

    const hasAnyMedia = hasQueryMedia || cappedItems.some((it) => Boolean(it.inlineData));
    const vectors = hasAnyMedia
      ? await embedMultimodalInputs([
          {
            text: q || undefined,
            inlineData: hasQueryMedia ? { data: String(queryMedia.data), mimeType: String(queryMedia.mimeType) } : undefined,
          },
          ...cappedItems.map((it) => ({
            title: it.title,
            text: it.text || undefined,
            inlineData: it.inlineData,
          })),
        ])
      : await embedTexts([q, ...cappedItems.map((it) => `${it.title ? it.title + ": " : ""}${it.text}`)]);

    let queryVec: number[] | null = null;
    let itemEmbeddings: Map<string, number[]> | null = null;

    if (vectors && vectors.length === cappedItems.length + 1) {
      queryVec = vectors[0];
      itemEmbeddings = new Map();
      cappedItems.forEach((it, idx) => {
        itemEmbeddings!.set(it.id, vectors[idx + 1]);
      });
    }

    const ranked = rankBySemanticScore(q, cappedItems, queryVec, itemEmbeddings);
    const byId = new Map(cappedItems.map((it) => [it.id, it]));
    const maxCount = Math.max(1, Math.min(Number(limit) || 12, cappedItems.length));

    return res.json({
      success: true,
      query: q,
      multimodal: hasAnyMedia,
      model: vectors ? "gemini-embedding-2" : "lexical-fallback",
      usedEmbeddings: Boolean(vectors),
      matches: ranked.slice(0, maxCount).map((r) => ({
        ...r,
        title: byId.get(r.id)?.title || "",
        hasMedia: Boolean(byId.get(r.id)?.inlineData),
        excerpt: (byId.get(r.id)?.text || "[Media asset]").slice(0, 260),
      })),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Semantic matching failed." });
  }
});

// Gemini Decisions API Flexible Evaluator (noul, choice, score via gemini-decision-1)
app.post("/api/decisions/evaluate", async (req: Request, res: Response) => {
  try {
    const { input, questions } = req.body || {};
    const targetInput = String(input || "").trim();
    if (!targetInput) {
      return res.status(400).json({ success: false, error: "input is required for Decisions evaluation." });
    }
    if (!Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({ success: false, error: "At least one evaluation question is required." });
    }
    const result = await evaluateDecisionWithGemini({ input: targetInput, questions });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    const status = err?.statusCode || err?.status || (isQuotaOrRateLimitError(err) ? 429 : 502);
    return res.status(status).json({ success: false, error: err?.message || "Decisions evaluation failed." });
  }
});

// Gemini Decisions API Batch Sort & Rank Endpoint (gemini-decision-1)
app.post("/api/decisions/rank", async (req: Request, res: Response) => {
  try {
    const { items, criterion, rubricLevels } = req.body || {};
    const result = await rankBatchWithDecisionsApi({ items, criterion, rubricLevels });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    const status = err?.statusCode || err?.status || (isQuotaOrRateLimitError(err) ? 429 : 502);
    return res.status(status).json({ success: false, error: err?.message || "Decisions batch ranking failed." });
  }
});

// Google Ecosystem Directory (Full Registry + Honest Status Filter)
app.get("/api/google/ecosystem", (req: Request, res: Response) => {
  const q = typeof req.query.q === "string" ? req.query.q : "";
  const category = typeof req.query.category === "string" ? req.query.category : "ALL";
  const status = typeof req.query.status === "string" ? req.query.status : "ALL";

  const filtered = filterGoogleEcosystemServices({
    query: q,
    category: category as any,
    status: status as any,
  });

  return res.json({
    success: true,
    total: filtered.length,
    registryTotal: GOOGLE_ECOSYSTEM_REGISTRY.length,
    legacyAppCount: GOOGLE_ECOSYSTEM_APPS.length,
    summary: summarizeEcosystemStatuses(GOOGLE_ECOSYSTEM_REGISTRY),
    apps: filtered,
    attribution: "🇮🇳 Made in India • Created by Aryan Sharma",
  });
});

// Live Google PageSpeed Insights v5 Proxy (SSRF-Safe)
app.post("/api/dev/pagespeed", async (req: Request, res: Response) => {
  try {
    const rawUrl = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    const strategy = req.body?.strategy === "desktop" ? "desktop" : "mobile";
    if (!rawUrl) {
      return res.status(400).json({ success: false, error: "A valid public HTTP/HTTPS URL is required." });
    }

    const normalizedInput = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const parsedUrl = await validatePublicHttpUrl(normalizedInput);

    const buildPsiParams = (key?: string) => {
      const apiParams = new URLSearchParams({
        url: parsedUrl.toString(),
        strategy,
      });
      apiParams.append("category", "PERFORMANCE");
      apiParams.append("category", "ACCESSIBILITY");
      apiParams.append("category", "BEST_PRACTICES");
      apiParams.append("category", "SEO");
      if (key) apiParams.set("key", key);
      return apiParams;
    };

    const callPsi = async (key?: string): Promise<{ psiRes: globalThis.Response | null; psiJson: any }> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), key ? 11000 : 6500);
      try {
        const psiRes = await fetch(
          `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${buildPsiParams(key).toString()}`,
          { signal: controller.signal }
        );
        const psiJson: any = await psiRes.json().catch(() => ({}));
        return { psiRes, psiJson };
      } catch {
        return { psiRes: null, psiJson: null };
      } finally {
        clearTimeout(timer);
      }
    };

    const explicitPsiRaw = (process.env.GOOGLE_PAGESPEED_API_KEY || "").trim();
    const explicitPsiEval = validateApiKeyValue(explicitPsiRaw, {
      envVarName: "GOOGLE_PAGESPEED_API_KEY",
      provider: "google",
    });
    const genericGoogleRaw = (process.env.GOOGLE_API_KEY || "").trim();
    const genericGoogleEval = validateApiKeyValue(genericGoogleRaw, {
      envVarName: "GOOGLE_API_KEY",
      provider: "google",
    });
    const validPsiKey = explicitPsiEval.valid
      ? explicitPsiRaw
      : genericGoogleEval.valid
      ? genericGoogleRaw
      : undefined;
    let { psiRes, psiJson } = await callPsi(validPsiKey);

    if ((!psiRes || !psiRes.ok) && validPsiKey && psiRes?.status === 400) {
      ({ psiRes, psiJson } = await callPsi(undefined));
    }

    if (psiRes?.ok && psiJson?.lighthouseResult?.categories) {
      const categories = psiJson.lighthouseResult.categories || {};
      const audits = psiJson.lighthouseResult.audits || {};
      const scoreOf = (key: string) =>
        typeof categories[key]?.score === "number" ? Math.round(categories[key].score * 100) : null;

      return res.json({
        success: true,
        probeSource: "google-pagespeed-insights-v5",
        url: psiJson?.id || parsedUrl.toString(),
        strategy,
        fetchTime: psiJson?.analysisUTCTimestamp || new Date().toISOString(),
        scores: {
          performance: scoreOf("performance"),
          accessibility: scoreOf("accessibility"),
          bestPractices: scoreOf("best-practices"),
          seo: scoreOf("seo"),
        },
        metrics: {
          firstContentfulPaint: audits["first-contentful-paint"]?.displayValue || "N/A",
          largestContentfulPaint: audits["largest-contentful-paint"]?.displayValue || "N/A",
          cumulativeLayoutShift: audits["cumulative-layout-shift"]?.displayValue || "N/A",
          totalBlockingTime: audits["total-blocking-time"]?.displayValue || "N/A",
          speedIndex: audits["speed-index"]?.displayValue || "N/A",
        },
      });
    }

    // Live direct HTTP/DOM Lighthouse probe fallback (safely follows up to 3 validated HTTPS redirects)
    const tStart = performance.now();
    const probeController = new AbortController();
    const probeTimer = setTimeout(() => probeController.abort(), 8500);
    try {
      let currentUrl = parsedUrl;
      let pageRes: globalThis.Response | null = null;
      let tHeaders = performance.now();
      for (let hop = 0; hop < 4; hop++) {
        pageRes = await fetch(currentUrl.toString(), {
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; SarvagyaLighthouseProbe/1.0)",
            Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
          },
          redirect: "manual",
          signal: probeController.signal,
        });
        if (pageRes.status >= 300 && pageRes.status < 400) {
          const location = pageRes.headers.get("location");
          if (!location) break;
          currentUrl = await validatePublicHttpUrl(new URL(location, currentUrl).toString());
          continue;
        }
        break;
      }
      tHeaders = performance.now();
      let html = "";
      if (pageRes && pageRes.status >= 200 && pageRes.status < 400) {
        html = await pageRes.text();
      }
      const tEnd = performance.now();
      clearTimeout(probeTimer);

      if (!pageRes || (!pageRes.ok && pageRes.status >= 400)) {
        return res.status(502).json({
          success: false,
          error: `Target URL returned HTTP ${pageRes?.status ?? 502}.`,
        });
      }

      const headersMap: Record<string, string> = {};
      pageRes.headers.forEach((v, k) => {
        headersMap[k.toLowerCase()] = v;
      });
      const measured = auditHtmlTelemetry({
        url: currentUrl.toString(),
        html,
        headers: headersMap,
        ttfbMs: Math.max(10, tHeaders - tStart),
        totalMs: Math.max(15, tEnd - tStart),
        byteLength: Buffer.byteLength(html || "", "utf8"),
        strategy,
      });

      return res.json({
        success: true,
        probeSource: "live-http-dom-probe",
        note:
          psiRes?.status === 429
            ? "Google PageSpeed public anonymous quota exhausted; showing live HTTP & DOM Lighthouse probe metrics."
            : "Google PageSpeed API timed out; showing live direct HTTP & DOM Lighthouse probe metrics.",
        ...measured,
      });
    } catch (probeErr: any) {
      clearTimeout(probeTimer);
      throw probeErr;
    }
  } catch (err: any) {
    const classified = classifyUrlFetchError(err);
    return res.status(classified.status).json({
      success: false,
      error: classified.message,
      code: classified.code,
    });
  }
});

// YouTube Official Discovery, Data API v3, oEmbed Metadata & AI Study Research
app.post("/api/youtube/research", async (req: Request, res: Response) => {
  try {
    const query =
      typeof req.body?.query === "string"
        ? req.body.query.trim()
        : typeof req.body?.question === "string"
        ? req.body.question.trim()
        : "";
    const videoUrl =
      typeof req.body?.videoUrl === "string"
        ? req.body.videoUrl.trim()
        : typeof req.body?.url === "string"
        ? req.body.url.trim()
        : "";

    if (!query && !videoUrl) {
      return res.status(400).json({ success: false, error: "Provide a YouTube URL or research topic." });
    }

    let oembed: {
      title: string;
      authorName: string;
      authorUrl?: string;
      thumbnailUrl?: string;
      providerName: string;
      canonicalUrl: string;
    } | null = null;
    let oembedNotice: string | null = null;
    let parsedVideoId: string | null = null;

    if (videoUrl) {
      const parsed = new URL(/^https?:\/\//i.test(videoUrl) ? videoUrl : `https://${videoUrl}`);
      const host = parsed.hostname.toLowerCase();
      const allowedHosts = ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "music.youtube.com"];
      if (!allowedHosts.includes(host)) {
        return res.status(400).json({
          success: false,
          error: "Only official youtube.com or youtu.be URLs are permitted.",
        });
      }

      if (host === "youtu.be") {
        parsedVideoId = parsed.pathname.replace(/^\/+/, "").split("/")[0] || null;
      } else if (parsed.searchParams.get("v")) {
        parsedVideoId = parsed.searchParams.get("v");
      } else {
        const pathMatch = parsed.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/i);
        if (pathMatch?.[1]) parsedVideoId = pathMatch[1];
      }

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const oRes = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.toString())}&format=json`,
          { signal: controller.signal }
        );
        clearTimeout(timer);
        if (oRes.ok) {
          const data: any = await oRes.json();
          oembed = {
            title: data.title || "YouTube Video",
            authorName: data.author_name || "YouTube Creator",
            authorUrl: data.author_url,
            thumbnailUrl: data.thumbnail_url,
            providerName: data.provider_name || "YouTube",
            canonicalUrl: parsed.toString(),
          };
        } else {
          oembedNotice = `YouTube oEmbed returned HTTP ${oRes.status} (video may restrict embedding or be private).`;
        }
      } catch (err: any) {
        oembedNotice = err?.message || "Could not fetch YouTube oEmbed metadata.";
      }
    }

    const ytKeyEval = evaluateEnvVariable("YOUTUBE_DATA_API_KEY", "api_key_google");
    const ytApiKey = ytKeyEval.configured ? (process.env.YOUTUBE_DATA_API_KEY || "").trim() : "";
    let youtubeDataApiConfigured = ytKeyEval.configured;
    let youtubeDataApiStatus: string = ytKeyEval.status;
    let youtubeDataApi: {
      configured: boolean;
      videoDetails?: {
        videoId: string;
        title: string;
        channelTitle: string;
        publishedAt: string | null;
        duration: string | null;
        viewCount: number | null;
        likeCount: number | null;
        commentCount: number | null;
        descriptionSnippet: string | null;
      } | null;
      searchResults?: Array<{
        videoId: string;
        title: string;
        channelTitle: string;
        publishedAt: string | null;
        thumbnailUrl: string | null;
        url: string;
      }>;
      error?: string;
    } | null = null;

    if (youtubeDataApiConfigured) {
      const ytStart = Date.now();
      try {
        if (parsedVideoId) {
          const ytRes = await fetch(
            `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(
              parsedVideoId
            )}&key=${encodeURIComponent(ytApiKey)}`,
            { signal: AbortSignal.timeout(6500) }
          );
          const ytJson: any = await ytRes.json().catch(() => ({}));
          apiUsageMetrics.recordCall({
            serviceId: "google_youtube_data_api",
            ok: ytRes.ok,
            latencyMs: Date.now() - ytStart,
            statusCode: ytRes.status,
            error: !ytRes.ok ? ytJson?.error?.message || `HTTP ${ytRes.status}` : null,
          });
          if (ytRes.ok && Array.isArray(ytJson?.items) && ytJson.items[0]) {
            const item = ytJson.items[0];
            youtubeDataApi = {
              configured: true,
              videoDetails: {
                videoId: parsedVideoId,
                title: String(item?.snippet?.title || oembed?.title || "YouTube Video"),
                channelTitle: String(item?.snippet?.channelTitle || oembed?.authorName || "YouTube Creator"),
                publishedAt: item?.snippet?.publishedAt ? String(item.snippet.publishedAt) : null,
                duration: item?.contentDetails?.duration ? String(item.contentDetails.duration) : null,
                viewCount: item?.statistics?.viewCount !== undefined ? Number(item.statistics.viewCount) : null,
                likeCount: item?.statistics?.likeCount !== undefined ? Number(item.statistics.likeCount) : null,
                commentCount: item?.statistics?.commentCount !== undefined ? Number(item.statistics.commentCount) : null,
                descriptionSnippet: item?.snippet?.description
                  ? String(item.snippet.description).slice(0, 320)
                  : null,
              },
            };
          } else if (!ytRes.ok) {
            const rawErrMsg = String(ytJson?.error?.message || "");
            if (/api key not valid|keyinvalid|accessnotconfigured/i.test(rawErrMsg)) {
              youtubeDataApiConfigured = false;
              youtubeDataApiStatus = "FALLBACK_SEARCH";
            } else {
              youtubeDataApi = {
                configured: true,
                error: rawErrMsg || `YouTube Data API v3 returned HTTP ${ytRes.status}`,
              };
            }
          }
        } else if (query) {
          const ytRes = await fetch(
            `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=4&q=${encodeURIComponent(
              query
            )}&key=${encodeURIComponent(ytApiKey)}`,
            { signal: AbortSignal.timeout(6500) }
          );
          const ytJson: any = await ytRes.json().catch(() => ({}));
          apiUsageMetrics.recordCall({
            serviceId: "google_youtube_data_api",
            ok: ytRes.ok,
            latencyMs: Date.now() - ytStart,
            statusCode: ytRes.status,
            error: !ytRes.ok ? ytJson?.error?.message || `HTTP ${ytRes.status}` : null,
          });
          if (ytRes.ok && Array.isArray(ytJson?.items)) {
            youtubeDataApi = {
              configured: true,
              searchResults: ytJson.items
                .filter((it: any) => it?.id?.videoId)
                .map((it: any) => ({
                  videoId: String(it.id.videoId),
                  title: String(it?.snippet?.title || "YouTube Video"),
                  channelTitle: String(it?.snippet?.channelTitle || "YouTube Creator"),
                  publishedAt: it?.snippet?.publishedAt ? String(it.snippet.publishedAt) : null,
                  thumbnailUrl: it?.snippet?.thumbnails?.medium?.url || it?.snippet?.thumbnails?.default?.url || null,
                  url: `https://www.youtube.com/watch?v=${encodeURIComponent(String(it.id.videoId))}`,
                })),
            };
          } else if (!ytRes.ok) {
            const rawErrMsg = String(ytJson?.error?.message || "");
            if (/api key not valid|keyinvalid|accessnotconfigured/i.test(rawErrMsg)) {
              youtubeDataApiConfigured = false;
              youtubeDataApiStatus = "FALLBACK_SEARCH";
            } else {
              youtubeDataApi = {
                configured: true,
                error: rawErrMsg || `YouTube Data API v3 returned HTTP ${ytRes.status}`,
              };
            }
          }
        }
      } catch (ytErr: any) {
        apiUsageMetrics.recordCall({
          serviceId: "google_youtube_data_api",
          ok: false,
          latencyMs: Date.now() - ytStart,
          error: ytErr?.message || "YouTube Data API v3 probe failed",
        });
        youtubeDataApiConfigured = false;
        youtubeDataApiStatus = "FALLBACK_SEARCH";
      }
    }

    const ytTitleContext = youtubeDataApi?.videoDetails?.title || oembed?.title;
    const ytChannelContext = youtubeDataApi?.videoDetails?.channelTitle || oembed?.authorName;
    const researchPrompt = ytTitleContext
      ? `Create a structured educational study guide and research briefing for this YouTube video:
Title: "${ytTitleContext}"
Channel: ${ytChannelContext || "YouTube Creator"}
${oembed?.canonicalUrl ? `URL: ${oembed.canonicalUrl}` : ""}
${youtubeDataApi?.videoDetails?.descriptionSnippet ? `Description Excerpt: ${youtubeDataApi.videoDetails.descriptionSnippet}` : ""}
${query ? `User Focus: ${query}` : ""}
Summarize key concepts covered on this topic, recommended prerequisite knowledge, and study questions. Cite web sources where applicable.`
      : `Research official YouTube channels, educational lectures, talks, and curated learning resources on: "${query}".
Provide structured recommendations, key takeaways to look for, and cited official YouTube/educational links via Google Search grounding.`;

    const aiResult = await executeGroundedQuery({
      prompt: researchPrompt,
      preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
      enableNativeSearch: true,
      searchQueries: ytTitleContext ? [ytTitleContext, query || ytChannelContext || ""] : query ? [`${query} youtube`, query] : undefined,
    });

    const extraYtSources = (youtubeDataApi?.searchResults || []).map((item) => ({
      title: `${item.title} (${item.channelTitle})`,
      uri: item.url,
    }));
    if (extraYtSources.length === 0 && query) {
      extraYtSources.push({
        title: `YouTube Live Search: ${query}`,
        uri: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      });
    }

    return res.json({
      success: true,
      oembed,
      oembedNotice,
      youtubeDataApiConfigured,
      youtubeDataApiStatus,
      youtubeDataApi:
        youtubeDataApi ||
        (youtubeDataApiConfigured
          ? null
          : {
              configured: false,
              status: youtubeDataApiStatus,
            }),
      summary: aiResult.reply,
      sources: mergeUniqueSources(extraYtSources, aiResult.sources || []),
      modelUsed: aiResult.modelUsed,
      timestamp: aiResult.timestamp,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || "YouTube research failed.",
    });
  }
});

// Grounded AI Daily Briefing
app.post("/api/briefing/daily", async (req: Request, res: Response) => {
  try {
    const focus = typeof req.body?.focus === "string" && req.body.focus.trim()
      ? req.body.focus.trim()
      : "Google AI & Workspace updates, technology, science, and global markets";
    const today = new Date().toISOString().split("T")[0];

    const result = await executeGroundedQuery({
      prompt: `Generate a concise, factual Daily Executive Briefing for today (${today}) grounded strictly in today's verified live headlines and updates on: ${focus}.
Organize into 4 crisp sections with Markdown headings:
1. Top AI & Google Ecosystem Developments
2. Science & Technology Highlights
3. Markets & Macro Snapshot
4. Suggested Focus Priorities for Today
Cite verified live sources cleanly inline. Only report current 2026 developments verified in the live web telemetry.`,
      preferredModel: PRIMARY_GEMINI_MODEL,
      enableNativeSearch: true,
      searchQueries: ["Google AI Gemini", "technology science stock market news"],
    });

    return res.json({
      success: true,
      date: today,
      focus,
      briefing: result.reply,
      sources: result.sources || [],
      modelUsed: result.modelUsed,
      timestamp: result.timestamp,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to generate grounded daily briefing.",
    });
  }
});

// Live Stateful Notifications Aggregation (user-private items only returned when authenticated)
app.get("/api/notifications/summary", (req: AuthenticatedRequest, res: Response) => {
  try {
    const items: Array<{
      id: string;
      title: string;
      message: string;
      severity: "info" | "warning" | "error" | "success";
      category: "workflow" | "system" | "security";
      timestamp: string;
      targetTab: "action-center" | "security" | "cloud-dev" | "workspace" | "dashboard";
    }> = [];

    let pendingApprovalCount = 0;

    if (req.authUser?.uid) {
      const snapshot = getActionCenterStoreForUser(req.authUser.uid).getSnapshot();
      const pendingApprovals = (snapshot.approvals || []).filter((a: any) => a.status === "PENDING");
      pendingApprovalCount = pendingApprovals.length;
      for (const appReq of pendingApprovals.slice(0, 6)) {
        items.push({
          id: `approval-${appReq.id}`,
          title: "Approval Required",
          message: `${appReq.title || appReq.summary || appReq.toolName || "Sensitive action"} is awaiting human sign-off.`,
          severity: "warning",
          category: "workflow",
          timestamp: appReq.createdAt || new Date().toISOString(),
          targetTab: "action-center",
        });
      }

      if (snapshot.policy?.emergencyStopActive) {
        items.push({
          id: "policy-killswitch",
          title: "Emergency Kill Switch Active",
          message: "Autonomous tool execution is paused by security policy.",
          severity: "error",
          category: "security",
          timestamp: new Date().toISOString(),
          targetTab: "action-center",
        });
      }
    }

    if (!isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      items.push({
        id: "sys-gemini-key",
        title: "Gemini Server Key Missing",
        message: "GEMINI_API_KEY is not configured in server environment.",
        severity: "error",
        category: "system",
        timestamp: new Date().toISOString(),
        targetTab: "security",
      });
    }

    if (!isPostgresConfigured()) {
      items.push({
        id: "sys-storage-mode",
        title: "Local Atomic Persistence Active",
        message: "Cloud SQL PostgreSQL URL is unconfigured; atomic JSON disk storage is active.",
        severity: "info",
        category: "system",
        timestamp: new Date().toISOString(),
        targetTab: "cloud-dev",
      });
    }

    return res.json({
      success: true,
      items,
      counts: {
        total: items.length,
        pendingApprovals: pendingApprovalCount,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      items: [],
      error: err?.message || "Failed to load notification summary.",
    });
  }
});

// Vision Frame Direct Analysis
app.post("/api/vision/analyze", async (req: Request, res: Response) => {
  try {
    const { imageBase64, prompt = "Analyze what you see in this live image frame with high precision." } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ success: false, error: "imageBase64 is required" });
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, "");
    const { response } = await generateContentSafe({
      contents: {
        parts: [
          {
            inlineData: {
              data: cleanBase64,
              mimeType: "image/jpeg",
            },
          },
          { text: prompt },
        ],
      },
    });

    return res.json({
      success: true,
      analysis: response.text,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Space & Satellites Live Telemetry (WhereTheISS + CelesTrak NORAD GP Keplerian Propagation)
app.get("/api/space/satellites", async (_req: Request, res: Response) => {
  try {
    const [issData, celestrakSats] = await Promise.all([
      getLiveISSTelemetry(),
      fetchCelesTrakSatellites([48274, 43013, 40697, 44804]), // Tiangong, NOAA-20, Sentinel-2A, Cartosat-3
    ]);

    const findSat = (catnr: number) => celestrakSats.find((s) => s.catnr === catnr);
    const tiangong = findSat(48274);
    const noaa20 = findSat(43013);
    const sentinel2a = findSat(40697);
    const cartosat3 = findSat(44804);

    const retrievedAt = new Date().toISOString();
    const satellites: any[] = [
      {
        id: "sat-iss",
        catnr: 25544,
        name: "International Space Station (ISS)",
        type: "satellite",
        lat: issData.latitude,
        lng: issData.longitude,
        altitude: issData.altitudeKm !== null ? `${issData.altitudeKm} km (Low Earth Orbit)` : "Unavailable",
        speed: issData.velocityKmh !== null ? `${issData.velocityKmh} km/h` : "Unavailable",
        status:
          issData.dataFreshness === "UNAVAILABLE"
            ? "Telemetry Unavailable"
            : issData.dataFreshness === "PROPAGATED_ESTIMATE"
            ? `Propagated Orbit (${issData.visibility})`
            : `Live Orbit (${String(issData.visibility || "DAYLIGHT").toUpperCase()})`,
        origin: "Global Space Station Alliance",
        destination: "Low Earth Orbit (LEO 51.6° Inclination)",
        details:
          issData.dataFreshness === "UNAVAILABLE"
            ? "Live ISS telemetry and CelesTrak backup are currently unreachable."
            : `Microgravity laboratory orbiting Earth every 92.6 minutes. ${issData.footprint !== null ? `Footprint radius: ${issData.footprint} km.` : "Propagated via CelesTrak NORAD GP elements."} ${issData.source}.`,
        operator: "NASA / ESA / JAXA / CSA / Roscosmos",
        liveTelemetry: issData,
        isLive: Boolean(issData.isLive),
        dataFreshness: issData.dataFreshness,
        epochIso: issData.epochIso || null,
        calculationMethod: issData.calculationMethod || null,
        retrievedAt,
      },
    ];

    const orbitalCatalog = [
      {
        id: "sat-cartosat3",
        sat: cartosat3,
        catnr: 44804,
        fallbackName: "ISRO Cartosat-3 Earth Observation",
        origin: "SDSC SHAR Sriharikota (PSLV-C47)",
        destination: "Sun-Synchronous Orbit (97.5°)",
        details: "ISRO Earth imaging satellite propagated via Keplerian equations from CelesTrak NORAD GP orbital elements.",
        operator: "ISRO / ISTRAC Bengaluru",
      },
      {
        id: "sat-tiangong",
        sat: tiangong,
        catnr: 48274,
        fallbackName: "Tiangong Space Station (CSS)",
        origin: "Wenchang Space Launch Site",
        destination: "Low Earth Orbit (41.5° Inclination)",
        details: "Crewed modular orbital station propagated via Keplerian equations from CelesTrak NORAD GP elements.",
        operator: "CNSA",
      },
      {
        id: "sat-noaa20",
        sat: noaa20,
        catnr: 43013,
        fallbackName: "NOAA-20 Polar Weather Satellite",
        origin: "Vandenberg Space Force Base",
        destination: "Sun-Synchronous Polar Orbit (98.7°)",
        details: "Joint Polar Satellite System weather observatory propagated from CelesTrak NORAD GP elements.",
        operator: "NOAA / NASA",
      },
      {
        id: "sat-sentinel2a",
        sat: sentinel2a,
        catnr: 40697,
        fallbackName: "Copernicus Sentinel-2A Multispectral",
        origin: "Guiana Space Centre (Kourou)",
        destination: "Sun-Synchronous Orbit (98.6°)",
        details: "ESA Copernicus wide-swath Earth monitoring mission propagated from CelesTrak NORAD GP elements.",
        operator: "ESA / Copernicus",
      },
    ];

    for (const item of orbitalCatalog) {
      if (item.sat) {
        satellites.push({
          id: item.id,
          catnr: item.catnr,
          name: `${item.fallbackName}`,
          type: "satellite",
          lat: item.sat.latitude,
          lng: item.sat.longitude,
          altitude: `${item.sat.altitudeKm} km (Inc ${item.sat.inclinationDeg}° · ${item.sat.orbitalPeriodMin}m period)`,
          speed: `${item.sat.velocityKmh} km/h`,
          status: `Propagated GP Orbit (Epoch ${item.sat.epochIso.slice(0, 16)}Z)`,
          origin: item.origin,
          destination: item.destination,
          details: item.details,
          operator: item.operator,
          isLive: false,
          dataFreshness: "PROPAGATED_ESTIMATE",
          elementSource: "CelesTrak NORAD GP",
          epochIso: item.sat.epochIso,
          calculationMethod: "keplerian_propagation",
          retrievedAt,
        });
      }
    }

    const liveOrbitalCount = satellites.filter((s) => s.isLive).length;
    const propagatedCount = satellites.filter((s) => s.dataFreshness === "PROPAGATED_ESTIMATE").length;
    return res.json({
      success: true,
      count: satellites.length,
      satellites,
      isLive: liveOrbitalCount > 0,
      dataFreshness:
        liveOrbitalCount > 0
          ? "LIVE_API"
          : propagatedCount > 0
          ? "PROPAGATED_ESTIMATE"
          : "UNAVAILABLE",
      source:
        celestrakSats.length > 0 && issData.isLive
          ? "WhereTheISS Real-Time API + CelesTrak NORAD GP Keplerian Propagator"
          : issData.isLive
          ? "WhereTheISS Real-Time API"
          : celestrakSats.length > 0
          ? "CelesTrak NORAD GP Keplerian Propagator (Propagated Estimate)"
          : "Satellite Telemetry Feeds Unavailable",
      timestamp: retrievedAt,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Transit Flights Live Radar (GET list via adsb.fi / adsb.lol / OpenSky; POST { flightNumber } callsign search & telemetry)
app.all(["/api/transit/flights", "/api/flights/live"], async (req: Request, res: Response) => {
  try {
    const flightNumberParam = String(
      req.body?.flightNumber || req.body?.route || req.body?.airport || req.body?.country || req.query?.flightNumber || ""
    ).trim();
    if (req.method === "POST" || flightNumberParam) {
      const target = flightNumberParam || "AI101";
      const lookup = await searchLiveFlightTelemetry(target);
      const formattedFlights = lookup.flights.map((f, idx) => ({
        id: `flt-${f.icao24 || idx}`,
        icao24: f.icao24,
        name: `${f.callsign} (${f.originCountry})`,
        callsign: f.callsign,
        type: "flight",
        lat: f.latitude,
        lng: f.longitude,
        altitude:
          f.altitudeMeters !== null
            ? `${f.altitudeMeters} m (${Math.round(f.altitudeMeters * 3.28084)} ft)`
            : "Unavailable",
        speed:
          f.velocityMps !== null
            ? `${Math.round(f.velocityMps * 3.6)} km/h (${Math.round(f.velocityMps * 1.94384)} knots)`
            : "Unavailable",
        heading: f.heading,
        status: f.onGround
          ? "Taxiing / On Ground"
          : `Airborne Cruising${f.heading !== null ? ` (HDG ${f.heading}°)` : ""}`,
        origin: f.originCountry,
        destination: "Airspace Corridor",
        operator: f.originCountry,
        lastContact: f.lastContact ? new Date(f.lastContact * 1000).toISOString() : null,
        isLive: lookup.isLive,
        dataFreshness: lookup.dataFreshness,
      }));
      return res.json({
        success: true,
        query: target,
        flightNumber: target,
        telemetry: lookup.telemetry,
        sources: lookup.sources,
        count: lookup.flights.length,
        flights: formattedFlights,
        aircraftTelemetry: lookup.flights,
        adsbSource: lookup.source,
        isLive: lookup.isLive,
        dataFreshness: lookup.dataFreshness,
        source: lookup.source,
        timestamp: new Date().toISOString(),
      });
    }

    const latNum = Number(req.query?.lat);
    const lonNum = Number(req.query?.lon);
    const bounds =
      Number.isFinite(latNum) && Number.isFinite(lonNum)
        ? { lamin: latNum - 10, lomin: lonNum - 10, lamax: latNum + 10, lomax: lonNum + 10 }
        : undefined;

    const flightFeed = await getLiveOpenSkyFlightsWithMeta(bounds);
    const flights = flightFeed.flights.map((f, idx) => ({
      id: `flt-${f.icao24 || idx}`,
      icao24: f.icao24,
      name: `${f.callsign} (${f.originCountry})`,
      callsign: f.callsign,
      type: "flight",
      lat: f.latitude,
      lng: f.longitude,
      altitude:
        f.altitudeMeters !== null
          ? `${f.altitudeMeters} m (${Math.round(f.altitudeMeters * 3.28084)} ft)`
          : "Unavailable",
      speed:
        f.velocityMps !== null
          ? `${Math.round(f.velocityMps * 3.6)} km/h (${Math.round(f.velocityMps * 1.94384)} knots)`
          : "Unavailable",
      heading: f.heading,
      status: f.onGround
        ? "Taxiing / On Ground"
        : `Airborne Cruising${f.heading !== null ? ` (HDG ${f.heading}°)` : ""}`,
      origin: f.originCountry,
      destination: "Airspace Corridor",
      details: flightFeed.isLive
        ? `Live ADS-B transponder telemetry from ${flightFeed.source}. ICAO24: ${f.icao24}${f.aircraftType ? ` (${f.aircraftType})` : ""}. Vertical rate: ${f.verticalRateMps !== null ? `${f.verticalRateMps} m/s` : "Unavailable"}.`
        : `ADS-B telemetry currently offline. ICAO24: ${f.icao24}.`,
      operator: f.originCountry,
      lastContact: f.lastContact ? new Date(f.lastContact * 1000).toISOString() : null,
      isLive: flightFeed.isLive,
      dataFreshness: flightFeed.dataFreshness,
    }));

    return res.json({
      success: true,
      count: flights.length,
      flights,
      isLive: flightFeed.isLive,
      dataFreshness: flightFeed.dataFreshness,
      degradedReason: flightFeed.degradedReason,
      source: flightFeed.source,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Transit Trains Schedule & Authoritative NTES + Web Status
app.get("/api/transit/trains", async (req: Request, res: Response) => {
  try {
    const requestedTrain = typeof req.query.trainNumber === "string" ? req.query.trainNumber.trim() : "";
    const groundedRequested = req.query.grounded !== "false";
    const defaultNums = ["12002", "22436", "12952"];
    const nums = requestedTrain ? [requestedTrain] : defaultNums;
    const webLookupFn = groundedRequested && requestedTrain ? buildTrainWebLookupFn() : undefined;
    const maybeJourneys = await Promise.all(
      nums.map((num) => getAuthoritativeTrainJourney(num, new Date(), { webLookupFn }))
    );
    const journeys = maybeJourneys.filter(
      (j): j is NonNullable<ReturnType<typeof getLiveTrainJourney>> => Boolean(j)
    );

    if (requestedTrain && journeys.length === 0) {
      return res.status(404).json({
        success: false,
        count: 0,
        trains: [],
        availableTrains: listCorridorTrains(),
        officialPortals: buildOfficialRailPortals(requestedTrain),
        error: `Train "${requestedTrain}" was not found in Indian Railways NTES/Web timetables.`,
      });
    }

    const toTrainEntry = (j: NonNullable<ReturnType<typeof getLiveTrainJourney>>, trackLabel: string) => ({
      id: `trn-${j.trainNumber}`,
      name: j.trainName,
      trainNumber: j.trainNumber,
      type: "train",
      lat: j.currentLocation.lat,
      lng: j.currentLocation.lng,
      altitude: trackLabel,
      speed: `${j.speedKmh} km/h`,
      status: `${j.status} (Next: ${j.nextStation?.name || "Terminus"})`,
      origin: j.sourceStation.name,
      destination: j.destinationStation.name,
      details: `${j.liveTrackingAvailable ? "Live Partner NTES report" : j.dataFreshness === "LIVE_GROUNDED" ? "NTES & Web-grounded corridor" : "Timetable-projected corridor position"} (${j.progressPercentage}% of ${j.totalDistanceKm} km). ${j.currentLocation.description}`,
      operator: j.providerAttribution || "Indian Railways Official Timetable Corridor",
      delayMinutes: j.currentDelayMinutes,
      liveTrackingAvailable: Boolean(j.liveTrackingAvailable),
      dataFreshness: j.dataFreshness,
      officialPortals: j.officialPortals || buildOfficialRailPortals(j.trainNumber),
      route: j.stations,
    });

    const trains = journeys.map((j, idx) =>
      toTrainEntry(j, idx === 0 ? "Ground Rail (Track 1)" : idx === 1 ? "Ground Rail (Track 2)" : "Ground Rail (Mainline)")
    );

    const anyPartnerLive = trains.some((t) => t.liveTrackingAvailable);
    const anyWebGrounded = trains.some((t) => t.dataFreshness === "LIVE_GROUNDED");

    let advisory: string | null = null;
    let sources: Array<{ title: string; uri: string }> = journeys.flatMap((j) => j.webSources || []).slice(0, 6);
    if (groundedRequested && trains.length > 0) {
      const targetNames = trains.map((t) => `${t.trainNumber} ${t.name}`).join(", ");
      const grounded = await withTimeout(
        executeGroundedQuery({
          prompt: `Provide latest verified Indian Railways public corridor news and schedule advisories from NTES, IRCTC, and RailYatri for: ${targetNames}.`,
          preferredModel: PRIMARY_GEMINI_MODEL,
          searchQueries: trains.slice(0, 2).map((t) => `${t.trainNumber} ${t.name} Indian Railways running status NTES`),
        }),
        6500,
        "TRAIN_ADVISORY_TIMEOUT"
      ).catch(() => null);
      if (grounded) {
        advisory = grounded.reply;
        sources = mergeUniqueSources(sources, grounded.sources || []);
      }
    }

    return res.json({
      success: true,
      count: trains.length,
      trains,
      availableTrains: listCorridorTrains(),
      officialPortals: buildOfficialRailPortals(requestedTrain || "12002"),
      isLive: anyPartnerLive || anyWebGrounded || sources.length > 0,
      liveTrackingAvailable: anyPartnerLive,
      dataFreshness: anyPartnerLive ? "LIVE_CONFIRMED" : anyWebGrounded || sources.length > 0 ? "LIVE_GROUNDED" : "CALCULATED_ESTIMATE",
      source: anyPartnerLive
        ? "Authorized Indian Railways Partner Live NTES API"
        : anyWebGrounded || sources.length > 0
        ? "Live Google Search + NTES / IRCTC / RailYatri / ConfirmTkt Web Grounding"
        : "Indian Railways Timetable Corridor Projection (Calculated Estimate)",
      ...(advisory ? { advisory } : {}),
      ...(sources.length > 0 ? { sources } : {}),
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Live Planetary & Spaceflight News Telemetry (Solar System OpenData + Wikimedia + Spaceflight News v4 + Google Search)
app.all("/api/space/planet", async (req: Request, res: Response) => {
  const planetName = String(req.query?.planet || req.query?.name || req.body?.planet || req.body?.name || "Mars").trim() || "Mars";
  const bodyIdMap: Record<string, string> = {
    mercury: "mercure",
    venus: "venus",
    earth: "terre",
    mars: "mars",
    jupiter: "jupiter",
    saturn: "saturne",
    uranus: "uranus",
    neptune: "neptune",
  };
  const bodySlug = bodyIdMap[planetName.toLowerCase()] || planetName.toLowerCase();
  const wikiTitle = `${planetName.charAt(0).toUpperCase()}${planetName.slice(1).toLowerCase()}`;
  const sources: Array<{ title: string; uri: string }> = [];

  try {
    const [solarRes, newsRes, wikiRes] = await Promise.allSettled([
      fetch(`https://api.le-systeme-solaire.net/rest/bodies/${encodeURIComponent(bodySlug)}`, {
        signal: AbortSignal.timeout(4000),
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(
        `https://api.spaceflightnewsapi.net/v4/articles/?limit=4&search=${encodeURIComponent(planetName)}`,
        { signal: AbortSignal.timeout(4500) }
      ).then((r) => (r.ok ? r.json() : null)),
      fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle)}`, {
        headers: { "User-Agent": "SARVAGYA-AI/1.0" },
        signal: AbortSignal.timeout(4000),
      }).then((r) => (r.ok ? r.json() : null)),
    ]);

    const bodyData: any = solarRes.status === "fulfilled" ? solarRes.value : null;
    if (bodyData?.id) {
      sources.push({
        title: `Solar System OpenData: ${bodyData.englishName || planetName}`,
        uri: `https://api.le-systeme-solaire.net/rest/bodies/${encodeURIComponent(bodySlug)}`,
      });
    }

    const wikiData: any = wikiRes.status === "fulfilled" ? wikiRes.value : null;
    if (wikiData?.content_urls?.desktop?.page) {
      sources.push({
        title: `Wikipedia Planetary Reference: ${wikiData.title || wikiTitle}`,
        uri: String(wikiData.content_urls.desktop.page),
      });
    }

    const newsItems: Array<{ title: string; url: string; newsSite: string; publishedAt: string; summary: string }> =
      newsRes.status === "fulfilled" && Array.isArray(newsRes.value?.results)
        ? newsRes.value.results.slice(0, 4).map((a: any) => ({
            title: String(a.title || ""),
            url: String(a.url || ""),
            newsSite: String(a.news_site || "Spaceflight News"),
            publishedAt: String(a.published_at || ""),
            summary: String(a.summary || "").slice(0, 220),
          }))
        : [];
    for (const art of newsItems) {
      if (art.url) sources.push({ title: `${art.newsSite}: ${art.title}`, uri: art.url });
    }

    let telemetry: {
      gravityMs2: number | null;
      meanRadiusKm: number | null;
      moonsCount: number;
      avgTempK: number | null;
      sideralOrbitDays: number | null;
      eccentricity: number | null;
      axialTilt: number | null;
    } | null = bodyData
      ? {
          gravityMs2: bodyData.gravity ?? null,
          meanRadiusKm: bodyData.meanRadius ?? null,
          moonsCount: Array.isArray(bodyData.moons) ? bodyData.moons.length : 0,
          avgTempK: bodyData.avgTemp ?? null,
          sideralOrbitDays: bodyData.sideralOrbit ?? null,
          eccentricity: bodyData.eccentricity ?? null,
          axialTilt: bodyData.axialTilt ?? null,
        }
      : null;

    let briefing = "";
    const grounded = await withTimeout(
      executeGroundedQuery({
        prompt: telemetry
          ? `Provide latest live NASA / ESA / ISRO exploration findings and physical telemetry highlights for planet ${planetName} (Known gravity ${telemetry.gravityMs2} m/s², ${telemetry.moonsCount} moons, avg temp ${telemetry.avgTempK} K). Include active orbiters/rovers in 3 crisp bullet points.`
          : `Query NASA Fact Sheet / JPL Horizons via Google Search for planet ${planetName}.
First output ONE single-line JSON block \`\`\`json
{"gravityMs2": number, "meanRadiusKm": number, "moonsCount": number, "avgTempK": number, "sideralOrbitDays": number, "eccentricity": number, "axialTilt": number}
\`\`\` followed by 3 crisp bullet points on active NASA / ESA / ISRO exploration missions.`,
        preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
        searchQueries: [`${planetName} NASA planetary fact sheet physical data`, `${planetName} NASA exploration current missions`],
      }),
      12000,
      "PLANET_SEARCH_TIMEOUT"
    ).catch(() => null);

    if (grounded) {
      let replyText = grounded.reply || "";
      if (!telemetry) {
        const jsonBlock = replyText.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/i) || replyText.match(/(\{[\s\S]*?"gravityMs2"[\s\S]*?\})/);
        if (jsonBlock) {
          try {
            const parsedTel = JSON.parse(jsonBlock[1]);
            telemetry = {
              gravityMs2: Number.isFinite(Number(parsedTel.gravityMs2)) ? Number(parsedTel.gravityMs2) : null,
              meanRadiusKm: Number.isFinite(Number(parsedTel.meanRadiusKm)) ? Number(parsedTel.meanRadiusKm) : null,
              moonsCount: Number.isFinite(Number(parsedTel.moonsCount)) ? Math.round(Number(parsedTel.moonsCount)) : 0,
              avgTempK: Number.isFinite(Number(parsedTel.avgTempK)) ? Number(parsedTel.avgTempK) : null,
              sideralOrbitDays: Number.isFinite(Number(parsedTel.sideralOrbitDays)) ? Number(parsedTel.sideralOrbitDays) : null,
              eccentricity: Number.isFinite(Number(parsedTel.eccentricity)) ? Number(parsedTel.eccentricity) : null,
              axialTilt: Number.isFinite(Number(parsedTel.axialTilt)) ? Number(parsedTel.axialTilt) : null,
            };
          } catch {}
          replyText = replyText.replace(jsonBlock[0], "").trim();
        }
      }
      briefing = replyText || (wikiData?.extract ? String(wikiData.extract) : "");
      sources.push(...(grounded.sources || []));
    } else if (wikiData?.extract) {
      briefing = String(wikiData.extract);
    }

    const uniqueSources = mergeUniqueSources(sources);
    return res.json({
      success: true,
      planet: bodyData?.englishName || wikiData?.title || planetName,
      telemetry,
      articles: newsItems,
      briefing,
      sources: uniqueSources,
      isLive: uniqueSources.length > 0,
      dataFreshness: bodyData ? "LIVE_API" : uniqueSources.length > 0 ? "LIVE_GROUNDED" : "UNAVAILABLE",
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(503).json({
      success: false,
      error: err?.message || "Planetary live feed unavailable.",
      sources: mergeUniqueSources(sources),
      timestamp: new Date().toISOString(),
    });
  }
});

// Live Global Tech & Enterprise Job Market Radar (Remotive + Arbeitnow + Google Search Grounding)
app.all("/api/jobs/live", async (req: Request, res: Response) => {
  const query = String(req.query?.q || req.query?.query || req.body?.q || req.body?.query || "AI Engineer").trim() || "AI Engineer";
  const jobs: Array<{
    id: string;
    title: string;
    company: string;
    location: string;
    category: string;
    salary: string;
    url: string;
    publishedAt: string;
    sourceProvider: string;
  }> = [];
  const sources: Array<{ title: string; uri: string }> = [];

  try {
    const [remotiveRes, arbeitnowRes] = await Promise.allSettled([
      fetch(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}&limit=8`, {
        signal: AbortSignal.timeout(5000),
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(`https://www.arbeitnow.com/api/job-board-api`, {
        signal: AbortSignal.timeout(5000),
      }).then((r) => (r.ok ? r.json() : null)),
    ]);

    if (remotiveRes.status === "fulfilled" && Array.isArray(remotiveRes.value?.jobs)) {
      sources.push({ title: `Remotive Live Jobs: ${query}`, uri: `https://remotive.com/remote-jobs?search=${encodeURIComponent(query)}` });
      const qTerms = query.toLowerCase().split(/\s+/).filter((t) => t.length >= 2);
      const allRemotive = remotiveRes.value.jobs as any[];
      const relevant = allRemotive.filter((j) => {
        const hay = `${j.title || ""} ${j.category || ""} ${(j.tags || []).join(" ")}`.toLowerCase();
        return qTerms.some((t) => hay.includes(t));
      });
      const chosen = relevant.length > 0 ? relevant : allRemotive;
      for (const j of chosen.slice(0, 8)) {
        jobs.push({
          id: `remotive-${j.id}`,
          title: String(j.title || ""),
          company: String(j.company_name || "Remote Company"),
          location: String(j.candidate_required_location || "Worldwide / Remote"),
          category: String(j.category || "Software / Tech"),
          salary: String(j.salary || "Listed on portal"),
          url: String(j.url || "https://remotive.com"),
          publishedAt: String(j.publication_date || ""),
          sourceProvider: "Remotive API",
        });
      }
    }

    if (arbeitnowRes.status === "fulfilled" && Array.isArray(arbeitnowRes.value?.data)) {
      const qTerms = query.toLowerCase().split(/\s+/).filter(Boolean);
      const matched = arbeitnowRes.value.data
        .filter((j: any) => {
          const hay = `${j.title || ""} ${j.company_name || ""} ${(j.tags || []).join(" ")}`.toLowerCase();
          return qTerms.some((t) => hay.includes(t));
        })
        .slice(0, 6);
      if (matched.length > 0) {
        sources.push({ title: "Arbeitnow Live Job Board", uri: "https://www.arbeitnow.com/" });
        for (const j of matched) {
          jobs.push({
            id: `arbeitnow-${j.slug || Math.random()}`,
            title: String(j.title || ""),
            company: String(j.company_name || "Employer"),
            location: String(j.location || (j.remote ? "Remote" : "Global")),
            category: Array.isArray(j.tags) && j.tags[0] ? String(j.tags[0]) : "Tech",
            salary: j.remote ? "Remote Eligible" : "On-site / Hybrid",
            url: String(j.url || "https://www.arbeitnow.com/"),
            publishedAt: j.created_at ? new Date(Number(j.created_at) * 1000).toISOString() : "",
            sourceProvider: "Arbeitnow API",
          });
        }
      }
    }

    const grounded = await withTimeout(
      executeGroundedQuery({
        prompt: `Provide current live hiring trends, salary bands, and top in-demand skills for "${query}" across Google Careers, LinkedIn, and global tech markets.`,
        preferredModel: FAST_LIVE_FALLBACK_GEMINI_MODEL,
        searchQueries: [`${query} jobs hiring trends salary 2025 2026`, `${query} career openings India global`],
      }),
      14000,
      "JOBS_SEARCH_TIMEOUT"
    ).catch(() => null);

    if (grounded) {
      sources.push(...(grounded.sources || []));
    }

    const uniqueSources = mergeUniqueSources(sources);
    return res.json({
      success: true,
      query,
      count: jobs.length,
      jobs,
      marketBrief: grounded?.reply || (jobs.length > 0 ? `Retrieved ${jobs.length} live openings from Remotive and Arbeitnow for "${query}".` : "No matching open postings found from live boards."),
      sources: uniqueSources,
      isLive: jobs.length > 0 || Boolean(grounded?.sources?.length),
      dataFreshness: jobs.length > 0 ? "LIVE_API" : uniqueSources.length > 0 ? "LIVE_GROUNDED" : "UNAVAILABLE",
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(503).json({
      success: false,
      error: err?.message || "Live job radar query failed.",
      jobs,
      sources: mergeUniqueSources(sources),
      timestamp: new Date().toISOString(),
    });
  }
});


/* -------------------------------------------------------------------------- */
/*          OMNIVERSE SMART HOME, FUNCTION CALLING & SPECIALIZED AI ROUTES    */
/* -------------------------------------------------------------------------- */

app.get("/api/smarthome/state", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const manager = getSmartHomeManagerForUser(req.authUser!.uid);
  return res.json({ success: true, state: manager.getSanitizedState() });
});

app.post("/api/smarthome/device", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const manager = getSmartHomeManagerForUser(req.authUser!.uid);
    const { type, target, on, brightness, colorHex, targetTempC, mode, locked } = req.body || {};
    if (type === "light") {
      const updated = manager.updateRoomLight(String(target || "Living Room"), {
        ...(typeof on === "boolean" ? { on } : {}),
        ...(typeof brightness === "number" ? { brightness } : {}),
        ...(typeof colorHex === "string" ? { colorHex } : {}),
      });
      if (!updated) return res.status(404).json({ success: false, error: "Room light not found." });
      return res.json({ success: true, room: updated, state: manager.getSanitizedState() });
    }
    if (type === "thermostat") {
      const updated = manager.updateThermostat({
        ...(typeof targetTempC === "number" ? { targetTempC } : {}),
        ...(typeof mode === "string" ? { mode: mode as any } : {}),
      });
      return res.json({ success: true, thermostat: updated, state: manager.getSanitizedState() });
    }
    if (type === "lock") {
      const updated = manager.updateLock(String(target || "front-door"), Boolean(locked));
      if (!updated) return res.status(404).json({ success: false, error: "Lock device not found." });
      return res.json({ success: true, lock: updated, state: manager.getSanitizedState() });
    }
    return res.status(400).json({ success: false, error: "Unsupported device type." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Failed to update device." });
  }
});

app.post("/api/smarthome/webhooks", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const manager = getSmartHomeManagerForUser(req.authUser!.uid);
  const { name, url, method, authHeaderName, authHeaderValue } = req.body || {};
  const added = manager.addWebhook({
    name: String(name || "Smart Home Webhook"),
    url: String(url || ""),
    method: method === "GET" ? "GET" : "POST",
    authHeaderName: authHeaderName ? String(authHeaderName) : undefined,
    authHeaderValue: authHeaderValue ? String(authHeaderValue) : undefined,
  });
  if (!added.ok) {
    return res.status(400).json({ success: false, error: added.error });
  }
  return res.json({ success: true, webhook: added.webhook, state: manager.getSanitizedState() });
});

app.delete("/api/smarthome/webhooks/:id", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const manager = getSmartHomeManagerForUser(req.authUser!.uid);
  const removed = manager.deleteWebhook(req.params.id);
  if (!removed) return res.status(404).json({ success: false, error: "Webhook not found." });
  return res.json({ success: true, state: manager.getSanitizedState() });
});

app.post("/api/smarthome/execute", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const manager = getSmartHomeManagerForUser(req.authUser!.uid);
    const { webhookId, payload } = req.body || {};
    if (!webhookId) return res.status(400).json({ success: false, error: "webhookId is required." });
    const execResult = await manager.executeWebhook(String(webhookId), payload || {});
    return res.status(execResult.ok ? 200 : 502).json({
      success: execResult.ok,
      ...execResult,
      state: manager.getSanitizedState(),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Webhook execution error." });
  }
});

app.post("/api/assistant/function-command", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const manager = getSmartHomeManagerForUser(req.authUser!.uid);
    const userAssistantMgr = getAssistantManagerForUser(req.authUser!.uid);
    const commandText = String(req.body?.command || req.body?.prompt || "").trim();
    if (!commandText) {
      return res.status(400).json({ success: false, error: "Command text is required." });
    }

    const functionDeclarations = [
      {
        name: "controlSmartLight",
        description: "Turn a room smart light on/off, adjust brightness (0-100), or change its RGB hex color.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            room: { type: Type.STRING, description: "Room name such as Living Room, Bedroom, or Studio" },
            on: { type: Type.BOOLEAN },
            brightness: { type: Type.NUMBER, description: "Brightness percentage 0-100" },
            colorHex: { type: Type.STRING, description: "Hex color like #ffd166 or #38bdf8" },
          },
          required: ["room"],
        },
      },
      {
        name: "setThermostat",
        description: "Adjust home thermostat temperature (16-30 Celsius) and HVAC mode (Cool, Heat, Eco).",
        parameters: {
          type: Type.OBJECT,
          properties: {
            targetTempC: { type: Type.NUMBER },
            mode: { type: Type.STRING, description: "Cool, Heat, or Eco" },
          },
        },
      },
      {
        name: "setSmartLock",
        description: "Lock or unlock a smart door lock.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            lockName: { type: Type.STRING, description: "Front Door Lock or Studio Access Lock" },
            locked: { type: Type.BOOLEAN },
          },
          required: ["locked"],
        },
      },
      {
        name: "startTimer",
        description: "Start a countdown timer for a given number of seconds and label.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING },
            durationSeconds: { type: Type.NUMBER },
          },
          required: ["durationSeconds"],
        },
      },
      {
        name: "createReminder",
        description: "Add a persistent task reminder.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            category: { type: Type.STRING, description: "work, study, health, personal, or finance" },
          },
          required: ["title"],
        },
      },
      {
        name: "runRoutine",
        description: "Execute a smart routine: routine-morning, routine-focus, routine-study, or routine-night.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            routineId: { type: Type.STRING },
          },
          required: ["routineId"],
        },
      },
    ];

    const executedCalls: Array<{ name: string; args: any; outcome: any }> = [];
    let modelReply = "";
    let modelUsed = PRIMARY_GEMINI_MODEL;

    try {
      const { response, modelUsed: used } = await generateContentSafe({
        preferredModel: PRIMARY_GEMINI_MODEL,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Current smart home state: ${JSON.stringify(manager.getSanitizedState())}\nUser voice/command request: ${commandText}`,
              },
            ],
          },
        ],
        config: {
          systemInstruction:
            "You are the SARVAGYA Smart Home & Assistant Function Router. Call the provided device/assistant functions when the user asks to control lights, thermostat, locks, timers, reminders, or routines. Respond concisely.",
          tools: [{ functionDeclarations }],
        },
      });
      modelUsed = used;

      const calls = response.functionCalls || [];
      for (const call of calls) {
        const args = (call.args || {}) as Record<string, any>;
        let outcome: any = null;
        if (call.name === "controlSmartLight") {
          outcome = manager.updateRoomLight(String(args.room || "Living Room"), {
            ...(typeof args.on === "boolean" ? { on: args.on } : {}),
            ...(typeof args.brightness === "number" ? { brightness: args.brightness } : {}),
            ...(typeof args.colorHex === "string" ? { colorHex: args.colorHex } : {}),
          });
        } else if (call.name === "setThermostat") {
          outcome = manager.updateThermostat({
            ...(typeof args.targetTempC === "number" ? { targetTempC: args.targetTempC } : {}),
            ...(typeof args.mode === "string" ? { mode: args.mode as any } : {}),
          });
        } else if (call.name === "setSmartLock") {
          outcome = manager.updateLock(String(args.lockName || "front-door"), Boolean(args.locked));
        } else if (call.name === "startTimer") {
          outcome = userAssistantMgr.startTimer(
            String(args.label || "Assistant Timer"),
            Math.max(1, Math.min(86400, Number(args.durationSeconds || 60)))
          );
        } else if (call.name === "createReminder") {
          outcome = userAssistantMgr.addReminder({
            title: String(args.title || "Reminder"),
            category: (args.category as any) || "personal",
          });
        } else if (call.name === "runRoutine") {
          outcome = await userAssistantMgr.executeRoutine(String(args.routineId || "routine-morning"));
        }
        executedCalls.push({ name: call.name, args, outcome });
      }
      modelReply = response.text || "";
    } catch (fnErr) {
      console.debug("[function-command] falling back to deterministic parser:", sanitizeErrorReason(fnErr));
    }

    if (executedCalls.length === 0) {
      const deterministic = await userAssistantMgr.executeNaturalCommand(commandText);
      return res.json({
        success: true,
        modelUsed: "assistant-intent-parser",
        executedCalls: [],
        reply: deterministic.reply,
        deterministic,
        state: manager.getSanitizedState(),
        timers: userAssistantMgr.listTimers(),
        reminders: userAssistantMgr.listReminders(),
      });
    }

    const summaryReply =
      modelReply.trim() ||
      `Executed ${executedCalls.map((c) => `${c.name}(${JSON.stringify(c.args)})`).join(", ")}.`;

    return res.json({
      success: true,
      modelUsed,
      executedCalls,
      reply: summaryReply,
      state: manager.getSanitizedState(),
      timers: userAssistantMgr.listTimers(),
      reminders: userAssistantMgr.listReminders(),
    });
  } catch (err: any) {
    return res.status(extractErrorHttpStatus(err, 500)).json({
      success: false,
      error: formatFriendlyGeminiError(err, "Function command failed."),
    });
  }
});

app.post("/api/ai/circle-search", async (req: Request, res: Response) => {
  try {
    const { imageBase64, mimeType = "image/jpeg", hint = "" } = req.body || {};
    const cleanB64 = String(imageBase64 || "").replace(/^data:image\/\w+;base64,/, "").trim();
    if (!cleanB64) {
      return res.status(400).json({ success: false, error: "Cropped selection imageBase64 is required." });
    }
    if (cleanB64.length > 14 * 1024 * 1024) {
      return res.status(413).json({ success: false, error: "Cropped image exceeds 10 MB limit." });
    }
    if (typeof mimeType !== "string" || !/^image\//i.test(mimeType.trim())) {
      return res.status(400).json({ success: false, error: "Unsupported image mimeType. Expected image/*." });
    }

    const promptText = `Identify everything inside this cropped region from Circle to Search.
${hint ? `User focus hint: ${hint}\n` : ""}Provide:
1. Primary Object / Entity / Product / Landmark identification
2. Extracted visible text (OCR) if any
3. Concise factual context, pricing/specs or historical facts grounded via live Google Search
4. Next helpful actions or follow-up facts.`;

    const livePrep = await prepareLivePromptForGemini(
      hint ? String(hint) : "visual object product landmark identification google search",
      true
    );

    const enrichedParts: any[] = [
      { inlineData: { data: cleanB64, mimeType } },
      { text: livePrep.liveSources.length > 0 ? `${livePrep.enhancedUserText}\n\nVisual Question:\n${promptText}` : promptText },
    ];

    const { response, modelUsed } = await generateContentSafe({
      preferredModel: PRIMARY_GEMINI_MODEL,
      timeoutMs: isNativeSearchToolAvailable() ? getNativeToolTimeoutMs(PRIMARY_GEMINI_MODEL) : undefined,
      contents: [{ role: "user", parts: enrichedParts }],
      config: {
        systemInstruction:
          "You are Galaxy AI Circle-to-Search Vision Engine powered by Gemini. Identify cropped objects, text, landmarks, code, equations, and products accurately with citations.",
        ...(isNativeSearchToolAvailable() ? { tools: [{ googleSearch: {} }] } : {}),
      },
    });
    const analysis = response.text || "";
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const nativeSources: Array<{ title: string; uri: string }> = [];
    for (const c of chunks) {
      if (c.web?.uri) {
        nativeSources.push({ title: c.web.title || c.web.uri, uri: c.web.uri });
      }
    }
    const sources = mergeUniqueSources(nativeSources, livePrep.liveSources);

    return res.json({
      success: true,
      analysis,
      sources,
      modelUsed,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    const st = extractErrorHttpStatus(err, 503);
    return res.status(st).json({
      success: false,
      error: formatFriendlyGeminiError(err, "Circle to Search failed."),
    });
  }
});

app.post("/api/ai/writing-tools", async (req: Request, res: Response) => {
  try {
    const text = String(req.body?.text || "").trim();
    const action = String(req.body?.action || "proofread").trim();
    const customTone = String(req.body?.customInstruction || "").trim();
    if (!text) {
      return res.status(400).json({ success: false, error: "Input text is required." });
    }

    const actionPrompts: Record<string, string> = {
      proofread:
        "Proofread this text strictly for grammar, spelling, punctuation, and clarity. Return valid JSON ONLY with shape: {\"rewritten\": string, \"changes\": [{\"original\": string, \"correction\": string, \"reason\": string}]}.",
      friendly:
        "Rewrite this text in a warm, natural, friendly tone while preserving all facts. Return valid JSON ONLY: {\"rewritten\": string, \"changes\": [{\"original\": string, \"correction\": string, \"reason\": string}]}.",
      professional:
        "Rewrite this text in a crisp, executive, professional tone. Return valid JSON ONLY: {\"rewritten\": string, \"changes\": [{\"original\": string, \"correction\": string, \"reason\": string}]}.",
      concise:
        "Rewrite this text to be significantly tighter and more concise without losing key meaning. Return valid JSON ONLY: {\"rewritten\": string, \"changes\": [{\"original\": string, \"correction\": string, \"reason\": string}]}.",
      summarize:
        "Summarize this text clearly into a high-signal executive overview. Return valid JSON ONLY: {\"rewritten\": string, \"changes\": []}.",
      key_points:
        "Extract the essential key points as clean Markdown bullet points. Return valid JSON ONLY: {\"rewritten\": string, \"changes\": []}.",
      list:
        "Convert the content into a clean, ordered actionable checklist/list in Markdown. Return valid JSON ONLY: {\"rewritten\": string, \"changes\": []}.",
      table:
        "Organize the information into a clean Markdown comparison/structured table. Return valid JSON ONLY: {\"rewritten\": string, \"changes\": []}.",
    };

    const instruction =
      actionPrompts[action] ||
      `Transform this text according to instruction: ${customTone || action}. Return valid JSON ONLY: {"rewritten": string, "changes": []}.`;

    const webCtx = await enrichPromptWithLiveWeb(text, {
      enableSearch: shouldFetchLiveContextForUtility(text, req.body?.enableSearch),
      maxUrls: 2,
    }).catch(() => null);

    const { response, modelUsed } = await generateContentSafe({
      preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
      contents: [{ role: "user", parts: [{ text: `${instruction}\n\nINPUT TEXT:\n${webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : text}` }] }],
      config: {
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          "You are Apple Intelligence Writing Tools Engine. Output strict valid JSON matching the requested schema." +
          (webCtx?.securityRule ? `\n\n${webCtx.securityRule}` : ""),
      },
    });

    const raw = (response.text || "").trim();
    let parsed: { rewritten: string; changes: Array<{ original: string; correction: string; reason: string }> } = {
      rewritten: raw,
      changes: [],
    };
    try {
      const jsonObj = JSON.parse(raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim());
      if (typeof jsonObj?.rewritten === "string") {
        parsed = {
          rewritten: jsonObj.rewritten,
          changes: Array.isArray(jsonObj.changes) ? jsonObj.changes : [],
        };
      }
    } catch {}

    return res.json({
      success: true,
      action,
      rewritten: parsed.rewritten,
      changes: parsed.changes,
      sources: webCtx?.fetchedSources || [],
      groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      modelUsed,
    });
  } catch (err: any) {
    const st = extractErrorHttpStatus(err, 503);
    return res.status(st).json({
      success: false,
      error: formatFriendlyGeminiError(err, "Writing tools request failed."),
    });
  }
});

app.post("/api/ai/note-assist", async (req: Request, res: Response) => {
  try {
    const title = String(req.body?.title || "").trim();
    const content = String(req.body?.content || "").trim();
    if (!content && !title) {
      return res.status(400).json({ success: false, error: "Note content is required." });
    }

    const webCtx = await enrichPromptWithLiveWeb(`${title}\n${content}`, {
      enableSearch: shouldFetchLiveContextForUtility(`${title}\n${content}`, req.body?.enableSearch),
      maxUrls: 2,
    }).catch(() => null);

    const { response, modelUsed } = await generateContentSafe({
      preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Analyze and transform this messy/raw note into structured Galaxy AI Note Assist format. Return strict JSON ONLY with keys:
- "executiveSummary": concise 1-2 sentence summary
- "actionItems": string[] of clear actionable tasks (3-6 items)
- "spellingFixes": array of {"from": string, "to": string}
- "coverTag": 1-2 word category tag (e.g. "Engineering", "Finance", "Study")
- "formattedMarkdown": clean formatted note body with headers and bullets

NOTE TITLE: ${title || "Untitled Note"}
NOTE BODY:
${webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : content}`,
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          "You are Galaxy AI Note Assist Engine. Always respond with clean, valid JSON." +
          (webCtx?.securityRule ? `\n\n${webCtx.securityRule}` : ""),
      },
    });

    const parseModelJsonObject = (raw: string): Record<string, any> | null => {
      const cleaned = String(raw || "")
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      if (!cleaned) return null;
      try {
        const obj = JSON.parse(cleaned);
        return obj && typeof obj === "object" ? obj : null;
      } catch {
        return null;
      }
    };

    const raw = (response.text || "").trim();
    const data = parseModelJsonObject(raw);
    if (!data) {
      return res.json({
        success: true,
        executiveSummary: raw.slice(0, 220),
        actionItems: [],
        spellingFixes: [],
        coverTag: "General",
        formattedMarkdown: raw || content,
        sources: webCtx?.fetchedSources || [],
        groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
        modelUsed,
      });
    }
    return res.json({
      success: true,
      executiveSummary: String(data.executiveSummary || ""),
      actionItems: Array.isArray(data.actionItems) ? data.actionItems.map(String) : [],
      spellingFixes: Array.isArray(data.spellingFixes) ? data.spellingFixes : [],
      coverTag: String(data.coverTag || "General"),
      formattedMarkdown: String(data.formattedMarkdown || content),
      sources: webCtx?.fetchedSources || [],
      groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
      modelUsed,
    });
  } catch (err: any) {
    const st = extractErrorHttpStatus(err, 503);
    return res.status(st).json({
      success: false,
      error: formatFriendlyGeminiError(err, "Note Assist failed."),
    });
  }
});

app.post("/api/ai/deliverable", async (req: Request, res: Response) => {
  const safeParseJson = (rawText: string): Record<string, any> | null => {
    const cleaned = String(rawText || "")
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    if (!cleaned) return null;
    try {
      const parsed = JSON.parse(cleaned);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  };
  try {
    const { kind, prompt, topic: bodyTopic, code, language, runtimeError, selection, instruction, files } = req.body || {};
    const effectiveTopic = String(prompt || bodyTopic || "").trim();

    if (kind === "artifact_autofix") {
      if (!code) return res.status(400).json({ success: false, error: "Artifact code is required." });
      const { response, modelUsed } = await generateContentSafe({
        preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Fix this ${language || "html"} artifact code so the runtime error disappears completely.
RUNTIME ERROR: ${runtimeError || "Unknown runtime issue"}

CURRENT CODE:
${code}

Return strict JSON ONLY: {"fixedCode": string, "explanation": string}`,
              },
            ],
          },
        ],
        config: { responseMimeType: "application/json", thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
      });
      const parsed = safeParseJson(response.text || "");
      if (!parsed) {
        return res.status(502).json({ success: false, error: "Model returned malformed JSON for artifact auto-fix." });
      }
      return res.json({
        success: true,
        fixedCode: String(parsed.fixedCode || code),
        explanation: String(parsed.explanation || "Repaired runtime issue."),
        modelUsed,
      });
    }

    if (kind === "canvas_inline_edit") {
      if (!selection) return res.status(400).json({ success: false, error: "Selected text is required." });
      const webCtx = await enrichPromptWithLiveWeb(`${instruction || ""}\n${selection}`, {
        enableSearch: shouldFetchLiveContextForUtility(`${instruction || ""}\n${selection}`, req.body?.enableSearch),
        maxUrls: 2,
      }).catch(() => null);
      const { response, modelUsed } = await generateContentSafe({
        preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Apply the requested Canvas transformation to ONLY the selected snippet below. Preserve surrounding formatting conventions.
TRANSFORMATION: ${instruction || "Polish and improve clarity"}

SELECTED SNIPPET:
${webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : selection}

Return ONLY the transformed replacement snippet with no extra commentary.`,
              },
            ],
          },
        ],
        config: webCtx?.securityRule ? { systemInstruction: webCtx.securityRule, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
      });
      return res.json({
        success: true,
        replacement: (response.text || selection).trim(),
        sources: webCtx?.fetchedSources || [],
        groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
        modelUsed,
      });
    }

    if (kind === "slide_deck") {
      if (!effectiveTopic) return res.status(400).json({ success: false, error: "Deck topic is required." });
      const webCtx = await enrichPromptWithLiveWeb(effectiveTopic, {
        enableSearch: shouldFetchLiveContextForUtility(effectiveTopic, req.body?.enableSearch),
        maxUrls: 2,
      }).catch(() => null);
      const { response, modelUsed } = await generateContentSafe({
        preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Create a 6-slide executive presentation deck on: "${webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : effectiveTopic}".
Return strict JSON ONLY with schema:
{"deckTitle": string, "slides": [{"slideNumber": number, "title": string, "subtitle": string, "bullets": string[], "speakerNotes": string}]}`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          ...(webCtx?.securityRule ? { systemInstruction: webCtx.securityRule } : {}),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const parsed = safeParseJson(response.text || "");
      if (!parsed) {
        return res.status(502).json({ success: false, error: "Model returned malformed JSON for slide deck." });
      }
      return res.json({
        success: true,
        ...parsed,
        sources: webCtx?.fetchedSources || [],
        groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
        modelUsed,
      });
    }

    if (kind === "spreadsheet") {
      if (!effectiveTopic) return res.status(400).json({ success: false, error: "Spreadsheet prompt is required." });
      const webCtx = await enrichPromptWithLiveWeb(effectiveTopic, {
        enableSearch: shouldFetchLiveContextForUtility(effectiveTopic, req.body?.enableSearch),
        maxUrls: 2,
      }).catch(() => null);
      const { response, modelUsed } = await generateContentSafe({
        preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Generate a structured financial/operational spreadsheet table (6-8 rows, 4-5 columns) for: "${webCtx && webCtx.fetchedSources.length > 0 ? webCtx.enrichedPrompt : effectiveTopic}".
Use real spreadsheet formulas starting with "=" such as "=SUM(B2:B5)", "=AVG(C2:C5)", "=B2*C2" where numeric totals or averages belong!
Return strict JSON ONLY:
{"sheetTitle": string, "rows": string[][]}`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          ...(webCtx?.securityRule ? { systemInstruction: webCtx.securityRule } : {}),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const parsed = safeParseJson(response.text || "");
      if (!parsed) {
        return res.status(502).json({ success: false, error: "Model returned malformed JSON for spreadsheet." });
      }
      return res.json({
        success: true,
        ...parsed,
        sources: webCtx?.fetchedSources || [],
        groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
        modelUsed,
      });
    }

    if (kind === "bug_trace") {
      const contextText = files
        ? JSON.stringify(files)
        : String(prompt || code || "").trim();
      if (!contextText) return res.status(400).json({ success: false, error: "Code files or bug description required." });
      const webCtx = await enrichPromptWithLiveWeb(contextText.slice(0, 600), {
        enableSearch: shouldFetchLiveContextForUtility(contextText, req.body?.enableSearch),
        maxUrls: 2,
      }).catch(() => null);
      const { response, modelUsed } = await generateContentSafe({
        preferredModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Perform a deep cross-service root-cause bug trace on the input below. Identify exact root cause, affected layers, severity, and concrete code patches.
INPUT:
${contextText}
${webCtx && webCtx.fetchedSources.length > 0 ? `\nLIVE WEB / PACKAGE CONTEXT:\n${webCtx.enrichedPrompt}` : ""}

Return strict JSON ONLY:
{"rootCause": string, "severity": "critical"|"high"|"medium"|"low", "callChain": string[], "patches": [{"file": string, "issue": string, "fixedCode": string}]}`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          ...(webCtx?.securityRule ? { systemInstruction: webCtx.securityRule } : {}),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const parsed = safeParseJson(response.text || "");
      if (!parsed) {
        return res.status(502).json({ success: false, error: "Model returned malformed JSON for bug trace." });
      }
      return res.json({
        success: true,
        ...parsed,
        sources: webCtx?.fetchedSources || [],
        groundingTimestamp: webCtx?.timestamp || new Date().toISOString(),
        modelUsed,
      });
    }

    return res.status(400).json({ success: false, error: "Unknown deliverable kind." });
  } catch (err: any) {
    const st = extractErrorHttpStatus(err, 503);
    return res.status(st).json({
      success: false,
      unavailable: true,
      error: formatFriendlyGeminiError(err, "Deliverable generation temporarily unavailable."),
    });
  }
});

/* -------------------------------------------------------------------------- */
/*                                WEBSOCKET SERVER                            */
/* -------------------------------------------------------------------------- */

const wss = new WebSocketServer({ noServer: true });

// Attach upgrade listener to support both /ws and /ws/live (with strict Origin / CSWSH guard)
server.on("upgrade", (request, socket, head) => {
  try {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost:3000"}`);
    if (url.pathname === "/ws" || url.pathname === "/ws/live") {
      if (!isAllowedWebSocketOrigin(request.headers.origin, request.headers.host, request.headers["x-forwarded-host"])) {
        try {
          socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        } catch {}
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    } else {
      try {
        socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      } catch {}
      socket.destroy();
    }
  } catch {
    socket.destroy();
  }
});

wss.on("connection", (ws: WebSocket) => {
  console.log("[WebSocket] Client connected to SARVAGYA Resilient Bridge");

  let liveSession: any = null;
  let liveConnecting = false;
  let liveUnavailable = false;

  const closeLiveSession = () => {
    if (liveSession) {
      try {
        liveSession.close?.();
      } catch {}
      liveSession = null;
    }
    liveConnecting = false;
  };

  ws.send(
    JSON.stringify({
      type: "SYSTEM_READY",
      status: "SARVAGYA Multimodal Resilient Bridge Online",
      sampleRateInput: 16000,
      sampleRateOutput: 24000,
      liveCapable: isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini"),
      attribution: "🇮🇳 Made in India • Created by Aryan Sharma",
    })
  );

  ws.on("message", async (data: Buffer | string) => {
    try {
      const parsed = JSON.parse(data.toString());

      if (parsed.type === "PING" || parsed.type === "ping") {
        ws.send(JSON.stringify({ type: "PONG", timestamp: Date.now() }));
        return;
      }

      if (parsed.type === "START_LIVE_SESSION") {
        closeLiveSession();
        liveUnavailable = false;
        const requestedVoice = String(parsed.voice || "Kore");
        const liveKeyValidation = getApiKeyValidation(process.env.GEMINI_API_KEY, "gemini");
        if (!liveKeyValidation.valid) {
          liveUnavailable = true;
          ws.send(
            JSON.stringify({
              type: "LIVE_UNAVAILABLE",
              code: liveKeyValidation.status,
              reason: liveKeyValidation.reason || "GEMINI_API_KEY missing or invalid on server",
            })
          );
          return;
        }
        const catalog = await refreshGeminiCatalog(false).catch(() => null);
        const catalogLiveAudio = (catalog?.models || [])
          .filter((m) => m.supportedOperations.includes("liveAudio"))
          .map((m) => m.actualModelId);
        const allowedLiveModels = Array.from(
          new Set(["gemini-4-live", ...VERIFIED_GEMINI_LIVE_AUDIO_MODELS, ...catalogLiveAudio])
        );
        const requestedRaw = parsed.model ? String(parsed.model).trim() : "";
        const requestedModel =
          requestedRaw && requestedRaw !== "auto" && allowedLiveModels.includes(requestedRaw)
            ? requestedRaw
            : "gemini-4-live";
        const requestedThinkingRaw = String(parsed.thinkingLevel || "").trim().toUpperCase();
        const liveThinkingLevel =
          requestedThinkingRaw === "LOW"
            ? ThinkingLevel.LOW
            : requestedThinkingRaw === "MEDIUM"
            ? ThinkingLevel.MEDIUM
            : requestedThinkingRaw === "HIGH" || requestedModel === "gemini-3.8-live-extended-thinking"
            ? ThinkingLevel.HIGH
            : null;

        liveConnecting = true;
        try {
          liveSession = await withTimeout(
            liveAi.live.connect({
              model: requestedModel,
              config: {
                responseModalities: [Modality.AUDIO],
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                ...(liveThinkingLevel
                  ? { thinkingConfig: { thinkingLevel: liveThinkingLevel } }
                  : {}),
                speechConfig: {
                  voiceConfig: { prebuiltVoiceConfig: { voiceName: requestedVoice } },
                },
                systemInstruction:
                  String(parsed.systemInstruction || "") ||
                  "You are SARVAGYA Live Voice & Vision Agent. Speak concisely, clearly, and helpfully in natural conversation.",
              } as any,
              callbacks: {
                onmessage: (message: LiveServerMessage) => {
                  if (ws.readyState !== WebSocket.OPEN) return;
                  const content = message.serverContent;
                  if (content?.inputTranscription?.text) {
                    ws.send(JSON.stringify({ type: "INPUT_TRANSCRIPT", text: content.inputTranscription.text }));
                  }
                  if (content?.outputTranscription?.text) {
                    ws.send(JSON.stringify({ type: "OUTPUT_TRANSCRIPT", text: content.outputTranscription.text }));
                  }
                  for (const part of content?.modelTurn?.parts ?? []) {
                    if (part.inlineData?.data) {
                      ws.send(
                        JSON.stringify({
                          type: "LIVE_AUDIO",
                          audio: part.inlineData.data,
                          mimeType: part.inlineData.mimeType || "audio/pcm;rate=24000",
                        })
                      );
                    }
                    if (part.text) {
                      ws.send(JSON.stringify({ type: "OUTPUT_TRANSCRIPT", text: part.text }));
                    }
                  }
                  if (content?.interrupted) {
                    ws.send(JSON.stringify({ type: "INTERRUPTED", timestamp: Date.now() }));
                  }
                  if (content?.turnComplete) {
                    ws.send(JSON.stringify({ type: "TURN_COMPLETE", timestamp: Date.now() }));
                  }
                },
                onerror: (err: any) => {
                  liveUnavailable = true;
                  closeLiveSession();
                  if (ws.readyState === WebSocket.OPEN) {
                    ws.send(
                      JSON.stringify({
                        type: "LIVE_UNAVAILABLE",
                        reason: err?.message || "Gemini Live stream error",
                      })
                    );
                  }
                },
                onclose: () => {
                  liveSession = null;
                  liveConnecting = false;
                  if (ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ type: "LIVE_CLOSED", timestamp: Date.now() }));
                  }
                },
              },
            }),
            8000,
            "LIVE_CONNECT_TIMEOUT"
          );
          liveConnecting = false;
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "LIVE_CONNECTED",
                model: requestedModel,
                voice: requestedVoice,
                thinkingLevel: liveThinkingLevel || "MINIMAL",
                sampleRateInput: 16000,
                sampleRateOutput: 24000,
              })
            );
          }
        } catch (liveErr: any) {
          liveUnavailable = true;
          closeLiveSession();
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "LIVE_UNAVAILABLE",
                reason: liveErr?.message || "Live API unavailable on this key",
              })
            );
          }
        }
        return;
      }

      if (parsed.type === "START_LIVE_TRANSLATE") {
        closeLiveSession();
        liveUnavailable = false;
        const translateKeyValidation = getApiKeyValidation(process.env.GEMINI_API_KEY, "gemini");
        if (!translateKeyValidation.valid) {
          liveUnavailable = true;
          ws.send(
            JSON.stringify({
              type: "LIVE_UNAVAILABLE",
              code: translateKeyValidation.status,
              reason: translateKeyValidation.reason || "GEMINI_API_KEY missing or invalid on server",
            })
          );
          return;
        }
        const targetLanguageCode = String(parsed.targetLanguageCode || "en").trim() || "en";
        const sourceLanguageCode = parsed.sourceLanguageCode ? String(parsed.sourceLanguageCode).trim() : "";
        const translateModel = "gemini-4-live-translate";
        liveConnecting = true;
        try {
          liveSession = await withTimeout(
            liveAi.live.connect({
              model: translateModel,
              config: {
                responseModalities: [Modality.AUDIO],
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                translationConfig: {
                  targetLanguageCode,
                  echoTargetLanguage: false,
                  ...(sourceLanguageCode ? { sourceLanguageCode } : {}),
                },
              } as any,
              callbacks: {
                onmessage: (message: LiveServerMessage) => {
                  if (ws.readyState !== WebSocket.OPEN) return;
                  const content: any = message.serverContent;
                  if (content?.interimInputTranscription?.text) {
                    ws.send(JSON.stringify({ type: "INTERIM_TRANSCRIPT", text: content.interimInputTranscription.text }));
                  }
                  if (content?.inputTranscription?.text) {
                    ws.send(JSON.stringify({ type: "INPUT_TRANSCRIPT", text: content.inputTranscription.text }));
                  }
                  if (content?.outputTranscription?.text) {
                    ws.send(JSON.stringify({ type: "OUTPUT_TRANSCRIPT", text: content.outputTranscription.text }));
                  }
                  for (const part of content?.modelTurn?.parts ?? []) {
                    if (part.inlineData?.data) {
                      ws.send(
                        JSON.stringify({
                          type: "LIVE_AUDIO",
                          audio: part.inlineData.data,
                          mimeType: part.inlineData.mimeType || "audio/pcm;rate=24000",
                        })
                      );
                    }
                    if (part.text) {
                      ws.send(JSON.stringify({ type: "OUTPUT_TRANSCRIPT", text: part.text }));
                    }
                  }
                  if (content?.turnComplete) {
                    ws.send(JSON.stringify({ type: "TURN_COMPLETE", timestamp: Date.now() }));
                  }
                },
                onerror: (err: any) => {
                  liveUnavailable = true;
                  closeLiveSession();
                  if (ws.readyState === WebSocket.OPEN) {
                    ws.send(
                      JSON.stringify({
                        type: "LIVE_UNAVAILABLE",
                        reason: err?.message || "Live translation stream error",
                      })
                    );
                  }
                },
                onclose: () => {
                  liveSession = null;
                  liveConnecting = false;
                  if (ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ type: "LIVE_CLOSED", timestamp: Date.now() }));
                  }
                },
              },
            }),
            8000,
            "LIVE_TRANSLATE_CONNECT_TIMEOUT"
          );
          liveConnecting = false;
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "LIVE_CONNECTED",
                mode: "translate",
                model: translateModel,
                targetLanguageCode,
                sourceLanguageCode: sourceLanguageCode || "auto",
                sampleRateInput: 16000,
                sampleRateOutput: 24000,
              })
            );
          }
        } catch (liveErr: any) {
          liveUnavailable = true;
          closeLiveSession();
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "LIVE_UNAVAILABLE",
                reason: liveErr?.message || "Live Translation API unavailable on this key",
              })
            );
          }
        }
        return;
      }

      if (parsed.type === "START_LIVE_TRANSCRIBE") {
        closeLiveSession();
        liveUnavailable = false;
        const transcribeKeyValidation = getApiKeyValidation(process.env.GEMINI_API_KEY, "gemini");
        if (!transcribeKeyValidation.valid) {
          liveUnavailable = true;
          ws.send(
            JSON.stringify({
              type: "LIVE_UNAVAILABLE",
              code: transcribeKeyValidation.status,
              reason: transcribeKeyValidation.reason || "GEMINI_API_KEY missing or invalid on server",
            })
          );
          return;
        }
        const transcribeModel = "gemini-3.5-transcribe-live";
        liveConnecting = true;
        try {
          liveSession = await withTimeout(
            liveAi.live.connect({
              model: transcribeModel,
              config: {
                responseModalities: [Modality.TEXT],
                inputAudioTranscription: {
                  languageCodes: [],
                },
              } as any,
              callbacks: {
                onmessage: (message: LiveServerMessage) => {
                  if (ws.readyState !== WebSocket.OPEN) return;
                  const content: any = message.serverContent;
                  if (content?.interimInputTranscription?.text) {
                    ws.send(JSON.stringify({ type: "INTERIM_TRANSCRIPT", text: content.interimInputTranscription.text }));
                  }
                  if (content?.inputTranscription?.text) {
                    ws.send(JSON.stringify({ type: "INPUT_TRANSCRIPT", text: content.inputTranscription.text }));
                  }
                  for (const part of content?.modelTurn?.parts ?? []) {
                    if (part.text) {
                      ws.send(JSON.stringify({ type: "OUTPUT_TRANSCRIPT", text: part.text }));
                    }
                  }
                  if (content?.turnComplete) {
                    ws.send(JSON.stringify({ type: "TURN_COMPLETE", timestamp: Date.now() }));
                  }
                },
                onerror: (err: any) => {
                  liveUnavailable = true;
                  closeLiveSession();
                  if (ws.readyState === WebSocket.OPEN) {
                    ws.send(
                      JSON.stringify({
                        type: "LIVE_UNAVAILABLE",
                        reason: err?.message || "Live transcription stream error",
                      })
                    );
                  }
                },
                onclose: () => {
                  liveSession = null;
                  liveConnecting = false;
                  if (ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ type: "LIVE_CLOSED", timestamp: Date.now() }));
                  }
                },
              },
            }),
            8000,
            "LIVE_TRANSCRIBE_CONNECT_TIMEOUT"
          );
          liveConnecting = false;
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "LIVE_CONNECTED",
                mode: "transcribe",
                model: transcribeModel,
                sampleRateInput: 16000,
              })
            );
          }
        } catch (liveErr: any) {
          liveUnavailable = true;
          closeLiveSession();
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "LIVE_UNAVAILABLE",
                reason: liveErr?.message || "Live Transcription API unavailable on this key",
              })
            );
          }
        }
        return;
      }

      if (parsed.type === "STOP_LIVE_SESSION") {
        closeLiveSession();
        ws.send(JSON.stringify({ type: "LIVE_CLOSED", timestamp: Date.now() }));
        return;
      }

      if (parsed.type === "LIVE_TEXT" && parsed.text) {
        if (liveSession && !liveUnavailable) {
          liveSession.sendRealtimeInput({ text: String(parsed.text) });
        } else {
          ws.send(JSON.stringify({ type: "LIVE_UNAVAILABLE", reason: "No active Live session" }));
        }
        return;
      }

      if (parsed.type === "ai_stream_resume") {
        // Stream resumption acknowledge
        ws.send(
          JSON.stringify({
            type: "stream_resumed",
            requestId: parsed.requestId,
            lastSequence: parsed.lastSequence || 0,
            status: "synced",
          })
        );
        return;
      }

      // SARVAGYA Multi-Model Orchestrated Query over WebSocket
      if (parsed.type === "SARVAGYA_ORCHESTRATE" || parsed.type === "gemini_chat_query") {
        const queryMessage = parsed.message || parsed.prompt || parsed.query || "";
        const wsModelLower = String(parsed.model || "").toLowerCase();
        const queryMode =
          parsed.mode ||
          (wsModelLower === "astra" || wsModelLower.startsWith("gpt-")
            ? "astra"
            : wsModelLower.includes("claude")
            ? "claude"
            : wsModelLower.includes("deepseek")
            ? "deepseek"
            : "auto");
        const reqId = parsed.requestId || `ws-req-${Date.now()}`;

        aiOrchestrator.orchestrate(queryMessage, {
          requestId: reqId,
          mode: queryMode,
          enableSearch: parsed.enableSearch !== false,
          enableCodeExecution: !!parsed.enableCodeExecution,
          attachments: parsed.attachments || [],
          onEvent: (event: SARVAGYAEvent) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify(event));
            }
          },
        }).catch((err) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                requestId: reqId,
                sequence: 999,
                timestamp: new Date().toISOString(),
                type: "error",
                payload: { error: err.message || "Orchestration error" },
              })
            );
          }
        });
        return;
      }

      if (parsed.type === "AUDIO_FRAME") {
        if (liveSession && !liveUnavailable && !liveConnecting && parsed.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: String(parsed.audio), mimeType: "audio/pcm;rate=16000" },
          });
        } else {
          ws.send(
            JSON.stringify({
              type: "AUDIO_ACK",
              receivedSize: parsed.audio?.length || 0,
              timestamp: Date.now(),
            })
          );
        }
        return;
      }

      if (parsed.type === "VISION_FRAME") {
        if (parsed.imageBase64) {
          const cleanB64 = String(parsed.imageBase64).replace(/^data:image\/\w+;base64,/, "");
          if (liveSession && !liveUnavailable && !liveConnecting) {
            liveSession.sendRealtimeInput({
              video: { data: cleanB64, mimeType: "image/jpeg" },
            });
          } else {
            const { response: resp } = await generateContentSafe({
              contents: {
                parts: [
                  {
                    inlineData: {
                      data: cleanB64,
                      mimeType: "image/jpeg",
                    },
                  },
                  { text: "Analyze what you see in this live video frame in 2 succinct sentences." },
                ],
              },
            });
            ws.send(
              JSON.stringify({
                type: "VISION_ANALYSIS",
                observation: resp.text,
                timestamp: Date.now(),
              })
            );
          }
        }
      }
    } catch (err: any) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "ERROR", error: err.message }));
      }
    }
  });

  ws.on("close", () => {
    closeLiveSession();
    console.log("[WebSocket] Client disconnected");
  });
});

/* -------------------------------------------------------------------------- */
/*                          VITE & STATIC SERVER                             */
/* -------------------------------------------------------------------------- */

const VITE_NOOP_CLIENT_ESM = `// SARVAGYA Dev Client (HMR Disabled cleanly — zero WebSocket connections)
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== "undefined") {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = void 0; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== "." && url[0] !== "/")) return url;
  const pathname = url.replace(/[?#].*$/, "");
  const parsed = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (parsed.search ? "&" + parsed.search.slice(1) : "") + (parsed.hash || "");
}
export class ErrorOverlay {
  constructor() {}
}
`;

async function startServer() {
  const sendPublicScript = (filename: string, res: Response) => {
    const candidates = [
      path.resolve(__dirname, "public", filename),
      path.resolve(__dirname, "dist", filename),
      path.resolve(process.cwd(), "public", filename),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(candidate);
        return true;
      }
    }
    return false;
  };

  app.get("/evolutionWorker.js", (_req: Request, res: Response) => {
    if (!sendPublicScript("evolutionWorker.js", res)) {
      res.status(404).type("application/javascript").send("// evolutionWorker.js not found\n");
    }
  });

  app.get("/sw.js", (_req: Request, res: Response) => {
    if (!sendPublicScript("sw.js", res)) {
      res.status(404).type("application/javascript").send("// sw.js not found\n");
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    });
    // Intercept /@vite/client before vite.middlewares so Vite 8 never dials ws://localhost:24678
    app.get("/@vite/client", (_req: Request, res: Response) => {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.send(VITE_NOOP_CLIENT_ESM);
    });
    app.use("/api", (_req: Request, res: Response) => {
      res.status(404).json({ success: false, error: "API route not found" });
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      if (
        req.path.startsWith("/api/") ||
        /\.(js|mjs|cjs|css|map|json|wasm|svg|png|jpe?g|webp|ico|woff2?|txt)$/i.test(req.path)
      ) {
        return res.status(404).type("text/plain").send("Not found");
      }
      return res.sendFile(path.resolve(distPath, "index.html"));
    });
  }

  server.on("error", (err: NodeJS.ErrnoException) => {
    console.error("HTTP server error:", err);
    if (err.code === "EADDRINUSE" || err.code === "EACCES") {
      process.exit(1);
    }
  });

  server.listen(Number(PORT), "0.0.0.0", () => {
    console.log(`🚀 SARVAGYA AI Full-Stack Server active at http://localhost:${PORT}`);
    discoverMcpServer(actionCenterStore, "sarvagya-internal-mcp").catch((err) => {
      console.warn("[ActionCenter] Initial internal MCP discovery deferred:", err?.message);
    });
    if (!process.env.NODE_TEST_CONTEXT && process.env.DISABLE_BACKGROUND_POLLING !== "true") {
      void probeBootGeminiWorkhorses().catch(() => {});
      void runLiveConnectivityTests("all")
        .then((res) => {
          console.log(
            `[Connectivity] Boot warmup complete: ${res.snapshot.summary.connectedVerified}/${res.snapshot.summary.total} providers CONNECTED (${res.snapshot.summary.overallState})`
          );
        })
        .catch((err) => {
          console.warn("[Connectivity] Boot warmup deferred:", err?.message);
        });
    }
    globalConnectivityEngine.startScheduledMaintenance(executeMaintenanceCycle, 5 * 60_000);
  });
}

process.on("unhandledRejection", (reason) => {
  console.error("[server] Unhandled promise rejection (non-fatal):", reason);
});

process.on("uncaughtException", (err: NodeJS.ErrnoException) => {
  console.error("[server] Uncaught exception:", err);
  if (err.code === "EADDRINUSE" || err.code === "EACCES") {
    process.exit(1);
  }
});

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

// Cloud Run Graceful Shutdown & WebSocket Session Drain Handler
process.on("SIGTERM", () => {
  console.log("SIGTERM received: notifying active WebSocket clients before shutdown...");
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify({ type: "server_shutdown", reason: "Cloud Run instance scaling" }));
      client.close(1001, "Server shutting down");
    }
  });
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 8000);
});

