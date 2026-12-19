import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  isVerifiedCatalogModelId,
  resolveRequestedModel,
  getCachedCatalogModels,
  __setCatalogCacheForTesting,
  __resetCatalogCacheForTesting,
} from "../ai/modelRegistry.ts";
import {
  PRIMARY_GEMINI_MODEL,
  FAST_LIVE_FALLBACK_GEMINI_MODEL,
  clearModelCooldown,
  prioritizeHealthyModels,
  recordLiveModelFailure,
  recordLiveModelSuccess,
  resolveGeminiTargetModel,
  sanitizeOpenAIModel,
  sanitizeAnthropicModel,
  sanitizeDeepSeekModel,
  sanitizeGenerateConfig,
} from "../ai/quotaGuard.ts";
import {
  finiteOrNull,
  computeAgeMs,
  buildTelemetryEnvelope,
  isStaleTimestamp,
} from "./dataIntegrity.ts";
import { getLiveTrainJourney } from "./railwayDataProvider.ts";
import {
  SmartHomeManager,
  validateWebhookUrl,
  sanitizeWebhookForResponse,
} from "./smartHomeManager.ts";
import { SystemStateStore } from "./systemStateStore.ts";
import { AIEntriesManager } from "./aiEntriesManager.ts";
import {
  propagateKeplerianGP,
  parseAdsbExchangeStylePayload,
} from "./orbitalPropagator.ts";
import { AIOrchestrator } from "../ai/orchestrator/AIOrchestrator.ts";
import {
  sanitizeLegacyModelId,
  buildFeatureHonestyMatrix,
} from "../../src/lib/honestyRegistry.ts";
import { SarvagyaMcpGateway } from "../../src/server/mcpServer.ts";
import { parseRssItems } from "./telemetryFetcher.ts";
import { sanitizeOsmQuery, shouldSkipWikipediaForNewsQuery } from "./liveWebGrounding.ts";
import {
  buildMultimodalEmbedParts,
  extractDeepResearchOutput,
  normalizeDecisionBatchCandidates,
  normalizeDecisionRoutes,
  sortDecisionRankedItems,
} from "./semanticMemory.ts";

test("01. Verified catalog refuses unverified cold seeds and allows live-verified Gemini/Gemma IDs while rejecting fictional IDs", () => {
  __resetCatalogCacheForTesting();
  try {
    // 8A: Cold / failed discovery must NEVER pass verification for static seeds
    assert.equal(isVerifiedCatalogModelId("gemini-flash-lite-latest"), false);

    // Hydrate cache as live-verified models.list response
    const verifiedIds = [
      "gemini-flash-lite-latest",
      "gemini-3-flash-preview",
      "gemini-3.5-flash-lite",
      "gemini-3.1-pro-preview",
      "gemma-4-31b-it",
    ];
    __setCatalogCacheForTesting({
      fetchedAt: Date.now(),
      lastVerifiedAt: Date.now(),
      catalogStatus: "LIVE_VERIFIED",
      rawCatalogVerified: true,
      lastError: null,
      models: verifiedIds.map((id) => ({
        provider: "gemini",
        actualModelId: id,
        displayName: id,
        providerAvailable: true,
        supportedOperations: ["text", "stream"],
        inputModalities: ["text"],
        outputModalities: ["text"],
        contextCapacity: 1_048_576,
        outputLimit: 65_536,
        availabilityVerified: true,
        lastSuccessfulTest: null,
        lastProviderError: null,
        operationStatus: {},
      })),
    });

    assert.equal(isVerifiedCatalogModelId("gemini-flash-lite-latest"), true);
    assert.equal(isVerifiedCatalogModelId("gemini-3-flash-preview"), true);
    assert.equal(isVerifiedCatalogModelId("gemini-3.5-flash-lite"), true);
    assert.equal(isVerifiedCatalogModelId("gemini-3.1-pro-preview"), true);
    assert.equal(isVerifiedCatalogModelId("gemma-4-31b-it"), true);
    assert.equal(isVerifiedCatalogModelId("gemini-99-nonexistent"), false);
    assert.equal(isVerifiedCatalogModelId("claude-fable-5-2"), false);
    assert.equal(isVerifiedCatalogModelId("gpt-6-astra"), false);
  } finally {
    __resetCatalogCacheForTesting();
  }
});

