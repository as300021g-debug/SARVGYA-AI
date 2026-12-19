import React, { useMemo, useState, useEffect } from "react";
import {
  Search,
  Star,
  ExternalLink,
  CheckCircle2,
  KeyRound,
  Settings,
  AlertCircle,
  Globe,
  Archive,
  X,
  ArrowRight,
  Sparkles,
  BookOpen,
  ShieldCheck,
  Power,
  RefreshCw,
} from "lucide-react";
import { ActiveTab } from "../types";
import {
  EcosystemCategory,
  GOOGLE_ECOSYSTEM_CATEGORIES,
  GOOGLE_ECOSYSTEM_REGISTRY,
  GoogleEcosystemService,
  filterGoogleEcosystemServices,
} from "../data/googleEcosystemRegistry";
import { useFirebase } from "../lib/FirebaseContext";
import {
  ALL_CONNECTION_STATES,
  CONNECTION_STATE_META,
  EcosystemConnectionState,
  resolveEcosystemConnectionState,
} from "../lib/ecosystemStatus";
import { recordActivityEvent } from "../lib/activityLog";
import {
  DEFAULT_ECOSYSTEM_FAVORITE_IDS,
  normalizeEcosystemFavorites,
} from "../lib/dashboardUtils";
import { validateClientMapsKey } from "../lib/envConfigUtils";

interface GoogleEcosystemHubProps {
  onNavigateTab: (tab: ActiveTab) => void;
  onAskGemini?: (prompt: string) => void;
}

const FAVORITES_STORAGE_KEY = "sarvagya_ecosystem_favorites_v1";
const DISCONNECTED_STORAGE_KEY = "sarvagya_ecosystem_disconnected_v1";
const DISABLED_SCOPES_KEY = "sarvagya_disabled_workspace_scopes_v1";

