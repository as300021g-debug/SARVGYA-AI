import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { requireAuth, type AuthenticatedRequest } from "../middleware/security.ts";
import {
  getSmartHomeManagerForUser,
  SmartHomeManager,
  validateWebhookUrl,
} from "./smartHomeManager.ts";
import { AstraProvider } from "../ai/providers/AstraProvider.ts";
import { DeepSeekProvider } from "../ai/providers/DeepSeekProvider.ts";
import { getLiveOpenSkyFlightsWithMeta } from "./liveTransitProvider.ts";

test("requireAuth fails closed with HTTP 401 when authUser is absent", () => {
  let statusCode = 0;
  let payload: any = null;
  let nextCalled = false;

  const req = { headers: {} } as AuthenticatedRequest;
  const res: any = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: any) {
      payload = body;
      return this;
    },
  };

  requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(statusCode, 401);
  assert.equal(payload?.code, "UNAUTHENTICATED");

  // Authorized user proceeds cleanly
  let authedNext = false;
  const authedReq = { authUser: { uid: "uid-user-1", email: "user@example.com" } } as AuthenticatedRequest;
  requireAuth(authedReq, res, () => {
    authedNext = true;
  });
  assert.equal(authedNext, true);
});

test("SmartHomeManager enforces SSRF protections, per-user isolation, and webhook secret redaction", () => {
  const blockedUrls = [
    "http://127.0.0.1:8080/hook",
    "http://localhost:3000/api/health",
    "http://169.254.169.254/latest/meta-data/",
    "http://192.168.1.10/api",
    "http://10.0.0.5/internal",
    "ftp://example.com/hook",
  ];
  for (const url of blockedUrls) {
    const check = validateWebhookUrl(url);
    assert.equal(check.valid, false, `Expected SSRF URL to be blocked: ${url}`);
  }

  const validCheck = validateWebhookUrl("https://hooks.example.com/smarthome");
  assert.equal(validCheck.valid, true);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sarvagya-smarthome-"));
  try {
    const mgr = new SmartHomeManager(path.join(tmpDir, "devices.json"));
    const added = mgr.addWebhook({
      name: "HA Porch",
      url: "https://hooks.example.com/porch",
      method: "POST",
      authHeaderName: "Authorization",
      authHeaderValue: "Bearer super-secret-token",
    });
    assert.equal(added.ok, true);
    if (added.ok) {
      assert.equal("authHeaderValue" in added.webhook, false);
      assert.equal(added.webhook.hasAuthHeader, true);
    }

    const sanitized = mgr.getSanitizedState();
    assert.equal(sanitized.webhooks.length, 1);
    assert.equal("authHeaderValue" in sanitized.webhooks[0], false);
    assert.equal(sanitized.webhooks[0].hasAuthHeader, true);

    const userA = getSmartHomeManagerForUser("test-isolation-user-a");
    const userB = getSmartHomeManagerForUser("test-isolation-user-b");
    assert.notEqual(userA, userB);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    for (const uid of ["test-isolation-user-a", "test-isolation-user-b"]) {
      const userDir = path.resolve("data", "users", uid);
      if (fs.existsSync(userDir)) {
        fs.rmSync(userDir, { recursive: true, force: true });
      }
    }
  }
});

test("AstraProvider does not permanently latch authFailed on 404 or model errors", () => {
  const provider = new AstraProvider();
  provider.refreshClient("sk-proj-testkey1234567890abcdef");
  (provider as any).classifyOpenAIError({ status: 404, message: "The model `foo` does not exist" });
  assert.equal((provider as any).authFailed, false);

  (provider as any).classifyOpenAIError({ status: 401, message: "Incorrect API key provided" });
  assert.equal((provider as any).authFailed, true);
});

test("DeepSeekProvider returns UNCONFIGURED_NOTICE without fallback when DEEPSEEK_API_KEY is missing", async () => {
  const prevKey = process.env.DEEPSEEK_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  try {
    const provider = new DeepSeekProvider();
    provider.refreshClient("");
    const result = await provider.generate({
      message: "Hello DeepSeek",
      allowFallback: false,
    });
    assert.equal(result.executionMode, "UNCONFIGURED_NOTICE");
    assert.equal(result.fallbackUsed, false);
    assert.equal(result.text, "");
  } finally {
    if (prevKey !== undefined) {
      process.env.DEEPSEEK_API_KEY = prevKey;
    }
  }
});

test("getLiveOpenSkyFlightsWithMeta returns OFFLINE and 0 synthetic flights when all ADS-B feeds fail", async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("Simulated upstream ADS-B outage");
  };
  try {
    const res = await getLiveOpenSkyFlightsWithMeta();
    assert.equal(res.isLive, false);
    assert.equal(res.dataFreshness, "OFFLINE");
    assert.equal(res.flights.length, 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});
