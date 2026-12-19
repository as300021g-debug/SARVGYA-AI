import React, { useState, useEffect, useRef } from "react";
import {
  Cpu,
  Zap,
  Camera,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Globe,
  Clock,
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  ExternalLink,
  Shield,
  Activity,
  Trash2,
  Calendar,
  CalendarPlus,
  Watch,
  ShieldAlert,
} from "lucide-react";
import { haversineKm } from "../lib/ventureMath.ts";
import { DataFreshnessBadge } from "./visual/DataFreshnessBadge.tsx";
import { deriveFreshnessStatus } from "../lib/freshnessUtils.ts";
import {
  VoiceLocaleId,
  VOICE_LOCALE_OPTIONS,
  normalizeVoiceLocale,
  AssistantActionPreview,
  requiresConfirmationPreview,
} from "../lib/themeUtils.ts";
import { useFirebase } from "../lib/FirebaseContext.tsx";
import { authFetch } from "../lib/authFetch.ts";

export interface OmniCoreHardwareHubProps {
  onOpenPythonRunner?: () => void;
}

export const OmniCoreHardwareHub: React.FC<OmniCoreHardwareHubProps> = ({
  onOpenPythonRunner,
}) => {
  const { user, isAuthLoading } = useFirebase();
  // --- 0. Navigation sub-tab in Omni Core ---
  const [subTab, setSubTab] = useState<"assistants" | "calendar-watch" | "telemetry" | "agents" | "markets">("assistants");

  // --- Real-Time Watch & Stopwatch State ---
  const [liveClock, setLiveClock] = useState<string>(() => new Date().toLocaleTimeString());
  const [stopwatchSeconds, setStopwatchSeconds] = useState<number>(0);
  const [isStopwatchRunning, setIsStopwatchRunning] = useState<boolean>(false);
  const stopwatchIntervalRef = useRef<any>(null);

  // --- Calendar Scheduling State ---
  const [calendarEvents, setCalendarEvents] = useState<Array<{
    id: string;
    title: string;
    time: string;
    category?: "Meeting" | "Focus" | "Launch" | "General";
  }>>(() => {
    try {
      const saved = localStorage.getItem("SARVAGYA_CALENDAR_STORE");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [newEventTitle, setNewEventTitle] = useState<string>("");
  const [newEventTime, setNewEventTime] = useState<string>("");
  const [quickEventInput, setQuickEventInput] = useState<string>("");
  const [showEventModal, setShowEventModal] = useState<boolean>(false);

  // --- Live Markets & Autonomous Agent Execution State ---
  const [liveMarkets, setLiveMarkets] = useState<{
    nifty?: { price: number | null; changePercent: number | null };
    sensex?: { price: number | null; changePercent: number | null };
    btcUsd?: number | null;
    goldUsd?: { price: number | null; changePercent: number | null };
    loading: boolean;
    lastRetrievedAt: number | null;
    error: string | null;
  }>({ loading: false, lastRetrievedAt: null, error: null });
  const [liveAgentJob, setLiveAgentJob] = useState<{
    running: boolean;
    title: string;
    modelUsed?: string;
    latencyMs?: number;
    output?: string;
    error?: string;
  }>({
    running: false,
    title: "Multi-Step ISRO Telemetry & Market Verification Pipeline",
  });

  // --- 1. State: Hardware Telemetry ---
  const [cpuCores, setCpuCores] = useState<number | string>("Syncing...");
  const [deviceRam, setDeviceRam] = useState<string>("Syncing...");
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [isCharging, setIsCharging] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [networkType, setNetworkType] = useState<string>("");
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);

  // --- 2. State: Quota Renewal Countdown ---
  const [dailyQuotaCountdown, setDailyQuotaCountdown] = useState<string>("--:--:--");

  // --- 3. State: Cognitive Engines ---
  const [selectedEngine, setSelectedEngine] = useState<"omni" | "carbon" | "flash" | "assistant">("omni");
  const [enableWebSearch, setEnableWebSearch] = useState<boolean>(true);

  // --- 4. State: Foreground Voice Assistant Loop ---
  const [isVoiceLoopActive, setIsVoiceLoopActive] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [voiceTranscript, setVoiceTranscript] = useState<string>("");
  const [voiceLocale, setVoiceLocale] = useState<VoiceLocaleId>(() => {
    try {
      return normalizeVoiceLocale(localStorage.getItem("sarvagya_voice_locale_v1"));
    } catch {
      return "en-US";
    }
  });
  const voiceLocaleRef = useRef<VoiceLocaleId>(voiceLocale);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    voiceLocaleRef.current = voiceLocale;
    try {
      localStorage.setItem("sarvagya_voice_locale_v1", voiceLocale);
    } catch {}
    if (recognitionRef.current) {
      recognitionRef.current.lang = voiceLocale;
    }
  }, [voiceLocale]);

  // --- Confirmation Preview Gate for sensitive/external assistant actions ---
  const [pendingConfirmation, setPendingConfirmation] = useState<{
    preview: AssistantActionPreview;
    execute: () => void | Promise<void>;
  } | null>(null);

  // --- 5. State: Hardware Camera & Screen Vision ---
  const [visionMode, setVisionMode] = useState<"none" | "camera" | "screen">("none");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // --- 6. State: Server-Persisted Outbound Automation Webhooks ---
  const [webhooks, setWebhooks] = useState<Array<{ id: string; name: string; url: string; method: "POST" | "GET" }>>([]);
  const [newWebhookName, setNewWebhookName] = useState<string>("");
  const [newWebhookUrl, setNewWebhookUrl] = useState<string>("");
  const [webhookFeedback, setWebhookFeedback] = useState<string | null>(null);

  // --- 7. State: Google Assistant Timers, Tasks & Natural Command Bar ---
  const [timerSeconds, setTimerSeconds] = useState<number>(0);
  const [timerDisplay, setTimerDisplay] = useState<string>("00:00");
  const [tasks, setTasks] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("SARVAGYA_TASKS_STORE");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [taskIdMap, setTaskIdMap] = useState<Record<string, string>>({});
  const [activeTimerId, setActiveTimerId] = useState<string | null>(null);
  const [assistantCmdInput, setAssistantCmdInput] = useState<string>("");
  const [assistantStatus, setAssistantStatus] = useState<string | null>(null);
  const [assistantCmdLoading, setAssistantCmdLoading] = useState<boolean>(false);
  const [newTaskInput, setNewTaskInput] = useState<string>("");
  const timerIntervalRef = useRef<any>(null);

  // --- 8. State: Opus Code Interactive Studio ---
  const [isStudioOpen, setIsStudioOpen] = useState<boolean>(false);
  const [studioPreviewCode, setStudioPreviewCode] = useState<string>("");

  // --- 9. State: Galaxy Interpreter Language ---
  const [interpreterLang, setInterpreterLang] = useState<string>("Hindi");

  // --- 10. State: Chat & Query Stream ---
  const [inputPrompt, setInputPrompt] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [messages, setMessages] = useState<Array<{
    id: string;
    role: "user" | "assistant" | "system";
    text: string;
    sources?: Array<{ title: string; uri: string }>;
    engine?: string;
    timestamp: string;
    executableHtml?: string;
  }>>([
    {
      id: "init-1",
      role: "system",
      text: "SARVAGYA AI OMNI-OS INITIALIZED. Created by Aryan Sharma. Multimodal Gemini Engine, Live Hardware Telemetry (CPU, RAM, Battery, GPS), Screen & Camera Vision, Outbound Webhooks, Calendar & Watch Hub, ISRO/Rail Haversine Checkpoints, and Live Quantitative Markets synchronized.",
      timestamp: new Date().toLocaleTimeString(),
    },
  ]);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // ---------------------------------------------------------------------------
  // EFFECT: Live Hardware & Battery Telemetry
  // ---------------------------------------------------------------------------
  useEffect(() => {
    setCpuCores(
      typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency > 0
        ? navigator.hardwareConcurrency
        : "Unavailable (Browser API)"
    );
    // @ts-ignore
    setDeviceRam(
      typeof (navigator as any).deviceMemory === "number" && (navigator as any).deviceMemory > 0
        ? `${(navigator as any).deviceMemory} GB+`
        : "Unavailable (Browser API)"
    );

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // @ts-ignore
    const conn = (navigator as any).connection;
    if (conn) {
      setNetworkType(conn.effectiveType || conn.type || "High-Speed");
      const handleConnChange = () => setNetworkType(conn.effectiveType || conn.type || "High-Speed");
      conn.addEventListener("change", handleConnChange);
    }

    if ("getBattery" in navigator) {
      // @ts-ignore
      (navigator as any).getBattery().then((battery: any) => {
        const updateBattery = () => {
          setBatteryLevel(Math.round(battery.level * 100));
          setIsCharging(battery.charging);
        };
        updateBattery();
        battery.addEventListener("levelchange", updateBattery);
        battery.addEventListener("chargingchange", updateBattery);
      }).catch(() => {
        setBatteryLevel(null);
        setIsCharging(false);
      });
    }

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => setGpsCoords(null)
      );
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const fetchLiveMarketBenchmarks = async () => {
    setLiveMarkets((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const [niftyRes, sensexRes, goldRes, pulseRes] = await Promise.allSettled([
        fetch("/api/market/stocks?ticker=%5ENSEI").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))),
        fetch("/api/market/stocks?ticker=%5EBSESN").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))),
        fetch("/api/market/stocks?ticker=GC%3DF").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))),
        fetch("/api/world/live-pulse").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))),
      ]);

      const anySuccess =
        (niftyRes.status === "fulfilled" && niftyRes.value?.price != null) ||
        (sensexRes.status === "fulfilled" && sensexRes.value?.price != null) ||
        (goldRes.status === "fulfilled" && goldRes.value?.price != null) ||
        (pulseRes.status === "fulfilled" && pulseRes.value?.forexAndCrypto?.crypto?.bitcoin?.usd != null);

      setLiveMarkets({
        nifty:
          niftyRes.status === "fulfilled"
            ? { price: niftyRes.value?.price ?? null, changePercent: niftyRes.value?.changePercent ?? null }
            : undefined,
        sensex:
          sensexRes.status === "fulfilled"
            ? { price: sensexRes.value?.price ?? null, changePercent: sensexRes.value?.changePercent ?? null }
            : undefined,
        goldUsd:
          goldRes.status === "fulfilled"
            ? { price: goldRes.value?.price ?? null, changePercent: goldRes.value?.changePercent ?? null }
            : undefined,
        btcUsd:
          pulseRes.status === "fulfilled"
            ? pulseRes.value?.forexAndCrypto?.crypto?.bitcoin?.usd ?? null
            : null,
        loading: false,
        lastRetrievedAt: anySuccess ? Date.now() : null,
        error: anySuccess ? null : "Exchange quote endpoints returned unavailable or unreachable data.",
      });
    } catch (err: any) {
      setLiveMarkets((prev) => ({
        ...prev,
        loading: false,
        error: err?.message || "Failed to retrieve live market benchmarks.",
      }));
    }
  };

  useEffect(() => {
    if (subTab === "markets" && liveMarkets.nifty === undefined && !liveMarkets.loading) {
      fetchLiveMarketBenchmarks();
    }
  }, [subTab]);

  const runLiveAutonomousPipeline = async () => {
    if (liveAgentJob.running) return;
    setLiveAgentJob((prev) => ({ ...prev, running: true, error: undefined }));
    try {
      const res = await fetch("/api/agent/execute-specialist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentType: "research",
          goal: "Verify live ISRO mission status, Indian Railways corridor updates, and current semiconductor market catalysts.",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Pipeline failed (${res.status})`);
      }
      setLiveAgentJob({
        running: false,
        title: data.result?.title || "Live Autonomous Verification Complete",
        modelUsed: data.result?.modelUsed,
        latencyMs: data.result?.latencyMs,
        output: data.result?.finalOutput,
      });
    } catch (err: any) {
      setLiveAgentJob((prev) => ({
        ...prev,
        running: false,
        error: err?.message || "Pipeline execution failed",
      }));
    }
  };

  // ---------------------------------------------------------------------------
  // EFFECT: Live Quota Renewal Countdown (00:00 Pacific Time)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const calculateCountdown = () => {
      const now = new Date();
      const utcTime = now.getTime() + now.getTimezoneOffset() * 60000;
      const ptTime = new Date(utcTime - 8 * 3600000);
      const nextMidnightPT = new Date(ptTime);
      nextMidnightPT.setHours(24, 0, 0, 0);

      const diffMs = nextMidnightPT.getTime() - ptTime.getTime();
      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diffMs % (1000 * 60)) / 1000);

      const pad = (n: number) => n.toString().padStart(2, "0");
      setDailyQuotaCountdown(`${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`);
    };

    calculateCountdown();
    const timer = setInterval(calculateCountdown, 1000);
    return () => clearInterval(timer);
  }, []);

  const playTimerChimeAndNotify = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      [880, 1174.66].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.18);
        gain.gain.setValueAtTime(0.15, now + i * 0.18);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.18 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.18);
        osc.stop(now + i * 0.18 + 0.38);
      });
    } catch {}
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification("SARVAGYA Assistant Timer", { body: "Countdown timer finished." });
      }
    } catch {}
  };

  // ---------------------------------------------------------------------------
  // EFFECT: Google Assistant Timer Tick
  // ---------------------------------------------------------------------------
  const isTimerRunning = timerSeconds > 0;

  useEffect(() => {
    const m = String(Math.floor(timerSeconds / 60)).padStart(2, "0");
    const s = String(timerSeconds % 60).padStart(2, "0");
    setTimerDisplay(`${m}:${s}`);
  }, [timerSeconds]);

  useEffect(() => {
    if (!isTimerRunning) {
      clearInterval(timerIntervalRef.current);
      return;
    }

    timerIntervalRef.current = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timerIntervalRef.current);
          playTimerChimeAndNotify();
          speakText("Google Assistant Timer has completed.");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timerIntervalRef.current);
  }, [isTimerRunning]);

  // Scroll chat
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Live Real-Time Clock
  useEffect(() => {
    const clockTimer = setInterval(() => {
      setLiveClock(new Date().toLocaleTimeString());
    }, 1000);
    return () => clearInterval(clockTimer);
  }, []);

  // Stopwatch Loop
  useEffect(() => {
    if (isStopwatchRunning) {
      stopwatchIntervalRef.current = setInterval(() => {
        setStopwatchSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      clearInterval(stopwatchIntervalRef.current);
    }
    return () => clearInterval(stopwatchIntervalRef.current);
  }, [isStopwatchRunning]);

  const toggleStopwatch = () => setIsStopwatchRunning((prev) => !prev);
  const startStopwatch = () => setIsStopwatchRunning(true);
  const pauseStopwatch = () => setIsStopwatchRunning(false);
  const resetStopwatch = () => {
    setIsStopwatchRunning(false);
    setStopwatchSeconds(0);
  };
  const formatStopwatch = (totalSec: number) => {
    const hrs = String(Math.floor(totalSec / 3600)).padStart(2, "0");
    const mins = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
    const secs = String(totalSec % 60).padStart(2, "0");
    return `${hrs}:${mins}:${secs}`;
  };

  // Calendar Event Store
  const addCalendarEvent = (title: string, time: string, category: "Meeting" | "Focus" | "Launch" | "General" = "General") => {
    if (!title.trim()) return;
    const ev = { id: `cal-${Date.now()}`, title: title.trim(), time: time.trim() || "Today", category };
    const updated = [ev, ...calendarEvents];
    setCalendarEvents(updated);
    localStorage.setItem("SARVAGYA_CALENDAR_STORE", JSON.stringify(updated));
  };

  const removeCalendarEvent = (id: string) => {
    const updated = calendarEvents.filter((e) => e.id !== id);
    setCalendarEvents(updated);
    localStorage.setItem("SARVAGYA_CALENDAR_STORE", JSON.stringify(updated));
  };

  const applyWebhookSnapshot = (state: any) => {
    if (Array.isArray(state?.webhooks)) {
      setWebhooks(state.webhooks);
    }
  };

  // Hydrate Assistant Timers, Reminders & Outbound Webhooks from server persistence when signed in
  useEffect(() => {
    if (isAuthLoading || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const [remRes, timerRes, homeRes] = await Promise.all([
          authFetch("/api/assistant/reminders"),
          authFetch("/api/assistant/timers"),
          authFetch("/api/smarthome/state"),
        ]);
        if (cancelled) return;
        if (remRes.ok) {
          const remData = await remRes.json();
          if (remData.success && Array.isArray(remData.reminders) && remData.reminders.length > 0) {
            const titles: string[] = [];
            const idMap: Record<string, string> = {};
            for (const r of remData.reminders) {
              if (!r.completed && r.title) {
                titles.push(r.title);
                idMap[r.title] = r.id;
              }
            }
            if (titles.length > 0) {
              setTasks(titles);
              setTaskIdMap(idMap);
              localStorage.setItem("SARVAGYA_TASKS_STORE", JSON.stringify(titles));
            }
          }
        }
        if (timerRes.ok) {
          const timerData = await timerRes.json();
          const running = Array.isArray(timerData.timers)
            ? timerData.timers.find((t: any) => t.status === "running" && t.remainingSeconds > 0)
            : null;
          if (running) {
            setActiveTimerId(running.id);
            setTimerSeconds(running.remainingSeconds);
          }
        }
        if (homeRes.ok) {
          const homeData = await homeRes.json();
          if (homeData.success && homeData.state) {
            applyWebhookSnapshot(homeData.state);
          }
        }
      } catch {
        // Keep local cache silently if offline
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, isAuthLoading]);

  const syncStartTimer = async (seconds: number, label = "Google Assistant Timer") => {
    setTimerSeconds(seconds);
    if (seconds <= 0) {
      if (activeTimerId) {
        const idToDelete = activeTimerId;
        setActiveTimerId(null);
        if (user) {
          authFetch(`/api/assistant/timers/${encodeURIComponent(idToDelete)}`, { method: "DELETE" }).catch(() => {});
        }
      }
      return;
    }
    if (!user) {
      setAssistantStatus(`Timer started locally — sign in with Google to sync (${label}).`);
      return;
    }
    try {
      const res = await authFetch("/api/assistant/timers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, durationSeconds: seconds }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setAssistantStatus(`Timer started locally — sign in with Google to sync (${label}).`);
        return;
      }
      if (res.ok && data.timer?.id) {
        setActiveTimerId(data.timer.id);
        setAssistantStatus(`Synced timer: ${label}`);
      }
    } catch {
      // Keep local countdown active
    }
  };

  // Save tasks to local storage & persistent server reminders
  const updateTasks = (newTasks: string[]) => {
    setTasks(newTasks);
    localStorage.setItem("SARVAGYA_TASKS_STORE", JSON.stringify(newTasks));
  };

  const handleAddTask = async (textOverride?: string) => {
    const val = (textOverride || newTaskInput).trim();
    if (!val) return;
    updateTasks([val, ...tasks]);
    if (!textOverride) setNewTaskInput("");
    if (!user) {
      setAssistantStatus("Saved task locally — sign in with Google to sync reminders.");
      return;
    }
    try {
      const res = await authFetch("/api/assistant/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: val, category: "work", priority: "medium" }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setAssistantStatus("Saved task locally — sign in with Google to sync reminders.");
        return;
      }
      if (res.ok && data.reminder?.id) {
        setTaskIdMap((prev) => ({ ...prev, [val]: data.reminder.id }));
      }
    } catch {
      // Saved locally
    }
  };

  const handleRemoveTask = async (idx: number) => {
    const titleToRemove = tasks[idx];
    updateTasks(tasks.filter((_, i) => i !== idx));
    const remId = titleToRemove ? taskIdMap[titleToRemove] : undefined;
    if (remId && user) {
      authFetch(`/api/assistant/reminders/${encodeURIComponent(remId)}`, { method: "DELETE" }).catch(() => {});
    }
  };

  const triggerBackendRoutine = async (routineId: string, label: string) => {
    if (!user) {
      setAssistantStatus(`Sign in with Google to run server assistant routine (${label}).`);
      return;
    }
    try {
      const res = await authFetch("/api/assistant/routines/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ routineId, latitude: gpsCoords?.lat, longitude: gpsCoords?.lng }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setAssistantStatus("Sign in with Google to run server assistant routines.");
        return;
      }
      if (res.ok && data.success) {
        setAssistantStatus(data.message || `Executed ${label}`);
        if (data.createdTimer?.durationSeconds) {
          setActiveTimerId(data.createdTimer.id);
          setTimerSeconds(data.createdTimer.remainingSeconds ?? data.createdTimer.durationSeconds);
        }
        if (data.createdReminder?.title && !tasks.includes(data.createdReminder.title)) {
          updateTasks([data.createdReminder.title, ...tasks]);
          setTaskIdMap((prev) => ({ ...prev, [data.createdReminder.title]: data.createdReminder.id }));
        }
      } else {
        setAssistantStatus(data.error || `Routine failed (HTTP ${res.status})`);
      }
    } catch {
      setAssistantStatus(`Failed to execute routine (${label}).`);
    }
  };

  const addWebhookServer = async () => {
    if (!newWebhookUrl.trim()) return;
    if (!user) {
      setWebhookFeedback("Sign in with Google to register server webhooks.");
      return;
    }
    setWebhookFeedback(null);
    try {
      const res = await authFetch("/api/smarthome/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newWebhookName.trim() || "Automation Webhook",
          url: newWebhookUrl.trim(),
          method: "POST",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setWebhookFeedback("Sign in with Google to register server webhooks.");
        return;
      }
      if (!res.ok || !data.success) {
        setWebhookFeedback(data.error || "Invalid webhook URL");
        return;
      }
      applyWebhookSnapshot(data.state);
      setNewWebhookName("");
      setNewWebhookUrl("");
      setWebhookFeedback("Webhook registered.");
    } catch (err: any) {
      setWebhookFeedback(err?.message || "Failed to add webhook");
    }
  };

  const deleteWebhookServer = async (id: string) => {
    if (!user) {
      setWebhookFeedback("Sign in with Google to manage server webhooks.");
      return;
    }
    try {
      const res = await authFetch(`/api/smarthome/webhooks/${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.state) applyWebhookSnapshot(data.state);
    } catch {}
  };

  const dispatchWebhookDirect = async (webhookId: string) => {
    if (!user) {
      setWebhookFeedback("Sign in with Google to dispatch external webhooks.");
      return;
    }
    setWebhookFeedback("Dispatching webhook...");
    try {
      const res = await authFetch("/api/smarthome/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webhookId, payload: { source: "SARVAGYA_OS", timestamp: new Date().toISOString() } }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setWebhookFeedback("Sign in with Google to dispatch external webhooks.");
        return;
      }
      setWebhookFeedback(
        data.ok
          ? `Webhook delivered (HTTP ${data.status})`
          : data.error || `Webhook failed (HTTP ${data.status || res.status})`
      );
    } catch (err: any) {
      setWebhookFeedback(err?.message || "Webhook execution error");
    }
  };

  const executeWebhookServer = (webhookId: string) => {
    const wh = webhooks.find((w) => w.id === webhookId);
    if (requiresConfirmationPreview("webhook_dispatch")) {
      setPendingConfirmation({
        preview: {
          kind: "webhook_dispatch",
          title: `Dispatch External Webhook: ${wh?.name || webhookId}`,
          target: wh?.url || webhookId,
          actionSummary: "Send HTTP payload to configured external automation endpoint",
          parameters: [
            { label: "Method", value: wh?.method || "POST" },
            { label: "Trigger Scope", value: "User-Confirmed Outbound Call" },
          ],
          scopeLabel: "EXTERNAL WEBHOOK DISPATCH",
        },
        execute: () => dispatchWebhookDirect(webhookId),
      });
      return;
    }
    void dispatchWebhookDirect(webhookId);
  };

  const executeAssistantNaturalCommand = async (rawCmd?: string) => {
    const cmd = (rawCmd ?? assistantCmdInput).trim();
    if (!cmd || assistantCmdLoading) return;
    setAssistantCmdInput("");
    if (!user) {
      setAssistantStatus("Sign in with Google to execute assistant device commands.");
      return;
    }
    setAssistantCmdLoading(true);
    setAssistantStatus("Routing via Gemini Function Calling...");
    try {
      const res = await authFetch("/api/assistant/function-command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: cmd, latitude: gpsCoords?.lat, longitude: gpsCoords?.lng }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setAssistantStatus("Sign in with Google to execute assistant device commands.");
        return;
      }
      if (res.ok && data.success) {
        setAssistantStatus(data.reply || "Executed via Gemini Function Router.");
        if (data.state) applyWebhookSnapshot(data.state);
        if (Array.isArray(data.timers)) {
          const running = data.timers.find((t: any) => t.status === "running" && t.remainingSeconds > 0);
          if (running) {
            setActiveTimerId(running.id);
            setTimerSeconds(running.remainingSeconds);
          }
        }
        if (Array.isArray(data.reminders)) {
          const activeTitles = data.reminders.filter((r: any) => !r.completed).map((r: any) => r.title);
          if (activeTitles.length > 0) updateTasks(activeTitles);
        }
        if (data.deterministic?.passthroughToAi) {
          await executeOmniQuery(cmd);
        }
      } else {
        setAssistantStatus(data.error || `Command failed (HTTP ${res.status})`);
      }
    } catch (err: any) {
      setAssistantStatus(err?.message || "Assistant command failed.");
    } finally {
      setAssistantCmdLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Camera & Screen Vision Controls
  // ---------------------------------------------------------------------------
  const stopVision = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setVisionMode("none");
  };

  const startCamera = async () => {
    if (visionMode === "camera") {
      stopVision();
      return;
    }
    stopVision();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setVisionMode("camera");
    } catch (err: any) {
      console.warn("Camera error:", err?.message || err);
    }
  };

  const startScreen = async () => {
    if (visionMode === "screen") {
      stopVision();
      return;
    }
    stopVision();
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setVisionMode("screen");
    } catch (err: any) {
      console.warn("Screen share error:", err?.message || err);
    }
  };

  const captureVisionFrameBase64 = (): string | null => {
    if (visionMode === "none" || !videoRef.current || !canvasRef.current) return null;
    const v = videoRef.current;
    const c = canvasRef.current;
    c.width = v.videoWidth || 640;
    c.height = v.videoHeight || 480;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85).split(",")[1];
  };

  // ---------------------------------------------------------------------------
  // 24/7 Voice Assistant Loop
  // ---------------------------------------------------------------------------
  const toggleVoiceLoop = () => {
    // @ts-ignore
    const SpeechRecognition = window.SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      console.warn("Web Speech API is supported in Google Chrome or Microsoft Edge.");
      return;
    }

    if (isVoiceLoopActive) {
      setIsVoiceLoopActive(false);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
    } else {
      try {
        const recognizer = new SpeechRecognition();
        recognizer.continuous = true;
        recognizer.interimResults = false;
        recognizer.lang = voiceLocaleRef.current;

        recognizer.onresult = (event: any) => {
          const transcript = event.results[event.results.length - 1][0].transcript.trim();
          if (transcript) {
            setVoiceTranscript(transcript);
            executeOmniQuery(transcript, true);
          }
        };

        recognizer.onend = () => {
          if (isVoiceLoopActive) {
            try {
              recognizer.start();
            } catch {}
          }
        };

        recognitionRef.current = recognizer;
        recognizer.start();
        setIsVoiceLoopActive(true);
      } catch (err) {
        console.warn("Microphone initialization error:", err);
      }
    }
  };

  const speakText = (text: string) => {
    if (isMuted || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const clean = text.replace(/```[\s\S]*?```/g, "").replace(/[*#`_~]/g, "").slice(0, 450);
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = voiceLocaleRef.current;
    u.rate = 1.04;
    window.speechSynthesis.speak(u);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {}
        recognitionRef.current = null;
      }
      clearInterval(timerIntervalRef.current);
      clearInterval(stopwatchIntervalRef.current);
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // ---------------------------------------------------------------------------
  // Parse Automated JSON Actions (Calendar, Watch & Assistant Automation)
  // ---------------------------------------------------------------------------
  const parseActionBlock = (replyText: string) => {
    const match = replyText.match(/```json\s*([\s\S]*?)\s*```/);
    if (!match) return;
    try {
      const parsed = JSON.parse(match[1]);
      const act = parsed.sarvagya_action || parsed.device_action;
      if (!act) return;
      if (typeof act.timer_seconds === "number") syncStartTimer(act.timer_seconds, act.timer_label || "Assistant Timer");
      if (act.add_task) handleAddTask(act.add_task);
      if (act.add_list) handleAddTask(act.add_list);
      if (act.calendar_event) {
        addCalendarEvent(act.calendar_event.title, act.calendar_event.time, act.calendar_event.category);
      }
      if (act.watch_action === "start_stopwatch") {
        startStopwatch();
      }
      if (act.watch_action === "pause_stopwatch" || act.watch_action === "stop_stopwatch") {
        pauseStopwatch();
      }
      if (act.watch_action === "reset_stopwatch") {
        resetStopwatch();
      }
    } catch {}
  };

  // ---------------------------------------------------------------------------
  // Execute Multimodal Query
  // ---------------------------------------------------------------------------
  const executeOmniQuery = async (queryText?: string, fromVoice = false) => {
    const textToSend = (queryText || inputPrompt).trim();
    if (!textToSend || isProcessing) return;

    if (!fromVoice) setInputPrompt("");

    const frameBase64 = captureVisionFrameBase64();

    setMessages((prev) => [
      ...prev,
      {
        id: `user-${Date.now()}`,
        role: "user",
        text: textToSend,
        timestamp: new Date().toLocaleTimeString(),
      },
    ]);

    setIsProcessing(true);

    try {
      let replyContent = "";
      let returnedSources: Array<{ title: string; uri: string }> = [];

      const engineModelMap: Record<typeof selectedEngine, string> = {
        omni: "gemini-3.5-flash-lite",
        carbon: "gemini-flash-lite-latest",
        flash: "gemini-3.5-flash-lite",
        assistant: "gemini-flash-lite-latest",
      };

      const engineAssistantMap: Record<typeof selectedEngine, string> = {
        omni: "gemini",
        carbon: "gemini",
        flash: "gemini",
        assistant: "gemini",
      };

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: textToSend,
          enableSearch: enableWebSearch,
          highThinking: selectedEngine === "carbon",
          model: engineModelMap[selectedEngine] || "gemini-3.5-flash-lite",
          assistant: engineAssistantMap[selectedEngine] || "gemini",
          allowFallback: true,
          attachments: frameBase64 ? [{ data: frameBase64, mimeType: "image/jpeg" }] : [],
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Server error (${res.status})`);
      }
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      replyContent = data.reply || data.response || "Completed successfully.";
      returnedSources = data.sources || [];

      parseActionBlock(replyContent);

      const htmlMatch = replyContent.match(/```html\s*([\s\S]*?)```/);
      const executableHtml = htmlMatch ? htmlMatch[1] : undefined;

      setMessages((prev) => [
        ...prev,
        {
          id: `asst-${Date.now()}`,
          role: "assistant",
          text: replyContent,
          sources: returnedSources,
          engine: selectedEngine,
          timestamp: new Date().toLocaleTimeString(),
          executableHtml,
        },
      ]);

      if (fromVoice || isVoiceLoopActive || selectedEngine === "assistant") {
        speakText(replyContent);
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "system",
          text: `Request error: ${err?.message || "Failed to connect to AI backend."}. Please retry.`,
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
    } finally {
      setIsProcessing(false);
    }
  };

  // ---------------------------------------------------------------------------
  // ISRO & Rail Haversine Spatial Reference Checkpoints
  // ---------------------------------------------------------------------------
  const telemetryAssets = [
    ...(gpsCoords
      ? [{ id: "USER_GPS_TO_ISRO", type: "Live Browser GPS vs ISRO Telemetry Center", lat: gpsCoords.lat, lng: gpsCoords.lng, refLat: 13.7199, refLng: 80.2271 }]
      : []),
    { id: "ISRO_SHAR_RANGE", type: "Satish Dhawan Space Centre Telemetry Node", lat: 13.72, lng: 80.23, refLat: 13.7199, refLng: 80.2271 },
    { id: "RAIL_22436_REF", type: "Vande Bharat Corridor Ref (Kanpur Station)", lat: 26.4499, lng: 80.3319, refLat: 26.4505, refLng: 80.3315 },
    { id: "RAIL_12951_REF", type: "Mumbai Rajdhani Corridor Ref (Vadodara Station)", lat: 22.3072, lng: 73.1812, refLat: 22.308, refLng: 73.181 },
    { id: "FLIGHT_AI101", type: "Mumbai CSMIA Approach Corridor", lat: 19.0896, lng: 72.8656, refLat: 19.09, refLng: 72.865 },
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden font-sans">
      {/* ----------------- Top Telemetry & Identity Bar ----------------- */}
      <div className="px-4 py-2.5 bg-white dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h2 className="text-sm font-black tracking-wider bg-gradient-to-r from-orange-600 via-sky-600 to-emerald-600 dark:from-orange-400 dark:via-sky-300 dark:to-emerald-400 bg-clip-text text-transparent whitespace-nowrap">
              SARVAGYA AI OMNI CORE
            </h2>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-50 dark:bg-orange-950/80 border border-orange-300 dark:border-orange-700/60 text-orange-700 dark:text-orange-300 whitespace-nowrap">
            Made in India • Aryan Sharma
          </span>
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-700/60 text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
            Local Hybrid &amp; Quota-Tracked
          </span>
        </div>

        {/* Live Hardware Telemetry Badges */}
        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
          <span className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-300 font-mono text-[11px] flex items-center gap-1">
            <Cpu className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            CPU: {cpuCores} Cores
          </span>
          <span className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-purple-700 dark:text-purple-300 font-mono text-[11px] flex items-center gap-1">
            <Activity className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
            RAM: {deviceRam}
          </span>
          <span className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-300 font-mono text-[11px] flex items-center gap-1">
            <Zap className={`w-3.5 h-3.5 ${isCharging ? "text-amber-500 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`} />
            Bat: {batteryLevel !== null ? `${batteryLevel}%` : "AC / N/A"}
          </span>
          <span className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-amber-700 dark:text-amber-300 font-mono text-[11px] flex items-center gap-1">
            <Globe className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            {isOnline ? "Online" : "Offline"}
          </span>

          {/* Real-time Clock Watch */}
          <span className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-amber-700 dark:text-amber-300 font-mono text-[11px] flex items-center gap-1.5 shadow-inner">
            <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>🕒 {liveClock}</span>
          </span>

          {/* Daily Quota Renewal Countdown Badge */}
          <span
            className="px-2.5 py-1 rounded bg-indigo-50 dark:bg-indigo-950/80 border border-indigo-200 dark:border-indigo-700/60 text-indigo-700 dark:text-indigo-300 font-mono text-[11px] flex items-center gap-1.5"
            title="Daily Quota Renewal at 00:00 Pacific Time"
          >
            <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Reset: <strong className="text-indigo-950 dark:text-white">{dailyQuotaCountdown}</strong></span>
          </span>
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="px-4 py-2 bg-slate-100/80 dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800/80 flex items-center gap-2 overflow-x-auto no-scrollbar text-xs">
        <button
          onClick={() => setSubTab("assistants")}
          className={`px-3 py-1 rounded-lg font-bold transition whitespace-nowrap shrink-0 ${
            subTab === "assistants" ? "bg-sky-600 text-white" : "bg-white dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          1. Omni AI &amp; 5-in-1 Assistants
        </button>
        <button
          onClick={() => setSubTab("calendar-watch")}
          className={`px-3 py-1 rounded-lg font-bold transition whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
            subTab === "calendar-watch" ? "bg-sky-600 text-white" : "bg-white dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <Calendar className={`w-3.5 h-3.5 ${subTab === "calendar-watch" ? "text-purple-100" : "text-purple-600 dark:text-purple-400"}`} />
          <span>2. Calendar &amp; Watch Hub</span>
          <span className={`px-1.5 py-0.5 rounded-md text-[10px] border tabular-nums ${subTab === "calendar-watch" ? "bg-sky-700 text-white border-sky-400/50" : "bg-purple-50 dark:bg-purple-900/60 text-purple-700 dark:text-purple-200 border-purple-200 dark:border-purple-700/50"}`}>
            {calendarEvents.length}
          </span>
        </button>
        <button
          onClick={() => setSubTab("telemetry")}
          className={`px-3 py-1 rounded-lg font-bold transition whitespace-nowrap shrink-0 ${
            subTab === "telemetry" ? "bg-sky-600 text-white" : "bg-white dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          3. ISRO, Rail &amp; Flights
        </button>
        <button
          onClick={() => setSubTab("agents")}
          className={`px-3 py-1 rounded-lg font-bold transition whitespace-nowrap shrink-0 ${
            subTab === "agents" ? "bg-sky-600 text-white" : "bg-white dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          4. Autonomous Agents
        </button>
        <button
          onClick={() => setSubTab("markets")}
          className={`px-3 py-1 rounded-lg font-bold transition whitespace-nowrap shrink-0 ${
            subTab === "markets" ? "bg-sky-600 text-white" : "bg-white dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          5. Quant Markets
        </button>
      </div>

      {/* ----------------- SUB-TAB 1: OMNI AI & 5-IN-1 ASSISTANTS ----------------- */}
      {subTab === "assistants" && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 p-2.5 sm:p-3 overflow-y-auto lg:overflow-hidden">
          {/* Left Column: Cognitive Engine, Apple AI, Galaxy AI, Vision (3 cols) */}
          <aside className="lg:col-span-3 bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-col gap-3 lg:overflow-y-auto">
            {/* Cognitive Engine Selection */}
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 block mb-1">
                Cognitive Engine Core
              </span>
              <select
                aria-label="AI execution engine"
                value={selectedEngine}
                onChange={(e) => setSelectedEngine(e.target.value as any)}
                className="w-full p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
              >
                <option value="omni">SARVAGYA Omni-Engine (Gemini 4 Hydrogen + Search)</option>
                <option value="carbon">Gemini 3.1 Pro Preview (Deep Reasoning &amp; Search)</option>
                <option value="flash">Gemini 3 Flash Preview (Balanced Synthesis)</option>
                <option value="assistant">Foreground Voice &amp; Local Device Assistant</option>
              </select>
            </div>

            {/* Apple Intelligence: Writing Tools */}
            <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 rounded-xl p-2.5 space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300 block">
                Apple Intelligence • Writing Tools
              </span>
              <div className="grid grid-cols-2 gap-1 text-[11px]">
                <button
                  onClick={() => executeOmniQuery(`Apple Intelligence Proofread: Fix grammar, clarity, and flow in this text:\n\n"${inputPrompt}"`)}
                  className="p-1.5 rounded bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-left text-slate-800 dark:text-slate-200"
                >
                  Proofread
                </button>
                <button
                  onClick={() => executeOmniQuery(`Apple Intelligence Rewrite: Rewrite in an executive Professional tone:\n\n"${inputPrompt}"`)}
                  className="p-1.5 rounded bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-left text-slate-800 dark:text-slate-200"
                >
                  Professional
                </button>
                <button
                  onClick={() => executeOmniQuery(`Apple Intelligence Priority Summary: Summarize into executive takeaways:\n\n"${inputPrompt}"`)}
                  className="p-1.5 rounded bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-left text-purple-700 dark:text-purple-300"
                >
                  Summary
                </button>
                <button
                  onClick={() => executeOmniQuery(`Apple Intelligence Table Extractor: Convert into a clean Markdown table:\n\n"${inputPrompt}"`)}
                  className="p-1.5 rounded bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-left text-purple-700 dark:text-purple-300"
                >
                  Extract Table
                </button>
              </div>
            </div>

            {/* Samsung Galaxy AI Suite */}
            <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 rounded-xl p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">Galaxy AI Interpreter</span>
                <select
                  aria-label="Interpreter target language"
                  value={interpreterLang}
                  onChange={(e) => setInterpreterLang(e.target.value)}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                >
                  <option value="Hindi">Hindi ↔ English</option>
                  <option value="Sanskrit">Sanskrit ↔ English</option>
                  <option value="Spanish">Spanish ↔ English</option>
                  <option value="Japanese">Japanese ↔ English</option>
                  <option value="German">German ↔ English</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px]">
                <button
                  onClick={() => executeOmniQuery(`Samsung Galaxy AI Interpreter (${interpreterLang} <-> English): Translate accurately and provide phonetic pronunciation:\n\n"${inputPrompt}"`, true)}
                  className="p-1.5 rounded bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/80 dark:hover:bg-blue-900/80 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 font-medium"
                >
                  Live Translate
                </button>
                <button
                  onClick={() => executeOmniQuery(`Galaxy AI Note Assist: Format these raw notes with clean headings, action items, and bullet points:\n\n"${inputPrompt}"`)}
                  className="p-1.5 rounded bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200"
                >
                  Note Assist
                </button>
              </div>
            </div>

            {/* Hardware Camera & Screen Vision */}
            <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 rounded-xl p-2.5 space-y-2 flex-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Hardware Vision</span>
                <span className="text-[10px] text-slate-600 dark:text-slate-400 capitalize">{visionMode}</span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px]">
                <button
                  onClick={startCamera}
                  className={`p-1.5 rounded font-semibold transition ${
                    visionMode === "camera" ? "bg-rose-600 text-white" : "bg-emerald-700 hover:bg-emerald-600 text-white"
                  }`}
                >
                  {visionMode === "camera" ? "Stop Cam" : "Webcam"}
                </button>
                <button
                  onClick={startScreen}
                  className={`p-1.5 rounded font-semibold transition ${
                    visionMode === "screen" ? "bg-rose-600 text-white" : "bg-indigo-700 hover:bg-indigo-600 text-white"
                  }`}
                >
                  {visionMode === "screen" ? "Stop Share" : "Screen"}
                </button>
              </div>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-28 object-cover rounded bg-black border border-slate-300 dark:border-slate-800 ${
                  visionMode !== "none" ? "block" : "hidden"
                }`}
              />
              <canvas ref={canvasRef} className="hidden" />
              <button
                onClick={() => executeOmniQuery("Circle to Search & Visual Telemetry: Analyze my active camera/screen frame in full detail, identify all items, text, code, or context, and explain actionable insights:")}
                className="w-full py-1.5 rounded bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-[11px] text-emerald-700 dark:text-emerald-300 font-medium"
              >
                Inspect Live Frame (Circle to Search)
              </button>
            </div>
          </aside>

          {/* Center Column: Conversation Stream & Input (6 cols) */}
          <section className="lg:col-span-6 bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col min-h-[460px] lg:min-h-0 overflow-hidden">
            {/* Controls Bar */}
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={enableWebSearch}
                    onChange={(e) => setEnableWebSearch(e.target.checked)}
                    className="accent-sky-500 w-3.5 h-3.5"
                  />
                  <span>Live Google Search</span>
                </label>
                <button
                  onClick={() => setIsStudioOpen(!isStudioOpen)}
                  className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-amber-700 dark:text-amber-300 text-[11px]"
                >
                  Live Code Studio
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={voiceLocale}
                  onChange={(e) => setVoiceLocale(normalizeVoiceLocale(e.target.value))}
                  aria-label="Voice recognition locale"
                  className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px] text-slate-800 dark:text-slate-200"
                >
                  {VOICE_LOCALE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>
                <button
                  onClick={toggleVoiceLoop}
                  title="Active browser tab only (no OS background mic)"
                  className={`px-2.5 py-1 rounded-lg text-white font-semibold text-[11px] transition flex items-center gap-1 ${
                    isVoiceLoopActive ? "bg-rose-600 hover:bg-rose-500" : "bg-indigo-600 hover:bg-indigo-500"
                  }`}
                >
                  {isVoiceLoopActive ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                  <span>{isVoiceLoopActive ? "Stop Voice Loop" : "Start Foreground Voice Loop"}</span>
                </button>
                <button
                  onClick={() => {
                    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
                    setIsMuted(!isMuted);
                  }}
                  aria-label={isMuted ? "Unmute speech output" : "Mute speech output"}
                  className={`px-2 py-1 rounded text-[11px] border ${
                    isMuted ? "bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700"
                  }`}
                >
                  {isMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                </button>
                <span className="text-[10px] text-slate-500">Tab-only mic</span>
              </div>
            </div>

            {/* Collapsible Opus Live Interactive Studio */}
            {isStudioOpen && (
              <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2">
                <div className="flex justify-between items-center mb-1 text-[10px]">
                  <span className="font-bold text-amber-600 dark:text-amber-400 uppercase">Opus-Agentic Live Interactive HTML/JS Studio</span>
                  <button onClick={() => setIsStudioOpen(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white">Close ✕</button>
                </div>
                <iframe
                  srcDoc={studioPreviewCode}
                  sandbox="allow-scripts"
                  title="Opus Live Interactive Code Studio"
                  className="w-full h-44 bg-white rounded border border-slate-300 dark:border-slate-700"
                />
              </div>
            )}

            {/* Chat Stream */}
            <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const isSystem = msg.role === "system";

                return (
                  <div
                    key={msg.id}
                    className={`p-3 sm:p-3.5 rounded-xl border leading-relaxed break-words [overflow-wrap:anywhere] ${
                      isUser
                        ? "bg-sky-50 dark:bg-sky-950/35 border-sky-200 dark:border-sky-800/60 ml-2 sm:ml-6 text-sky-950 dark:text-sky-50"
                        : isSystem
                        ? "bg-slate-50 dark:bg-slate-950/80 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                        : "bg-slate-50 dark:bg-slate-950/90 border-slate-200 dark:border-slate-800/80 mr-2 sm:mr-6 text-slate-800 dark:text-slate-200"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className={`font-bold text-[10px] uppercase tracking-wider flex items-center gap-1.5 ${
                          isUser ? "text-sky-700 dark:text-sky-300" : isSystem ? "text-amber-600 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"
                        }`}
                      >
                        {isUser ? "YOU" : isSystem ? "SYSTEM" : "SARVAGYA AI"}
                        {msg.engine && (
                          <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {msg.engine}
                          </span>
                        )}
                      </span>
                      {msg.executableHtml && (
                        <button
                          onClick={() => {
                            setStudioPreviewCode(msg.executableHtml!);
                            setIsStudioOpen(true);
                          }}
                          className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px]"
                        >
                          ▶ Run in Studio
                        </button>
                      )}
                    </div>

                    <div className="whitespace-pre-wrap font-sans text-xs sm:text-[13px] leading-relaxed break-words [overflow-wrap:anywhere]">
                      {msg.text.replace(/```json\s*\{\s*"sarvagya_action"[\s\S]*?```/g, "").trim()}
                    </div>

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-1.5 text-[10px]">
                        <span className="text-slate-600 dark:text-slate-400 font-semibold">Live Sources:</span>
                        {msg.sources.map((s, idx) => (
                          <a
                            key={idx}
                            href={s.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2 py-0.5 rounded bg-white dark:bg-slate-950 text-sky-700 dark:text-sky-400 hover:underline border border-slate-200 dark:border-slate-800 flex items-center gap-1"
                          >
                            <span>{s.title || s.uri}</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {isProcessing && (
                <div className="p-3 rounded-xl border bg-sky-50 dark:bg-slate-950/80 border-sky-300 dark:border-sky-500/30 flex items-center gap-2 text-sky-700 dark:text-sky-300 mr-8">
                  <Sparkles className="w-3.5 h-3.5 animate-spin text-sky-600 dark:text-sky-400" />
                  <span className="font-mono text-xs">Sarvagya Omni Engine processing across multimodal feeds...</span>
                </div>
              )}
            </div>

            {/* Input Composer */}
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 flex gap-2 items-center">
              <textarea
                value={inputPrompt}
                onChange={(e) => setInputPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    executeOmniQuery();
                  }
                }}
                rows={2}
                placeholder="Ask Sarvagya AI: solve advanced math, write full-stack code, manage timers/tasks, or query live web..."
                className="flex-1 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
              />
              <button
                onClick={() => executeOmniQuery()}
                disabled={isProcessing}
                className="h-full px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 font-bold text-xs text-white transition shadow-md shadow-sky-500/20 dark:shadow-sky-900/40"
              >
                Execute
              </button>
            </div>
          </section>

          {/* Right Column: Outbound Webhooks, Watch/Stopwatch, Calendar & Google Assistant */}
          <aside className="lg:col-span-3 bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-col gap-3 overflow-y-auto">
            {/* Real Outbound Automation Webhooks (SSRF-Protected & Confirmation-Gated) */}
            <div data-testid="automation-webhooks-card" className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">
                  Outbound Automation Webhooks
                </span>
                <span className="px-1.5 py-0.5 rounded bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800/50 text-[9px] text-cyan-700 dark:text-cyan-300 font-mono">
                  {webhooks.length} Registered
                </span>
              </div>

              <div className="space-y-2 text-[11px]">
                <input
                  type="text"
                  value={newWebhookName}
                  onChange={(e) => setNewWebhookName(e.target.value)}
                  placeholder="Webhook label (e.g. Home Assistant)"
                  className="w-full px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-200"
                />
                <div className="flex gap-1">
                  <input
                    type="url"
                    value={newWebhookUrl}
                    onChange={(e) => setNewWebhookUrl(e.target.value)}
                    placeholder="https://hooks.example.com/trigger"
                    className="flex-1 min-w-0 px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={addWebhookServer}
                    className="px-2.5 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold shrink-0"
                  >
                    Add
                  </button>
                </div>
                {webhookFeedback && <p className="text-[10px] text-amber-700 dark:text-amber-300">{webhookFeedback}</p>}
                {webhooks.length === 0 ? (
                  <p className="text-[10px] text-slate-600 dark:text-slate-400">
                    Register an external HTTPS webhook endpoint to trigger automations with a mandatory confirmation preview.
                  </p>
                ) : (
                  webhooks.map((wh) => (
                    <div key={wh.id} className="flex items-center justify-between gap-1 p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <span className="truncate text-slate-800 dark:text-slate-300" title={wh.url}>{wh.name}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => executeWebhookServer(wh.id)}
                          className="px-1.5 py-0.5 rounded bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-600/20 dark:hover:bg-cyan-600/30 text-cyan-700 dark:text-cyan-300 font-semibold"
                        >
                          Trigger
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteWebhookServer(wh.id)}
                          className="px-1.5 py-0.5 rounded bg-rose-50 hover:bg-rose-100 dark:bg-rose-950 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300"
                          aria-label={`Delete webhook ${wh.name}`}
                        >
                          x
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Watch & Stopwatch Hub */}
            <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1">
                  <Watch className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Watch & Stopwatch
                </span>
                <span className="text-[10px] text-slate-600 dark:text-slate-400">{isStopwatchRunning ? "Running" : "Idle"}</span>
              </div>
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="font-mono text-base font-black text-amber-700 dark:text-amber-300">
                  {formatStopwatch(stopwatchSeconds)}
                </span>
                <div className="flex gap-1 text-[11px]">
                  <button
                    onClick={toggleStopwatch}
                    className={`px-2 py-0.5 rounded font-bold text-white transition ${
                      isStopwatchRunning ? "bg-rose-600 hover:bg-rose-500" : "bg-amber-600 hover:bg-amber-500"
                    }`}
                  >
                    {isStopwatchRunning ? "Pause" : "Start"}
                  </button>
                  <button
                    onClick={resetStopwatch}
                    className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>

            {/* Calendar Scheduling Hub */}
            <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                  Calendar & Schedule
                </span>
                <button
                  onClick={() => setShowEventModal(true)}
                  className="text-[10px] px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 hover:bg-purple-100 dark:hover:bg-purple-900 font-bold"
                >
                  + Event
                </button>
              </div>
              <div className="space-y-1 text-xs max-h-36 overflow-y-auto">
                {calendarEvents.length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 italic px-1 py-2">
                    No scheduled events yet. Click + Event to add one.
                  </p>
                ) : (
                  calendarEvents.map((ev) => (
                    <div key={ev.id} className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex justify-between items-center">
                      <div className="truncate pr-1">
                        <p className="font-semibold text-slate-900 dark:text-white truncate text-[11px]">{ev.title}</p>
                        <p className="text-[10px] text-slate-600 dark:text-slate-400">{ev.time}</p>
                      </div>
                      <button type="button" onClick={() => removeCalendarEvent(ev.id)} aria-label={`Remove event ${ev.title}`} className="text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 text-xs">✕</button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Google Assistant Hub */}
            <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 rounded-xl p-3 space-y-2 flex-1 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">Google Assistant Hub</span>
                <button
                  type="button"
                  onClick={() => triggerBackendRoutine("routine-focus", "Focus Shield")}
                  className="text-[10px] px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-amber-300 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 font-semibold"
                >
                  Focus 50m
                </button>
              </div>
              {/* Natural Command Bar */}
              <div className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Command: set 5m timer / remind me..."
                  value={assistantCmdInput}
                  onChange={(e) => setAssistantCmdInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && executeAssistantNaturalCommand()}
                  className="flex-1 px-2.5 py-1 rounded bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => executeAssistantNaturalCommand()}
                  disabled={assistantCmdLoading || !assistantCmdInput.trim()}
                  className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-bold text-[11px]"
                >
                  Run
                </button>
              </div>
              {assistantStatus && (
                <div className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[10px] text-emerald-700 dark:text-emerald-300 truncate" title={assistantStatus}>
                  {assistantStatus}
                </div>
              )}
              {/* Countdown Timer */}
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="font-mono text-base font-extrabold text-slate-900 dark:text-white">{timerDisplay}</span>
                <div className="flex gap-1 text-[11px]">
                  <button type="button" onClick={() => syncStartTimer(60, "1m Quick Timer")} className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200">1m</button>
                  <button type="button" onClick={() => syncStartTimer(300, "5m Focus Timer")} className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200">5m</button>
                  <button type="button" onClick={() => syncStartTimer(0)} className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-transparent">Stop</button>
                </div>
              </div>
              {/* Tasks List */}
              <div className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Add task or item..."
                  value={newTaskInput}
                  onChange={(e) => setNewTaskInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddTask()}
                  className="flex-1 px-2.5 py-1 rounded bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                />
                <button type="button" onClick={() => handleAddTask()} className="px-2.5 py-1 rounded bg-amber-600 text-white font-bold">+</button>
              </div>
              <ul className="space-y-1 text-xs text-slate-800 dark:text-slate-200 flex-1 overflow-y-auto max-h-48">
                {tasks.length === 0 ? (
                  <li className="text-[11px] text-slate-500 dark:text-slate-400 italic px-1 py-2">
                    No active tasks. Add a task or run an assistant command above.
                  </li>
                ) : (
                  tasks.map((t, idx) => (
                    <li key={idx} className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex justify-between items-center">
                      <span className="truncate">{t}</span>
                      <button type="button" onClick={() => handleRemoveTask(idx)} aria-label={`Remove task ${t}`} className="text-slate-500 hover:text-rose-600 dark:hover:text-rose-400">✕</button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </aside>
        </div>
      )}

      {/* ----------------- SUB-TAB: CALENDAR & LIVE WATCH HUB ----------------- */}
      {subTab === "calendar-watch" && (
        <div className="flex-1 p-4 overflow-y-auto space-y-4">
          {/* Header Card */}
          <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-wide">
                  SARVAGYA CALENDAR & LIVE CHRONO-WATCH OPERATING SUITE
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Multi-model scheduled agenda execution with real-time hardware clock synchronization
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-amber-700 dark:text-amber-300 font-mono text-xs font-bold">
                🕒 System Clock: {liveClock}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left 7 Cols: Calendar Schedule & Event Creator */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400">
                    Active Calendar & Scheduled Agendas
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Synced with local device storage and responsive to natural language voice requests
                  </p>
                </div>
                <button
                  onClick={() => setShowEventModal(true)}
                  className="px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition flex items-center gap-1"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>+ Schedule Event</span>
                </button>
              </div>

              {/* Event Cards */}
              <div className="space-y-2">
                {calendarEvents.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-dashed border-slate-300 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 text-center">
                    Your calendar is clear. Click &ldquo;+ Schedule Event&rdquo; or use the prompt below to add a real agenda item.
                  </div>
                ) : (
                  calendarEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 flex items-center justify-between hover:border-purple-500/50 transition"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-950/80 border border-purple-200 dark:border-purple-800/80 flex items-center justify-center text-purple-700 dark:text-purple-300">
                          <Calendar className="w-4 h-4" />
                        </div>
                        <div>
                          <h5 className="font-semibold text-xs text-slate-900 dark:text-white">{ev.title}</h5>
                          <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                              {ev.time}
                            </span>
                            <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-800 text-purple-700 dark:text-purple-300 font-mono text-[9px]">
                              {ev.category || "General"}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSubTab("assistants");
                            executeOmniQuery(`Calendar Action: Prepare detailed briefing, agenda items, and background research for event "${ev.title}" scheduled for ${ev.time}:`);
                          }}
                          className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[11px] font-medium"
                        >
                          AI Brief
                        </button>
                        <button
                          type="button"
                          onClick={() => removeCalendarEvent(ev.id)}
                          aria-label={`Remove calendar event ${ev.title}`}
                          className="p-1 rounded bg-slate-100 dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Quick Schedule Prompt Input */}
              <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-900/50 space-y-2">
                <span className="text-[11px] font-bold text-purple-700 dark:text-purple-300">Quick Natural Language Event Dispatch:</span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={quickEventInput}
                    onChange={(e) => setQuickEventInput(e.target.value)}
                    aria-label="Quick natural language event"
                    placeholder="e.g. Schedule Product Review Meeting tomorrow at 4 PM"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && quickEventInput.trim()) {
                        const text = quickEventInput.trim();
                        setQuickEventInput("");
                        setSubTab("assistants");
                        executeOmniQuery(`Schedule Calendar Event: ${text}`);
                      }
                    }}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (quickEventInput.trim()) {
                        const text = quickEventInput.trim();
                        setQuickEventInput("");
                        setSubTab("assistants");
                        executeOmniQuery(`Schedule Calendar Event: ${text}`);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs"
                  >
                    Schedule
                  </button>
                </div>
              </div>
            </div>

            {/* Right 5 Cols: High-Precision Stopwatch & World Clock Hub */}
            <div className="lg:col-span-5 space-y-4">
              {/* Chrono Stopwatch */}
              <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <Watch className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    Chrono-Stopwatch Module
                  </h4>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono ${
                    isStopwatchRunning ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                  }`}>
                    {isStopwatchRunning ? "COUNTING" : "STOPPED"}
                  </span>
                </div>

                <div className="bg-slate-50 dark:bg-slate-950 p-6 rounded-xl border border-slate-200 dark:border-slate-800 text-center space-y-3">
                  <div className="font-mono text-3xl font-black text-amber-600 dark:text-amber-300 tracking-wider">
                    {formatStopwatch(stopwatchSeconds)}
                  </div>
                  <div className="flex justify-center gap-2 text-xs">
                    <button
                      onClick={toggleStopwatch}
                      className={`px-4 py-2 rounded-lg font-bold text-white transition flex items-center gap-1.5 ${
                        isStopwatchRunning ? "bg-rose-600 hover:bg-rose-500" : "bg-amber-600 hover:bg-amber-500"
                      }`}
                    >
                      {isStopwatchRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isStopwatchRunning ? "Pause" : "Start"}</span>
                    </button>
                    <button
                      onClick={resetStopwatch}
                      className="px-4 py-2 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-300 font-semibold flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* World Timezones Watch */}
              <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 flex items-center gap-1.5">
                  <Globe className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  Synchronized World Clocks
                </h4>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">🇮🇳 New Delhi (IST)</span>
                    <span className="text-sm font-bold text-amber-600 dark:text-amber-300 font-mono">
                      {new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">🇺🇸 Pacific (PT / Silicon Valley)</span>
                    <span className="text-sm font-bold text-sky-600 dark:text-sky-300 font-mono">
                      {new Date().toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles" })}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">🇬🇧 London (GMT / BST)</span>
                    <span className="text-sm font-bold text-purple-600 dark:text-purple-300 font-mono">
                      {new Date().toLocaleTimeString("en-GB", { timeZone: "Europe/London" })}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">🇯🇵 Tokyo (JST)</span>
                    <span className="text-sm font-bold text-emerald-600 dark:text-emerald-300 font-mono">
                      {new Date().toLocaleTimeString("ja-JP", { timeZone: "Asia/Tokyo" })}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ----------------- SUB-TAB 3: ISRO & RAIL CORRIDOR TELEMETRY ----------------- */}
      {subTab === "telemetry" && (
        <div className="flex-1 p-4 overflow-y-auto space-y-4">
          <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-sky-600 dark:text-sky-400">ISRO &amp; RAIL CORRIDOR HAVERSINE SPATIAL PROXIMITY TELEMETRY</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">Reference coordinate Haversine distance verification against 5.0 km corridor threshold</p>
              </div>
              {(() => {
                const withinCorridor = telemetryAssets.filter(
                  (a) => haversineKm(a.lat, a.lng, a.refLat, a.refLng) <= 5.0
                ).length;
                const allSynced = withinCorridor === telemetryAssets.length;
                return (
                  <span
                    className={`px-3 py-1 rounded text-xs font-mono border ${
                      allSynced
                        ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                        : "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                    }`}
                  >
                    Reference Nodes: {withinCorridor}/{telemetryAssets.length} &le; 5.0 km
                  </span>
                );
              })()}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {telemetryAssets.map((asset) => {
                const distKm = haversineKm(asset.lat, asset.lng, asset.refLat, asset.refLng);
                const isSynced = distKm <= 5.0;

                return (
                  <div key={asset.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 dark:text-white text-sm">{asset.id}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        isSynced ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800" : "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
                      }`}>
                        {isSynced ? "Synchronized" : "Alert > 5km"}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 text-[11px]">{asset.type}</p>
                    <p className="text-sky-600 dark:text-sky-300 font-mono text-[11px]">
                      Coords: {asset.lat.toFixed(4)}°N, {asset.lng.toFixed(4)}°E
                    </p>
                    <p className="text-emerald-600 dark:text-emerald-400 font-mono text-[11px]">
                      Haversine Deviation: <strong>{distKm.toFixed(2)} km</strong>
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ----------------- SUB-TAB 3: AUTONOMOUS AGENTS ----------------- */}
      {subTab === "agents" && (
        <div className="flex-1 p-4 overflow-y-auto space-y-4">
          <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-purple-600 dark:text-purple-400">AUTONOMOUS MULTI-STEP AGENT ENGINE</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Executes live multi-step research, web search grounding, and checkpoint synthesis via `/api/agent/execute-specialist`.
                </p>
              </div>
              <button
                type="button"
                onClick={runLiveAutonomousPipeline}
                disabled={liveAgentJob.running}
                className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs disabled:opacity-50"
              >
                {liveAgentJob.running ? "Executing Pipeline..." : "Run Live Verification Pipeline"}
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-2 text-xs">
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                    {liveAgentJob.modelUsed ? `MODEL: ${liveAgentJob.modelUsed} • ${liveAgentJob.latencyMs}ms` : "PIPELINE READY"}
                  </span>
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm">{liveAgentJob.title}</h4>
                </div>
                <span className={`px-2.5 py-1 rounded-md border text-[10px] font-bold ${
                  liveAgentJob.error
                    ? "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                    : liveAgentJob.output
                    ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                    : "bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700"
                }`}>
                  {liveAgentJob.running ? "RUNNING" : liveAgentJob.error ? "ERROR" : liveAgentJob.output ? "VERIFIED LIVE" : "STANDBY"}
                </span>
              </div>

              {liveAgentJob.error && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300">
                  {liveAgentJob.error}
                </div>
              )}

              {liveAgentJob.output ? (
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {liveAgentJob.output}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  Click &ldquo;Run Live Verification Pipeline&rdquo; above to execute a real server-side autonomous research job.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ----------------- SUB-TAB 4: QUANT MARKETS ----------------- */}
      {subTab === "markets" && (
        <div className="flex-1 p-4 overflow-y-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DataFreshnessBadge
              status={deriveFreshnessStatus({
                isLoading: liveMarkets.loading,
                hasError: Boolean(liveMarkets.error),
                isLive: liveMarkets.lastRetrievedAt !== null,
                lastRetrievedAt: liveMarkets.lastRetrievedAt,
              })}
              source="Yahoo Finance & Planetary Spot Feeds"
              lastRetrievedAt={liveMarkets.lastRetrievedAt}
              error={liveMarkets.error}
              onRefresh={fetchLiveMarketBenchmarks}
              isRefreshing={liveMarkets.loading}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 tabular-nums">
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">NIFTY 50 (NSE)</p>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
                  {liveMarkets.nifty?.price != null ? liveMarkets.nifty.price.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "—"}
                </span>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                  {liveMarkets.nifty?.changePercent != null ? `${liveMarkets.nifty.changePercent >= 0 ? "+" : ""}${liveMarkets.nifty.changePercent.toFixed(2)}%` : "—"}
                </span>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">SENSEX (BSE)</p>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
                  {liveMarkets.sensex?.price != null ? liveMarkets.sensex.price.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "—"}
                </span>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                  {liveMarkets.sensex?.changePercent != null ? `${liveMarkets.sensex.changePercent >= 0 ? "+" : ""}${liveMarkets.sensex.changePercent.toFixed(2)}%` : "—"}
                </span>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">BTC / USD</p>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
                  {liveMarkets.btcUsd != null ? `$${liveMarkets.btcUsd.toLocaleString("en-US")}` : "—"}
                </span>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">Spot</span>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">GOLD FUTURES (USD/oz)</p>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
                  {liveMarkets.goldUsd?.price != null ? `$${liveMarkets.goldUsd.price.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "—"}
                </span>
                <span className="text-xs font-bold text-amber-600 dark:text-amber-300 font-mono">
                  {liveMarkets.goldUsd?.changePercent != null ? `${liveMarkets.goldUsd.changePercent >= 0 ? "+" : ""}${liveMarkets.goldUsd.changePercent.toFixed(2)}%` : "—"}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-amber-600 dark:text-amber-400">AI Quantitative Market Intelligence &amp; Order-Flow Synthesis</h3>
              <button
                type="button"
                onClick={() => {
                  setSubTab("assistants");
                  executeOmniQuery("Provide a quantitative market intelligence briefing covering Indian equities (NIFTY 50 / SENSEX), global tech stocks, and crypto order-flow momentum.");
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950"
              >
                Run Live Gemini Quant Analysis
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Synthesizes real-time market catalysts with Google Search grounding across NSE, BSE, US equities, and crypto markets.
            </p>
          </div>
        </div>
      )}



      {/* Schedule Calendar Event Modal */}
      {showEventModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800/80 rounded-2xl max-w-md w-full p-6 shadow-2xl relative text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Schedule Calendar Event</h3>
              </div>
              <button onClick={() => setShowEventModal(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 text-base font-bold">✕</button>
            </div>

            <div className="py-4 space-y-3">
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">Event Title:</label>
                <input
                  type="text"
                  placeholder="e.g. Master Architecture Review"
                  value={newEventTitle}
                  onChange={(e) => setNewEventTitle(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">Event Date & Time:</label>
                <input
                  type="text"
                  placeholder="e.g. Tomorrow • 4:00 PM or Friday at 11 AM"
                  value={newEventTime}
                  onChange={(e) => setNewEventTime(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  onClick={() => setShowEventModal(false)}
                  className="px-3.5 py-2 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (!newEventTitle.trim()) return;
                    addCalendarEvent(newEventTitle, newEventTime || "Today");
                    setNewEventTitle("");
                    setNewEventTime("");
                    setShowEventModal(false);
                  }}
                  className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold transition"
                >
                  Schedule Event
                </button>
              </div>
            </div>
          </div>
        </div>
      )}


      {/* Confirmation Preview Gate Modal */}
      {pendingConfirmation && (
        <div
          data-testid="confirmation-preview-modal"
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/50 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Action Confirmation Preview</h3>
                  <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/40 text-amber-700 dark:text-amber-300 font-mono text-[10px]">
                    {pendingConfirmation.preview.scopeLabel}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingConfirmation(null)}
                aria-label="Close confirmation preview"
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-1.5 py-0.5 rounded"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2.5">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">Action</span>
                <p className="font-semibold text-slate-900 dark:text-white text-sm">{pendingConfirmation.preview.title}</p>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">Target</span>
                <p className="font-mono text-cyan-700 dark:text-cyan-300 break-all">{pendingConfirmation.preview.target}</p>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">Summary</span>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{pendingConfirmation.preview.actionSummary}</p>
              </div>

              {pendingConfirmation.preview.parameters.length > 0 && (
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  {pendingConfirmation.preview.parameters.map((param) => (
                    <div key={param.label} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">{param.label}</span>
                      <span className="font-mono text-slate-800 dark:text-slate-200">{param.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPendingConfirmation(null)}
                className="px-3.5 py-2 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const run = pendingConfirmation.execute;
                  setPendingConfirmation(null);
                  void run();
                }}
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition"
              >
                Confirm &amp; Execute
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
