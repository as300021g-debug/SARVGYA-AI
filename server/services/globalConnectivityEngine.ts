// ============================================================================
// SARVAGYA AI — GLOBAL CONNECTIVITY ENGINE & CENTRAL DATA-PROVIDER REGISTRY
// (`server/services/globalConnectivityEngine.ts`)
// Manages outbound resilience (exponential backoff + jitter, circuit breakers,
// deduplication, idempotency, AbortSignal cancellation) and exact 9-state
// connectivity verification across Application, Google, AI & World Providers.
// ============================================================================

import dns from "dns/promises";
import fs from "fs";
import path from "path";
import { evaluateEnvVariable, type EnvVariableKind } from "./envConfigRegistry.ts";

export type ConnectivityState =
  | "CONNECTED"
  | "AUTHENTICATION_FAILED"
  | "CONFIGURATION_REQUIRED"
  | "PLACEHOLDER_VALUE"
  | "INVALID_CONFIGURATION"
  | "CONNECTING"
  | "RATE_LIMITED"
  | "PROVIDER_OFFLINE"
  | "CONNECTION_ERROR"
  | "STALE_DATA"
  | "UNAVAILABLE";

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export type AdapterCategory =
  | "application_infrastructure"
  | "google_infrastructure"
  | "ai_provider"
  | "world_data_provider";

import type { ServiceUsageSnapshot } from "./apiUsageMetrics.ts";

export interface ProviderTelemetryRecord {
  id: string;
  name: string;
  category: AdapterCategory;
  state: ConnectivityState;
  circuitState: CircuitState;
  verifiedLive: boolean;
  configured: boolean;
  authState: "VERIFIED" | "FAILED" | "MISSING" | "NOT_REQUIRED" | "CLIENT_SCOPED";
  latencyMs: number | null;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  sourceTimestamp: string | null;
  retrievalTimestamp: string | null;
  freshness: string;
  lastError: string | null;
  missingCredentials: string[];
  placeholderVars?: string[];
  invalidVars?: string[];
  rateLimit: {
    limited: boolean;
    retryAfterSec: number | null;
    resetAt: string | null;
  };
  failureCount: number;
  consecutiveFailures: number;
  capabilities: string[];
  detail: string;
  endpointSummary?: string;
  configGuidance?: string | null;
  usageMetrics?: ServiceUsageSnapshot;
  dimensions?: {
    keyConfigured: boolean;
    authSucceeded: boolean | null;
    reachable: boolean | null;
    catalogRetrieved: boolean | null;
    requestedModelAvailable: boolean | null;
    generationSucceeded: boolean | null;
  };
}

export interface DataProviderAdapterSpec {
  id: string;
  domain:
    | "weather"
    | "earth_pulse"
    | "space"
    | "aircraft"
    | "railway"
    | "railway_live"
    | "stocks"
    | "research"
    | "maps"
    | "education"
    | "creative_studio"
    | "google_ecosystem"
    | "space_launches"
    | "health_medical"
    | "finance_fx_crypto"
    | "news_media"
    | "developer_tools"
    | "search_geocoding";
  name: string;
  endpointSummary: string;
  refreshIntervalSec: number;
  maxFreshnessAgeSec: number;
  freshnessPolicy: "REALTIME_UPSTREAM" | "PERIODIC_FEED" | "PROPAGATED_ORBITAL" | "TIMETABLE_ESTIMATE" | "AUTH_SCOPED";
  rateLimitPolicy: string;
  requiredCredentials: string[];
  capabilities: string[];
  probeUrl?: string;
  probeUrls?: string[];
}

