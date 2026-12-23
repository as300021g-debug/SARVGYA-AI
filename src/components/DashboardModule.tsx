import React, { useState, useEffect, useCallback } from "react";
import {
  Search,
  MessageSquare,
  Zap,
  Layers,
  FlaskConical,
  TrendingUp,
  Briefcase,
  MapPin,
  Tag,
  Brain,
  ShieldCheck,
  Palette,
  GraduationCap,
  Rocket,
  Compass,
  Sun,
  Moon,
  ArrowUp,
  ArrowDown,
  Maximize2,
  Minimize2,
  Eye,
  EyeOff,
  RotateCcw,
  RefreshCw,
  CloudSun,
  SlidersHorizontal,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Globe,
  Youtube,
  Cloud,
  Sparkles,
  Star,
  Braces,
  Headphones,
  Languages,
} from "lucide-react";
import { ActiveTab, ConversationSession, UserProfile } from "../types";
import { SimpleMarkdownBlock } from "./SimpleMarkdownBlock";
import {
  DashboardWidgetConfig,
  DEFAULT_DASHBOARD_WIDGETS,
  DEFAULT_ECOSYSTEM_FAVORITE_IDS,
  moveDashboardWidget,
  toggleDashboardWidget,
  toggleWidgetSpan,
  normalizeDashboardWidgets,
  normalizeEcosystemFavorites,
  formatTabDisplayName,
  getTopUsedTabs,
} from "../lib/dashboardUtils";
import { GOOGLE_ECOSYSTEM_REGISTRY } from "../data/googleEcosystemRegistry";
import { useFirebase } from "../lib/FirebaseContext";
import { DataFreshnessBadge } from "./visual/DataFreshnessBadge";
import { deriveFreshnessStatus } from "../lib/freshnessUtils";
import { authFetch } from "../lib/authFetch";

interface DashboardModuleProps {
  profile: UserProfile;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onOpenChat?: (chatId: string) => void;
  onOpenCommandCenter: () => void;
  usageCounts: Record<string, number>;
}

const WIDGETS_STORAGE_KEY = "sarvagya_dashboard_widgets_v1";

interface WeatherState {
  status: "idle" | "loading" | "ready" | "denied" | "error";
  tempC?: number;
  windKmh?: number;
  locationLabel?: string;
  observedAt?: string;
  message?: string;
}

