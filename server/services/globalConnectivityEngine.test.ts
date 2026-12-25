import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  GlobalConnectivityEngine,
  classifyErrorToState,
  DATA_PROVIDER_REGISTRY,
} from "./globalConnectivityEngine.ts";
import {
  getCachedCatalogModels,
  getCatalogMeta,
  isVerifiedCatalogModelId,
  resolveRequestedModel,
  __resetCatalogCacheForTesting,
  __setCatalogCacheForTesting,
} from "../ai/modelRegistry.ts";
import { ClaudeProvider } from "../ai/providers/ClaudeProvider.ts";
import { GeminiProvider } from "../ai/providers/GeminiProvider.ts";
import { AstraProvider } from "../ai/providers/AstraProvider.ts";
import { DeepSeekProvider } from "../ai/providers/DeepSeekProvider.ts";
import { getLiveOpenMeteoWeather } from "./liveTransitProvider.ts";
import { fetchUrlSafely, SsrfBlockedError } from "../../src/server/ecosystemBridge.ts";
import { fetchWorldTelemetrySnapshot } from "../../src/server/worldTelemetry.ts";
import { SystemStateStore } from "./systemStateStore.ts";

test("GCE-01: classifyErrorToState maps HTTP 401/403, 429, 503, timeouts, and missing config to exact 9 states", () => {
  assert.equal(classifyErrorToState({ status: 401, message: "Invalid API key" }).state, "AUTHENTICATION_FAILED");
  assert.equal(classifyErrorToState({ status: 403, message: "Permission denied" }).state, "AUTHENTICATION_FAILED");
  assert.equal(classifyErrorToState({ status: 429, message: "RESOURCE_EXHAUSTED" }).state, "RATE_LIMITED");
  assert.equal(classifyErrorToState({ status: 503, message: "Service unavailable" }).state, "PROVIDER_OFFLINE");
  assert.equal(classifyErrorToState({ message: "API_KEY missing / not configured" }).state, "CONFIGURATION_REQUIRED");
  assert.equal(classifyErrorToState({ message: "ECONNREFUSED socket" }).state, "PROVIDER_OFFLINE");
  assert.equal(classifyErrorToState({ message: "Request timed out" }).state, "CONNECTION_ERROR");
  assert.equal(classifyErrorToState({ message: "STALE_DATA threshold exceeded" }).state, "STALE_DATA");
});

test("GCE-02: Circuit breaker transitions CLOSED -> OPEN -> HALF_OPEN -> CLOSED and skips retries on 401", async () => {
  const engine = new GlobalConnectivityEngine();
  let authAttempts = 0;

  await assert.rejects(
    () =>
      engine.executeWithResilience(
        {
          providerId: "test_auth_provider",
          name: "Test Auth Provider",
          category: "ai_provider",
          maxRetries: 3,
          baseDelayMs: 5,
        },
        async () => {
          authAttempts++;
          const err: any = new Error("Unauthorized 401");
          err.status = 401;
          throw err;
        }
      ),
    /Unauthorized 401/
  );
  assert.equal(authAttempts, 1, "Must NEVER retry deterministic 401 auth errors");
  assert.equal(engine.getTelemetry("test_auth_provider")?.state, "AUTHENTICATION_FAILED");

  // Open circuit after 3 transient failures
  for (let i = 0; i < 3; i++) {
    await assert.rejects(() =>
      engine.executeWithResilience(
        {
          providerId: "test_cb_provider",
          name: "Test CB Provider",
          category: "world_data_provider",
          maxRetries: 0,
          failureThreshold: 3,
          cooldownMs: 25,
        },
        async () => {
          const err: any = new Error("503 upstream offline");
          err.status = 503;
          throw err;
        }
      )
    );
  }

  assert.equal(engine.getCircuit("test_cb_provider").state, "OPEN");

  // Short-circuit while OPEN
  let invokedWhileOpen = false;
  await assert.rejects(
    () =>
      engine.executeWithResilience(
        {
          providerId: "test_cb_provider",
          name: "Test CB Provider",
          category: "world_data_provider",
          maxRetries: 0,
          failureThreshold: 3,
          cooldownMs: 25,
        },
        async () => {
          invokedWhileOpen = true;
          return "should not run";
        }
      ),
    (err: any) => err?.code === "CIRCUIT_OPEN"
  );
  assert.equal(invokedWhileOpen, false);

  // Wait past cooldown -> HALF_OPEN -> probe succeeds -> transitions back to CLOSED
  await new Promise((r) => setTimeout(r, 35));
  assert.equal(engine.getCircuit("test_cb_provider").state, "HALF_OPEN");
  const recovered = await engine.executeWithResilience(
    {
      providerId: "test_cb_provider",
      name: "Test CB Provider",
      category: "world_data_provider",
      maxRetries: 0,
      failureThreshold: 3,
      cooldownMs: 25,
    },
    async () => ({ healthy: true })
  );
  assert.deepEqual(recovered, { healthy: true });
  assert.equal(engine.getTelemetry("test_cb_provider")?.state, "CONNECTED");
  assert.equal(engine.getCircuit("test_cb_provider").state, "CLOSED");
});

