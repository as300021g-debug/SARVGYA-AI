import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { LocalRelationalStore } from "./cloudSqlFallback.ts";

describe("LocalRelationalStore persistent JSON fallback", () => {
  const tempDirs: string[] = [];

  function makeStorePath(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sarvagya-sql-test-"));
    tempDirs.push(dir);
    return path.join(dir, "store.json");
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("creates, updates, and retrieves users while persisting across instances", () => {
    const storePath = makeStorePath();
    const store1 = new LocalRelationalStore(storePath);

    const userA = store1.getOrCreateUser("uid-1", "a@example.com", "Alpha", "");
    assert.equal(userA.id, 1);
    assert.equal(userA.displayName, "Alpha");

    const updatedUserA = store1.getOrCreateUser("uid-1", "a2@example.com", "Alpha Prime", "https://img/a.png");
    assert.equal(updatedUserA.id, 1);
    assert.equal(updatedUserA.email, "a2@example.com");
    assert.equal(updatedUserA.displayName, "Alpha Prime");

    const store2 = new LocalRelationalStore(storePath);
    const userB = store2.getOrCreateUser("uid-2", "b@example.com", "Beta");
    assert.equal(userB.id, 2);
  });

  it("creates, lists, and deletes entries strictly scoped by userId", () => {
    const storePath = makeStorePath();
    const store = new LocalRelationalStore(storePath);

    const u1 = store.getOrCreateUser("uid-1", "u1@example.com");
    const u2 = store.getOrCreateUser("uid-2", "u2@example.com");

    const e1 = store.createEntry(u1.id, "Telemetry checkpoint", "2026-11-15");
    const e2 = store.createEntry(u2.id, "Other user note", "2026-11-15");

    assert.equal(store.getUserEntries(u1.id).length, 1);
    assert.equal(store.getUserEntries(u1.id)[0].content, "Telemetry checkpoint");

    // Attempt to delete u2's entry as u1 must not delete anything
    const deniedDelete = store.deleteEntry(e2.id, u1.id);
    assert.equal(deniedDelete.length, 0);
    assert.equal(store.getUserEntries(u2.id).length, 1);

    // Deleting own entry succeeds and persists to disk
    const deletedOwn = store.deleteEntry(e1.id, u1.id);
    assert.equal(deletedOwn.length, 1);

    const reloaded = new LocalRelationalStore(storePath);
    assert.equal(reloaded.getUserEntries(u1.id).length, 0);
    assert.equal(reloaded.getUserEntries(u2.id).length, 1);
  });
});
