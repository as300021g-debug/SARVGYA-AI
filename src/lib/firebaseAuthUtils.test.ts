import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyFirebaseAuthError,
  extractFirebaseAuthCode,
  buildActiveWorkspaceScopes,
} from "./firebaseAuthUtils.ts";

test("extractFirebaseAuthCode reads code property or Firebase message fallback", () => {
  assert.equal(
    extractFirebaseAuthCode({ code: "auth/popup-closed-by-user", message: "FirebaseError" }),
    "auth/popup-closed-by-user"
  );
  assert.equal(
    extractFirebaseAuthCode(new Error("Firebase: Error (auth/popup-closed-by-user).")),
    "auth/popup-closed-by-user"
  );
  assert.equal(extractFirebaseAuthCode(new Error("Unknown error")), null);
});

test("classifyFirebaseAuthError treats popup-closed-by-user and cancelled-popup-request as clean user cancellations", () => {
  const closed = classifyFirebaseAuthError({
    code: "auth/popup-closed-by-user",
    message: "Firebase: Error (auth/popup-closed-by-user).",
  });
  assert.equal(closed.isUserCancelled, true);
  assert.equal(closed.shouldLogError, false);
  assert.equal(closed.userMessage, null);

  const cancelled = classifyFirebaseAuthError(
    new Error("Firebase: Error (auth/cancelled-popup-request).")
  );
  assert.equal(cancelled.isUserCancelled, true);
  assert.equal(cancelled.shouldLogError, false);
  assert.equal(cancelled.userMessage, null);
});

test("classifyFirebaseAuthError maps popup-blocked and unauthorized-domain cleanly", () => {
  const blocked = classifyFirebaseAuthError({ code: "auth/popup-blocked" });
  assert.equal(blocked.isUserCancelled, false);
  assert.equal(blocked.shouldLogError, false);
  assert.match(blocked.userMessage || "", /blocked/i);

  const unauthDomain = classifyFirebaseAuthError({ code: "auth/unauthorized-domain" });
  assert.equal(unauthDomain.isUserCancelled, false);
  assert.equal(unauthDomain.shouldLogError, true);
  assert.match(unauthDomain.userMessage || "", /Authorized Domains/i);
});

test("buildActiveWorkspaceScopes respects disabled service toggles", () => {
  const scopes = [
    "https://www.googleapis.com/auth/drive.readonly",
    "https://mail.google.com/",
    "https://www.googleapis.com/auth/calendar.readonly",
  ];
  const filtered = buildActiveWorkspaceScopes(scopes, { gmail: true });
  assert.equal(filtered.includes("https://mail.google.com/"), false);
  assert.equal(filtered.includes("https://www.googleapis.com/auth/drive.readonly"), true);
  assert.equal(filtered.includes("https://www.googleapis.com/auth/calendar.readonly"), true);
});
