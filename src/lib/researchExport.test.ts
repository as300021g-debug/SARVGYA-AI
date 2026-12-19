import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatResearchTranscriptMarkdown,
  formatResearchTranscriptJson,
  tokenizeCodeLine,
} from "./researchExport.ts";

describe("researchExport & syntax highlighter utilities", () => {
  it("formats research transcript into valid Markdown and JSON with sources & queries", () => {
    const sample = [
      {
        id: "m1",
        role: "user" as const,
        content: "Summarize https://ai.google.dev updates",
        timestamp: "10:00 AM",
        mode: "technical",
      },
      {
        id: "m2",
        role: "model" as const,
        content: "Gemini 4 Hydrogen supports googleSearch and urlContext.",
        timestamp: "10:01 AM",
        modelUsed: "gemini-4-hydrogen",
        webSearchQueries: ["Gemini API updates November 2026"],
        sources: [
          {
            title: "Gemini API Changelog",
            url: "https://ai.google.dev/changelog",
            domain: "ai.google.dev",
          },
        ],
      },
    ];

    const md = formatResearchTranscriptMarkdown(sample);
    assert.ok(md.includes("## SARVAGYA AI (gemini-4-hydrogen)"));
    assert.ok(md.includes("[Gemini API Changelog](https://ai.google.dev/changelog)"));
    assert.ok(md.includes("`Gemini API updates November 2026`"));

    const parsed = JSON.parse(formatResearchTranscriptJson(sample));
    assert.equal(parsed.messageCount, 2);
    assert.equal(parsed.messages[1].sources[0].domain, "ai.google.dev");
  });

  it("tokenizes code lines into comments, strings, keywords, and numbers", () => {
    const tokens = tokenizeCodeLine(`const limit = 20; // urlContext max`);
    assert.ok(tokens.some((t) => t.kind === "keyword" && t.text === "const"));
    assert.ok(tokens.some((t) => t.kind === "number" && t.text === "20"));
    assert.ok(tokens.some((t) => t.kind === "comment" && t.text.includes("urlContext max")));
  });
});
