import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Download,
  Trash2,
  RefreshCw,
  Database,
  Server,
  KeyRound,
  UserCheck,
  LogIn,
  LogOut,
  Lock,
  Eye,
  CheckCircle2,
  ArrowUpRight,
  ShieldOff,
  ScrollText,
  ToggleLeft,
  ToggleRight,
  Activity,
  Monitor,
  Sun,
  Moon,
  Laptop,
  Palette,
  SlidersHorizontal,
  Globe,
  Wifi,
  AlertTriangle,
  Radio,
} from "lucide-react";
import { UserProfile, AccessibilitySettings, ActiveTab } from "../types";
import { useFirebase } from "../lib/FirebaseContext";
import { authFetch } from "../lib/authFetch";
import { WORKSPACE_SCOPES } from "../lib/firebase";
import {
  buildFeatureHonestyMatrix,
  HONESTY_TIER_META,
  HonestyTier,
} from "../lib/honestyRegistry";
import {
  ThemePreference,
  AccentColorId,
  ACCENT_PRESETS,
} from "../lib/themeUtils";
import {
  PRIVACY_DOMAIN_SPECS,
  DEFAULT_PRIVACY_PREFERENCES,
  normalizePrivacyPreferences,
  PLATFORM_COLUMNS,
  PLATFORM_CAPABILITY_MATRIX,
  summarizePlatformMatrix,
  PrivacyPreferences,
  PrivacyDomainId,
  PlatformSupportLevel,
} from "../lib/privacyAndPlatformMatrix";
import { parseWorkspaceScopesByService } from "../lib/ecosystemStatus";
import { clearAllSavedAppData } from "../lib/appDataReset";
import {
  getClientActivityLogs,
  clearClientActivityLogs,
  ClientActivityLogEntry,
} from "../lib/activityLog";
import { mergeClientSessionIntoMonitorSnapshot } from "../lib/connectivityHelpers";
import { validateClientMapsKey } from "../lib/envConfigUtils";

interface SecurityIntegrationsModuleProps {
  profile: UserProfile;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile>>;
  onExportBackup: () => void;
  onResetUsageTelemetry: () => void;
  accessibility?: AccessibilitySettings;
  onUpdateAccessibility?: (updates: Partial<AccessibilitySettings>) => void;
  onNavigateTab?: (tab: ActiveTab) => void;
  themePreference?: ThemePreference;
  onSelectThemePreference?: (theme: ThemePreference) => void;
  accentColor?: AccentColorId;
  onSelectAccentColor?: (accent: AccentColorId) => void;
}

function formatCompactMonitorError(raw: string): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.startsWith("{")) {
    try {
      const parsed = JSON.parse(s);
      const msg = parsed?.error?.message || parsed?.message;
      if (typeof msg === "string" && msg.trim()) {
        return msg.split("\n")[0].slice(0, 180);
      }
    } catch {}
  }
  return s.length > 180 ? `${s.slice(0, 177)}...` : s;
}

const TIER_ORDER: HonestyTier[] = [
  "FULLY_WORKING",
  "WORKING_API_KEY_REQUIRED",
  "WORKING_ACCOUNT_REQUIRED",
  "PARTIALLY_IMPLEMENTED",
  "NOT_AVAILABLE",
];

