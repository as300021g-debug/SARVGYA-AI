import { ActiveTab } from "../types";

export interface DashboardWidgetConfig {
  id:
    | "api-health"
    | "active-workflows"
    | "recent-conversations"
    | "productivity-memory"
    | "market-watchlist"
    | "local-weather"
    | "daily-briefing"
    | "ecosystem-favorites"
    | "module-launcher";
  title: string;
  visible: boolean;
  span: 1 | 2;
}

export interface WishlistDealItem {
  id: string;
  title: string;
  store: string;
  targetPrice: string;
  searchQuery: string;
  savedAt: string;
}

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetConfig[] = [
  { id: "module-launcher", title: "Universal Module Launcher", visible: true, span: 2 },
  { id: "daily-briefing", title: "AI Grounded Daily Briefing", visible: true, span: 1 },
  { id: "ecosystem-favorites", title: "Google Ecosystem Quick Launch", visible: true, span: 1 },
  { id: "api-health", title: "API Connections & Model Status", visible: true, span: 1 },
  { id: "active-workflows", title: "Action Center & Workflows", visible: true, span: 1 },
  { id: "recent-conversations", title: "Recent Conversations", visible: true, span: 1 },
  { id: "productivity-memory", title: "Memory, Plugins & Workspace", visible: true, span: 1 },
  { id: "market-watchlist", title: "Market Watchlist Quotes", visible: true, span: 1 },
  { id: "local-weather", title: "Local Weather (Permission-Gated)", visible: true, span: 1 },
];

export function moveDashboardWidget(
  widgets: DashboardWidgetConfig[],
  widgetId: DashboardWidgetConfig["id"],
  direction: "up" | "down"
): DashboardWidgetConfig[] {
  const idx = widgets.findIndex((w) => w.id === widgetId);
  if (idx === -1) return widgets;
  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= widgets.length) return widgets;

  const next = [...widgets];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  return next;
}

export function toggleDashboardWidget(
  widgets: DashboardWidgetConfig[],
  widgetId: DashboardWidgetConfig["id"]
): DashboardWidgetConfig[] {
  return widgets.map((w) => (w.id === widgetId ? { ...w, visible: !w.visible } : w));
}

export function toggleWidgetSpan(
  widgets: DashboardWidgetConfig[],
  widgetId: DashboardWidgetConfig["id"]
): DashboardWidgetConfig[] {
  return widgets.map((w) =>
    w.id === widgetId ? { ...w, span: w.span === 2 ? 1 : 2 } : w
  );
}

export function normalizeDashboardWidgets(raw: unknown): DashboardWidgetConfig[] {
  if (!Array.isArray(raw)) return DEFAULT_DASHBOARD_WIDGETS;
  const byId = new Map<string, DashboardWidgetConfig>();
  for (const item of raw) {
    if (
      item &&
      typeof item === "object" &&
      typeof (item as any).id === "string" &&
      DEFAULT_DASHBOARD_WIDGETS.some((d) => d.id === (item as any).id)
    ) {
      const def = DEFAULT_DASHBOARD_WIDGETS.find((d) => d.id === (item as any).id)!;
      byId.set(def.id, {
        id: def.id,
        title: def.title,
        visible: typeof (item as any).visible === "boolean" ? (item as any).visible : def.visible,
        span: (item as any).span === 2 ? 2 : 1,
      });
    }
  }
  const ordered = Array.from(byId.values());
  for (const def of DEFAULT_DASHBOARD_WIDGETS) {
    if (!byId.has(def.id)) {
      ordered.push({ ...def });
    }
  }
  return ordered;
}

export function getTopUsedTabs(
  usageCounts: Record<string, number>,
  limit = 5
): Array<{ tab: ActiveTab; count: number }> {
  return Object.entries(usageCounts || {})
    .filter(([, count]) => typeof count === "number" && count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([tab, count]) => ({ tab: tab as ActiveTab, count }));
}

export function sanitizeWishlistItem(input: {
  title: string;
  store?: string;
  targetPrice?: string;
  searchQuery: string;
}): WishlistDealItem {
  return {
    id: `wish-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title.trim().slice(0, 120) || "Saved Deal Watch",
    store: (input.store || "Multi-Retailer").trim().slice(0, 60),
    targetPrice: (input.targetPrice || "Best Verified Offer").trim().slice(0, 40),
    searchQuery: input.searchQuery.trim().slice(0, 200),
    savedAt: new Date().toISOString(),
  };
}

export const DEFAULT_ECOSYSTEM_FAVORITE_IDS = [
  "google-search",
  "gemini-platform",
  "gmail",
  "google-drive",
  "google-maps",
  "youtube",
] as const;

export function normalizeEcosystemFavorites(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_ECOSYSTEM_FAVORITE_IDS];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const mapped = trimmed === "gemini-api" ? "gemini-platform" : trimmed;
    if (!seen.has(mapped)) {
      seen.add(mapped);
      out.push(mapped);
    }
  }
  return out.length > 0 ? out : [...DEFAULT_ECOSYSTEM_FAVORITE_IDS];
}

export const TAB_DISPLAY_LABELS: Record<ActiveTab, string> = {
  dashboard: "Home Dashboard",
  "web-search": "Global Web Search",
  ecosystem: "Google Ecosystem",
  "media-hub": "YouTube & Photos",
  "cloud-dev": "Cloud & Dev",
  chat: "Standard Chat",
  astra: "Astra Mode",
  "omni-core": "Omni Core",
  "vision-lab": "Vision Lab",
  "live-agent": "Voice Agent",
  creative: "Creative Studio",
  "agent-workbench": "Agent Workbench",
  "software-studio": "Software Studio",
  "speech-translate": "Translator",
  mcp: "MCP & Automation",
  universal: "Universal Hub",
  matrix: "Model Matrix",
  science: "Bioscience Lab",
  student: "Student Hub",
  stocks: "Stocks & Quant",
  buyhatke: "BuyHatke Deals",
  workspace: "Google Workspace",
  maps: "Maps Explorer",
  space: "Space & Transit",
  labs: "Interactive Labs",
  business: "Job & Business",
  memory: "AI Memory",
  plugins: "AI Plugins",
  evolution: "System HUD",
  security: "Security & Privacy",
  keep: "Google Keep Notes",
  "action-center": "Action Center",
  "structured-studio": "JSON & Prompt Studio",
};

export function formatTabDisplayName(tab: ActiveTab | string): string {
  return TAB_DISPLAY_LABELS[tab as ActiveTab] || String(tab);
}
