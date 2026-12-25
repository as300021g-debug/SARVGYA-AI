import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  GLOBAL_SOURCE_CATEGORIES,
  GLOBAL_SOURCE_ENTRIES,
  countGlobalSourcesByStatus,
  filterGlobalSources,
} from "./globalSourcesDirectory.ts";

describe("globalSourcesDirectory", () => {
  it("contains all 17 categories with unique valid HTTPS entries", () => {
    assert.equal(GLOBAL_SOURCE_CATEGORIES.length, 17);
    const ids = new Set<string>();
    const validCategories = new Set(GLOBAL_SOURCE_CATEGORIES.map((c) => c.id));
    for (const entry of GLOBAL_SOURCE_ENTRIES) {
      assert.equal(ids.has(entry.id), false, `Duplicate source id: ${entry.id}`);
      ids.add(entry.id);
      assert.equal(validCategories.has(entry.categoryId), true, `Invalid category for ${entry.id}`);
      assert.match(entry.url, /^https:\/\//, `Expected HTTPS URL for ${entry.id}`);
    }
  });

  it("ensures every category has at least one entry", () => {
    for (const cat of GLOBAL_SOURCE_CATEGORIES) {
      const items = filterGlobalSources("", cat.id);
      assert.ok(items.length >= 1, `Empty category: ${cat.id}`);
    }
  });

  it("filters case-insensitively by name, description, and tag", () => {
    assert.ok(filterGlobalSources("navic", "maps_nav").some((e) => e.id === "gnss-navic"));
    assert.ok(filterGlobalSources("seo", "digital_business_marketing").some((e) => e.id === "marketing-channels"));
    assert.equal(filterGlobalSources("nonexistent-zz-token-123", "all").length, 0);
  });

  it("counts connection statuses accurately", () => {
    const counts = countGlobalSourcesByStatus();
    assert.equal(
      counts.LIVE_API + counts.ACCOUNT_REQUIRED + counts.SEARCH_OR_LINK,
      GLOBAL_SOURCE_ENTRIES.length
    );
    assert.ok(counts.LIVE_API >= 8);
  });
});
