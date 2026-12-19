import test from "node:test";
import assert from "node:assert/strict";
import { auditHtmlTelemetry } from "./pagespeedAudit";

test("auditHtmlTelemetry computes realistic high scores for fast accessible HTTPS page", () => {
  const res = auditHtmlTelemetry({
    url: "https://example.com/",
    html: `<!doctype html><html lang="en"><head><title>Example Domain</title><meta name="description" content="Official example domain reference site."><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><h1>Example Domain</h1><img src="/logo.png" alt="Logo"></body></html>`,
    headers: {
      "content-encoding": "gzip",
      "strict-transport-security": "max-age=31536000",
    },
    ttfbMs: 85,
    totalMs: 140,
    byteLength: 1256,
    strategy: "mobile",
  });

  assert.equal(res.scores.performance! >= 90, true);
  assert.equal(res.scores.accessibility, 100);
  assert.equal(res.scores.bestPractices! >= 95, true);
  assert.equal(res.scores.seo, 100);
  assert.match(res.metrics.firstContentfulPaint, /TTFB 85 ms/);
});

test("auditHtmlTelemetry penalizes slow unencrypted page missing SEO/a11y tags", () => {
  const res = auditHtmlTelemetry({
    url: "http://slow.example.org/",
    html: `<html><body><div>No title, no lang, no meta</div><img src="a.png"></body></html>`,
    headers: {},
    ttfbMs: 1800,
    totalMs: 3100,
    byteLength: 420_000,
    strategy: "mobile",
  });

  assert.equal(res.scores.performance! < 60, true);
  assert.equal(res.scores.accessibility! <= 75, true);
  assert.equal(res.scores.seo! <= 65, true);
  assert.equal(res.scores.bestPractices! < 80, true);
});
