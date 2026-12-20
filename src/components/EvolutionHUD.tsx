import React, { useState, useEffect, useCallback } from "react";
import {
  Activity,
  Headphones,
  Database,
  Cpu,
  Zap,
  Volume2,
  Trash2,
  RotateCcw,
  Sparkles,
  Sliders,
  ArrowUpRight,
  RefreshCw,
} from "lucide-react";
import { ActiveTab, UserProfile } from "../types";
import { LiveStatusPanel, StatusItem as SystemSubsystemStatus } from "./visual/LiveStatusPanel.tsx";
import { getTopUsedTabs } from "../lib/dashboardUtils";
import { DataFreshnessBadge } from "./visual/DataFreshnessBadge.tsx";
import { deriveFreshnessStatus } from "../lib/freshnessUtils.ts";
import {
  getApiUsageSummary,
  clearApiUsageTelemetry,
  ApiUsageSummary,
} from "../lib/usageTracker";
import { FrontierAIObservatory } from "./visual/FrontierAIObservatory.tsx";

interface EvolutionHUDProps {
  profile: UserProfile;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile>>;
  workerTicks: number;
  workerFeed: Array<{ timestamp: number; tickIndex: number; payloadSize: number; source: string }>;
  isSoundscapeActive: boolean;
  toggleSoundscape: () => void;
  cacheStats: { shellCacheCount: number; aiCacheCount: number; profileCacheCount: number; status: string } | null;
  onRefreshCacheStats: () => void;
  onClearCaches: () => void;
  onUpdateBrainwaveVolume: (vol: number) => void;
  onSelectBrainwaveProfile: (profile: "Delta" | "Theta" | "Alpha" | "Beta" | "Gamma") => void;
  usageCounts?: Record<string, number>;
  preferredModel?: string;
  onSelectPreferredModel?: (model: string) => void;
  onNavigateTab?: (tab: ActiveTab) => void;
  onResetUsageTelemetry?: () => void;
}

