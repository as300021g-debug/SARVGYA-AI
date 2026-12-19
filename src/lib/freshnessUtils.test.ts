import test from "node:test";
import assert from "node:assert/strict";
import {
  deriveFreshnessStatus,
  formatFreshnessTimestamp,
  getFreshnessBadgeClasses,
  getFreshnessActionLabel,
} from "./freshnessUtils";

test("deriveFreshnessStatus prioritizes CONNECTING and ERROR states honestly", () => {
  assert.equal(deriveFreshnessStatus({ isLoading: true, lastRetrievedAt: null }), "CONNECTING");
  assert.equal(deriveFreshnessStatus({ hasError: true, isLive: true, lastRetrievedAt: Date.now() }), "ERROR");
  assert.equal(deriveFreshnessStatus({ isLoading: false, lastRetrievedAt: null }), "DISCONNECTED");
});

test("deriveFreshnessStatus distinguishes LIVE, DELAYED, CALCULATED_ESTIMATE, CONFIGURATION_REQUIRED, CACHED, and STALE", () => {
  const now = 1_700_000_000_000;
  assert.equal(
    deriveFreshnessStatus({ isLive: true, lastRetrievedAt: now - 5_000, nowMs: now }),
    "LIVE"
  );
  assert.equal(
    deriveFreshnessStatus({ isLive: false, isEstimated: true, lastRetrievedAt: now - 5_000, nowMs: now }),
    "DELAYED"
  );
  assert.equal(
    deriveFreshnessStatus({ isLive: false, isCalculatedEstimate: true, lastRetrievedAt: now - 5_000, nowMs: now }),
    "CALCULATED_ESTIMATE"
  );
  assert.equal(
    deriveFreshnessStatus({ isConfigurationRequired: true, lastRetrievedAt: now - 5_000, nowMs: now }),
    "CONFIGURATION_REQUIRED"
  );
  assert.equal(
    deriveFreshnessStatus({ isLive: true, lastRetrievedAt: now - 150_000, nowMs: now }),
    "DELAYED"
  );
  assert.equal(
    deriveFreshnessStatus({ isCached: true, lastRetrievedAt: now - 30_000, nowMs: now }),
    "CACHED"
  );
  assert.equal(
    deriveFreshnessStatus({ isLive: true, lastRetrievedAt: now - 700_000, nowMs: now }),
    "STALE"
  );
});

test("formatFreshnessTimestamp handles empty, numeric, and ISO timestamps", () => {
  assert.equal(formatFreshnessTimestamp(null), "Never retrieved");
  assert.equal(formatFreshnessTimestamp(""), "Never retrieved");
  const formatted = formatFreshnessTimestamp("2026-11-21T08:00:00.000Z");
  assert.ok(formatted.length > 0 && formatted !== "Never retrieved");
});

test("getFreshnessBadgeClasses returns distinct palette per status", () => {
  assert.match(getFreshnessBadgeClasses("LIVE"), /emerald/);
  assert.match(getFreshnessBadgeClasses("CALCULATED_ESTIMATE"), /indigo/);
  assert.match(getFreshnessBadgeClasses("CONFIGURATION_REQUIRED"), /amber/);
  assert.match(getFreshnessBadgeClasses("ERROR"), /rose/);
  assert.match(getFreshnessBadgeClasses("DISCONNECTED"), /slate/);
});

test("getFreshnessActionLabel uses Refresh for healthy/active states and Retry only on failure", () => {
  assert.equal(getFreshnessActionLabel("LIVE", false), "Refresh");
  assert.equal(getFreshnessActionLabel("CACHED", false), "Refresh");
  assert.equal(getFreshnessActionLabel("CONNECTING", false), "Refresh");
  assert.equal(getFreshnessActionLabel("ERROR", false), "Retry");
  assert.equal(getFreshnessActionLabel("DISCONNECTED", false), "Retry");
  assert.equal(getFreshnessActionLabel("LIVE", true), "Refreshing...");
});
