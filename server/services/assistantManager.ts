// ============================================================================
// SARVAGYA AI — PERSONAL ASSISTANT & ROUTINE MANAGER (`server/services/assistantManager.ts`)
// Powers Timers, Reminders, Daily Briefing, Routines & Device Ecosystem Bridges
// Inspired by Google Assistant, Siri, Alexa+ and Galaxy AI
// ============================================================================

import fs from "fs";
import path from "path";
import { getLiveOpenMeteoWeather } from "./liveTransitProvider.ts";
import { executeGroundedQuery, getLiveStockQuote, mergeUniqueSources, type LiveSource } from "./liveWebGrounding.ts";
import { knowledgeCollector } from "./knowledgeCollector.ts";
import { fetchLiveEarthquakes, fetchLiveForexAndCrypto, fetchNoaaSpaceWeather } from "../../src/server/worldTelemetry.ts";
import { PRIMARY_GEMINI_MODEL, withTimeout } from "../ai/quotaGuard.ts";
import { sanitizeUidForStorage } from "./systemStateStore.ts";

export interface AssistantTimer {
  id: string;
  label: string;
  durationSeconds: number;
  remainingSeconds: number;
  startedAt: string;
  expiresAt: string;
  status: "running" | "paused" | "completed";
}

export interface AssistantReminder {
  id: string;
  title: string;
  datetime: string;
  category: "work" | "study" | "health" | "personal" | "finance";
  completed: boolean;
  priority: "low" | "medium" | "high";
  createdAt: string;
}

export interface AssistantRoutine {
  id: string;
  name: string;
  description: string;
  icon: string;
  actions: string[];
  lastTriggered?: string;
}

const DEFAULT_DATA_DIR = path.resolve("data");
if (!fs.existsSync(DEFAULT_DATA_DIR)) fs.mkdirSync(DEFAULT_DATA_DIR, { recursive: true });

export class AssistantManager {
  private timers: Map<string, AssistantTimer> = new Map();
  private reminders: AssistantReminder[] = [];
  private readonly remindersFile: string;
  private readonly timersFile: string;

  constructor(customDataDir?: string) {
    const dir = customDataDir ? path.resolve(customDataDir) : DEFAULT_DATA_DIR;
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    this.remindersFile = path.join(dir, "assistant_reminders.json");
    this.timersFile = path.join(dir, "assistant_timers.json");
    this.loadReminders();
    this.loadTimers();
  }

