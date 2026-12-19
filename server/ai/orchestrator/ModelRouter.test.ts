import { test } from "node:test";
import assert from "node:assert/strict";
import { modelRouter } from "./ModelRouter.ts";
import type { IntentAnalysis } from "./IntentClassifier.ts";
import type { ComplexityMetrics } from "./ComplexityAnalyzer.ts";

const baseIntent: IntentAnalysis = {
  category: "simple",
  primaryIntent: "general_query",
  needsTools: false,
  requiredTools: [],
  requiresVision: false,
  requiresHumanApproval: false,
  isMultiModelRequested: false,
  entities: {},
};

const baseComplexity: ComplexityMetrics = {
  score: 5,
  tier: "moderate",
  factors: {
    lengthFactor: 1,
    codeFactor: 1,
    mathFactor: 1,
    multiStepFactor: 2,
  },
  recommendedReasoningEffort: "medium",
};

test("modelRouter routes ensemble mode to parallel multi-engine execution", async () => {
  const decision = await modelRouter.route("Analyze distributed consensus", baseIntent, baseComplexity, "ensemble");
  assert.equal(decision.mode, "ensemble");
  assert.equal(decision.isMultiModel, true);
  assert.ok(decision.contributingProviders.includes("gemini"));
});

test("modelRouter routes council and multi modes cleanly to multi-engine execution", async () => {
  const council = await modelRouter.route("Compare algorithms", baseIntent, baseComplexity, "council");
  assert.equal(council.mode, "council");
  assert.equal(council.isMultiModel, true);

  const multi = await modelRouter.route("Synthesize views", baseIntent, baseComplexity, "multi");
  assert.equal(multi.isMultiModel, true);
});