test("GCE-03: In-flight dedupeKey, idempotencyKey cache, and AbortSignal cancellation work cleanly", async () => {
  const engine = new GlobalConnectivityEngine();
  let callCount = 0;

  const [a, b] = await Promise.all([
    engine.executeWithResilience(
      {
        providerId: "dedupe_provider",
        name: "Dedupe Provider",
        category: "world_data_provider",
        dedupeKey: "same-query-1",
      },
      async () => {
        callCount++;
        await new Promise((r) => setTimeout(r, 15));
        return { n: callCount };
      }
    ),
    engine.executeWithResilience(
      {
        providerId: "dedupe_provider",
        name: "Dedupe Provider",
        category: "world_data_provider",
        dedupeKey: "same-query-1",
      },
      async () => {
        callCount++;
        return { n: callCount };
      }
    ),
  ]);
  assert.equal(callCount, 1);
  assert.deepEqual(a, { n: 1 });
  assert.deepEqual(b, { n: 1 });

  let idempotentRuns = 0;
  const firstIdem = await engine.executeWithResilience(
    {
      providerId: "idem_provider",
      name: "Idem Provider",
      category: "world_data_provider",
      idempotencyKey: "req-abc",
    },
    async () => {
      idempotentRuns++;
      return { token: "done" };
    }
  );
  const secondIdem = await engine.executeWithResilience(
    {
      providerId: "idem_provider",
      name: "Idem Provider",
      category: "world_data_provider",
      idempotencyKey: "req-abc",
    },
    async () => {
      idempotentRuns++;
      return { token: "different" };
    }
  );
  assert.equal(idempotentRuns, 1);
  assert.deepEqual(firstIdem, secondIdem);

  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    () =>
      engine.executeWithResilience(
        {
          providerId: "abort_provider",
          name: "Abort Provider",
          category: "world_data_provider",
          signal: ac.signal,
          maxRetries: 2,
        },
        async () => "never"
      ),
    /REQUEST_CANCELLED/
  );
});

