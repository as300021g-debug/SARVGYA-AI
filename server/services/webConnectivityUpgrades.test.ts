import test from "node:test";
import assert from "node:assert/strict";
import { extractUrlsFromText, needsLiveWebForPrompt } from "./liveWebGrounding";
import {
  normalizeSpecialistAgentType,
  shouldAgentUseLiveGrounding,
} from "./specialistAgents";
import { mapDecisionRouteToModule, SARVAGYA_DECISION_ROUTES } from "./semanticMemory";
import { mergeClientSessionIntoMonitorSnapshot } from "../../src/lib/connectivityHelpers";

test("extractUrlsFromText cleans trailing punctuation, deduplicates, and caps limit", () => {
  const input =
    "Check https://ai.google.dev/gemini-api/docs, also read (https://example.com/path?q=1)! Repeat https://ai.google.dev/gemini-api/docs and ftp://invalid.local/file and https://third.org/news.";

  const twoUrls = extractUrlsFromText(input, 2);
  assert.deepEqual(twoUrls, [
    "https://ai.google.dev/gemini-api/docs",
    "https://example.com/path?q=1",
  ]);

  const threeUrls = extractUrlsFromText(input, 5);
  assert.deepEqual(threeUrls, [
    "https://ai.google.dev/gemini-api/docs",
    "https://example.com/path?q=1",
    "https://third.org/news",
  ]);

  assert.deepEqual(extractUrlsFromText("no urls here at all"), []);
});

import { modelRouter } from "../ai/orchestrator/ModelRouter";
import {
  fetchNpmRegistryDocs,
  fetchGitHubRepoSearch,
  fetchArxivPapers,
} from "./telemetryFetcher";

test("needsLiveWebForPrompt enforces universal Google & WWW grounding unless explicitly disabled", () => {
  assert.equal(needsLiveWebForPrompt(""), false);
  assert.equal(needsLiveWebForPrompt("   "), false);

  assert.equal(needsLiveWebForPrompt("Hello, good morning!"), true);
  assert.equal(needsLiveWebForPrompt("calculate 42 * 19"), true);
  assert.equal(needsLiveWebForPrompt("Say hello world"), true);

  assert.equal(needsLiveWebForPrompt("Summarize https://developers.google.com/workspace"), true);
  assert.equal(needsLiveWebForPrompt("What are the latest news headlines today?"), true);
  assert.equal(needsLiveWebForPrompt("Check official API documentation release notes for Gemini"), true);

  assert.equal(needsLiveWebForPrompt("Say hello world", true), true);
  assert.equal(needsLiveWebForPrompt("Check https://example.com latest news", false), false);
});

test("shouldAgentUseLiveGrounding enables live Google & WWW grounding for every specialist agent with a goal", () => {
  assert.equal(shouldAgentUseLiveGrounding("research", "anything"), true);
  assert.equal(shouldAgentUseLiveGrounding("browser", "inspect page"), true);
  assert.equal(shouldAgentUseLiveGrounding("data_analysis", "analyze quarterly churn"), true);
  assert.equal(shouldAgentUseLiveGrounding("planning", "roadmap"), true);
  assert.equal(shouldAgentUseLiveGrounding("coding", "Write a pure TypeScript binary search function"), true);
  assert.equal(
    shouldAgentUseLiveGrounding("coding", "Check official api docs at https://ai.google.dev/docs"),
    true
  );
  assert.equal(
    shouldAgentUseLiveGrounding("writing", "Write a briefing on the latest market release today"),
    true
  );
  assert.equal(shouldAgentUseLiveGrounding("coding", ""), false);
});

import { intentClassifier } from "../ai/orchestrator/IntentClassifier";
import { complexityAnalyzer } from "../ai/orchestrator/ComplexityAnalyzer";

