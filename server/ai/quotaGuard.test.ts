import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  PRIMARY_GEMINI_MODEL,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
  SECONDARY_GEMINI_MODEL,
  FAST_LIVE_FALLBACK_GEMINI_MODEL,
  LIVE_FLASH_LITE_POOL,
  WORKHORSE_MAX_COOLDOWN_MS,
  QUOTA_COOLDOWN_MS,
  TRANSIENT_COOLDOWN_MS,
  isZeroQuotaError,
  isLikelyValidApiKey,
  sanitizeOpenAIModel,
  isQuotaOrRateLimitError,
  isTimeoutOrUnavailableError,
  isPermanentModelUnavailableError,
  isNativeMapsToolAvailable,
  markNativeMapsToolUnavailable,
  clearNativeMapsToolCooldown,
  isMapsToolFallbackError,
  isNativeSearchToolAvailable,
  markNativeSearchToolUnavailable,
  clearNativeSearchToolCooldown,
  isSearchToolFallbackError,
  shouldCooldownModel,
  getCooldownDurationMs,
  getEffectiveCooldownDurationMs,
  getModelTimeoutMs,
  getNativeToolTimeoutMs,
  markModelRateLimited,
  isModelRateLimited,
  clearModelCooldown,
  resolveGeminiTargetModel,
  buildGeminiCandidateModels,
  sanitizeGenerateConfig,
  withTimeout,
} from "./quotaGuard.ts";