export const SecurityIntegrationsModule: React.FC<SecurityIntegrationsModuleProps> = ({
  profile,
  setProfile,
  onExportBackup,
  onResetUsageTelemetry,
  accessibility = { fontScale: "normal", highContrast: false, reducedMotion: false },
  onUpdateAccessibility,
  onNavigateTab,
  themePreference = "dark",
  onSelectThemePreference,
  accentColor = "cyan",
  onSelectAccentColor,
}) => {
  const { user, accessToken, signIn, signOut, disconnectWorkspaceAccess } = useFirebase();
  const [health, setHealth] = useState<any>(null);
  const [providers, setProviders] = useState<Record<string, any>>({});
  const [ecosystemBridges, setEcosystemBridges] = useState<Record<string, any>>({});
  const [testResults, setTestResults] = useState<Record<string, { success: boolean; message: string; latencyMs?: number }>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteAllData, setConfirmDeleteAllData] = useState(false);
  const [clearFeedback, setClearFeedback] = useState<string | null>(null);
  const [oauthFeedback, setOauthFeedback] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<"ALL" | HonestyTier>("ALL");
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [clientLogs, setClientLogs] = useState<ClientActivityLogEntry[]>(() => getClientActivityLogs());
  const [disabledScopes, setDisabledScopes] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem("sarvagya_disabled_workspace_scopes_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {}
    return {};
  });
  const [privacyPrefs, setPrivacyPrefs] = useState<PrivacyPreferences>(() => {
    try {
      const saved = localStorage.getItem("sarvagya_privacy_prefs_v1");
      if (saved) {
        return normalizePrivacyPreferences(JSON.parse(saved));
      }
    } catch {}
    return { ...DEFAULT_PRIVACY_PREFERENCES };
  });
  const [browserPermissions, setBrowserPermissions] = useState<Record<string, string>>({});
  const [monitorData, setMonitorData] = useState<any>(null);
  const [configAudit, setConfigAudit] = useState<any>(null);
  const [monitorProbeBusy, setMonitorProbeBusy] = useState<string | null>(null);
  const [monitorCategoryTab, setMonitorCategoryTab] = useState<
    "all" | "applicationInfrastructure" | "googleInfrastructure" | "aiProviders" | "worldDataProviders"
  >("all");
  const [monitorNotice, setMonitorNotice] = useState<string | null>(null);

  const scopeGroups = useMemo(() => parseWorkspaceScopesByService(WORKSPACE_SCOPES), []);
  const platformSummary = useMemo(() => summarizePlatformMatrix(PLATFORM_CAPABILITY_MATRIX), []);

  const loadDiagnostics = useCallback(async () => {
    setLoading(true);
    setClientLogs(getClientActivityLogs());
    try {
      const [h, p, m, c, a] = await Promise.allSettled([
        fetch("/api/health").then((r) => (r.ok ? r.json() : r.json().catch(() => null))),
        fetch("/api/models/providers").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/connectivity/monitor").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/config/providers").then((r) => (r.ok ? r.json() : null)),
        user ? authFetch("/api/audit/logs").then((r) => (r.ok ? r.json() : null)) : Promise.resolve(null),
      ]);
      if (h.status === "fulfilled" && h.value) setHealth(h.value);
      if (p.status === "fulfilled" && p.value) {
        setProviders(p.value.providers || {});
        setEcosystemBridges(p.value.ecosystemBridges || {});
      }
      if (m.status === "fulfilled" && m.value) setMonitorData(m.value);
      if (c.status === "fulfilled" && c.value) setConfigAudit(c.value);
      if (a.status === "fulfilled" && Array.isArray(a.value?.logs)) {
        setAuditLogs(a.value.logs.slice(0, 25));
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  const handleProbeConnectivityTarget = async (target: string) => {
    setMonitorProbeBusy(target);
    setMonitorNotice(null);
    try {
      const res = await fetch("/api/connectivity/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      const data = await res.json();
      if (data?.snapshot) {
        setMonitorData(data.snapshot);
      }
      const checks: any[] = Array.isArray(data?.checksExecuted) ? data.checksExecuted : [];
      const checkedCount = checks.length;
      const passedCount = checks.filter((c: any) => c.ok).length;
      const matchedCheck = checks.find((c: any) => c.id === target) || checks[0];
      setMonitorNotice(
        target === "all"
          ? `Live probe completed: ${passedCount}/${checkedCount} targets verified live at ${new Date(data?.completedAt || Date.now()).toLocaleTimeString()}.`
          : `Live probe '${target}': ${matchedCheck?.state || (res.ok ? "CHECKED" : "FAILED")} — ${matchedCheck?.detail || `HTTP ${res.status}`}`
      );
    } catch (err: any) {
      setMonitorNotice(`Connectivity test failed: ${err?.message || "Network error"}`);
    } finally {
      setMonitorProbeBusy(null);
    }
  };

  const handleResetCircuit = async (providerId: string) => {
    setMonitorProbeBusy(providerId);
    setMonitorNotice(null);
    try {
      const res = await fetch("/api/connectivity/reset-circuit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId }),
      });
      const data = await res.json();
      if (data?.snapshot) {
        setMonitorData(data.snapshot);
      }
      setMonitorNotice(
        res.ok
          ? `Circuit breaker reset to CLOSED for '${providerId}'. Click Verify Live to re-probe.`
          : `Circuit reset failed for '${providerId}': ${data?.error || `HTTP ${res.status}`}`
      );
    } catch (err: any) {
      setMonitorNotice(`Circuit reset failed: ${err?.message || "Network error"}`);
    } finally {
      setMonitorProbeBusy(null);
    }
  };

  useEffect(() => {
    loadDiagnostics();
  }, [loadDiagnostics]);

  useEffect(() => {
    const syncActivity = () => setClientLogs(getClientActivityLogs());
    window.addEventListener("sarvagya:activity-updated", syncActivity);
    return () => window.removeEventListener("sarvagya:activity-updated", syncActivity);
  }, []);

  useEffect(() => {
    let active = true;
    const checkBrowserPerms = async () => {
      if (typeof navigator === "undefined" || !navigator.permissions?.query) return;
      const targets: Array<"microphone" | "camera" | "geolocation"> = [
        "microphone",
        "camera",
        "geolocation",
      ];
      const nextState: Record<string, string> = {};
      await Promise.all(
        targets.map(async (name) => {
          try {
            const res = await navigator.permissions.query({ name: name as PermissionName });
            nextState[name] = res.state;
          } catch {
            nextState[name] = "browser-managed";
          }
        })
      );
      if (active) setBrowserPermissions(nextState);
    };
    void checkBrowserPerms();
    return () => {
      active = false;
    };
  }, []);

  const handleTogglePrivacyDomain = (domainId: PrivacyDomainId) => {
    setPrivacyPrefs((prev) => {
      const nextValue = !prev[domainId];
      const next = { ...prev, [domainId]: nextValue };
      try {
        localStorage.setItem("sarvagya_privacy_prefs_v1", JSON.stringify(next));
        window.dispatchEvent(new Event("storage"));
      } catch {}
      if (domainId === "search_history") {
        setProfile((p) => ({ ...p, allowGoogleSearch: nextValue }));
      }
      return next;
    });
  };

  const honestyEntries = useMemo(() => {
    const mapsKey = String((import.meta as any)?.env?.VITE_GOOGLE_MAPS_API_KEY || "").trim();
    const speechRec = typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
    const speechSynth = typeof window !== "undefined" && "speechSynthesis" in window;
    const workspaceToken = Boolean(accessToken);

    return buildFeatureHonestyMatrix({
      geminiConfigured: Boolean(health?.providers?.geminiConfigured ?? providers?.gemini?.isConfigured),
      openaiConfigured: Boolean(health?.providers?.openaiConfigured ?? providers?.astra?.isConfigured),
      anthropicConfigured: Boolean(health?.providers?.anthropicConfigured ?? providers?.claude?.isConfigured),
      deepseekConfigured: Boolean(health?.providers?.deepseekConfigured ?? providers?.deepseek?.isConfigured),
      mapsConfigured: validateClientMapsKey(mapsKey).valid,
      firebaseSignedIn: Boolean(user),
      workspaceOAuthConnected: workspaceToken,
      postgresReachable: Boolean(health?.persistence?.durableCloudPersistence),
      speechRecognitionSupported: speechRec,
      speechSynthesisSupported: speechSynth,
    });
  }, [health, providers, user, accessToken]);

  const filteredHonestyEntries =
    tierFilter === "ALL" ? honestyEntries : honestyEntries.filter((e) => e.tier === tierFilter);

  const effectiveMonitorData = useMemo(
    () =>
      mergeClientSessionIntoMonitorSnapshot(monitorData, {
        userEmail: user?.email || null,
        userUid: user?.uid || null,
        hasWorkspaceToken: Boolean(accessToken),
      }),
    [monitorData, user, accessToken]
  );

  const handleTestProvider = async (providerKey: string) => {
    setTestingId(providerKey);
    try {
      const res = await fetch("/api/models/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: providerKey }),
      });
      const data = await res.json();
      setTestResults((prev) => ({
        ...prev,
        [providerKey]: {
          success: Boolean(data.success),
          latencyMs: data.latencyMs,
          message: data.message || data.sampleResponse || `HTTP ${res.status}`,
        },
      }));
    } catch (err: any) {
      setTestResults((prev) => ({
        ...prev,
        [providerKey]: { success: false, message: err?.message || "Connection test failed" },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const handleConfirmClearLocalData = () => {
    onResetUsageTelemetry();
    setConfirmClear(false);
    setClearFeedback("Local usage counters cleared cleanly.");
    setTimeout(() => setClearFeedback(null), 4000);
  };

  const handleConfirmDeleteAllSavedData = () => {
    const { clearedCount } = clearAllSavedAppData({ preserveThemeAndAccessibility: true });
    onResetUsageTelemetry();
    setDisabledScopes({});
    setConfirmDeleteAllData(false);
    setClearFeedback(
      `Deleted ${clearedCount} saved local workspace stores (chats, Keep notes, memories, search history, watchlists & telemetry). Theme and accessibility preferences preserved.`
    );
    window.dispatchEvent(new Event("storage"));
    setTimeout(() => setClearFeedback(null), 6000);
  };

  const handleDisconnectOAuth = async () => {
    const revokedRemotely = await disconnectWorkspaceAccess();
    setOauthFeedback(
      revokedRemotely
        ? "Google OAuth 2.0 access token revoked and cleared from memory."
        : "Workspace OAuth token cleared from memory."
    );
    setTimeout(() => setOauthFeedback(null), 5000);
  };

  const handleToggleServiceScope = (serviceId: string) => {
    setDisabledScopes((prev) => {
      const next = { ...prev, [serviceId]: !prev[serviceId] };
      if (!next[serviceId]) delete next[serviceId];
      try {
        localStorage.setItem("sarvagya_disabled_workspace_scopes_v1", JSON.stringify(next));
        window.dispatchEvent(new Event("storage"));
      } catch {}
      return next;
    });
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto w-full space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Security · Privacy · Accessibility · Honest Capability Audit
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            Security, Privacy &amp; Integrations Center
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Inspect active authentication, accessibility preferences, real API configuration, and verified 5-tier capability classification.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onExportBackup}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <Download className="w-3.5 h-3.5 text-cyan-500" />
            <span>Export Full Data JSON</span>
          </button>
          <button
            type="button"
            onClick={loadDiagnostics}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh Audit</span>
          </button>
        </div>
      </div>

      {/* Identity, Consent & Accessibility Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-cyan-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Authentication &amp; Session
              </h2>
            </div>
            {user ? (
              <button
                type="button"
                onClick={signOut}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signIn()}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in with Google</span>
              </button>
            )}
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Firebase Identity</span>
              <span className="font-mono text-slate-900 dark:text-slate-100 truncate">
                {user ? user.email || user.uid : "Guest / Local Session"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Email Verification</span>
              <span className={`font-mono ${user?.emailVerified ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
                {user ? (user.emailVerified ? "VERIFIED" : "UNVERIFIED") : "NOT_SIGNED_IN"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Backend Security Headers</span>
              <span className={`font-mono ${health?.runtimeHealthy || health?.ok ? "text-emerald-600 dark:text-emerald-400" : health ? "text-amber-600 dark:text-amber-400" : "text-slate-500"}`}>
                {health?.runtimeHealthy || health?.ok ? "ACTIVE (nosniff · SAMEORIGIN)" : health ? "DEGRADED" : "CHECKING"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Workspace OAuth Token</span>
              <span className={`font-mono ${accessToken ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500"}`}>
                {accessToken ? "ACTIVE (Memory Only)" : "NOT AUTHORIZED"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Secret Handling</span>
              <span className="font-mono text-emerald-600 dark:text-emerald-400">
                Server Environment Only
              </span>
            </div>
            {accessToken && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleDisconnectOAuth}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold hover:bg-amber-500/20"
                >
                  <ShieldOff className="w-3.5 h-3.5" />
                  <span>Disconnect Workspace OAuth</span>
                </button>
              </div>
            )}
            {oauthFeedback && (
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400">{oauthFeedback}</div>
            )}
          </div>
        </section>

        {/* Consent & Privacy Controls */}
        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <Lock className="w-4 h-4 text-emerald-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Consent &amp; Privacy Controls
            </h2>
          </div>

          <div className="space-y-3 text-xs">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-medium text-slate-800 dark:text-slate-200">Allow Live Web Search Grounding</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Permits server queries to invoke Google Search grounding</div>
              </div>
              <input
                type="checkbox"
                checked={profile.allowGoogleSearch}
                onChange={(e) => setProfile((p) => ({ ...p, allowGoogleSearch: e.target.checked }))}
                className="w-4 h-4 accent-cyan-500"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-medium text-slate-800 dark:text-slate-200">Adaptive Evolution Telemetry</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Tracks module navigation counts locally to surface shortcuts</div>
              </div>
              <input
                type="checkbox"
                checked={profile.allowSelfUpdates}
                onChange={(e) => setProfile((p) => ({ ...p, allowSelfUpdates: e.target.checked }))}
                className="w-4 h-4 accent-cyan-500"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 text-xs font-medium"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Usage Counters</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-amber-600 dark:text-amber-400 font-medium">Reset usage counters?</span>
                  <button
                    type="button"
                    onClick={handleConfirmClearLocalData}
                    className="px-2.5 py-1 rounded bg-amber-600 text-white font-semibold"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {!confirmDeleteAllData ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAllData(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete All Saved App Data</span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-xs p-2 rounded-lg bg-rose-500/10 border border-rose-500/40 w-full">
                  <span className="text-rose-700 dark:text-rose-300 font-medium">
                    Confirm permanent deletion of saved chats, search history, local notes, memories &amp; watchlists?
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteAllSavedData}
                    className="px-2.5 py-1 rounded bg-rose-600 text-white font-semibold"
                  >
                    Yes, Delete All
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAllData(false)}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
            {clearFeedback && (
              <div className="text-xs text-emerald-600 dark:text-emerald-400 leading-relaxed">{clearFeedback}</div>
            )}
          </div>
        </section>

        {/* Accessibility & Visual Comfort */}
        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <Eye className="w-4 h-4 text-indigo-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Accessibility &amp; Display
            </h2>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="font-medium text-slate-800 dark:text-slate-200 mb-1.5">Interface Font Scale</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "normal", label: "Normal" },
                    { id: "large", label: "Large" },
                    { id: "xl", label: "Extra Large" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateAccessibility?.({ fontScale: opt.id })}
                    className={`px-2 py-1.5 rounded-lg border font-semibold transition ${
                      accessibility.fontScale === opt.id
                        ? "bg-indigo-600 text-white border-indigo-500"
                        : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-indigo-500/50"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-medium text-slate-800 dark:text-slate-200">High Contrast Mode</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Increases foreground contrast across panels</div>
              </div>
              <input
                type="checkbox"
                checked={accessibility.highContrast}
                onChange={(e) => onUpdateAccessibility?.({ highContrast: e.target.checked })}
                className="w-4 h-4 accent-indigo-500"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-medium text-slate-800 dark:text-slate-200">Reduced Motion</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Disables non-essential animations &amp; transitions</div>
              </div>
              <input
                type="checkbox"
                checked={accessibility.reducedMotion}
                onChange={(e) => onUpdateAccessibility?.({ reducedMotion: e.target.checked })}
                className="w-4 h-4 accent-indigo-500"
              />
            </label>

            {/* Theme Mode & Accent Controls */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-cyan-500" />
                <span>Theme Mode &amp; Accent</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "light", label: "Light", Icon: Sun },
                    { id: "dark", label: "Dark", Icon: Moon },
                    { id: "system", label: "System", Icon: Laptop },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectThemePreference?.(id)}
                    className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border font-semibold transition ${
                      themePreference === id
                        ? "bg-cyan-600 text-white border-cyan-500"
                        : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-cyan-500/50"
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {ACCENT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectAccentColor?.(preset.id)}
                    aria-label={`Accent color ${preset.label}`}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition ${
                      accentColor === preset.id
                        ? "border-slate-900 dark:border-white bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white"
                        : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: preset.hex }}
                    />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Global Live Connectivity & Infrastructure Monitor (9-State Real Verification) */}
      <section
        data-testid="global-connectivity-monitor"
        className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <Globe className="w-4 h-4 text-cyan-500 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Global Live Connectivity &amp; Infrastructure Monitor
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Verified 9-state runtime diagnostics across Application Infrastructure, Google Ecosystem, Multi-Provider AI (6-dimension matrix), and 12 Real-World Data Domains. Green is shown strictly for verified live connections.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {effectiveMonitorData?.summary?.overallState && (
              <span
                className={`px-2.5 py-1 rounded-md border font-mono text-[11px] font-semibold ${
                  effectiveMonitorData.summary.overallState === "CONNECTED"
                    ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                    : effectiveMonitorData.summary.overallState === "CONFIGURATION_REQUIRED" ||
                      effectiveMonitorData.summary.overallState === "PLACEHOLDER_VALUE" ||
                      effectiveMonitorData.summary.overallState === "STALE_DATA"
                    ? "bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-300"
                    : effectiveMonitorData.summary.overallState === "UNAVAILABLE"
                    ? "bg-slate-500/10 border-slate-400/40 text-slate-700 dark:text-slate-300"
                    : "bg-rose-500/10 border-rose-500/40 text-rose-700 dark:text-rose-300"
                }`}
              >
                OVERALL: {effectiveMonitorData.summary.overallState}
              </span>
            )}
            <button
              type="button"
              disabled={monitorProbeBusy !== null}
              onClick={() => void handleProbeConnectivityTarget("all")}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold transition"
            >
              <Wifi className={`w-3.5 h-3.5 ${monitorProbeBusy === "all" ? "animate-pulse" : ""}`} />
              <span>{monitorProbeBusy === "all" ? "Verifying Live..." : "Verify All Live Connections"}</span>
            </button>
          </div>
        </div>

        {/* Persistence Durability & Background Maintenance Strip */}
        {effectiveMonitorData && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-cyan-500" />
                  <span>
                    Persistence Engine:{" "}
                    <span className="font-mono">Firebase Firestore + Atomic JSON</span>
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Cloud Firestore handles user-scoped persistent state alongside atomic server-side JSON storage.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 font-mono text-[10px] shrink-0">
                ACTIVE
              </span>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Background Maintenance &amp; Freshness Scheduler</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 font-mono break-words">
                  {effectiveMonitorData.maintenance?.lastRunSummary &&
                  effectiveMonitorData.maintenance.lastRunSummary !== "Not yet executed"
                    ? effectiveMonitorData.maintenance.lastRunSummary
                    : `Auto-Polling=${String(Boolean(effectiveMonitorData.maintenance?.autoPollingEnabled))} · Interval 300s · Runs=${effectiveMonitorData.maintenance?.runsCompleted ?? 0}`}
                </p>
              </div>
              <span className="text-[10px] font-mono text-slate-500 shrink-0">
                {effectiveMonitorData.maintenance?.lastRunAt
                  ? `Last: ${new Date(effectiveMonitorData.maintenance.lastRunAt).toLocaleTimeString()}`
                  : effectiveMonitorData.maintenance?.nextScheduledRunAt
                  ? `Next: ${new Date(effectiveMonitorData.maintenance.nextScheduledRunAt).toLocaleTimeString()}`
                  : "Scheduled"}
              </span>
            </div>
          </div>
        )}

        {/* 11-State Summary Counters */}
        {effectiveMonitorData?.summary && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-mono">
            {[
              { label: "CONNECTED", count: effectiveMonitorData.summary.connectedVerified, cls: "text-emerald-700 dark:text-emerald-300 border-emerald-500/30 bg-emerald-500/10" },
              { label: "CONFIG REQ", count: effectiveMonitorData.summary.configurationRequired, cls: "text-amber-700 dark:text-amber-300 border-amber-500/30 bg-amber-500/10" },
              { label: "PLACEHOLDER", count: effectiveMonitorData.summary.placeholderValue, cls: "text-amber-700 dark:text-amber-300 border-amber-500/30 bg-amber-500/10" },
              { label: "INVALID CFG", count: effectiveMonitorData.summary.invalidConfiguration, cls: "text-rose-700 dark:text-rose-300 border-rose-500/30 bg-rose-500/10" },
              { label: "AUTH FAILED", count: effectiveMonitorData.summary.authenticationFailed, cls: "text-rose-700 dark:text-rose-300 border-rose-500/30 bg-rose-500/10" },
              { label: "RATE LIMITED", count: effectiveMonitorData.summary.rateLimited, cls: "text-orange-700 dark:text-orange-300 border-orange-500/30 bg-orange-500/10" },
              { label: "ERR / OFFLINE", count: effectiveMonitorData.summary.offlineOrError, cls: "text-rose-700 dark:text-rose-300 border-rose-500/30 bg-rose-500/10" },
              { label: "STALE DATA", count: effectiveMonitorData.summary.staleData, cls: "text-amber-700 dark:text-amber-300 border-amber-500/30 bg-amber-500/10" },
              { label: "UNAVAILABLE", count: effectiveMonitorData.summary.unavailable, cls: "text-slate-700 dark:text-slate-300 border-slate-400/30 bg-slate-500/10" },
              { label: "TOTAL ADAPTERS", count: effectiveMonitorData.summary.total, cls: "text-cyan-700 dark:text-cyan-300 border-cyan-500/30 bg-cyan-500/10" },
            ].map((item) => (
              <div key={item.label} className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-1 ${item.cls}`}>
                <span className="truncate">{item.label}</span>
                <span className="font-bold">{item.count ?? 0}</span>
              </div>
            ))}
          </div>
        )}

        {/* Live Server API Usage & Quota Telemetry */}
        {effectiveMonitorData?.usageSummary && (
          <div
            data-testid="live-api-usage-telemetry"
            className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono"
          >
            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-semibold">
              <Activity className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
              <span>Live Server API Usage Telemetry</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400">
              <span>
                Requests: <strong className="text-slate-900 dark:text-slate-100">{effectiveMonitorData.usageSummary.totalRequests ?? 0}</strong>
              </span>
              <span>
                Successes: <strong className="text-emerald-600 dark:text-emerald-400">{effectiveMonitorData.usageSummary.totalSuccesses ?? 0}</strong>
              </span>
              <span>
                Errors: <strong className="text-rose-600 dark:text-rose-400">{effectiveMonitorData.usageSummary.totalErrors ?? 0}</strong>
              </span>
              <span>
                429s: <strong className="text-amber-600 dark:text-amber-400">{effectiveMonitorData.usageSummary.totalRateLimits ?? 0}</strong>
              </span>
              <span>
                Avg Latency:{" "}
                <strong className="text-cyan-600 dark:text-cyan-400">
                  {effectiveMonitorData.usageSummary.avgLatencyMs !== null &&
                  effectiveMonitorData.usageSummary.avgLatencyMs !== undefined
                    ? `${effectiveMonitorData.usageSummary.avgLatencyMs}ms`
                    : "—"}
                </strong>
              </span>
              <span>
                Services Tracked: <strong className="text-slate-900 dark:text-slate-100">{effectiveMonitorData.usageSummary.trackedServices ?? 0}</strong>
              </span>
            </div>
          </div>
        )}

        {monitorNotice && (
          <div className="px-3 py-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-xs text-cyan-800 dark:text-cyan-200 font-mono">
            {monitorNotice}
          </div>
        )}

        {/* Section Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: "all", label: "All Sections" },
              { id: "applicationInfrastructure", label: "App Infrastructure" },
              { id: "googleInfrastructure", label: "Google Ecosystem" },
              { id: "aiProviders", label: "AI Providers (6-Dim)" },
              {
                id: "worldDataProviders",
                label: `World Data (${effectiveMonitorData?.sections?.worldDataProviders?.length ?? 18} Domains)`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMonitorCategoryTab(tab.id)}
              className={`px-3 py-1 rounded-md border font-semibold transition ${
                monitorCategoryTab === tab.id
                  ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 border-transparent"
                  : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-cyan-500/40"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Section Cards */}
        {!effectiveMonitorData ? (
          <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Loading live connectivity telemetry...
          </div>
        ) : (
          <div className="space-y-5">
            {(
              [
                { key: "applicationInfrastructure", title: "1. Application Infrastructure" },
                { key: "googleInfrastructure", title: "2. Google Infrastructure & Ecosystem" },
                { key: "aiProviders", title: "3. Multi-Provider AI (6-Dimension Runtime Verification)" },
                {
                  key: "worldDataProviders",
                  title: `4. Real-World Data Providers (${effectiveMonitorData?.sections?.worldDataProviders?.length ?? 18} Domains)`,
                },
              ] as const
            )
              .filter((sec) => monitorCategoryTab === "all" || monitorCategoryTab === sec.key)
              .map((sec) => {
                const items: any[] = effectiveMonitorData.sections?.[sec.key] || [];
                return (
                  <div key={sec.key} className="space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {sec.title} ({items.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-xs">
                      {items.map((rec) => {
                        const isLiveGreen = rec.state === "CONNECTED" && rec.verifiedLive;
                        const stateBadgeCls = isLiveGreen
                          ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                          : rec.state === "CONNECTING"
                          ? "bg-cyan-500/10 border-cyan-500/40 text-cyan-700 dark:text-cyan-300"
                          : rec.state === "CONFIGURATION_REQUIRED" ||
                            rec.state === "PLACEHOLDER_VALUE" ||
                            rec.state === "STALE_DATA"
                          ? "bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-300"
                          : rec.state === "UNAVAILABLE"
                          ? "bg-slate-500/10 border-slate-400/40 text-slate-700 dark:text-slate-300"
                          : "bg-rose-500/10 border-rose-500/40 text-rose-700 dark:text-rose-300";
                        return (
                          <div
                            key={rec.id}
                            className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col justify-between gap-2.5"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                                  {rec.name}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded border font-mono text-[10px] shrink-0 ${stateBadgeCls}`}
                                >
                                  {rec.state}
                                </span>
                              </div>

                              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed break-words">
                                {rec.detail}
                              </p>

                              {rec.endpointSummary && (
                                <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 break-words">
                                  Endpoint: {rec.endpointSummary}
                                </div>
                              )}

                              {rec.configGuidance && (
                                <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300 bg-amber-500/5 border border-amber-500/20 rounded px-2 py-1 break-words">
                                  {rec.configGuidance}
                                </div>
                              )}

                              {rec.lastError && (
                                <div className="flex items-start gap-1 text-[10px] font-mono text-rose-600 dark:text-rose-400 break-words">
                                  <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
                                  <span>{formatCompactMonitorError(rec.lastError)}</span>
                                </div>
                              )}

                              {Array.isArray(rec.placeholderVars) && rec.placeholderVars.length > 0 && (
                                <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300 break-words">
                                  Placeholder Values Rejected: {rec.placeholderVars.join(", ")}
                                </div>
                              )}

                              {Array.isArray(rec.invalidVars) && rec.invalidVars.length > 0 && (
                                <div className="text-[10px] font-mono text-rose-700 dark:text-rose-300 break-words">
                                  Invalid Format Variables: {rec.invalidVars.join(", ")}
                                </div>
                              )}

                              {Array.isArray(rec.missingCredentials) && rec.missingCredentials.length > 0 && (
                                <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300">
                                  Required: {rec.missingCredentials.join(", ")}
                                </div>
                              )}

                              {rec.dimensions && (
                                <div className="grid grid-cols-3 gap-1 pt-1 text-[10px] font-mono">
                                  {(
                                    [
                                      { k: "keyConfigured", label: "Key" },
                                      { k: "authSucceeded", label: "Auth" },
                                      { k: "reachable", label: "Reach" },
                                      { k: "catalogRetrieved", label: "Catalog" },
                                      { k: "requestedModelAvailable", label: "Model" },
                                      { k: "generationSucceeded", label: "Gen" },
                                    ] as const
                                  ).map((dim) => {
                                    const val = rec.dimensions[dim.k];
                                    return (
                                      <div
                                        key={dim.k}
                                        className={`px-1.5 py-0.5 rounded border text-center ${
                                          val === true
                                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                            : val === false
                                            ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                            : "border-slate-300 dark:border-slate-800 text-slate-500"
                                        }`}
                                      >
                                        {dim.label}: {val === true ? "YES" : val === false ? "NO" : "N/A"}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {rec.usageMetrics && rec.usageMetrics.requests > 0 && (
                              <div className="text-[10px] font-mono text-cyan-700 dark:text-cyan-300 bg-cyan-500/5 border border-cyan-500/20 rounded px-2 py-0.5">
                                Req: {rec.usageMetrics.requests} · OK: {rec.usageMetrics.successes} · 429s: {rec.usageMetrics.rateLimits} · Avg: {rec.usageMetrics.avgLatencyMs ?? "—"}ms
                              </div>
                            )}

                            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-1">
                              <span>Freshness: {rec.freshness}</span>
                              {rec.rateLimit?.limited && (
                                <span className="text-amber-600 dark:text-amber-300 font-semibold">
                                  RATE LIMITED{rec.rateLimit.retryAfterSec ? ` (${rec.rateLimit.retryAfterSec}s)` : ""}
                                </span>
                              )}
                              {rec.lastSuccessAt && (
                                <span>Last OK: {new Date(rec.lastSuccessAt).toLocaleTimeString()}</span>
                              )}
                            </div>

                            <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                              <div className="truncate">
                                Circuit: {rec.circuitState} · Auth: {rec.authState}
                                {rec.latencyMs !== null && rec.latencyMs !== undefined ? ` · ${rec.latencyMs}ms` : ""}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {rec.circuitState !== "CLOSED" && (
                                  <button
                                    type="button"
                                    disabled={monitorProbeBusy !== null}
                                    onClick={() => void handleResetCircuit(rec.id)}
                                    className="px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 font-semibold disabled:opacity-50 transition"
                                  >
                                    Reset Circuit
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={monitorProbeBusy !== null}
                                  onClick={() => void handleProbeConnectivityTarget(rec.id)}
                                  aria-label={`Verify live ${rec.name}`}
                                  className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-cyan-500 font-semibold disabled:opacity-50 transition"
                                >
                                  {monitorProbeBusy === rec.id ? "Probing..." : "Verify Live"}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </section>

      {/* Unified 7-Domain Privacy Controls Panel */}
      <section
        data-testid="privacy-7-domain-panel"
        className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-cyan-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Unified 7-Domain Privacy &amp; Permission Controls
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Granular toggles across Microphone, Camera, Location, Connected Google Account, AI Memory, Local Files, and Search History.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {Object.values(privacyPrefs).filter(Boolean).length}/{PRIVACY_DOMAIN_SPECS.length} Enabled
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {PRIVACY_DOMAIN_SPECS.map((domain) => {
            const enabled = privacyPrefs[domain.id];
            const browserState = domain.browserPermissionName
              ? browserPermissions[domain.browserPermissionName] || "prompt"
              : null;
            return (
              <div
                key={domain.id}
                className={`p-3.5 rounded-lg border flex flex-col justify-between gap-2.5 transition ${
                  enabled
                    ? "border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60"
                    : "border-amber-500/40 bg-amber-500/5"
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {domain.label}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={`Toggle ${domain.label}`}
                      onClick={() => handleTogglePrivacyDomain(domain.id)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold shrink-0 transition ${
                        enabled
                          ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10"
                          : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900"
                      }`}
                    >
                      {enabled ? <ToggleRight className="w-3.5 h-3.5" /> : <ToggleLeft className="w-3.5 h-3.5" />}
                      <span>{enabled ? "Allowed" : "Paused"}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {domain.description}
                  </p>
                </div>

                {browserState && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between text-[10px] font-mono">
                    <span className="text-slate-500 dark:text-slate-400">Browser Permission</span>
                    <span
                      className={`uppercase ${
                        browserState === "granted"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : browserState === "denied"
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {browserState}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Cross-Platform Capability Matrix */}
      <section
        data-testid="platform-capability-matrix"
        className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Monitor className="w-4 h-4 text-indigo-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Cross-Platform Capability Matrix (Web · Android · iOS · Windows · macOS)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Honest disclosure of browser-live capabilities versus OS background daemons that require native apps.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono">
            <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
              {platformSummary.liveWebCount} Live Across Web/PWA
            </span>
            <span className="px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300">
              {platformSummary.unavailableNativeCount} Native-Only
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3 font-semibold">Capability</th>
                {PLATFORM_COLUMNS.map((col) => (
                  <th key={col.id} className="py-2 px-2 font-semibold text-center whitespace-nowrap">
                    <div>{col.label}</div>
                    <div className="text-[10px] font-normal text-slate-400">{col.runtimeNote}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {PLATFORM_CAPABILITY_MATRIX.map((row) => {
                const badgeStyle = (lvl: PlatformSupportLevel) => {
                  if (lvl === "LIVE")
                    return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
                  if (lvl === "LOCAL")
                    return "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/30";
                  if (lvl === "BROWSER_GATED")
                    return "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30";
                  return "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30";
                };
                return (
                  <tr key={row.capability} className="align-top">
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{row.capability}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{row.description}</div>
                    </td>
                    {PLATFORM_COLUMNS.map((col) => {
                      const lvl = row.support[col.id];
                      return (
                        <td key={col.id} className="py-2.5 px-2 text-center whitespace-nowrap">
                          <span className={`inline-block px-1.5 py-0.5 rounded border font-mono text-[10px] ${badgeStyle(lvl)}`}>
                            {lvl.replace("_", " ")}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5-Tier Feature Honesty Classification Matrix */}
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                5-Tier Feature Honesty Classification (Live Runtime Audit)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Verified classification of every capability into what works natively, what needs an API key or account sign-in, and what cannot run in a browser sandbox.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setTierFilter("ALL")}
              className={`px-2.5 py-1 rounded-md border font-semibold transition ${
                tierFilter === "ALL"
                  ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 border-transparent"
                  : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
              }`}
            >
              All ({honestyEntries.length})
            </button>
            {TIER_ORDER.map((t) => {
              const count = honestyEntries.filter((e) => e.tier === t).length;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTierFilter(t)}
                  className={`px-2.5 py-1 rounded-md border font-semibold transition ${
                    tierFilter === t
                      ? HONESTY_TIER_META[t].badgeClass
                      : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {HONESTY_TIER_META[t].label.split(".")[0]} ({count})
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {filteredHonestyEntries.map((entry) => {
            const meta = HONESTY_TIER_META[entry.tier];
            return (
              <div
                key={entry.id}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col justify-between gap-2"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {entry.name}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded border font-mono text-[10px] shrink-0 ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {entry.summary}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800/80 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400 font-mono truncate">
                    {entry.requirement || "Ready"}
                  </span>
                  {entry.targetTab && onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab(entry.targetTab as ActiveTab)}
                      className="inline-flex items-center gap-0.5 text-cyan-600 dark:text-cyan-400 font-semibold hover:underline shrink-0"
                    >
                      <span>Open</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Server-Managed Model & Database Integrations */}
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Server-Managed Provider Adapters (Environment Secrets)
            </h2>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Keys are managed exclusively in server environment secrets — never stored in browser inputs.
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Object.entries(providers).map(([key, prov]: [string, any]) => (
            <div
              key={key}
              className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{prov.name}</span>
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    testResults[key]?.success
                      ? "text-emerald-600 dark:text-emerald-400"
                      : prov.isConfigured
                      ? "text-cyan-600 dark:text-cyan-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {testResults[key]?.success
                    ? "VERIFIED LIVE"
                    : prov.status === "PLACEHOLDER_VALUE"
                    ? "PLACEHOLDER VALUE"
                    : prov.status === "INVALID_CONFIGURATION"
                    ? "INVALID CONFIG"
                    : prov.isConfigured
                    ? "CONFIGURED"
                    : "API KEY REQUIRED"}
                </span>
              </div>
              <div className="text-slate-600 dark:text-slate-400">
                Model: <span className="font-mono text-slate-800 dark:text-slate-200">{prov.preferredModel}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">{prov.statusMessage}</div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={testingId === key}
                  onClick={() => handleTestProvider(key)}
                  className="px-3 py-1 rounded-md border border-slate-300 dark:border-slate-700 hover:border-cyan-500 font-medium text-xs transition disabled:opacity-50"
                >
                  {testingId === key ? "Testing..." : "Test Connection"}
                </button>
                {testResults[key] && (
                  <span
                    className={`font-mono text-[11px] ${
                      testResults[key].success
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {testResults[key].success ? `OK (${testResults[key].latencyMs}ms)` : "FAILED"}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Centralized Redacted Environment Secret & Configuration Audit */}
        {Array.isArray(configAudit?.providers) && configAudit.providers.length > 0 && (
          <div data-testid="secret-config-audit" className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Redacted Environment Variable &amp; Endpoint Audit ({configAudit.providers.length} Integrations)
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                <span className="px-2 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                  Configured: {configAudit.summary?.configuredCount ?? 0}
                </span>
                <span className="px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                  Placeholders Rejected: {configAudit.summary?.placeholderValueCount ?? 0}
                </span>
                <span className="px-2 py-0.5 rounded border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300">
                  Invalid Config: {configAudit.summary?.invalidConfigurationCount ?? 0}
                </span>
                <span className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300">
                  Startup Non-Blocking: {configAudit.startupBlockingRequired === false ? "YES" : "NO"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {configAudit.providers.map((item: any) => {
                const badgeCls =
                  item.status === "CONFIGURED"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : item.status === "INVALID_CONFIGURATION"
                    ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                    : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300";
                return (
                  <div
                    key={item.providerId}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                        {item.name}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded border font-mono text-[10px] shrink-0 ${badgeCls}`}>
                        {item.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {item.guidance}
                    </p>
                    {Array.isArray(item.placeholderVars) && item.placeholderVars.length > 0 && (
                      <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300 break-words">
                        Placeholder vars: {item.placeholderVars.join(", ")}
                      </div>
                    )}
                    {Array.isArray(item.invalidVars) && item.invalidVars.length > 0 && (
                      <div className="text-[10px] font-mono text-rose-700 dark:text-rose-300 break-words">
                        Invalid vars: {item.invalidVars.join(", ")}
                      </div>
                    )}
                    {Array.isArray(item.missingVars) && item.missingVars.length > 0 && (
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 break-words">
                        Optional missing: {item.missingVars.join(", ")}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Cloud Persistence & Ecosystem Bridges */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <Database className="w-4 h-4 text-indigo-500" />
              <span>Cloud Persistence &amp; Local Store</span>
            </div>
            <div className="space-y-1 text-slate-600 dark:text-slate-400">
              <div>Cloud Database: <span className="font-mono text-emerald-700 dark:text-emerald-400">Firebase Firestore ({user ? "Authenticated Sync" : "Sign-in Ready"})</span></div>
              <div>Server Store: <span className="font-mono text-slate-800 dark:text-slate-200">Atomic JSON Persistent Repository</span></div>
              <div>Health Status: {health?.status === "ok" || health?.status === "healthy" ? "Operational" : "Active"}</div>
            </div>
          </div>

          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <Server className="w-4 h-4 text-cyan-500" />
              <span>External Ecosystem Bridges (Honest Status)</span>
            </div>
            <div className="space-y-1.5">
              {Object.entries(ecosystemBridges).map(([k, b]: [string, any]) => (
                <div key={k} className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                  <span className="truncate">{b.name}</span>
                  <span className={`font-mono text-[11px] shrink-0 ${b.externalDeviceConnected ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
                    {b.capabilityMode}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Granted Permissions & Google Workspace Scopes Manager */}
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-indigo-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Granted Google Workspace Scopes &amp; Service Permissions
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Inspect all {WORKSPACE_SCOPES.length} OAuth 2.0 scopes requested on consent and pause individual Google service integrations anytime.
              </p>
            </div>
          </div>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab("ecosystem")}
              className="text-xs font-semibold text-cyan-600 dark:text-cyan-400 hover:underline flex items-center gap-1 shrink-0"
            >
              <span>Inspect in Ecosystem Hub</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {scopeGroups.map((group) => {
            const isPaused = Boolean(disabledScopes[group.serviceId]);
            return (
              <div
                key={group.serviceId}
                className={`p-3.5 rounded-lg border space-y-2.5 ${
                  isPaused
                    ? "border-amber-500/40 bg-amber-500/5"
                    : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {group.serviceName}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleServiceScope(group.serviceId)}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold shrink-0 transition ${
                      isPaused
                        ? "border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10"
                        : "border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10"
                    }`}
                  >
                    {isPaused ? <ToggleLeft className="w-3.5 h-3.5" /> : <ToggleRight className="w-3.5 h-3.5" />}
                    <span>{isPaused ? "Paused" : "Allowed"}</span>
                  </button>
                </div>

                <div className="space-y-1">
                  {group.scopes.map((sc) => (
                    <div
                      key={sc.scope}
                      className="flex items-center justify-between gap-2 text-[11px] font-mono bg-white dark:bg-slate-900 px-2 py-1 rounded border border-slate-200/80 dark:border-slate-800"
                    >
                      <span className="text-slate-700 dark:text-slate-300 truncate">{sc.shortName}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] shrink-0 ${
                          sc.accessLevel === "Read"
                            ? "text-cyan-700 dark:text-cyan-300 bg-cyan-500/10"
                            : "text-indigo-700 dark:text-indigo-300 bg-indigo-500/10"
                        }`}
                      >
                        {sc.accessLevel}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Security Audit & Activity Log Viewer */}
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ScrollText className="w-4 h-4 text-cyan-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent Activity &amp; Security Audit Log
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Combined stream of client session events (auth, web searches, privacy actions) and backend execution audit entries.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadDiagnostics}
              className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => clearClientActivityLogs()}
              className="px-2.5 py-1 rounded-md border border-rose-500/40 text-rose-600 dark:text-rose-400 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              Clear Session Log
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
            <div className="flex items-center justify-between font-semibold text-slate-800 dark:text-slate-200">
              <span className="flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-cyan-500" />
                Session Activity Events ({clientLogs.length})
              </span>
            </div>
            {clientLogs.length === 0 ? (
              <p className="text-[11px] text-slate-500 py-4 text-center">
                No session security or search events recorded yet.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {clientLogs.slice(0, 20).map((item) => (
                  <div
                    key={item.id}
                    className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {item.action}
                      </span>
                      <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 shrink-0">
                        {item.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 break-words">{item.detail}</p>
                    <div className="text-[10px] font-mono text-slate-400">
                      {new Date(item.timestamp).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
            <div className="flex items-center justify-between font-semibold text-slate-800 dark:text-slate-200">
              <span className="flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-emerald-500" />
                Backend Action &amp; API Audit Trail ({auditLogs.length})
              </span>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-[11px] text-slate-500 py-4 text-center">
                No server-side action executions logged yet.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {auditLogs.map((entry, idx) => (
                  <div
                    key={entry.id || idx}
                    className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {entry.action || entry.event || entry.type || "Server Event"}
                      </span>
                      <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 shrink-0">
                        {entry.status || "LOGGED"}
                      </span>
                    </div>
                    {(entry.detail || entry.summary || entry.toolName) && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 break-words">
                        {entry.detail || entry.summary || entry.toolName}
                      </p>
                    )}
                    {entry.timestamp && (
                      <div className="text-[10px] font-mono text-slate-400">
                        {new Date(entry.timestamp).toLocaleString()}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