export const DashboardModule: React.FC<DashboardModuleProps> = ({
  profile,
  theme,
  onToggleTheme,
  onNavigateTab,
  onOpenChat,
  onOpenCommandCenter,
  usageCounts,
}) => {
  const { user, notes } = useFirebase();

  const [widgets, setWidgets] = useState<DashboardWidgetConfig[]>(() => {
    try {
      const saved = localStorage.getItem(WIDGETS_STORAGE_KEY);
      if (saved) return normalizeDashboardWidgets(JSON.parse(saved));
    } catch {}
    return DEFAULT_DASHBOARD_WIDGETS;
  });
  const [customizeMode, setCustomizeMode] = useState(false);

  const [healthData, setHealthData] = useState<any>(null);
  const [providersData, setProvidersData] = useState<Record<string, any> | null>(null);
  const [actionSummary, setActionSummary] = useState<{
    tasks: number;
    pendingApprovals: number;
    emergencyStopActive: boolean;
    workflows: number;
  } | null>(null);
  const [systemCounts, setSystemCounts] = useState<{ memories: number; plugins: number; enabledPlugins: number }>({
    memories: 0,
    plugins: 0,
    enabledPlugins: 0,
  });
  const [recentChats, setRecentChats] = useState<ConversationSession[]>([]);
  const [watchlistQuotes, setWatchlistQuotes] = useState<
    Array<{ ticker: string; price?: number; currency?: string; changePercent?: number; status: string }>
  >([]);
  const [weather, setWeather] = useState<WeatherState>({ status: "idle" });
  const [loadingSnapshot, setLoadingSnapshot] = useState(true);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [snapshotLastRetrievedAt, setSnapshotLastRetrievedAt] = useState<number | null>(null);
  const [briefing, setBriefing] = useState<{
    text: string;
    sources: Array<{ title: string; uri: string }>;
    timestamp: string;
  } | null>(null);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);
  const [ecosystemFavIds, setEcosystemFavIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("sarvagya_ecosystem_favorites_v1");
      if (saved) {
        return normalizeEcosystemFavorites(JSON.parse(saved));
      }
    } catch {}
    return [...DEFAULT_ECOSYSTEM_FAVORITE_IDS];
  });
  const prefsHydratedRef = React.useRef(false);

  // Hydrate server-persisted dashboard preferences for authenticated user
  useEffect(() => {
    let active = true;
    prefsHydratedRef.current = false;
    if (!user) {
      prefsHydratedRef.current = true;
      return;
    }
    authFetch("/api/user/preferences")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d?.preferences) return;
        const prefs = d.preferences;
        if (Array.isArray(prefs.widgets) && prefs.widgets.length > 0) {
          setWidgets(normalizeDashboardWidgets(prefs.widgets));
        }
        if (Array.isArray(prefs.ecosystemFavIds) && prefs.ecosystemFavIds.length > 0) {
          setEcosystemFavIds(normalizeEcosystemFavorites(prefs.ecosystemFavIds));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) prefsHydratedRef.current = true;
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    try {
      localStorage.setItem(WIDGETS_STORAGE_KEY, JSON.stringify(widgets));
    } catch {}
    if (!user || !prefsHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      authFetch("/api/user/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ widgets, ecosystemFavIds }),
      }).catch(() => {});
    }, 450);
    return () => window.clearTimeout(timer);
  }, [widgets, ecosystemFavIds, user]);

  const loadDashboardSnapshot = useCallback(async () => {
    setLoadingSnapshot(true);
    setSnapshotError(null);
    try {
      const [hRes, pRes, aRes, mRes, plRes] = await Promise.allSettled([
        fetch("/api/health").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/models/providers").then((r) => (r.ok ? r.json() : null)),
        user ? authFetch("/api/action-center/state").then((r) => (r.ok ? r.json() : null)) : Promise.resolve(null),
        user ? authFetch("/api/memories").then((r) => (r.ok ? r.json() : null)) : Promise.resolve(null),
        user ? authFetch("/api/plugins").then((r) => (r.ok ? r.json() : null)) : fetch("/api/plugins").then((r) => (r.ok ? r.json() : null)),
      ]);

      if (hRes.status === "fulfilled" && hRes.value) setHealthData(hRes.value);
      if (pRes.status === "fulfilled" && pRes.value?.providers) setProvidersData(pRes.value.providers);
      if (aRes.status === "fulfilled" && aRes.value?.success) {
        const s = aRes.value;
        setActionSummary({
          tasks: Array.isArray(s.tasks) ? s.tasks.length : 0,
          pendingApprovals: Array.isArray(s.approvals)
            ? s.approvals.filter((a: any) => a.status === "PENDING").length
            : 0,
          emergencyStopActive: Boolean(s.policy?.emergencyStopActive),
          workflows: Array.isArray(s.workflows) ? s.workflows.length : 0,
        });
      } else {
        setActionSummary(null);
      }

      const mems = mRes.status === "fulfilled" && Array.isArray(mRes.value?.memories) ? mRes.value.memories : [];
      const pls = plRes.status === "fulfilled" && Array.isArray(plRes.value?.plugins) ? plRes.value.plugins : [];
      setSystemCounts({
        memories: mems.length,
        plugins: pls.length,
        enabledPlugins: pls.filter((p: any) => p.enabled).length,
      });

      try {
        const chatsRaw = localStorage.getItem("sarvagya_chat_sessions_v3");
        if (chatsRaw) {
          const parsed = JSON.parse(chatsRaw);
          if (Array.isArray(parsed)) setRecentChats(parsed.slice(0, 5));
        }
      } catch {}

      // Fetch real watchlist symbols from user's saved portfolio or defaults
      let symbols = ["NVDA", "AAPL", "GOOGL"];
      try {
        const pfRaw = localStorage.getItem("sarvagya_paper_portfolio");
        if (pfRaw) {
          const keys = Object.keys(JSON.parse(pfRaw));
          if (keys.length > 0) symbols = keys.slice(0, 4);
        }
      } catch {}

      const quoteResults = await Promise.all(
        symbols.map(async (sym) => {
          try {
            const res = await fetch(`/api/market/stocks?quoteOnly=true&ticker=${encodeURIComponent(sym)}`);
            if (!res.ok) return { ticker: sym, status: `HTTP ${res.status}` };
            const d = await res.json();
            if (typeof d?.price === "number") {
              return {
                ticker: sym,
                price: d.price,
                currency: d.currency,
                changePercent: d.changePercent,
                status: "LIVE",
              };
            }
            return { ticker: sym, status: "UNAVAILABLE" };
          } catch {
            return { ticker: sym, status: "UNREACHABLE" };
          }
        })
      );
      setWatchlistQuotes(quoteResults);
      if (
        (hRes.status === "fulfilled" && hRes.value) ||
        (aRes.status === "fulfilled" && aRes.value?.success) ||
        (pRes.status === "fulfilled" && pRes.value?.providers)
      ) {
        setSnapshotLastRetrievedAt(Date.now());
      } else {
        setSnapshotError("Backend health/status endpoints failed to respond cleanly.");
      }
    } catch (err: any) {
      setSnapshotError(err?.message || "Failed to refresh dashboard snapshot.");
    } finally {
      setLoadingSnapshot(false);
    }
  }, [user]);

  useEffect(() => {
    loadDashboardSnapshot();
  }, [loadDashboardSnapshot]);

  const handleRequestWeather = () => {
    if (!("geolocation" in navigator)) {
      setWeather({ status: "error", message: "Geolocation API is unavailable in this browser." });
      return;
    }
    setWeather({ status: "loading" });
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = pos.coords.latitude.toFixed(3);
          const lon = pos.coords.longitude.toFixed(3);
          const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m`;
          const res = await fetch(url);
          if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
          const data = await res.json();
          setWeather({
            status: "ready",
            tempC: data?.current?.temperature_2m,
            windKmh: data?.current?.wind_speed_10m,
            locationLabel: `${lat}°, ${lon}°`,
            observedAt: data?.current?.time || new Date().toISOString(),
          });
        } catch (err: any) {
          setWeather({
            status: "error",
            message: err?.message || "Live weather service failed.",
          });
        }
      },
      (err) => {
        setWeather({
          status: "denied",
          message: err.message || "Location permission was denied.",
        });
      },
      { timeout: 8000 }
    );
  };

  const handleGenerateBriefing = async () => {
    setBriefingLoading(true);
    setBriefingError(null);
    try {
      const res = await fetch("/api/briefing/daily", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setBriefing({
        text: data.briefing,
        sources: Array.isArray(data.sources) ? data.sources : [],
        timestamp: data.timestamp || new Date().toISOString(),
      });
    } catch (err: any) {
      setBriefingError(err?.message || "Failed to generate daily briefing.");
    } finally {
      setBriefingLoading(false);
    }
  };

  const quickModules: Array<{ id: ActiveTab; label: string; group: string; icon: React.ReactNode }> = [
    { id: "web-search", label: "Global Web Search", group: "Live Cited Web", icon: <Search className="w-4 h-4 text-cyan-500" /> },
    { id: "ecosystem", label: "Google Ecosystem Hub", group: `${GOOGLE_ECOSYSTEM_REGISTRY.length} Services`, icon: <Globe className="w-4 h-4 text-cyan-500" /> },
    { id: "chat", label: "AI Command Center", group: "25 AI Modes", icon: <MessageSquare className="w-4 h-4 text-cyan-500" /> },
    { id: "workspace", label: "Google Workspace", group: "Drive & Gmail", icon: <Briefcase className="w-4 h-4 text-blue-500" /> },
    { id: "media-hub", label: "YouTube & Photos", group: "Research & Vision", icon: <Youtube className="w-4 h-4 text-rose-500" /> },
    { id: "cloud-dev", label: "Cloud & PageSpeed", group: "Firebase & Web", icon: <Cloud className="w-4 h-4 text-emerald-500" /> },
    { id: "action-center", label: "Action Center", group: "Automation", icon: <Zap className="w-4 h-4 text-amber-500" /> },
    { id: "matrix", label: "Multi-Model Matrix", group: "Compare", icon: <Layers className="w-4 h-4 text-indigo-500" /> },
    { id: "universal", label: "Universal AI Hub", group: "6 Hubs · 13 Ecosystems", icon: <Compass className="w-4 h-4 text-emerald-500" /> },
    { id: "creative", label: "Creative Studio", group: "Image & Media", icon: <Palette className="w-4 h-4 text-rose-500" /> },
    { id: "software-studio", label: "Coding Laboratory", group: "Full-Stack", icon: <SlidersHorizontal className="w-4 h-4 text-sky-500" /> },
    { id: "structured-studio", label: "JSON & Prompt Studio", group: "Schema & Prompts", icon: <Braces className="w-4 h-4 text-cyan-500" /> },
    { id: "student", label: "Student Hub", group: "Education", icon: <GraduationCap className="w-4 h-4 text-violet-500" /> },
    { id: "science", label: "Bioscience Lab", group: "Research", icon: <FlaskConical className="w-4 h-4 text-teal-500" /> },
    { id: "labs", label: "CSV/JSON Analytics & Labs", group: "Data & Simulations", icon: <Compass className="w-4 h-4 text-cyan-500" /> },
    { id: "space", label: "Space & Transit", group: "Live Telemetry", icon: <Rocket className="w-4 h-4 text-blue-500" /> },
    { id: "maps", label: "Maps Explorer", group: "Geospatial", icon: <MapPin className="w-4 h-4 text-emerald-500" /> },
    { id: "stocks", label: "Finance & Quant", group: "Markets", icon: <TrendingUp className="w-4 h-4 text-green-500" /> },
    { id: "buyhatke", label: "BuyHatke Deals", group: "Shopping", icon: <Tag className="w-4 h-4 text-orange-500" /> },
    { id: "vision-lab", label: "Vision Lab", group: "OCR & Bounding Boxes", icon: <Eye className="w-4 h-4 text-cyan-500" /> },
    { id: "live-agent", label: "Voice Agent", group: "Live Audio", icon: <Headphones className="w-4 h-4 text-indigo-500" /> },
    { id: "speech-translate", label: "Translator & TTS", group: "Multilingual Audio", icon: <Languages className="w-4 h-4 text-amber-500" /> },
    { id: "memory", label: "Memory & Knowledge", group: "Persistent Store", icon: <Brain className="w-4 h-4 text-purple-500" /> },
    { id: "security", label: "Security & Integrations", group: "Governance", icon: <ShieldCheck className="w-4 h-4 text-emerald-500" /> },
  ];

  const topShortcuts = getTopUsedTabs(usageCounts, 4);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto w-full space-y-6">
      {/* Hero Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            SARVAGYA AI · Home Dashboard · {user?.displayName || user?.email || profile.name}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            One Intelligence. Infinite Possibilities.
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Unified command hub aggregating real backend health, active autonomous workflows, saved memory, market quotes, and modular workspaces.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenCommandCenter}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 font-semibold text-xs hover:opacity-90 transition whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Universal Search (⌘K)</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab("web-search")}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 text-xs font-semibold whitespace-nowrap transition"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Global Web Search</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab("chat")}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap transition"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>New Conversation</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap transition"
            title="Switch Light / Dark Mode"
          >
            {theme === "dark" ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-indigo-600" />}
            <span>{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
          </button>

          <button
            type="button"
            onClick={() => setCustomizeMode((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium whitespace-nowrap transition ${
              customizeMode
                ? "bg-cyan-600 text-white border-cyan-600"
                : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{customizeMode ? "Done Editing" : "Customize Widgets"}</span>
          </button>

          <button
            type="button"
            onClick={loadDashboardSnapshot}
            disabled={loadingSnapshot}
            aria-label="Refresh Dashboard Data"
            className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loadingSnapshot ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Widget Customizer Tray */}
      {customizeMode && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Widget Visibility, Size &amp; Ordering
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Saved automatically in your browser workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWidgets(DEFAULT_DASHBOARD_WIDGETS)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Layout</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {widgets.map((w, idx) => (
              <div
                key={w.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs"
              >
                <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{w.title}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => setWidgets((prev) => moveDashboardWidget(prev, w.id, "up"))}
                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                    title="Move earlier"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === widgets.length - 1}
                    onClick={() => setWidgets((prev) => moveDashboardWidget(prev, w.id, "down"))}
                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                    title="Move later"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setWidgets((prev) => toggleWidgetSpan(prev, w.id))}
                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                    title={w.span === 2 ? "Shrink to half width" : "Expand full width"}
                  >
                    {w.span === 2 ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWidgets((prev) => toggleDashboardWidget(prev, w.id))}
                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                    title={w.visible ? "Hide widget" : "Show widget"}
                  >
                    {w.visible ? <Eye className="w-3.5 h-3.5 text-emerald-500" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Adaptive Frequently Used Shortcuts (Only shown when real clicks recorded) */}
      {topShortcuts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span className="font-semibold text-slate-800 dark:text-slate-200">Frequently Used:</span>
          {topShortcuts.map((item) => (
            <button
              key={item.tab}
              type="button"
              onClick={() => onNavigateTab(item.tab)}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-cyan-500/50 text-slate-700 dark:text-slate-300 font-medium tabular-nums transition"
            >
              {formatTabDisplayName(item.tab)} · {item.count}
            </button>
          ))}
        </div>
      )}

      {/* Live System Snapshot Freshness Telemetry */}
      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-2">
        <DataFreshnessBadge
          status={deriveFreshnessStatus({
            isLoading: loadingSnapshot,
            hasError: Boolean(snapshotError),
            isLive: Boolean(healthData),
            lastRetrievedAt: snapshotLastRetrievedAt,
          })}
          source="SARVAGYA Backend Health, Action Center & Market Feed"
          lastRetrievedAt={snapshotLastRetrievedAt}
          error={snapshotError}
          onRefresh={loadDashboardSnapshot}
          isRefreshing={loadingSnapshot}
        />
      </div>

      {snapshotError && (
        <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{snapshotError}</span>
        </div>
      )}

      {/* Modular Widget Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {widgets
          .filter((w) => w.visible)
          .map((widget) => {
            const spanClass = widget.span === 2 ? "lg:col-span-2" : "";

            if (widget.id === "module-launcher") {
              return (
                <section
                  key={widget.id}
                  className={`${spanClass} p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4`}
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Universal Module Launcher
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Direct navigation to every specialized SARVAGYA laboratory and workspace.
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                      {quickModules.length} Modules
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
                    {quickModules.map((mod) => (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => onNavigateTab(mod.id)}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-cyan-500/60 text-left transition group"
                      >
                        <div className="flex items-center gap-2">
                          {mod.icon}
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate group-hover:text-cyan-500">
                            {mod.label}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                          {mod.group}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              );
            }

            if (widget.id === "daily-briefing") {
              return (
                <section
                  key={widget.id}
                  className={`${spanClass} p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-cyan-500" />
                      <span>AI Grounded Daily Briefing</span>
                    </h2>
                    <button
                      type="button"
                      onClick={handleGenerateBriefing}
                      disabled={briefingLoading}
                      className="px-3 py-1 rounded-lg bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold disabled:opacity-50"
                    >
                      {briefingLoading ? "Synthesizing..." : briefing ? "Refresh Briefing" : "Generate Live Briefing"}
                    </button>
                  </div>

                  {briefingError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{briefingError}</p>
                  )}

                  {!briefing && !briefingLoading && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                      Click Generate Live Briefing to synthesize today&apos;s verified updates across Google AI, Technology, Science, and Markets via live Google Search grounding.
                    </p>
                  )}

                  {briefingLoading && (
                    <div className="py-6 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-500" />
                      <span>Gathering cited live news &amp; insights...</span>
                    </div>
                  )}

                  {briefing && (
                    <div className="space-y-2.5">
                      <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 max-h-64 overflow-y-auto">
                        <SimpleMarkdownBlock text={briefing.text} />
                      </div>
                      {briefing.sources.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          {briefing.sources.slice(0, 4).map((s, i) => (
                            <a
                              key={i}
                              href={s.uri}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-cyan-600 dark:text-cyan-400 hover:underline"
                            >
                              <span className="truncate max-w-[140px]">{s.title || s.uri}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            }

            if (widget.id === "ecosystem-favorites") {
              const pinnedServices = GOOGLE_ECOSYSTEM_REGISTRY.filter((s) =>
                ecosystemFavIds.includes(s.id)
              ).slice(0, 6);

              return (
                <section
                  key={widget.id}
                  className={`${spanClass} p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                      <span>Google Ecosystem Quick Launch</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigateTab("ecosystem")}
                      className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      Browse All ({GOOGLE_ECOSYSTEM_REGISTRY.length})
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {pinnedServices.map((svc) => (
                      <div
                        key={svc.id}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-2 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => onNavigateTab(svc.internalTab || "ecosystem")}
                          className="min-w-0 text-left hover:text-cyan-500 transition"
                        >
                          <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {svc.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {svc.category}
                          </div>
                        </button>
                        <a
                          href={svc.officialUrl}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Open ${svc.name}`}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-cyan-500 shrink-0"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                </section>
              );
            }

            if (widget.id === "api-health") {
              const providerList = providersData ? Object.values(providersData) : [];
              return (
                <section
                  key={widget.id}
                  className={`${spanClass} p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      API Connections &amp; Model Status
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigateTab("security")}
                      className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      View Security &amp; Integrations
                    </button>
                  </div>

                  {healthData ? (
                    <div className="space-y-2.5 text-xs">
                      <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/80">
                        <span className="text-slate-600 dark:text-slate-400">Backend Status</span>
                        <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {healthData.status} · {healthData.uptimeSeconds}s uptime
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/80">
                        <span className="text-slate-600 dark:text-slate-400">Storage Backend</span>
                        <span className="font-mono text-slate-800 dark:text-slate-200">
                          {healthData.persistence?.cloudSqlMode === "postgresql"
                            ? "postgresql"
                            : "firestore_atomic_json"}
                        </span>
                      </div>
                      {providerList.map((prov: any) => (
                        <div
                          key={prov.provider}
                          className="flex items-center justify-between py-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800/80"
                        >
                          <span className="text-slate-700 dark:text-slate-300 font-medium truncate pr-2">
                            {prov.name}
                          </span>
                          <span
                            className={`font-mono shrink-0 ${
                              prov.isConfigured
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-amber-600 dark:text-amber-400"
                            }`}
                          >
                            {prov.isConfigured ? "Configured" : "API Key Required"}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      Loading live backend connection telemetry...
                    </div>
                  )}
                </section>
              );
            }

            if (widget.id === "active-workflows") {
              return (
                <section
                  key={widget.id}
                  className={`${spanClass} p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Action Center &amp; Workflows
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigateTab("action-center")}
                      className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      Open Action Center
                    </button>
                  </div>

                  {actionSummary ? (
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        <div className="text-slate-500 dark:text-slate-400">Recorded Tasks</div>
                        <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                          {actionSummary.tasks}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        <div className="text-slate-500 dark:text-slate-400">Pending Approvals</div>
                        <div className="text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                          {actionSummary.pendingApprovals}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        <div className="text-slate-500 dark:text-slate-400">Saved Workflows</div>
                        <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                          {actionSummary.workflows}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        <div className="text-slate-500 dark:text-slate-400">Emergency Kill Switch</div>
                        <div
                          className={`text-sm font-bold mt-1.5 ${
                            actionSummary.emergencyStopActive
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-emerald-600 dark:text-emerald-400"
                          }`}
                        >
                          {actionSummary.emergencyStopActive ? "ENGAGED" : "Nominal (Ready)"}
                        </div>
                      </div>
                    </div>
                  ) : !user ? (
                    <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      Sign in with Google to view private Action Center workflows, approvals &amp; kill-switch telemetry.
                    </div>
                  ) : (
                    <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      Loading Action Center telemetry...
                    </div>
                  )}
                </section>
              );
            }

            if (widget.id === "recent-conversations") {
              return (
                <section
                  key={widget.id}
                  className={`${spanClass} p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Recent Conversations
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigateTab("chat")}
                      className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      Open Command Chat
                    </button>
                  </div>

                  {recentChats.length === 0 ? (
                    <div className="py-6 text-center space-y-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No saved conversations yet in local session storage.
                      </p>
                      <button
                        type="button"
                        onClick={() => onNavigateTab("chat")}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-cyan-600 text-white text-xs font-medium"
                      >
                        Start First Chat
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {recentChats.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => (onOpenChat ? onOpenChat(c.id) : onNavigateTab("chat"))}
                          className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:text-cyan-500 transition"
                        >
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {c.title}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                            {c.messages?.length || 0} msgs · {c.model}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              );
            }

            if (widget.id === "productivity-memory") {
              return (
                <section
                  key={widget.id}
                  className={`${spanClass} p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Memory, Plugins &amp; Workspace
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigateTab("memory")}
                      className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      Open Memory Center
                    </button>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between py-1">
                      <span className="text-slate-600 dark:text-slate-400">Saved Server Memories</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {systemCounts.memories} records
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1">
                      <span className="text-slate-600 dark:text-slate-400">Active AI Plugins</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {systemCounts.enabledPlugins} / {systemCounts.plugins} enabled
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1">
                      <span className="text-slate-600 dark:text-slate-400">Google Keep Notes</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {notes.length} notes
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onNavigateTab("plugins")}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:border-cyan-500/50"
                    >
                      Manage Plugins
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateTab("keep")}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:border-cyan-500/50"
                    >
                      Google Keep Notes
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateTab("workspace")}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:border-cyan-500/50"
                    >
                      Google Workspace
                    </button>
                  </div>
                </section>
              );
            }

            if (widget.id === "market-watchlist") {
              return (
                <section
                  key={widget.id}
                  className={`${spanClass} p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Market Watchlist Quotes
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigateTab("stocks")}
                      className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      Open Quant Lab
                    </button>
                  </div>

                  {watchlistQuotes.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      Fetching market quotes...
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {watchlistQuotes.map((q) => (
                        <div key={q.ticker} className="py-2 flex items-center justify-between tabular-nums">
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {q.ticker}
                          </span>
                          {typeof q.price === "number" ? (
                            <div className="flex items-center gap-3 font-mono">
                              <span className="text-slate-900 dark:text-slate-100 font-semibold">
                                {(q.currency || "USD").toUpperCase() === "INR" ? "₹" : "$"}
                                {q.price.toFixed(2)}
                              </span>
                              {typeof q.changePercent === "number" && (
                                <span
                                  className={
                                    q.changePercent >= 0
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-rose-600 dark:text-rose-400"
                                  }
                                >
                                  {q.changePercent >= 0 ? "+" : ""}
                                  {q.changePercent.toFixed(2)}%
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="font-mono text-amber-600 dark:text-amber-400">{q.status}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            }

            if (widget.id === "local-weather") {
              return (
                <section
                  key={widget.id}
                  className={`${spanClass} p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Local Weather (Permission-Gated)
                    </h2>
                    <CloudSun className="w-4 h-4 text-sky-500" />
                  </div>

                  {weather.status === "idle" && (
                    <div className="py-4 space-y-2.5">
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Weather uses live Open-Meteo telemetry only after you explicitly grant location permission.
                      </p>
                      <button
                        type="button"
                        onClick={handleRequestWeather}
                        className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition"
                      >
                        Enable Location Weather
                      </button>
                    </div>
                  )}

                  {weather.status === "loading" && (
                    <div className="py-6 text-xs text-slate-500 dark:text-slate-400">
                      Requesting location &amp; querying Open-Meteo...
                    </div>
                  )}

                  {(weather.status === "denied" || weather.status === "error") && (
                    <div className="py-3 space-y-2 text-xs">
                      <p className="text-amber-600 dark:text-amber-400">{weather.message}</p>
                      <button
                        type="button"
                        onClick={handleRequestWeather}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
                      >
                        Retry Permission
                      </button>
                    </div>
                  )}

                  {weather.status === "ready" && (
                    <div className="space-y-2 text-xs tabular-nums">
                      <div className="flex items-baseline justify-between">
                        <span className="text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono">
                          {weather.tempC}°C
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 font-mono">
                          Wind {weather.windKmh} km/h
                        </span>
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 flex items-center justify-between">
                        <span>Coords: {weather.locationLabel}</span>
                        <a
                          href="https://open-meteo.com/"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline"
                        >
                          Open-Meteo <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  )}
                </section>
              );
            }

            return null;
          })}
      </div>
    </div>
  );
};
