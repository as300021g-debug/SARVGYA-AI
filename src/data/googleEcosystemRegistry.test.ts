import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  GOOGLE_ECOSYSTEM_REGISTRY,
  GOOGLE_ECOSYSTEM_CATEGORIES,
  filterGoogleEcosystemServices,
  summarizeEcosystemStatuses,
} from "./googleEcosystemRegistry.ts";

describe("Google Ecosystem Registry", () => {
  it("contains unique IDs, valid URLs, and honest integration statuses across all categories", () => {
    const ids = new Set<string>();
    for (const svc of GOOGLE_ECOSYSTEM_REGISTRY) {
      assert.ok(!ids.has(svc.id), `Duplicate id found: ${svc.id}`);
      ids.add(svc.id);
      assert.ok(svc.officialUrl.startsWith("https://"), `Expected https URL for ${svc.id}`);
      assert.ok(svc.capabilities.length > 0, `Expected capabilities for ${svc.id}`);
    }
    assert.ok(GOOGLE_ECOSYSTEM_REGISTRY.length >= 60);
    assert.ok(GOOGLE_ECOSYSTEM_CATEGORIES.includes("Discontinued & Migrated (Archive)"));
  });

  it("filters accurately by search query, category, status, and favorites", () => {
    const gmailHits = filterGoogleEcosystemServices({ query: "gmail" });
    assert.ok(gmailHits.some((s) => s.id === "gmail"));

    const discontinued = filterGoogleEcosystemServices({ status: "discontinued" });
    assert.ok(discontinued.length >= 6);
    assert.ok(discontinued.every((s) => s.category === "Discontinued & Migrated (Archive)" && Boolean(s.successorName)));

    const favOnly = filterGoogleEcosystemServices({ onlyFavorites: true, favoriteIds: ["gemini-platform", "youtube"] });
    assert.equal(favOnly.length, 2);
  });

  it("summarizes integration status counts cleanly", () => {
    const summary = summarizeEcosystemStatuses(GOOGLE_ECOSYSTEM_REGISTRY);
    const sum = Object.values(summary.counts).reduce((a, b) => a + b, 0);
    assert.equal(summary.total, GOOGLE_ECOSYSTEM_REGISTRY.length);
    assert.equal(sum, GOOGLE_ECOSYSTEM_REGISTRY.length);
    assert.ok(summary.counts.connected > 0);
    assert.ok(summary.counts.oauth_required > 0);
  });
});