export const DATA_PROVIDER_REGISTRY: ReadonlyArray<DataProviderAdapterSpec> = [
  {
    id: "weather_open_meteo",
    domain: "weather",
    name: "Open-Meteo Weather & Geocoding",
    endpointSummary: "api.open-meteo.com/v1/forecast & geocoding-api.open-meteo.com",
    refreshIntervalSec: 300,
    maxFreshnessAgeSec: 1800,
    freshnessPolicy: "REALTIME_UPSTREAM",
    rateLimitPolicy: "Public quota with circuit breaker & 6s timeout",
    requiredCredentials: [],
    capabilities: ["current_observations", "3_day_forecast", "geocoding"],
    probeUrl: "https://api.open-meteo.com/v1/forecast?latitude=28.6139&longitude=77.2090&current=temperature_2m",
  },
  {
    id: "earth_usgs_eonet",
    domain: "earth_pulse",
    name: "USGS Earthquakes & NASA EONET",
    endpointSummary: "earthquake.usgs.gov + eonet.gsfc.nasa.gov + air-quality-api.open-meteo.com + worldbank.org",
    refreshIntervalSec: 180,
    maxFreshnessAgeSec: 900,
    freshnessPolicy: "PERIODIC_FEED",
    rateLimitPolicy: "5s timeout per upstream, explicit per-provider status matrix",
    requiredCredentials: [],
    capabilities: ["seismic_feed", "natural_events", "air_quality_by_coords", "macro_indicators"],
    probeUrl: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson",
  },
  {
    id: "space_iss_celestrak_noaa",
    domain: "space",
    name: "WhereTheISS, CelesTrak GP & NOAA SWPC",
    endpointSummary: "tle.ivanstanojevic.me + services.swpc.noaa.gov + api.wheretheiss.at + celestrak.org + ll.thespacedevs.com",
    refreshIntervalSec: 120,
    maxFreshnessAgeSec: 600,
    freshnessPolicy: "PROPAGATED_ORBITAL",
    rateLimitPolicy: "Live telemetry for TLE/ISS/SWPC; Keplerian propagation for satellite catalog",
    requiredCredentials: [],
    capabilities: ["iss_live_fix", "norad_gp_keplerian_propagation", "kp_geomagnetic_index", "launch_schedule"],
    probeUrl: "https://tle.ivanstanojevic.me/api/tle/25544",
    probeUrls: [
      "https://tle.ivanstanojevic.me/api/tle/25544",
      "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json",
      "https://api.wheretheiss.at/v1/satellites/25544",
      "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json",
    ],
  },
  {
    id: "aircraft_adsb_network",
    domain: "aircraft",
    name: "OpenSky / ADSB.fi / ADSB.lol Transponder Mesh",
    endpointSummary: "opendata.adsb.fi + api.adsb.lol + opensky-network.org",
    refreshIntervalSec: 30,
    maxFreshnessAgeSec: 180,
    freshnessPolicy: "REALTIME_UPSTREAM",
    rateLimitPolicy: "Multi-upstream failover; returns OFFLINE with 0 flights on total outage",
    requiredCredentials: [],
    capabilities: ["adsb_transponders", "callsign_search", "altitude_velocity_heading"],
    probeUrl: "https://opendata.adsb.fi/api/v2/lat/28.6/lon/77.2/dist/50",
    probeUrls: [
      "https://opendata.adsb.fi/api/v2/lat/28.6/lon/77.2/dist/50",
      "https://api.adsb.lol/v2/lat/28.6/lon/77.2/dist/50",
    ],
  },
  {
    id: "railway_timetable_corridor",
    domain: "railway",
    name: "Indian Railways Live Status Wire & Corridor Timetable",
    endpointSummary: "Google News Indian Railways live alerts + published station corridor schedules",
    refreshIntervalSec: 120,
    maxFreshnessAgeSec: 600,
    freshnessPolicy: "PERIODIC_FEED",
    rateLimitPolicy: "Live corridor status RSS + timetable calculation (direct NTES/IRCTC GPS requires partner token)",
    requiredCredentials: [],
    capabilities: ["live_rail_corridor_news", "corridor_timetable_projection", "station_eta_estimate"],
    probeUrl: "https://news.google.com/rss/search?q=Indian+Railways+Vande+Bharat+OR+Rajdhani&hl=en-IN&gl=IN&ceid=IN:en",
  },
  {
    id: "indian_railways_live_api",
    domain: "railway_live",
    name: "Indian Railways Live NTES & PNR Partner API",
    endpointSummary: "Authorized partner HTTPS endpoints (INDIAN_RAILWAYS_LIVE_URL / INDIAN_RAILWAYS_PNR_URL)",
    refreshIntervalSec: 60,
    maxFreshnessAgeSec: 180,
    freshnessPolicy: "AUTH_SCOPED",
    rateLimitPolicy: "Authorized partner API key required (returns CONFIGURATION_REQUIRED when unset)",
    requiredCredentials: ["INDIAN_RAILWAYS_API_KEY", "INDIAN_RAILWAYS_PNR_URL"],
    capabilities: ["live_ntes_running_status", "irctc_pnr_verification", "actual_station_delay"],
  },
  {
    id: "stocks_yahoo_finance",
    domain: "stocks",
    name: "Yahoo Finance Exchange Chart & Quote Feed",
    endpointSummary: "query1.finance.yahoo.com/v8/finance/chart + Gemini Search Grounding",
    refreshIntervalSec: 60,
    maxFreshnessAgeSec: 300,
    freshnessPolicy: "REALTIME_UPSTREAM",
    rateLimitPolicy: "Delayed/exchange metadata surfaced via exchangeDataDelayedBy",
    requiredCredentials: [],
    capabilities: ["ohlcv_candles", "spot_quote", "forex_coingecko"],
    probeUrl: "https://query1.finance.yahoo.com/v8/finance/chart/AAPL?interval=1d&range=1d",
  },
  {
    id: "research_web_intelligence",
    domain: "research",
    name: "Global Web Intelligence, RSS & Europe PMC",
    endpointSummary: "SSRF-hardened HTTP fetcher + Google/Bing News RSS + Wikipedia + arXiv + Europe PMC",
    refreshIntervalSec: 90,
    maxFreshnessAgeSec: 600,
    freshnessPolicy: "PERIODIC_FEED",
    rateLimitPolicy: "SSRF redirect validation + 250KB HTML slice + Gemini search grounding",
    requiredCredentials: [],
    capabilities: ["safe_page_extraction", "rss_feeds", "pubmed_europepmc", "search_grounding"],
    probeUrl: "https://en.wikipedia.org/api/rest_v1/page/summary/World_Wide_Web",
    probeUrls: [
      "https://en.wikipedia.org/api/rest_v1/page/summary/World_Wide_Web",
      "https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en",
      "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=ai&format=json&pageSize=1",
    ],
  },
  {
    id: "maps_google_osrm",
    domain: "maps",
    name: "Google Maps Platform & OSRM Routing",
    endpointSummary: "Google Maps JS SDK + Google Search/Maps Grounding + router.project-osrm.org",
    refreshIntervalSec: 300,
    maxFreshnessAgeSec: 1800,
    freshnessPolicy: "REALTIME_UPSTREAM",
    rateLimitPolicy: "Requires VITE_GOOGLE_MAPS_API_KEY for interactive JS map; OSRM fallback for routing",
    requiredCredentials: ["VITE_GOOGLE_MAPS_API_KEY"],
    capabilities: ["routes_osrm", "maps_grounding", "interactive_js_map"],
    probeUrl: "https://router.project-osrm.org/route/v1/driving/77.2090,28.6139;77.2295,28.6129?overview=false",
  },
  {
    id: "education_wikipedia_pmc",
    domain: "education",
    name: "Open Academic & Curriculum Grounding",
    endpointSummary: "Wikipedia REST API + Europe PMC + Gemini Reasoning",
    refreshIntervalSec: 3600,
    maxFreshnessAgeSec: 86400,
    freshnessPolicy: "PERIODIC_FEED",
    rateLimitPolicy: "Cached 30m with citation links",
    requiredCredentials: [],
    capabilities: ["concept_explanations", "citation_grounded_study"],
    probeUrl: "https://en.wikipedia.org/api/rest_v1/page/summary/Artificial_intelligence",
  },
  {
    id: "creative_gemini_studio",
    domain: "creative_studio",
    name: "Gemini Image & Audio (TTS) Synthesis",
    endpointSummary: "Google GenAI SDK v1beta image & audio synthesis endpoints",
    refreshIntervalSec: 300,
    maxFreshnessAgeSec: 300,
    freshnessPolicy: "AUTH_SCOPED",
    rateLimitPolicy: "Verified dynamically against live catalog supportedOperations",
    requiredCredentials: ["GEMINI_API_KEY"],
    capabilities: ["image_generation", "tts_audio", "video_if_catalog_enabled"],
  },
  {
    id: "google_workspace_oauth",
    domain: "google_ecosystem",
    name: "Google Workspace & Firebase Ecosystem",
    endpointSummary: "Firebase Auth + Firestore client SDK + Client OAuth 2.0 Workspace APIs",
    refreshIntervalSec: 300,
    maxFreshnessAgeSec: 600,
    freshnessPolicy: "AUTH_SCOPED",
    rateLimitPolicy: "User-scoped client OAuth access token (never stored statically on server)",
    requiredCredentials: ["firebase-applet-config.json"],
    capabilities: ["firebase_auth", "gmail", "drive", "calendar", "docs", "sheets"],
  },
  {
    id: "space_agencies_launches",
    domain: "space_launches",
    name: "Spaceflight News, Launch Library 2 & ESA",
    endpointSummary: "api.spaceflightnewsapi.net + ll.thespacedevs.com + esa.int RSS (SpaceX, ISRO, NASA, ESA, JAXA, Blue Origin)",
    refreshIntervalSec: 300,
    maxFreshnessAgeSec: 1800,
    freshnessPolicy: "PERIODIC_FEED",
    rateLimitPolicy: "Public unauthenticated aerospace APIs with failover mirrors",
    requiredCredentials: [],
    capabilities: ["spacex_launches", "isro_missions", "esa_news", "blue_origin_rocket_lab"],
    probeUrl: "https://api.spaceflightnewsapi.net/v4/articles/?limit=3",
    probeUrls: [
      "https://api.spaceflightnewsapi.net/v4/articles/?limit=3",
      "https://www.esa.int/rssfeed/TopNews",
      "https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=3",
    ],
  },
  {
    id: "health_who_cdc_pubmed",
    domain: "health_medical",
    name: "WHO, CDC, PubMed & OpenFDA Health Mesh",
    endpointSummary: "ghoapi.azureedge.net (WHO) + tools.cdc.gov + eutils.ncbi.nlm.nih.gov (PubMed) + api.fda.gov",
    refreshIntervalSec: 600,
    maxFreshnessAgeSec: 3600,
    freshnessPolicy: "PERIODIC_FEED",
    rateLimitPolicy: "Official public health APIs & RSS feeds",
    requiredCredentials: [],
    capabilities: ["who_indicators", "cdc_alerts", "pubmed_search", "openfda_safety"],
    probeUrl: "https://tools.cdc.gov/api/v2/resources/media/403372.rss",
    probeUrls: [
      "https://tools.cdc.gov/api/v2/resources/media/403372.rss",
      "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=health&retmode=json&retmax=1",
      "https://ghoapi.azureedge.net/api/Indicator?$top=1",
      "https://api.fda.gov/drug/event.json?limit=1",
    ],
  },
  {
    id: "finance_fx_crypto_coingecko",
    domain: "finance_fx_crypto",
    name: "ECB Frankfurter FX & CoinGecko Crypto",
    endpointSummary: "api.frankfurter.dev (official ECB FX rates) + api.coingecko.com",
    refreshIntervalSec: 120,
    maxFreshnessAgeSec: 600,
    freshnessPolicy: "REALTIME_UPSTREAM",
    rateLimitPolicy: "Public unauthenticated FX & cryptocurrency spot endpoints",
    requiredCredentials: [],
    capabilities: ["live_fx_rates", "crypto_spot_prices", "usd_inr_conversion"],
    probeUrl: "https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR,EUR,GBP",
    probeUrls: [
      "https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR,EUR,GBP",
      "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd",
    ],
  },
  {
    id: "news_global_india_rss",
    domain: "news_media",
    name: "Global & Indian News Wires (Al Jazeera, BBC, The Hindu, NDTV)",
    endpointSummary: "Live public RSS feeds from Al Jazeera, BBC, The Hindu, NDTV & ESPN Cricinfo",
    refreshIntervalSec: 90,
    maxFreshnessAgeSec: 600,
    freshnessPolicy: "PERIODIC_FEED",
    rateLimitPolicy: "Deduplicated SHA-256 RSS ingestion in KnowledgeCollector",
    requiredCredentials: [],
    capabilities: ["global_news_rss", "india_news_rss", "cricket_news_rss"],
    probeUrl: "https://www.aljazeera.com/xml/rss/all.xml",
    probeUrls: [
      "https://www.aljazeera.com/xml/rss/all.xml",
      "https://feeds.bbci.co.uk/news/world/rss.xml",
      "https://www.thehindu.com/news/national/feeder/default.rss",
      "https://feeds.feedburner.com/ndtvnews-top-stories",
    ],
  },
  {
    id: "dev_github_npm_pypi_hn",
    domain: "developer_tools",
    name: "GitHub, npm, PyPI & Hacker News",
    endpointSummary: "api.github.com + registry.npmjs.org + pypi.org + hacker-news.firebaseio.com",
    refreshIntervalSec: 300,
    maxFreshnessAgeSec: 1800,
    freshnessPolicy: "REALTIME_UPSTREAM",
    rateLimitPolicy: "Public unauthenticated developer registry & community APIs",
    requiredCredentials: [],
    capabilities: ["github_repos", "npm_packages", "pypi_packages", "hacker_news_top"],
    probeUrl: "https://pypi.org/pypi/numpy/json",
    probeUrls: [
      "https://pypi.org/pypi/numpy/json",
      "https://registry.npmjs.org/-/v1/search?text=typescript&size=1",
      "https://hacker-news.firebaseio.com/v0/topstories.json",
      "https://api.github.com/repos/torvalds/linux",
    ],
  },
  {
    id: "search_duckduckgo_osm",
    domain: "search_geocoding",
    name: "DuckDuckGo Instant Answers & OpenStreetMap Nominatim",
    endpointSummary: "api.duckduckgo.com + nominatim.openstreetmap.org",
    refreshIntervalSec: 300,
    maxFreshnessAgeSec: 1800,
    freshnessPolicy: "REALTIME_UPSTREAM",
    rateLimitPolicy: "Public unauthenticated search & geocoding endpoints",
    requiredCredentials: [],
    capabilities: ["instant_answers", "osm_geocoding", "reverse_lookup"],
    probeUrl: "https://api.duckduckgo.com/?q=ISRO&format=json&no_redirect=1",
    probeUrls: [
      "https://api.duckduckgo.com/?q=ISRO&format=json&no_redirect=1",
      "https://nominatim.openstreetmap.org/search?q=India&format=json&limit=1",
    ],
  },
];

