import test from "node:test";
import assert from "node:assert/strict";
import {
  pushArtifactVersion,
  buildArtifactSandboxHtml,
  evaluateSpreadsheetCell,
  evaluateSpreadsheetGrid,
  spreadsheetToCsv,
  formatInterpreterTxt,
  formatInterpreterSrt,
  detectWakeWord,
  clampThermostatTemp,
  clampBrightness,
  mapEffortToBackend,
  buildProjectSystemContext,
} from "./omniverseUtils.ts";

test("pushArtifactVersion tracks monotonic version numbers and deduplicates identical edits", () => {
  let stack = pushArtifactVersion([], "<h1>v1</h1>", "html");
  assert.equal(stack.length, 1);
  assert.equal(stack[0].versionNumber, 1);
  assert.equal(stack[0].label, "v1");

  // Deduplicate identical latest version
  stack = pushArtifactVersion(stack, "<h1>v1</h1>", "html");
  assert.equal(stack.length, 1);

  stack = pushArtifactVersion(stack, "<h1>v2</h1>", "html", "Auto-Fix");
  assert.equal(stack.length, 2);
  assert.equal(stack[1].versionNumber, 2);
  assert.equal(stack[1].label, "Auto-Fix");
});

test("buildArtifactSandboxHtml injects runtime error bridge and supports React/JSX + Mermaid", () => {
  const reactHtml = buildArtifactSandboxHtml(
    "export default function App() { return <div>Hello</div>; }",
    "tsx"
  );
  assert.match(reactHtml, /sarvagya-artifact/);
  assert.match(reactHtml, /ReactDOM\.createRoot/);
  assert.match(reactHtml, /babel\.min\.js/);

  const mermaidHtml = buildArtifactSandboxHtml("graph TD; A-->B;", "mermaid");
  assert.match(mermaidHtml, /mermaid\.min\.js/);
  assert.match(mermaidHtml, /class="mermaid"/);
});

test("evaluateSpreadsheetCell evaluates arithmetic, SUM/AVG/MIN/MAX ranges, and guards cycles/div0", () => {
  const grid = [
    ["10", "20", "=A1+B1"],
    ["30", "40", "=SUM(A1:A2)"],
    ["=AVG(B1:B2)", "=MIN(A1:B2)", "=MAX(A1:B2)"],
    ["=10/0", "=A4", "=B4"], // cycle between B4 and C4 test next
  ];
  assert.equal(evaluateSpreadsheetCell(0, 2, grid), "30");
  assert.equal(evaluateSpreadsheetCell(1, 2, grid), "40");
  assert.equal(evaluateSpreadsheetCell(2, 0, grid), "30");
  assert.equal(evaluateSpreadsheetCell(2, 1, grid), "10");
  assert.equal(evaluateSpreadsheetCell(2, 2, grid), "40");
  assert.equal(evaluateSpreadsheetCell(3, 0, grid), "#DIV/0!");

  const cyclicGrid = [["=B1", "=A1"]];
  assert.equal(evaluateSpreadsheetCell(0, 0, cyclicGrid), "#CYCLE!");

  const evalGrid = evaluateSpreadsheetGrid([
    ["Item", "Cost"],
    ["GPU", "1200"],
    ["RAM", "300"],
    ["Total", "=SUM(B2:B3)"],
  ]);
  assert.equal(evalGrid[3][1], "1500");
  const csv = spreadsheetToCsv([
    ["Item, Name", "Cost"],
    ["GPU", "=100*2"],
  ]);
  assert.equal(csv, '"Item, Name",Cost\nGPU,200');
});

test("Galaxy Interpreter formatters output valid TXT and SRT cues", () => {
  const turns = [
    {
      id: "1",
      speaker: "A" as const,
      sourceLang: "English",
      targetLang: "Hindi",
      originalText: "Hello friend",
      translatedText: "नमस्ते दोस्त",
      timestampMs: 1700000000000,
    },
    {
      id: "2",
      speaker: "B" as const,
      sourceLang: "Hindi",
      targetLang: "English",
      originalText: "कैसे हो?",
      translatedText: "How are you?",
      timestampMs: 1700000003200,
    },
  ];
  const txt = formatInterpreterTxt(turns);
  assert.match(txt, /Speaker A \(English -> Hindi\)/);
  assert.match(txt, /नमस्ते दोस्त/);

  const srt = formatInterpreterSrt(turns);
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:03,100/m);
  assert.match(srt, /\n2\n00:00:03,200 --> 00:00:07,200/m);
});

test("detectWakeWord extracts wake phrase and trailing command", () => {
  const d1 = detectWakeWord("Hey Omni turn on the living room lights");
  assert.equal(d1.matched, true);
  assert.equal(d1.wakeWord, "hey omni");
  assert.equal(d1.trailingCommand, "turn on the living room lights");

  const d2 = detectWakeWord("Hey Siri, what is the weather today?");
  assert.equal(d2.matched, true);
  assert.equal(d2.trailingCommand, "what is the weather today?");

  const d3 = detectWakeWord("Explain quantum entanglement");
  assert.equal(d3.matched, false);
});

test("clamp helpers, effort mapping, and Project context builder behave deterministically", () => {
  assert.equal(clampThermostatTemp(10), 16);
  assert.equal(clampThermostatTemp(35), 30);
  assert.equal(clampThermostatTemp(22.4), 22.5);
  assert.equal(clampBrightness(-5), 0);
  assert.equal(clampBrightness(140), 100);

  assert.deepEqual(mapEffortToBackend("max"), {
    reasoningEffort: "max",
    highThinking: true,
    depthMode: "master",
  });

  const ctx = buildProjectSystemContext({
    id: "p1",
    name: "Kernel Research",
    description: "OS work",
    systemInstruction: "Be concise and cite RFCs.",
    documents: [{ id: "d1", name: "spec.md", content: "Section 1: Memory safety" }],
    updatedAt: "2026-01-01T00:00:00Z",
  });
  assert.match(ctx, /ACTIVE CLAUDE PROJECT: Kernel Research/);
  assert.match(ctx, /spec\.md/);
});
