import test from "node:test";
import assert from "node:assert/strict";
import {
  buildContinuePrompt,
  buildResponseStyleDirective,
  extractFolders,
  filterConversations,
  parseChatErrorPayload,
  parseMarkdownBlocks,
  persistableConversations,
} from "./chatUtils";
import type { ConversationSession } from "../types";

const sampleChats: ConversationSession[] = [
  {
    id: "c1",
    title: "React Architecture",
    createdAt: 1000,
    updatedAt: 2000,
    messages: [{ id: "m1", role: "user", content: "Discuss hooks", timestamp: "10:00" }],
    model: "gemini-3.1-flash-lite",
    mode: "auto",
    folder: "Engineering",
    archived: false,
    starred: true,
  },
  {
    id: "c2",
    title: "Budget Q4",
    createdAt: 1000,
    updatedAt: 3000,
    messages: [],
    model: "gemini-3.1-flash-lite",
    mode: "auto",
    folder: "Finance",
    archived: true,
  },
  {
    id: "c3",
    title: "General Question",
    createdAt: 1000,
    updatedAt: 4000,
    messages: [],
    model: "gemini-3.1-flash-lite",
    mode: "auto",
    archived: false,
  },
  {
    id: "c4-temp",
    title: "Private Ephemeral Session",
    createdAt: 1000,
    updatedAt: 5000,
    messages: [{ id: "m2", role: "user", content: "Secret draft", timestamp: "11:00" }],
    model: "gemini-3.1-flash-lite",
    mode: "auto",
    temporary: true,
    archived: false,
  },
];

test("extractFolders returns sorted unique non-empty folders", () => {
  assert.deepEqual(extractFolders(sampleChats), ["Engineering", "Finance"]);
});

test("persistableConversations excludes temporary/private sessions", () => {
  const persisted = persistableConversations(sampleChats);
  assert.deepEqual(
    persisted.map((c) => c.id),
    ["c1", "c2", "c3"]
  );
});

test("filterConversations handles archived toggle, starredOnly, folders, and search across messages", () => {
  const activeAll = filterConversations(sampleChats, { showArchived: false, folder: "ALL" });
  assert.deepEqual(activeAll.map((c) => c.id), ["c1", "c3", "c4-temp"]);

  const starredOnly = filterConversations(sampleChats, { showArchived: false, starredOnly: true });
  assert.deepEqual(starredOnly.map((c) => c.id), ["c1"]);

  const archivedOnly = filterConversations(sampleChats, { showArchived: true, folder: "ALL" });
  assert.deepEqual(archivedOnly.map((c) => c.id), ["c2"]);

  const engineering = filterConversations(sampleChats, { showArchived: false, folder: "Engineering" });
  assert.deepEqual(engineering.map((c) => c.id), ["c1"]);

  const unfiled = filterConversations(sampleChats, { showArchived: false, folder: "UNFILED" });
  assert.deepEqual(unfiled.map((c) => c.id), ["c3", "c4-temp"]);

  const msgSearch = filterConversations(sampleChats, { showArchived: false, query: "hooks" });
  assert.deepEqual(msgSearch.map((c) => c.id), ["c1"]);
});

test("buildResponseStyleDirective returns directive for known styles and empty for unknown", () => {
  assert.ok(buildResponseStyleDirective("short").includes("Short & Direct"));
  assert.ok(buildResponseStyleDirective("step_by_step").includes("Step-by-Step"));
  assert.equal(buildResponseStyleDirective("nonexistent"), "");
});

test("buildContinuePrompt includes tail snippet cleanly", () => {
  const prompt = buildContinuePrompt("First part... and then we need step 4");
  assert.ok(prompt.includes("step 4"));
  assert.ok(prompt.includes("Continue your previous response"));
});

test("parseMarkdownBlocks parses GFM tables, $$ math blocks, and prose cleanly", () => {
  const md = [
    "# Comparison",
    "",
    "| Model | Latency | Status |",
    "| --- | ---: | :---: |",
    "| Gemini 4 | 120ms | Live |",
    "| Flash Lite | 80ms | Live |",
    "",
    "$$",
    "E = mc^2",
    "$$",
    "",
    "Inline follow-up $$a^2 + b^2 = c^2$$ end.",
  ].join("\n");

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[0].type, "lines");
  assert.equal(blocks[1].type, "table");
  if (blocks[1].type === "table") {
    assert.deepEqual(blocks[1].headers, ["Model", "Latency", "Status"]);
    assert.equal(blocks[1].rows.length, 2);
    assert.deepEqual(blocks[1].rows[0], ["Gemini 4", "120ms", "Live"]);
  }
  assert.equal(blocks[2].type, "lines");
  assert.equal(blocks[3].type, "math_block");
  if (blocks[3].type === "math_block") {
    assert.equal(blocks[3].content, "E = mc^2");
  }
  assert.equal(blocks[4].type, "lines");
});

test("parseChatErrorPayload handles 424 requiresApiKey without conflating with hard failure", () => {
  const meta = parseChatErrorPayload(
    {
      error: "OPENAI_API_KEY is not configured.",
      requiresApiKey: true,
      envVarRequired: "OPENAI_API_KEY",
      requestedModel: "gpt-4o",
      provider: "openai",
    },
    { httpStatus: 424 }
  );
  assert.equal(meta.requiresApiKey, true);
  assert.equal(meta.canFallback, true);
  assert.equal(meta.isError, false);
  assert.equal(meta.unavailable, false);
  assert.equal(meta.envVarRequired, "OPENAI_API_KEY");
  assert.equal(meta.requestedModel, "gpt-4o");
  assert.equal(meta.provider, "openai");
  assert.equal(meta.message, "OPENAI_API_KEY is not configured.");
});

test("parseChatErrorPayload handles 503 unavailable errors and default fallback behavior", () => {
  const meta = parseChatErrorPayload(
    {
      error: "Upstream model quota exhausted.",
      unavailable: true,
      modelUsed: "claude-3-7-sonnet",
    },
    { httpStatus: 503, fallbackModel: "claude-3-7-sonnet" }
  );
  assert.equal(meta.requiresApiKey, false);
  assert.equal(meta.unavailable, true);
  assert.equal(meta.canFallback, true);
  assert.equal(meta.isError, true);
  assert.equal(meta.requestedModel, "claude-3-7-sonnet");
  assert.equal(meta.modelUsed, "claude-3-7-sonnet");
});

test("parseChatErrorPayload respects explicit canFallback=false and defaultMessage when payload is empty", () => {
  const locked = parseChatErrorPayload(
    { error: "Blocked by safety filter", canFallback: false, unavailable: true },
    { httpStatus: 503 }
  );
  assert.equal(locked.canFallback, false);
  assert.equal(locked.isError, true);

  const empty = parseChatErrorPayload(null, {
    fallbackModel: "deepseek-r1",
    defaultMessage: "Custom transport failure",
  });
  assert.equal(empty.message, "Custom transport failure");
  assert.equal(empty.requestedModel, "deepseek-r1");
  assert.equal(empty.canFallback, false);

  const keyOnlyStatus = parseChatErrorPayload({}, { httpStatus: 424, fallbackModel: "gpt-4o" });
  assert.equal(keyOnlyStatus.requiresApiKey, true);
  assert.ok(keyOnlyStatus.message.includes("gpt-4o"));
});

