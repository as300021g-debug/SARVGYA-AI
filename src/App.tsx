import React, { Suspense, lazy, useState, useEffect, useRef } from "react";
import { Navbar } from "./components/Navbar";
import { DashboardModule } from "./components/DashboardModule";
import { CommandCenterModal } from "./components/CommandCenterModal";
import { ModelConfigDrawer, IntelligenceMode } from "./components/ModelConfigDrawer";
import { NotificationDrawer } from "./components/NotificationDrawer";
import { WritingToolsDrawer } from "./components/WritingToolsDrawer";
import { SiriAuraOverlay } from "./components/SiriAuraOverlay";
import { ErrorBoundary } from "./components/ErrorBoundary";
import type { LabType } from "./components/InteractiveLabsModule";

const SecurityIntegrationsModule = lazy(() =>
  import("./components/SecurityIntegrationsModule").then((m) => ({ default: m.SecurityIntegrationsModule }))
);
const ChatModule = lazy(() =>
  import("./components/ChatModule").then((m) => ({ default: m.ChatModule }))
);
const MatrixModule = lazy(() =>
  import("./components/MatrixModule").then((m) => ({ default: m.MatrixModule }))
);
const CreativeModule = lazy(() =>
  import("./components/CreativeModule").then((m) => ({ default: m.CreativeModule }))
);
const ScienceModule = lazy(() =>
  import("./components/ScienceModule").then((m) => ({ default: m.ScienceModule }))
);
const StudentCreatorModule = lazy(() =>
  import("./components/StudentCreatorModule").then((m) => ({ default: m.StudentCreatorModule }))
);
const StockModule = lazy(() =>
  import("./components/StockModule").then((m) => ({ default: m.StockModule }))
);
const BuyHatkeModule = lazy(() =>
  import("./components/BuyHatkeModule").then((m) => ({ default: m.BuyHatkeModule }))
);
const WorkspaceModule = lazy(() =>
  import("./components/WorkspaceModule").then((m) => ({ default: m.WorkspaceModule }))
);
const MapsModule = lazy(() =>
  import("./components/MapsModule").then((m) => ({ default: m.MapsModule }))
);
const PluginCenter = lazy(() =>
  import("./components/PluginCenter").then((m) => ({ default: m.PluginCenter }))
);
const EvolutionHUD = lazy(() =>
  import("./components/EvolutionHUD").then((m) => ({ default: m.EvolutionHUD }))
);
const UniversalHub = lazy(() =>
  import("./components/UniversalHub").then((m) => ({ default: m.UniversalHub }))
);
const SpaceTransitModule = lazy(() =>
  import("./components/SpaceTransitModule").then((m) => ({ default: m.SpaceTransitModule }))
);
const InteractiveLabsModule = lazy(() =>
  import("./components/InteractiveLabsModule").then((m) => ({ default: m.InteractiveLabsModule }))
);
const BusinessJobModule = lazy(() =>
  import("./components/BusinessJobModule").then((m) => ({ default: m.BusinessJobModule }))
);
const MemoryKnowledgeModule = lazy(() =>
  import("./components/MemoryKnowledgeModule").then((m) => ({ default: m.MemoryKnowledgeModule }))
);
const MCPSystemWorkspace = lazy(() =>
  import("./components/MCPSystemWorkspace").then((m) => ({ default: m.MCPSystemWorkspace }))
);
const VisionAudioDocLab = lazy(() =>
  import("./components/workspaces/VisionAudioDocLab").then((m) => ({ default: m.VisionAudioDocLab }))
);
const LiveVoiceAgent = lazy(() =>
  import("./components/workspaces/LiveVoiceAgent").then((m) => ({ default: m.LiveVoiceAgent }))
);
const AgentWorkbench = lazy(() =>
  import("./components/workspaces/AgentWorkbench").then((m) => ({ default: m.AgentWorkbench }))
);
const FullStackStudio = lazy(() =>
  import("./components/workspaces/FullStackStudio").then((m) => ({ default: m.FullStackStudio }))
);
const SpeechTranslateStudio = lazy(() =>
  import("./components/workspaces/SpeechTranslateStudio").then((m) => ({ default: m.SpeechTranslateStudio }))
);
const StructuredPromptStudio = lazy(() =>
  import("./components/workspaces/StructuredPromptStudio").then((m) => ({ default: m.StructuredPromptStudio }))
);
const OmniCoreHardwareHub = lazy(() =>
  import("./components/OmniCoreHardwareHub").then((m) => ({ default: m.OmniCoreHardwareHub }))
);
const GoogleKeepModule = lazy(() =>
  import("./components/GoogleKeepModule").then((m) => ({ default: m.GoogleKeepModule }))
);
const ActionCenterWorkspace = lazy(() =>
  import("./components/action-center/ActionCenterWorkspace").then((m) => ({ default: m.ActionCenterWorkspace }))
);
const GoogleEcosystemHub = lazy(() =>
  import("./components/GoogleEcosystemHub").then((m) => ({ default: m.GoogleEcosystemHub }))
);
const MediaDevHubModule = lazy(() =>
  import("./components/MediaDevHubModule").then((m) => ({ default: m.MediaDevHubModule }))
);
const GlobalSearchModule = lazy(() =>
  import("./components/GlobalSearchModule").then((m) => ({ default: m.GlobalSearchModule }))
);
import { ActiveTab, AppNotification, UserProfile, ModelParameters, AccessibilitySettings } from "./types";
import { useFirebase } from "./lib/FirebaseContext";
import { authFetch } from "./lib/authFetch";
import { brainwaveSynthesizer } from "./utils/brainwaveSynthesizer";
import { detectWakeWord } from "./lib/omniverseUtils";
import { sanitizeLegacyModelId } from "./lib/honestyRegistry";
import EvolutionWorker from "./workers/evolutionWorker?worker&inline";
import {
  AccentColorId,
  ThemePreference,
  VoiceLocaleId,
  normalizeAccentColor,
  normalizeThemePreference,
  normalizeVoiceLocale,
  resolveEffectiveTheme,
} from "./lib/themeUtils";