test("02. resolveRequestedModel returns 422 UNVERIFIED_MODEL for non-existent Gemini IDs when allowFallback=false", async () => {
  const res = await resolveRequestedModel({
    requestedModel: "gemini-99-nonexistent",
    allowFallback: false,
  });
  assert.equal(res.ok, false);
  assert.equal(res.code, "UNVERIFIED_MODEL");
  assert.equal(res.httpStatus, 422);
  assert.equal(res.fallbackUsed, false);
});

test("03. resolveRequestedModel returns 424 PROVIDER_UNCONFIGURED for unconfigured external providers when allowFallback=false", async () => {
  const prevOpenai = process.env.OPENAI_API_KEY;
  const prevAnthropic = process.env.ANTHROPIC_API_KEY;
  const prevDeepseek = process.env.DEEPSEEK_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;

  try {
    const gpt = await resolveRequestedModel({ requestedModel: "gpt-4o", allowFallback: false });
    assert.equal(gpt.ok, false);
    assert.equal(gpt.code, "PROVIDER_UNCONFIGURED");
    assert.equal(gpt.httpStatus, 424);
    assert.equal(gpt.envVarRequired, "OPENAI_API_KEY");

    const claude = await resolveRequestedModel({
      requestedModel: "claude-sonnet-4-20250514",
      allowFallback: false,
    });
    assert.equal(claude.ok, false);
    assert.equal(claude.httpStatus, 424);
    assert.equal(claude.envVarRequired, "ANTHROPIC_API_KEY");

    const deepseek = await resolveRequestedModel({
      requestedModel: "deepseek-chat",
      allowFallback: false,
    });
    assert.equal(deepseek.ok, false);
    assert.equal(deepseek.httpStatus, 424);
    assert.equal(deepseek.envVarRequired, "DEEPSEEK_API_KEY");
  } finally {
    if (prevOpenai !== undefined) process.env.OPENAI_API_KEY = prevOpenai;
    if (prevAnthropic !== undefined) process.env.ANTHROPIC_API_KEY = prevAnthropic;
    if (prevDeepseek !== undefined) process.env.DEEPSEEK_API_KEY = prevDeepseek;
  }
});

test("04. resolveGeminiTargetModel rejects unverified IDs strictly unless allowFallback is true", () => {
  assert.throws(
    () => resolveGeminiTargetModel("gemini-3.8-live", { allowFallback: false }),
    /UNVERIFIED_MODEL|Unverified Gemini model/i
  );
  assert.equal(
    resolveGeminiTargetModel("gemini-3.8-live", { allowFallback: true }),
    PRIMARY_GEMINI_MODEL
  );
});

test("05. External model sanitizers never silently rewrite valid explicit model IDs", () => {
  assert.equal(sanitizeOpenAIModel("gpt-4.1"), "gpt-4.1");
  assert.equal(sanitizeOpenAIModel("OPENAI_MODEL"), "gpt-4o");
  assert.equal(sanitizeAnthropicModel("claude-3-7-sonnet-20250219"), "claude-3-7-sonnet-20250219");
  assert.equal(sanitizeAnthropicModel("YOUR_MODEL"), "claude-sonnet-4-20250514");
  assert.equal(sanitizeDeepSeekModel("deepseek-reasoner"), "deepseek-reasoner");
  assert.equal(sanitizeDeepSeekModel("PLACEHOLDER"), "deepseek-chat");
});

