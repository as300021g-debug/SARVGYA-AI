import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  buildImageGenerationConfig,
  clearModelCooldown,
  clearNativeSearchToolCooldown,
  extractErrorHttpStatus,
  extractGeneratedImagePart,
  formatFriendlyGeminiError,
  getCooldownReason,
  isModelRateLimited,
  isNativeSearchToolAvailable,
  markModelRateLimited,
  markNativeSearchToolUnavailable,
  sanitizeImageAspectRatio,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
} from "./quotaGuard.ts";
import { shouldFetchLiveContextForUtility } from "../services/liveWebGrounding.ts";

describe("media config, error propagation, and utility web gating", () => {
  beforeEach(() => {
    clearModelCooldown("gemini-nano-banana-2.1");
    clearModelCooldown("gemini-nano-banana-3");
    clearModelCooldown(SECONDARY_WORKHORSE_GEMINI_MODEL);
    clearNativeSearchToolCooldown();
  });

  it("supports all Studio aspect ratios including 21:9, 3:2, and 2:3", () => {
    assert.equal(sanitizeImageAspectRatio("21:9"), "21:9");
    assert.equal(sanitizeImageAspectRatio("3:2"), "3:2");
    assert.equal(sanitizeImageAspectRatio("2:3"), "2:3");
    assert.equal(sanitizeImageAspectRatio("16:9"), "16:9");
    assert.equal(sanitizeImageAspectRatio("invalid"), "1:1");
  });

  it("applies imageSize only for Pro / Nano Banana 3 models and omits it for flash image models", () => {
    const proCfg = buildImageGenerationConfig("gemini-nano-banana-3", "21:9", "4K");
    assert.deepEqual(proCfg, {
      responseModalities: ["IMAGE", "TEXT"],
      imageConfig: { aspectRatio: "21:9", imageSize: "4K" },
    });

    const proImagePreviewCfg = buildImageGenerationConfig("gemini-3-pro-image-preview", "3:2", "2K");
    assert.deepEqual(proImagePreviewCfg, {
      responseModalities: ["IMAGE", "TEXT"],
      imageConfig: { aspectRatio: "3:2", imageSize: "2K" },
    });

    const nb21Cfg = buildImageGenerationConfig("gemini-nano-banana-2.1", "16:9", "2K");
    assert.deepEqual(nb21Cfg, {
      responseModalities: ["IMAGE", "TEXT"],
      imageConfig: { aspectRatio: "16:9" },
    });

    const flashCfg = buildImageGenerationConfig("gemini-2.5-flash-image", "2:3", "4K");
    assert.deepEqual(flashCfg, {
      responseModalities: ["IMAGE", "TEXT"],
      imageConfig: { aspectRatio: "2:3" },
    });
  });

  it("skips thought image parts and extracts the real generated image part", () => {
    const response = {
      candidates: [
        {
          content: {
            parts: [
              { thought: true, inlineData: { data: "THOUGHT_IMG", mimeType: "image/png" } },
              { text: "Draft caption" },
              { inlineData: { data: "REAL_IMG_BASE64", mimeType: "image/jpeg" } },
            ],
          },
        },
      ],
    };

    assert.deepEqual(extractGeneratedImagePart(response), {
      base64: "REAL_IMG_BASE64",
      mimeType: "image/jpeg",
    });

    const thoughtOnly = {
      candidates: [
        {
          content: {
            parts: [{ thought: true, inlineData: { data: "THOUGHT_ONLY", mimeType: "image/png" } }],
          },
        },
      ],
    };
    assert.equal(extractGeneratedImagePart(thoughtOnly), null);
  });

  it("preserves HTTP 429 and error reason across cooldown windows and clears cleanly", () => {
    const err = Object.assign(new Error("429 RESOURCE_EXHAUSTED: limit 0"), { status: 429 });
    assert.equal(extractErrorHttpStatus(err, 503), 429);

    markModelRateLimited("gemini-nano-banana-2.1", 60_000, err);
    assert.equal(isModelRateLimited("gemini-nano-banana-2.1"), true);
    assert.deepEqual(getCooldownReason("gemini-nano-banana-2.1"), {
      message: "429 RESOURCE_EXHAUSTED: limit 0",
      status: 429,
    });

    clearModelCooldown("gemini-nano-banana-2.1");
    assert.equal(getCooldownReason("gemini-nano-banana-2.1"), null);
  });

  it("keeps text workhorse models healthy when native googleSearch hits Free-Tier 429", () => {
    markNativeSearchToolUnavailable(60_000);
    assert.equal(isNativeSearchToolAvailable(), false);
    assert.equal(isModelRateLimited(SECONDARY_WORKHORSE_GEMINI_MODEL), false);
  });

  it("gates utility live web enrichment strictly to URLs, live/news/finance intent, or explicit enableSearch", () => {
    assert.equal(shouldFetchLiveContextForUtility("Invoice #1042 Total $500 due Friday"), false);
    assert.equal(shouldFetchLiveContextForUtility("Calculate integral of x^2 + 3x"), false);
    assert.equal(shouldFetchLiveContextForUtility("Fix TypeScript null check in parser"), false);

    assert.equal(shouldFetchLiveContextForUtility("Extract company stats from https://example.com/report"), true);
    assert.equal(shouldFetchLiveContextForUtility("Latest 2026 AI chips news summary"), true);
    assert.equal(shouldFetchLiveContextForUtility("NVDA stock price and earnings"), true);
    assert.equal(shouldFetchLiveContextForUtility("Invoice #1042", true), true);
    assert.equal(shouldFetchLiveContextForUtility("Latest 2026 AI news", false), false);
  });

  it("unwraps raw JSON SDK 429 quota errors into concise human-readable messages", () => {
    const nestedJson = JSON.stringify({
      error: {
        message: JSON.stringify({
          error: {
            code: 429,
            message:
              "You exceeded your current quota, please check your plan.\n* Quota exceeded for metric: x, limit: 0, model: gemini-nano-banana-3",
          },
        }),
      },
    });
    const friendly = formatFriendlyGeminiError(new Error(nestedJson));
    assert.equal(friendly.startsWith("{"), false);
    assert.match(friendly, /gemini-nano-banana-3/);
    assert.match(friendly, /HTTP 429/);
  });

  it("strips thinkingConfig on gemini-flash-lite-latest while preserving MINIMAL on gemini-3.5-flash", async () => {
    const { sanitizeGenerateConfig } = await import("./quotaGuard.ts");
    const liteCfg = sanitizeGenerateConfig("gemini-flash-lite-latest", {
      thinkingConfig: { thinkingLevel: "MINIMAL" },
      temperature: 0.4,
    });
    assert.equal(liteCfg?.thinkingConfig, undefined);
    assert.equal(liteCfg?.temperature, 0.4);

    const flash35Cfg = sanitizeGenerateConfig("gemini-3.5-flash", {
      thinkingConfig: { thinkingLevel: "MINIMAL" },
      temperature: 0.4,
    });
    assert.deepEqual(flash35Cfg?.thinkingConfig, { thinkingLevel: "MINIMAL" });
  });
});
