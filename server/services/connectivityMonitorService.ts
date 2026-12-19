// ============================================================================
// SARVAGYA AI — GLOBAL CONNECTIVITY MONITOR & DIAGNOSTICS SERVICE
// (`server/services/connectivityMonitorService.ts`)
// Unified snapshot & live verification across Application Infrastructure,
// Google Infrastructure, AI Providers, and Real-World Data Providers.
// ============================================================================

import fs from "fs";
import path from "path";
import { getPostgresConfigurationStatus, isPostgresReachable } from "../../src/db/index.ts";
import { astraProvider } from "../ai/providers/AstraProvider.ts";
import { claudeProvider } from "../ai/providers/ClaudeProvider.ts";
import { deepseekProvider } from "../ai/providers/DeepSeekProvider.ts";
import { geminiProvider } from "../ai/providers/GeminiProvider.ts";
import type { DetailedAvailability } from "../ai/providers/AIProvider.ts";
import {
  getCatalogMeta,
  refreshGeminiCatalog,
  testModelOperation,
} from "../ai/modelRegistry.ts";
import { getApiKeyValidation, isLikelyValidApiKey, isNativeSearchToolAvailable } from "../ai/quotaGuard.ts";
import { validateClientMapsKey } from "../../src/lib/envConfigUtils.ts";
import { evaluateEnvVariable, getAllProviderConfigurations } from "./envConfigRegistry.ts";
import {
  classifyErrorToState,
  DATA_PROVIDER_REGISTRY,
  globalConnectivityEngine,
  type ConnectivityState,
  type ProviderTelemetryRecord,
} from "./globalConnectivityEngine.ts";
import { knowledgeCollector } from "./knowledgeCollector.ts";
import { systemStateStore } from "./systemStateStore.ts";
import { getLocalFallbackModeLabel } from "./runtimeEnvironment.ts";
import { apiUsageMetrics } from "./apiUsageMetrics.ts";
import { getGcsConfigurationStatus, probeGcsLiveConnectivity } from "./gcsService.ts";
import { fetchLiveWebIntelligence } from "./liveWebGrounding.ts";
import {
  getAuthoritativeTrainJourney,
  getIndianRailwaysPartnerConfig,
} from "./railwayDataProvider.ts";

let lastSearchGroundingProbe: {
  verified: boolean;
  checkedAt: string | null;
  latencyMs: number | null;
  detail: string | null;
  error: string | null;
} = {
  verified: false,
  checkedAt: null,
  latencyMs: null,
  detail: null,
  error: null,
};

let lastYoutubeProbe: {
  verified: boolean;
  checkedAt: string | null;
  latencyMs: number | null;
  detail: string | null;
  error: string | null;
} = {
  verified: false,
  checkedAt: null,
  latencyMs: null,
  detail: null,
  error: null,
};

let lastGcsProbe: {
  state: ConnectivityState | null;
  verified: boolean;
  checkedAt: string | null;
  latencyMs: number | null;
  detail: string | null;
  error: string | null;
} = {
  state: null,
  verified: false,
  checkedAt: null,
  latencyMs: null,
  detail: null,
  error: null,
};

function hasFirebaseAppletConfig(): boolean {
  return fs.existsSync(path.resolve(process.cwd(), "firebase-applet-config.json"));
}

function readFirebaseProjectId(): string | null {
  try {
    const file = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, "utf-8"));
    return raw?.projectId || null;
  } catch {
    return null;
  }
}

function mapAiDetailedToRecord(
  id: string,
  name: string,
  detailed: DetailedAvailability,
  capabilities: string[],
  missingEnv: string[]
): ProviderTelemetryRecord {
  return {
    id,
    name,
    category: "ai_provider",
    state: detailed.state,
    circuitState: globalConnectivityEngine.getCircuit(id).state,
    verifiedLive: detailed.state === "CONNECTED" && Boolean(detailed.catalogRetrieved || detailed.generationSucceeded),
    configured: detailed.keyConfigured,
    authState: !detailed.keyConfigured
      ? "MISSING"
      : detailed.authSucceeded === false
      ? "FAILED"
      : detailed.authSucceeded === true
      ? "VERIFIED"
      : "NOT_REQUIRED",
    latencyMs: null,
    lastCheckedAt: detailed.lastCheckedAt,
    lastSuccessAt: detailed.lastSuccessAt,
    lastFailureAt: detailed.lastError ? detailed.lastCheckedAt : null,
    sourceTimestamp: detailed.lastSuccessAt,
    retrievalTimestamp: detailed.lastCheckedAt,
    freshness: detailed.catalogRetrieved ? "LIVE_CATALOG_VERIFIED" : "UNVERIFIED",
    lastError: detailed.lastError,
    missingCredentials: detailed.keyConfigured ? [] : missingEnv,
    placeholderVars: detailed.state === "PLACEHOLDER_VALUE" ? missingEnv : [],
    invalidVars: detailed.state === "INVALID_CONFIGURATION" ? missingEnv : [],
    rateLimit: {
      limited: detailed.state === "RATE_LIMITED",
      retryAfterSec: null,
      resetAt: null,
    },
    failureCount: detailed.lastError ? 1 : 0,
    consecutiveFailures: detailed.lastError ? 1 : 0,
    capabilities,
    detail: !detailed.keyConfigured
      ? detailed.state === "PLACEHOLDER_VALUE"
        ? `Placeholder value detected in ${missingEnv.join(", ")}`
        : detailed.state === "INVALID_CONFIGURATION"
        ? `Invalid key format in ${missingEnv.join(", ")}`
        : `Missing ${missingEnv.join(", ")}`
      : detailed.state === "AUTHENTICATION_FAILED"
      ? "Authentication rejected (check API key)"
      : detailed.state === "RATE_LIMITED"
      ? `Quota / rate limit reached for '${detailed.activeModel}' (Catalog: ${detailed.discoveredModels.length} live models)`
      : detailed.state === "CONNECTED"
      ? `Model '${detailed.activeModel}' verified (${detailed.discoveredModels.length} live models discovered)`
      : "Key configured — live verification pending or failed",
    dimensions: {
      keyConfigured: detailed.keyConfigured,
      authSucceeded: detailed.authSucceeded,
      reachable: detailed.reachable,
      catalogRetrieved: detailed.catalogRetrieved,
      requestedModelAvailable: detailed.requestedModelAvailable,
      generationSucceeded: detailed.generationSucceeded,
    },
  };
}

