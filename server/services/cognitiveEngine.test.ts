import test from "node:test";
import assert from "node:assert/strict";
import { isConversationalQuery, isCodeQuery, solveUniversalQuery } from "./cognitiveEngine";
import { intentClassifier } from "../ai/orchestrator/IntentClassifier";

test("isConversationalQuery matches short standalone greetings only", () => {
  assert.equal(isConversationalQuery("Hello"), true);
  assert.equal(isConversationalQuery("hi!"), true);
  assert.equal(isConversationalQuery("Good morning"), true);
  assert.equal(isConversationalQuery("Who are you?"), true);
});

test("isConversationalQuery rejects prompts containing task/explanation intents", () => {
  assert.equal(
    isConversationalQuery("Hello, explain photosynthesis in brief"),
    false
  );
  assert.equal(
    isConversationalQuery("Hi! Write a Python function to sort an array"),
    false
  );
  assert.equal(
    isConversationalQuery("Hey, what is the capital of Japan?"),
    false
  );
});

test("isCodeQuery detects programming tasks accurately", () => {
  assert.equal(
    isCodeQuery("Write a clean Python function to reverse a string"),
    true
  );
  assert.equal(isCodeQuery("Explain photosynthesis in brief"), false);
});

test("intentClassifier routes explanations and coding without accidental game triggers", () => {
  const edu = intentClassifier.classify("Hello, explain photosynthesis in brief");
  assert.equal(edu.category, "education");

  const coding = intentClassifier.classify("Write a TypeScript debounce function");
  assert.equal(coding.category, "coding");
});

test("solveUniversalQuery does not falsely fall back to AAPL stock for consumer product prices", async () => {
  const res = await solveUniversalQuery("Sony WH-1000XM5 headphones price India");
  assert.notEqual(res.category, "financial");
  assert.equal(res.text.includes("AAPL"), false);
});

test("solveUniversalQuery handles math and coding categories without hardcoded function snippets", async () => {
  const mathRes = await solveUniversalQuery("calculate 42 * 19");
  assert.equal(mathRes.category, "math");
  assert.ok(mathRes.text.includes("798"));

  const codeRes = await solveUniversalQuery("Write a TypeScript binary search function");
  assert.equal(codeRes.category, "code");
  assert.equal(codeRes.text.includes("function binarySearch"), false);
});