export const GoogleEcosystemHub: React.FC<GoogleEcosystemHubProps> = ({
  onNavigateTab,
  onAskGemini,
}) => {
  const { user, accessToken, signIn, disconnectWorkspaceAccess, isAuthLoading } = useFirebase();

  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<EcosystemCategory | "ALL">("ALL");
  const [selectedState, setSelectedState] = useState<EcosystemConnectionState | "ALL">("ALL");
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (saved) {
        return normalizeEcosystemFavorites(JSON.parse(saved));
      }
    } catch {}
    return [...DEFAULT_ECOSYSTEM_FAVORITE_IDS];
  });

  const [disconnectedIds, setDisconnectedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(DISCONNECTED_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [unavailableIds, setUnavailableIds] = useState<string[]>([]);
  const [disabledWorkspaceModules, setDisabledWorkspaceModules] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(DISABLED_SCOPES_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {}
    return {};
  });

  const [selectedService, setSelectedService] = useState<GoogleEcosystemService | null>(null);
  const [testingServiceId, setTestingServiceId] = useState<string | null>(null);
  const [serviceTestFeedback, setServiceTestFeedback] = useState<Record<string, { ok: boolean; msg: string }>>({});

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoriteIds));
    } catch {}
  }, [favoriteIds]);

  useEffect(() => {
    try {
      localStorage.setItem(DISCONNECTED_STORAGE_KEY, JSON.stringify(disconnectedIds));
    } catch {}
  }, [disconnectedIds]);

  useEffect(() => {
    const onStorageSync = () => {
      try {
        const raw = localStorage.getItem(DISABLED_SCOPES_KEY);
        setDisabledWorkspaceModules(raw ? JSON.parse(raw) : {});
      } catch {}
    };
    window.addEventListener("storage", onStorageSync);
    return () => window.removeEventListener("storage", onStorageSync);
  }, []);

  const mapsKey = String((import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || "").trim();
  const hasMapsKey = validateClientMapsKey(mapsKey).valid;

  const resolutionCtx = useMemo(
    () => ({
      hasOAuthToken: Boolean(accessToken),
      hasFirebaseUser: Boolean(user),
      hasMapsKey,
      disconnectedServiceIds: disconnectedIds,
      unavailableServiceIds: unavailableIds,
      disabledWorkspaceModules,
    }),
    [accessToken, user, hasMapsKey, disconnectedIds, unavailableIds, disabledWorkspaceModules]
  );

  const toggleFavorite = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setFavoriteIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleServiceDisconnect = (service: GoogleEcosystemService) => {
    const isCurrentlyDisconnected = disconnectedIds.includes(service.id);
    setDisconnectedIds((prev) =>
      isCurrentlyDisconnected ? prev.filter((x) => x !== service.id) : [...prev, service.id]
    );
    recordActivityEvent(
      "ecosystem",
      isCurrentlyDisconnected ? "Service Reconnected" : "Service Disconnected",
      `${service.name} (${service.id})`
    );
  };

  const handleTestServiceHealth = async (service: GoogleEcosystemService) => {
    setTestingServiceId(service.id);
    try {
      const res = await fetch("/api/health");
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setUnavailableIds((prev) => Array.from(new Set([...prev, service.id])));
        setServiceTestFeedback((prev) => ({
          ...prev,
          [service.id]: { ok: false, msg: `Backend health check returned HTTP ${res.status}` },
        }));
      } else {
        setUnavailableIds((prev) => prev.filter((id) => id !== service.id));
        const resolved = resolveEcosystemConnectionState(service, {
          ...resolutionCtx,
          unavailableServiceIds: unavailableIds.filter((id) => id !== service.id),
        });
        setServiceTestFeedback((prev) => ({
          ...prev,
          [service.id]: {
            ok: resolved.state === "connected",
            msg: `${CONNECTION_STATE_META[resolved.state].label}: ${resolved.reason}`,
          },
        }));
      }
    } catch (err: any) {
      setUnavailableIds((prev) => Array.from(new Set([...prev, service.id])));
      setServiceTestFeedback((prev) => ({
        ...prev,
        [service.id]: { ok: false, msg: err?.message || "Endpoint unreachable" },
      }));
    } finally {
      setTestingServiceId(null);
    }
  };

  const resolvedMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof resolveEcosystemConnectionState>>();
    for (const svc of GOOGLE_ECOSYSTEM_REGISTRY) {
      map.set(svc.id, resolveEcosystemConnectionState(svc, resolutionCtx));
    }
    return map;
  }, [resolutionCtx]);

  const filteredServices = useMemo(() => {
    return filterGoogleEcosystemServices({
      query,
      category: selectedCategory,
      onlyFavorites,
      favoriteIds,
    }).filter((svc) => {
      if (selectedState === "ALL") return true;
      return resolvedMap.get(svc.id)?.state === selectedState;
    });
  }, [query, selectedCategory, selectedState, onlyFavorites, favoriteIds, resolvedMap]);

  const stateCounts = useMemo(() => {
    const counts: Record<EcosystemConnectionState, number> = {
      connected: 0,
      not_connected: 0,
      authentication_required: 0,
      api_key_required: 0,
      additional_permission_required: 0,
      billing_or_quota_required: 0,
      not_supported: 0,
      temporarily_unavailable: 0,
    };
    for (const svc of GOOGLE_ECOSYSTEM_REGISTRY) {
      const st = resolvedMap.get(svc.id)?.state || "not_supported";
      counts[st] = (counts[st] || 0) + 1;
    }
    return counts;
  }, [resolvedMap]);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto w-full space-y-6">
      {/* Header & Honest Connectivity Summary */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            SARVAGYA AI · Universal Google &amp; Alphabet Ecosystem Directory
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Google Ecosystem App Hub
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            Verified directory of Google LLC, DeepMind, Alphabet Inc., and archive services—live-checked against all 8 real connection, auth, permission, and billing states.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {accessToken ? (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                <span>Workspace OAuth Connected ({user?.email || "Active"})</span>
              </div>
              <button
                type="button"
                onClick={() => disconnectWorkspaceAccess()}
                className="px-3 py-2 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold transition"
              >
                Disconnect OAuth
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signIn({ includeWorkspaceScopes: true })}
              disabled={isAuthLoading}
              className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 font-semibold text-xs hover:opacity-90 transition disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{isAuthLoading ? "Connecting..." : "Connect Google OAuth"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateTab("workspace")}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition"
          >
            <span>Open Workspace Hub</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Indexed Services</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {GOOGLE_ECOSYSTEM_REGISTRY.length}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Connected</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {stateCounts.connected}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Auth / Key / Billing Setup</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {stateCounts.authentication_required +
              stateCounts.api_key_required +
              stateCounts.additional_permission_required +
              stateCounts.billing_or_quota_required}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Pinned Favorites</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-cyan-600 dark:text-cyan-400 mt-1">
            {favoriteIds.length}
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Google Search, Gmail, Drive, Kubernetes, Waymo, Stadia, Firebase..."
              className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-cyan-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            aria-label="Filter by category"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value as EcosystemCategory | "ALL")}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            <option value="ALL">All Categories ({GOOGLE_ECOSYSTEM_CATEGORIES.length})</option>
            {GOOGLE_ECOSYSTEM_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyFavorites((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap transition ${
              onlyFavorites
                ? "bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300"
                : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${onlyFavorites ? "fill-amber-400 text-amber-400" : ""}`} />
            <span>Favorites</span>
          </button>
        </div>

        {/* All 8 Canonical Connection State Filters */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedState("ALL")}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap border transition ${
              selectedState === "ALL"
                ? "bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 border-transparent"
                : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300"
            }`}
          >
            All States ({GOOGLE_ECOSYSTEM_REGISTRY.length})
          </button>
          {ALL_CONNECTION_STATES.map((st) => {
            const active = selectedState === st;
            const meta = CONNECTION_STATE_META[st];
            return (
              <button
                key={st}
                type="button"
                onClick={() => setSelectedState(st)}
                title={meta.shortDesc}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap border transition ${
                  active
                    ? "bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 border-transparent"
                    : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300"
                }`}
              >
                {meta.label} ({stateCounts[st]})
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span>
          Showing{" "}
          <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
            {filteredServices.length}
          </span>{" "}
          matching services
        </span>
        {(query || selectedCategory !== "ALL" || selectedState !== "ALL" || onlyFavorites) && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSelectedCategory("ALL");
              setSelectedState("ALL");
              setOnlyFavorites(false);
            }}
            className="text-cyan-600 dark:text-cyan-400 hover:underline font-medium"
          >
            Reset all filters
          </button>
        )}
      </div>

      {/* Services Grid */}
      {filteredServices.length === 0 ? (
        <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-2">
          <Globe className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No matching Google or Alphabet service found
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Try resetting connection state filters or search keywords.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredServices.map((service) => {
            const resolved = resolvedMap.get(service.id)!;
            const meta = CONNECTION_STATE_META[resolved.state];
            const isFav = favoriteIds.includes(service.id);

            return (
              <div
                key={service.id}
                onClick={() => setSelectedService(service)}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-cyan-500/60 transition cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {service.name}
                      </h2>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {service.parentCompany} · {service.subcategory}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => toggleFavorite(service.id, e)}
                      aria-label={isFav ? `Unfavorite ${service.name}` : `Favorite ${service.name}`}
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          isFav ? "fill-amber-400 text-amber-400" : "text-slate-400"
                        }`}
                      />
                    </button>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {service.description}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                  <span className={`px-2 py-0.5 rounded text-[11px] font-medium border truncate ${meta.badgeClass}`}>
                    {meta.label}
                  </span>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {service.internalTab && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigateTab(service.internalTab!);
                        }}
                        className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-800 hover:bg-cyan-600 text-white text-[11px] font-medium transition"
                      >
                        Open Hub
                      </button>
                    )}
                    <a
                      href={service.officialUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Visit official site for ${service.name}`}
                      className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-cyan-500/60"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Guided Connection, Setup & Capabilities Drawer */}
      {selectedService && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setSelectedService(null)}
        >
          <aside
            className="w-full max-w-lg h-full bg-white dark:bg-slate-950 border-l border-slate-200 dark:border-slate-800 p-6 overflow-y-auto space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const resolved = resolvedMap.get(selectedService.id)!;
              const meta = CONNECTION_STATE_META[resolved.state];
              const isManuallyDisconnected = disconnectedIds.includes(selectedService.id);
              const testFeedback = serviceTestFeedback[selectedService.id];

              return (
                <>
                  <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {selectedService.parentCompany} · {selectedService.category}
                      </div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        {selectedService.name}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedService(null)}
                      aria-label="Close service drawer"
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {selectedService.description}
                  </p>

                  {/* Auth & Billing Spec Table */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    <div className="p-3 flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Connection Status</span>
                      <span className={`px-2 py-0.5 rounded border font-medium ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                    </div>
                    <div className="p-3 flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Auth Requirement</span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {selectedService.authRequirement}
                      </span>
                    </div>
                    <div className="p-3 flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Cloud Billing</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {selectedService.billingRequired ? "Paid Cloud Billing Required" : "No Paid Billing Required"}
                      </span>
                    </div>
                    {selectedService.yearsActive && (
                      <div className="p-3 flex items-center justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Years Active</span>
                        <span className="font-mono text-slate-900 dark:text-slate-100">
                          {selectedService.yearsActive}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Honest Diagnostic Reason & Step-by-Step Setup Instructions */}
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-2 text-xs">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 text-cyan-500 shrink-0" />
                      <span>Status Explanation &amp; Configuration Steps</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{resolved.reason}</p>
                    <ol className="list-decimal pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                      {resolved.configSteps.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>
                  </div>

                  {testFeedback && (
                    <div
                      className={`p-3 rounded-xl border text-xs ${
                        testFeedback.ok
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                      }`}
                    >
                      {testFeedback.msg}
                    </div>
                  )}

                  {selectedService.successorName && (
                    <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs space-y-1.5">
                      <div className="flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-300">
                        <Archive className="w-4 h-4" />
                        <span>Migrated / Discontinued Service</span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300">
                        Official Successor: <strong>{selectedService.successorName}</strong>
                      </p>
                      {selectedService.successorUrl && (
                        <a
                          href={selectedService.successorUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-cyan-600 dark:text-cyan-400 hover:underline font-medium"
                        >
                          Open Successor Portal <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}

                  {selectedService.hardwareSpecs && (
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs">
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                        Architecture &amp; Hardware Specs
                      </div>
                      <div className="text-slate-600 dark:text-slate-400 font-mono">
                        {selectedService.hardwareSpecs}
                      </div>
                    </div>
                  )}

                  {/* Capabilities */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Available Capabilities
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                      {selectedService.capabilities.map((cap, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          <span>{cap}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Required Scopes */}
                  {selectedService.requiredScopes && selectedService.requiredScopes.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Required OAuth 2.0 Scopes
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                        {selectedService.requiredScopes.map((scope) => (
                          <div key={scope} className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
                            {scope}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Drawer Action Buttons */}
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
                    {selectedService.integrationStatus === "oauth_required" && !accessToken && (
                      <button
                        type="button"
                        onClick={() => void signIn({ includeWorkspaceScopes: true })}
                        disabled={isAuthLoading}
                        className="px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Connect via Google OAuth</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleTestServiceHealth(selectedService)}
                      disabled={testingServiceId === selectedService.id}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${testingServiceId === selectedService.id ? "animate-spin" : ""}`} />
                      <span>Check Status</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleServiceDisconnect(selectedService)}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                        isManuallyDisconnected
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{isManuallyDisconnected ? "Reconnect Service" : "Disconnect Service"}</span>
                    </button>

                    {selectedService.internalTab && (
                      <button
                        type="button"
                        onClick={() => {
                          const tab = selectedService.internalTab!;
                          setSelectedService(null);
                          onNavigateTab(tab);
                        }}
                        className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span>Open Integrated Module</span>
                      </button>
                    )}

                    {onAskGemini && (
                      <button
                        type="button"
                        onClick={() => {
                          const prompt = `Explain ${selectedService.name} (${selectedService.category}), its real-world capabilities, API authentication requirements (${selectedService.authRequirement}), and best practices.`;
                          setSelectedService(null);
                          onAskGemini(prompt);
                        }}
                        className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-cyan-500/60 text-xs font-medium flex items-center gap-1.5"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-cyan-500" />
                        <span>Ask Gemini</span>
                      </button>
                    )}

                    <a
                      href={selectedService.officialUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-cyan-500/60 text-xs font-medium flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Official Website</span>
                    </a>

                    {selectedService.apiDocsUrl && (
                      <a
                        href={selectedService.apiDocsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-cyan-500/60 text-xs font-medium flex items-center gap-1.5"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>API Docs</span>
                      </a>
                    )}
                  </div>
                </>
              );
            })()}
          </aside>
        </div>
      )}
    </div>
  );
};