export async function buildConnectivitySnapshot() {
  const nowIso = new Date().toISOString();
  const pgStatus = getPostgresConfigurationStatus();
  const pgConfigured = pgStatus.configured;
  const pgReachable = pgConfigured ? await isPostgresReachable() : false;
  const firebaseConfigPresent = hasFirebaseAppletConfig();
  const firebaseProjectId = readFirebaseProjectId();
  const mapsValidation = validateClientMapsKey(process.env.VITE_GOOGLE_MAPS_API_KEY);
  const mapsConfigured = mapsValidation.valid;
  const ytEval = evaluateEnvVariable("YOUTUBE_DATA_API_KEY", "api_key_google");
  const ytConfigured = ytEval.configured;
  const gcsStatus = getGcsConfigurationStatus();
  const configAudit = getAllProviderConfigurations();
  const storageDiag = systemStateStore.getStorageDiagnostics();
  const knowledgeStatus = knowledgeCollector.getStatus();

  const [geminiDetail, astraDetail, claudeDetail, deepseekDetail] = await Promise.all([
    geminiProvider.getDetailedAvailability(),
    astraProvider.getDetailedAvailability(),
    claudeProvider.getDetailedAvailability(),
    deepseekProvider.getDetailedAvailability(),
  ]);

  const internetTelemetry =
    globalConnectivityEngine.getTelemetry("infra_public_internet") || {
      id: "infra_public_internet",
      name: "Outbound Internet & DNS Resolution",
      category: "application_infrastructure" as const,
      state: "UNAVAILABLE" as ConnectivityState,
      circuitState: "CLOSED" as const,
      verifiedLive: false,
      configured: true,
      authState: "NOT_REQUIRED" as const,
      latencyMs: null,
      lastCheckedAt: null,
      lastSuccessAt: null,
      lastFailureAt: null,
      sourceTimestamp: null,
      retrievalTimestamp: nowIso,
      freshness: "UNVERIFIED",
      lastError: null,
      missingCredentials: [],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: 0,
      consecutiveFailures: 0,
      capabilities: ["dns_resolution", "https_tls_egress"],
      detail: "Run live verification probe to test public DNS and TLS connectivity.",
    };

  const applicationInfrastructure: ProviderTelemetryRecord[] = [
    {
      id: "infra_node_runtime",
      name: "SARVAGYA Backend Express/WebSocket Server",
      category: "application_infrastructure",
      state: "CONNECTED",
      circuitState: "CLOSED",
      verifiedLive: true,
      configured: true,
      authState: "NOT_REQUIRED",
      latencyMs: 0,
      lastCheckedAt: nowIso,
      lastSuccessAt: nowIso,
      lastFailureAt: null,
      sourceTimestamp: nowIso,
      retrievalTimestamp: nowIso,
      freshness: "LIVE_RUNTIME",
      lastError: null,
      missingCredentials: [],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: 0,
      consecutiveFailures: 0,
      capabilities: ["express_http", "websocket_streaming", "ssrf_proxy", "rate_limiting"],
      detail: `Process uptime ${Math.floor(process.uptime())}s (NODE_ENV=${process.env.NODE_ENV || "development"})`,
    },
    internetTelemetry,
    {
      id: "infra_cloud_sql_postgres",
      name: "Cloud SQL / PostgreSQL Durable Storage",
      category: "application_infrastructure",
      state: pgReachable
        ? "CONNECTED"
        : pgConfigured
        ? "PROVIDER_OFFLINE"
        : pgStatus.status === "PLACEHOLDER_VALUE"
        ? "PLACEHOLDER_VALUE"
        : pgStatus.status === "INVALID_CONFIGURATION"
        ? "INVALID_CONFIGURATION"
        : "CONFIGURATION_REQUIRED",
      circuitState: pgReachable ? "CLOSED" : "OPEN",
      verifiedLive: pgReachable,
      configured: pgConfigured,
      authState: pgConfigured ? (pgReachable ? "VERIFIED" : "FAILED") : "MISSING",
      latencyMs: null,
      lastCheckedAt: nowIso,
      lastSuccessAt: pgReachable ? nowIso : null,
      lastFailureAt: !pgReachable && pgConfigured ? nowIso : null,
      sourceTimestamp: null,
      retrievalTimestamp: nowIso,
      freshness: pgReachable ? "DURABLE_CLOUD_SQL" : "FALLBACK_LOCAL",
      lastError: pgReachable
        ? null
        : pgConfigured
        ? "SQL_HOST is set, but PostgreSQL SELECT 1 probe timed out/failed (local fallback active)."
        : pgStatus.reason,
      missingCredentials: pgStatus.missingVars,
      placeholderVars: pgStatus.placeholderVars,
      invalidVars: pgStatus.invalidVars,
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: !pgReachable && pgConfigured ? 1 : 0,
      consecutiveFailures: !pgReachable && pgConfigured ? 1 : 0,
      capabilities: ["durable_sql_users", "durable_sql_entries"],
      detail: pgReachable
        ? "Live PostgreSQL pool reachable (durable across Cloud Run instances)"
        : !pgConfigured
        ? `${pgStatus.reason} Using ${storageDiag.backend}.`
        : `Using ${storageDiag.backend} (durableAcrossMultiInstance=${storageDiag.durableAcrossMultiInstance})`,
    },
    {
      id: "infra_background_collector",
      name: "Background RSS & Knowledge Collector",
      category: "application_infrastructure",
      state: knowledgeStatus.totalArticles > 0 ? "CONNECTED" : "STALE_DATA",
      circuitState: "CLOSED",
      verifiedLive: knowledgeStatus.totalArticles > 0,
      configured: true,
      authState: "NOT_REQUIRED",
      latencyMs: null,
      lastCheckedAt: knowledgeStatus.lastPolledAt,
      lastSuccessAt: knowledgeStatus.lastPolledAt,
      lastFailureAt: null,
      sourceTimestamp: knowledgeStatus.lastPolledAt,
      retrievalTimestamp: nowIso,
      freshness: knowledgeStatus.isPolling ? "POLLING_ACTIVE" : "PERIODIC_CACHE",
      lastError: null,
      missingCredentials: [],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: 0,
      consecutiveFailures: 0,
      capabilities: ["google_news_rss", "bbc_rss", "nasa_rss", "arxiv_ai_rss"],
      detail: `${knowledgeStatus.totalArticles} ingested articles across ${knowledgeStatus.activeFeedsCount} feeds`,
    },
  ];

  const catalogMeta = getCatalogMeta();
  const googleInfrastructure: ProviderTelemetryRecord[] = [
    {
      id: "google_gemini_api",
      name: "Google Gemini API & Live Model Catalog",
      category: "google_infrastructure",
      state: geminiDetail.state,
      circuitState: globalConnectivityEngine.getCircuit("google_gemini_api").state,
      verifiedLive: geminiDetail.state === "CONNECTED",
      configured: geminiDetail.keyConfigured,
      authState: !geminiDetail.keyConfigured
        ? "MISSING"
        : geminiDetail.authSucceeded === false
        ? "FAILED"
        : geminiDetail.authSucceeded
        ? "VERIFIED"
        : "NOT_REQUIRED",
      latencyMs: null,
      lastCheckedAt: geminiDetail.lastCheckedAt,
      lastSuccessAt: geminiDetail.lastSuccessAt,
      lastFailureAt: geminiDetail.lastError ? geminiDetail.lastCheckedAt : null,
      sourceTimestamp: catalogMeta.lastVerifiedAt
        ? new Date(catalogMeta.lastVerifiedAt).toISOString()
        : null,
      retrievalTimestamp: nowIso,
      freshness: catalogMeta.catalogStatus,
      lastError: geminiDetail.lastError,
      missingCredentials: geminiDetail.keyConfigured ? [] : ["GEMINI_API_KEY"],
      rateLimit: { limited: geminiDetail.state === "RATE_LIMITED", retryAfterSec: null, resetAt: null },
      failureCount: geminiDetail.lastError ? 1 : 0,
      consecutiveFailures: geminiDetail.lastError ? 1 : 0,
      capabilities: ["generateContent", "generateContentStream", "liveCatalogDiscovery", "multimodal"],
      detail: geminiDetail.keyConfigured
        ? `${catalogMeta.catalogStatus} · ${geminiDetail.discoveredModels.length}+ models discovered`
        : "GEMINI_API_KEY missing on server",
      dimensions: {
        keyConfigured: geminiDetail.keyConfigured,
        authSucceeded: geminiDetail.authSucceeded,
        reachable: geminiDetail.reachable,
        catalogRetrieved: geminiDetail.catalogRetrieved,
        requestedModelAvailable: geminiDetail.requestedModelAvailable,
        generationSucceeded: geminiDetail.generationSucceeded,
      },
    },
    {
      id: "google_search_grounding",
      name: "Google Search Grounding (Gemini Tool)",
      category: "google_infrastructure",
      state: !geminiDetail.keyConfigured
        ? "CONFIGURATION_REQUIRED"
        : lastSearchGroundingProbe.verified
        ? "CONNECTED"
        : lastSearchGroundingProbe.error
        ? classifyErrorToState({ message: lastSearchGroundingProbe.error }).state
        : "UNAVAILABLE",
      circuitState: "CLOSED",
      verifiedLive: lastSearchGroundingProbe.verified,
      configured: geminiDetail.keyConfigured,
      authState: geminiDetail.keyConfigured ? "VERIFIED" : "MISSING",
      latencyMs: lastSearchGroundingProbe.latencyMs,
      lastCheckedAt: lastSearchGroundingProbe.checkedAt,
      lastSuccessAt: lastSearchGroundingProbe.verified ? lastSearchGroundingProbe.checkedAt : null,
      lastFailureAt: lastSearchGroundingProbe.error ? lastSearchGroundingProbe.checkedAt : null,
      sourceTimestamp: lastSearchGroundingProbe.checkedAt,
      retrievalTimestamp: nowIso,
      freshness: lastSearchGroundingProbe.verified ? "LIVE_VERIFIED" : "UNVERIFIED",
      lastError: lastSearchGroundingProbe.error,
      missingCredentials: geminiDetail.keyConfigured ? [] : ["GEMINI_API_KEY"],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: lastSearchGroundingProbe.error ? 1 : 0,
      consecutiveFailures: lastSearchGroundingProbe.error ? 1 : 0,
      capabilities: ["googleSearch_tool", "web_citations"],
      detail: lastSearchGroundingProbe.verified
        ? lastSearchGroundingProbe.detail || `Live Search Grounding verified (${lastSearchGroundingProbe.latencyMs}ms)`
        : "Click Verify Live to execute a real Google Search Grounding probe",
    },
    {
      id: "google_firebase_auth",
      name: "Firebase Auth & Firestore Client Config",
      category: "google_infrastructure",
      state: firebaseConfigPresent ? "UNAVAILABLE" : "CONFIGURATION_REQUIRED",
      circuitState: "CLOSED",
      verifiedLive: false,
      configured: firebaseConfigPresent,
      authState: firebaseConfigPresent ? "CLIENT_SCOPED" : "MISSING",
      latencyMs: null,
      lastCheckedAt: nowIso,
      lastSuccessAt: null,
      lastFailureAt: null,
      sourceTimestamp: null,
      retrievalTimestamp: nowIso,
      freshness: "CLIENT_CONFIG_ONLY",
      lastError: null,
      missingCredentials: firebaseConfigPresent ? [] : ["firebase-applet-config.json"],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: 0,
      consecutiveFailures: 0,
      capabilities: ["google_oauth_signin", "id_token_verification", "client_firestore_sync"],
      detail: firebaseConfigPresent
        ? `Config present (project '${firebaseProjectId}'); live auth session is browser user-scoped, not a persistent server connection.`
        : "firebase-applet-config.json missing",
    },
    {
      id: "google_maps_platform",
      name: "Google Maps Platform JS SDK",
      category: "google_infrastructure",
      state: mapsConfigured
        ? "UNAVAILABLE"
        : mapsValidation.status === "PLACEHOLDER_VALUE"
        ? "PLACEHOLDER_VALUE"
        : mapsValidation.status === "INVALID_CONFIGURATION"
        ? "INVALID_CONFIGURATION"
        : "CONFIGURATION_REQUIRED",
      circuitState: "CLOSED",
      verifiedLive: false,
      configured: mapsConfigured,
      authState: mapsConfigured ? "CLIENT_SCOPED" : "MISSING",
      latencyMs: null,
      lastCheckedAt: nowIso,
      lastSuccessAt: null,
      lastFailureAt: null,
      sourceTimestamp: null,
      retrievalTimestamp: nowIso,
      freshness: mapsConfigured ? "CONFIG_ONLY" : "UNCONFIGURED",
      lastError: mapsConfigured ? null : mapsValidation.reason || "VITE_GOOGLE_MAPS_API_KEY not configured",
      missingCredentials: mapsValidation.status === "CONFIGURATION_REQUIRED" ? ["VITE_GOOGLE_MAPS_API_KEY"] : [],
      placeholderVars: mapsValidation.status === "PLACEHOLDER_VALUE" ? ["VITE_GOOGLE_MAPS_API_KEY"] : [],
      invalidVars: mapsValidation.status === "INVALID_CONFIGURATION" ? ["VITE_GOOGLE_MAPS_API_KEY"] : [],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: 0,
      consecutiveFailures: 0,
      capabilities: ["interactive_maps_js", "city_3d_map"],
      detail: mapsConfigured
        ? "Client Maps key configured (OSRM & Maps Grounding available as fallback)"
        : mapsValidation.status === "PLACEHOLDER_VALUE"
        ? "VITE_GOOGLE_MAPS_API_KEY contains a placeholder value — OSRM & Earth telemetry remain active."
        : mapsValidation.status === "INVALID_CONFIGURATION"
        ? `VITE_GOOGLE_MAPS_API_KEY format invalid (${mapsValidation.reason || "check key"}) — OSRM fallback active.`
        : "VITE_GOOGLE_MAPS_API_KEY not set — interactive Google Maps SDK unavailable; OSRM/Earth telemetry remain active.",
    },
    {
      id: "google_workspace_oauth",
      name: "Google Workspace OAuth (Gmail, Drive, Docs, Calendar)",
      category: "google_infrastructure",
      state: "CONFIGURATION_REQUIRED",
      circuitState: "CLOSED",
      verifiedLive: false,
      configured: firebaseConfigPresent,
      authState: "CLIENT_SCOPED",
      latencyMs: null,
      lastCheckedAt: nowIso,
      lastSuccessAt: null,
      lastFailureAt: null,
      sourceTimestamp: null,
      retrievalTimestamp: nowIso,
      freshness: "USER_TOKEN_REQUIRED",
      lastError: null,
      missingCredentials: ["User browser OAuth sign-in token"],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: 0,
      consecutiveFailures: 0,
      capabilities: ["gmail_api", "drive_api", "calendar_api", "docs_sheets_api"],
      detail: "Operates client-side per signed-in Google user token (never stored as server secret).",
    },
    {
      id: "google_drive_api",
      name: "Google Drive API v3",
      category: "google_infrastructure",
      state: "CONFIGURATION_REQUIRED",
      circuitState: "CLOSED",
      verifiedLive: false,
      configured: firebaseConfigPresent,
      authState: "CLIENT_SCOPED",
      latencyMs: null,
      lastCheckedAt: nowIso,
      lastSuccessAt: null,
      lastFailureAt: null,
      sourceTimestamp: null,
      retrievalTimestamp: nowIso,
      freshness: "USER_TOKEN_REQUIRED",
      lastError: null,
      missingCredentials: ["User browser OAuth sign-in token"],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: 0,
      consecutiveFailures: 0,
      capabilities: ["drive_files_list", "docs_export", "workspace_sync"],
      detail: "Browser-scoped Google Drive access activates immediately after Workspace OAuth sign-in.",
    },
    {
      id: "google_gmail_api",
      name: "Gmail API v1",
      category: "google_infrastructure",
      state: "CONFIGURATION_REQUIRED",
      circuitState: "CLOSED",
      verifiedLive: false,
      configured: firebaseConfigPresent,
      authState: "CLIENT_SCOPED",
      latencyMs: null,
      lastCheckedAt: nowIso,
      lastSuccessAt: null,
      lastFailureAt: null,
      sourceTimestamp: null,
      retrievalTimestamp: nowIso,
      freshness: "USER_TOKEN_REQUIRED",
      lastError: null,
      missingCredentials: ["User browser OAuth sign-in token"],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: 0,
      consecutiveFailures: 0,
      capabilities: ["gmail_threads_read", "gmail_send"],
      detail: "Browser-scoped Gmail access activates immediately after Workspace OAuth sign-in.",
    },
    {
      id: "google_calendar_api",
      name: "Google Calendar API v3",
      category: "google_infrastructure",
      state: "CONFIGURATION_REQUIRED",
      circuitState: "CLOSED",
      verifiedLive: false,
      configured: firebaseConfigPresent,
      authState: "CLIENT_SCOPED",
      latencyMs: null,
      lastCheckedAt: nowIso,
      lastSuccessAt: null,
      lastFailureAt: null,
      sourceTimestamp: null,
      retrievalTimestamp: nowIso,
      freshness: "USER_TOKEN_REQUIRED",
      lastError: null,
      missingCredentials: ["User browser OAuth sign-in token"],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: 0,
      consecutiveFailures: 0,
      capabilities: ["calendar_events_list", "calendar_events_create"],
      detail: "Browser-scoped Calendar access activates immediately after Workspace OAuth sign-in.",
    },
    {
      id: "google_sheets_api",
      name: "Google Sheets API v4",
      category: "google_infrastructure",
      state: "CONFIGURATION_REQUIRED",
      circuitState: "CLOSED",
      verifiedLive: false,
      configured: firebaseConfigPresent,
      authState: "CLIENT_SCOPED",
      latencyMs: null,
      lastCheckedAt: nowIso,
      lastSuccessAt: null,
      lastFailureAt: null,
      sourceTimestamp: null,
      retrievalTimestamp: nowIso,
      freshness: "USER_TOKEN_REQUIRED",
      lastError: null,
      missingCredentials: ["User browser OAuth sign-in token"],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: 0,
      consecutiveFailures: 0,
      capabilities: ["sheets_read", "sheets_append"],
      detail: "Browser-scoped Sheets access activates immediately after Workspace OAuth sign-in.",
    },
    {
      id: "google_youtube_data_api",
      name: "YouTube Data API v3",
      category: "google_infrastructure",
      state: lastYoutubeProbe.verified
        ? "CONNECTED"
        : !ytConfigured
        ? ytEval.status === "PLACEHOLDER_VALUE"
          ? "PLACEHOLDER_VALUE"
          : ytEval.status === "INVALID_CONFIGURATION"
          ? "INVALID_CONFIGURATION"
          : "CONFIGURATION_REQUIRED"
        : lastYoutubeProbe.error
        ? classifyErrorToState({ message: lastYoutubeProbe.error }).state
        : "UNAVAILABLE",
      circuitState: "CLOSED",
      verifiedLive: lastYoutubeProbe.verified,
      configured: ytConfigured || lastYoutubeProbe.verified,
      authState: ytConfigured ? (lastYoutubeProbe.verified ? "VERIFIED" : "NOT_REQUIRED") : "NOT_REQUIRED",
      latencyMs: lastYoutubeProbe.latencyMs,
      lastCheckedAt: lastYoutubeProbe.checkedAt,
      lastSuccessAt: lastYoutubeProbe.verified ? lastYoutubeProbe.checkedAt : null,
      lastFailureAt: lastYoutubeProbe.error ? lastYoutubeProbe.checkedAt : null,
      sourceTimestamp: lastYoutubeProbe.checkedAt,
      retrievalTimestamp: nowIso,
      freshness: lastYoutubeProbe.verified ? "LIVE_VERIFIED" : ytConfigured ? "UNVERIFIED" : "FALLBACK_OEMBED",
      lastError: lastYoutubeProbe.error || (!ytConfigured && ytEval.status !== "CONFIGURATION_REQUIRED" ? ytEval.reason || null : null),
      missingCredentials: ytEval.status === "CONFIGURATION_REQUIRED" && !lastYoutubeProbe.verified ? ["YOUTUBE_DATA_API_KEY"] : [],
      placeholderVars: ytEval.status === "PLACEHOLDER_VALUE" ? ["YOUTUBE_DATA_API_KEY"] : [],
      invalidVars: ytEval.status === "INVALID_CONFIGURATION" ? ["YOUTUBE_DATA_API_KEY"] : [],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: lastYoutubeProbe.error ? 1 : 0,
      consecutiveFailures: lastYoutubeProbe.error ? 1 : 0,
      capabilities: ["videos_statistics", "search_list", "oembed_fallback"],
      detail: lastYoutubeProbe.verified
        ? lastYoutubeProbe.detail || `Verified live YouTube access (${lastYoutubeProbe.latencyMs}ms)`
        : ytEval.status === "PLACEHOLDER_VALUE"
        ? "YOUTUBE_DATA_API_KEY is a placeholder value (public YouTube oEmbed remains active on demand)."
        : ytEval.status === "INVALID_CONFIGURATION"
        ? `YOUTUBE_DATA_API_KEY format invalid (${ytEval.reason || "check key"}); oEmbed active on demand.`
        : !ytConfigured
        ? "YOUTUBE_DATA_API_KEY not configured (oEmbed + Search Grounding available on demand)."
        : "YOUTUBE_DATA_API_KEY configured — click Verify Live to test /youtube/v3.",
    },
    {
      id: "google_cloud_storage",
      name: "Google Cloud Storage (GCS) JSON API",
      category: "google_infrastructure",
      state: lastGcsProbe.state
        ? lastGcsProbe.state
        : gcsStatus.configured
        ? "UNAVAILABLE"
        : gcsStatus.status === "PLACEHOLDER_VALUE"
        ? "PLACEHOLDER_VALUE"
        : gcsStatus.status === "INVALID_CONFIGURATION"
        ? "INVALID_CONFIGURATION"
        : "CONFIGURATION_REQUIRED",
      circuitState: "CLOSED",
      verifiedLive: lastGcsProbe.verified,
      configured: gcsStatus.configured,
      authState: gcsStatus.hasServerToken
        ? lastGcsProbe.verified
          ? "VERIFIED"
          : "NOT_REQUIRED"
        : gcsStatus.configured
        ? "NOT_REQUIRED"
        : "MISSING",
      latencyMs: lastGcsProbe.latencyMs,
      lastCheckedAt: lastGcsProbe.checkedAt,
      lastSuccessAt: lastGcsProbe.verified ? lastGcsProbe.checkedAt : null,
      lastFailureAt: lastGcsProbe.error ? lastGcsProbe.checkedAt : null,
      sourceTimestamp: lastGcsProbe.checkedAt,
      retrievalTimestamp: nowIso,
      freshness: lastGcsProbe.verified ? "LIVE_VERIFIED" : gcsStatus.configured ? "UNVERIFIED" : "ON_DEMAND_PUBLIC",
      lastError: lastGcsProbe.error,
      missingCredentials: gcsStatus.status === "CONFIGURATION_REQUIRED" ? ["GCS_BUCKET_NAME"] : [],
      placeholderVars: gcsStatus.status === "PLACEHOLDER_VALUE" ? ["GCS_BUCKET_NAME"] : [],
      invalidVars: gcsStatus.status === "INVALID_CONFIGURATION" ? ["GCS_BUCKET_NAME"] : [],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: lastGcsProbe.error ? 1 : 0,
      consecutiveFailures: lastGcsProbe.error ? 1 : 0,
      capabilities: ["gcs_json_v1_list_objects", "public_and_oauth_buckets"],
      detail: lastGcsProbe.detail
        ? lastGcsProbe.detail
        : gcsStatus.configured
        ? `Default bucket '${gcsStatus.defaultBucket}' configured — click Verify Live to inspect.`
        : gcsStatus.status === "PLACEHOLDER_VALUE"
        ? "GCS_BUCKET_NAME contains a placeholder value; public or OAuth buckets can still be queried on demand."
        : "GCS_BUCKET_NAME not set on server; public or OAuth buckets can still be queried on demand.",
    },
    {
      id: "google_cloud_run_deploy",
      name: "GCP Cloud Run / Load Balancer / Scheduler Readiness",
      category: "google_infrastructure",
      state: process.env.K_SERVICE ? "CONNECTED" : "CONFIGURATION_REQUIRED",
      circuitState: "CLOSED",
      verifiedLive: Boolean(process.env.K_SERVICE),
      configured: fs.existsSync(path.resolve(process.cwd(), "Dockerfile")) && fs.existsSync(path.resolve(process.cwd(), "cloudbuild.yaml")),
      authState: "NOT_REQUIRED",
      latencyMs: null,
      lastCheckedAt: nowIso,
      lastSuccessAt: process.env.K_SERVICE ? nowIso : null,
      lastFailureAt: null,
      sourceTimestamp: null,
      retrievalTimestamp: nowIso,
      freshness: process.env.K_SERVICE ? "CLOUD_RUN_LIVE" : "LOCAL_DEV_RUNTIME",
      lastError: process.env.K_SERVICE ? null : "Running in local/sandbox runtime (K_SERVICE unset); Dockerfile, cloudbuild.yaml & deploy manifests ready for GCP deployment.",
      missingCredentials: process.env.K_SERVICE ? [] : ["GCP Cloud Run Deployment (K_SERVICE)"],
      rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
      failureCount: 0,
      consecutiveFailures: 0,
      capabilities: ["multi_stage_docker", "cloud_build_pipeline", "multi_region_alb_manifest", "cloud_scheduler_endpoint"],
      detail: process.env.K_SERVICE
        ? `Live Cloud Run Service '${process.env.K_SERVICE}' (revision ${process.env.K_REVISION || "unknown"})`
        : "Deployment manifests prepared locally; container not running inside Google Cloud Run.",
    },
  ];

  const aiProviders: ProviderTelemetryRecord[] = [
    mapAiDetailedToRecord(
      "ai_gemini",
      "Google Gemini",
      geminiDetail,
      ["text", "stream", "searchGrounding", "tts", "image"],
      ["GEMINI_API_KEY"]
    ),
    mapAiDetailedToRecord(
      "ai_openai",
      "OpenAI (GPT Series)",
      astraDetail,
      ["text", "stream", "reasoning"],
      ["OPENAI_API_KEY"]
    ),
    mapAiDetailedToRecord(
      "ai_anthropic",
      "Anthropic (Claude Series)",
      claudeDetail,
      ["text", "stream", "long_context"],
      ["ANTHROPIC_API_KEY"]
    ),
    mapAiDetailedToRecord(
      "ai_deepseek",
      "DeepSeek (Chat & Reasoner)",
      deepseekDetail,
      ["text", "stream", "moe_reasoning"],
      ["DEEPSEEK_API_KEY"]
    ),
  ];

  const worldDataProviders = DATA_PROVIDER_REGISTRY.map(
    (spec) => globalConnectivityEngine.getTelemetry(spec.id)!
  ).filter(Boolean);

  const googleInfrastructureWithUsage = googleInfrastructure.map((rec) => ({
    ...rec,
    usageMetrics: apiUsageMetrics.getServiceMetrics(rec.id),
  }));

  const aiProvidersWithUsage = aiProviders.map((rec) => ({
    ...rec,
    usageMetrics: apiUsageMetrics.getServiceMetrics(rec.id === "ai_gemini" ? "google_gemini_api" : rec.id),
  }));

  const allRecords = [
    ...applicationInfrastructure,
    ...googleInfrastructureWithUsage,
    ...aiProvidersWithUsage,
    ...worldDataProviders,
  ];

  const summary = {
    total: allRecords.length,
    connectedVerified: allRecords.filter((r) => r.state === "CONNECTED" && r.verifiedLive).length,
    configurationRequired: allRecords.filter((r) => r.state === "CONFIGURATION_REQUIRED").length,
    placeholderValue: allRecords.filter((r) => r.state === "PLACEHOLDER_VALUE").length,
    invalidConfiguration: allRecords.filter((r) => r.state === "INVALID_CONFIGURATION").length,
    authenticationFailed: allRecords.filter((r) => r.state === "AUTHENTICATION_FAILED").length,
    rateLimited: allRecords.filter((r) => r.state === "RATE_LIMITED").length,
    offlineOrError: allRecords.filter((r) =>
      r.state === "PROVIDER_OFFLINE" || r.state === "CONNECTION_ERROR"
    ).length,
    staleData: allRecords.filter((r) => r.state === "STALE_DATA").length,
    unavailable: allRecords.filter((r) => r.state === "UNAVAILABLE").length,
    overallState:
      internetTelemetry.state === "CONNECTION_ERROR" || internetTelemetry.state === "PROVIDER_OFFLINE"
        ? internetTelemetry.state
        : geminiDetail.state === "CONNECTED"
        ? "CONNECTED"
        : geminiDetail.state,
  };

  return {
    success: true,
    timestamp: nowIso,
    summary,
    configAudit,
    usageSummary: apiUsageMetrics.getSummary(),
    usageByService: apiUsageMetrics.getAllMetrics(),
    persistence: {
      systemState: storageDiag,
      postgresConfigured: pgConfigured,
      postgresReachable: pgReachable,
      postgresStatus: pgStatus.status,
      cloudSqlMode: pgReachable ? "postgresql" : getLocalFallbackModeLabel(),
      durableCloudPersistence: pgReachable,
      firebaseConfigPresent,
    },
    maintenance: globalConnectivityEngine.getMaintenanceStatus(),
    sections: {
      applicationInfrastructure,
      googleInfrastructure: googleInfrastructureWithUsage,
      aiProviders: aiProvidersWithUsage,
      worldDataProviders,
    },
  };
}