test("06. sanitizeGenerateConfig strips unsupported parameters for gemma, googleMaps, and flash-lite", () => {
  const gemmaCfg = sanitizeGenerateConfig("gemma-4-31b-it", {
    thinkingConfig: { thinkingLevel: "HIGH" },
    tools: [{ googleSearch: {} }],
    systemInstruction: "Sys",
    temperature: 0.4,
  });
  assert.equal(gemmaCfg?.thinkingConfig, undefined);
  assert.equal(gemmaCfg?.tools, undefined);
  assert.equal(gemmaCfg?.systemInstruction, undefined);
  assert.equal(gemmaCfg?.temperature, 0.4);

  const mapsCfg = sanitizeGenerateConfig("gemini-2.5-flash", {
    tools: [{ googleMaps: {} }, { googleSearch: {} }],
    responseMimeType: "application/json",
    responseSchema: { type: "object" },
  });
  assert.equal(mapsCfg?.tools?.length, 1);
  assert.equal("googleMaps" in (mapsCfg?.tools?.[0] || {}), true);
  assert.equal(mapsCfg?.responseMimeType, undefined);
  assert.equal(mapsCfg?.responseSchema, undefined);
});

test("07. getCachedCatalogModels exposes only verified model IDs without third-party fictional labels", () => {
  const catalog = getCachedCatalogModels();
  assert.ok(catalog.length > 0);
  for (const m of catalog) {
    assert.equal(
      /gpt-6|claude-fable|claude-mythos|kimi-k3|deepseek-v4/i.test(m.actualModelId),
      false,
      `Found prohibited fictional model ID in catalog: ${m.actualModelId}`
    );
  }
});

test("08. dataIntegrity finiteOrNull, computeAgeMs, buildTelemetryEnvelope & isStaleTimestamp handle real/missing bounds", () => {
  assert.equal(finiteOrNull("42.5"), 42.5);
  assert.equal(finiteOrNull("N/A"), null);
  assert.equal(finiteOrNull(Number.NaN), null);
  assert.equal(computeAgeMs("2026-01-01T00:00:00Z", Date.parse("2026-01-01T00:01:00Z")), 60_000);
  assert.equal(isStaleTimestamp("2026-01-01T00:00:00Z", 30_000, Date.parse("2026-01-01T00:01:00Z")), true);

  const env = buildTelemetryEnvelope({
    source: "WhereTheISS",
    sourceTimestamp: "2026-01-01T00:00:00Z",
    retrievedAt: "2026-01-01T00:00:10Z",
    status: "ok",
    freshness: "LIVE_OBSERVATION",
    data: { lat: 12.3 },
  });
  assert.equal(env.dataAgeMs, 10_000);
  assert.equal(env.freshness, "LIVE_OBSERVATION");
});

test("09. railwayDataProvider marks schedule runs with null delay, liveTrackingAvailable=false, and null for unknown train", () => {
  const train = getLiveTrainJourney("12002", new Date("2026-05-01T04:00:00Z"));
  assert.ok(train);
  assert.equal(train.currentDelayMinutes, null);
  assert.equal(train.liveTrackingAvailable, false);
  assert.equal(train.dataFreshness, "CALCULATED_ESTIMATE");
  for (const st of train.stations) {
    assert.equal(st.delayArrivalMinutes, null);
    assert.equal(st.actualArrival, null);
  }
  assert.equal(getLiveTrainJourney("99999"), null);
});

test("10. SmartHome validateWebhookUrl blocks localhost, 127.0.0.1, metadata 169.254.169.254, and RFC1918 SSRF targets", () => {
  assert.equal(validateWebhookUrl("http://localhost:8123/api/webhook").valid, false);
  assert.equal(validateWebhookUrl("http://127.0.0.1:8123/hook").valid, false);
  assert.equal(validateWebhookUrl("http://169.254.169.254/latest/meta-data").valid, false);
  assert.equal(validateWebhookUrl("http://192.168.1.50/hook").valid, false);
  assert.equal(validateWebhookUrl("http://10.0.0.5/hook").valid, false);
  assert.equal(validateWebhookUrl("https://hooks.nabu.casa/public-id").valid, true);
});