interface CircuitEntry {
  state: CircuitState;
  consecutiveFailures: number;
  openedAt: number;
  cooldownMs: number;
  lastError: string | null;
}

export interface ResilienceOptions {
  providerId: string;
  category?: AdapterCategory;
  name?: string;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  dedupeKey?: string;
  idempotencyKey?: string;
  idempotencyTtlMs?: number;
  signal?: AbortSignal;
  cooldownMs?: number;
  failureThreshold?: number;
  extractRetryAfterSec?: (err: any) => number | null;
}

export function classifyErrorToState(err: any): {
  state: ConnectivityState;
  retryable: boolean;
  retryAfterSec: number | null;
  message: string;
} {
  const msg = String(err?.message || err || "Unknown connectivity error");
  const lower = msg.toLowerCase();
  const status = Number(err?.status ?? err?.statusCode ?? 0);

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("invalid api key") ||
    lower.includes("incorrect api key") ||
    lower.includes("invalid x-api-key") ||
    lower.includes("authentication failed") ||
    lower.includes("unauthenticated") ||
    lower.includes("permission_denied")
  ) {
    return { state: "AUTHENTICATION_FAILED", retryable: false, retryAfterSec: null, message: msg };
  }

  if (
    status === 429 ||
    lower.includes("429") ||
    lower.includes("rate limit") ||
    lower.includes("rate_limit") ||
    lower.includes("too many requests") ||
    lower.includes("resource_exhausted")
  ) {
    const rawRetry = Number(err?.retryAfterSec);
    return {
      state: "RATE_LIMITED",
      retryable: true,
      retryAfterSec: Number.isFinite(rawRetry) && rawRetry > 0 ? rawRetry : 30,
      message: msg,
    };
  }

  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lower.includes("offline") ||
    lower.includes("unavailable") ||
    lower.includes("enotfound") ||
    lower.includes("econnrefused") ||
    lower.includes("eai_again")
  ) {
    return { state: "PROVIDER_OFFLINE", retryable: true, retryAfterSec: null, message: msg };
  }

  if (
    lower.includes("not configured") ||
    lower.includes("missing") ||
    lower.includes("api_key") ||
    lower.includes("configuration_required")
  ) {
    return { state: "CONFIGURATION_REQUIRED", retryable: false, retryAfterSec: null, message: msg };
  }

  if (lower.includes("stale_data") || lower.includes("stale data") || lower.includes("threshold exceeded")) {
    return { state: "STALE_DATA", retryable: true, retryAfterSec: null, message: msg };
  }

  if (
    lower.includes("abort") ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("etimedout") ||
    lower.includes("econnreset") ||
    lower.includes("network") ||
    lower.includes("fetch failed")
  ) {
    return { state: "CONNECTION_ERROR", retryable: true, retryAfterSec: null, message: msg };
  }

  return { state: "CONNECTION_ERROR", retryable: true, retryAfterSec: null, message: msg };
}