describe("quotaGuard error detection & cooldown behavior", () => {
  beforeEach(() => {
    clearModelCooldown(PRIMARY_GEMINI_MODEL);
    clearModelCooldown(SECONDARY_WORKHORSE_GEMINI_MODEL);
    clearModelCooldown(FAST_LIVE_FALLBACK_GEMINI_MODEL);
    clearModelCooldown(SECONDARY_GEMINI_MODEL);
    clearModelCooldown("gemini-4-carbon");
    clearNativeSearchToolCooldown();
    clearNativeMapsToolCooldown();
  });

  it("validates API keys and sanitizes OpenAI placeholder models", () => {
    assert.equal(isLikelyValidApiKey("OPENAI_API_KEY", "openai"), false);
    assert.equal(isLikelyValidApiKey("YOUR_API_KEY_HERE_123456", "openai"), false);
    assert.equal(isLikelyValidApiKey("sk-proj-validkeyexample1234567890", "openai"), true);
    assert.equal(isLikelyValidApiKey("ANTHROPIC_API_KEY", "anthropic"), false);
    assert.equal(isLikelyValidApiKey("sk-ant-validkeyexample1234567890", "anthropic"), true);

    assert.equal(sanitizeOpenAIModel(undefined), "gpt-4o");
    assert.equal(sanitizeOpenAIModel("OPENAI_MODEL"), "gpt-4o");
    assert.equal(sanitizeOpenAIModel("gpt-6-astra"), "gpt-6-astra");
    assert.equal(sanitizeOpenAIModel("gpt-4o-mini"), "gpt-4o-mini");
  });

  it("classifies 429 and quota errors as rate limit errors", () => {
    assert.equal(isQuotaOrRateLimitError(new Error("HTTP 429 Too Many Requests")), true);
    assert.equal(isQuotaOrRateLimitError(new Error("RESOURCE_EXHAUSTED")), true);
    assert.equal(isQuotaOrRateLimitError(new Error("Unknown 500 internal error")), false);
  });

  it("classifies timeouts, 403, 400, 503, forbidden, and interaction errors as unavailable", () => {
    assert.equal(isTimeoutOrUnavailableError(new Error("CALL_TIMEOUT")), true);
    assert.equal(isTimeoutOrUnavailableError(new Error("403 Forbidden: paid tier required")), true);
    assert.equal(isTimeoutOrUnavailableError(new Error("503 UNAVAILABLE")), true);
    assert.equal(isTimeoutOrUnavailableError(new Error("400 Interaction model permission denied")), true);
    assert.equal(shouldCooldownModel(new Error("PERMISSION_DENIED")), true);
    assert.equal(isPermanentModelUnavailableError(new Error("404 NOT_FOUND")), true);
  });

  it("tracks native googleSearch and googleMaps tool cooldowns independently from text models", () => {
    assert.equal(isNativeSearchToolAvailable(), true);
    assert.equal(isSearchToolFallbackError(new Error("429 RESOURCE_EXHAUSTED")), true);
    markNativeSearchToolUnavailable(60_000);
    assert.equal(isNativeSearchToolAvailable(), false);
    clearNativeSearchToolCooldown();
    assert.equal(isNativeSearchToolAvailable(), true);

    assert.equal(isNativeMapsToolAvailable(), true);
    assert.equal(isMapsToolFallbackError(new Error("429 RESOURCE_EXHAUSTED")), true);
    markNativeMapsToolUnavailable(60_000);
    assert.equal(isNativeMapsToolAvailable(), false);
    clearNativeMapsToolCooldown();
    assert.equal(isNativeMapsToolAvailable(), true);
  });

  it("caps primary workhorse cooldown and gives all live models realistic timeouts", () => {
    assert.equal(getCooldownDurationMs(new Error("429"), PRIMARY_GEMINI_MODEL), WORKHORSE_MAX_COOLDOWN_MS);
    assert.equal(getCooldownDurationMs(new Error("429"), SECONDARY_WORKHORSE_GEMINI_MODEL), WORKHORSE_MAX_COOLDOWN_MS);
    assert.equal(getCooldownDurationMs(new Error("429"), "gemini-4-carbon"), QUOTA_COOLDOWN_MS);
    assert.equal(getCooldownDurationMs(new Error("403"), "gemini-4-carbon"), TRANSIENT_COOLDOWN_MS);

    assert.equal(getEffectiveCooldownDurationMs(new Error("404 NOT_FOUND"), SECONDARY_GEMINI_MODEL), QUOTA_COOLDOWN_MS);
    assert.equal(getEffectiveCooldownDurationMs(new Error("403 Forbidden"), PRIMARY_GEMINI_MODEL), WORKHORSE_MAX_COOLDOWN_MS);
    assert.equal(getEffectiveCooldownDurationMs(new Error("CALL_TIMEOUT"), SECONDARY_GEMINI_MODEL), TRANSIENT_COOLDOWN_MS);

    assert.equal(getModelTimeoutMs(PRIMARY_GEMINI_MODEL) >= 15_000, true);
    assert.equal(getModelTimeoutMs(FAST_LIVE_FALLBACK_GEMINI_MODEL, 8_000) >= 18_000, true);
    assert.equal(getModelTimeoutMs(SECONDARY_GEMINI_MODEL, 20_000) >= 18_000, true);
    assert.equal(getNativeToolTimeoutMs(PRIMARY_GEMINI_MODEL) >= 8_000 && getNativeToolTimeoutMs(PRIMARY_GEMINI_MODEL) <= 12_000, true);
    assert.equal(getNativeToolTimeoutMs(PRIMARY_GEMINI_MODEL) < getModelTimeoutMs(PRIMARY_GEMINI_MODEL), true);
    assert.equal(isSearchToolFallbackError(new Error("SEARCH_TIMEOUT")), true);
    assert.equal(isSearchToolFallbackError(new Error("CALL_TIMEOUT")), true);

    markModelRateLimited("gemini-4-carbon", 60_000);
    assert.equal(isModelRateLimited("gemini-4-carbon"), true);
    clearModelCooldown("gemini-4-carbon");
    assert.equal(isModelRateLimited("gemini-4-carbon"), false);

    assert.equal(isZeroQuotaError(new Error("Quota exceeded, limit: 0")), true);
    for (const liteModel of LIVE_FLASH_LITE_POOL) {
      assert.equal(getEffectiveCooldownDurationMs(new Error("429 Too Many Requests"), liteModel), WORKHORSE_MAX_COOLDOWN_MS);
      assert.equal(getEffectiveCooldownDurationMs(new Error("429 limit: 0"), liteModel), QUOTA_COOLDOWN_MS);
    }
    assert.equal(getEffectiveCooldownDurationMs(new Error("429 limit: 0"), PRIMARY_GEMINI_MODEL), QUOTA_COOLDOWN_MS);
  });

  it("rejects with label when withTimeout expires", async () => {
    await assert.rejects(
      () => withTimeout(new Promise((resolve) => setTimeout(() => resolve("late"), 200)), 15, "UNIT_TIMEOUT"),
      /UNIT_TIMEOUT/
    );
  });
});

