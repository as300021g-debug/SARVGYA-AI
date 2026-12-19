import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractDomain,
  classifySourceVerification,
  parseRssRichItems,
  buildRelatedQuestions,
  buildFollowUpPrompt,
} from "./webSearchHelpers.ts";
import { stripHtml } from "./telemetryFetcher.ts";

describe("webSearchHelpers", () => {
  it("extracts domains cleanly without www prefix", () => {
    assert.equal(extractDomain("https://www.reuters.com/world/article-123"), "reuters.com");
    assert.equal(extractDomain("https://ai.google.dev/gemini-api/docs"), "ai.google.dev");
    assert.equal(extractDomain("invalid-url"), "web-source");
  });

  it("classifies verified vs uncertain sources honestly", () => {
    assert.equal(
      classifySourceVerification({
        domain: "arxiv.org",
        snippet: "Peer-reviewed preprint detailing transformer scaling efficiency measurements.",
        publishedAt: "2026-11-20",
      }),
      "verified"
    );
    assert.equal(
      classifySourceVerification({
        domain: "unknown-blog.example",
        snippet: "Short claim",
        corroboratedCount: 1,
      }),
      "uncertain"
    );
  });

  it("parses RSS items including publication date and snippets", () => {
    const sampleXml = `
      <rss><channel>
        <item>
          <title><![CDATA[Gemini API Updates Released]]></title>
          <link>https://ai.google.dev/changelog</link>
          <pubDate>Sun, 22 Nov 2026 10:00:00 GMT</pubDate>
          <description><![CDATA[<p>Official documentation notes improved streaming stability &amp; grounded responses.</p>]]></description>
          <source url="https://ai.google.dev">Google AI for Developers</source>
        </item>
        <item>
          <title>ISRO Gaganyaan Mission Update - Reuters</title>
          <link>https://news.google.com/rss/articles/CBMiTest123</link>
          <pubDate>Sun, 22 Nov 2026 11:00:00 GMT</pubDate>
          <description>&lt;a href="https://news.google.com/rss/articles/CBMiTest123" target="_blank"&gt;ISRO Gaganyaan Mission Update&lt;/a&gt;&amp;nbsp;&amp;nbsp;&lt;font color="#6f6f6f"&gt;Reuters&lt;/font&gt;</description>
          <source url="https://www.reuters.com">Reuters</source>
        </item>
      </channel></rss>
    `;
    const items = parseRssRichItems(sampleXml, 5);
    assert.equal(items.length, 2);
    assert.equal(items[0].title, "Gemini API Updates Released");
    assert.equal(items[0].url, "https://ai.google.dev/changelog");
    assert.ok(items[0].domain.includes("ai.google.dev"));
    assert.equal(items[0].publishedAt, "Sun, 22 Nov 2026 10:00:00 GMT");
    assert.ok(items[0].snippet.includes("improved streaming stability"));
    assert.equal(items[1].snippet.includes("<a"), false);
    assert.equal(items[1].snippet.includes("<font"), false);
    assert.ok(items[1].snippet.includes("ISRO Gaganyaan Mission Update"));
  });

  it("stripHtml removes raw and HTML-entity-encoded anchor/font tags cleanly", () => {
    const encodedRssDesc =
      '&lt;a href="https://news.google.com/rss/articles/CBMiTest123" target="_blank"&gt;ISRO Gaganyaan Update&lt;/a&gt;&amp;nbsp;&amp;nbsp;&lt;font color="#6f6f6f"&gt;Reuters&lt;/font&gt;';
    const cleaned = stripHtml(encodedRssDesc);
    assert.equal(cleaned.includes("<a"), false);
    assert.equal(cleaned.includes("href="), false);
    assert.equal(cleaned.includes("<font"), false);
    assert.equal(cleaned, "ISRO Gaganyaan Update Reuters");
  });

  it("generates category-tailored related questions and grounded follow-up prompts", () => {
    const qs = buildRelatedQuestions("WebAssembly WASI 0.3", "docs", ["WASI Preview Notes"]);
    assert.equal(qs.length, 4);
    assert.ok(qs.some((q) => q.includes("API limits")));

    const prompt = buildFollowUpPrompt({
      query: "WebAssembly WASI 0.3",
      question: "Does it support async streams?",
      summary: "WASI 0.3 introduces composable futures and streams.",
      sources: [
        {
          id: "1",
          title: "WASI 0.3 Spec",
          url: "https://w3.org/wasi",
          domain: "w3.org",
          snippet: "Native async component model streams.",
          verificationStatus: "verified",
          sourceType: "web",
        },
      ],
    });
    assert.ok(prompt.includes("Does it support async streams?"));
    assert.ok(prompt.includes("https://w3.org/wasi"));
  });
});