export class GlobalConnectivityEngine {
  private circuits = new Map<string, CircuitEntry>();
  private inFlight = new Map<string, Promise<any>>();
  private idempotencyCache = new Map<string, { expiresAt: number; value: any }>();
  private telemetry = new Map<string, ProviderTelemetryRecord>();
  private maintenanceTimer: NodeJS.Timeout | null = null;
  private maintenanceState = {
    lastRunAt: null as string | null,
    nextScheduledRunAt: null as string | null,
    runsCompleted: 0,
    lastRunSummary: "Not yet executed",
    autoPollingEnabled: false,
  };

  constructor() {
    this.seedInitialRegistryState();
  }

  private seedInitialRegistryState(): void {
    const now = new Date().toISOString();
    for (const spec of DATA_PROVIDER_REGISTRY) {
      const missing = spec.requiredCredentials.filter((envOrFile) => {
        if (envOrFile.endsWith(".json")) {
          return !fs.existsSync(path.resolve(process.cwd(), envOrFile));
        }
        const val = String(process.env[envOrFile] || "").trim();
        return !val || val.startsWith("YOUR_") || val.includes("PLACEHOLDER");
      });
      const configured = missing.length === 0;
      const isEstimate = spec.freshnessPolicy === "TIMETABLE_ESTIMATE";
      this.telemetry.set(spec.id, {
        id: spec.id,
        name: spec.name,
        category: "world_data_provider",
        state: !configured ? "CONFIGURATION_REQUIRED" : isEstimate ? "STALE_DATA" : "UNAVAILABLE",
        circuitState: "CLOSED",
        verifiedLive: false,
        configured,
        authState: missing.length > 0 ? "MISSING" : spec.requiredCredentials.length > 0 ? "CLIENT_SCOPED" : "NOT_REQUIRED",
        latencyMs: null,
        lastCheckedAt: null,
        lastSuccessAt: null,
        lastFailureAt: null,
        sourceTimestamp: null,
        retrievalTimestamp: now,
        freshness: spec.freshnessPolicy,
        lastError: !configured ? `Missing configuration: ${missing.join(", ")}` : null,
        missingCredentials: missing,
        rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
        failureCount: 0,
        consecutiveFailures: 0,
        capabilities: spec.capabilities,
        endpointSummary: spec.endpointSummary,
        configGuidance: !configured
          ? `Set ${missing.join(", ")} in server environment to enable live authenticated access.`
          : spec.rateLimitPolicy,
        detail: !configured
          ? `Configuration required (${missing.join(", ")})`
          : isEstimate
          ? "Deterministic corridor timetable estimate (no live NTES GPS feed connected)."
          : "Registered adapter — run live verification probe to confirm upstream reachability.",
      });
    }
  }

  public getCircuit(providerId: string): CircuitEntry {
    const existing = this.circuits.get(providerId);
    if (existing) {
      if (existing.state === "OPEN" && Date.now() - existing.openedAt >= existing.cooldownMs) {
        existing.state = "HALF_OPEN";
      }
      return existing;
    }
    const created: CircuitEntry = {
      state: "CLOSED",
      consecutiveFailures: 0,
      openedAt: 0,
      cooldownMs: 30_000,
      lastError: null,
    };
    this.circuits.set(providerId, created);
    return created;
  }

