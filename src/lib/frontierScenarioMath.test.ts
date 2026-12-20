import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AI_EVOLUTION_STAGES,
  FRONTIER_LAB_CONTENDERS,
  clampPercent,
  evaluateSingletonScenario,
} from "./frontierScenarioMath.ts";

describe("frontierScenarioMath", () => {
  it("clamps percent inputs safely within [0, 100] and recovers from NaN", () => {
    assert.equal(clampPercent(-25), 0);
    assert.equal(clampPercent(180), 100);
    assert.equal(clampPercent(42.6), 43);
    assert.equal(clampPercent(Number.NaN), 50);
  });

  it("classifies high open-weight diffusion with low concentration as multipolar", () => {
    const res = evaluateSingletonScenario({
      openWeightDiffusion: 90,
      computeConcentration: 25,
      recursiveSpeed: 20,
    });
    assert.equal(res.regime, "MULTIPOLAR_RACE");
    assert.ok(res.singletonScore < 40, `expected score < 40, got ${res.singletonScore}`);
  });

  it("classifies extreme compute concentration and rapid recursive improvement as singleton-leaning", () => {
    const res = evaluateSingletonScenario({
      openWeightDiffusion: 10,
      computeConcentration: 95,
      recursiveSpeed: 95,
    });
    assert.equal(res.regime, "SINGLETON_RISK");
    assert.ok(res.singletonScore >= 68, `expected score >= 68, got ${res.singletonScore}`);
  });

  it("classifies balanced assumptions as a contested frontier", () => {
    const res = evaluateSingletonScenario({
      openWeightDiffusion: 55,
      computeConcentration: 55,
      recursiveSpeed: 50,
    });
    assert.equal(res.regime, "CONTESTED_FRONTIER");
    assert.ok(res.singletonScore >= 40 && res.singletonScore < 68);
  });

  it("exposes ordered ANI -> AGI -> ASI stages and all 6 key frontier contender groups", () => {
    assert.deepEqual(
      AI_EVOLUTION_STAGES.map((s) => s.code),
      ["ANI", "AGI", "ASI"]
    );
    assert.ok(FRONTIER_LAB_CONTENDERS.length >= 6);
    assert.ok(FRONTIER_LAB_CONTENDERS.some((c) => c.id === "google"));
    assert.ok(FRONTIER_LAB_CONTENDERS.some((c) => c.id === "openai"));
    assert.ok(FRONTIER_LAB_CONTENDERS.some((c) => c.id === "anthropic"));
  });
});
