import test from "node:test";
import assert from "node:assert/strict";
import {
  clampMaxOutputTokens,
  clampTemperature,
  clampTopP,
  normalizeSchemaForGemini,
  STRUCTURED_SCHEMA_PRESETS,
  SYSTEM_INSTRUCTION_PRESETS,
  validateJsonSchemaInput,
} from "./workspacePresets";

test("SYSTEM_INSTRUCTION_PRESETS defines all 5 requested personas", () => {
  assert.equal(SYSTEM_INSTRUCTION_PRESETS.length, 5);
  const labels = SYSTEM_INSTRUCTION_PRESETS.map((p) => p.label);
  assert.deepEqual(labels, [
    "Full-Stack Developer",
    "Data Scientist",
    "Creative Director",
    "Academic Researcher",
    "Executive Analyst",
  ]);
  for (const preset of SYSTEM_INSTRUCTION_PRESETS) {
    assert.ok(preset.instruction.length > 40);
  }
});

test("hyperparameter clamp helpers bound values and recover from NaN", () => {
  assert.equal(clampTemperature(-0.5), 0);
  assert.equal(clampTemperature(1.45), 1.45);
  assert.equal(clampTemperature(3.9), 2);
  assert.equal(clampTemperature("not-a-number"), 0.7);

  assert.equal(clampTopP(0), 0.05);
  assert.equal(clampTopP(0.85), 0.85);
  assert.equal(clampTopP(1.4), 1);
  assert.equal(clampTopP(undefined), 0.95);

  assert.equal(clampMaxOutputTokens(50), 256);
  assert.equal(clampMaxOutputTokens(4096.6), 4097);
  assert.equal(clampMaxOutputTokens(999999), 32768);
  assert.equal(clampMaxOutputTokens("bad"), 8192);
});

test("validateJsonSchemaInput accepts built-in presets and rejects malformed or empty object schemas", () => {
  for (const preset of STRUCTURED_SCHEMA_PRESETS) {
    const check = validateJsonSchemaInput(preset.schemaJson);
    assert.equal(check.ok, true, `Preset ${preset.id} should be valid`);
  }

  assert.equal(validateJsonSchemaInput("").ok, false);
  assert.equal(validateJsonSchemaInput("{broken").ok, false);
  assert.equal(validateJsonSchemaInput('{"type":"object","properties":{}}').ok, false);
  assert.equal(validateJsonSchemaInput('{"properties":{"a":{"type":"string"}}}').ok, false);
});

test("normalizeSchemaForGemini converts JSON schema nodes cleanly to uppercase Gemini Type format", () => {
  const normalized = normalizeSchemaForGemini({
    type: "object",
    properties: {
      title: { type: "string", description: "Title" },
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            price: { type: "number" },
          },
          required: ["price", "missingField"],
        },
      },
    },
    required: ["title"],
  });

  assert.equal(normalized.type, "OBJECT");
  const props = normalized.properties as Record<string, any>;
  assert.equal(props.title.type, "STRING");
  assert.equal(props.items.type, "ARRAY");
  assert.equal(props.items.items.type, "OBJECT");
  assert.equal(props.items.items.properties.price.type, "NUMBER");
  assert.deepEqual(props.items.items.required, ["price"]);
});