  public resetCircuit(providerId: string): boolean {
    const hadCircuit = this.circuits.delete(providerId);
    const existing = this.telemetry.get(providerId);
    if (existing) {
      this.telemetry.set(providerId, {
        ...existing,
        circuitState: "CLOSED",
        consecutiveFailures: 0,
      });
    }
    return Boolean(hadCircuit || existing);
  }

  public recordRecord(partial: ProviderTelemetryRecord): void {
    this.telemetry.set(partial.id, partial);
  }

  public getTelemetry(providerId: string): ProviderTelemetryRecord | undefined {
    return this.telemetry.get(providerId);
  }

  public async executeWithResilience<T>(
    options: ResilienceOptions,
    fn: (signal: AbortSignal, attempt: number) => Promise<T>
  ): Promise<T> {
    const {
      providerId,
      category = "world_data_provider",
      name = providerId,
      timeoutMs = 10_000,
      maxRetries = 2,
      baseDelayMs = 250,
      dedupeKey,
      idempotencyKey,
      idempotencyTtlMs = 30_000,
      signal: externalSignal,
      cooldownMs = 30_000,
      failureThreshold = 3,
    } = options;

    if (externalSignal?.aborted) {
      throw new Error("REQUEST_CANCELLED");
    }

    if (idempotencyKey) {
      const cached = this.idempotencyCache.get(idempotencyKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.value as T;
      }
      this.idempotencyCache.delete(idempotencyKey);
    }

    if (dedupeKey && this.inFlight.has(dedupeKey)) {
      return this.inFlight.get(dedupeKey) as Promise<T>;
    }

    const circuit = this.getCircuit(providerId);
    circuit.cooldownMs = cooldownMs;
    if (circuit.state === "OPEN") {
      const err: any = new Error(`Circuit breaker OPEN for '${providerId}': ${circuit.lastError || "cooldown active"}`);
      err.code = "CIRCUIT_OPEN";
      throw err;
    }

    const run = async (): Promise<T> => {
      const start = Date.now();
      let lastErr: any;
      const existing = this.telemetry.get(providerId);
      const prevFailures = existing?.failureCount || 0;

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (externalSignal?.aborted) {
          throw new Error("REQUEST_CANCELLED");
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(new Error(`${providerId}_TIMEOUT_${timeoutMs}ms`)), timeoutMs);
        const onExternalAbort = () => controller.abort(externalSignal?.reason || new Error("REQUEST_CANCELLED"));
        if (externalSignal) {
          externalSignal.addEventListener("abort", onExternalAbort, { once: true });
        }

        try {
          const result = await fn(controller.signal, attempt);
          clearTimeout(timer);
          if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);

          const nowIso = new Date().toISOString();
          circuit.state = "CLOSED";
          circuit.consecutiveFailures = 0;
          circuit.openedAt = 0;
          circuit.lastError = null;

          this.telemetry.set(providerId, {
            id: providerId,
            name: existing?.name || name,
            category: existing?.category || category,
            state: "CONNECTED",
            circuitState: "CLOSED",
            verifiedLive: true,
            configured: true,
            authState: existing?.authState === "CLIENT_SCOPED" ? "CLIENT_SCOPED" : existing?.authState === "MISSING" ? "NOT_REQUIRED" : existing?.authState || "VERIFIED",
            latencyMs: Date.now() - start,
            lastCheckedAt: nowIso,
            lastSuccessAt: nowIso,
            lastFailureAt: existing?.lastFailureAt || null,
            sourceTimestamp: nowIso,
            retrievalTimestamp: nowIso,
            freshness: existing?.freshness || "LIVE_VERIFIED",
            lastError: null,
            missingCredentials: [],
            rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
            failureCount: prevFailures,
            consecutiveFailures: 0,
            capabilities: existing?.capabilities || [],
            ...(existing?.endpointSummary ? { endpointSummary: existing.endpointSummary } : {}),
            ...(existing?.configGuidance ? { configGuidance: existing.configGuidance } : {}),
            detail: `Live connection verified in ${Date.now() - start}ms`,
            ...(existing?.dimensions ? { dimensions: existing.dimensions } : {}),
          });

          if (idempotencyKey) {
            this.idempotencyCache.set(idempotencyKey, {
              expiresAt: Date.now() + idempotencyTtlMs,
              value: result,
            });
          }

          return result;
        } catch (err: any) {
          clearTimeout(timer);
          if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
          lastErr = err;

          if (externalSignal?.aborted || String(err?.message || "") === "REQUEST_CANCELLED") {
            throw err;
          }

          const classified = classifyErrorToState(err);
          const nowIso = new Date().toISOString();

          // Never retry invalid authentication failures
          if (!classified.retryable || attempt === maxRetries) {
            circuit.consecutiveFailures += 1;
            circuit.lastError = classified.message;
            if (classified.retryable && circuit.consecutiveFailures >= failureThreshold) {
              circuit.state = "OPEN";
              circuit.openedAt = Date.now();
            }
            this.telemetry.set(providerId, {
              id: providerId,
              name: existing?.name || name,
              category: existing?.category || category,
              state: classified.state,
              circuitState: circuit.state,
              verifiedLive: false,
              configured: classified.state !== "CONFIGURATION_REQUIRED",
              authState: classified.state === "AUTHENTICATION_FAILED" ? "FAILED" : existing?.authState || "NOT_REQUIRED",
              latencyMs: Date.now() - start,
              lastCheckedAt: nowIso,
              lastSuccessAt: existing?.lastSuccessAt || null,
              lastFailureAt: nowIso,
              sourceTimestamp: existing?.sourceTimestamp || null,
              retrievalTimestamp: nowIso,
              freshness: "UNAVAILABLE",
              lastError: classified.message,
              missingCredentials: existing?.missingCredentials || [],
              rateLimit: {
                limited: classified.state === "RATE_LIMITED",
                retryAfterSec: classified.retryAfterSec,
                resetAt: classified.retryAfterSec
                  ? new Date(Date.now() + classified.retryAfterSec * 1000).toISOString()
                  : null,
              },
              failureCount: prevFailures + 1,
              consecutiveFailures: circuit.consecutiveFailures,
              capabilities: existing?.capabilities || [],
              ...(existing?.endpointSummary ? { endpointSummary: existing.endpointSummary } : {}),
              ...(existing?.configGuidance ? { configGuidance: existing.configGuidance } : {}),
              detail: classified.message,
              ...(existing?.dimensions ? { dimensions: existing.dimensions } : {}),
            });
            throw err;
          }

          // Exponential backoff with full jitter
          const maxBackoff = Math.min(4000, baseDelayMs * Math.pow(2, attempt));
          const jitterMs = Math.floor(maxBackoff * (0.5 + Math.random() * 0.5));
          await new Promise<void>((resolve, reject) => {
            const waitTimer = setTimeout(resolve, jitterMs);
            if (externalSignal) {
              externalSignal.addEventListener(
                "abort",
                () => {
                  clearTimeout(waitTimer);
                  reject(new Error("REQUEST_CANCELLED"));
                },
                { once: true }
              );
            }
          });
        }
      }
      throw lastErr;
    };

    const promise = run().finally(() => {
      if (dedupeKey) {
        this.inFlight.delete(dedupeKey);
      }
    });

    if (dedupeKey) {
      this.inFlight.set(dedupeKey, promise);
    }

    return promise;
  }

  public async probeInternetConnectivity(): Promise<ProviderTelemetryRecord> {
    const start = Date.now();
    const nowIso = new Date().toISOString();
    try {
      const [dnsRecords, httpsRes] = await Promise.all([
        dns.lookup("www.google.com"),
        fetch("https://www.google.com/generate_204", {
          method: "HEAD",
          signal: AbortSignal.timeout(4500),
        }),
      ]);
      const ok = Boolean(dnsRecords?.address) && (httpsRes.status === 204 || httpsRes.ok);
      const record: ProviderTelemetryRecord = {
        id: "infra_public_internet",
        name: "Outbound Internet & DNS Resolution",
        category: "application_infrastructure",
        state: ok ? "CONNECTED" : "PROVIDER_OFFLINE",
        circuitState: "CLOSED",
        verifiedLive: ok,
        configured: true,
        authState: "NOT_REQUIRED",
        latencyMs: Date.now() - start,
        lastCheckedAt: nowIso,
        lastSuccessAt: ok ? nowIso : null,
        lastFailureAt: ok ? null : nowIso,
        sourceTimestamp: nowIso,
        retrievalTimestamp: nowIso,
        freshness: ok ? "LIVE_VERIFIED" : "UNAVAILABLE",
        lastError: ok ? null : `HTTP ${httpsRes.status} on generate_204`,
        missingCredentials: [],
        rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
        failureCount: ok ? 0 : 1,
        consecutiveFailures: ok ? 0 : 1,
        capabilities: ["dns_resolution", "https_tls_egress"],
        detail: ok
          ? `DNS (${dnsRecords.address}) & HTTPS egress verified (${Date.now() - start}ms)`
          : `Internet check returned HTTP ${httpsRes.status}`,
      };
      this.telemetry.set(record.id, record);
      return record;
    } catch (err: any) {
      const classified = classifyErrorToState(err);
      const record: ProviderTelemetryRecord = {
        id: "infra_public_internet",
        name: "Outbound Internet & DNS Resolution",
        category: "application_infrastructure",
        state: classified.state,
        circuitState: "OPEN",
        verifiedLive: false,
        configured: true,
        authState: "NOT_REQUIRED",
        latencyMs: Date.now() - start,
        lastCheckedAt: nowIso,
        lastSuccessAt: null,
        lastFailureAt: nowIso,
        sourceTimestamp: null,
        retrievalTimestamp: nowIso,
        freshness: "UNAVAILABLE",
        lastError: classified.message,
        missingCredentials: [],
        rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
        failureCount: 1,
        consecutiveFailures: 1,
        capabilities: ["dns_resolution", "https_tls_egress"],
        detail: `Outbound internet probe failed: ${classified.message}`,
      };
      this.telemetry.set(record.id, record);
      return record;
    }
  }

  private inferCredentialKind(envName: string): EnvVariableKind {
    if (envName === "GEMINI_API_KEY") return "api_key_gemini";
    if (envName === "OPENAI_API_KEY") return "api_key_openai";
    if (envName === "ANTHROPIC_API_KEY") return "api_key_anthropic";
    if (envName === "DEEPSEEK_API_KEY") return "api_key_deepseek";
    if (envName.includes("GOOGLE_MAPS") || envName.includes("YOUTUBE") || envName.includes("PAGESPEED")) {
      return "api_key_google";
    }
    if (envName.endsWith("_URL")) return "https_url";
    if (envName.endsWith("_HOST")) return "host_name";
    if (envName.includes("KEY") || envName.includes("SECRET") || envName.includes("TOKEN")) {
      return "api_key_generic";
    }
    return "non_empty_identifier";
  }

  public async probeDataProvider(spec: DataProviderAdapterSpec): Promise<ProviderTelemetryRecord> {
    const nowIso = new Date().toISOString();
    const existing = this.telemetry.get(spec.id);
    const missing: string[] = [];
    const placeholderVars: string[] = [];
    const invalidVars: string[] = [];

    const varsToInspect =
      spec.id === "indian_railways_live_api"
        ? Array.from(
            new Set([
              ...spec.requiredCredentials,
              "INDIAN_RAILWAYS_API_HOST",
              "INDIAN_RAILWAYS_LIVE_URL",
            ])
          )
        : spec.requiredCredentials;

    for (const envOrFile of varsToInspect) {
      if (envOrFile.endsWith(".json")) {
        if (!fs.existsSync(path.resolve(process.cwd(), envOrFile))) {
          missing.push(envOrFile);
        }
        continue;
      }
      const ev = evaluateEnvVariable(envOrFile, this.inferCredentialKind(envOrFile), {
        minLength: envOrFile === "INDIAN_RAILWAYS_API_KEY" ? 8 : undefined,
      });
      if (ev.status === "PLACEHOLDER_VALUE") {
        placeholderVars.push(envOrFile);
      } else if (ev.status === "INVALID_CONFIGURATION") {
        invalidVars.push(envOrFile);
      } else if (ev.status === "CONFIGURATION_REQUIRED" && spec.requiredCredentials.includes(envOrFile)) {
        missing.push(envOrFile);
      }
    }

    const candidateUrls =
      Array.isArray(spec.probeUrls) && spec.probeUrls.length > 0
        ? spec.probeUrls
        : spec.probeUrl
        ? [spec.probeUrl]
        : [];

    const hasConfigBlock = missing.length > 0 || placeholderVars.length > 0 || invalidVars.length > 0;

    if (hasConfigBlock && candidateUrls.length === 0) {
      const state: ConnectivityState =
        invalidVars.length > 0
          ? "INVALID_CONFIGURATION"
          : placeholderVars.length > 0
          ? "PLACEHOLDER_VALUE"
          : "CONFIGURATION_REQUIRED";
      const rec: ProviderTelemetryRecord = {
        id: spec.id,
        name: spec.name,
        category: "world_data_provider",
        state,
        circuitState: "CLOSED",
        verifiedLive: false,
        configured: false,
        authState: "MISSING",
        latencyMs: null,
        lastCheckedAt: nowIso,
        lastSuccessAt: existing?.lastSuccessAt || null,
        lastFailureAt: existing?.lastFailureAt || null,
        sourceTimestamp: null,
        retrievalTimestamp: nowIso,
        freshness: spec.freshnessPolicy,
        lastError:
          state === "PLACEHOLDER_VALUE"
            ? `Placeholder value detected in: ${placeholderVars.join(", ")}`
            : state === "INVALID_CONFIGURATION"
            ? `Invalid configuration in: ${invalidVars.join(", ")}`
            : `Missing credentials: ${missing.join(", ")}`,
        missingCredentials: missing,
        placeholderVars,
        invalidVars,
        rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
        failureCount: existing?.failureCount || 0,
        consecutiveFailures: existing?.consecutiveFailures || 0,
        capabilities: spec.capabilities,
        endpointSummary: spec.endpointSummary,
        configGuidance:
          state === "PLACEHOLDER_VALUE"
            ? `Replace placeholder values in ${placeholderVars.join(", ")} with real credentials.`
            : state === "INVALID_CONFIGURATION"
            ? `Fix invalid format in ${invalidVars.join(", ")} (use HTTPS endpoints and valid hostnames).`
            : `Set ${missing.join(", ")} in environment variables to enable live partner data.`,
        detail:
          state === "PLACEHOLDER_VALUE"
            ? `Placeholder value (${placeholderVars.join(", ")})`
            : state === "INVALID_CONFIGURATION"
            ? `Invalid configuration (${invalidVars.join(", ")})`
            : `Configuration required (${missing.join(", ")})`,
      };
      this.telemetry.set(spec.id, rec);
      return rec;
    }

    if (spec.id === "creative_gemini_studio" && candidateUrls.length === 0) {
      const start = Date.now();
      try {
        const { geminiProvider } = await import("../ai/providers/GeminiProvider.ts");
        const catalog = await geminiProvider.listCatalogModels(false);
        const latencyMs = Date.now() - start;
        const ids = catalog.models || [];
        const imgCount = ids.filter((id) => /image|imagen|banana/i.test(id)).length;
        const ttsCount = ids.filter((id) => /tts/i.test(id)).length;
        const musicCount = ids.filter((id) => /lyria/i.test(id)).length;
        const videoCount = ids.filter((id) => /omni|veo/i.test(id)).length;
        const liveReady = catalog.verified && (imgCount > 0 || ttsCount > 0);
        const rec: ProviderTelemetryRecord = {
          id: spec.id,
          name: spec.name,
          category: "world_data_provider",
          state: liveReady ? "CONNECTED" : "UNAVAILABLE",
          circuitState: "CLOSED",
          verifiedLive: liveReady,
          configured: !hasConfigBlock,
          authState: liveReady ? "VERIFIED" : "FAILED",
          latencyMs,
          lastCheckedAt: nowIso,
          lastSuccessAt: liveReady ? nowIso : existing?.lastSuccessAt || null,
          lastFailureAt: liveReady ? existing?.lastFailureAt || null : nowIso,
          sourceTimestamp: nowIso,
          retrievalTimestamp: nowIso,
          freshness: spec.freshnessPolicy,
          lastError: liveReady ? null : catalog.error || "No live image or TTS models returned by Gemini catalog.",
          missingCredentials: missing,
          placeholderVars,
          invalidVars,
          rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
          failureCount: liveReady ? 0 : (existing?.failureCount || 0) + 1,
          consecutiveFailures: liveReady ? 0 : (existing?.consecutiveFailures || 0) + 1,
          capabilities: spec.capabilities,
          detail: liveReady
            ? `Live Gemini catalog verified: ${imgCount} image, ${ttsCount} TTS, ${musicCount} music, ${videoCount} video models.`
            : catalog.error || "Gemini creative catalog unverified.",
        };
        this.telemetry.set(spec.id, rec);
        return rec;
      } catch (err: any) {
        const rec: ProviderTelemetryRecord = {
          id: spec.id,
          name: spec.name,
          category: "world_data_provider",
          state: "CONNECTION_ERROR",
          circuitState: "CLOSED",
          verifiedLive: false,
          configured: !hasConfigBlock,
          authState: "FAILED",
          latencyMs: Date.now() - start,
          lastCheckedAt: nowIso,
          lastSuccessAt: existing?.lastSuccessAt || null,
          lastFailureAt: nowIso,
          sourceTimestamp: null,
          retrievalTimestamp: nowIso,
          freshness: spec.freshnessPolicy,
          lastError: err?.message || "Failed to verify Gemini creative model catalog.",
          missingCredentials: missing,
          placeholderVars,
          invalidVars,
          rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
          failureCount: (existing?.failureCount || 0) + 1,
          consecutiveFailures: (existing?.consecutiveFailures || 0) + 1,
          capabilities: spec.capabilities,
          detail: err?.message || "Gemini creative catalog probe failed.",
        };
        this.telemetry.set(spec.id, rec);
        return rec;
      }
    }

    if (candidateUrls.length === 0) {
      const rec: ProviderTelemetryRecord = {
        id: spec.id,
        name: spec.name,
        category: "world_data_provider",
        state: spec.freshnessPolicy === "TIMETABLE_ESTIMATE" ? "STALE_DATA" : existing?.state || "UNAVAILABLE",
        circuitState: "CLOSED",
        verifiedLive: false,
        configured: !hasConfigBlock,
        authState: spec.requiredCredentials.length === 0 ? "NOT_REQUIRED" : "CLIENT_SCOPED",
        latencyMs: 0,
        lastCheckedAt: nowIso,
        lastSuccessAt: existing?.lastSuccessAt || null,
        lastFailureAt: existing?.lastFailureAt || null,
        sourceTimestamp: nowIso,
        retrievalTimestamp: nowIso,
        freshness: spec.freshnessPolicy,
        lastError: null,
        missingCredentials: missing,
        placeholderVars,
        invalidVars,
        rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
        failureCount: 0,
        consecutiveFailures: 0,
        capabilities: spec.capabilities,
        detail:
          spec.freshnessPolicy === "TIMETABLE_ESTIMATE"
            ? "Deterministic timetable schedule engine active (calculated estimate only; no live GPS)."
            : "Local adapter ready",
      };
      this.telemetry.set(spec.id, rec);
      return rec;
    }

    try {
      const start = Date.now();
      const res = await this.executeWithResilience(
        {
          providerId: spec.id,
          name: spec.name,
          category: "world_data_provider",
          timeoutMs: 9000,
          maxRetries: candidateUrls.length > 1 ? 0 : 1,
        },
        async (signal) => {
          let lastAttemptErr: any = new Error("All upstream probe URLs failed");
          for (const targetUrl of candidateUrls) {
            try {
              const perTimeout = candidateUrls.length > 1 ? 4500 : 8500;
              const combinedSignal = AbortSignal.any
                ? AbortSignal.any([signal, AbortSignal.timeout(perTimeout)])
                : signal;
              const r = await fetch(targetUrl, {
                signal: combinedSignal,
                headers: { "User-Agent": "SARVAGYA-AI-ConnectivityMonitor/1.0" },
              });
              if (r.ok) {
                return r;
              }
              lastAttemptErr = Object.assign(new Error(`Upstream HTTP ${r.status} (${new URL(targetUrl).hostname})`), {
                status: r.status,
              });
            } catch (attemptErr: any) {
              lastAttemptErr = attemptErr;
            }
          }
          throw lastAttemptErr;
        }
      );

      const updated = this.telemetry.get(spec.id)!;
      const resolvedHost = (() => {
        try {
          return res.url ? new URL(res.url).hostname : "";
        } catch {
          return "";
        }
      })();
      const blockedState: ConnectivityState =
        invalidVars.length > 0
          ? "INVALID_CONFIGURATION"
          : placeholderVars.length > 0
          ? "PLACEHOLDER_VALUE"
          : missing.length > 0
          ? "CONFIGURATION_REQUIRED"
          : "CONNECTED";
      const finalRec: ProviderTelemetryRecord = {
        ...updated,
        state: blockedState,
        verifiedLive: true,
        configured: !hasConfigBlock,
        missingCredentials: missing,
        placeholderVars,
        invalidVars,
        freshness: spec.freshnessPolicy,
        latencyMs: Date.now() - start,
        detail:
          invalidVars.length > 0
            ? `Routing probe OK (${res.status}), invalid config in: ${invalidVars.join(", ")}`
            : placeholderVars.length > 0
            ? `Routing probe OK (${res.status}), placeholder detected in: ${placeholderVars.join(", ")}`
            : missing.length > 0
            ? `Routing probe OK (${res.status}), optional client key missing: ${missing.join(", ")}`
            : `Live upstream HTTP ${res.status} verified${resolvedHost ? ` via ${resolvedHost}` : ""} (${Date.now() - start}ms)`,
      };
      this.telemetry.set(spec.id, finalRec);
      return finalRec;
    } catch (err: any) {
      return this.telemetry.get(spec.id) || {
        id: spec.id,
        name: spec.name,
        category: "world_data_provider",
        state: classifyErrorToState(err).state,
        circuitState: this.getCircuit(spec.id).state,
        verifiedLive: false,
        configured: !hasConfigBlock,
        authState: "NOT_REQUIRED",
        latencyMs: null,
        lastCheckedAt: nowIso,
        lastSuccessAt: null,
        lastFailureAt: nowIso,
        sourceTimestamp: null,
        retrievalTimestamp: nowIso,
        freshness: "UNAVAILABLE",
        lastError: err?.message || "Probe failed",
        missingCredentials: missing,
        placeholderVars,
        invalidVars,
        rateLimit: { limited: false, retryAfterSec: null, resetAt: null },
        failureCount: 1,
        consecutiveFailures: 1,
        capabilities: spec.capabilities,
        detail: err?.message || "Probe failed",
      };
    }
  }

  public getAllTelemetry(): ProviderTelemetryRecord[] {
    return Array.from(this.telemetry.values());
  }

  public getMaintenanceStatus() {
    return { ...this.maintenanceState };
  }

  public updateMaintenanceStatus(summary: string, intervalMs?: number) {
    const now = Date.now();
    this.maintenanceState.lastRunAt = new Date(now).toISOString();
    this.maintenanceState.runsCompleted += 1;
    this.maintenanceState.lastRunSummary = summary;
    if (intervalMs) {
      this.maintenanceState.nextScheduledRunAt = new Date(now + intervalMs).toISOString();
      this.maintenanceState.autoPollingEnabled = true;
    }
    return this.getMaintenanceStatus();
  }

  public startScheduledMaintenance(onTick: () => Promise<string>, intervalMs: number = 5 * 60_000): void {
    const disabled =
      Boolean(process.env.NODE_TEST_CONTEXT) || process.env.DISABLE_BACKGROUND_POLLING === "true";
    if (disabled || this.maintenanceTimer) return;
    this.maintenanceState.autoPollingEnabled = true;
    this.maintenanceState.nextScheduledRunAt = new Date(Date.now() + intervalMs).toISOString();

    this.maintenanceTimer = setInterval(async () => {
      try {
        const summary = await onTick();
        this.updateMaintenanceStatus(summary, intervalMs);
      } catch (err: any) {
        this.updateMaintenanceStatus(`Maintenance tick error: ${err?.message || err}`, intervalMs);
      }
    }, intervalMs);
    this.maintenanceTimer.unref?.();
  }

  public clearExpiredCaches(): number {
    let cleared = 0;
    const now = Date.now();
    for (const [k, v] of this.idempotencyCache.entries()) {
      if (v.expiresAt <= now) {
        this.idempotencyCache.delete(k);
        cleared++;
      }
    }
    return cleared;
  }
}

export const globalConnectivityEngine = new GlobalConnectivityEngine();
