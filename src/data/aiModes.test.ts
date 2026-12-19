import test from "node:test";
import assert from "node:assert/strict";
import { AI_SPECIALIZED_MODES, getAIModeById } from "./aiModes.ts";

test("AI_SPECIALIZED_MODES includes all 25 unique specialized modes", () => {
  assert.equal(AI_SPECIALIZED_MODES.length, 25);
  const ids = new Set(AI_SPECIALIZED_MODES.map((m) => m.id));
  assert.equal(ids.size, 25);

  for (const mode of AI_SPECIALIZED_MODES) {
    assert.ok(mode.label.trim().length > 0);
    assert.ok(mode.shortDesc.trim().length > 0);
    assert.ok(mode.systemDirective.trim().length > 15);
    assert.ok(mode.recommendedModel.startsWith("gemini-"));
  }
});

test("getAIModeById resolves specific modes and enforces defaultEnableSearch true across all 25 modes", () => {
  assert.equal(getAIModeById("cloud-firebase").id, "cloud-firebase");
  assert.equal(getAIModeById("math-tutor").defaultEnableSearch, true);
  for (const mode of AI_SPECIALIZED_MODES) {
    assert.equal(mode.defaultEnableSearch, true, `Expected ${mode.id}.defaultEnableSearch === true`);
  }
  assert.equal(getAIModeById("non-existent-mode").id, "general");
  assert.equal(getAIModeById(undefined).id, "general");
});
