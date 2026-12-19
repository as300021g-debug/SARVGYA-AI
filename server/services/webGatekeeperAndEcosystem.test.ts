import test from "node:test";
import assert from "node:assert/strict";
import {
  extractSearchSuggestionChips,
  extractGroundingPayload,
  hasVerifiedWebGroundingProof,
  evaluateStrictWebGatekeeper,
} from "./liveResearchHelpers.ts";
import { ApiUsageMetricsTracker } from "./apiUsageMetrics.ts";
import { validateGcsBucketName } from "./gcsService.ts";
import { mergeClientSessionIntoMonitorSnapshot } from "../../src/lib/connectivityHelpers.ts";

test("extractSearchSuggestionChips safely extracts https anchors and blocks XSS/javascript links", () => {
  const html = `
    <div class="container">
      <a class="chip" href="https://www.google.com/search?q=Gemini+API+%26+Search"><b>Gemini API</b> &amp; Search</a>
      <a class="chip" href="javascript:alert(1)">Evil XSS</a>
      <a class="chip" href="https://www.google.com/search?q=Gemini+API+%26+Search">Duplicate Link</a>
      <a class="chip" href="https://ai.google.dev/gemini-api/docs">Docs &apos;Reference&apos;</a>
    </div>
  `;

  const chips = extractSearchSuggestionChips(html);
  assert.equal(chips.length, 2);
  assert.deepEqual(chips[0], {
    label: "Gemini API & Search",
    url: "https://www.google.com/search?q=Gemini+API+%26+Search",
  });
  assert.deepEqual(chips[1], {
    label: "Docs 'Reference'",
    url: "https://ai.google.dev/gemini-api/docs",
  });
});

test("extractGroundingPayload captures searchEntryPoint chips, webSearchQueries, chunks, and urlContext", () => {
  const payload = extractGroundingPayload({
    candidates: [
      {
        groundingMetadata: {
          webSearchQueries: ["latest gemini search grounding docs", ""],
          searchEntryPoint: {
            renderedContent: `<a href="https://google.com/search?q=gemini">Google Search: <span>Gemini</span></a>`,
          },
          groundingChunks: [
            { web: { title: "Google AI Docs", uri: "https://ai.google.dev/gemini-api/docs" } },
          ],
        },
        urlContextMetadata: {
          urlMetadata: [
            { retrievedUrl: "https://ai.google.dev/gemini-api/docs/url-context", urlRetrievalStatus: "URL_RETRIEVAL_STATUS_SUCCESS" },
          ],
        },
      },
    ],
  });

  assert.deepEqual(payload.webSearchQueries, ["latest gemini search grounding docs"]);
  assert.equal(payload.searchSuggestions.length, 1);
  assert.equal(payload.searchSuggestions[0].label, "Google Search: Gemini");
  assert.equal(payload.sources.length, 2);
  assert.equal(payload.urlContextStatuses[0].status, "URL_RETRIEVAL_STATUS_SUCCESS");
  assert.equal(payload.sources[1].sourceOrigin, "url_context");
  assert.equal(payload.sources[1].retrievalStatus, "URL_RETRIEVAL_STATUS_SUCCESS");
});

test("evaluateStrictWebGatekeeper fails closed when ungrounded in strictWebOnly mode and passes when proof exists", () => {
  const emptyProof = { sources: [], webSearchQueries: [], urlContextStatuses: [] };
  assert.equal(hasVerifiedWebGroundingProof(emptyProof), false);

  const blocked = evaluateStrictWebGatekeeper(emptyProof, true);
  assert.equal(blocked.passed, false);

  const bypassed = evaluateStrictWebGatekeeper(emptyProof, false);
  assert.equal(bypassed.passed, true);

  const failedUrlOnly = evaluateStrictWebGatekeeper(
    {
      sources: [
        { url: "https://example.com/404", retrievalStatus: "URL_RETRIEVAL_STATUS_ERROR" },
      ],
      urlContextStatuses: [
        { retrievedUrl: "https://example.com/404", status: "URL_RETRIEVAL_STATUS_FAILED" },
      ],
    },
    true
  );
  assert.equal(failedUrlOnly.passed, false);

  const validViaQuery = evaluateStrictWebGatekeeper(
    { webSearchQueries: ["isro gaganyaan latest status"] },
    true
  );
  assert.equal(validViaQuery.passed, true);
  assert.equal(validViaQuery.queryCount, 1);

  const validViaSource = evaluateStrictWebGatekeeper(
    { sources: [{ uri: "https://ai.google.dev/gemini-api/docs" }] },
    true
  );
  assert.equal(validViaSource.passed, true);
  assert.equal(validViaSource.sourceCount, 1);
});