test("GCE-04 (Section 8A): Failed or cold live catalog marks static seeds providerAvailable=false & rejects verification", async () => {
  __resetCatalogCacheForTesting();
  try {
    const coldModels = getCachedCatalogModels();
    assert.ok(coldModels.length > 0);
    assert.equal(coldModels.every((m) => m.providerAvailable === false), true);
    assert.equal(coldModels.every((m) => m.availabilityVerified === false), true);
    assert.equal(isVerifiedCatalogModelId("gemini-flash-lite-latest"), false);

    // Simulate failed catalog refresh (lastError set, rawCatalogVerified false)
    __setCatalogCacheForTesting({
      rawCatalogVerified: false,
      catalogStatus: "UNAVAILABLE",
      lastError: "Mocked models.list outage",
      models: [],
    });
    assert.equal(getCatalogMeta().catalogStatus, "UNAVAILABLE");
    assert.equal(isVerifiedCatalogModelId("gemini-flash-lite-latest"), false);

    const res = await resolveRequestedModel({
      requestedModel: "gemini-flash-lite-latest",
      allowFallback: false,
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, "CATALOG_UNAVAILABLE");
    assert.equal(res.httpStatus, 503);
  } finally {
    __resetCatalogCacheForTesting();
  }
});

test("GCE-05 (Section 8B & 8C): Dynamic Anthropic model discovery & 6-dimension DetailedAvailability", async () => {
  const prevAnthropicKey = process.env.ANTHROPIC_API_KEY;
  const origFetch = globalThis.fetch;

  try {
    process.env.ANTHROPIC_API_KEY = "sk-ant-api03-test-sample-key-00001";
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          data: [
            { id: "claude-3-7-sonnet-20250219" },
            { id: "claude-sonnet-4-20250514" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    const claude = new ClaudeProvider();
    const catalog = await claude.listCatalogModels(true);
    assert.equal(catalog.verified, true);
    assert.deepEqual(catalog.models, ["claude-3-7-sonnet-20250219", "claude-sonnet-4-20250514"]);

    const detail = await claude.getDetailedAvailability("claude-3-7-sonnet-20250219");
    assert.equal(detail.keyConfigured, true);
    assert.equal(detail.authSucceeded, true);
    assert.equal(detail.reachable, true);
    assert.equal(detail.catalogRetrieved, true);
    assert.equal(detail.requestedModelAvailable, true);
    assert.equal(detail.state, "CONNECTED");

    const missingModelDetail = await claude.getDetailedAvailability("claude-nonexistent-99");
    assert.equal(missingModelDetail.requestedModelAvailable, false);
  } finally {
    globalThis.fetch = origFetch;
    if (prevAnthropicKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = prevAnthropicKey;
  }

  // Unconfigured providers report CONFIGURATION_REQUIRED cleanly without false CONNECTED
  const prevOpenai = process.env.OPENAI_API_KEY;
  const prevDeepseek = process.env.DEEPSEEK_API_KEY;
  const prevGemini = process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const astra = await new AstraProvider().getDetailedAvailability();
    const deepseek = await new DeepSeekProvider().getDetailedAvailability();
    const gemini = await new GeminiProvider().getDetailedAvailability();
    assert.equal(astra.keyConfigured, false);
    assert.equal(astra.state, "CONFIGURATION_REQUIRED");
    assert.equal(deepseek.keyConfigured, false);
    assert.equal(deepseek.state, "CONFIGURATION_REQUIRED");
    assert.equal(gemini.keyConfigured, false);
    assert.equal(gemini.state, "CONFIGURATION_REQUIRED");
  } finally {
    if (prevOpenai !== undefined) process.env.OPENAI_API_KEY = prevOpenai;
    if (prevDeepseek !== undefined) process.env.DEEPSEEK_API_KEY = prevDeepseek;
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
  }
});

test("GCE-06 (Section 8D): Open-Meteo weather rejects missing current.time or temperature_2m", async () => {
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          current: {
            // time deliberately missing!
            temperature_2m: 29.4,
          },
          daily: {},
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    await assert.rejects(
      () => getLiveOpenMeteoWeather(28.6139, 77.2090),
      /missing authoritative current\.time/i
    );

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          current: {
            time: "2026-11-28T10:00",
            temperature_2m: null,
          },
          daily: {},
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    await assert.rejects(
      () => getLiveOpenMeteoWeather(28.6139, 77.2090),
      /invalid temperature_2m/i
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("GCE-07 (Section 8F): worldTelemetry keeps airQuality null unless explicit coordinates supplied & surfaces upstream errors", async () => {
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("earthquake.usgs.gov")) {
        return new Response("Internal Server Error", { status: 500 });
      }
      if (url.includes("eonet.gsfc.nasa.gov")) {
        return new Response(JSON.stringify({ events: [] }), { status: 200 });
      }
      if (url.includes("launches")) {
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      }
      if (url.includes("er-api.com") || url.includes("coingecko.com")) {
        return new Response(JSON.stringify({}), { status: 200 });
      }
      if (url.includes("swpc.noaa.gov")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes("ebi.ac.uk")) {
        return new Response(JSON.stringify({ resultList: { result: [] } }), { status: 200 });
      }
      if (url.includes("worldbank.org")) {
        return new Response(JSON.stringify([{}, []]), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    const snap = await fetchWorldTelemetrySnapshot(null);
    assert.equal(snap.locationProvided, false);
    assert.equal(snap.coordinatesUsed, null);
    assert.equal(snap.airQuality, null);
    assert.equal(snap.providers.airQuality.status, "CONFIGURATION_REQUIRED");
    assert.equal(snap.providers.earthquakes.ok, false);
    assert.ok(snap.providers.earthquakes.error?.includes("500"));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("GCE-08 (Section 8H & SSRF): Storage diagnostics disclose non-durable fallback and SSRF redirect to 169.254.169.254 is blocked", async () => {
  const tmpFile = path.join(os.tmpdir(), `sysstate-diag-${Date.now()}.json`);
  const prevEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    const store = new SystemStateStore(tmpFile);
    const diag = store.getStorageDiagnostics();
    assert.equal(diag.durableAcrossMultiInstance, false);
    assert.equal(diag.backend, "local_ephemeral_container_fs");
    assert.ok(diag.warning?.includes("ephemeral"));
    assert.equal(DATA_PROVIDER_REGISTRY.length, 18);
    const railPartner = DATA_PROVIDER_REGISTRY.find((d) => d.id === "indian_railways_live_api");
    assert.ok(railPartner);
    assert.equal(railPartner?.freshnessPolicy, "AUTH_SCOPED");

    const resetEngine = new GlobalConnectivityEngine();
    await assert.rejects(() =>
      resetEngine.executeWithResilience(
        {
          providerId: "test_reset_circ",
          name: "Test Reset Circuit",
          category: "world_data_provider",
          failureThreshold: 1,
          maxRetries: 0,
        },
        async () => {
          throw new Error("boom");
        }
      )
    );
    assert.equal(resetEngine.getTelemetry("test_reset_circ")?.circuitState, "OPEN");
    assert.equal(resetEngine.resetCircuit("test_reset_circ"), true);
    assert.equal(resetEngine.getTelemetry("test_reset_circ")?.circuitState, "CLOSED");
    assert.equal(resetEngine.getTelemetry("test_reset_circ")?.consecutiveFailures, 0);
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    fs.rmSync(tmpFile, { force: true });
  }

  // Test SSRF redirect hop blocking cleanly using mocked fetch after public URL check
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(null, {
        status: 302,
        headers: { Location: "http://169.254.169.254/latest/meta-data" },
      })) as typeof fetch;

    await assert.rejects(
      () => fetchUrlSafely("https://1.1.1.1/"),
      (err: unknown) => err instanceof SsrfBlockedError
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});
