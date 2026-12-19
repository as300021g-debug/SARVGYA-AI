import React, { useState, useEffect, useRef } from "react";
import {
  Search,
  Globe,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Clock,
  Sparkles,
  Send,
  Trash2,
  Newspaper,
  Code2,
  ShieldCheck,
  RefreshCw,
  Copy,
  Check,
  Link2,
  Download,
  User,
  Bot,
  History,
  Plus,
  BookmarkPlus,
} from "lucide-react";
import { SimpleMarkdownBlock } from "./SimpleMarkdownBlock";
import { recordApiUsage } from "../lib/usageTracker";
import { recordActivityEvent } from "../lib/activityLog";
import { authFetch } from "../lib/authFetch";
import {
  formatResearchTranscriptJson,
  formatResearchTranscriptMarkdown,
  type ResearchChatMessageExport,
} from "../lib/researchExport";

export type ResearchSearchMode = "all" | "news" | "technical" | "fact-check";

export interface GroundedSourceCard {
  id: string;
  title: string;
  url: string;
  domain: string;
  sourceOrigin: "google_search" | "url_context";
  retrievalStatus?: string;
}

export interface ResearchTurnMessage {
  id: string;
  role: "user" | "model";
  content: string;
  timestamp: string;
  mode: ResearchSearchMode;
  modelUsed?: string;
  groundingMode?: "native_google_search" | "live_web_fallback";
  strictWebOnly?: boolean;
  webSearchQueries?: string[];
  searchSuggestions?: Array<{ label: string; url: string }>;
  sources?: GroundedSourceCard[];
  thoughts?: string[];
  detectedUrls?: string[];
  urlContextStatuses?: Array<{ retrievedUrl: string; status: string }>;
}

interface SavedResearchSession {
  id: string;
  title: string;
  mode: ResearchSearchMode;
  updatedAt: string;
  messages: ResearchTurnMessage[];
}

const SESSIONS_STORAGE_KEY = "sarvagya_live_web_research_sessions_v2";

const SEARCH_MODES: Array<{
  id: ResearchSearchMode;
  label: string;
  hint: string;
  icon: React.ReactNode;
}> = [
  {
    id: "all",
    label: "All Web Search",
    hint: "Live web synthesis + URL inspection",
    icon: <Globe className="w-3.5 h-3.5" />,
  },
  {
    id: "news",
    label: "Live News & Events",
    hint: "Breaking updates, dates & scores",
    icon: <Newspaper className="w-3.5 h-3.5" />,
  },
  {
    id: "technical",
    label: "Deep Technical Research",
    hint: "Docs, specs, benchmarks & code",
    icon: <Code2 className="w-3.5 h-3.5" />,
  },
  {
    id: "fact-check",
    label: "Live Fact-Check",
    hint: "Cross-verified primary evidence",
    icon: <ShieldCheck className="w-3.5 h-3.5" />,
  },
];

const STARTER_PROMPTS: Array<{ label: string; prompt: string; mode: ResearchSearchMode }> = [
  {
    label: "Live World & Tech News",
    prompt: "What are the biggest verified global technology and spaceflight news developments this week?",
    mode: "news",
  },
  {
    label: "Deep Technical Research",
    prompt: "Check the latest Gemini API documentation for Google Search grounding and URL Context tools, with a TypeScript example.",
    mode: "technical",
  },
  {
    label: "Live URL Inspector",
    prompt: "Inspect and summarize the key updates on https://ai.google.dev/gemini-api/docs/google-search",
    mode: "technical",
  },
  {
    label: "Live Fact-Check",
    prompt: "Fact-check the latest confirmed launch window and milestone status for India's ISRO Gaganyaan uncrewed test mission.",
    mode: "fact-check",
  },
];

