import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  ExternalLink,
  Globe,
  CheckCircle2,
  KeyRound,
  Link2,
  Loader2,
  AlertCircle,
  X,
  Compass,
  RefreshCw,
  Activity,
} from "lucide-react";
import {
  GLOBAL_SOURCE_CATEGORIES,
  GLOBAL_SOURCE_ENTRIES,
  GlobalSourceCategoryId,
  GlobalSourceConnectionStatus,
  GlobalSourceEntry,
  countGlobalSourcesByStatus,
  filterGlobalSources,
} from "../../data/globalSourcesDirectory";
import { SimpleMarkdownBlock } from "../SimpleMarkdownBlock";

interface WebSearchSourceResult {
  title: string;
  url: string;
  snippet?: string;
}

interface LiveLookupState {
  entry: GlobalSourceEntry;
  loading: boolean;
  error: string | null;
  summary: string | null;
  results: WebSearchSourceResult[];
  timestamp: string | null;
  modelUsed: string | null;
}

interface LivePulseData {
  timestamp: string;
  fx: { base: string; date: string; rates: Record<string, number>; source: string } | null;
  crypto: { btcUsd: number; btc24h: number; ethUsd: number; solUsd: number; source: string } | null;
  spaceHeadline: { title: string; url: string; newsSite: string; publishedAt: string } | null;
  nextLaunch: { name: string; net: string; provider: string; status: string } | null;
  hackerNewsTop: { title: string; url: string; score: number } | null;
  knowledgeCollector: { totalArticles: number; activeFeedsCount: number; lastPolledAt: string };
}

const STATUS_META: Record<
  GlobalSourceConnectionStatus,
  { label: string; shortLabel: string; badgeClass: string; icon: React.ReactNode }
> = {
  LIVE_API: {
    label: "Live in App",
    shortLabel: "LIVE API",
    badgeClass:
      "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    icon: <CheckCircle2 className="w-3 h-3 shrink-0" />,
  },
  ACCOUNT_REQUIRED: {
    label: "Key / Sign-in",
    shortLabel: "KEY / AUTH",
    badgeClass:
      "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    icon: <KeyRound className="w-3 h-3 shrink-0" />,
  },
  SEARCH_OR_LINK: {
    label: "Web Link & Search",
    shortLabel: "WEB LINK",
    badgeClass:
      "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
    icon: <Link2 className="w-3 h-3 shrink-0" />,
  },
};

