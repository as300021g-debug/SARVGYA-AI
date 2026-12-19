import React, { useState } from "react";
import {
  Sparkles,
  Brain,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Search,
  Activity,
  Menu,
  Presentation,
  Table2,
  Bug,
  Download,
  Loader2,
  MessageSquare,
} from "lucide-react";
import { ChatMessage, ArtifactItem } from "../../types";
import { MessageItem } from "./MessageItem";
import { ChatInput } from "./ChatInput";
import {
  evaluateSpreadsheetGrid,
  indexToColumnLetters,
  ReasoningEffortLevel,
  SpeedTierLevel,
  spreadsheetToCsv,
} from "../../lib/omniverseUtils";
import { authFetch } from "../../lib/authFetch";

export type AstraEngineMode = "gemini_deep" | "openai_astra";

interface AstraWorkspaceProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  onSendMessage: (
    text: string,
    attachments: any[],
    depth: "rapid" | "deep" | "master",
    effort?: ReasoningEffortLevel,
    speedTier?: SpeedTierLevel
  ) => void;
  onStopGeneration: () => void;
  onOpenArtifact: (artifact: ArtifactItem) => void;
  onRegenerate: () => void;
  onEditMessage?: (msgId: string, newContent: string) => void;
  onPlayTTS?: (text: string, msgId?: string) => void;
  onStopTTS?: () => void;
  isPlayingTTS?: boolean;
  speakingMessageId?: string | null;
  isListening?: boolean;
  onToggleVoice?: () => void;
  enableSearch?: boolean;
  onToggleSearch?: () => void;
  onToggleSidebar?: () => void;
  onSaveToKeep?: (message: ChatMessage) => Promise<void> | void;
  onContinue?: () => void;
  onRetryWithFallback?: (msgId: string) => void;
  onCanvasReplace?: (messageId: string, updatedContent: string) => void;
  astraEngine?: AstraEngineMode;
  onChangeAstraEngine?: (engine: AstraEngineMode) => void;
  openaiConfigured?: boolean;
}

type AstraSubView = "chat" | "slides" | "sheet" | "bugtrace";

interface SlideCard {
  slideNumber: number;
  title: string;
  subtitle?: string;
  bullets: string[];
  speakerNotes?: string;
}