function extractClientUrls(text: string): string[] {
  const matches = String(text || "").match(/https?:\/\/[^\s<>"'`]+/gi) || [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const clean = raw.replace(/[.,;:!?)\]]+$/, "");
    try {
      const parsed = new URL(clean);
      if ((parsed.protocol === "http:" || parsed.protocol === "https:") && !seen.has(parsed.href)) {
        seen.add(parsed.href);
        out.push(parsed.href);
      }
    } catch {}
  }
  return out;
}

interface GlobalSearchModuleProps {
  initialQuery?: string | null;
  onClearInitialQuery?: () => void;
}

export const GlobalSearchModule: React.FC<GlobalSearchModuleProps> = ({
  initialQuery,
  onClearInitialQuery,
}) => {
  const [sessions, setSessions] = useState<SavedResearchSession[]>(() => {
    try {
      const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(() => `res_${Date.now()}`);
  const [messages, setMessages] = useState<ResearchTurnMessage[]>([]);
  const [mode, setMode] = useState<ResearchSearchMode>("all");
  const [strictWebOnly, setStrictWebOnly] = useState<boolean>(true);
  const [input, setInput] = useState("");
  const [urlToInspect, setUrlToInspect] = useState("");
  const [showUrlBar, setShowUrlBar] = useState(false);

  const [loading, setLoading] = useState(false);
  const [deepResearchStatus, setDeepResearchStatus] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState("");
  const [errorState, setErrorState] = useState<{ message: string; failedPrompt: string; failedMode: ResearchSearchMode } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [memorySavedMap, setMemorySavedMap] = useState<Record<string, "saved" | "auth" | "saving" | "error">>({});

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Sync saved sessions to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions.slice(0, 20)));
    } catch {}
  }, [sessions]);

  // Persist current active thread into sessions list whenever finalized
  const persistSessionSnapshot = (sessionId: string, updatedMessages: ResearchTurnMessage[], sessionMode: ResearchSearchMode) => {
    if (updatedMessages.length === 0) return;
    const firstUserMsg = updatedMessages.find((m) => m.role === "user")?.content || "Live Web Research";
    const title = firstUserMsg.length > 64 ? `${firstUserMsg.slice(0, 61)}...` : firstUserMsg;
    setSessions((prev) => {
      const entry: SavedResearchSession = {
        id: sessionId,
        title,
        mode: sessionMode,
        updatedAt: new Date().toISOString(),
        messages: updatedMessages,
      };
      return [entry, ...prev.filter((s) => s.id !== sessionId)].slice(0, 20);
    });
  };

  useEffect(() => {
    if (messages.length > 2 && !loading) {
      threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [messages.length, loading]);

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr));
    }, 1800);
  };

  const handleSaveToMemory = async (msg: ResearchTurnMessage) => {
    setMemorySavedMap((prev) => ({ ...prev, [msg.id]: "saving" }));
    try {
      const firstLine = msg.content.split("\n").find((l) => l.trim()) || "Live Web Research";
      const cleanTitle = firstLine.replace(/^#+\s*/, "").slice(0, 80);
      const res = await authFetch("/api/memory/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          layer: "knowledge",
          title: `Web Research: ${cleanTitle}`,
          content: msg.content.slice(0, 8000),
          tags: ["web-research", msg.mode, ...(msg.webSearchQueries?.slice(0, 3) || [])],
          source: msg.modelUsed || "Global Web Search",
        }),
      });
      if (res.status === 401) {
        setMemorySavedMap((prev) => ({ ...prev, [msg.id]: "auth" }));
        return;
      }
      if (!res.ok) throw new Error("Save failed");
      setMemorySavedMap((prev) => ({ ...prev, [msg.id]: "saved" }));
      recordActivityEvent("search", "Research Saved to AI Memory", cleanTitle);
    } catch {
      setMemorySavedMap((prev) => ({ ...prev, [msg.id]: "error" }));
    }
  };

  const handleAttachUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlToInspect.trim();
    if (!trimmed) return;
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      new URL(normalized);
    } catch {
      setErrorState({
        message: "Please enter a valid http:// or https:// website URL to inspect.",
        failedPrompt: input,
        failedMode: mode,
      });
      return;
    }
    setErrorState(null);
    setInput((prev) => {
      if (prev.includes(normalized)) return prev;
      return prev.trim()
        ? `${prev.trim()} ${normalized}`
        : `Read, summarize, and verify the key facts from ${normalized}`;
    });
    setUrlToInspect("");
    setShowUrlBar(false);
  };

  const runLiveResearchQuery = async (
    rawPrompt: string,
    targetMode: ResearchSearchMode = mode,
    baseMessages?: ResearchTurnMessage[]
  ) => {
    const cleanPrompt = rawPrompt.trim();
    if (!cleanPrompt || loading) return;

    const currentHistory = baseMessages ?? messages;
    const userTurn: ResearchTurnMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: cleanPrompt,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      mode: targetMode,
      detectedUrls: extractClientUrls(cleanPrompt),
    };

    const nextMessages = baseMessages ? baseMessages : [...currentHistory, userTurn];
    if (!baseMessages) {
      setMessages(nextMessages);
      setInput("");
    }

    setLoading(true);
    setStreamingText("");
    setErrorState(null);

    const historyForApi = currentHistory.map((m) => ({ role: m.role, content: m.content }));
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const t0 = performance.now();

    try {
      const res = await fetch("/api/web/research/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: cleanPrompt,
          mode: targetMode,
          history: historyForApi,
          strictWebOnly,
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        if (res.status === 422 || errBody?.code === "STRICT_WEB_GATEKEEPER_BLOCKED") {
          throw new Error(
            errBody.error ||
              "Strict Web-Only Gatekeeper blocked this response because no verified live web sources or Google Search queries could be confirmed."
          );
        }
        throw new Error(errBody.error || `Live Web Search failed (HTTP ${res.status})`);
      }

      const contentType = res.headers.get("content-type") || "";
      let accumulatedText = "";
      let finalPayload: any = null;

      if (contentType.includes("text/event-stream") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() || "";

          for (const frame of frames) {
            const dataLine = frame
              .split("\n")
              .find((l) => l.startsWith("data:"));
            if (!dataLine) continue;
            const jsonStr = dataLine.slice(5).trim();
            if (!jsonStr) continue;
            const evt = JSON.parse(jsonStr);
            if (evt.error) {
              throw new Error(evt.error);
            }
            if (evt.chunk) {
              accumulatedText += evt.chunk;
              setStreamingText(accumulatedText);
            }
            if (evt.done) {
              finalPayload = evt;
            }
          }
        }
      } else {
        const json = await res.json();
        if (!json.success) throw new Error(json.error || "Live Web Search failed.");
        accumulatedText = json.answer || "";
        finalPayload = json;
      }

      const answerText = (finalPayload?.answer || accumulatedText || "").trim();
      if (!answerText) {
        throw new Error("The grounded search model returned an empty response. Please retry.");
      }

      const latencyMs = performance.now() - t0;
      const modelTurn: ResearchTurnMessage = {
        id: `m_${Date.now()}`,
        role: "model",
        content: answerText,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        mode: targetMode,
        modelUsed: finalPayload?.modelUsed || "gemini-3-flash-preview",
        groundingMode: finalPayload?.groundingMode,
        strictWebOnly,
        webSearchQueries: Array.isArray(finalPayload?.webSearchQueries) ? finalPayload.webSearchQueries : [],
        searchSuggestions: Array.isArray(finalPayload?.searchSuggestions) ? finalPayload.searchSuggestions : [],
        sources: Array.isArray(finalPayload?.sources) ? finalPayload.sources : [],
        detectedUrls: Array.isArray(finalPayload?.detectedUrls) ? finalPayload.detectedUrls : [],
        urlContextStatuses: Array.isArray(finalPayload?.urlContextStatuses) ? finalPayload.urlContextStatuses : [],
      };

      const completedThread = [...nextMessages, modelTurn];
      setMessages(completedThread);
      setStreamingText("");
      persistSessionSnapshot(activeSessionId, completedThread, targetMode);

      recordApiUsage({
        endpoint: "/api/web/research/stream",
        model: modelTurn.modelUsed || "gemini-3-flash-preview",
        latencyMs,
        inputChars: cleanPrompt.length,
        outputChars: answerText.length,
        success: true,
      });
      recordActivityEvent(
        "search",
        "Live Google Search Grounding",
        `[${targetMode.toUpperCase()}] "${cleanPrompt.slice(0, 80)}" · ${modelTurn.sources?.length || 0} sources`
      );
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      const latencyMs = performance.now() - t0;
      recordApiUsage({
        endpoint: "/api/web/research/stream",
        model: "gemini-3-flash-preview",
        latencyMs,
        inputChars: cleanPrompt.length,
        success: false,
      });
      setStreamingText("");
      setErrorState({
        message: err?.message || "Failed to reach live Google Search grounding.",
        failedPrompt: cleanPrompt,
        failedMode: targetMode,
      });
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
    }
  };

  const runDeepResearch = async () => {
    const cleanPrompt = input.trim();
    if (!cleanPrompt || loading) return;

    const userTurn: ResearchTurnMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: `[Deep Research Agent] ${cleanPrompt}`,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      mode: "technical",
      detectedUrls: extractClientUrls(cleanPrompt),
    };

    const nextMessages = [...messages, userTurn];
    setMessages(nextMessages);
    setInput("");
    setLoading(true);
    setStreamingText("");
    setErrorState(null);
    setDeepResearchStatus("Dispatching autonomous Deep Research job...");

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const t0 = performance.now();

    try {
      const startRes = await fetch("/api/research/deep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ query: cleanPrompt }),
      });
      const startData = await startRes.json().catch(() => ({}));
      if (!startRes.ok) {
        throw new Error(startData.error || `Deep Research failed (HTTP ${startRes.status})`);
      }

      let finalReport = String(startData.report || "").trim();
      let modelUsed = String(startData.modelUsed || startData.mode || "deep-research-agent");
      let thoughts: string[] = Array.isArray(startData.thoughts)
        ? startData.thoughts.map((t: any) => String(t)).filter(Boolean)
        : [];
      const mapSources = (rawSources: any[]): GroundedSourceCard[] =>
        rawSources.map((s: any, idx: number) => ({
          id: `dr_${idx}`,
          title: String(s.title || s.uri || s.url || "Source"),
          url: String(s.uri || s.url || "#"),
          domain: (() => {
            try {
              return new URL(String(s.uri || s.url)).hostname;
            } catch {
              return "web";
            }
          })(),
          sourceOrigin: "google_search",
        }));

      let sources: GroundedSourceCard[] = Array.isArray(startData.sources)
        ? mapSources(startData.sources)
        : [];

      if (startData.status !== "completed" && startData.interactionId) {
        const jobId = encodeURIComponent(String(startData.interactionId));
        setDeepResearchStatus("Autonomous Deep Research in progress (polling every 2.5s)...");
        for (let attempt = 0; attempt < 48; attempt++) {
          await new Promise((r) => setTimeout(r, 2500));
          if (controller.signal.aborted) break;
          const pollRes = await fetch(`/api/research/deep/${jobId}`, { signal: controller.signal });
          const pollData = await pollRes.json().catch(() => ({}));
          if (!pollRes.ok) {
            throw new Error(pollData.error || `Deep Research polling error (HTTP ${pollRes.status})`);
          }
          if (Array.isArray(pollData.thoughts) && pollData.thoughts.length > 0) {
            thoughts = pollData.thoughts.map((t: any) => String(t)).filter(Boolean);
            const latestThought = thoughts[thoughts.length - 1];
            if (latestThought) {
              setDeepResearchStatus(`Deep Research: ${latestThought.slice(0, 100)}${latestThought.length > 100 ? "..." : ""}`);
            }
          }
          if (pollData.status === "completed") {
            finalReport = String(pollData.report || "").trim();
            modelUsed = "deep-research-pro-preview";
            if (Array.isArray(pollData.sources) && pollData.sources.length > 0) {
              sources = mapSources(pollData.sources);
            }
            break;
          }
          if (pollData.status === "failed") {
            throw new Error(pollData.error || "Deep Research interaction failed.");
          }
        }
      }

      if (!finalReport) {
        throw new Error("Deep Research completed without returning a report.");
      }

      const latencyMs = performance.now() - t0;
      const modelTurn: ResearchTurnMessage = {
        id: `m_${Date.now()}`,
        role: "model",
        content: finalReport,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        mode: "technical",
        modelUsed,
        groundingMode: "native_google_search",
        sources,
        thoughts,
      };
      const completedThread = [...nextMessages, modelTurn];
      setMessages(completedThread);
      persistSessionSnapshot(activeSessionId, completedThread, "technical");

      recordApiUsage({
        endpoint: "/api/research/deep",
        model: modelUsed,
        latencyMs,
        inputChars: cleanPrompt.length,
        outputChars: finalReport.length,
        success: true,
      });
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        setErrorState({
          message: err?.message || "Deep Research failed.",
          failedPrompt: cleanPrompt,
          failedMode: "technical",
        });
      }
    } finally {
      setDeepResearchStatus(null);
      setLoading(false);
      abortControllerRef.current = null;
    }
  };

  useEffect(() => {
    if (initialQuery && initialQuery.trim()) {
      const q = initialQuery.trim();
      onClearInitialQuery?.();
      runLiveResearchQuery(q, mode);
    }
  }, [initialQuery]);

  const handleClearChat = () => {
    abortControllerRef.current?.abort();
    setMessages([]);
    setStreamingText("");
    setErrorState(null);
    setActiveSessionId(`res_${Date.now()}`);
  };

  const handleExport = (format: "md" | "json") => {
    if (messages.length === 0) return;
    const exportable: ResearchChatMessageExport[] = messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      timestamp: m.timestamp,
      mode: m.mode,
      modelUsed: m.modelUsed,
      webSearchQueries: m.webSearchQueries,
      sources: m.sources?.map((s) => ({
        title: s.title,
        url: s.url,
        domain: s.domain,
        sourceOrigin: s.sourceOrigin,
      })),
    }));

    const content =
      format === "md"
        ? formatResearchTranscriptMarkdown(exportable)
        : formatResearchTranscriptJson(exportable);
    const mime = format === "md" ? "text/markdown;charset=utf-8" : "application/json;charset=utf-8";
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sarvagya-live-research-${Date.now()}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Aggregate latest & conversation-wide grounded sources and executed queries for the Verified Google Sources Panel
  const latestModelTurn = [...messages].reverse().find((m) => m.role === "model");
  const activeSources: GroundedSourceCard[] = latestModelTurn?.sources || [];
  const activeExecutedQueries: string[] = latestModelTurn?.webSearchQueries || [];
  const activeSearchSuggestions = latestModelTurn?.searchSuggestions || [];
  const activeUrlStatuses = latestModelTurn?.urlContextStatuses || [];
  const detectedDraftUrls = extractClientUrls(input);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto w-full space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            SARVAGYA AI · @google/genai · Live Google Search &amp; URL Context Grounding
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5 flex items-center gap-2">
            <Globe className="w-6 h-6 text-cyan-500 shrink-0" />
            <span>Live AI Web Search &amp; Research Engine</span>
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Real-time Google Search grounding and live URL context inspection across breaking news, technical documentation, and live fact-checking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleClearChat}
            disabled={messages.length === 0 && !loading}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/60 disabled:opacity-40 flex items-center gap-1.5 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New / Clear Chat</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport("md")}
            disabled={messages.length === 0}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/60 disabled:opacity-40 flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .MD</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport("json")}
            disabled={messages.length === 0}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/60 disabled:opacity-40 flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {/* Search Modes + Direct URL Inspector Bar */}
      <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Search Modes">
            {SEARCH_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                title={m.hint}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition ${
                  mode === m.id
                    ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/50"
                    : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-400"
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={strictWebOnly}
              onClick={() => setStrictWebOnly((v) => !v)}
              title="Fail closed (HTTP 422) if no live web sources or Google Search queries are verified"
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition ${
                strictWebOnly
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/50"
                  : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-500/40"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Strict Web-Only: {strictWebOnly ? "ON" : "OFF"}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowUrlBar((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition ${
                showUrlBar || detectedDraftUrls.length > 0
                  ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/40"
                  : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-indigo-400"
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>
                {detectedDraftUrls.length > 0
                  ? `URL Context Ready (${detectedDraftUrls.length})`
                  : "Inspect Live URL"}
              </span>
            </button>
          </div>
        </div>

        {showUrlBar && (
          <form
            onSubmit={handleAttachUrl}
            className="flex flex-col sm:flex-row gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
          >
            <input
              type="text"
              value={urlToInspect}
              onChange={(e) => setUrlToInspect(e.target.value)}
              placeholder="Paste any live https:// webpage link to read, summarize, and fact-check..."
              aria-label="Live URL to inspect"
              className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0"
            >
              Add URL to Prompt
            </button>
          </form>
        )}

        {/* Main Prompt Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runLiveResearchQuery(input, mode);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask anything or paste a live https:// URL to search & verify on the real-time web..."
              aria-label="Live web search and chat prompt"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-cyan-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 shrink-0 transition"
          >
            {loading && !deepResearchStatus ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{loading && !deepResearchStatus ? "Searching Web..." : "Search & Ask"}</span>
          </button>
          <button
            type="button"
            onClick={runDeepResearch}
            disabled={loading || !input.trim()}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0 transition"
            title="Run multi-step autonomous Deep Research report"
          >
            <Sparkles className={`w-3.5 h-3.5 ${deepResearchStatus ? "animate-spin" : ""}`} />
            <span>Deep Research</span>
          </button>
        </form>

        {detectedDraftUrls.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-indigo-700 dark:text-indigo-300">
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span className="font-medium">Direct URL Context active for:</span>
            {detectedDraftUrls.map((u) => (
              <span
                key={u}
                className="px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/30 font-mono truncate max-w-[280px]"
              >
                {u}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Error State Banner with Clear Retry Button */}
      {errorState && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-800 dark:text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Live Google Search Grounding Error</div>
              <div className="mt-0.5 text-rose-700 dark:text-rose-300">{errorState.message}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const { failedPrompt, failedMode } = errorState;
              const lastMsg = messages[messages.length - 1];
              const existingWithUser =
                lastMsg?.role === "user" && lastMsg.content === failedPrompt
                  ? messages
                  : undefined;
              runLiveResearchQuery(failedPrompt, failedMode, existingWithUser);
            }}
            className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center gap-1.5 self-start sm:self-center shrink-0 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Search</span>
          </button>
        </div>
      )}

      {/* Main Responsive Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Columns: Multi-Turn Live Web Chat */}
        <div className="lg:col-span-8 space-y-4">
          {messages.length === 0 && !loading ? (
            <div className="p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
              <div className="text-center space-y-2 max-w-lg mx-auto">
                <Globe className="w-10 h-10 text-cyan-500 mx-auto" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Real-Time Google Search &amp; URL Context Research
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Every prompt invokes live Google Search and URL Context tools via the official Gemini SDK, returning transparent search queries, clickable primary sources, and cited answers.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter.label}
                    type="button"
                    onClick={() => {
                      setMode(starter.mode);
                      setInput(starter.prompt);
                      runLiveResearchQuery(starter.prompt, starter.mode);
                    }}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-cyan-500/60 text-left space-y-1 transition group"
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
                      {starter.label}
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-200 group-hover:text-slate-950 dark:group-hover:text-white leading-snug">
                      {starter.prompt}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <article
                    key={msg.id}
                    className={`p-4 sm:p-5 rounded-2xl border space-y-3 ${
                      isUser
                        ? "border-cyan-500/30 bg-cyan-50/70 dark:bg-cyan-950/20"
                        : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-6 h-6 rounded-lg flex items-center justify-center ${
                            isUser
                              ? "bg-cyan-600 text-white"
                              : "bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950"
                          }`}
                        >
                          {isUser ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
                        </span>
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {isUser ? "You" : "SARVAGYA Live Grounded AI"}
                        </span>
                        {!isUser && msg.modelUsed && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {msg.modelUsed}
                          </span>
                        )}
                        {!isUser && msg.groundingMode && (
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded border ${
                              msg.groundingMode === "native_google_search"
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                : "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/30"
                            }`}
                          >
                            {msg.groundingMode === "native_google_search"
                              ? "Google Search + URL Context"
                              : "Live Web & URL Retrieval"}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {msg.timestamp}
                        </span>
                        {!isUser && (
                          <button
                            type="button"
                            onClick={() => void handleSaveToMemory(msg)}
                            disabled={memorySavedMap[msg.id] === "saving"}
                            aria-label="Save finding to AI Memory"
                            className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-emerald-500/60 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1 transition"
                          >
                            {memorySavedMap[msg.id] === "saved" ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-500" />
                                <span className="text-emerald-600 dark:text-emerald-400">Saved</span>
                              </>
                            ) : memorySavedMap[msg.id] === "auth" ? (
                              <>
                                <AlertCircle className="w-3 h-3 text-amber-500" />
                                <span className="text-amber-600 dark:text-amber-400">Sign in to save</span>
                              </>
                            ) : memorySavedMap[msg.id] === "error" ? (
                              <>
                                <AlertCircle className="w-3 h-3 text-rose-500" />
                                <span className="text-rose-600 dark:text-rose-400">Retry save</span>
                              </>
                            ) : (
                              <>
                                <BookmarkPlus className="w-3 h-3" />
                                <span>{memorySavedMap[msg.id] === "saving" ? "Saving..." : "Save Memory"}</span>
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopyText(msg.id, msg.content)}
                          aria-label="Copy response text"
                          className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-cyan-500/60 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1 transition"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-500" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {!isUser && msg.thoughts && msg.thoughts.length > 0 && (
                      <details className="rounded-xl border border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-950/20 p-2.5 text-xs">
                        <summary className="cursor-pointer font-semibold text-indigo-700 dark:text-indigo-300 select-none">
                          Deep Research Reasoning Trace ({msg.thoughts.length} steps)
                        </summary>
                        <ul className="mt-2 space-y-1.5 pl-4 list-disc text-[11px] text-slate-700 dark:text-slate-300">
                          {msg.thoughts.map((t, i) => (
                            <li key={i} className="leading-relaxed">{t}</li>
                          ))}
                        </ul>
                      </details>
                    )}

                    {isUser ? (
                      <div className="text-sm text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words">
                        {msg.content}
                      </div>
                    ) : (
                      <SimpleMarkdownBlock text={msg.content} />
                    )}

                    {/* Executed Search Queries Badges inside assistant turn */}
                    {!isUser && msg.webSearchQueries && msg.webSearchQueries.length > 0 && (
                      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                          <Search className="w-3 h-3 text-cyan-500" />
                          <span>Executed Google Search Queries ({msg.webSearchQueries.length})</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.webSearchQueries.map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => {
                                setInput(q);
                                runLiveResearchQuery(q, mode);
                              }}
                              className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-cyan-500/15 border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-700 dark:text-slate-200 transition"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}

              {/* Loading Skeleton + Live Streaming Buffer */}
              {loading && (
                <div
                  aria-live="polite"
                  className="p-5 rounded-2xl border border-cyan-500/40 bg-white dark:bg-slate-900 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                    <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                    <span>{deepResearchStatus || "Searching live Google Web..."}</span>
                  </div>

                  {streamingText ? (
                    <SimpleMarkdownBlock text={streamingText} />
                  ) : (
                    <div className="space-y-2.5 animate-pulse">
                      <div className="h-3.5 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-3 w-5/6 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-3 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                    </div>
                  )}
                </div>
              )}

              <div ref={threadEndRef} />
            </div>
          )}
        </div>

        {/* Right 4 Columns: Verified Google Sources Panel + Executed Queries + Saved Sessions */}
        <aside className="lg:col-span-4 space-y-4">
          {/* Executed Search Queries Summary Card */}
          <section className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                <Sparkles className="w-4 h-4 text-cyan-500" />
                <span>Executed Search Queries</span>
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {activeExecutedQueries.length}
              </span>
            </div>

            {activeExecutedQueries.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live Google Search queries issued by Gemini appear here for transparency once a search completes.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {activeExecutedQueries.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      setInput(q);
                      runLiveResearchQuery(q, mode);
                    }}
                    className="px-2.5 py-1 rounded-md bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-[11px] font-mono text-cyan-800 dark:text-cyan-200 text-left transition"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {activeSearchSuggestions.length > 0 && (
              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Google Search Suggestions
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeSearchSuggestions.map((chip) => (
                    <a
                      key={chip.url}
                      href={chip.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-cyan-500/60 text-[11px] text-cyan-700 dark:text-cyan-300 transition"
                    >
                      <span className="truncate max-w-[200px]">{chip.label}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Verified Google Sources Panel */}
          <section className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Verified Google Sources</span>
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                {activeSources.length} sources
              </span>
            </div>

            {activeUrlStatuses.length > 0 && (
              <div className="space-y-1">
                {activeUrlStatuses.map((st) => (
                  <div
                    key={st.retrievedUrl}
                    className="p-2 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-[11px] text-indigo-800 dark:text-indigo-200 flex items-center justify-between gap-2"
                  >
                    <span className="truncate font-mono">{st.retrievedUrl}</span>
                    <span className="shrink-0 text-[10px] font-semibold">
                      {st.status.replace("URL_RETRIEVAL_STATUS_", "")}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {activeSources.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Clickable grounding citations from live Google Search and URL Context will appear here.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {activeSources.map((src) => (
                  <a
                    key={src.id}
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-cyan-500/60 transition space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-cyan-700 dark:text-cyan-300 leading-snug line-clamp-2">
                        {src.title}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      <span className="truncate">{src.domain}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                        {src.sourceOrigin === "url_context" ? "URL Context" : "Google Search"}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate font-mono">
                      {src.url}
                    </div>
                  </a>
                ))}
              </div>
            )}
          </section>

          {/* Saved Multi-Turn Conversations */}
          <section className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                <History className="w-4 h-4 text-cyan-500" />
                <span>Research History ({sessions.length})</span>
              </div>
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSessions([])}
                  className="text-[11px] text-rose-500 hover:underline flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear All</span>
                </button>
              )}
            </div>

            {sessions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                Completed live search conversations are saved here automatically.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {sessions.map((sess) => (
                  <div
                    key={sess.id}
                    className={`p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                      sess.id === activeSessionId
                        ? "border-cyan-500/50 bg-cyan-500/10"
                        : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSessionId(sess.id);
                        setMessages(sess.messages);
                        setMode(sess.mode);
                        setErrorState(null);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {sess.title}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono flex items-center gap-1.5 mt-0.5">
                        <Clock className="w-3 h-3" />
                        <span>
                          {sess.mode} · {sess.messages.length} msgs
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSessions((prev) => prev.filter((s) => s.id !== sess.id))}
                      aria-label={`Delete research session "${sess.title}"`}
                      className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};
