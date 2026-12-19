import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  securityHeadersMiddleware,
  createRateLimiter,
  pickAllowedFields,
  escapeHtml,
  getSandboxMinimalEnv,
  validateSandboxCode,
  isAllowedWebSocketOrigin,
} from "./middleware/security.ts";
import { SystemStateStore } from "./services/systemStateStore.ts";
import { ApprovalManager } from "./ai/security/ApprovalManager.ts";
import { MCPServerEngine } from "./ai/mcp/MCPServer.ts";
import { AstraProvider } from "./ai/providers/AstraProvider.ts";
import { mcpGateway } from "../src/server/mcpServer.ts";
import { classifyUrlFetchError, validatePublicHttpUrl } from "../src/server/ecosystemBridge.ts";

describe("Security Middleware & Input Sanitization", () => {
  it("sets hardened security response headers cleanly", () => {
    const headers: Record<string, string> = {};
    let nextCalled = false;
    const mockRes: any = {
      setHeader: (k: string, v: string) => {
        headers[k] = v;
      },
    };
    securityHeadersMiddleware({} as any, mockRes, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.equal(headers["X-Content-Type-Options"], "nosniff");
    assert.equal(headers["X-Frame-Options"], "SAMEORIGIN");
    assert.equal(headers["Referrer-Policy"], "strict-origin-when-cross-origin");
    assert.ok(headers["Permissions-Policy"].includes("camera=(self)"));
  });

  it("rate limiter allows up to maxRequests then returns HTTP 429 with Retry-After", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 2, keyPrefix: "test-rl" });
    const req: any = { path: "/api/test", ip: "127.0.0.99", socket: { remoteAddress: "127.0.0.99" } };

    let passCount = 0;
    let blockedStatus = 0;
    let retryAfterHeader = "";
    const makeRes = () => ({
      setHeader: (k: string, v: string) => {
        if (k === "Retry-After") retryAfterHeader = v;
      },
      status: (code: number) => ({
        json: (_body: any) => {
          blockedStatus = code;
        },
      }),
    });

    limiter(req, makeRes() as any, () => passCount++);
    limiter(req, makeRes() as any, () => passCount++);
    limiter(req, makeRes() as any, () => passCount++);

    assert.equal(passCount, 2);
    assert.equal(blockedStatus, 429);
    assert.ok(Number(retryAfterHeader) >= 1);
  });

  it("pickAllowedFields strips prototype pollution keys and non-allowlisted fields", () => {
    const payload = JSON.parse(
      '{"name":"Aryan","theme":"dark","__proto__":{"polluted":true},"constructor":{"bad":1},"role":"superadmin"}'
    );
    const cleaned = pickAllowedFields<{ name: string; theme: string }>(payload, ["name", "theme"]);
    assert.deepEqual(cleaned, { name: "Aryan", theme: "dark" });
    assert.equal(Object.prototype.hasOwnProperty.call(cleaned, "__proto__"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(cleaned, "constructor"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(cleaned, "role"), false);
  });

  it("escapeHtml neutralizes XSS tags cleanly", () => {
    const dirty = '<script>alert("xss")</script> & \'test\'';
    const escaped = escapeHtml(dirty);
    assert.equal(escaped.includes("<script>"), false);
    assert.equal(escaped, "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;");
  });

  it("sandbox validator blocks dangerous Python/JS patterns and allows safe computations", () => {
    assert.equal(validateSandboxCode("import os\nprint(os.environ)", "python").allowed, false);
    assert.equal(validateSandboxCode("import subprocess\nsubprocess.run(['ls'])", "python").allowed, false);
    assert.equal(validateSandboxCode("import sys\nprint(sys.path)", "python").allowed, false);
    assert.equal(validateSandboxCode("import importlib\nimportlib.import_module('os')", "python").allowed, false);
    assert.equal(validateSandboxCode("print(open('/etc/passwd').read())", "python").allowed, false);
    assert.equal(validateSandboxCode("console.log(process.env.GEMINI_API_KEY)", "javascript").allowed, false);
    assert.equal(validateSandboxCode("console.log(globalThis.process.env.GEMINI_API_KEY)", "javascript").allowed, false);
    assert.equal(validateSandboxCode("console.log(import.meta.env)", "javascript").allowed, false);
    assert.equal(validateSandboxCode("const cp = require('child_process')", "javascript").allowed, false);

    assert.equal(validateSandboxCode("print(2 + 2)", "python").allowed, true);
    assert.equal(validateSandboxCode("console.log([1, 2, 3].map(x => x * 2))", "javascript").allowed, true);
  });

  it("getSandboxMinimalEnv never leaks API keys or DB secrets", () => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "test-secret-do-not-leak";
    try {
      const env = getSandboxMinimalEnv();
      assert.equal(env.GEMINI_API_KEY, undefined);
      assert.equal(env.DATABASE_URL, undefined);
      assert.equal(env.OPENAI_API_KEY, undefined);
      assert.equal(env.PYTHONDONTWRITEBYTECODE, "1");
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  });
});