export const GlobalSourcesDirectoryPanel: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<GlobalSourceCategoryId | "all">("all");
  const [statusFilter, setStatusFilter] = useState<GlobalSourceConnectionStatus | "all">("all");
  const [lookup, setLookup] = useState<LiveLookupState | null>(null);
  const [pulse, setPulse] = useState<LivePulseData | null>(null);
  const [pulseLoading, setPulseLoading] = useState(false);
  const [pulseError, setPulseError] = useState<string | null>(null);
  const lookupPanelRef = useRef<HTMLDivElement | null>(null);

  const loadLivePulse = useCallback(async (forceRefresh = false) => {
    setPulseLoading(true);
    setPulseError(null);
    try {
      const res = await fetch(forceRefresh ? "/api/sources/live-pulse?refresh=true" : "/api/sources/live-pulse");
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setPulse(data);
    } catch (err: any) {
      setPulseError(err?.message || "Live pulse unavailable");
    } finally {
      setPulseLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLivePulse(false);
  }, [loadLivePulse]);

  useEffect(() => {
    if (!lookup) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLookup(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lookup]);

  const totalCounts = useMemo(() => countGlobalSourcesByStatus(GLOBAL_SOURCE_ENTRIES), []);

  const categoryLabelMap = useMemo(() => {
    const map = new Map<GlobalSourceCategoryId, string>();
    for (const cat of GLOBAL_SOURCE_CATEGORIES) {
      map.set(cat.id, cat.label);
    }
    return map;
  }, []);

  const filteredEntries = useMemo(() => {
    const base = filterGlobalSources(searchQuery, selectedCategory);
    if (statusFilter === "all") return base;
    return base.filter((entry) => entry.connectionStatus === statusFilter);
  }, [searchQuery, selectedCategory, statusFilter]);

  const activeCategoryMeta = useMemo(
    () =>
      selectedCategory === "all"
        ? null
        : GLOBAL_SOURCE_CATEGORIES.find((c) => c.id === selectedCategory) || null,
    [selectedCategory]
  );

  const handleAskLiveWeb = async (entry: GlobalSourceEntry) => {
    setLookup({
      entry,
      loading: true,
      error: null,
      summary: null,
      results: [],
      timestamp: null,
      modelUsed: null,
    });

    requestAnimationFrame(() => {
      lookupPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });

    try {
      const response = await fetch("/api/web/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `${entry.name} latest updates and official overview`,
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        throw new Error(data?.error || `Live search returned HTTP ${response.status}`);
      }

      setLookup({
        entry,
        loading: false,
        error: null,
        summary: typeof data.summary === "string" ? data.summary : "No summary text returned.",
        results: Array.isArray(data.results)
          ? data.results.filter(
              (item: any): item is WebSearchSourceResult =>
                item && typeof item.url === "string" && item.url.startsWith("https://")
            )
          : [],
        timestamp: typeof data.timestamp === "string" ? data.timestamp : new Date().toISOString(),
        modelUsed: typeof data.modelUsed === "string" ? data.modelUsed : null,
      });
    } catch (err: any) {
      setLookup({
        entry,
        loading: false,
        error: err?.message || "Failed to reach live web search service.",
        summary: null,
        results: [],
        timestamp: null,
        modelUsed: null,
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Public Sources Pulse Strip */}
      <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-emerald-500/30 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <Activity className="w-3.5 h-3.5 shrink-0" />
            <span>Live Public Sources Pulse</span>
            {pulse && (
              <span className="text-[10px] font-mono font-normal text-slate-500 dark:text-slate-400">
                {pulse.knowledgeCollector.totalArticles} articles • {pulse.knowledgeCollector.activeFeedsCount} live RSS feeds
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => loadLivePulse(true)}
            disabled={pulseLoading}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${pulseLoading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        {pulseError && (
          <div className="text-[11px] text-rose-600 dark:text-rose-400">{pulseError}</div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">USD / INR (ECB)</div>
            <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
              {pulse?.fx?.rates?.INR ? `₹${pulse.fx.rates.INR.toFixed(2)}` : pulseLoading ? "..." : "Unavailable"}
            </div>
            <div className="text-[10px] font-mono text-slate-500 truncate">
              {pulse?.fx?.rates
                ? `EUR ${pulse.fx.rates.EUR?.toFixed(2) ?? "-"} • GBP ${pulse.fx.rates.GBP?.toFixed(2) ?? "-"}`
                : "Frankfurter API"}
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Bitcoin (CoinGecko)</div>
            <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
              {pulse?.crypto?.btcUsd
                ? `$${pulse.crypto.btcUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}`
                : pulseLoading
                ? "..."
                : "Unavailable"}
            </div>
            <div className="text-[10px] font-mono text-slate-500 truncate">
              {pulse?.crypto
                ? `${pulse.crypto.btc24h >= 0 ? "+" : ""}${pulse.crypto.btc24h.toFixed(1)}% • ETH $${Math.round(pulse.crypto.ethUsd).toLocaleString("en-US")}${pulse.crypto.solUsd ? ` • SOL $${Math.round(pulse.crypto.solUsd).toLocaleString("en-US")}` : ""}`
                : "Spot USD"}
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 min-w-0">
            <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Next Rocket Launch</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate" title={pulse?.nextLaunch?.name}>
              {pulse?.nextLaunch?.name || (pulseLoading ? "..." : "Unavailable")}
            </div>
            {pulse?.spaceHeadline?.url ? (
              <a
                href={pulse.spaceHeadline.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-[10px] text-cyan-700 dark:text-cyan-400 hover:underline truncate"
                title={pulse.spaceHeadline.title}
              >
                {pulse.spaceHeadline.title}
              </a>
            ) : (
              <div className="text-[10px] text-slate-500 truncate">
                {pulse?.nextLaunch?.provider || "Launch Library 2"}
              </div>
            )}
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 min-w-0">
            <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Top Hacker News</div>
            {pulse?.hackerNewsTop ? (
              <a
                href={pulse.hackerNewsTop.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block font-semibold text-cyan-700 dark:text-cyan-400 hover:underline mt-0.5 truncate"
                title={pulse.hackerNewsTop.title}
              >
                {pulse.hackerNewsTop.title}
              </a>
            ) : (
              <div className="font-semibold text-slate-500 mt-0.5">{pulseLoading ? "..." : "Unavailable"}</div>
            )}
            <div className="text-[10px] font-mono text-slate-500">
              {pulse?.hackerNewsTop ? `${pulse.hackerNewsTop.score} pts` : "HN Firebase API"}
            </div>
          </div>
        </div>
      </div>

      {/* Header & Honest Scope Summary */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Compass className="w-5 h-5 text-cyan-600 dark:text-cyan-400 shrink-0" />
              Global Services &amp; Sources Directory
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
              Searchable catalog of <span className="font-semibold text-slate-900 dark:text-slate-200">{GLOBAL_SOURCE_ENTRIES.length}</span>{" "}
              major platforms, agencies, exchanges, and digital-service taxonomies across{" "}
              <span className="font-semibold text-slate-900 dark:text-slate-200">{GLOBAL_SOURCE_CATEGORIES.length}</span>{" "}
              categories. Third-party accounts (streaming, messaging, mail, banks, and paid APIs) are never auto-connected—status badges show exactly what is live in this app versus official links with live web search.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "LIVE_API" ? "all" : "LIVE_API")}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                statusFilter === "LIVE_API"
                  ? "bg-emerald-600 text-white border-emerald-500 shadow-sm"
                  : STATUS_META.LIVE_API.badgeClass
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{totalCounts.LIVE_API} Live in App</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setStatusFilter(statusFilter === "ACCOUNT_REQUIRED" ? "all" : "ACCOUNT_REQUIRED")
              }
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                statusFilter === "ACCOUNT_REQUIRED"
                  ? "bg-amber-600 text-white border-amber-500 shadow-sm"
                  : STATUS_META.ACCOUNT_REQUIRED.badgeClass
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>{totalCounts.ACCOUNT_REQUIRED} Key / Sign-in</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setStatusFilter(statusFilter === "SEARCH_OR_LINK" ? "all" : "SEARCH_OR_LINK")
              }
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                statusFilter === "SEARCH_OR_LINK"
                  ? "bg-sky-600 text-white border-sky-500 shadow-sm"
                  : STATUS_META.SEARCH_OR_LINK.badgeClass
              }`}
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span>{totalCounts.SEARCH_OR_LINK} Web Link &amp; Search</span>
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${GLOBAL_SOURCE_ENTRIES.length} platforms, agencies, exchanges, or topics...`}
            aria-label="Search global services and sources"
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg pl-10 pr-10 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear directory search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Category Filter Chips */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all whitespace-nowrap ${
              selectedCategory === "all"
                ? "bg-cyan-600 text-white border-cyan-500 shadow-sm"
                : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            All ({GLOBAL_SOURCE_ENTRIES.length})
          </button>
          {GLOBAL_SOURCE_CATEGORIES.map((category) => {
            const active = selectedCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => setSelectedCategory(category.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all whitespace-nowrap ${
                  active
                    ? "bg-cyan-600 text-white border-cyan-500 shadow-sm"
                    : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {category.label}
              </button>
            );
          })}
        </div>

        {/* Active Filter Context Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800/80">
          <span>
            Showing{" "}
            <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
              {filteredEntries.length}
            </span>{" "}
            {filteredEntries.length === 1 ? "source" : "sources"}
            {activeCategoryMeta ? ` in ${activeCategoryMeta.label}` : ""}
            {statusFilter !== "all" ? ` • ${STATUS_META[statusFilter].label}` : ""}
          </span>
          {(selectedCategory !== "all" || statusFilter !== "all" || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory("all");
                setStatusFilter("all");
                setSearchQuery("");
              }}
              className="text-cyan-600 dark:text-cyan-400 hover:underline font-semibold"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Live Web Search Lookup Drawer */}
      {lookup && (
        <div
          ref={lookupPanelRef}
          className="scroll-mt-28 p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900 border border-cyan-500/40 shadow-lg space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Globe className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                  Live Web Lookup: {lookup.entry.name}
                </h3>
                {lookup.modelUsed && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    {lookup.modelUsed}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Query: &ldquo;{lookup.entry.name} latest updates and official overview&rdquo;
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLookup(null)}
              aria-label="Close live web lookup"
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {lookup.loading && (
            <div className="flex items-center gap-2.5 py-6 justify-center text-xs sm:text-sm text-cyan-700 dark:text-cyan-300">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Searching the live web for {lookup.entry.name}...</span>
            </div>
          )}

          {!lookup.loading && lookup.error && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{lookup.error}</span>
            </div>
          )}

          {!lookup.loading && !lookup.error && lookup.summary && (
            <div className="space-y-3">
              <div className="max-h-[300px] overflow-y-auto pr-2 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                <SimpleMarkdownBlock text={lookup.summary} />
              </div>

              {lookup.results.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Sources ({lookup.results.length})
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {lookup.results.slice(0, 6).map((item) => (
                      <a
                        key={item.url}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 transition-colors flex items-start justify-between gap-2 group"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-cyan-600 dark:group-hover:text-cyan-400 truncate">
                            {item.title || item.url}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 truncate">
                            {item.url}
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-cyan-500 shrink-0 mt-0.5" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Results Grid */}
      {filteredEntries.length === 0 ? (
        <div className="p-8 rounded-xl bg-white dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            No matching sources found
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Try a different keyword or clear the category/status filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory("all");
              setStatusFilter("all");
              setSearchQuery("");
            }}
            className="inline-flex items-center px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition-colors"
          >
            Clear all filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredEntries.map((entry) => {
            const status = STATUS_META[entry.connectionStatus];
            const isLookingUp = lookup?.entry.id === entry.id && lookup.loading;
            return (
              <div
                key={entry.id}
                className="p-4 rounded-xl bg-white dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/40 transition-all flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      {entry.name}
                    </h3>
                    <span
                      className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono font-bold ${status.badgeClass}`}
                    >
                      {status.icon}
                      {status.shortLabel}
                    </span>
                  </div>

                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {categoryLabelMap.get(entry.categoryId)}
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {entry.description}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <a
                    href={entry.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <span>Official Site</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                  <button
                    type="button"
                    onClick={() => handleAskLiveWeb(entry)}
                    disabled={isLookingUp}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {isLookingUp ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>Searching...</span>
                      </>
                    ) : (
                      <>
                        <Globe className="w-3.5 h-3.5 shrink-0" />
                        <span>Ask Live Web</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