test("ModelRouter prioritizes Google Gemini as primary across reasoning, coding, long_doc, and travel_planning", async () => {
  const rMsg = "Prove convergence of gradient descent";
  const reasoning = await modelRouter.route(
    rMsg,
    intentClassifier.classify(rMsg),
    complexityAnalyzer.analyze(rMsg),
    "reasoning"
  );
  assert.equal(reasoning.selectedProvider, "gemini");

  const cMsg = "Implement a distributed lock in TypeScript";
  const coding = await modelRouter.route(
    cMsg,
    intentClassifier.classify(cMsg),
    complexityAnalyzer.analyze(cMsg),
    "coding"
  );
  assert.equal(coding.selectedProvider, "gemini");

  const lMsg = "Analyze this specification document";
  const longDoc = await modelRouter.route(
    lMsg,
    intentClassifier.classify(lMsg),
    complexityAnalyzer.analyze(lMsg),
    "long_doc"
  );
  assert.equal(longDoc.selectedProvider, "gemini");

  const tMsg = "Plan a 4-day flight and hotel itinerary from Delhi to Tokyo";
  const travel = await modelRouter.route(
    tMsg,
    intentClassifier.classify(tMsg),
    complexityAnalyzer.analyze(tMsg),
    "auto"
  );
  assert.equal(travel.selectedProvider, "gemini");
});

test("Live WWW developer & academic fetchers are exported and fail-safe on empty queries", async () => {
  assert.equal(typeof fetchNpmRegistryDocs, "function");
  assert.equal(typeof fetchGitHubRepoSearch, "function");
  assert.equal(typeof fetchArxivPapers, "function");

  const emptyNpm = await fetchNpmRegistryDocs("");
  assert.deepEqual(emptyNpm.sources, []);
  const emptyGh = await fetchGitHubRepoSearch("");
  assert.deepEqual(emptyGh.sources, []);
  const emptyArxiv = await fetchArxivPapers("");
  assert.deepEqual(emptyArxiv.sources, []);
});

test("normalizeSpecialistAgentType normalizes common aliases cleanly without misrouting", () => {
  assert.equal(normalizeSpecialistAgentType("research"), "research");
  assert.equal(normalizeSpecialistAgentType("researcher"), "research");
  assert.equal(normalizeSpecialistAgentType("deep-research"), "research");
  assert.equal(normalizeSpecialistAgentType("coder"), "coding");
  assert.equal(normalizeSpecialistAgentType("tutor"), "education");
  assert.equal(normalizeSpecialistAgentType("writer"), "writing");
  assert.equal(normalizeSpecialistAgentType("analytics"), "data_analysis");
  assert.equal(normalizeSpecialistAgentType("assistant"), "personal_assistant");
  assert.equal(normalizeSpecialistAgentType("web"), "browser");
  assert.equal(normalizeSpecialistAgentType("design"), "creative");
  assert.equal(normalizeSpecialistAgentType("unknown_xyz"), "planning");
});

test("mapDecisionRouteToModule maps every SARVAGYA decision route to a valid workspace tab", () => {
  const keys = Object.keys(SARVAGYA_DECISION_ROUTES);
  assert.equal(keys.length >= 7, true);

  assert.deepEqual(mapDecisionRouteToModule("finance_and_markets"), { targetTab: "stocks", action: "OPEN_MODULE" });
  assert.deepEqual(mapDecisionRouteToModule("maps_and_geography"), { targetTab: "maps", action: "MAP_SEARCH" });
  assert.deepEqual(mapDecisionRouteToModule("science_and_math"), { targetTab: "science", action: "OPEN_MODULE" });
  assert.deepEqual(mapDecisionRouteToModule("workspace_and_productivity"), {
    targetTab: "workspace",
    action: "WORKSPACE_ACTION",
  });
  assert.deepEqual(mapDecisionRouteToModule("creative_media"), { targetTab: "creative", action: "OPEN_MODULE" });
  assert.deepEqual(mapDecisionRouteToModule("coding_and_engineering"), { targetTab: "chat", action: "OPEN_MODULE" });
  assert.deepEqual(mapDecisionRouteToModule("unknown_fallback_route"), { targetTab: "chat", action: "OPEN_MODULE" });
});

