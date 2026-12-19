import test from "node:test";
import assert from "node:assert/strict";
import type { Request, Response } from "express";
import {
  createRateLimiter,
  escapeHtml,
  isAllowedWebSocketOrigin,
  pickAllowedFields,
  securityHeadersMiddleware,
  validateSandboxCode,
} from "./security.ts";

function createMockReqRes(overrides: { ip?: string; path?: string } = {}) {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = undefined;

  const req = {
    ip: overrides.ip ?? "203.0.113.10",
    path: overrides.path ?? "/api/image-gen",
    socket: { remoteAddress: overrides.ip ?? "203.0.113.10" },
  } as unknown as Request;

  const res = {
    setHeader(name: string, value: string) {
      headers[name] = String(value);
      return this;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;

  return {
    req,
    res,
    getStatus: () => statusCode,
    getBody: () => body,
    headers,
  };
}

test("createRateLimiter enforces per-IP limits, headers, skipPaths, and 429 retry metadata", () => {
  const limiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 2,
    keyPrefix: "ai-heavy-test",
    skipPaths: ["/health"],
  });

  // 1st allowed
  const r1 = createMockReqRes({ ip: "198.51.100.1" });
  let nextCalled = 0;
  limiter(r1.req, r1.res, () => {
    nextCalled += 1;
  });
  assert.equal(nextCalled, 1);
  assert.equal(r1.headers["X-RateLimit-Limit"], "2");
  assert.equal(r1.headers["X-RateLimit-Remaining"], "1");

  // 2nd allowed
  const r2 = createMockReqRes({ ip: "198.51.100.1" });
  limiter(r2.req, r2.res, () => {
    nextCalled += 1;
  });
  assert.equal(nextCalled, 2);
  assert.equal(r2.headers["X-RateLimit-Remaining"], "0");

  // 3rd blocked with 429 + Retry-After
  const r3 = createMockReqRes({ ip: "198.51.100.1" });
  limiter(r3.req, r3.res, () => {
    nextCalled += 1;
  });
  assert.equal(nextCalled, 2);
  assert.equal(r3.getStatus(), 429);
  assert.ok(Number(r3.headers["Retry-After"]) >= 1);
  assert.equal((r3.getBody() as { success: boolean }).success, false);

  // Separate IP remains unaffected
  const otherIp = createMockReqRes({ ip: "198.51.100.2" });
  limiter(otherIp.req, otherIp.res, () => {
    nextCalled += 1;
  });
  assert.equal(nextCalled, 3);
  assert.equal(otherIp.headers["X-RateLimit-Remaining"], "1");

  // skipPaths bypasses limiter
  const health = createMockReqRes({ ip: "198.51.100.1", path: "/health" });
  limiter(health.req, health.res, () => {
    nextCalled += 1;
  });
  assert.equal(nextCalled, 4);
});

test("securityHeadersMiddleware sets baseline defense-in-depth HTTP headers", () => {
  const { req, res, headers } = createMockReqRes();
  let passed = false;
  securityHeadersMiddleware(req, res, () => {
    passed = true;
  });
  assert.equal(passed, true);
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.equal(headers["X-Frame-Options"], "SAMEORIGIN");
  assert.equal(headers["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.ok(headers["Permissions-Policy"].includes("microphone=(self)"));
});

test("pickAllowedFields strips prototype pollution keys and unallowlisted fields", () => {
  const malicious = JSON.parse('{"name":"Aryan","__proto__":{"polluted":true},"role":"admin","theme":"dark"}');
  const picked = pickAllowedFields<{ name: string; theme: string }>(malicious, ["name", "theme"]);
  assert.deepEqual(picked, { name: "Aryan", theme: "dark" });
  assert.equal(Object.prototype.hasOwnProperty.call(picked, "__proto__"), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test("escapeHtml neutralizes HTML injection characters", () => {
  assert.equal(escapeHtml(`<script>alert("x") & 'y'</script>`), "&lt;script&gt;alert(&quot;x&quot;) &amp; &#39;y&#39;&lt;/script&gt;");
});

test("validateSandboxCode blocks unsafe modules/env access and permits clean scripts", () => {
  assert.equal(validateSandboxCode("import os\nprint(os.environ)", "python").allowed, false);
  assert.equal(validateSandboxCode("console.log(process.env.GEMINI_API_KEY)", "javascript").allowed, false);
  assert.equal(validateSandboxCode("print(sum([1, 2, 3]))", "python").allowed, true);
  assert.equal(validateSandboxCode("const total = [2, 4, 6].reduce((a, b) => a + b, 0); console.log(total);", "javascript").allowed, true);
});

test("isAllowedWebSocketOrigin validates same-origin, forwarded-host, and blocks CSWSH", () => {
  assert.equal(
    isAllowedWebSocketOrigin(
      "https://ais-dev.asia-southeast1.run.app",
      "localhost:3000",
      "ais-dev.asia-southeast1.run.app"
    ),
    true
  );
  assert.equal(isAllowedWebSocketOrigin("http://localhost:3000", "127.0.0.1:3000"), true);
  assert.equal(isAllowedWebSocketOrigin("https://evil.example.com", "sarvagya.ai"), false);
});
