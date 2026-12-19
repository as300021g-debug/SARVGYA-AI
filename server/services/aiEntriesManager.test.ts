import test from "node:test";
import assert from "node:assert/strict";
import { computeGroupedAIEntries, synthesizeLiveSummary, type AITextEntry } from "./aiEntriesManager.ts";

test("computeGroupedAIEntries groups entries dynamically against provided clock", () => {
  const now = new Date("2026-11-14T12:00:00.000Z");
  const sample: AITextEntry[] = [
    {
      id: "e1",
      title: "Today Live",
      content: "Current live update",
      source: "Live Feed",
      sourceType: "live_intelligence",
      category: "ai",
      tags: ["gemini-4-hydrogen", "live"],
      timestamp: "2026-11-14T11:30:00.000Z",
      verified: true,
    },
    {
      id: "e2",
      title: "Within 36h",
      content: "Yesterday update",
      source: "Market Feed",
      sourceType: "model_output",
      category: "market",
      tags: ["market"],
      timestamp: "2026-11-13T06:00:00.000Z",
      verified: true,
    },
    {
      id: "e3",
      title: "Older Archive",
      content: "Old archived briefing",
      source: "Archive",
      sourceType: "memory_directive",
      category: "governance",
      tags: ["archive"],
      timestamp: "2026-11-02T09:00:00.000Z",
      verified: true,
    },
  ];

  const grouped = computeGroupedAIEntries(sample, now);
  assert.equal(grouped.totalCount, 3);
  assert.equal(grouped.liveCount, 1);
  assert.equal(grouped.liveAndCurrentToday[0].id, "e1");
  assert.equal(grouped.past24To48Hours.length, 1);
  assert.equal(grouped.past24To48Hours[0].id, "e2");
  assert.equal(grouped.historicalEntries.length, 1);
  assert.equal(grouped.historicalEntries[0].id, "e3");
});

test("synthesizeLiveSummary generates dynamic date, pillars, facts, and keywords from entries", () => {
  const now = new Date("2026-11-14T15:00:00.000Z");
  const sample: AITextEntry[] = [
    {
      id: "e-now",
      title: "TP53 AlphaFold Structural Checkpoint",
      content: "Verified UniProt P04637 structural metrics loaded.",
      source: "DeepMind Bioscience",
      sourceType: "model_output",
      category: "science",
      tags: ["tp53", "alphafold", "bioscience"],
      timestamp: "2026-11-14T14:45:00.000Z",
      sources: [{ title: "AlphaFold DB", uri: "https://alphafold.ebi.ac.uk" }],
      verified: true,
    },
  ];

  const summary = synthesizeLiveSummary(sample, now);
  assert.match(summary.date, /November 14, 2026/);
  assert.equal(summary.liveCurrentEntriesCount, 1);
  assert.match(summary.executiveBrief, /TP53 AlphaFold Structural Checkpoint/);
  assert.equal(summary.keyPillars.length, 1);
  assert.equal(summary.keyPillars[0].domain, "Bioscience & STEM Research");
  assert.ok(summary.trendingKeywords.includes("tp53"));
});