export const AstraWorkspace: React.FC<AstraWorkspaceProps> = ({
  messages,
  isStreaming,
  input,
  setInput,
  onSendMessage,
  onStopGeneration,
  onOpenArtifact,
  onRegenerate,
  onEditMessage,
  onPlayTTS,
  onStopTTS,
  isPlayingTTS = false,
  speakingMessageId = null,
  isListening = false,
  onToggleVoice = () => {},
  enableSearch,
  onToggleSearch,
  onToggleSidebar,
  onSaveToKeep,
  onContinue,
  onRetryWithFallback,
  onCanvasReplace,
  astraEngine = "gemini_deep",
  onChangeAstraEngine,
  openaiConfigured = false,
}) => {
  const [attachments, setAttachments] = useState<any[]>([]);
  const [reasoningDepth, setReasoningDepth] = useState<"rapid" | "deep" | "master">("master");
  const [effort, setEffort] = useState<ReasoningEffortLevel>("high");
  const [speedTier, setSpeedTier] = useState<SpeedTierLevel>("standard");
  const [localResearchMode, setLocalResearchMode] = useState(true);
  const [isChainOfThoughtExpanded, setIsChainOfThoughtExpanded] = useState(false);
  const [subView, setSubView] = useState<AstraSubView>("chat");

  // Slide Deck Architect state
  const [slidePrompt, setSlidePrompt] = useState("");
  const [deckTitle, setDeckTitle] = useState("");
  const [slides, setSlides] = useState<SlideCard[]>([]);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [isGeneratingDeck, setIsGeneratingDeck] = useState(false);

  // Live Spreadsheet state
  const [sheetPrompt, setSheetPrompt] = useState("");
  const [sheetTitle, setSheetTitle] = useState("Q1 Compute & AI Cost Model");
  const [rawGrid, setRawGrid] = useState<string[][]>([
    ["Line Item", "Units", "Unit Cost", "Subtotal"],
    ["Gemini Inference", "12", "45", "=B2*C2"],
    ["Cloud SQL Storage", "5", "28", "=B3*C3"],
    ["CDN Bandwidth", "8", "15", "=B4*C4"],
    ["Total Monthly", "", "", "=SUM(D2:D4)"],
  ]);
  const [isGeneratingSheet, setIsGeneratingSheet] = useState(false);

  // Cross-Service Bug Tracer state
  const [bugInput, setBugInput] = useState("");
  const [bugReport, setBugReport] = useState<{
    rootCause: string;
    severity: string;
    callChain: string[];
    patches: Array<{ file: string; issue: string; fixedCode: string }>;
  } | null>(null);
  const [isTracingBug, setIsTracingBug] = useState(false);
  const [deliverableError, setDeliverableError] = useState<string | null>(null);

  const isResearchMode = enableSearch !== undefined ? enableSearch : localResearchMode;
  const handleToggleResearch = () => {
    if (onToggleSearch) {
      onToggleSearch();
    } else {
      setLocalResearchMode((v) => !v);
    }
  };

  const handleSend = () => {
    if (!input.trim() && attachments.length === 0) return;
    onSendMessage(input, attachments, reasoningDepth, effort, speedTier);
    setInput("");
    setAttachments([]);
  };

  const handleGenerateSlides = async () => {
    if (!slidePrompt.trim() || isGeneratingDeck) return;
    setIsGeneratingDeck(true);
    setDeliverableError(null);
    try {
      const res = await authFetch("/api/ai/deliverable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "slide_deck", prompt: slidePrompt, ...(isResearchMode ? { enableSearch: true } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(data.slides)) {
        throw new Error(data.error || `Slide generation failed (HTTP ${res.status})`);
      }
      setDeckTitle(data.deckTitle || slidePrompt);
      setSlides(data.slides);
      setActiveSlideIdx(0);
    } catch (err: any) {
      setDeliverableError(err?.message || "Failed to generate slide deck.");
    } finally {
      setIsGeneratingDeck(false);
    }
  };

  const handleExportSlidesMd = () => {
    if (slides.length === 0) return;
    const md =
      `# ${deckTitle}\n\n` +
      slides
        .map(
          (s) =>
            `## Slide ${s.slideNumber}: ${s.title}\n${s.subtitle ? `*${s.subtitle}*\n` : ""}\n${s.bullets.map((b) => `- ${b}`).join("\n")}\n\n> Speaker Notes: ${s.speakerNotes || ""}`
        )
        .join("\n\n---\n\n");
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "astra_slide_deck.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerateSheet = async () => {
    if (!sheetPrompt.trim() || isGeneratingSheet) return;
    setIsGeneratingSheet(true);
    setDeliverableError(null);
    try {
      const res = await authFetch("/api/ai/deliverable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "spreadsheet", prompt: sheetPrompt, ...(isResearchMode ? { enableSearch: true } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(data.rows) || data.rows.length === 0) {
        throw new Error(data.error || `Spreadsheet generation failed (HTTP ${res.status})`);
      }
      setSheetTitle(data.sheetTitle || sheetPrompt);
      setRawGrid(data.rows.map((r: any[]) => r.map((c) => String(c ?? ""))));
    } catch (err: any) {
      setDeliverableError(err?.message || "Failed to generate live spreadsheet.");
    } finally {
      setIsGeneratingSheet(false);
    }
  };

  const handleExportCsv = () => {
    const csv = spreadsheetToCsv(rawGrid);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "astra_spreadsheet.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTraceBug = async () => {
    if (!bugInput.trim() || isTracingBug) return;
    setIsTracingBug(true);
    setDeliverableError(null);
    try {
      const res = await authFetch("/api/ai/deliverable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "bug_trace", prompt: bugInput }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.rootCause) {
        throw new Error(data.error || `Bug trace failed (HTTP ${res.status})`);
      }
      setBugReport({
        rootCause: data.rootCause,
        severity: data.severity || "high",
        callChain: Array.isArray(data.callChain) ? data.callChain : [],
        patches: Array.isArray(data.patches) ? data.patches : [],
      });
    } catch (err: any) {
      setDeliverableError(err?.message || "Failed to run cross-service root-cause trace.");
    } finally {
      setIsTracingBug(false);
    }
  };

  const evaluatedGrid = evaluateSpreadsheetGrid(rawGrid);

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 min-w-0 bg-slate-50 dark:bg-[#0d0e12] text-slate-900 dark:text-slate-100 overflow-hidden [@media(max-height:560px)]:h-auto [@media(max-height:560px)]:overflow-visible relative selection:bg-amber-500/30">
      {/* Astra Header */}
      <header className="px-2.5 sm:px-4 py-1.5 border-b border-amber-500/20 bg-white/85 dark:bg-slate-950/80 backdrop-blur-xl flex flex-col gap-1.5 z-20 shrink-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                aria-label="Toggle sidebar"
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 transition shrink-0"
              >
                <Menu className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            )}
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-amber-500 via-orange-500 to-yellow-400 p-[1px] shadow-md shadow-amber-500/20 shrink-0">
              <div className="w-full h-full bg-white dark:bg-slate-950 rounded-[7px] flex items-center justify-center">
                <Sparkles className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
              </div>
            </div>
            <div className="min-w-0">
              <h1 className="text-xs sm:text-sm font-extrabold tracking-wide text-slate-900 dark:text-white truncate">
                ASTRA <span className="hidden sm:inline">WORKSPACE</span>
              </h1>
            </div>
          </div>

        {/* Sub-view Switcher */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] shrink-0">
          {[
            { id: "chat" as AstraSubView, label: "Reasoning", icon: <MessageSquare className="w-3.5 h-3.5" /> },
            { id: "slides" as AstraSubView, label: "Slides", icon: <Presentation className="w-3.5 h-3.5" /> },
            { id: "sheet" as AstraSubView, label: "Spreadsheet", icon: <Table2 className="w-3.5 h-3.5" /> },
            { id: "bugtrace" as AstraSubView, label: "Bug Tracer", icon: <Bug className="w-3.5 h-3.5" /> },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubView(tab.id)}
              className={`flex items-center gap-1 px-2 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                subView === tab.id
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              {tab.icon}
              <span className="hidden md:inline">{tab.label}</span>
            </button>
          ))}
        </div>
        </div>

        {/* Effort, Speed, Depth & Pipeline Controls (single slim scrollable bar) */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
          {onChangeAstraEngine && (
            <select
              aria-label="Astra Reasoning Engine"
              value={astraEngine}
              onChange={(e) => onChangeAstraEngine(e.target.value as AstraEngineMode)}
              className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 focus:outline-none focus:border-amber-500"
            >
              <option value="gemini_deep">Engine: Gemini Deep (Live)</option>
              <option value="openai_astra">
                {openaiConfigured ? "Engine: OpenAI GPT-4o (Connected)" : "Engine: OpenAI GPT-4o (Key / Fallback)"}
              </option>
            </select>
          )}

          <select
            aria-label="Reasoning Effort"
            value={effort}
            onChange={(e) => setEffort(e.target.value as ReasoningEffortLevel)}
            className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-amber-700 dark:text-amber-300 focus:outline-none focus:border-amber-500"
          >
            <option value="low">Effort: Light</option>
            <option value="medium">Effort: Medium</option>
            <option value="high">Effort: High</option>
            <option value="xhigh">Effort: XHigh</option>
            <option value="max">Effort: Max</option>
          </select>

          <select
            aria-label="Speed Tier"
            value={speedTier}
            onChange={(e) => setSpeedTier(e.target.value as SpeedTierLevel)}
            className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-cyan-700 dark:text-cyan-300 focus:outline-none focus:border-cyan-500"
          >
            <option value="standard">Speed: Standard</option>
            <option value="fast">Speed: Fast</option>
            <option value="ultrafast">Speed: Ultrafast</option>
          </select>

          <button
            type="button"
            onClick={handleToggleResearch}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border ${
              isResearchMode
                ? "bg-amber-500/15 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Search className="w-3 h-3" />
            <span>Web</span>
          </button>

          <div className="hidden sm:flex items-center p-0.5 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] shrink-0">
            {(["rapid", "deep", "master"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setReasoningDepth(d)}
                className={`px-2 py-0.5 rounded-md font-semibold capitalize transition ${
                  reasoningDepth === d
                    ? "bg-amber-500 text-slate-950"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          {subView === "chat" && (
            <button
              type="button"
              onClick={() => setIsChainOfThoughtExpanded(!isChainOfThoughtExpanded)}
              aria-expanded={isChainOfThoughtExpanded}
              aria-label={isChainOfThoughtExpanded ? "Collapse Verification Pipeline" : "Expand Thinking Pipeline"}
              className="ml-auto flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-amber-700 dark:text-amber-300 text-[11px] font-semibold whitespace-nowrap shrink-0 transition"
            >
              <Activity className="w-3 h-3" />
              <span className="hidden lg:inline">
                {isChainOfThoughtExpanded ? "Hide Pipeline" : "Thinking Pipeline"}
              </span>
              <span className="lg:hidden">{isChainOfThoughtExpanded ? "Hide" : "Trace"}</span>
              {isChainOfThoughtExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          )}
        </div>
      </header>

      {deliverableError && subView !== "chat" && (
        <div className="mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs flex items-center justify-between gap-2 shrink-0">
          <span>{deliverableError}</span>
          <button
            type="button"
            onClick={() => setDeliverableError(null)}
            className="text-rose-600 dark:text-rose-300 hover:text-rose-900 dark:hover:text-white font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Sub-View Content */}
      {subView === "slides" ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 max-w-4xl mx-auto w-full space-y-4">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={slidePrompt}
              onChange={(e) => setSlidePrompt(e.target.value)}
              placeholder="Presentation topic (e.g. Series A Pitch for Autonomous Energy Grid)..."
              className="flex-1 min-w-[220px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              disabled={isGeneratingDeck || !slidePrompt.trim()}
              onClick={handleGenerateSlides}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs transition"
            >
              {isGeneratingDeck ? <Loader2 className="w-4 h-4 animate-spin" /> : <Presentation className="w-4 h-4" />}
              <span>Generate 6-Slide Deck</span>
            </button>
            {slides.length > 0 && (
              <button
                type="button"
                onClick={handleExportSlidesMd}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export .MD</span>
              </button>
            )}
          </div>

          {slides.length > 0 ? (
            <div className="space-y-4">
              <div className="p-6 sm:p-8 rounded-2xl border border-amber-300 dark:border-amber-500/30 bg-white dark:bg-slate-900/90 shadow-xl space-y-4">
                <div className="flex items-center justify-between text-xs text-amber-600 dark:text-amber-400 font-mono">
                  <span>{deckTitle}</span>
                  <span>
                    Slide {activeSlideIdx + 1} / {slides.length}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                  {slides[activeSlideIdx].title}
                </h2>
                {slides[activeSlideIdx].subtitle && (
                  <p className="text-sm text-slate-600 dark:text-slate-400">{slides[activeSlideIdx].subtitle}</p>
                )}
                <ul className="space-y-2 pt-2">
                  {slides[activeSlideIdx].bullets.map((b, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200">
                      <span className="text-amber-600 dark:text-amber-400 font-bold mt-0.5">•</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
                {slides[activeSlideIdx].speakerNotes && (
                  <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                    <strong className="text-slate-800 dark:text-slate-300">Speaker Notes:</strong>{" "}
                    {slides[activeSlideIdx].speakerNotes}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  disabled={activeSlideIdx === 0}
                  onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 disabled:opacity-40 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Previous
                </button>
                <div className="flex gap-1.5">
                  {slides.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveSlideIdx(idx)}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono ${
                        idx === activeSlideIdx
                          ? "bg-amber-500 text-slate-950 font-bold"
                          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={activeSlideIdx >= slides.length - 1}
                  onClick={() => setActiveSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 disabled:opacity-40 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  Next
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="p-10 rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400 bg-white/60 dark:bg-transparent">
              Enter any topic above to generate a live 6-slide presentation with speaker notes and Markdown export.
            </div>
          )}
        </div>
      ) : subView === "sheet" ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 max-w-5xl mx-auto w-full space-y-4">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={sheetPrompt}
              onChange={(e) => setSheetPrompt(e.target.value)}
              placeholder="Generate spreadsheet (e.g. SaaS SaaS 12-Month Unit Economics with SUM/AVG formulas)..."
              className="flex-1 min-w-[220px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              disabled={isGeneratingSheet || !sheetPrompt.trim()}
              onClick={handleGenerateSheet}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs transition"
            >
              {isGeneratingSheet ? <Loader2 className="w-4 h-4 animate-spin" /> : <Table2 className="w-4 h-4" />}
              <span>Synthesize Table</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .CSV</span>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-hidden shadow-sm">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs bg-slate-50 dark:bg-transparent">
              <span className="font-bold text-amber-700 dark:text-amber-300">{sheetTitle}</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                Supports =SUM(), =AVG(), =MIN(), =MAX(), =A1+B1
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-mono">
                    <th className="w-10 px-2 py-2 border-r border-slate-200 dark:border-slate-800">#</th>
                    {(rawGrid[0] || []).map((_, cIdx) => (
                      <th key={cIdx} className="px-3 py-2 border-r border-slate-200 dark:border-slate-800 text-left">
                        {indexToColumnLetters(cIdx)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rawGrid.map((row, rIdx) => (
                    <tr key={rIdx} className="border-b border-slate-200 dark:border-slate-800/80">
                      <td className="px-2 py-1.5 bg-slate-50 dark:bg-slate-950 text-slate-500 font-mono border-r border-slate-200 dark:border-slate-800 text-center">
                        {rIdx + 1}
                      </td>
                      {row.map((cell, cIdx) => {
                        const isFormula = String(cell).trim().startsWith("=");
                        const computed = evaluatedGrid[rIdx]?.[cIdx] ?? cell;
                        return (
                          <td key={cIdx} className="p-1 border-r border-slate-200 dark:border-slate-800 min-w-[120px]">
                            <input
                              type="text"
                              value={cell}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRawGrid((prev) =>
                                  prev.map((r, ri) =>
                                    ri === rIdx ? r.map((c, ci) => (ci === cIdx ? val : c)) : r
                                  )
                                );
                              }}
                              className="w-full bg-transparent px-2 py-1 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-slate-100 dark:focus:bg-slate-800 font-mono text-xs"
                            />
                            {isFormula && (
                              <div className="px-2 text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                                = {computed}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : subView === "bugtrace" ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 max-w-4xl mx-auto w-full space-y-4">
          <div className="space-y-2">
            <textarea
              rows={6}
              value={bugInput}
              onChange={(e) => setBugInput(e.target.value)}
              placeholder="Paste stack trace, server/client code snippets, or cross-service bug symptoms..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              disabled={isTracingBug || !bugInput.trim()}
              onClick={handleTraceBug}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs transition"
            >
              {isTracingBug ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bug className="w-4 h-4" />}
              <span>Run Root-Cause Trace</span>
            </button>
          </div>

          {bugReport && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-rose-700 dark:text-rose-300">Root Cause</span>
                  <span className="text-[11px] font-mono uppercase text-amber-700 dark:text-amber-300">
                    Severity: {bugReport.severity}
                  </span>
                </div>
                <p className="text-sm text-slate-900 dark:text-slate-100">{bugReport.rootCause}</p>
              </div>

              {bugReport.callChain.length > 0 && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-1.5">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-300">Affected Call Chain</span>
                  <ol className="list-decimal list-inside text-xs font-mono text-slate-600 dark:text-slate-400 space-y-1">
                    {bugReport.callChain.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>
              )}

              {bugReport.patches.map((patch, idx) => (
                <div key={idx} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-cyan-700 dark:text-cyan-300">{patch.file}</span>
                    <span className="text-slate-600 dark:text-slate-400">{patch.issue}</span>
                  </div>
                  <pre className="p-3 rounded-lg bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs font-mono text-emerald-300 overflow-x-auto">
                    {patch.fixedCode}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Chat Sub-View */
        <div className="flex-1 min-h-0 flex overflow-hidden [@media(max-height:560px)]:h-auto [@media(max-height:560px)]:overflow-visible">
          <div className="flex-1 flex flex-col h-full min-h-0 min-w-0 overflow-hidden [@media(max-height:560px)]:h-auto [@media(max-height:560px)]:overflow-visible">
            {isChainOfThoughtExpanded && (
              <div className="px-3 sm:px-6 py-2.5 bg-white dark:bg-slate-950/90 border-b border-slate-200 dark:border-slate-800/80 text-xs text-slate-700 dark:text-slate-300 font-mono space-y-1.5 shrink-0 max-h-40 overflow-y-auto">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-amber-600 dark:text-amber-400 font-bold block mb-0.5">1. Constraint Parsing</span>
                    <p className="text-slate-600 dark:text-slate-400 text-[10px]">
                      Routes Effort ({effort}) into Gemini Pro / Flash thinking levels or OpenAI reasoning.
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-amber-600 dark:text-amber-400 font-bold block mb-0.5">2. Grounded Fact Audit</span>
                    <p className="text-slate-600 dark:text-slate-400 text-[10px]">
                      Cross-checks claims against live Google Search sources when web mode is enabled.
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-amber-600 dark:text-amber-400 font-bold block mb-0.5">3. Deliverable &amp; Code Output</span>
                    <p className="text-slate-600 dark:text-slate-400 text-[10px]">
                      Switch to Slides, Spreadsheet, or Bug Tracer above for structured exportable artifacts.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Messages Stream */}
            <div
              data-testid="astra-scroll-container"
              className="flex-1 min-h-0 [@media(max-height:560px)]:min-h-[300px] [@media(max-height:560px)]:max-h-[72dvh] overflow-y-auto px-3 sm:px-6 py-3 sm:py-4 space-y-3 sm:space-y-4 max-w-4xl mx-auto w-full min-w-0 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-800"
            >
              {messages.length === 0 ? (
                <div className="min-h-full flex flex-col items-center justify-center text-center p-4 sm:p-8 my-auto">
                  <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-500 to-yellow-500 p-0.5 shadow-xl shadow-amber-500/20 mb-4">
                    <div className="w-full h-full bg-white dark:bg-slate-950 rounded-[14px] flex items-center justify-center">
                      <Sparkles className="w-7 h-7 text-amber-500 dark:text-amber-400" />
                    </div>
                  </div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
                    Astra Frontier Reasoning Workspace
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md leading-relaxed mb-6">
                    Configure reasoning effort up to XHigh/Max, generate live spreadsheets &amp; slide decks, or trace cross-service bugs.
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-w-lg w-full text-left text-xs">
                    <button
                      type="button"
                      onClick={() => setInput("Architect a fault-tolerant distributed event bus in TypeScript with backpressure handling.")}
                      className="p-3 rounded-xl bg-white dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-amber-500/40 text-slate-700 dark:text-slate-300 transition shadow-xs"
                    >
                      <span className="font-semibold text-amber-700 dark:text-amber-300 block mb-0.5">Distributed Event Bus</span>
                      <span>TypeScript with backpressure &amp; exponential retry</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInput("Perform an exhaustive quantitative analysis comparing modern post-quantum cryptography algorithms.")}
                      className="p-3 rounded-xl bg-white dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-amber-500/40 text-slate-700 dark:text-slate-300 transition shadow-xs"
                    >
                      <span className="font-semibold text-amber-700 dark:text-amber-300 block mb-0.5">Post-Quantum Cryptography</span>
                      <span>Lattice-based security vs classical RSA</span>
                    </button>
                  </div>
                </div>
              ) : (
                messages.map((m, idx) => (
                  <MessageItem
                    key={m.id}
                    message={m}
                    isStreaming={isStreaming && idx === messages.length - 1}
                    onRegenerate={onRegenerate}
                    onContinue={
                      !isStreaming && idx === messages.length - 1 && m.role === "model"
                        ? onContinue
                        : undefined
                    }
                    onRetryWithFallback={
                      (m.requiresApiKey || m.canFallback) && onRetryWithFallback
                        ? () => onRetryWithFallback(m.id)
                        : undefined
                    }
                    onEditMessage={onEditMessage ? (newText) => onEditMessage(m.id, newText) : undefined}
                    onOpenArtifact={onOpenArtifact}
                    onPlayTTS={onPlayTTS ? (text) => onPlayTTS(text, m.id) : undefined}
                    onStopTTS={onStopTTS}
                    isPlayingTTS={Boolean(isPlayingTTS && (!speakingMessageId || speakingMessageId === m.id))}
                    onSaveToKeep={onSaveToKeep}
                    onCanvasReplace={onCanvasReplace}
                  />
                ))
              )}
            </div>

            <ChatInput
              input={input}
              setInput={setInput}
              onSend={handleSend}
              onStop={onStopGeneration}
              isStreaming={isStreaming}
              attachments={attachments}
              onAddAttachment={(att) => setAttachments((prev) => [...prev, att])}
              onRemoveAttachment={(i) => setAttachments((prev) => prev.filter((_, idx) => idx !== i))}
              enableSearch={isResearchMode}
              onToggleSearch={handleToggleResearch}
              isListening={isListening}
              onToggleVoice={onToggleVoice}
              activeModelName={astraEngine === "openai_astra" ? `Astra GPT-4o (${effort})` : `Astra Gemini (${effort})`}
              placeholder="Ask Astra AI anything..."
            />
          </div>
        </div>
      )}
    </div>
  );
};