const THEME_STORAGE_KEY = "sarvagya_theme";
const ACCENT_STORAGE_KEY = "sarvagya_accent_v1";
const VOICE_LOCALE_STORAGE_KEY = "sarvagya_voice_locale_v1";
const USAGE_STORAGE_KEY = "sarvagya_tab_usage_v1";
const NOTIF_READ_STORAGE_KEY = "sarvagya_notifications_read_v1";
const QUIET_HOURS_STORAGE_KEY = "sarvagya_quiet_hours_v1";
const A11Y_STORAGE_KEY = "sarvagya_accessibility_v1";

const VALID_INITIAL_TABS: ReadonlySet<ActiveTab> = new Set([
  "dashboard", "web-search", "ecosystem", "media-hub", "cloud-dev",
  "chat", "astra", "omni-core", "vision-lab", "live-agent",
  "creative", "agent-workbench", "software-studio", "speech-translate",
  "mcp", "universal", "matrix", "science", "student", "stocks",
  "buyhatke", "workspace", "maps", "space", "labs", "business",
  "memory", "plugins", "evolution", "security", "keep",
  "action-center", "structured-studio",
]);

const VALID_LAB_PARAMS: ReadonlySet<LabType> = new Set([
  "physics", "chemistry", "genetics", "circuits", "advanced_simulations", "analytics", "arcade",
]);

