import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildRawEmailPayload,
  decodeBase64Url,
  encodeBase64Url,
  extractGmailPlainText,
  extractGoogleDocPlainText,
} from "./workspaceApi.ts";
import {
  sanitizeChatMessagePayload,
  sanitizeFirestoreId,
  sanitizePersonalMemoryPayload,
} from "./firestoreUtils.ts";

describe("Workspace & Firestore Utilities", () => {
  it("encodes and decodes UTF-8 strings cleanly with RFC 4648 base64url", () => {
    const sample = "Hello SARVAGYA + Test / 123 — Namaste";
    const encoded = encodeBase64Url(sample);
    assert.ok(!encoded.includes("+"));
    assert.ok(!encoded.includes("/"));
    assert.ok(!encoded.endsWith("="));
    assert.equal(decodeBase64Url(encoded), sample);
  });

  it("extracts nested plain-text bodies from Gmail MIME payloads", () => {
    const body = "Quarterly Workspace Sync confirmed for Friday 10 AM.";
    const nestedPayload = {
      mimeType: "multipart/alternative",
      parts: [
        { mimeType: "text/html", body: { data: encodeBase64Url("<p>HTML version</p>") } },
        { mimeType: "text/plain", body: { data: encodeBase64Url(body) } },
      ],
    };
    assert.equal(extractGmailPlainText(nestedPayload), body);
  });

  it("extracts Google Docs body paragraph text cleanly", () => {
    const extracted = extractGoogleDocPlainText({
      body: {
        content: [
          { paragraph: { elements: [{ textRun: { content: "Executive Brief\n" } }] } },
          { paragraph: { elements: [{ textRun: { content: "100% live OAuth." } }] } },
        ],
      },
    });
    assert.equal(extracted, "Executive Brief\n100% live OAuth.");
  });

  it("builds valid RFC 2822 raw email payload stripping header newlines", () => {
    const raw = buildRawEmailPayload({
      to: "team@example.com\r\n",
      subject: "Quarterly Brief\nInjected: nope",
      body: "Hello team,\nAll systems nominal.",
    });
    const decoded = Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf-8");
    assert.match(decoded, /^To: team@example\.com\r\nSubject: Quarterly BriefInjected: nope\r\n/);
    assert.ok(decoded.includes("MIME-Version: 1.0"));
    assert.ok(decoded.endsWith("All systems nominal."));
  });

  it("sanitizes Firestore IDs to match ^[a-zA-Z0-9_-]+$ within 128 chars", () => {
    const id = sanitizeFirestoreId("user/doc:with spaces!@#", "mem");
    assert.match(id, /^[a-zA-Z0-9_-]+$/);
    assert.ok(id.length <= 128);
  });

  it("sanitizes PersonalMemoryRecord without undefined keys and caps length", () => {
    const mem = sanitizePersonalMemoryPayload({
      id: "mem-1",
      category: "preference",
      fact: "x".repeat(5000),
      approved: true,
    });
    assert.equal(mem.fact.length, 4000);
    assert.equal("sensitivity" in mem, false);
    assert.equal(mem.approved, true);
  });

  it("sanitizes ChatMessage strictly to user|model and caps content to 50000 chars", () => {
    const msg = sanitizeChatMessagePayload({
      id: "msg/100",
      role: "model",
      content: "a".repeat(51000),
    });
    assert.equal(msg.id, "msg_100");
    assert.equal(msg.role, "model");
    assert.equal(msg.content.length, 50000);
  });
});