test("ApiUsageMetricsTracker accurately tracks requests, successes, 429 rate limits, and latency", () => {
  const tracker = new ApiUsageMetricsTracker();
  tracker.recordCall({ serviceId: "google_gemini_api", ok: true, latencyMs: 120 });
  tracker.recordCall({
    serviceId: "google_gemini_api",
    ok: false,
    latencyMs: 60,
    statusCode: 429,
    error: "RESOURCE_EXHAUSTED: quota limit",
  });
  tracker.recordCall({ serviceId: "google_cloud_storage", ok: true, latencyMs: 90 });

  const gemini = tracker.getServiceMetrics("google_gemini_api");
  assert.equal(gemini.requests, 2);
  assert.equal(gemini.successes, 1);
  assert.equal(gemini.errors, 1);
  assert.equal(gemini.rateLimits, 1);
  assert.equal(gemini.avgLatencyMs, 90);
  assert.ok(gemini.lastSuccessAt);
  assert.ok(gemini.lastErrorAt);

  const summary = tracker.getSummary();
  assert.equal(summary.totalRequests, 3);
  assert.equal(summary.totalSuccesses, 2);
  assert.equal(summary.totalErrors, 1);
  assert.equal(summary.totalRateLimits, 1);
  assert.equal(summary.trackedServices, 2);
});

test("validateGcsBucketName enforces strict Google Cloud Storage bucket naming & blocks traversal", () => {
  assert.deepEqual(validateGcsBucketName("gcp-public-data-landsat"), {
    valid: true,
    bucket: "gcp-public-data-landsat",
  });
  assert.deepEqual(validateGcsBucketName("gs://my_bucket.01/folder/file.txt"), {
    valid: true,
    bucket: "my_bucket.01",
  });
  assert.equal(validateGcsBucketName("").valid, false);
  assert.equal(validateGcsBucketName("../secret-bucket").valid, false);
  assert.equal(validateGcsBucketName("UPPERCASE-BUCKET").valid, false);
  assert.equal(validateGcsBucketName("a").valid, false);
});

test("mergeClientSessionIntoMonitorSnapshot overlays Google Workspace sub-services when OAuth token is active", () => {
  const baseSnapshot: Record<string, any> = {
    summary: { total: 6 },
    sections: {
      applicationInfrastructure: [],
      googleInfrastructure: [
        { id: "google_firebase_auth", state: "UNAVAILABLE", verifiedLive: false },
        { id: "google_workspace_oauth", state: "CONFIGURATION_REQUIRED", verifiedLive: false },
        { id: "google_drive_api", state: "CONFIGURATION_REQUIRED", verifiedLive: false },
        { id: "google_gmail_api", state: "CONFIGURATION_REQUIRED", verifiedLive: false },
        { id: "google_calendar_api", state: "CONFIGURATION_REQUIRED", verifiedLive: false },
        { id: "google_sheets_api", state: "CONFIGURATION_REQUIRED", verifiedLive: false },
      ],
      aiProviders: [],
      worldDataProviders: [],
    },
  };

  const unauthMerged = mergeClientSessionIntoMonitorSnapshot(baseSnapshot, {
    userEmail: null,
    hasWorkspaceToken: false,
  });
  assert.equal(unauthMerged.summary.connectedVerified, 0);

  const authMerged = mergeClientSessionIntoMonitorSnapshot(baseSnapshot, {
    userEmail: "user@example.com",
    hasWorkspaceToken: true,
  });
  assert.equal(authMerged.summary.connectedVerified, 6);
  for (const rec of authMerged.sections.googleInfrastructure) {
    assert.equal(rec.state, "CONNECTED");
    assert.equal(rec.verifiedLive, true);
  }
});