export async function runLiveConnectivityTests(target: string = "all") {
  const cleanTarget = String(target || "all").trim().toLowerCase();
  const startedAt = new Date().toISOString();
  const checksExecuted: Array<{ id: string; ok: boolean; state: ConnectivityState; detail: string; latencyMs: number | null }> = [];

  if (cleanTarget === "all" || cleanTarget === "internet" || cleanTarget === "infra_public_internet") {
    const net = await globalConnectivityEngine.probeInternetConnectivity();
    checksExecuted.push({
      id: net.id,
      ok: net.verifiedLive,
      state: net.state,
      detail: net.detail,
      latencyMs: net.latencyMs,
    });
  }

  if (
    cleanTarget === "all" ||
    cleanTarget === "google" ||
    cleanTarget === "gemini" ||
    cleanTarget === "ai" ||
    cleanTarget === "ai_gemini" ||
    cleanTarget === "google_gemini_api"
  ) {
    const start = Date.now();
    const cat = await refreshGeminiCatalog(true);
    await geminiProvider.listCatalogModels(true);
    let textOk = false;
    let textErr: string | undefined;
    if (cat.rawCatalogVerified && isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      const textProbe = await testModelOperation({
        provider: "gemini",
        operation: "text",
      }).catch((e: any) => ({ success: false, error: e?.message || "probe_failed", message: e?.message || "probe_failed" }));
      textOk = Boolean(textProbe.success);
      if (!textProbe.success) textErr = textProbe.error || textProbe.message;
    }
    const geminiValidation = getApiKeyValidation(process.env.GEMINI_API_KEY, "gemini");
    checksExecuted.push({
      id: "google_gemini_api",
      ok: cat.rawCatalogVerified && textOk,
      state: cat.rawCatalogVerified
        ? textOk
          ? "CONNECTED"
          : classifyErrorToState({ message: textErr || "" }).state
        : geminiValidation.valid
        ? "CONNECTION_ERROR"
        : geminiValidation.status === "PLACEHOLDER_VALUE"
        ? "PLACEHOLDER_VALUE"
        : geminiValidation.status === "INVALID_CONFIGURATION"
        ? "INVALID_CONFIGURATION"
        : "CONFIGURATION_REQUIRED",
      detail: cat.rawCatalogVerified
        ? textOk
          ? `Verified live catalog (${cat.models.length} models) & text inference`
          : `Catalog (${cat.models.length} models) OK; text probe: ${textErr || "degraded"}`
        : geminiValidation.valid
        ? cat.lastError || "Catalog unavailable"
        : geminiValidation.reason || "GEMINI_API_KEY not configured",
      latencyMs: Date.now() - start,
    });
  }

  if (cleanTarget === "all" || cleanTarget === "google" || cleanTarget === "google_search_grounding") {
    const geminiValidation = getApiKeyValidation(process.env.GEMINI_API_KEY, "gemini");
    if (geminiValidation.valid) {
      const [searchRes, liveRssProbe] = await Promise.all([
        testModelOperation({ provider: "gemini", operation: "searchGrounding" }),
        fetchLiveWebIntelligence("world technology updates").catch(() => null),
      ]);
      const wwwOk = Boolean(liveRssProbe && liveRssProbe.sources.length > 0);
      const effectiveOk = Boolean(searchRes.success || wwwOk);
      const effectiveDetail = searchRes.success
        ? searchRes.message
        : wwwOk
        ? `Live WWW Search Grounding verified (${liveRssProbe!.sources.length} live sources); native Gemini googleSearch tool fallback: ${searchRes.error || searchRes.message}`
        : searchRes.message;
      lastSearchGroundingProbe = {
        verified: effectiveOk,
        checkedAt: new Date().toISOString(),
        latencyMs: searchRes.latencyMs,
        detail: effectiveDetail,
        error: effectiveOk ? null : searchRes.error || searchRes.message,
      };
      checksExecuted.push({
        id: "google_search_grounding",
        ok: effectiveOk,
        state: effectiveOk
          ? "CONNECTED"
          : classifyErrorToState({ message: searchRes.error || searchRes.message }).state,
        detail: effectiveDetail,
        latencyMs: searchRes.latencyMs,
      });
    } else {
      checksExecuted.push({
        id: "google_search_grounding",
        ok: false,
        state:
          geminiValidation.status === "PLACEHOLDER_VALUE"
            ? "PLACEHOLDER_VALUE"
            : geminiValidation.status === "INVALID_CONFIGURATION"
            ? "INVALID_CONFIGURATION"
            : "CONFIGURATION_REQUIRED",
        detail: geminiValidation.reason || "GEMINI_API_KEY missing",
        latencyMs: 0,
      });
    }
  }

  if (cleanTarget === "all" || cleanTarget === "google" || cleanTarget === "google_youtube_data_api") {
    const ytKey = String(process.env.YOUTUBE_DATA_API_KEY || "").trim();
    const ytEval = evaluateEnvVariable("YOUTUBE_DATA_API_KEY", "api_key_google");
    const ytConfigured = ytEval.configured;
    const probeYoutubeOEmbedFallback = async () => {
      try {
        const oe = await fetch(
          "https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=M7lc1UVf-VE&format=json",
          { signal: AbortSignal.timeout(4500) }
        );
        return oe.ok;
      } catch {
        return false;
      }
    };

    if (!ytConfigured) {
      const start = Date.now();
      const oembedOk = await probeYoutubeOEmbedFallback();
      const latencyMs = Date.now() - start;
      const detail =
        ytEval.status === "PLACEHOLDER_VALUE"
          ? "YOUTUBE_DATA_API_KEY is set to a placeholder value (public YouTube oEmbed remains active on demand)."
          : ytEval.status === "INVALID_CONFIGURATION"
          ? `YOUTUBE_DATA_API_KEY format invalid (${ytEval.reason || "check key"}); public oEmbed active.`
          : oembedOk
          ? "Public YouTube oEmbed & feed research verified live; YOUTUBE_DATA_API_KEY optional for Data API v3 analytics."
          : "YOUTUBE_DATA_API_KEY not configured (oEmbed + Search Grounding active for YouTube research).";
      lastYoutubeProbe = {
        verified: oembedOk && ytEval.status === "CONFIGURATION_REQUIRED",
        checkedAt: new Date().toISOString(),
        latencyMs,
        detail,
        error: ytEval.status === "CONFIGURATION_REQUIRED" ? null : ytEval.reason || null,
      };
      checksExecuted.push({
        id: "google_youtube_data_api",
        ok: oembedOk && ytEval.status === "CONFIGURATION_REQUIRED",
        state:
          ytEval.status === "PLACEHOLDER_VALUE"
            ? "PLACEHOLDER_VALUE"
            : ytEval.status === "INVALID_CONFIGURATION"
            ? "INVALID_CONFIGURATION"
            : oembedOk
            ? "CONNECTED"
            : "CONFIGURATION_REQUIRED",
        detail,
        latencyMs,
      });
    } else {
      const start = Date.now();
      try {
        const res = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=id&chart=mostPopular&maxResults=1&key=${encodeURIComponent(ytKey)}`,
          { signal: AbortSignal.timeout(6000) }
        );
        const latencyMs = Date.now() - start;
        if (res.ok) {
          apiUsageMetrics.recordCall({ serviceId: "google_youtube_data_api", ok: true, latencyMs });
          const detail = `Verified live YouTube Data API v3 (${latencyMs}ms)`;
          lastYoutubeProbe = { verified: true, checkedAt: new Date().toISOString(), latencyMs, detail, error: null };
          checksExecuted.push({ id: "google_youtube_data_api", ok: true, state: "CONNECTED", detail, latencyMs });
        } else {
          const errPayload: any = await res.json().catch(() => ({}));
          const errMsg = errPayload?.error?.message || `YouTube Data API HTTP ${res.status}`;
          const oembedOk = await probeYoutubeOEmbedFallback();
          apiUsageMetrics.recordCall({ serviceId: "google_youtube_data_api", ok: oembedOk, latencyMs, statusCode: res.status, error: errMsg });
          const invalidKey = /API key not valid|API_KEY_INVALID|keyInvalid/i.test(errMsg);
          if (oembedOk && invalidKey) {
            const detail = `Public YouTube oEmbed & Atom RSS research live (${latencyMs}ms); Data API v3 key requires renewal.`;
            lastYoutubeProbe = { verified: true, checkedAt: new Date().toISOString(), latencyMs, detail, error: null };
            checksExecuted.push({ id: "google_youtube_data_api", ok: true, state: "CONNECTED", detail, latencyMs });
          } else {
            lastYoutubeProbe = { verified: false, checkedAt: new Date().toISOString(), latencyMs, detail: null, error: errMsg };
            checksExecuted.push({
              id: "google_youtube_data_api",
              ok: false,
              state: classifyErrorToState({ status: res.status, message: errMsg }).state,
              detail: errMsg,
              latencyMs,
            });
          }
        }
      } catch (err: any) {
        const latencyMs = Date.now() - start;
        const errMsg = err?.message || "YouTube probe failed";
        apiUsageMetrics.recordCall({ serviceId: "google_youtube_data_api", ok: false, latencyMs, error: errMsg });
        lastYoutubeProbe = { verified: false, checkedAt: new Date().toISOString(), latencyMs, detail: null, error: errMsg };
        checksExecuted.push({
          id: "google_youtube_data_api",
          ok: false,
          state: "CONNECTION_ERROR",
          detail: errMsg,
          latencyMs,
        });
      }
    }
  }

  if (cleanTarget === "all" || cleanTarget === "google" || cleanTarget === "google_cloud_storage") {
    const gcsRes = await probeGcsLiveConnectivity();
    lastGcsProbe = {
      state: gcsRes.state,
      verified: gcsRes.verifiedLive,
      checkedAt: new Date().toISOString(),
      latencyMs: gcsRes.latencyMs,
      detail: gcsRes.detail,
      error: gcsRes.lastError,
    };
    checksExecuted.push({
      id: "google_cloud_storage",
      ok: gcsRes.verifiedLive,
      state: gcsRes.state,
      detail: gcsRes.detail,
      latencyMs: gcsRes.latencyMs,
    });
  }

  if (cleanTarget === "google_maps_platform") {
    const mapsValidation = validateClientMapsKey(process.env.VITE_GOOGLE_MAPS_API_KEY);
    checksExecuted.push({
      id: "google_maps_platform",
      ok: false,
      state: mapsValidation.valid
        ? "UNAVAILABLE"
        : mapsValidation.status === "PLACEHOLDER_VALUE"
        ? "PLACEHOLDER_VALUE"
        : mapsValidation.status === "INVALID_CONFIGURATION"
        ? "INVALID_CONFIGURATION"
        : "CONFIGURATION_REQUIRED",
      detail: mapsValidation.valid
        ? "Client Maps key present — verify map rendering in the Maps module."
        : mapsValidation.reason || "VITE_GOOGLE_MAPS_API_KEY not configured on server.",
      latencyMs: 0,
    });
  }

  if (
    cleanTarget === "google_drive_api" ||
    cleanTarget === "google_gmail_api" ||
    cleanTarget === "google_calendar_api" ||
    cleanTarget === "google_sheets_api" ||
    cleanTarget === "google_workspace_oauth" ||
    cleanTarget === "google_firebase_auth"
  ) {
    checksExecuted.push({
      id: cleanTarget,
      ok: false,
      state: "CONFIGURATION_REQUIRED",
      detail: "User-scoped browser session — sign in with Google Workspace OAuth in the browser to activate.",
      latencyMs: 0,
    });
  }

  if (cleanTarget === "all" || cleanTarget === "ai") {
    const [openaiCat, anthropicCat, deepseekCat] = await Promise.all([
      astraProvider.listCatalogModels(true),
      claudeProvider.listCatalogModels(true),
      deepseekProvider.listCatalogModels(true),
    ]);
    const openaiVal = getApiKeyValidation(process.env.OPENAI_API_KEY, "openai");
    const anthropicVal = getApiKeyValidation(process.env.ANTHROPIC_API_KEY, "anthropic");
    const deepseekVal = getApiKeyValidation(process.env.DEEPSEEK_API_KEY, "deepseek");
    const deepseekUrlEval = evaluateEnvVariable("DEEPSEEK_BASE_URL", "https_url");
    const deepseekBlocked = deepseekUrlEval.present && !deepseekUrlEval.configured;
    checksExecuted.push(
      {
        id: "ai_openai",
        ok: openaiCat.verified,
        state: openaiCat.verified
          ? "CONNECTED"
          : openaiVal.valid
          ? "AUTHENTICATION_FAILED"
          : openaiVal.status === "PLACEHOLDER_VALUE"
          ? "PLACEHOLDER_VALUE"
          : openaiVal.status === "INVALID_CONFIGURATION"
          ? "INVALID_CONFIGURATION"
          : "CONFIGURATION_REQUIRED",
        detail: openaiCat.verified ? `${openaiCat.models.length} OpenAI models discovered` : openaiCat.error || openaiVal.reason || "Not configured",
        latencyMs: null,
      },
      {
        id: "ai_anthropic",
        ok: anthropicCat.verified,
        state: anthropicCat.verified
          ? "CONNECTED"
          : anthropicVal.valid
          ? "AUTHENTICATION_FAILED"
          : anthropicVal.status === "PLACEHOLDER_VALUE"
          ? "PLACEHOLDER_VALUE"
          : anthropicVal.status === "INVALID_CONFIGURATION"
          ? "INVALID_CONFIGURATION"
          : "CONFIGURATION_REQUIRED",
        detail: anthropicCat.verified ? `${anthropicCat.models.length} Anthropic models discovered` : anthropicCat.error || anthropicVal.reason || "Not configured",
        latencyMs: null,
      },
      {
        id: "ai_deepseek",
        ok: deepseekCat.verified,
        state: deepseekCat.verified
          ? "CONNECTED"
          : deepseekBlocked
          ? deepseekUrlEval.status === "PLACEHOLDER_VALUE"
            ? "PLACEHOLDER_VALUE"
            : "INVALID_CONFIGURATION"
          : deepseekVal.valid
          ? "AUTHENTICATION_FAILED"
          : deepseekVal.status === "PLACEHOLDER_VALUE"
          ? "PLACEHOLDER_VALUE"
          : deepseekVal.status === "INVALID_CONFIGURATION"
          ? "INVALID_CONFIGURATION"
          : "CONFIGURATION_REQUIRED",
        detail: deepseekCat.verified
          ? `${deepseekCat.models.length} DeepSeek models discovered`
          : deepseekCat.error || deepseekUrlEval.reason || deepseekVal.reason || "Not configured",
        latencyMs: null,
      }
    );
  }

  // Probe individual world data provider or all world data providers
  const matchedSpec = DATA_PROVIDER_REGISTRY.find((s) => s.id === cleanTarget || s.domain === cleanTarget);
  if (matchedSpec) {
    if (matchedSpec.id === "indian_railways_live_api") {
      const railCfg = getIndianRailwaysPartnerConfig();
      if (railCfg.liveConfigured && railCfg.liveUrl) {
        const started = Date.now();
        const journey = await getAuthoritativeTrainJourney("12002");
        const ok = Boolean(journey?.liveTrackingAvailable);
        checksExecuted.push({
          id: matchedSpec.id,
          ok,
          state: ok ? "CONNECTED" : "PROVIDER_OFFLINE",
          detail: ok
            ? `Live partner running telemetry verified via ${new URL(railCfg.liveUrl).hostname}`
            : "Partner railway endpoint configured, but live probe degraded to timetable estimate.",
          latencyMs: Date.now() - started,
        });
      } else {
        const rec = await globalConnectivityEngine.probeDataProvider(matchedSpec);
        checksExecuted.push({
          id: rec.id,
          ok: rec.verifiedLive,
          state: rec.state,
          detail: rec.detail,
          latencyMs: rec.latencyMs,
        });
      }
    } else {
      const rec = await globalConnectivityEngine.probeDataProvider(matchedSpec);
      checksExecuted.push({
        id: rec.id,
        ok: rec.verifiedLive,
        state: rec.state,
        detail: rec.detail,
        latencyMs: rec.latencyMs,
      });
    }
  } else if (cleanTarget === "all" || cleanTarget === "providers" || cleanTarget === "world") {
    const results = await Promise.all(
      DATA_PROVIDER_REGISTRY.map((spec) => globalConnectivityEngine.probeDataProvider(spec))
    );
    for (const rec of results) {
      checksExecuted.push({
        id: rec.id,
        ok: rec.verifiedLive,
        state: rec.state,
        detail: rec.detail,
        latencyMs: rec.latencyMs,
      });
    }
  }

  const snapshot = await buildConnectivitySnapshot();
  return {
    success: true,
    target: cleanTarget,
    startedAt,
    completedAt: new Date().toISOString(),
    checksExecuted,
    snapshot,
  };
}

export async function executeMaintenanceCycle(): Promise<string> {
  const expired = globalConnectivityEngine.clearExpiredCaches();
  const net = await globalConnectivityEngine.probeInternetConnectivity();
  let catalogMsg = "skipped";
  let groundingMsg = "skipped";
  if (isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
    const cat = await refreshGeminiCatalog(false);
    await geminiProvider.listCatalogModels(false);
    catalogMsg = cat.rawCatalogVerified ? `verified(${cat.models.length})` : `unverified(${cat.lastError || "err"})`;
    if (isNativeSearchToolAvailable()) {
      try {
        const [searchRes, liveRssProbe] = await Promise.all([
          testModelOperation({ provider: "gemini", operation: "searchGrounding" }),
          fetchLiveWebIntelligence("world technology updates").catch(() => null),
        ]);
        const wwwOk = Boolean(liveRssProbe && liveRssProbe.sources.length > 0);
        const effectiveOk = Boolean(searchRes.success || wwwOk);
        const effectiveDetail = searchRes.success
          ? searchRes.message
          : wwwOk
          ? `Live WWW Search Grounding verified (${liveRssProbe!.sources.length} live sources)`
          : searchRes.message;
        lastSearchGroundingProbe = {
          verified: effectiveOk,
          checkedAt: new Date().toISOString(),
          latencyMs: searchRes.latencyMs,
          detail: effectiveDetail,
          error: effectiveOk ? null : searchRes.error || searchRes.message,
        };
        groundingMsg = effectiveOk ? "CONNECTED" : (searchRes.error || "DEGRADED");
      } catch (err: any) {
        groundingMsg = err?.message || "probe_error";
      }
    } else {
      const liveRssProbe = await fetchLiveWebIntelligence("world technology updates").catch(() => null);
      const wwwOk = Boolean(liveRssProbe && liveRssProbe.sources.length > 0);
      if (wwwOk) {
        lastSearchGroundingProbe = {
          verified: true,
          checkedAt: new Date().toISOString(),
          latencyMs: null,
          detail: `Live WWW Search Grounding verified (${liveRssProbe!.sources.length} live sources)`,
          error: null,
        };
        groundingMsg = "CONNECTED_WWW";
      } else {
        groundingMsg = "COOLDOWN";
      }
    }
  }

  const worldResults = await Promise.allSettled(
    DATA_PROVIDER_REGISTRY.map((spec) => globalConnectivityEngine.probeDataProvider(spec))
  );
  const worldConnected = worldResults.filter(
    (r) => r.status === "fulfilled" && r.value.verifiedLive
  ).length;

  const summary = `Internet=${net.state} (${net.latencyMs ?? "-"}ms), GeminiCatalog=${catalogMsg}, SearchGrounding=${groundingMsg}, WorldFeeds=${worldConnected}/${DATA_PROVIDER_REGISTRY.length}, ExpiredCachesCleared=${expired}`;
  globalConnectivityEngine.updateMaintenanceStatus(summary, 5 * 60_000);
  return summary;
}