test("mergeClientSessionIntoMonitorSnapshot overlays signed-in Firebase and Workspace OAuth state and recalculates summary", () => {
  assert.equal(mergeClientSessionIntoMonitorSnapshot(null, { userEmail: "a@b.com" }), null);

  const serverSnapshot = {
    sections: {
      applicationInfrastructure: [
        { id: "infra_server", name: "Server", state: "CONNECTED", verifiedLive: true },
      ],
      googleInfrastructure: [
        {
          id: "google_firebase_auth",
          name: "Firebase Auth",
          state: "UNAVAILABLE",
          verifiedLive: false,
          authState: "CLIENT_SCOPED",
          missingCredentials: [],
          detail: "Client scoped",
        },
        {
          id: "google_workspace_oauth",
          name: "Workspace OAuth",
          state: "CONFIGURATION_REQUIRED",
          verifiedLive: false,
          authState: "MISSING",
          missingCredentials: ["OAuth Token"],
          detail: "Sign in needed",
        },
      ],
      aiProviders: [{ id: "ai_gemini", name: "Gemini", state: "CONNECTED", verifiedLive: true }],
      worldDataProviders: [],
    },
    summary: {
      total: 4,
      connectedVerified: 2,
      configurationRequired: 1,
      authenticationFailed: 0,
      rateLimited: 0,
      offlineOrError: 0,
      staleData: 0,
      unavailable: 1,
      overallState: "CONNECTED",
    },
  };

  const mergedSignedIn = mergeClientSessionIntoMonitorSnapshot(serverSnapshot, {
    userEmail: "user@example.com",
    userUid: "uid-123",
    hasWorkspaceToken: true,
  });

  const googleSec = mergedSignedIn.sections.googleInfrastructure;
  assert.equal(googleSec[0].state, "CONNECTED");
  assert.equal(googleSec[0].verifiedLive, true);
  assert.equal(googleSec[0].authState, "AUTHENTICATED");
  assert.match(googleSec[0].detail, /user@example\.com/);

  assert.equal(googleSec[1].state, "CONNECTED");
  assert.equal(googleSec[1].verifiedLive, true);
  assert.deepEqual(googleSec[1].missingCredentials, []);

  assert.equal(mergedSignedIn.summary.total, 4);
  assert.equal(mergedSignedIn.summary.connectedVerified, 4);
  assert.equal(mergedSignedIn.summary.configurationRequired, 0);
  assert.equal(mergedSignedIn.summary.unavailable, 0);
  assert.equal(mergedSignedIn.summary.overallState, "CONNECTED");
});

import { extractSignificantTerms } from "./telemetryFetcher";
import { filterRelevantRssItems, shouldSkipWikipediaForNewsQuery } from "./liveWebGrounding";
import { isPlaceholderBucketToken, validateGcsBucketName } from "./gcsService";
import { DATA_PROVIDER_REGISTRY } from "./globalConnectivityEngine";

test("extractSignificantTerms drops meta news/date/headline stop-words while keeping topical keywords", () => {
  const terms = extractSignificantTerms("What is today's date and top tech headline news?");
  assert.deepEqual(terms, ["tech"]);
  assert.equal(shouldSkipWikipediaForNewsQuery("What is today's date and top tech headline?"), true);
});

test("filterRelevantRssItems pairs tech/technology expansion and filters out irrelevant consumer articles", () => {
  const filtered = filterRelevantRssItems(
    "What is today's date and top tech headline?",
    [
      "Major semiconductor technology breakthrough announced",
      "The 10 Best Noise-Cancelling Headphones to Buy",
    ],
    [
      { title: "Tech Wire - Semiconductor breakthrough", uri: "https://example.com/semiconductor" },
      { title: "Shopping Guide - Best headphones", uri: "https://example.com/headphones" },
    ]
  );

  assert.equal(filtered.headlines.length, 1);
  assert.equal(filtered.sources.length, 1);
  assert.equal(filtered.sources[0].uri, "https://example.com/semiconductor");
});

test("GCS validator rejects placeholder bucket tokens like YOUR_BUCKET_NAME and GCS_BUCKET_NAME=YOUR_BUCKET_NAME cleanly", () => {
  assert.equal(isPlaceholderBucketToken("YOUR_BUCKET_NAME"), true);
  assert.equal(isPlaceholderBucketToken("GCS_BUCKET_NAME=YOUR_BUCKET_NAME"), true);
  assert.equal(isPlaceholderBucketToken("<my-bucket>"), true);
  assert.equal(isPlaceholderBucketToken("gcp-public-data-landsat"), false);

  const res = validateGcsBucketName("GCS_BUCKET_NAME=YOUR_BUCKET_NAME");
  assert.equal(res.valid, false);
});

