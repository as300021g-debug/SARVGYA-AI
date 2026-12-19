import test from "node:test";
import assert from "node:assert/strict";
import {
  ACCENT_PRESETS,
  formatNavbarDateTime,
  normalizeAccentColor,
  normalizeThemePreference,
  normalizeVoiceLocale,
  requiresConfirmationPreview,
  resolveEffectiveTheme,
} from "./themeUtils";

test("resolveEffectiveTheme maps light, dark, and system preferences accurately", () => {
  assert.equal(resolveEffectiveTheme("light", true), "light");
  assert.equal(resolveEffectiveTheme("dark", false), "dark");
  assert.equal(resolveEffectiveTheme("system", true), "dark");
  assert.equal(resolveEffectiveTheme("system", false), "light");
});

test("normalizers fall back safely on unknown input", () => {
  assert.equal(normalizeThemePreference("invalid"), "dark");
  assert.equal(normalizeThemePreference("system"), "system");
  assert.equal(normalizeAccentColor("violet"), "cyan");
  assert.equal(normalizeAccentColor("emerald"), "emerald");
  assert.equal(normalizeVoiceLocale("hi-IN"), "hi-IN");
  assert.equal(normalizeVoiceLocale("fr-FR"), "en-US");
  assert.equal(ACCENT_PRESETS.length, 5);
});

test("formatNavbarDateTime formats localized date and time cleanly", () => {
  const sample = new Date("2026-11-24T14:32:00.000Z");
  const formatted = formatNavbarDateTime(sample, "en-US");
  assert.ok(formatted.includes("•"));
  assert.ok(/\d{2}:\d{2}/.test(formatted));
});

test("requiresConfirmationPreview flags sensitive actions and allows benign toggles", () => {
  assert.equal(requiresConfirmationPreview("smart_lock"), true);
  assert.equal(requiresConfirmationPreview("security_mode"), true);
  assert.equal(requiresConfirmationPreview("webhook_dispatch"), true);
  assert.equal(requiresConfirmationPreview("routine_security"), true);
  assert.equal(requiresConfirmationPreview("device_control"), false);
});