describe("resolveGeminiTargetModel & sanitizeGenerateConfig", () => {
  it("resolves verified Gemini workhorse models and rejects unverified IDs unless allowFallback is true", () => {
    assert.equal(resolveGeminiTargetModel(undefined), PRIMARY_GEMINI_MODEL);
    assert.equal(resolveGeminiTargetModel("auto"), PRIMARY_GEMINI_MODEL);
    assert.equal(resolveGeminiTargetModel(PRIMARY_GEMINI_MODEL), PRIMARY_GEMINI_MODEL);
    assert.equal(resolveGeminiTargetModel(SECONDARY_GEMINI_MODEL), SECONDARY_GEMINI_MODEL);
    assert.equal(resolveGeminiTargetModel(`${SECONDARY_GEMINI_MODEL} (High Thinking)`), SECONDARY_GEMINI_MODEL);
    assert.equal(resolveGeminiTargetModel(SECONDARY_WORKHORSE_GEMINI_MODEL), SECONDARY_WORKHORSE_GEMINI_MODEL);
    assert.equal(resolveGeminiTargetModel(FAST_LIVE_FALLBACK_GEMINI_MODEL), FAST_LIVE_FALLBACK_GEMINI_MODEL);
    assert.throws(() => resolveGeminiTargetModel("gemini-99-nonexistent"), { code: "UNVERIFIED_MODEL" });
    assert.equal(resolveGeminiTargetModel("gemini-99-nonexistent", { allowFallback: true }), PRIMARY_GEMINI_MODEL);
  });

  it("builds candidate fallback chain prioritizing fast verified live workhorses", () => {
    assert.deepEqual(buildGeminiCandidateModels("auto"), [
      PRIMARY_GEMINI_MODEL,
      SECONDARY_WORKHORSE_GEMINI_MODEL,
      FAST_LIVE_FALLBACK_GEMINI_MODEL,
      SECONDARY_GEMINI_MODEL,
    ]);
    assert.deepEqual(buildGeminiCandidateModels(SECONDARY_GEMINI_MODEL), [
      SECONDARY_GEMINI_MODEL,
      PRIMARY_GEMINI_MODEL,
      SECONDARY_WORKHORSE_GEMINI_MODEL,
      FAST_LIVE_FALLBACK_GEMINI_MODEL,
    ]);
    assert.deepEqual(
      buildGeminiCandidateModels(SECONDARY_WORKHORSE_GEMINI_MODEL, { allowFallback: false }),
      [SECONDARY_WORKHORSE_GEMINI_MODEL]
    );
    assert.throws(() => buildGeminiCandidateModels("gemini-99-nonexistent", { allowFallback: false }), {
      code: "UNVERIFIED_MODEL",
    });
  });

  it("strips unsupported sampling params and normalizes thinking levels on Gemini models", () => {
    const proCfg = sanitizeGenerateConfig(SECONDARY_GEMINI_MODEL, {
      temperature: 0.7,
      topP: 0.9,
      thinkingConfig: { thinkingLevel: "MINIMAL", thinkingBudget: 512 },
      systemInstruction: "Be precise",
    });

    assert.equal(proCfg?.temperature, 0.7);
    assert.deepEqual(proCfg?.thinkingConfig, { thinkingLevel: "LOW", thinkingBudget: 512 });
    assert.equal(proCfg?.systemInstruction, "Be precise");

    const flashCfg = sanitizeGenerateConfig(SECONDARY_WORKHORSE_GEMINI_MODEL, {
      thinkingConfig: { thinkingLevel: "MINIMAL" },
    });
    assert.deepEqual(flashCfg?.thinkingConfig, { thinkingLevel: "LOW" });
  });

  it("preserves search tools and sanitizes thinking levels on flash-lite models", () => {
    const cfg = sanitizeGenerateConfig("gemini-flash-lite-latest", {
      thinkingConfig: { thinkingLevel: "HIGH" },
      tools: [{ googleSearch: {} }, { functionDeclarations: [] }],
      temperature: 0.4,
    });

    assert.equal(cfg?.thinkingConfig, undefined);
    assert.equal(cfg?.tools?.length, 2);
    assert.equal(cfg?.temperature, 0.4);
  });

  it("strips unsupported sampling params and thinkingBudget on gemini-4-hydrogen while preserving XHIGH", () => {
    const hydrogenCfg = sanitizeGenerateConfig("gemini-4-hydrogen", {
      thinkingConfig: { thinkingLevel: "XHIGH", thinkingBudget: 4096 },
      temperature: 0.6,
      topP: 0.9,
      topK: 40,
      candidateCount: 1,
      tools: [{ googleSearch: {} }],
    });

    assert.equal(hydrogenCfg?.temperature, undefined);
    assert.equal(hydrogenCfg?.topP, undefined);
    assert.equal(hydrogenCfg?.topK, undefined);
    assert.equal(hydrogenCfg?.candidateCount, undefined);
    assert.deepEqual(hydrogenCfg?.thinkingConfig, { thinkingLevel: "XHIGH" });
    assert.equal(hydrogenCfg?.tools?.length, 1);

    const minimalClamped = sanitizeGenerateConfig("gemini-4-hydrogen", {
      thinkingConfig: { thinkingLevel: "MINIMAL" },
    });
    assert.deepEqual(minimalClamped?.thinkingConfig, { thinkingLevel: "LOW" });
  });
});