describe("Atomic Disk Persistence & Security Gates", () => {
  it("SystemStateStore persists profile updates, plugins, and memories across independent instances", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sarvagya-state-"));
    const stateFile = path.join(tmpDir, "state.json");
    try {
      const store1 = new SystemStateStore(stateFile);
      store1.updateProfile({ name: "Commander Test", theme: "light", soundscapeVolume: 0.75 });
      const createdPlugin = store1.createPlugin({
        name: "Test Custom Auditor",
        category: "Tool",
        systemPromptModifier: "Audit carefully.",
      });
      store1.updatePlugin(createdPlugin.id, { enabled: false });
      const mem = store1.addMemory({ category: "Goal", fact: "Ship verified tests" });

      const store2 = new SystemStateStore(stateFile);
      const reloadedProfile = store2.getProfile();
      assert.equal(reloadedProfile.name, "Commander Test");
      assert.equal(reloadedProfile.theme, "light");
      assert.equal(reloadedProfile.soundscapeVolume, 0.75);

      const reloadedPlugin = store2.listPlugins().find((p) => p.id === createdPlugin.id);
      assert.ok(reloadedPlugin);
      assert.equal(reloadedPlugin?.enabled, false);

      const reloadedMem = store2.listMemories().find((m) => m.id === mem.id);
      assert.ok(reloadedMem);
      assert.equal(reloadedMem?.fact, "Ship verified tests");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("ApprovalManager persists pending and resolved approvals across instances", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sarvagya-appr-"));
    try {
      const mgr1 = new ApprovalManager(tmpDir);
      const req = mgr1.createApprovalRequest({
        actionType: "BOOKING_AND_PAYMENT",
        title: "Sandbox Approval Check",
        description: "Verify persistence",
        payload: { test: true },
        requiresAdultAuthorization: true,
        requestedBy: "Unit Test",
      });
      assert.equal(mgr1.listPending().length, 1);

      const mgr2 = new ApprovalManager(tmpDir);
      const loadedPending = mgr2.getApproval(req.approvalId);
      assert.equal(loadedPending?.status, "PENDING");
      mgr2.resolveApproval(req.approvalId, true, "Tester");

      const mgr3 = new ApprovalManager(tmpDir);
      const loadedResolved = mgr3.getApproval(req.approvalId);
      assert.equal(loadedResolved?.status, "APPROVED");
      assert.equal(loadedResolved?.resolvedBy, "Tester");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("MCPServerEngine issues cryptographic 6-digit OTPs, blocks '123456' bypass, and persists sessions", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sarvagya-mcp-"));
    const sessionsPath = path.join(tmpDir, "mcp_sessions.json");
    try {
      const mcp1 = new MCPServerEngine(sessionsPath);
      const staged = mcp1.executeTool("rpa_ticket_booking_bot", {
        provider: "IRCTC_RAILWAYS",
        origin: "NDLS",
        destination: "AGC",
        travelDate: "2026-12-01",
      });

      assert.equal(staged.webGrounded, true);
      assert.equal(staged.liveBookingConnected, false);
      assert.match(String(staged.challengeOtp), /^\d{6}$/);

      // Reject hardcoded 123456 bypass (unless vanishing 1-in-900000 match) or 4-digit OTP
      assert.equal(mcp1.verifyBookingOTP(staged.bookingId, "9999"), null);
      const wrongSixDigit = staged.challengeOtp === "123456" ? "654321" : "123456";
      assert.equal(mcp1.verifyBookingOTP(staged.bookingId, wrongSixDigit), null);

      // Confirm only with exact issued challengeOtp
      const confirmed = mcp1.verifyBookingOTP(staged.bookingId, staged.challengeOtp);
      assert.ok(confirmed);
      assert.equal(confirmed?.status, "CONFIRMED");
      assert.ok(confirmed?.confirmationCode?.startsWith("STAGED-REF-"));

      // Confirm disk persistence across reload
      const mcp2 = new MCPServerEngine(sessionsPath);
      const persisted = mcp2.getSessions().bookingSessions.find((b) => b.bookingId === staged.bookingId);
      assert.equal(persisted?.status, "CONFIRMED");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Honest Provider & Host Runtime Telemetry", () => {
  it("AstraProvider uses valid default OpenAI model instead of nonexistent gpt-6-astra", () => {
    const provider = new AstraProvider();
    assert.notEqual(provider.defaultModel, "gpt-6-astra");
    assert.ok(provider.defaultModel.length > 0);
  });

  it("mcpGateway.getHardwareStatus reports real host OS telemetry with null unavailable container GPU sensors", () => {
    const hw = mcpGateway.getHardwareStatus();
    assert.equal(hw.telemetrySource, "HOST_OS_RUNTIME");
    assert.ok(hw.computeUnit.cpuCores >= 1);
    assert.ok(hw.memoryAndStorage.totalRamGB > 0);
    assert.equal(hw.computeUnit.vramTotalGB, null);
    assert.equal(hw.powerAndThermals.coreTempCelsius, null);
    assert.equal(hw.powerAndThermals.upsStatus, "CONTAINER_HOST_MANAGED");
    assert.equal(hw.runtimeEngines.activeRoutingMode, "GOOGLE_GEMINI_WORLD_WIDE_WEB");
    assert.equal("offlineRuntime" in (hw.runtimeEngines as any), false);
  });
});

describe("SSRF Protection & URL Classification", () => {
  it("validatePublicHttpUrl blocks loopback IPs and non-HTTP protocols synchronously", async () => {
    await assert.rejects(
      () => validatePublicHttpUrl("http://127.0.0.1:3000/api/health"),
      (err: any) => classifyUrlFetchError(err).status === 403
    );
    await assert.rejects(
      () => validatePublicHttpUrl("http://localhost:8080/admin"),
      (err: any) => classifyUrlFetchError(err).status === 403
    );
    await assert.rejects(
      () => validatePublicHttpUrl("http://169.254.169.254/latest/meta-data/"),
      (err: any) => classifyUrlFetchError(err).status === 403
    );
    await assert.rejects(
      () => validatePublicHttpUrl("file:///etc/passwd"),
      (err: any) => classifyUrlFetchError(err).status === 400
    );
    await assert.rejects(
      () => validatePublicHttpUrl("not a valid url"),
      (err: any) => classifyUrlFetchError(err).status === 400
    );
  });

  it("classifyUrlFetchError distinguishes SSRF (403), invalid input (400), and upstream failures (502)", () => {
    const upstream = classifyUrlFetchError(new Error("HTTP 503 Service Unavailable from upstream"));
    assert.equal(upstream.status, 502);
    const timeoutErr = Object.assign(new Error("Aborted"), { name: "AbortError" });
    assert.equal(classifyUrlFetchError(timeoutErr).status, 502);
  });
});

describe("WebSocket Origin Guard & MCP Gateway Per-UID Isolation", () => {
  it("isAllowedWebSocketOrigin blocks third-party CSWSH origins and accepts same-host or forwarded-host origins", () => {
    assert.equal(isAllowedWebSocketOrigin(undefined, "localhost:3000"), true);
    assert.equal(isAllowedWebSocketOrigin("http://localhost:3000", "localhost:3000"), true);
    assert.equal(isAllowedWebSocketOrigin("http://127.0.0.1:3000", "localhost:3000"), true);
    assert.equal(
      isAllowedWebSocketOrigin(
        "https://ais-dev-example.asia-southeast1.run.app",
        "localhost:8080",
        "ais-dev-example.asia-southeast1.run.app"
      ),
      true
    );
    assert.equal(isAllowedWebSocketOrigin("https://evil.example", "localhost:3000"), false);
    assert.equal(isAllowedWebSocketOrigin("http://localhost:4000", "localhost:3000"), false);
    assert.equal(isAllowedWebSocketOrigin("javascript:alert(1)", "localhost:3000"), false);
    assert.equal(isAllowedWebSocketOrigin("not-a-url", "localhost:3000"), false);
  });

  it("SarvagyaMcpGateway blocks anonymous access to stateful tools and user-scoped resources", async () => {
    await assert.rejects(
      () => mcpGateway.readResource("mcp://tickets/availability-matrix"),
      /Authentication required/
    );
    await assert.rejects(
      () => mcpGateway.readResource("mcp://games/live-stream-feed"),
      /Authentication required/
    );
    await assert.rejects(
      () => mcpGateway.callTool("rpa_ticket_booking_bot", { destination: "AGC", travelDate: "2026-12-01" }),
      /Authentication required/
    );

    const hwResource = await mcpGateway.readResource("sarvagyai://system/hardware-os");
    assert.equal(hwResource.contents.telemetrySource, "HOST_OS_RUNTIME");
  });

  it("SarvagyaMcpGateway isolates stateful MCP bookings strictly per authenticated UID", async () => {
    const uidA = `test-mcp-user-a-${Date.now()}`;
    const uidB = `test-mcp-user-b-${Date.now()}`;
    try {
      const bookingRes = await mcpGateway.callTool(
        "rpa_ticket_booking_bot",
        { provider: "IRCTC_RAILWAYS", destination: "Mumbai", travelDate: "2026-12-10" },
        uidA
      );
      const createdId = bookingRes.content?.[1]?.data?.bookingId;
      assert.ok(createdId);

      const userASessions = await mcpGateway.readResource("mcp://tickets/availability-matrix", uidA);
      const userBSessions = await mcpGateway.readResource("mcp://tickets/availability-matrix", uidB);
      assert.ok(userASessions.contents.bookingSessions.some((b: any) => b.bookingId === createdId));
      assert.equal(userBSessions.contents.bookingSessions.some((b: any) => b.bookingId === createdId), false);
    } finally {
      fs.rmSync(path.resolve("data", "users", uidA), { recursive: true, force: true });
      fs.rmSync(path.resolve("data", "users", uidB), { recursive: true, force: true });
    }
  });
});