  private loadTimers(): void {
    if (!fs.existsSync(this.timersFile)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.timersFile, "utf-8"));
      if (Array.isArray(parsed)) {
        for (const t of parsed) {
          if (t && typeof t.id === "string") {
            this.timers.set(t.id, t);
          }
        }
      }
    } catch {
      this.timers.clear();
    }
  }

  private saveTimers(): void {
    try {
      const tmpPath = `${this.timersFile}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(Array.from(this.timers.values()), null, 2));
      fs.renameSync(tmpPath, this.timersFile);
    } catch (err) {
      console.error("Failed to save assistant timers:", err);
    }
  }

  private loadReminders(): void {
    if (!fs.existsSync(this.remindersFile)) return;
    try {
      const data = JSON.parse(fs.readFileSync(this.remindersFile, "utf-8"));
      if (Array.isArray(data)) {
        this.reminders = data;
      }
    } catch {
      this.reminders = [];
    }
  }

  private saveReminders(): void {
    try {
      const tmpPath = `${this.remindersFile}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.reminders, null, 2));
      fs.renameSync(tmpPath, this.remindersFile);
    } catch (err) {
      console.error("Failed to save assistant reminders:", err);
    }
  }

  private seedDefaultsIfEmpty(): void {
    // Intentionally left empty: never seed synthetic reminders.
  }

  // --- Timers ---
  public startTimer(label: string, durationSeconds: number): AssistantTimer {
    const id = `timer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + durationSeconds * 1000).toISOString();

    const timer: AssistantTimer = {
      id,
      label: label || "Timer",
      durationSeconds,
      remainingSeconds: durationSeconds,
      startedAt: now.toISOString(),
      expiresAt,
      status: "running",
    };

    this.timers.set(id, timer);
    this.saveTimers();
    return timer;
  }

  public listTimers(): AssistantTimer[] {
    const now = Date.now();
    let changed = false;
    for (const [, t] of this.timers.entries()) {
      const exp = new Date(t.expiresAt).getTime();
      const remaining = Math.max(0, Math.round((exp - now) / 1000));
      t.remainingSeconds = remaining;
      if (remaining <= 0 && t.status !== "completed") {
        t.status = "completed";
        changed = true;
      }
    }
    if (changed) this.saveTimers();
    return Array.from(this.timers.values());
  }

  public deleteTimer(id: string): boolean {
    const deleted = this.timers.delete(id);
    if (deleted) this.saveTimers();
    return deleted;
  }

  // --- Reminders ---
  public listReminders(): AssistantReminder[] {
    return this.reminders;
  }

  public addReminder(data: {
    title: string;
    datetime?: string;
    category?: AssistantReminder["category"];
    priority?: AssistantReminder["priority"];
  }): AssistantReminder {
    const reminder: AssistantReminder = {
      id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: data.title,
      datetime: data.datetime || new Date(Date.now() + 3600000).toISOString(),
      category: data.category || "personal",
      completed: false,
      priority: data.priority || "medium",
      createdAt: new Date().toISOString(),
    };
    this.reminders.unshift(reminder);
    this.saveReminders();
    return reminder;
  }

  public toggleReminder(id: string, completed?: boolean): AssistantReminder | null {
    const target = this.reminders.find((r) => r.id === id);
    if (!target) return null;
    target.completed = completed !== undefined ? completed : !target.completed;
    this.saveReminders();
    return target;
  }

  public deleteReminder(id: string): boolean {
    const idx = this.reminders.findIndex((r) => r.id === id);
    if (idx === -1) return false;
    this.reminders.splice(idx, 1);
    this.saveReminders();
    return true;
  }

  // --- Routines ---
  public getRoutines(): AssistantRoutine[] {
    return [
      {
        id: "routine-morning",
        name: "Morning Intelligence Briefing",
        description: "Delivers live weather, market movements, today's schedule, and top scientific discoveries.",
        icon: "sun",
        actions: [
          "Fetch local weather and AQI telemetry",
          "Synthesize overnight stock & crypto indices",
          "Highlight top priorities from reminders",
          "Audio voice briefing delivery",
        ],
      },
      {
        id: "routine-focus",
        name: "Deep Work / Focus Shield",
        description: "Engages 50-minute Pomodoro focus block with synthetic Alpha wave soundscapes and muted notifications.",
        icon: "shield",
        actions: [
          "Start 50-minute focus timer",
          "Activate Alpha binaural brainwave synthesizer",
          "Set status to 'Deep Work'",
        ],
      },
      {
        id: "routine-study",
        name: "Student Supercharged Study Session",
        description: "Launches CBSE/JEE quiz mode with Socratic explanations and formula sheet auto-generation.",
        icon: "graduation-cap",
        actions: [
          "Open Student Hub workspace",
          "Load active chapter key formulas",
          "Set 25-minute study sprint timer",
        ],
      },
      {
        id: "routine-night",
        name: "Evening Review & Retrospective",
        description: "Audits today's completed objectives, saves insights to long-term memory, and prepares tomorrow's plan.",
        icon: "moon",
        actions: [
          "Audit completed tasks",
          "Save learnings to 5-layer Memory Engine",
          "Generate morning task itinerary",
        ],
      },
    ];
  }

  // --- Real Routine Execution with Persistent Side Effects ---
  public async executeRoutine(routineId: string, latitude = 28.6139, longitude = 77.209): Promise<{
    success: boolean;
    routine: AssistantRoutine;
    message: string;
    executedActions: string[];
    createdTimer?: AssistantTimer;
    createdReminder?: AssistantReminder;
    briefing?: any;
    timestamp: string;
  } | null> {
    const routine = this.getRoutines().find((r) => r.id === routineId);
    if (!routine) return null;

    let createdTimer: AssistantTimer | undefined;
    let createdReminder: AssistantReminder | undefined;
    let briefing: any;
    const executedActions = [...routine.actions];

    if (routine.id === "routine-focus") {
      createdTimer = this.startTimer("Deep Work Shield (50m)", 50 * 60);
    } else if (routine.id === "routine-study") {
      createdTimer = this.startTimer("Study Sprint (25m)", 25 * 60);
      const hasStudy = this.reminders.some((r) => !r.completed && r.category === "study");
      if (!hasStudy) {
        createdReminder = this.addReminder({
          title: "Complete active study sprint checkpoint & formula review",
          category: "study",
          priority: "high",
        });
      }
    } else if (routine.id === "routine-morning") {
      briefing = await this.generateDailyBriefing(latitude, longitude);
    } else if (routine.id === "routine-night") {
      const pending = this.reminders.filter((r) => !r.completed);
      const completed = this.reminders.filter((r) => r.completed);
      briefing = {
        headline: "Evening Review & Retrospective",
        completedCount: completed.length,
        pendingCount: pending.length,
        topPending: pending.slice(0, 3).map((r) => r.title),
      };
    }

    return {
      success: true,
      routine: { ...routine, lastTriggered: new Date().toISOString() },
      message: `Routine '${routine.name}' executed with live state updates.`,
      executedActions,
      createdTimer,
      createdReminder,
      briefing,
      timestamp: new Date().toISOString(),
    };
  }

  public async executeNaturalCommand(commandText: string, latitude = 28.6139, longitude = 77.209) {
    const parsed = parseAssistantCommand(commandText);
    const result: Record<string, any> = {
      intent: parsed.intent,
      command: commandText,
      timestamp: new Date().toISOString(),
    };

    if (parsed.intent === "start_timer" && parsed.durationSeconds) {
      const timer = this.startTimer(parsed.label || "Assistant Timer", parsed.durationSeconds);
      result.timer = timer;
      result.reply = `Started ${parsed.durationSeconds >= 60 ? `${Math.round(parsed.durationSeconds / 60)}m` : `${parsed.durationSeconds}s`} timer for "${timer.label}".`;
      result.uiAction = { type: "timer", durationSeconds: parsed.durationSeconds, label: timer.label };
      return result;
    }

    if (parsed.intent === "add_reminder" && parsed.title) {
      const reminder = this.addReminder({
        title: parsed.title,
        category: parsed.category || "personal",
        priority: "medium",
      });
      result.reminder = reminder;
      result.reply = `Added persistent reminder: "${reminder.title}".`;
      result.uiAction = { type: "add_task", title: reminder.title };
      return result;
    }

    if (parsed.intent === "trigger_routine" && parsed.routineId) {
      const routineRes = await this.executeRoutine(parsed.routineId, latitude, longitude);
      result.routineExecution = routineRes;
      result.reply = routineRes?.message || "Routine executed.";
      result.uiAction = {
        type: "routine",
        routineId: parsed.routineId,
        durationSeconds: routineRes?.createdTimer?.durationSeconds,
      };
      return result;
    }

    if (parsed.intent === "daily_briefing") {
      const briefing = await this.generateDailyBriefing(latitude, longitude);
      result.briefing = briefing;
      const tempText =
        briefing.weather && !briefing.weather.unavailable && briefing.weather.current_weather?.temperature !== undefined
          ? `Temperature is ${briefing.weather.current_weather.temperature}°C`
          : "Live weather telemetry is currently unavailable";
      result.reply = `${briefing.greeting} ${tempText}, with ${briefing.pendingReminders.length} pending reminder(s).`;
      return result;
    }

    if (parsed.intent === "navigate_tab" && parsed.tab) {
      result.reply = `Ready to switch workspace to ${parsed.tab}.`;
      result.uiAction = { type: "navigate", tab: parsed.tab };
      return result;
    }

    result.reply = `No direct device action matched "${commandText}". Forwarding to Gemini AI reasoning.`;
    result.passthroughToAi = true;
    return result;
  }

  // --- Live Daily Briefing Synthesis ---
  public async generateDailyBriefing(latitude = 28.6139, longitude = 77.209): Promise<{
    headline: string;
    weather: any;
    marketSummary: any;
    pendingReminders: AssistantReminder[];
    greeting: string;
    advice: string;
    topHeadlines: Array<{ title: string; source: string; link: string; publishedAt: string }>;
    worldPulse: {
      earthquakeCount24h: number;
      maxMagnitude: number | null;
      usdInr: number | null;
      btcUsd: number | null;
      kpIndex: number | null;
    };
    sources: LiveSource[];
    timestamp: string;
  }> {
    const timestamp = new Date().toISOString();
    const [weatherRes, marketRes, quakesRes, fxCryptoRes, spaceWxRes] = await Promise.allSettled([
      withTimeout(getLiveOpenMeteoWeather(latitude, longitude), 7500, "BRIEFING_WEATHER_TIMEOUT"),
      withTimeout(getLiveStockQuote("^NSEI"), 7500, "BRIEFING_MARKET_TIMEOUT"),
      withTimeout(fetchLiveEarthquakes(), 7500, "BRIEFING_QUAKES_TIMEOUT"),
      withTimeout(fetchLiveForexAndCrypto(), 7500, "BRIEFING_FX_TIMEOUT"),
      withTimeout(fetchNoaaSpaceWeather(), 7500, "BRIEFING_SW_TIMEOUT"),
    ]);

    const weather =
      weatherRes.status === "fulfilled"
        ? weatherRes.value
        : { unavailable: true, current_weather: null, reason: "Live Open-Meteo weather feed unavailable." };

    const market =
      marketRes.status === "fulfilled" && marketRes.value
        ? marketRes.value
        : { unavailable: true, ticker: "^NSEI", price: null, changePercent: null, reason: "Live Yahoo Finance ^NSEI quote unavailable." };

    const quakes = quakesRes.status === "fulfilled" ? quakesRes.value : [];
    const fxCrypto = fxCryptoRes.status === "fulfilled" ? fxCryptoRes.value : null;
    const spaceWx = spaceWxRes.status === "fulfilled" ? spaceWxRes.value : null;

    const latestNews = knowledgeCollector.getLatest(5).map((a) => ({
      title: a.title,
      source: a.source,
      link: a.link,
      publishedAt: a.publishedAt,
    }));

    const newsSources: LiveSource[] = latestNews
      .filter((n) => /^https?:\/\//i.test(n.link))
      .map((n) => ({ title: `${n.title} (${n.source})`, uri: n.link }));

    const worldPulse = {
      earthquakeCount24h: quakes.length,
      maxMagnitude: quakes.length > 0 ? Math.max(...quakes.map((q) => Number(q.magnitude) || 0)) : null,
      usdInr: typeof fxCrypto?.rates?.INR === "number" ? fxCrypto.rates.INR : null,
      btcUsd: typeof fxCrypto?.crypto?.bitcoin?.usd === "number" ? fxCrypto.crypto.bitcoin.usd : null,
      kpIndex: typeof spaceWx?.latestKp?.kpIndex === "number" ? spaceWx.latestKp.kpIndex : null,
    };

    const hour = new Date().getHours();
    const greeting =
      hour < 12
        ? "Good morning, Commander!"
        : hour < 17
        ? "Good afternoon, Commander!"
        : "Good evening, Commander!";

    const pending = this.reminders.filter((r) => !r.completed);
    let advice =
      latestNews.length > 0
        ? `Live intelligence synced (${latestNews.length} verified global headlines${worldPulse.usdInr ? `, USD/INR ${worldPulse.usdInr.toFixed(2)}` : ""}${worldPulse.btcUsd ? `, BTC $${Math.round(worldPulse.btcUsd).toLocaleString()}` : ""}).`
        : "Live weather, global telemetry, and pending reminders synchronized.";
    let groundedSources = newsSources;

    if (process.env.GEMINI_API_KEY?.trim() && !process.env.NODE_TEST_CONTEXT && process.env.DISABLE_BACKGROUND_POLLING !== "true") {
      try {
        const tempSummary =
          weather && !weather.unavailable && weather.current_weather?.temperature !== undefined
            ? `${weather.current_weather.temperature}°C`
            : "unavailable";
        const marketSummaryStr =
          market && !(market as any).unavailable && typeof (market as any).price === "number"
            ? `NIFTY 50 ${(market as any).price.toFixed(2)}`
            : "NIFTY quote unavailable";
        const headlinesDigest =
          latestNews.length > 0
            ? latestNews.map((n, i) => `${i + 1}. ${n.title} [${n.source}]`).join("\n")
            : "No cached RSS headlines yet.";

        const quakesSummary =
          quakesRes.status === "fulfilled"
            ? `${worldPulse.earthquakeCount24h} USGS M2.5+ quakes (24h)`
            : "Live USGS earthquake feed unavailable";
        const aiBrief = await withTimeout(
          executeGroundedQuery({
            prompt: `Synthesize a crisp 2-3 sentence executive briefing based strictly on this live snapshot (do NOT invent any numbers):
- Weather at (${latitude.toFixed(2)}, ${longitude.toFixed(2)}): ${tempSummary}
- Market: ${marketSummaryStr}${worldPulse.usdInr ? `, USD/INR ${worldPulse.usdInr.toFixed(2)}` : ""}${worldPulse.btcUsd ? `, BTC $${worldPulse.btcUsd}` : ""}
- Global Telemetry: ${quakesSummary}, NOAA Kp=${worldPulse.kpIndex ?? "N/A"}
- Pending Reminders: ${pending.length}
- Live News Headlines:\n${headlinesDigest}`,
            preferredModel: PRIMARY_GEMINI_MODEL,
            enableNativeSearch: false,
            systemInstruction: "You are SARVAGYA Executive Briefing Engine. Deliver a tight, factual 2-3 sentence daily summary strictly citing provided live metrics.",
          }),
          7000,
          "BRIEFING_AI_TIMEOUT"
        );
        if (aiBrief?.reply) {
          advice = aiBrief.reply;
          groundedSources = mergeUniqueSources(newsSources, aiBrief.sources);
        }
      } catch {
        // Keep deterministic live telemetry advice if AI call times out
      }
    }

    return {
      headline: "SARVAGYA Daily Intelligence Briefing",
      greeting,
      weather,
      marketSummary: market,
      pendingReminders: pending.slice(0, 5),
      advice,
      topHeadlines: latestNews,
      worldPulse,
      sources: groundedSources.slice(0, 8),
      timestamp,
    };
  }
}

export interface ParsedAssistantCommand {
  intent: "start_timer" | "add_reminder" | "trigger_routine" | "daily_briefing" | "navigate_tab" | "ai_query";
  durationSeconds?: number;
  label?: string;
  title?: string;
  category?: AssistantReminder["category"];
  routineId?: string;
  tab?: string;
}

export function parseAssistantCommand(rawCommand: string): ParsedAssistantCommand {
  const cmd = (rawCommand || "").trim();
  const lower = cmd.toLowerCase();

  // Timer: "set a timer for 10 minutes for meditation", "start 45 second timer", "timer 5m"
  const timerMatch =
    lower.match(/(?:set|start|create)?\s*(?:a\s+)?timer\s*(?:for\s+)?(\d+)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b(?:\s+(?:for|called|named)\s+(.+))?/i) ||
    lower.match(/(\d+)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\s+timer(?:\s+(?:for|called|named)\s+(.+))?/i);

  if (timerMatch) {
    const amount = Math.max(1, parseInt(timerMatch[1], 10));
    const unit = timerMatch[2].toLowerCase();
    let multiplier = 60;
    if (unit.startsWith("h")) multiplier = 3600;
    else if (unit.startsWith("s")) multiplier = 1;
    const durationSeconds = Math.min(86400, amount * multiplier);
    const label = timerMatch[3]?.trim() || "Assistant Timer";
    return { intent: "start_timer", durationSeconds, label };
  }

  // Reminders / Tasks
  const remMatch = cmd.match(/^(?:remind me to|add reminder(?: to)?|add task(?: to)?|todo:?)\s+(.+)$/i);
  if (remMatch && remMatch[1]?.trim()) {
    const title = remMatch[1].trim();
    let category: AssistantReminder["category"] = "personal";
    if (/\b(study|exam|jee|cbse|physics|math|notes)\b/i.test(title)) category = "study";
    else if (/\b(stock|market|nifty|sensex|pay|bill|invoice)\b/i.test(title)) category = "finance";
    else if (/\b(deploy|code|meeting|review|build|project)\b/i.test(title)) category = "work";
    else if (/\b(workout|water|medicine|sleep|walk|health)\b/i.test(title)) category = "health";
    return { intent: "add_reminder", title, category };
  }

  // Routines
  if (/\b(morning briefing|good morning routine|daily briefing)\b/i.test(lower)) {
    return { intent: /\broutine\b/i.test(lower) ? "trigger_routine" : "daily_briefing", routineId: "routine-morning" };
  }
  if (/\b(focus shield|deep work routine|start focus routine|pomodoro routine)\b/i.test(lower)) {
    return { intent: "trigger_routine", routineId: "routine-focus" };
  }
  if (/\b(study routine|study sprint|trigger study)\b/i.test(lower)) {
    return { intent: "trigger_routine", routineId: "routine-study" };
  }
  if (/\b(evening review|night routine|retrospective routine)\b/i.test(lower)) {
    return { intent: "trigger_routine", routineId: "routine-night" };
  }

  // Navigation
  const navMatch = lower.match(/^(?:open|go to|switch to|launch)\s+(maps|keep|workspace|memory|stocks|creative|chat|live voice|translator)\b/i);
  if (navMatch) {
    const targetMap: Record<string, string> = {
      maps: "maps",
      keep: "keep",
      workspace: "workspace",
      memory: "memory",
      stocks: "stocks",
      creative: "creative",
      chat: "chat",
      "live voice": "live-agent",
      translator: "speech-translate",
    };
    const tab = targetMap[navMatch[1].toLowerCase()];
    if (tab) return { intent: "navigate_tab", tab };
  }

  return { intent: "ai_query" };
}

export const assistantManager = new AssistantManager();

const userAssistantManagerCache = new Map<string, AssistantManager>();

export function getAssistantManagerForUser(uid?: string): AssistantManager {
  if (!uid) return assistantManager;
  const safeUid = sanitizeUidForStorage(uid);
  let mgr = userAssistantManagerCache.get(safeUid);
  if (!mgr) {
    mgr = new AssistantManager(path.resolve("data", "users", safeUid));
    userAssistantManagerCache.set(safeUid, mgr);
  }
  return mgr;
}
