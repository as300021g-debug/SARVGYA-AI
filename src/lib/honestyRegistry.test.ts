import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFeatureHonestyMatrix,
  getProviderForModelId,
  isExternalUnconfiguredModel,
  sanitizeLegacyModelId,
} from "./honestyRegistry";

test("getProviderForModelId classifies Gemini, Gemma, OpenAI, Anthropic, and open-weights accurately", () => {
  assert.equal(getProviderForModelId("gemini-2.5-flash-lite"), "gemini");
  assert.equal(getProviderForModelId("gemini-2.5-pro"), "gemini");
  assert.equal(getProviderForModelId("gemma-4-31b-it"), "gemini");
  assert.equal(getProviderForModelId("gpt-4o"), "openai");
  assert.equal(getProviderForModelId("openai/o3-mini"), "openai");
  assert.equal(getProviderForModelId("claude-3-7-sonnet-20250219"), "anthropic");
  assert.equal(getProviderForModelId("anthropic/claude-sonnet-4-20250514"), "anthropic");
  assert.equal(getProviderForModelId("deepseek-chat"), "open_weights");
  assert.equal(getProviderForModelId("kimi-latest"), "open_weights");
  assert.equal(getProviderForModelId("auto"), "auto");
  assert.equal(getProviderForModelId("all-in-one-ensemble"), "auto");
});

test("sanitizeLegacyModelId migrates retired legacy labels cleanly to verified models", () => {
  assert.equal(sanitizeLegacyModelId("gemini-2.5-flash-lite"), "gemini-flash-lite-latest");
  assert.equal(sanitizeLegacyModelId("gemini-2.5-flash"), "gemini-3-flash-preview");
  assert.equal(sanitizeLegacyModelId("gemini-4-hydrogen"), "gemini-4-hydrogen");
  assert.equal(sanitizeLegacyModelId("gemini-4-neon"), "gemini-4-neon");
  assert.equal(sanitizeLegacyModelId("gemini-4-argon"), "gemini-4-argon");
  assert.equal(sanitizeLegacyModelId("gemini-4-carbon"), "gemini-4-carbon");
  assert.equal(sanitizeLegacyModelId("gemini-4-helium"), "gemini-4-helium");
  assert.equal(sanitizeLegacyModelId("gemini-3.1-flash-lite"), "gemini-3.1-flash-lite");
  assert.equal(sanitizeLegacyModelId("gpt-6-astra"), "gpt-4o");
  assert.equal(sanitizeLegacyModelId("claude-fable-5-2"), "claude-sonnet-4-20250514");
  assert.equal(sanitizeLegacyModelId("deepseek-v4-pro"), "deepseek-chat");
  assert.equal(sanitizeLegacyModelId("gemini-3-flash-preview"), "gemini-3-flash-preview");
});

test("isExternalUnconfiguredModel detects unconfigured OpenAI/Anthropic/open-weights without false positives", () => {
  const noKeys = { openaiConfigured: false, anthropicConfigured: false };
  const gptCheck = isExternalUnconfiguredModel("gpt-4o", noKeys);
  assert.equal(gptCheck.isExternal, true);
  assert.equal(gptCheck.configured, false);
  assert.equal(gptCheck.envVarName, "OPENAI_API_KEY");

  const claudeCheck = isExternalUnconfiguredModel("claude-sonnet-4-20250514", noKeys);
  assert.equal(claudeCheck.isExternal, true);
  assert.equal(claudeCheck.configured, false);
  assert.equal(claudeCheck.envVarName, "ANTHROPIC_API_KEY");

  const deepseekCheck = isExternalUnconfiguredModel("deepseek-chat", {
    openaiConfigured: false,
    anthropicConfigured: false,
    deepseekConfigured: false,
  });
  assert.equal(deepseekCheck.isExternal, true);
  assert.equal(deepseekCheck.configured, false);
  assert.equal(deepseekCheck.envVarName, "DEEPSEEK_API_KEY");

  const geminiCheck = isExternalUnconfiguredModel("gemini-2.5-flash-lite", noKeys);
  assert.equal(geminiCheck.isExternal, false);
  assert.equal(geminiCheck.configured, true);

  const configuredOpenAI = isExternalUnconfiguredModel("gpt-4o", {
    openaiConfigured: true,
    anthropicConfigured: false,
    deepseekConfigured: false,
  });
  assert.equal(configuredOpenAI.configured, true);

  const configuredDeepSeek = isExternalUnconfiguredModel("deepseek-chat", {
    openaiConfigured: false,
    anthropicConfigured: false,
    deepseekConfigured: true,
  });
  assert.equal(configuredDeepSeek.configured, true);
});

test("buildFeatureHonestyMatrix classifies all 5 tiers honestly based on runtime config", () => {
  const matrix = buildFeatureHonestyMatrix({
    geminiConfigured: true,
    openaiConfigured: false,
    anthropicConfigured: false,
    deepseekConfigured: false,
    mapsConfigured: false,
    firebaseSignedIn: false,
    workspaceOAuthConnected: false,
    postgresReachable: false,
    speechRecognitionSupported: true,
    speechSynthesisSupported: true,
  });

  const tiers = new Set(matrix.map((m) => m.tier));
  assert.ok(tiers.has("FULLY_WORKING"));
  assert.ok(tiers.has("WORKING_API_KEY_REQUIRED"));
  assert.ok(tiers.has("WORKING_ACCOUNT_REQUIRED"));
  assert.ok(tiers.has("PARTIALLY_IMPLEMENTED"));
  assert.ok(tiers.has("NOT_AVAILABLE"));

  const openai = matrix.find((m) => m.id === "openai-direct");
  assert.equal(openai?.tier, "WORKING_API_KEY_REQUIRED");

  const deepseek = matrix.find((m) => m.id === "deepseek-direct");
  assert.equal(deepseek?.tier, "WORKING_API_KEY_REQUIRED");

  const firebase = matrix.find((m) => m.id === "firebase-auth-keep");
  assert.equal(firebase?.tier, "WORKING_ACCOUNT_REQUIRED");

  const matrixSignedIn = buildFeatureHonestyMatrix({
    geminiConfigured: true,
    openaiConfigured: true,
    anthropicConfigured: true,
    deepseekConfigured: true,
    mapsConfigured: true,
    firebaseSignedIn: true,
    workspaceOAuthConnected: true,
    postgresReachable: true,
  });
  assert.equal(matrixSignedIn.find((m) => m.id === "openai-direct")?.tier, "FULLY_WORKING");
  assert.equal(matrixSignedIn.find((m) => m.id === "deepseek-direct")?.tier, "FULLY_WORKING");
  assert.equal(matrixSignedIn.find((m) => m.id === "firebase-auth-keep")?.tier, "FULLY_WORKING");
});