test("11. SmartHomeManager state marks LOCAL_ONLY & redacts webhook authHeaderValue", () => {
  const tmpFile = path.join(os.tmpdir(), `smarthome-test-${Date.now()}.json`);
  try {
    const mgr = new SmartHomeManager(tmpFile);
    const added = mgr.addWebhook({
      name: "HA Test",
      url: "https://example.org/webhook/test",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer secret-token-123",
    });
    assert.equal(added.ok, true);
    const state = mgr.getSanitizedState();
    assert.equal(state.controlMode, "LOCAL_ONLY");
    assert.equal(state.physicalDevicesConnected, false);
    assert.equal(state.webhooks[0].hasAuthHeader, true);
    assert.equal("authHeaderValue" in state.webhooks[0], false);
    const redacted = sanitizeWebhookForResponse({
      id: "w1",
      name: "W1",
      url: "https://example.org",
      method: "POST",
      authHeaderValue: "top-secret",
    });
    assert.equal(redacted.hasAuthHeader, true);
    assert.equal("authHeaderValue" in redacted, false);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test("12. SystemStateStore initializes cleanly with 4 Google+WWW capability plugins and no pre-seeded memories or bondLevel", () => {
  const tmpFile = path.join(os.tmpdir(), `sysstate-test-${Date.now()}.json`);
  try {
    const store = new SystemStateStore(tmpFile);
    const plugins = store.listPlugins();
    assert.equal(plugins.length, 4);
    assert.deepEqual(
      plugins.map((p) => p.id),
      ["scientific-calculator", "stock-quant-engine", "buyhatke-deal-scout", "workspace-automator"]
    );
    assert.deepEqual(store.listMemories(), []);
    const profile = store.getProfile() as unknown as Record<string, unknown>;
    assert.equal(profile.bondLevel, undefined);
    assert.equal(profile.rapportLevel, undefined);
    assert.equal(profile.interactionCount, 0);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test("13. AIEntriesManager never injects fabricated gen-live-01..04 entries", () => {
  const mgr = AIEntriesManager.getInstance();
  const entries = mgr.getAllEntries();
  const fabricated = entries.filter((e) => /^gen-live-0[1-4]$/.test(e.id));
  assert.deepEqual(fabricated, []);
});

test("14. orbitalPropagator produces finite ISS coordinates and rejects invalid GP elements", () => {
  const propagated = propagateKeplerianGP(
    {
      OBJECT_NAME: "ISS (ZARYA)",
      NORAD_CAT_ID: 25544,
      EPOCH: "2026-05-01T00:00:00.000000",
      MEAN_MOTION: 15.5,
      ECCENTRICITY: 0.0006,
      INCLINATION: 51.64,
      RA_OF_ASC_NODE: 120,
      ARG_OF_PERICENTER: 45,
      MEAN_ANOMALY: 10,
    },
    Date.parse("2026-05-01T00:15:00Z")
  );
  assert.ok(propagated);
  assert.ok(propagated.latitude >= -90 && propagated.latitude <= 90);
  assert.ok(propagated.longitude >= -180 && propagated.longitude <= 180);
  assert.ok(propagated.altitudeKm > 120 && propagated.altitudeKm < 2000);

  const invalid = propagateKeplerianGP({
    EPOCH: "invalid-epoch",
    MEAN_MOTION: -1,
    ECCENTRICITY: 1.2,
    INCLINATION: 51,
    RA_OF_ASC_NODE: 0,
    ARG_OF_PERICENTER: 0,
    MEAN_ANOMALY: 0,
  });
  assert.equal(invalid, null);
});

test("15. parseAdsbExchangeStylePayload drops invalid lat/lon entries and preserves null altitude when unknown", () => {
  const aircraft = parseAdsbExchangeStylePayload(
    {
      ac: [
        { hex: "800abc", flight: "AIC101 ", lat: 28.55, lon: 77.1, alt_baro: 34000, gs: 450, seen: 2 },
        { hex: "bad001", flight: "BAD999", lat: "NaN", lon: 77.1 },
        { hex: "800def", flight: "IGO202", lat: 19.09, lon: 72.86, seen: 5 },
      ],
    },
    1700000000
  );
  assert.equal(aircraft.length, 2);
  assert.equal(aircraft[0].originCountry, "India (Air India)");
  assert.equal(aircraft[1].altitudeMeters, null);
  assert.equal(aircraft[1].velocityMps, null);
});

test("16. AIOrchestrator refuses unconfigured external mode instead of silently substituting Gemini when allowFallback=false", async () => {
  const prevOpenai = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    const orch = new AIOrchestrator();
    const out = await orch.orchestrate("Summarize quantum computing", {
      mode: "astra",
      allowFallback: false,
    });
    assert.equal(out.result.executionMode, "UNCONFIGURED_NOTICE");
    assert.equal(out.result.fallbackUsed, false);
    assert.equal(out.decision.unavailableReason !== undefined, true);
  } finally {
    if (prevOpenai !== undefined) process.env.OPENAI_API_KEY = prevOpenai;
  }
});

test("17. sanitizeLegacyModelId migrates deprecated/fictional stored IDs while preserving Gemini 4 Carbon/Neon/Hydrogen", () => {
  assert.equal(sanitizeLegacyModelId("gemini-4-hydrogen"), "gemini-4-hydrogen");
  assert.equal(sanitizeLegacyModelId("gemini-4-neon"), "gemini-4-neon");
  assert.equal(sanitizeLegacyModelId("gemini-4-carbon"), "gemini-4-carbon");
  assert.equal(sanitizeLegacyModelId("gemini-3.1-flash-lite"), "gemini-3.1-flash-lite");
  assert.equal(sanitizeLegacyModelId("gemini-2.5-flash-lite"), "gemini-flash-lite-latest");
  assert.equal(sanitizeLegacyModelId("gemini-2.5-flash"), "gemini-3-flash-preview");
  assert.equal(sanitizeLegacyModelId("gpt-6-astra"), "gpt-4o");
  assert.equal(sanitizeLegacyModelId("claude-fable-5-2"), "claude-sonnet-4-20250514");
  assert.equal(sanitizeLegacyModelId("deepseek-v4-pro"), "deepseek-chat");
  assert.equal(sanitizeLegacyModelId("gemini-3-flash-preview"), "gemini-3-flash-preview");
});

test("18. buildFeatureHonestyMatrix accurately reflects unconfigured vs configured runtime capabilities", () => {
  const matrix = buildFeatureHonestyMatrix({
    geminiConfigured: true,
    openaiConfigured: false,
    anthropicConfigured: false,
    deepseekConfigured: false,
    mapsConfigured: false,
    firebaseSignedIn: false,
    workspaceOAuthConnected: false,
    postgresReachable: false,
  });
  const byId = new Map(matrix.map((m) => [m.id, m]));
  assert.equal(byId.get("gemini-chat-stream")?.tier, "FULLY_WORKING");
  assert.equal(byId.get("openai-direct")?.tier, "WORKING_API_KEY_REQUIRED");
  assert.equal(byId.get("anthropic-direct")?.tier, "WORKING_API_KEY_REQUIRED");
  assert.equal(byId.get("firebase-auth-keep")?.tier, "WORKING_ACCOUNT_REQUIRED");
  assert.equal(byId.get("native-os-bridges")?.tier, "NOT_AVAILABLE");
});

test("19. SarvagyaMcpGateway exposes live WWW tools alongside core telemetry tools", () => {
  const gateway = new SarvagyaMcpGateway("AIzaSyTestPlaceholderKeyForListingOnly123");
  const toolNames = new Set(gateway.listTools().map((t) => t.name));
  for (const required of [
    "execute_grounded_query",
    "fetch_live_weather",
    "fetch_live_stock_quote",
    "fetch_live_flight_radar",
    "fetch_live_news",
    "extract_live_webpage",
    "get_iss_live_position",
  ]) {
    assert.ok(toolNames.has(required), `Missing live WWW MCP tool: ${required}`);
  }
});

test("20. Model catalog seed includes verified Gemini 4/3.1 models and classifies Lyria 3 models under music operation", () => {
  __resetCatalogCacheForTesting();
  const seeds = getCachedCatalogModels();
  const lyriaClip = seeds.find((m) => m.actualModelId === "lyria-3-clip-preview");
  const lyriaPro = seeds.find((m) => m.actualModelId === "lyria-3-pro-preview");
  assert.ok(lyriaClip, "Expected lyria-3-clip-preview in catalog seed");
  assert.ok(lyriaPro, "Expected lyria-3-pro-preview in catalog seed");
  assert.ok(lyriaClip!.supportedOperations.includes("music"));
  assert.ok(lyriaPro!.supportedOperations.includes("music"));
  assert.ok(seeds.some((m) => m.actualModelId === "gemini-4-hydrogen"));
  assert.ok(seeds.some((m) => m.actualModelId === "gemini-4-neon"));
  assert.ok(seeds.some((m) => m.actualModelId === "gemini-4-carbon"));
  assert.ok(seeds.some((m) => m.actualModelId === "gemini-3.1-flash-lite"));
  const liveVoice = seeds.find((m) => m.actualModelId === "gemini-4-live");
  const liveTranslate = seeds.find((m) => m.actualModelId === "gemini-4-live-translate");
  assert.ok(liveVoice && liveVoice.supportedOperations.includes("liveAudio"));
  assert.ok(liveTranslate && liveTranslate.supportedOperations.includes("liveAudio"));
});

test("21. SystemStateStore persists sanitized dashboard widget & favorite preferences across restarts", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sarvagya-prefs-"));
  try {
    const filePath = path.join(tmpDir, "state.json");
    const store = new SystemStateStore(filePath);
    assert.deepEqual(store.getDashboardPreferences().widgets, []);

    const saved = store.updateDashboardPreferences({
      widgets: [
        { id: "launcher", label: "Universal Module Launcher", enabled: true, span: 2 },
        { id: "markets", label: "Markets", enabled: false, span: 1 },
        "malformed-entry",
      ],
      ecosystemFavIds: ["gmail", "drive", "", "maps"],
    });
    assert.equal(saved.widgets.length, 2);
    assert.equal(saved.widgets[0].id, "launcher");
    assert.equal(saved.widgets[1].enabled, false);
    assert.deepEqual(saved.ecosystemFavIds, ["gmail", "drive", "maps"]);

    const reloaded = new SystemStateStore(filePath);
    assert.equal(reloaded.getDashboardPreferences().widgets.length, 2);
    assert.deepEqual(reloaded.getDashboardPreferences().ecosystemFavIds, ["gmail", "drive", "maps"]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("22. extractDeepResearchOutput merges text outputs, thought summaries, and deduplicated HTTP citations", () => {
  const extracted = extractDeepResearchOutput({
    outputs: [{ type: "text", text: "Executive Summary" }],
    steps: [
      {
        type: "thought",
        summary: "Checking recent benchmarks",
        content: [
          { type: "citation", title: "Source A", url: "https://example.org/a" },
          { type: "citation", title: "Duplicate A", url: "https://example.org/a" },
          { type: "citation", title: "Non-HTTP", url: "ftp://ignored.org/b" },
        ],
      },
      {
        type: "model_output",
        content: [
          { type: "text", text: "Executive Summary" },
          { type: "text", text: "Detailed Findings" },
          { type: "thought", text: "Cross-checked sources" },
        ],
      },
    ],
  });

  assert.equal(extracted.report, "Executive Summary\n\nDetailed Findings");
  assert.deepEqual(extracted.thoughts, ["Checking recent benchmarks", "Cross-checked sources"]);
  assert.deepEqual(extracted.citations, [{ title: "Source A", url: "https://example.org/a" }]);
});

test("23. buildMultimodalEmbedParts formats text labels and strips base64 data URL prefixes", () => {
  const parts = buildMultimodalEmbedParts({
    title: "Solar Spectrum",
    text: "UV telemetry frame",
    inlineData: {
      data: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
      mimeType: "image/png",
    },
  });
  assert.equal(parts.length, 2);
  assert.equal(parts[0].text, "Solar Spectrum: UV telemetry frame");
  assert.deepEqual(parts[1].inlineData, {
    data: "iVBORw0KGgoAAAANSUhEUg==",
    mimeType: "image/png",
  });
});

test("24. sortDecisionRankedItems orders candidates descending by combinedScore, score, then suitabilityProb", () => {
  const sorted = sortDecisionRankedItems([
    { id: "c", label: "C", text: "C", score: 2, normalizedScore: 0.5, suitabilityProb: 0.6, confidence: 0.8, combinedScore: 0.535 },
    { id: "b", label: "B", text: "B", score: 4, normalizedScore: 1.0, suitabilityProb: 0.7, confidence: 0.9, combinedScore: 0.895 },
    { id: "a", label: "A", text: "A", score: 4, normalizedScore: 1.0, suitabilityProb: 0.9, confidence: 0.95, combinedScore: 0.895 },
  ]);
  assert.deepEqual(sorted.map((s) => s.id), ["a", "b", "c"]);
});

test("25. sanitizeGenerateConfig strips sampling params on gemini-4-carbon and gemini-4-neon while preserving XHIGH thinking", () => {
  for (const model of ["gemini-4-carbon", "gemini-4-neon"]) {
    const cfg = sanitizeGenerateConfig(model, {
      temperature: 0.7,
      topP: 0.95,
      topK: 40,
      candidateCount: 1,
      thinkingConfig: { thinkingLevel: "XHIGH", thinkingBudget: 2048 },
    });
    assert.equal(cfg?.temperature, undefined);
    assert.equal(cfg?.topP, undefined);
    assert.equal(cfg?.topK, undefined);
    assert.equal(cfg?.candidateCount, undefined);
    assert.deepEqual(cfg?.thinkingConfig, { thinkingLevel: "XHIGH" });
  }
});

test("26. parseRssItems parses both standard RSS <item> and Atom <entry> feeds accurately", () => {
  const atomXml = `<?xml version="1.0" encoding="utf-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>Gemini 3.5 Flash-Lite Breakthrough</title>
      <link rel="alternate" type="text/html" href="https://blog.google/ai/gemini-flash-lite/" />
      <updated>2026-12-05T08:00:00Z</updated>
      <summary>Ultra-low latency reasoning engine ships globally with web grounding.</summary>
    </entry>
  </feed>`;
  const parsedAtom = parseRssItems(atomXml, 5, "https://blog.google");
  assert.equal(parsedAtom.headlines.length, 1);
  assert.ok(parsedAtom.headlines[0].includes("Gemini 3.5 Flash-Lite Breakthrough"));
  assert.equal(parsedAtom.sources[0].uri, "https://blog.google/ai/gemini-flash-lite/");

  const rssXml = `<rss><channel><item><title>ISRO Gaganyaan Update</title><link>https://isro.gov.in/mission</link><pubDate>Sat, 05 Dec 2026 09:00:00 GMT</pubDate></item></channel></rss>`;
  const parsedRss = parseRssItems(rssXml, 5);
  assert.equal(parsedRss.sources[0].uri, "https://isro.gov.in/mission");
});

test("27. shouldSkipWikipediaForNewsQuery & sanitizeOsmQuery guard news and maps queries", () => {
  assert.equal(shouldSkipWikipediaForNewsQuery("Summarize the top verified breaking worldwide news headlines for category technology"), true);
  assert.equal(shouldSkipWikipediaForNewsQuery("Who is the current President of France and his biography?"), false);

  assert.equal(sanitizeOsmQuery("coffee shops near Connaught Place New Delhi", true), "coffee shops");
  assert.equal(sanitizeOsmQuery("best pizza restaurants near Mumbai", false), "pizza restaurants near Mumbai");
});

test("28. normalizeDecisionRoutes coerces arrays of strings or objects and plain records into Record<string, string>", () => {
  assert.deepEqual(normalizeDecisionRoutes(["code_review", "data_analysis"]), {
    code_review: "code_review",
    data_analysis: "data_analysis",
  });
  assert.deepEqual(
    normalizeDecisionRoutes([
      { id: "code", description: "Programming tasks" },
      { name: "math", label: "Quantitative proofs" },
    ]),
    {
      code: "Programming tasks",
      math: "Quantitative proofs",
    }
  );
});

test("29. normalizeDecisionBatchCandidates accepts both string arrays and structured objects", () => {
  const mixed = normalizeDecisionBatchCandidates([
    "Deploy canary rollback",
    { id: "opt-2", label: "Skip Staging", text: "Skip staging tests completely" },
    "   ",
  ]);
  assert.equal(mixed.length, 2);
  assert.equal(mixed[0].text, "Deploy canary rollback");
  assert.equal(mixed[1].id, "opt-2");
  assert.equal(mixed[1].label, "Skip Staging");
  assert.equal(mixed[1].text, "Skip staging tests completely");
});

test("30. prioritizeHealthyModels shifts degraded workhorses behind live healthy models without dropping fallback coverage", () => {
  clearModelCooldown(PRIMARY_GEMINI_MODEL);
  clearModelCooldown(FAST_LIVE_FALLBACK_GEMINI_MODEL);
  recordLiveModelFailure(PRIMARY_GEMINI_MODEL, 60_000);
  const ordered = prioritizeHealthyModels([PRIMARY_GEMINI_MODEL, FAST_LIVE_FALLBACK_GEMINI_MODEL, "gemini-flash-lite-latest"]);
  assert.equal(ordered[0], FAST_LIVE_FALLBACK_GEMINI_MODEL);
  assert.equal(ordered[ordered.length - 1], PRIMARY_GEMINI_MODEL);
  recordLiveModelSuccess(PRIMARY_GEMINI_MODEL);
  const restored = prioritizeHealthyModels([PRIMARY_GEMINI_MODEL, FAST_LIVE_FALLBACK_GEMINI_MODEL]);
  assert.equal(restored[0], PRIMARY_GEMINI_MODEL);
});

test("31. prioritizeHealthyModels routes past both degraded primary and secondary workhorses directly to live fast fallbacks", () => {
  const pool = [
    PRIMARY_GEMINI_MODEL,
    "gemini-3-flash-preview",
    FAST_LIVE_FALLBACK_GEMINI_MODEL,
    "gemini-3.5-flash",
    "gemini-flash-lite-latest",
  ];
  pool.forEach((m) => clearModelCooldown(m));
  recordLiveModelFailure(PRIMARY_GEMINI_MODEL, 60_000);
  recordLiveModelFailure("gemini-3-flash-preview", 60_000);

  const prioritized = prioritizeHealthyModels(pool);
  assert.deepEqual(prioritized.slice(0, 3), [
    FAST_LIVE_FALLBACK_GEMINI_MODEL,
    "gemini-3.5-flash",
    "gemini-flash-lite-latest",
  ]);
  assert.deepEqual(prioritized.slice(3), [PRIMARY_GEMINI_MODEL, "gemini-3-flash-preview"]);

  pool.forEach((m) => clearModelCooldown(m));
});

