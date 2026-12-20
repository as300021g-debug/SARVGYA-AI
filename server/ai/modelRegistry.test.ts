import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeModelEvolutionSummary,
  parseGeminiModelVersionScore,
  type VerifiedModelEntry,
} from "./modelRegistry.ts";

function makeModel(
  actualModelId: string,
  overrides: Partial<VerifiedModelEntry> = {}
): VerifiedModelEntry {
  return {
    provider: "gemini",
    actualModelId,
    displayName: actualModelId,
    providerAvailable: true,
    supportedOperations: ["text", "stream"],
    inputModalities: ["text"],
    outputModalities: ["text"],
    contextCapacity: 1_048_576,
    outputLimit: 65_536,
    availabilityVerified: true,
    lastSuccessfulTest: null,
    lastProviderError: null,
    operationStatus: {},
    ...overrides,
  };
}

describe("parseGeminiModelVersionScore", () => {
  it("ranks newer major Gemini text generations higher than older ones", () => {
    const v5 = parseGeminiModelVersionScore("gemini-5-pro");
    const v4 = parseGeminiModelVersionScore("gemini-4-hydrogen");
    const v3 = parseGeminiModelVersionScore("gemini-3.5-flash-lite");
    assert.ok(v5 > v4, `expected gemini-5-pro (${v5}) > gemini-4-hydrogen (${v4})`);
    assert.ok(v4 > v3, `expected gemini-4-hydrogen (${v4}) > gemini-3.5-flash-lite (${v3})`);
  });

  it("excludes specialized non-text models from frontier text ranking", () => {
    assert.equal(parseGeminiModelVersionScore("gemini-4-live"), -1);
    assert.equal(parseGeminiModelVersionScore("gemini-embedding-2"), -1);
    assert.equal(parseGeminiModelVersionScore("gemini-2.5-flash-preview-tts"), -1);
    assert.equal(parseGeminiModelVersionScore("gemini-omni-1.2-flash"), -1);
  });

  it("prefers stable releases over preview releases at equal version and tier", () => {
    assert.ok(
      parseGeminiModelVersionScore("gemini-4-pro") >
        parseGeminiModelVersionScore("gemini-4-pro-preview")
    );
  });
});

describe("computeModelEvolutionSummary", () => {
  it("identifies newly discovered live models not present in the static seed", () => {
    const seedIds = new Set(["gemini-4-hydrogen", "gemini-3-flash-preview"]);
    const models: VerifiedModelEntry[] = [
      makeModel("gemini-4-hydrogen"),
      makeModel("gemini-3-flash-preview"),
      makeModel("gemini-5.0-flash"),
      makeModel("gemini-4.5-pro"),
      makeModel("gemini-5-live", { supportedOperations: ["liveAudio"] }),
      makeModel("unverified-future-model", { availabilityVerified: false }),
    ];

    const summary = computeModelEvolutionSummary(models, seedIds, 1_700_000_000_000, 300_000);

    assert.equal(summary.totalCatalogModels, 6);
    assert.equal(summary.verifiedLiveCount, 5);
    assert.deepEqual(summary.newlyDiscoveredModels, [
      "gemini-4.5-pro",
      "gemini-5-live",
      "gemini-5.0-flash",
    ]);
    assert.equal(summary.latestFrontierModelId, "gemini-5.0-flash");
    assert.equal(summary.autoRefreshIntervalMs, 300_000);
    assert.equal(summary.lastCatalogVerifiedAt, new Date(1_700_000_000_000).toISOString());
  });

  it("handles empty or unverified catalogs gracefully", () => {
    const summary = computeModelEvolutionSummary(
      [makeModel("gemini-4-hydrogen", { availabilityVerified: false })],
      new Set(["gemini-4-hydrogen"]),
      null,
      300_000
    );

    assert.equal(summary.verifiedLiveCount, 0);
    assert.deepEqual(summary.newlyDiscoveredModels, []);
    assert.equal(summary.latestFrontierModelId, "gemini-4-hydrogen");
    assert.equal(summary.lastCatalogVerifiedAt, null);
  });
});