export default function App() {
  const { user, isAuthLoading } = useFirebase();
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (typeof window === "undefined") return "dashboard";
    const tabParam = new URLSearchParams(window.location.search).get("tab") as ActiveTab | null;
    return tabParam && VALID_INITIAL_TABS.has(tabParam) ? tabParam : "dashboard";
  });
  const [initialLabParam] = useState<LabType | undefined>(() => {
    if (typeof window === "undefined") return undefined;
    const labParam = new URLSearchParams(window.location.search).get("lab") as LabType | null;
    return labParam && VALID_LAB_PARAMS.has(labParam) ? labParam : undefined;
  });
  const [isCommandCenterOpen, setIsCommandCenterOpen] = useState(false);
  const [isModelDrawerOpen, setIsModelDrawerOpen] = useState(false);
  const [activeConfigMode, setActiveConfigMode] = useState<IntelligenceMode>("auto");
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isWritingToolsOpen, setIsWritingToolsOpen] = useState(false);
  const [writingToolsSeedText, setWritingToolsSeedText] = useState("");
  const [isSiriAuraActive, setIsSiriAuraActive] = useState(false);
  const [siriTranscript, setSiriTranscript] = useState("");
  const siriRecognitionRef = useRef<any>(null);
  const [pendingChatPrompt, setPendingChatPrompt] = useState<string | null>(null);
  const [pendingChatId, setPendingChatId] = useState<string | null>(null);
  const [pendingWebQuery, setPendingWebQuery] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isRefreshingNotifications, setIsRefreshingNotifications] = useState(false);
  const [quietHours, setQuietHours] = useState<boolean>(() => {
    try {
      return localStorage.getItem(QUIET_HOURS_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    try {
      return normalizeThemePreference(localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      return "dark";
    }
  });

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return true;
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mql.addEventListener("change", listener);
    return () => mql.removeEventListener("change", listener);
  }, []);

  const resolvedTheme = resolveEffectiveTheme(themePreference, systemPrefersDark);

  const [accentColor, setAccentColor] = useState<AccentColorId>(() => {
    try {
      return normalizeAccentColor(localStorage.getItem(ACCENT_STORAGE_KEY));
    } catch {
      return "cyan";
    }
  });

  const [voiceLocale, setVoiceLocale] = useState<VoiceLocaleId>(() => {
    try {
      return normalizeVoiceLocale(localStorage.getItem(VOICE_LOCALE_STORAGE_KEY));
    } catch {
      return "en-US";
    }
  });

  const [accessibility, setAccessibility] = useState<AccessibilitySettings>(() => {
    try {
      const saved = localStorage.getItem(A11Y_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          fontScale: parsed.fontScale === "large" || parsed.fontScale === "xl" ? parsed.fontScale : "normal",
          highContrast: Boolean(parsed.highContrast),
          reducedMotion: Boolean(parsed.reducedMotion),
        };
      }
    } catch {}
    return { fontScale: "normal", highContrast: false, reducedMotion: false };
  });

  const [usageCounts, setUsageCounts] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(USAGE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {}
    return { dashboard: 1 };
  });

  const [backupNotice, setBackupNotice] = useState<{ type: "error" | "success"; message: string } | null>(null);

  const [modelParams, setModelParams] = useState<ModelParameters>(() => {
    const saved = localStorage.getItem("sarvagya_model_params");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          maxOutputTokens: 8192,
          ...parsed,
          model: sanitizeLegacyModelId(parsed?.model),
        };
      } catch {}
    }
    return {
      model: "gemini-4-hydrogen",
      temperature: 0.7,
      topP: 0.95,
      maxOutputTokens: 8192,
      thinkingBudget: 2048,
      systemInstruction: "You are SARVAGYA AI, the grounded multi-workspace intelligence platform.",
      deepThinkingEnabled: true,
      searchGroundingEnabled: true,
      activePersona: "MENTOR",
    };
  });

  const handleUpdateParams = (updates: Partial<ModelParameters>) => {
    setModelParams((prev) => {
      const next = { ...prev, ...updates };
      localStorage.setItem("sarvagya_model_params", JSON.stringify(next));
      return next;
    });
  };

  const handleSelectIntelligenceMode = (mode: IntelligenceMode) => {
    setActiveConfigMode(mode);
    const modePresets: Record<IntelligenceMode, Partial<ModelParameters>> = {
      auto: {
        model: "gemini-4-hydrogen",
        temperature: 0.7,
        topP: 0.95,
        deepThinkingEnabled: true,
        searchGroundingEnabled: true,
        thinkingBudget: 2048,
      },
      quick: {
        model: "gemini-3.5-flash-lite",
        temperature: 0.6,
        deepThinkingEnabled: false,
        thinkingBudget: 0,
      },
      reasoning: {
        model: "gemini-3.1-pro-preview",
        temperature: 0.4,
        deepThinkingEnabled: true,
        thinkingBudget: 8192,
        activePersona: "ANALYST",
      },
      research: {
        model: "gemini-3-flash-preview",
        temperature: 0.3,
        searchGroundingEnabled: true,
        deepThinkingEnabled: true,
        activePersona: "ANALYST",
      },
      coding: {
        model: "gemini-3-flash-preview",
        temperature: 0.2,
        deepThinkingEnabled: true,
        thinkingBudget: 4096,
        activePersona: "ANALYST",
      },
      vision: {
        model: "gemini-3-flash-preview",
        temperature: 0.5,
        deepThinkingEnabled: true,
      },
      long_doc: {
        model: "gemini-3-flash-preview",
        temperature: 0.3,
        maxOutputTokens: 32768,
        deepThinkingEnabled: true,
      },
      creative: {
        model: "gemini-3-flash-preview",
        temperature: 1.0,
        topP: 0.95,
        activePersona: "CREATOR",
      },
      council: {
        model: "gemini-3.1-pro-preview",
        temperature: 0.5,
        searchGroundingEnabled: true,
        deepThinkingEnabled: true,
        thinkingBudget: 8192,
      },
    };
    handleUpdateParams(modePresets[mode]);
  };

  const handleExportBackup = () => {
    const backup: Record<string, any> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) {
        backup[key] = localStorage.getItem(key);
      }
    }
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sarvagya_full_backup_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result as string);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("Backup file must be a JSON key-value object.");
        }
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "string") {
            localStorage.setItem(k, v);
          }
        }
        setBackupNotice({ type: "success", message: "Workspace backup imported. Reloading..." });
        window.location.reload();
      } catch (err: any) {
        setBackupNotice({
          type: "error",
          message: `Invalid backup JSON file: ${err?.message || "unable to parse"}`,
        });
      }
    };
    reader.readAsText(file);
  };

  const [profile, setProfile] = useState<UserProfile>({
    name: "Sarvagya Commander",
    avatar: "⚡",
    theme: themePreference,
    goal: "Grounded Multi-Model Intelligence & Automation",
    interests: "Deep Learning, Quantitative Finance, Bioscience, Spatial Navigation, Deal Intelligence",
    created: new Date().toISOString(),
    learningStyle: "Interactive Multi-Model",
    pacing: "Adaptive",
    allowGoogleSearch: true,
    allowOfficeFeed: true,
    allowSelfUpdates: true,
    communicationStyle: "Analytical, Insightful & Direct",
    interactionCount: 0,
    brainwaveProfile: "Beta",
    soundscapeEnabled: false,
    soundscapeVolume: 0.35,
    pinnedApps: ["google-drive", "google-sheets", "gmail", "gemini-live", "buyhatke", "stocks"],
  });

  // Sync Tailwind dark class, accent dataset & storage whenever themePreference/accent changes
  useEffect(() => {
    document.documentElement.classList.toggle("dark", resolvedTheme === "dark");
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themePreference);
    } catch {}
    setProfile((prev) => (prev.theme === themePreference ? prev : { ...prev, theme: themePreference }));
  }, [themePreference, resolvedTheme]);

  useEffect(() => {
    document.documentElement.dataset.accent = accentColor;
    try {
      localStorage.setItem(ACCENT_STORAGE_KEY, accentColor);
    } catch {}
  }, [accentColor]);

  useEffect(() => {
    try {
      localStorage.setItem(VOICE_LOCALE_STORAGE_KEY, voiceLocale);
    } catch {}
  }, [voiceLocale]);

  // Sync accessibility DOM classes & storage
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("a11y-font-large", accessibility.fontScale === "large");
    root.classList.toggle("a11y-font-xl", accessibility.fontScale === "xl");
    root.classList.toggle("a11y-high-contrast", accessibility.highContrast);
    root.classList.toggle("a11y-reduced-motion", accessibility.reducedMotion);
    try {
      localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(accessibility));
    } catch {}
  }, [accessibility]);

  const handleUpdateAccessibility = (updates: Partial<AccessibilitySettings>) => {
    setAccessibility((prev) => ({ ...prev, ...updates }));
  };

  const handleToggleTheme = () => {
    setThemePreference((prev) => {
      if (prev === "dark") return "light";
      if (prev === "light") return "system";
      return "dark";
    });
  };

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (profile.allowSelfUpdates) {
      setUsageCounts((prev) => {
        const next = { ...prev, [tab]: (prev[tab] || 0) + 1 };
        try {
          localStorage.setItem(USAGE_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
    }
  };

  const handleResetUsageTelemetry = () => {
    const clean = { [activeTab]: 1 };
    setUsageCounts(clean);
    try {
      localStorage.setItem(USAGE_STORAGE_KEY, JSON.stringify(clean));
    } catch {}
  };

  const [workerTicks, setWorkerTicks] = useState(0);
  const [workerFeed, setWorkerFeed] = useState<Array<{ timestamp: number; tickIndex: number; payloadSize: number; source: string }>>([]);
  const [isSoundscapeActive, setIsSoundscapeActive] = useState(false);
  const [cacheStats, setCacheStats] = useState<{
    shellCacheCount: number;
    aiCacheCount: number;
    profileCacheCount: number;
    status: string;
  } | null>(null);

  const workerRef = useRef<Worker | null>(null);

  // Initialize Service Worker
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          console.log("[Service Worker] Registered successfully:", reg.scope);
          refreshCacheStats();
        })
        .catch((err) => {
          console.warn("[Service Worker] Registration notice:", err);
        });
    }
  }, []);

  // Initialize Evolution Background Worker (inlined/bundled via Vite to avoid proxy/SPA HTML fallbacks)
  useEffect(() => {
    try {
      const worker = new EvolutionWorker();
      workerRef.current = worker;

      worker.onmessage = (e) => {
        const data = e.data;
        if (data && data.type === "WORKER_HEARTBEAT") {
          setWorkerTicks(data.tickIndex);
          setWorkerFeed((prev) => [data, ...prev.slice(0, 19)]);
        }
      };

      worker.onerror = (err) => {
        err.preventDefault();
        console.warn("Background Worker notice:", err.message || "Worker execution error");
      };

      worker.postMessage({ command: "START_STREAM" });

      return () => {
        worker.postMessage({ command: "STOP_STREAM" });
        worker.terminate();
      };
    } catch (err) {
      console.warn("Background Worker initialization note:", err);
    }
  }, []);

  // Fetch initial profile only when signed in
  useEffect(() => {
    if (isAuthLoading || !user) return;
    authFetch("/api/user/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.name) {
          setProfile((prev) => ({ ...prev, ...data, theme: themePreference }));
        }
      })
      .catch(() => {});
  }, [user, isAuthLoading]);

  const fetchNotifications = async () => {
    setIsRefreshingNotifications(true);
    try {
      const res = await fetch("/api/notifications/summary");
      const data = await res.json();
      if (Array.isArray(data?.items)) {
        let readIds: string[] = [];
        try {
          readIds = JSON.parse(localStorage.getItem(NOTIF_READ_STORAGE_KEY) || "[]");
        } catch {}
        const readSet = new Set(readIds);
        setNotifications(
          data.items.map((item: any) => ({
            ...item,
            read: readSet.has(item.id),
          }))
        );
      }
    } catch {} finally {
      setIsRefreshingNotifications(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  const handleMarkNotificationRead = (id: string) => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
      try {
        localStorage.setItem(
          NOTIF_READ_STORAGE_KEY,
          JSON.stringify(next.filter((n) => n.read).map((n) => n.id))
        );
      } catch {}
      return next;
    });
  };

  const handleMarkAllNotificationsRead = () => {
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      try {
        localStorage.setItem(NOTIF_READ_STORAGE_KEY, JSON.stringify(next.map((n) => n.id)));
      } catch {}
      return next;
    });
  };

  const handleToggleQuietHours = () => {
    setQuietHours((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(QUIET_HOURS_STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  };

  const refreshCacheStats = () => {
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
      const messageChannel = new MessageChannel();
      messageChannel.port1.onmessage = (event) => {
        if (event.data) {
          setCacheStats(event.data);
        }
      };
      navigator.serviceWorker.controller.postMessage({ type: "GET_CACHE_STATS" }, [messageChannel.port2]);
    }
  };

  const clearCaches = () => {
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
      const messageChannel = new MessageChannel();
      messageChannel.port1.onmessage = () => {
        refreshCacheStats();
      };
      navigator.serviceWorker.controller.postMessage({ type: "CLEAR_ALL_CACHES" }, [messageChannel.port2]);
    }
  };

  const toggleSoundscape = () => {
    if (isSoundscapeActive) {
      brainwaveSynthesizer.stop();
      setIsSoundscapeActive(false);
    } else {
      brainwaveSynthesizer.start(profile.brainwaveProfile, profile.soundscapeVolume);
      setIsSoundscapeActive(true);
    }
  };

  const handleUpdateBrainwaveVolume = (vol: number) => {
    setProfile((prev) => ({ ...prev, soundscapeVolume: vol }));
    brainwaveSynthesizer.setVolume(vol);
  };

  const handleSelectBrainwaveProfile = (prof: "Delta" | "Theta" | "Alpha" | "Beta" | "Gamma") => {
    setProfile((prev) => ({ ...prev, brainwaveProfile: prof }));
    if (isSoundscapeActive) {
      brainwaveSynthesizer.start(prof, profile.soundscapeVolume);
    }
  };

  const handleOpenWritingTools = () => {
    const selected = window.getSelection?.()?.toString().trim() || "";
    if (selected) setWritingToolsSeedText(selected);
    setIsWritingToolsOpen(true);
  };

  const handleToggleSiriAura = () => {
    if (isSiriAuraActive) {
      try {
        siriRecognitionRef.current?.stop();
      } catch {}
      setIsSiriAuraActive(false);
      return;
    }

    setSiriTranscript("");
    setIsSiriAuraActive(true);
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;

    try {
      const rec = new SpeechRec();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = voiceLocale;
      rec.onresult = (event: any) => {
        let interim = "";
        let finalText = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalText += piece;
          else interim += piece;
        }
        setSiriTranscript((finalText || interim).trim());
        if (finalText.trim()) {
          const parsed = detectWakeWord(finalText);
          const cleanCmd = parsed.matched && parsed.trailingCommand ? parsed.trailingCommand : finalText.trim();
          setIsSiriAuraActive(false);
          setPendingChatPrompt(cleanCmd);
          handleSelectTab("chat");
        }
      };
      rec.onerror = () => setIsSiriAuraActive(false);
      rec.onend = () => setIsSiriAuraActive(false);
      siriRecognitionRef.current = rec;
      rec.start();
    } catch {
      setIsSiriAuraActive(false);
    }
  };

  // Keyboard shortcut for Universal Command Center (Cmd+K / Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandCenterOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const isFullViewportWorkspace =
    activeTab === "chat" || activeTab === "astra" || activeTab === "omni-core";

  return (
    <div
      className={`${
        isFullViewportWorkspace
          ? "h-dvh overflow-hidden [@media(max-height:560px)]:h-auto [@media(max-height:560px)]:min-h-dvh [@media(max-height:560px)]:overflow-y-auto"
          : "min-h-screen"
      } bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-3 focus:py-2 focus:rounded-lg focus:bg-cyan-500 focus:text-slate-950 focus:font-semibold focus:text-xs focus:shadow-lg"
      >
        Skip to main content
      </a>
      {/* Top Navbar & HUD */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={handleSelectTab}
        profile={profile}
        workerTicks={workerTicks}
        isSoundscapeActive={isSoundscapeActive}
        toggleSoundscape={toggleSoundscape}
        onOpenCommandCenter={() => setIsCommandCenterOpen(true)}
        onOpenModelDrawer={() => setIsModelDrawerOpen(true)}
        onOpenWritingTools={handleOpenWritingTools}
        onToggleSiriAura={handleToggleSiriAura}
        isSiriAuraActive={isSiriAuraActive}
        onOpenNotifications={() => {
          fetchNotifications();
          setIsNotificationsOpen(true);
        }}
        unreadNotificationCount={quietHours ? 0 : notifications.filter((n) => !n.read).length}
        selectedModel={modelParams.model}
        theme={resolvedTheme}
        themePreference={themePreference}
        onToggleTheme={handleToggleTheme}
      />

      <SiriAuraOverlay
        active={isSiriAuraActive}
        label="SARVAGYA Foreground Voice — Speak command"
        transcript={siriTranscript}
        voiceLocale={voiceLocale}
        onChangeVoiceLocale={(loc) => {
          setVoiceLocale(loc);
          if (siriRecognitionRef.current) {
            try {
              siriRecognitionRef.current.lang = loc;
            } catch {}
          }
        }}
        onDismiss={handleToggleSiriAura}
      />

      <WritingToolsDrawer
        isOpen={isWritingToolsOpen}
        onClose={() => setIsWritingToolsOpen(false)}
        initialText={writingToolsSeedText}
        onSendToChat={(txt) => {
          setPendingChatPrompt(txt);
          handleSelectTab("chat");
        }}
      />

      {/* Global Model & Parameter Configuration Drawer */}
      <ModelConfigDrawer
        isOpen={isModelDrawerOpen}
        onClose={() => setIsModelDrawerOpen(false)}
        params={modelParams}
        onUpdateParams={handleUpdateParams}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        activeMode={activeConfigMode}
        onSelectMode={handleSelectIntelligenceMode}
      />

      {/* Stateful Notification Center Drawer */}
      <NotificationDrawer
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        notifications={notifications}
        quietHours={quietHours}
        onToggleQuietHours={handleToggleQuietHours}
        onMarkRead={handleMarkNotificationRead}
        onMarkAllRead={handleMarkAllNotificationsRead}
        onRefresh={fetchNotifications}
        isRefreshing={isRefreshingNotifications}
        onNavigateTab={handleSelectTab}
      />

      {/* Universal Command Center Modal */}
      <CommandCenterModal
        isOpen={isCommandCenterOpen}
        onClose={() => setIsCommandCenterOpen(false)}
        onNavigateTab={(tab, payload, chatId) => {
          if (tab === "chat" && chatId) {
            setPendingChatId(chatId);
          } else if (tab === "chat" && payload) {
            setPendingChatPrompt(payload);
          } else if (tab === "web-search" && payload) {
            setPendingWebQuery(payload);
          }
          handleSelectTab(tab);
          setIsCommandCenterOpen(false);
        }}
      />

      {backupNotice && (
        <div
          className={`fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-xl border text-xs font-medium shadow-2xl flex items-center gap-3 ${
            backupNotice.type === "error"
              ? "bg-rose-950/95 border-rose-500/50 text-rose-200"
              : "bg-emerald-950/95 border-emerald-500/50 text-emerald-200"
          }`}
        >
          <span>{backupNotice.message}</span>
          <button
            type="button"
            onClick={() => setBackupNotice(null)}
            className="text-white/80 hover:text-white underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main View Port */}
      <main id="main-content" tabIndex={-1} className="flex-1 min-h-0 flex flex-col overflow-x-hidden [@media(max-height:560px)]:overflow-visible focus:outline-none">
        <ErrorBoundary resetKey={activeTab} onReturnHome={() => handleSelectTab("dashboard")}>
        <Suspense
          fallback={
            <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center gap-3 p-8 text-slate-500 dark:text-slate-400">
              <div className="w-7 h-7 rounded-full border-2 border-cyan-500/30 border-t-cyan-400 animate-spin" />
              <div className="text-xs font-mono tracking-wider uppercase">
                Loading Workspace Module...
              </div>
            </div>
          }
        >
        {/* Customizable Home Dashboard */}
        {activeTab === "dashboard" && (
          <DashboardModule
            profile={profile}
            theme={resolvedTheme}
            onToggleTheme={handleToggleTheme}
            onNavigateTab={handleSelectTab}
            onOpenChat={(chatId) => {
              setPendingChatId(chatId);
              handleSelectTab("chat");
            }}
            onOpenCommandCenter={() => setIsCommandCenterOpen(true)}
            usageCounts={usageCounts}
          />
        )}

        {/* Global Web Search */}
        {activeTab === "web-search" && (
          <GlobalSearchModule
            initialQuery={pendingWebQuery}
            onClearInitialQuery={() => setPendingWebQuery(null)}
          />
        )}

        {/* Security, Privacy & Integrations Center */}
        {activeTab === "security" && (
          <SecurityIntegrationsModule
            profile={profile}
            setProfile={setProfile}
            onExportBackup={handleExportBackup}
            onResetUsageTelemetry={handleResetUsageTelemetry}
            accessibility={accessibility}
            onUpdateAccessibility={handleUpdateAccessibility}
            themePreference={themePreference}
            onSelectThemePreference={setThemePreference}
            accentColor={accentColor}
            onSelectAccentColor={setAccentColor}
            onNavigateTab={handleSelectTab}
          />
        )}

        {/* Autonomous Action Center */}
        {activeTab === "action-center" && <ActionCenterWorkspace />}

        {/* Premier Hardware + Software 24/7 Workspace */}
        {activeTab === "omni-core" && (
          <OmniCoreHardwareHub
            onOpenPythonRunner={() => setIsCommandCenterOpen(true)}
          />
        )}

        {/* Core Workspaces */}
        {activeTab === "chat" && (
          <ChatModule
            onNavigateTab={handleSelectTab}
            modelParams={modelParams}
            onUpdateModelParams={handleUpdateParams}
            userProfile={profile}
            themePreference={themePreference}
            resolvedTheme={resolvedTheme}
            onSelectThemePreference={setThemePreference}
            accentColor={accentColor}
            onSelectAccentColor={setAccentColor}
            pendingPrompt={pendingChatPrompt}
            onClearPendingPrompt={() => setPendingChatPrompt(null)}
            pendingChatId={pendingChatId}
            onClearPendingChatId={() => setPendingChatId(null)}
            accessibility={accessibility}
            onUpdateAccessibility={handleUpdateAccessibility}
          />
        )}
        {activeTab === "astra" && (
          <ChatModule
            onNavigateTab={handleSelectTab}
            initialAstraMode={true}
            modelParams={modelParams}
            onUpdateModelParams={handleUpdateParams}
            userProfile={profile}
            themePreference={themePreference}
            resolvedTheme={resolvedTheme}
            onSelectThemePreference={setThemePreference}
            accentColor={accentColor}
            onSelectAccentColor={setAccentColor}
            accessibility={accessibility}
            onUpdateAccessibility={handleUpdateAccessibility}
          />
        )}
        {activeTab === "vision-lab" && <VisionAudioDocLab />}
        {activeTab === "live-agent" && <LiveVoiceAgent />}
        {activeTab === "creative" && <CreativeModule />}
        {activeTab === "agent-workbench" && <AgentWorkbench />}
        {activeTab === "software-studio" && <FullStackStudio />}
        {activeTab === "structured-studio" && (
          <StructuredPromptStudio
            defaultModel={modelParams.model}
            onOpenInChat={(promptText) => {
              setPendingChatPrompt(promptText);
              handleSelectTab("chat");
            }}
          />
        )}
        {activeTab === "speech-translate" && <SpeechTranslateStudio />}

        {/* Specialized Modules */}
        {activeTab === "mcp" && <MCPSystemWorkspace />}
        {activeTab === "universal" && <UniversalHub />}
        {activeTab === "matrix" && <MatrixModule />}
        {activeTab === "science" && <ScienceModule />}
        {activeTab === "student" && <StudentCreatorModule />}
        {activeTab === "space" && <SpaceTransitModule />}
        {activeTab === "labs" && <InteractiveLabsModule initialLab={initialLabParam} />}
        {activeTab === "business" && <BusinessJobModule />}
        {activeTab === "memory" && <MemoryKnowledgeModule />}
        {activeTab === "stocks" && <StockModule />}
        {activeTab === "buyhatke" && <BuyHatkeModule />}
        {activeTab === "workspace" && <WorkspaceModule />}
        {activeTab === "ecosystem" && (
          <GoogleEcosystemHub
            onNavigateTab={handleSelectTab}
            onAskGemini={(promptText) => {
              setPendingChatPrompt(promptText);
              handleSelectTab("chat");
            }}
          />
        )}
        {activeTab === "media-hub" && (
          <MediaDevHubModule
            initialSection="media"
            onNavigateTab={handleSelectTab}
            onAskGemini={(promptText) => {
              setPendingChatPrompt(promptText);
              handleSelectTab("chat");
            }}
          />
        )}
        {activeTab === "cloud-dev" && (
          <MediaDevHubModule
            initialSection="dev"
            onNavigateTab={handleSelectTab}
            onAskGemini={(promptText) => {
              setPendingChatPrompt(promptText);
              handleSelectTab("chat");
            }}
          />
        )}
        {activeTab === "keep" && (
          <GoogleKeepModule
            onNavigateTab={handleSelectTab}
            onAskGemini={(promptText) => {
              setPendingChatPrompt(promptText);
              handleSelectTab("chat");
            }}
          />
        )}
        {activeTab === "maps" && <MapsModule />}
        {activeTab === "plugins" && <PluginCenter />}
        {activeTab === "evolution" && (
          <EvolutionHUD
            profile={profile}
            setProfile={setProfile}
            workerTicks={workerTicks}
            workerFeed={workerFeed}
            isSoundscapeActive={isSoundscapeActive}
            toggleSoundscape={toggleSoundscape}
            cacheStats={cacheStats}
            onRefreshCacheStats={refreshCacheStats}
            onClearCaches={clearCaches}
            onUpdateBrainwaveVolume={handleUpdateBrainwaveVolume}
            onSelectBrainwaveProfile={handleSelectBrainwaveProfile}
            usageCounts={usageCounts}
            preferredModel={modelParams.model}
            onSelectPreferredModel={(model) => handleUpdateParams({ model })}
            onNavigateTab={handleSelectTab}
            onResetUsageTelemetry={handleResetUsageTelemetry}
          />
        )}
        </Suspense>
        </ErrorBoundary>
      </main>

      {/* Universal Footer (omitted on full-viewport workspaces so composers stay visible) */}
      {!isFullViewportWorkspace && (
        <footer className="py-2.5 px-4 bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-900 text-center text-[11px] text-slate-600 dark:text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-slate-800 dark:text-slate-400 font-medium">SARVAGYA AI Studio</span>
            <span>• Server-Side Grounded Execution</span>
          </div>
          <div className="text-slate-500">
            Gemini • Google Workspace &amp; Keep • Action Center • MCP &amp; Security Hub
          </div>
        </footer>
      )}
    </div>
  );
}
