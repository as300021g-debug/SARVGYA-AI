import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PRIVACY_PREFERENCES,
  PLATFORM_CAPABILITY_MATRIX,
  PLATFORM_COLUMNS,
  PRIVACY_DOMAIN_SPECS,
  normalizePrivacyPreferences,
  summarizePlatformMatrix,
} from "./privacyAndPlatformMatrix";

test("PRIVACY_DOMAIN_SPECS covers all 7 required domains", () => {
  assert.equal(PRIVACY_DOMAIN_SPECS.length, 7);
  const normalized = normalizePrivacyPreferences({
    microphone: false,
    search_history: false,
    bogus: "ignored",
  });
  assert.equal(normalized.microphone, false);
  assert.equal(normalized.search_history, false);
  assert.equal(normalized.camera, DEFAULT_PRIVACY_PREFERENCES.camera);
});

test("PLATFORM_CAPABILITY_MATRIX lists all 5 platforms with honest support classification", () => {
  assert.equal(PLATFORM_COLUMNS.length, 5);
  const summary = summarizePlatformMatrix(PLATFORM_CAPABILITY_MATRIX);
  assert.ok(summary.totalCapabilities >= 7);
  assert.ok(summary.liveWebCount >= 2);
  assert.ok(summary.unavailableNativeCount >= 2);
});
