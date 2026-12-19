import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_DASHBOARD_WIDGETS,
  DEFAULT_ECOSYSTEM_FAVORITE_IDS,
  moveDashboardWidget,
  toggleDashboardWidget,
  toggleWidgetSpan,
  normalizeDashboardWidgets,
  getTopUsedTabs,
  sanitizeWishlistItem,
  normalizeEcosystemFavorites,
  formatTabDisplayName,
} from "./dashboardUtils.ts";

test("dashboardUtils moves, toggles, and resizes widgets deterministically", () => {
  const secondBefore = DEFAULT_DASHBOARD_WIDGETS[1].id;
  const movedDown = moveDashboardWidget(DEFAULT_DASHBOARD_WIDGETS, "module-launcher", "down");
  assert.equal(movedDown[0].id, secondBefore);
  assert.equal(movedDown[1].id, "module-launcher");

  // Moving first item up or last item down is a safe no-op
  assert.equal(moveDashboardWidget(movedDown, secondBefore, "up")[0].id, secondBefore);

  const toggled = toggleDashboardWidget(DEFAULT_DASHBOARD_WIDGETS, "local-weather");
  const weather = toggled.find((w) => w.id === "local-weather");
  assert.equal(weather?.visible, false);

  const resized = toggleWidgetSpan(DEFAULT_DASHBOARD_WIDGETS, "api-health");
  assert.equal(resized.find((w) => w.id === "api-health")?.span, 2);
});

test("normalizeDashboardWidgets preserves saved order and backfills missing widgets", () => {
  const partial = [{ id: "market-watchlist", visible: false, span: 2 }, { id: "unknown-widget", visible: true }];
  const normalized = normalizeDashboardWidgets(partial);
  assert.equal(normalized[0].id, "market-watchlist");
  assert.equal(normalized[0].visible, false);
  assert.equal(normalized[0].span, 2);
  assert.equal(normalized.length, DEFAULT_DASHBOARD_WIDGETS.length);
  assert.ok(!normalized.some((w) => (w.id as string) === "unknown-widget"));
});

test("getTopUsedTabs ranks non-zero usage counts accurately", () => {
  const top = getTopUsedTabs({ chat: 12, workspace: 3, science: 7, empty: 0 }, 2);
  assert.deepEqual(top, [
    { tab: "chat", count: 12 },
    { tab: "science", count: 7 },
  ]);
});

test("sanitizeWishlistItem enforces bounded clean strings", () => {
  const item = sanitizeWishlistItem({
    title: "   Sony WH-1000XM5 Headphones   ",
    store: "Amazon India",
    targetPrice: "₹24,990",
    searchQuery: "Sony WH-1000XM5 deals",
  });
  assert.equal(item.title, "Sony WH-1000XM5 Headphones");
  assert.equal(item.store, "Amazon India");
  assert.equal(item.targetPrice, "₹24,990");
  assert.ok(item.id.startsWith("wish-"));
});

test("normalizeEcosystemFavorites migrates legacy gemini-api id and preserves defaults", () => {
  assert.deepEqual(normalizeEcosystemFavorites(null), [...DEFAULT_ECOSYSTEM_FAVORITE_IDS]);
  assert.deepEqual(
    normalizeEcosystemFavorites(["google-search", "gemini-api", "gemini-platform", "gmail"]),
    ["google-search", "gemini-platform", "gmail"]
  );
});

test("formatTabDisplayName returns human-readable workspace names", () => {
  assert.equal(formatTabDisplayName("dashboard"), "Home Dashboard");
  assert.equal(formatTabDisplayName("web-search"), "Global Web Search");
  assert.equal(formatTabDisplayName("action-center"), "Action Center");
});
