import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_FLASHCARDS,
  STEM_FORMULA_LIBRARY,
  computeMasterySummary,
  filterFormulas,
  updateCardMastery,
} from "./studentLibrary";

test("filterFormulas narrows by category and keyword search", () => {
  const physicsOnly = filterFormulas(STEM_FORMULA_LIBRARY, "", "Physics");
  assert.ok(physicsOnly.length >= 4);
  assert.ok(physicsOnly.every((f) => f.category === "Physics"));

  const attentionMatches = filterFormulas(STEM_FORMULA_LIBRARY, "softmax", "All");
  assert.equal(attentionMatches.length, 1);
  assert.equal(attentionMatches[0].id, "cs-attention");
});

test("updateCardMastery and computeMasterySummary track progress deterministically", () => {
  let map = {};
  const cards = DEFAULT_FLASHCARDS.slice(0, 4);
  map = updateCardMastery(map, cards[0].id, "known");
  map = updateCardMastery(map, cards[1].id, "known");
  map = updateCardMastery(map, cards[2].id, "review");

  const summary = computeMasterySummary(cards, map);
  assert.equal(summary.total, 4);
  assert.equal(summary.known, 2);
  assert.equal(summary.review, 1);
  assert.equal(summary.masteredPercent, 50);
});
