import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeVector,
  cosineSimilarity,
  lexicalOverlapScore,
  rankBySemanticScore,
} from "./semanticMemory.ts";
import { parseAssistantCommand } from "./assistantManager.ts";
import { sanitizeGenerateConfig, SECONDARY_GEMINI_MODEL, PRIMARY_GEMINI_MODEL } from "../ai/quotaGuard.ts";

test("semanticMemory vector normalization and cosine similarity", () => {
  const unit = normalizeVector([3, 4]);
  assert.equal(unit.length, 2);
  assert.ok(Math.abs(unit[0] - 0.6) < 1e-9);
  assert.ok(Math.abs(unit[1] - 0.8) < 1e-9);

  assert.deepEqual(normalizeVector([0, 0]), [0, 0]);
  assert.ok(Math.abs(cosineSimilarity([1, 0], [1, 0]) - 1) < 1e-9);
  assert.ok(Math.abs(cosineSimilarity([1, 0], [0, 1])) < 1e-9);
  assert.equal(cosineSimilarity([1, 2], [1]), 0);
});

test("semanticMemory hybrid lexical + embedding ranking prefers semantically aligned entries", () => {
  const items = [
    { id: "a", text: "ISRO Gaganyaan orbital spaceflight mission and cryo telemetry" },
    { id: "b", text: "Apple pie recipe and cinnamon dessert baking steps" },
    { id: "c", text: "NIFTY 50 stock market equity trading session" },
  ];

  const queryVec = normalizeVector([0.95, 0.25, 0.1]);
  const itemVecs = new Map<string, number[]>([
    ["a", normalizeVector([0.92, 0.35, 0.05])],
    ["b", normalizeVector([0.05, 0.9, 0.4])],
    ["c", normalizeVector([0.1, 0.2, 0.97])],
  ]);

  const ranked = rankBySemanticScore("space launch rocket orbit", items, queryVec, itemVecs);
  assert.equal(ranked[0].id, "a");
  assert.ok(ranked[0].semanticScore > ranked[1].semanticScore);

  assert.equal(lexicalOverlapScore("quantum physics", "Quantum Physics notes and formulas"), 1);
  assert.equal(lexicalOverlapScore("quantum physics", "cooking soup"), 0);
});

test("parseAssistantCommand parses timers, reminders, routines, navigation, and AI passthrough", () => {
  const t1 = parseAssistantCommand("set a timer for 10 minutes for meditation");
  assert.equal(t1.intent, "start_timer");
  assert.equal(t1.durationSeconds, 600);
  assert.equal(t1.label, "meditation");

  const t2 = parseAssistantCommand("start 45 second timer");
  assert.equal(t2.intent, "start_timer");
  assert.equal(t2.durationSeconds, 45);

  const rem = parseAssistantCommand("remind me to review JEE quantum physics notes");
  assert.equal(rem.intent, "add_reminder");
  assert.equal(rem.category, "study");
  assert.equal(rem.title, "review JEE quantum physics notes");

  const routine = parseAssistantCommand("start focus shield");
  assert.equal(routine.intent, "trigger_routine");
  assert.equal(routine.routineId, "routine-focus");

  const nav = parseAssistantCommand("open maps");
  assert.equal(nav.intent, "navigate_tab");
  assert.equal(nav.tab, "maps");

  const fallback = parseAssistantCommand("explain Fourier transforms cleanly");
  assert.equal(fallback.intent, "ai_query");
});

test("sanitizeGenerateConfig enforces Gemini 2.5, Gemma 4, Flash-Lite, and googleMaps tool rules", () => {
  const proMapsCfg = sanitizeGenerateConfig(SECONDARY_GEMINI_MODEL, {
    temperature: 0.7,
    topP: 0.9,
    thinkingConfig: { thinkingLevel: "XHIGH", thinkingBudget: 2048 },
    tools: [{ googleMaps: {} }, { googleSearch: {} }, { urlContext: {} }],
    responseMimeType: "application/json",
    responseSchema: { type: "object" },
  });

  assert.ok(proMapsCfg);
  assert.equal(proMapsCfg.temperature, 0.7);
  assert.equal(proMapsCfg.topP, 0.9);
  assert.equal(proMapsCfg.responseMimeType, undefined);
  assert.equal(proMapsCfg.responseSchema, undefined);
  assert.equal(proMapsCfg.thinkingConfig?.thinkingLevel, "HIGH");
  assert.equal(proMapsCfg.thinkingConfig?.thinkingBudget, 2048);
  assert.deepEqual(proMapsCfg.tools, [{ googleMaps: {} }]);

  const gemmaCfg = sanitizeGenerateConfig("gemma-4-31b-it", {
    thinkingConfig: { thinkingLevel: "HIGH" },
    tools: [{ googleSearch: {} }],
    systemInstruction: "Be concise",
  });
  assert.equal(gemmaCfg?.thinkingConfig, undefined);
  assert.equal(gemmaCfg?.tools, undefined);
  assert.equal(gemmaCfg?.systemInstruction, undefined);

  const flashLiteCfg = sanitizeGenerateConfig("gemini-flash-lite-latest", {
    thinkingConfig: { thinkingLevel: "HIGH" },
    tools: [{ googleSearch: {} }, { codeExecution: {} }],
  });
  assert.equal(flashLiteCfg?.thinkingConfig, undefined);
  assert.deepEqual(flashLiteCfg?.tools, [{ googleSearch: {} }, { codeExecution: {} }]);

  const g4Cfg = sanitizeGenerateConfig(PRIMARY_GEMINI_MODEL, {
    temperature: 0.7,
    thinkingConfig: { thinkingLevel: "HIGH", thinkingBudget: 1024 },
    tools: [{ googleSearch: {} }],
  });
  assert.equal(g4Cfg?.temperature, undefined);
  assert.equal(g4Cfg?.thinkingConfig?.thinkingLevel, "HIGH");
  assert.equal(g4Cfg?.thinkingConfig?.thinkingBudget, undefined);
});

test("Google Maps attribution compliance uses gmp_mcp_codeassist_v1_aistudio only", () => {
  const mapsModule = fs.readFileSync(path.resolve("src/components/MapsModule.tsx"), "utf-8");
  const explorer = fs.readFileSync(path.resolve("src/components/UniversalMapExplorer.tsx"), "utf-8");

  for (const content of [mapsModule, explorer]) {
    assert.ok(content.includes("gmp_mcp_codeassist_v1_aistudio"));
    assert.ok(!content.includes("gmp_git_agentskills_v1"));
  }
});
