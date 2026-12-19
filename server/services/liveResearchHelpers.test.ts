import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  RESEARCH_MODES,
  resolveResearchMode,
  extractUrlsFromText,
  buildEffectiveSearchQuery,
  buildLiveResearchSystemInstruction,
  extractGroundingPayload,
  sanitizeChatHistoryForGemini,
} from "./liveResearchHelpers.ts";

describe("liveResearchHelpers", () => {
  it("defines all 4 requested search modes and resolves safely", () => {
    assert.deepEqual(
      RESEARCH_MODES.map((m) => m.label),
      ["All Web Search", "Live News & Events", "Deep Technical Research", "Live Fact-Check"]
    );
    assert.equal(resolveResearchMode("news"), "news");
    assert.equal(resolveResearchMode("technical"), "technical");
    assert.equal(resolveResearchMode("fact-check"), "fact-check");
    assert.equal(resolveResearchMode("unknown"), "all");
  });

  it("extracts valid http/https URLs cleanly without trailing punctuation", () => {
    const urls = extractUrlsFromText(
      "Compare https://ai.google.dev/gemini-api/docs, and (https://react.dev/blog)! Ignore ftp://bad.local"
    );
    assert.deepEqual(urls, [
      "https://ai.google.dev/gemini-api/docs",
      "https://react.dev/blog",
    ]);
  });

  it("derives clean search query keywords from URLs when prompt text only contains generic verbs", () => {
    const q1 = buildEffectiveSearchQuery(
      "Inspect and summarize the key updates on https://ai.google.dev/gemini-api/docs/google-search",
      ["https://ai.google.dev/gemini-api/docs/google-search"]
    );
    assert.ok(q1.includes("ai.google.dev"));
    assert.ok(q1.includes("google search"));
    assert.equal(q1.toLowerCase().includes("summarize"), false);

    const q2 = buildEffectiveSearchQuery("ISRO Gaganyaan mission 2026 updates", []);
    assert.ok(q2.includes("ISRO Gaganyaan"));
  });

  it("builds system instruction with date, live grounding mandate, and URL inspection directive", () => {
    const inst = buildLiveResearchSystemInstruction(
      "fact-check",
      "2026-11-22T16:59:21.000Z",
      ["https://example.com/report"]
    );
    assert.ok(inst.includes("2026-11-22"));
    assert.ok(inst.includes("LIVE FACT-CHECK"));
    assert.ok(inst.includes("urlContext"));
    assert.ok(inst.includes("https://example.com/report"));
  });

  it("extracts groundingChunks, webSearchQueries, and urlContextMetadata accurately", () => {
    const mockResponse = {
      candidates: [
        {
          groundingMetadata: {
            webSearchQueries: [
              "ISRO Gaganyaan latest news November 2026",
              "ISRO Gaganyaan launch date",
              "ISRO Gaganyaan latest news November 2026",
            ],
            groundingChunks: [
              {
                web: {
                  uri: "https://www.isro.gov.in/Gaganyaan.html",
                  title: "Gaganyaan Programme - ISRO",
                },
              },
              {
                web: {
                  uri: "https://www.reuters.com/world/india/gaganyaan-2026",
                  title: "India Gaganyaan Update - Reuters",
                },
              },
              {
                web: {
                  uri: "https://www.isro.gov.in/Gaganyaan.html",
                  title: "Duplicate should be skipped",
                },
              },
            ],
          },
          urlContextMetadata: {
            urlMetadata: [
              {
                retrievedUrl: "https://www.isro.gov.in/Gaganyaan.html",
                urlRetrievalStatus: "URL_RETRIEVAL_STATUS_SUCCESS",
              },
              {
                retrievedUrl: "https://arxiv.org/abs/2611.00001",
                urlRetrievalStatus: "URL_RETRIEVAL_STATUS_SUCCESS",
              },
            ],
          },
        },
      ],
    };

    const extracted = extractGroundingPayload(mockResponse);
    assert.deepEqual(extracted.webSearchQueries, [
      "ISRO Gaganyaan latest news November 2026",
      "ISRO Gaganyaan launch date",
    ]);
    assert.equal(extracted.sources.length, 3);
    assert.equal(extracted.sources[0].domain, "isro.gov.in");
    assert.equal(extracted.sources[0].retrievalStatus, "URL_RETRIEVAL_STATUS_SUCCESS");
    assert.equal(extracted.sources[1].domain, "reuters.com");
    assert.equal(extracted.sources[2].sourceOrigin, "url_context");
    assert.equal(extracted.urlContextStatuses.length, 2);
  });

  it("sanitizes multi-turn chat history into alternating user/model Gemini contents", () => {
    const contents = sanitizeChatHistoryForGemini([
      { role: "model", content: "Leading model greeting should be dropped" },
      { role: "user", content: "Question 1" },
      { role: "assistant", content: "Answer 1" },
      { role: "user", content: "" },
      { role: "user", content: "Question 2" },
    ]);
    assert.equal(contents.length, 3);
    assert.equal(contents[0].role, "user");
    assert.equal(contents[1].role, "model");
    assert.equal(contents[2].role, "user");
  });
});