test("DATA_PROVIDER_REGISTRY defines multi-URL probeUrls failover and live RSS rail probe", () => {
  const space = DATA_PROVIDER_REGISTRY.find((p) => p.id === "space_iss_celestrak_noaa");
  assert.ok(space && Array.isArray(space.probeUrls) && space.probeUrls.length >= 2);

  const aircraft = DATA_PROVIDER_REGISTRY.find((p) => p.id === "aircraft_adsb_network");
  assert.ok(aircraft && Array.isArray(aircraft.probeUrls) && aircraft.probeUrls.length >= 2);

  const research = DATA_PROVIDER_REGISTRY.find((p) => p.id === "research_web_intelligence");
  assert.ok(research && Array.isArray(research.probeUrls) && research.probeUrls.length >= 2);

  const rail = DATA_PROVIDER_REGISTRY.find((p) => p.id === "railway_timetable_corridor");
  assert.ok(rail);
  assert.equal(rail!.freshnessPolicy, "PERIODIC_FEED");
  assert.match(rail!.probeUrl || "", /^https:\/\/news\.google\.com\/rss/);
});

import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { MCPServerEngine } from "../ai/mcp/MCPServer";
import { executeHybridModelRequest, mcpGateway } from "../../src/server/mcpServer";
import { createDefaultPlugins } from "./systemStateStore";

test("MCPServerEngine.executeToolAsync grounds automation and RPA tools without blocking tests on external calls", async () => {
  const prevTestCtx = process.env.NODE_TEST_CONTEXT;
  process.env.NODE_TEST_CONTEXT = "1";
  const tmpSessions = path.join(os.tmpdir(), `mcp-async-${Date.now()}.json`);
  try {
    const engine = new MCPServerEngine(tmpSessions);
    const stracti = await engine.executeToolAsync("stractiai_screen_automation", {
      gameTitle: "Orbit Sim",
      actionGoal: "inspect_telemetry",
    });
    assert.equal(typeof stracti.strategyBrief, "string");
    assert.ok(Array.isArray(stracti.sources));
    assert.match(stracti.message, /Google Search/i);

    const rpa = await engine.executeToolAsync("rpa_ticket_booking_bot", {
      provider: "IRCTC_RAILWAYS",
      origin: "New Delhi",
      destination: "Mumbai",
      travelDate: "2026-12-20",
    });
    assert.equal(rpa.liveBookingConnected, false);
    assert.ok(Array.isArray(rpa.corridorTrains));
    assert.equal(rpa.corridorTrains.some((t: any) => t.trainNumber === "12952"), true);
  } finally {
    if (fs.existsSync(tmpSessions)) fs.unlinkSync(tmpSessions);
    if (prevTestCtx === undefined) delete process.env.NODE_TEST_CONTEXT;
    else process.env.NODE_TEST_CONTEXT = prevTestCtx;
  }
});

test("mcpGateway.getHardwareStatus exposes GOOGLE_GEMINI_WORLD_WIDE_WEB router with no Ollama/offline runtime", () => {
  const hw = mcpGateway.getHardwareStatus();
  assert.equal(hw.runtimeEngines.activeRoutingMode, "GOOGLE_GEMINI_WORLD_WIDE_WEB");
  assert.equal(hw.runtimeEngines.primarySearchEngine.searchGroundingEnabled, true);
  assert.equal(hw.runtimeEngines.deepWebEngine.urlContextEnabled, true);
  assert.equal("offlineRuntime" in (hw.runtimeEngines as any), false);
});

test("executeHybridModelRequest returns honest google_service_unavailable when GEMINI_API_KEY is missing", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "";
  try {
    const res = await executeHybridModelRequest("Latest orbital telemetry status", true);
    assert.equal(res.mode, "google_service_unavailable");
    assert.equal(res.unavailable, true);
    assert.match(res.error || "", /GEMINI_API_KEY/i);
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }
});

test("createDefaultPlugins seeds the 4 Google and World Wide Web capability plugins", () => {
  const plugins = createDefaultPlugins();
  assert.equal(plugins.length, 4);
  const ids = plugins.map((p) => p.id);
  assert.deepEqual(ids, [
    "scientific-calculator",
    "stock-quant-engine",
    "buyhatke-deal-scout",
    "workspace-automator",
  ]);
  assert.equal(plugins.every((p) => p.enabled === true), true);
});


