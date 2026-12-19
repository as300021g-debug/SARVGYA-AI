import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeKeepNotePayload,
  sanitizeKeepNoteUpdate,
  formatChatNoteTitle,
  normalizeKeepColor,
  getKeepColorStyle,
  KEEP_COLOR_PALETTE,
  MAX_NOTE_TITLE_LEN,
  MAX_NOTE_CONTENT_LEN,
  MAX_CHECKLIST_ITEMS,
} from "./keepUtils.ts";

describe("keepUtils", () => {
  it("omits checklist key when checklist is empty or undefined", () => {
    const note = sanitizeKeepNotePayload({
      title: "Architecture Plan",
      content: "Verify Firestore security rules",
      authorId: "user_123",
      checklist: undefined,
    });

    assert.equal(Object.prototype.hasOwnProperty.call(note, "checklist"), false);
    assert.equal(note.title, "Architecture Plan");
    assert.equal(note.authorId, "user_123");
    assert.equal(note.color, "default");
  });

  it("enforces field length bounds and checklist item limits", () => {
    const longTitle = "A".repeat(MAX_NOTE_TITLE_LEN + 50);
    const longContent = "B".repeat(MAX_NOTE_CONTENT_LEN + 100);
    const manyItems = Array.from({ length: MAX_CHECKLIST_ITEMS + 20 }, (_, i) => ({
      id: `item-${i}`,
      text: `Task ${i}`,
      done: i % 2 === 0,
    }));

    const note = sanitizeKeepNotePayload({
      title: longTitle,
      content: longContent,
      checklist: manyItems,
      authorId: "user_abc",
    });

    assert.equal(note.title.length, MAX_NOTE_TITLE_LEN);
    assert.equal(note.content.length, MAX_NOTE_CONTENT_LEN);
    assert.equal(note.checklist?.length, MAX_CHECKLIST_ITEMS);
  });

  it("sanitizes partial updates without immutable or undefined fields", () => {
    const update = sanitizeKeepNoteUpdate({
      title: "   ",
      pinned: true,
      color: "mint",
    });

    assert.equal(update.title, "Untitled Note");
    assert.equal(update.pinned, true);
    assert.equal(update.color, "mint");
    assert.equal(Object.prototype.hasOwnProperty.call(update, "authorId"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(update, "createdAt"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(update, "checklist"), false);
    assert.ok(typeof update.updatedAt === "string");
  });

  it("formats chat note titles cleanly", () => {
    assert.equal(formatChatNoteTitle("### Quantum Tunneling Summary\nDetails here."), "Quantum Tunneling Summary");
    assert.equal(formatChatNoteTitle("", "gemini-3.1-flash-lite"), "AI Note (gemini-3.1-flash-lite)");
  });

  it("normalizes legacy color aliases onto canonical Keep palette colors", () => {
    assert.equal(normalizeKeepColor("yellow"), "sand");
    assert.equal(normalizeKeepColor("teal"), "sage");
    assert.equal(normalizeKeepColor("blue"), "fog");
    assert.equal(normalizeKeepColor("purple"), "blossom");
    assert.equal(normalizeKeepColor("lavender"), "blossom");
    assert.equal(normalizeKeepColor("red"), "coral");
    assert.equal(normalizeKeepColor("unknown-hex"), "default");

    const payload = sanitizeKeepNotePayload({
      title: "Test",
      color: "lavender",
      authorId: "user_1",
    });
    assert.equal(payload.color, "blossom");

    const style = getKeepColorStyle("yellow");
    assert.equal(style.id, "sand");
    assert.ok(KEEP_COLOR_PALETTE.some((c) => c.id === style.id));
  });
});