export const EvolutionHUD: React.FC<EvolutionHUDProps> = ({
  profile,
  setProfile,
  workerTicks,
  workerFeed,
  isSoundscapeActive,
  toggleSoundscape,
  cacheStats,
  onRefreshCacheStats,
  onClearCaches,
  onUpdateBrainwaveVolume,
  onSelectBrainwaveProfile,
  usageCounts = {},
  preferredModel = "gemini-4-hydrogen",
  onSelectPreferredModel,
  onNavigateTab,
  onResetUsageTelemetry,
}) => {
  const [confirmResetUsage, setConfirmResetUsage] = useState(false);
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeLastAt, setProbeLastAt] = useState<number | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [apiUsage, setApiUsage] = useState<ApiUsageSummary>(() => getApiUsageSummary());
  const [liveSubsystems, setLiveSubsystems] = useState<SystemSubsystemStatus[]>([
    {
      id: "evolution_worker",
      name: "Background Evolution Worker & WebAudio",
      status: "active",
      latencyMs: 1,
      lastPing: new Date().toLocaleTimeString(),
      description: `Tick #${workerTicks} synchronized with binaural synthesizer`,
    },
  ]);

  const measureLiveSubsystems = useCallback(async () => {
    setProbeLoading(true);
    setProbeError(null);
    const items: SystemSubsystemStatus[] = [];
    let okCount = 0;
    let unreachableCount = 0;

    const probe = async (id: string, name: string, url: string, okDesc: string) => {
      const start = performance.now();
      try {
        const res = await fetch(url);
        const latencyMs = Math.max(1, Math.round(performance.now() - start));
        const data = await res.json().catch(() => null);
        if (!res.ok) unreachableCount++;
        const isHealthy =
          id === "persistence"
            ? res.ok && (data?.ok === true || data?.status === "healthy" || data?.status === "ok")
            : res.ok && data?.success !== false;
        if (isHealthy) okCount++;
        const resolvedDesc =
          id === "persistence"
            ? isHealthy
              ? `${okDesc} (${data?.status || "healthy"})`
              : data?.error || "Persistence health route unreachable"
            : isHealthy
            ? okDesc
            : data?.error || `HTTP ${res.status} response`;
        items.push({
          id,
          name,
          status: isHealthy ? "operational" : "degraded",
          latencyMs,
          lastPing: new Date().toLocaleTimeString(),
          description: resolvedDesc,
        });
      } catch {
        unreachableCount++;
        items.push({
          id,
          name,
          status: "degraded",
          latencyMs: Math.round(performance.now() - start),
          lastPing: new Date().toLocaleTimeString(),
          description: "Endpoint unreachable",
        });
      }
    };

    await Promise.all([
      probe("orchestrator", "Backend Cognitive Orchestrator", "/api/orchestrator/status", "Server-side Gemini cascade & Search grounding ready"),
      probe("persistence", "Firebase Firestore & Atomic Persistence", "/api/health", "Firestore & Atomic JSON persistent state operational"),
      probe("mcp", "MCP Server & Hardware Status", "/api/mcp/status", "Model Context Protocol endpoint active"),
    ]);

    items.push({
      id: "evolution_worker",
      name: "Background Evolution Worker & WebAudio",
      status: "active",
      latencyMs: 1,
      lastPing: new Date().toLocaleTimeString(),
      description: `Tick #${workerTicks} active in browser worker thread`,
    });

    setLiveSubsystems(items);
    if (okCount === 0) {
      setProbeError("All backend HTTP health probes failed.");
    } else if (unreachableCount > 0) {
      setProbeError(`${unreachableCount} subsystem endpoint(s) unreachable.`);
    }
    setProbeLastAt(Date.now());
    setProbeLoading(false);
  }, [workerTicks]);

  useEffect(() => {
    measureLiveSubsystems();
  }, []);

  useEffect(() => {
    const sync = () => setApiUsage(getApiUsageSummary());
    window.addEventListener("sarvagya:usage-updated", sync);
    return () => window.removeEventListener("sarvagya:usage-updated", sync);
  }, []);

  const topModules = getTopUsedTabs(usageCounts, 6);
  const totalTrackedVisits = Object.values(usageCounts).reduce((sum, n) => sum + (Number(n) || 0), 0);

  const brainwaveOptions: Array<{
    id: "Delta" | "Theta" | "Alpha" | "Beta" | "Gamma";
    label: string;
    freq: string;
    description: string;
  }> = [
    { id: "Delta", label: "Delta Wave", freq: "2.5 Hz", description: "Deep regenerative rest" },
    { id: "Theta", label: "Theta Wave", freq: "6.0 Hz", description: "Deep learning assimilation and flow state" },
    { id: "Alpha", label: "Alpha Wave", freq: "10.0 Hz", description: "Relaxed alertness and creative ideation" },
    { id: "Beta", label: "Beta Wave", freq: "20.0 Hz", description: "Analytical focus and active data processing" },
    { id: "Gamma", label: "Gamma Wave", freq: "40.0 Hz", description: "Peak synthesis and concentration" },
  ];

  const [modelChoices, setModelChoices] = useState<Array<{ id: string; label: string }>>([
    { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (Frontier Default)" },
    { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Fastest Live)" },
    { id: "gemini-3-flash-preview", label: "Gemini 3 Flash Preview (Balanced Live)" },
    { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro Preview (Deep Reasoning)" },
  ]);

  const [catalogStatus, setCatalogStatus] = useState<string>("CHECKING");
  const [catalogSyncing, setCatalogSyncing] = useState(false);
  const [catalogSyncError, setCatalogSyncError] = useState<string | null>(null);
  const [modelEvolution, setModelEvolution] = useState<{
    totalCatalogModels: number;
    verifiedLiveCount: number;
    newlyDiscoveredModels: string[];
    latestFrontierModelId: string | null;
    autoRefreshIntervalMs: number;
    lastCatalogVerifiedAt: string | null;
  } | null>(null);

  const syncModelCatalog = useCallback(async (forceRefresh: boolean = false) => {
    setCatalogSyncing(true);
    setCatalogSyncError(null);
    try {
      const url = forceRefresh ? "/api/models/catalog?refresh=true" : "/api/models/catalog";
      const res = await fetch(url);
      if (!res.ok) {
        setCatalogSyncError(`HTTP ${res.status} loading model catalog`);
        setCatalogStatus("UNAVAILABLE");
        return;
      }
      const data = await res.json();
      if (typeof data?.catalogStatus === "string") {
        setCatalogStatus(data.catalogStatus);
      }
      if (data?.evolution && typeof data.evolution === "object") {
        setModelEvolution(data.evolution);
      }
      if (Array.isArray(data?.models)) {
        const dynamicChoices = data.models
          .filter(
            (m: any) =>
              m?.provider === "gemini" &&
              Array.isArray(m.supportedOperations) &&
              m.supportedOperations.includes("text")
          )
          .slice(0, 6)
          .map((m: any) => ({
            id: String(m.actualModelId),
            label: `${m.displayName || m.actualModelId}${m.availabilityVerified ? " (Live)" : ""}`,
          }));
        if (dynamicChoices.length > 0) {
          setModelChoices(dynamicChoices);
        }
      }
    } catch {
      setCatalogSyncError("Could not reach live model catalog");
      setCatalogStatus("UNAVAILABLE");
    } finally {
      setCatalogSyncing(false);
    }
  }, []);

  useEffect(() => {
    syncModelCatalog(false);
  }, [syncModelCatalog]);

  return (
    <div className="p-4 sm:p-6 w-full max-w-7xl mx-auto space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <Activity className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              SARVAGYA Evolution HUD &amp; System Diagnostics
            </h1>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Real-time HTTP subsystem probes, user-controlled adaptive personalization, background worker stream, and Web Audio synthesizer.
          </p>
        </div>

        <DataFreshnessBadge
          status={deriveFreshnessStatus({
            isLoading: probeLoading,
            hasError: Boolean(probeError),
            isLive: !probeError && probeLastAt !== null,
            lastRetrievedAt: probeLastAt,
          })}
          source="SARVAGYA Live Subsystem HTTP Probes"
          lastRetrievedAt={probeLastAt}
          error={probeError}
          onRefresh={measureLiveSubsystems}
          isRefreshing={probeLoading}
        />
      </div>

      {/* Measured Live System Subsystems Status Panel */}
      <LiveStatusPanel
        title="Measured Backend & Worker Health"
        subtitle="Direct HTTP round-trip checks from your session"
        items={liveSubsystems}
      />

      {/* User-Controlled Adaptive Evolution & Personalization */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-cyan-500" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                User-Controlled Adaptive Personalization
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                SARVAGYA adapts quick suggestions locally based on the modules you open when tracking is enabled.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setProfile((prev) => ({ ...prev, allowSelfUpdates: !prev.allowSelfUpdates }))
              }
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                profile.allowSelfUpdates
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700"
              }`}
            >
              {profile.allowSelfUpdates ? "Adaptive Tracking: Active" : "Adaptive Tracking: Paused"}
            </button>

            {onResetUsageTelemetry && (
              confirmResetUsage ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onResetUsageTelemetry();
                      setConfirmResetUsage(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetUsage(false)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetUsage(true)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  Reset Usage History
                </button>
              )
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          {/* Most Frequently Used Modules */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                Frequently Used Modules
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {totalTrackedVisits} recorded visits
              </span>
            </div>

            {topModules.length === 0 ? (
              <p className="text-slate-500 py-3">
                No module navigation history recorded yet. Switch tabs while Adaptive Tracking is active to populate quick shortcuts.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {topModules.map((entry) => (
                  <button
                    key={entry.tab}
                    type="button"
                    onClick={() => onNavigateTab?.(entry.tab)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-cyan-500 text-slate-800 dark:text-slate-200 font-medium transition"
                  >
                    <span className="capitalize">{entry.tab.replace("-", " ")}</span>
                    <span className="font-mono text-[10px] text-cyan-600 dark:text-cyan-400 tabular-nums">
                      ({entry.count})
                    </span>
                    <ArrowUpRight className="w-3 h-3 text-slate-400" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Preferred Model Suggestion */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                Preferred Workspace Model
              </span>
              <span className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400">
                {preferredModel}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {modelChoices.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectPreferredModel?.(m.id)}
                  className={`text-left px-3 py-2 rounded-lg border text-[11px] font-semibold transition ${
                    preferredModel === m.id
                      ? "bg-cyan-500/15 border-cyan-500/50 text-cyan-700 dark:text-cyan-200"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live AI Model Auto-Evolution */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-emerald-500 shrink-0" />
              <div className="min-w-0">
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  Live AI Model Auto-Evolution
                </span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Automatically checks Google’s live model catalog every{" "}
                  {modelEvolution ? Math.round(modelEvolution.autoRefreshIntervalMs / 60_000) : 5}{" "}
                  minutes to detect newly released models.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => syncModelCatalog(true)}
              disabled={catalogSyncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${catalogSyncing ? "animate-spin" : ""}`} />
              <span>{catalogSyncing ? "Syncing..." : "Sync Latest Models"}</span>
            </button>
          </div>

          {catalogSyncError && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400">{catalogSyncError}</p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Catalog Status</div>
              <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                {catalogStatus.replace("_", " ")}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Live Verified Models</div>
              <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {modelEvolution ? `${modelEvolution.verifiedLiveCount} / ${modelEvolution.totalCatalogModels}` : "—"}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Newly Discovered</div>
              <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {modelEvolution ? modelEvolution.newlyDiscoveredModels.length : 0}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Latest Frontier Model</div>
              {modelEvolution?.latestFrontierModelId ? (
                <button
                  type="button"
                  onClick={() => onSelectPreferredModel?.(modelEvolution.latestFrontierModelId!)}
                  className="font-mono font-bold text-cyan-600 dark:text-cyan-400 hover:underline mt-0.5 truncate max-w-full text-left"
                  title={`Use ${modelEvolution.latestFrontierModelId}`}
                >
                  {modelEvolution.latestFrontierModelId}
                </button>
              ) : (
                <div className="font-bold text-slate-500 mt-0.5">—</div>
              )}
            </div>
          </div>

          {modelEvolution && modelEvolution.newlyDiscoveredModels.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                New from live catalog:
              </span>
              {modelEvolution.newlyDiscoveredModels.slice(0, 8).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectPreferredModel?.(id)}
                  className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] hover:bg-emerald-500/20 transition"
                >
                  {id}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Live Session API Usage & Latency Breakdown */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-slate-800 dark:text-slate-200">
              Live Session API Usage &amp; Latency Telemetry
            </span>
            {apiUsage.totalRequests > 0 && (
              <button
                type="button"
                onClick={() => clearApiUsageTelemetry()}
                className="text-[11px] text-rose-600 dark:text-rose-400 hover:underline font-medium"
              >
                Clear API Telemetry
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">API Requests</div>
              <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100">{apiUsage.totalRequests}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Success Rate</div>
              <div className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {apiUsage.totalRequests > 0 ? `${Math.round((apiUsage.successCount / apiUsage.totalRequests) * 100)}%` : "—"}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Avg Latency</div>
              <div className="text-base font-bold font-mono text-cyan-600 dark:text-cyan-400">{apiUsage.avgLatencyMs} ms</div>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Est. Session Tokens</div>
              <div className="text-base font-bold font-mono text-indigo-600 dark:text-indigo-400">{apiUsage.totalEstimatedTokens}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Metric Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
            <span>Communication Style</span>
            <Sparkles className="w-4 h-4 text-cyan-500" />
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {profile.communicationStyle}
          </div>
          <p className="text-[11px] text-slate-500">{profile.learningStyle}</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
            <span>Recorded Interactions</span>
            <Zap className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-300 font-mono">
            {profile.interactionCount ?? 0}
          </div>
          <p className="text-[11px] text-slate-500">Persisted session exchanges</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
            <span>Worker Telemetry Ticks</span>
            <Cpu className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-300 font-mono">
            #{workerTicks}
          </div>
          <p className="text-[11px] text-slate-500">Emitted by evolutionWorker.js</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
            <span>Service Worker Cache</span>
            <Database className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-300 font-mono">
            {cacheStats
              ? `${cacheStats.shellCacheCount + cacheStats.aiCacheCount + cacheStats.profileCacheCount} items`
              : "Active"}
          </div>
          <p className="text-[11px] text-slate-500">Offline Shell &amp; Cache</p>
        </div>
      </div>

      {/* Main Grid: Brainwave Synthesizer + Live Worker Telemetry Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Headphones className="w-5 h-5 text-cyan-500 shrink-0" />
              <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                Web Audio Binaural Soundscape Generator
              </h3>
            </div>
            <button
              type="button"
              onClick={toggleSoundscape}
              className={`px-3.5 py-1.5 rounded-xl font-bold text-xs transition-all ${
                isSoundscapeActive
                  ? "bg-cyan-500 text-slate-950 shadow-sm"
                  : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
              }`}
            >
              {isSoundscapeActive ? "Playing (Stop)" : "Start Soundscape"}
            </button>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Select Brainwave State
            </label>
            <div className="space-y-2">
              {brainwaveOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSelectBrainwaveProfile(opt.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-all ${
                    profile.brainwaveProfile === opt.id
                      ? "bg-cyan-500/15 border-cyan-500/50 text-cyan-800 dark:text-cyan-200"
                      : "bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700/60 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100">{opt.label}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 border border-slate-200 dark:border-slate-700">
                      {opt.freq}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">{opt.description}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-cyan-500" />
                Soundscape Volume
              </span>
              <span className="font-mono text-slate-800 dark:text-slate-200 font-bold">
                {Math.round(profile.soundscapeVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={profile.soundscapeVolume}
              onChange={(e) => onUpdateBrainwaveVolume(parseFloat(e.target.value))}
              className="w-full accent-cyan-500 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-lg cursor-pointer"
            />
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-amber-500" />
                <h4 className="font-bold text-xs text-slate-900 dark:text-slate-100">
                  Service Worker Resilience Cache
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRefreshCacheStats}
                  className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  aria-label="Refresh Cache Stats"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onClearCaches}
                  className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-rose-500 hover:text-rose-400"
                  aria-label="Clear Caches"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Shell Cache</span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {cacheStats?.shellCacheCount ?? 0} entries
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px]">AI Responses</span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {cacheStats?.aiCacheCount ?? 0} entries
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Profile State</span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {cacheStats?.profileCacheCount ?? 0} entries
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-indigo-500" />
                <h4 className="font-bold text-xs text-slate-900 dark:text-slate-100">
                  Background Worker Event Stream
                </h4>
              </div>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono">ACTIVE</span>
            </div>

            <div className="space-y-1.5 font-mono text-[11px] max-h-56 overflow-y-auto pr-1">
              {workerFeed.length === 0 ? (
                <p className="text-slate-500 text-xs py-4 text-center">Waiting for worker ticks...</p>
              ) : (
                workerFeed.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300"
                  >
                    <span>
                      <span className="text-indigo-600 dark:text-indigo-400 font-bold">TICK #{item.tickIndex}</span> -{" "}
                      {item.payloadSize} bytes
                    </span>
                    <span className="text-slate-500 text-[10px]">
                      {new Date(item.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Frontier AI Observatory: ANI -> AGI -> ASI & Singleton vs Multipolar Race */}
      <FrontierAIObservatory
        liveGeminiModelCount={modelEvolution?.verifiedLiveCount ?? 0}
        latestFrontierModelId={modelEvolution?.latestFrontierModelId ?? null}
      />
    </div>
  );
};
