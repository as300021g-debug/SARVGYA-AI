import React, { useState, useRef, useEffect } from "react";
import {
  Zap,
  Brain,
  Sparkles,
  Cpu,
  Layers,
  ChevronDown,
  Check,
  ShieldCheck,
  Trophy,
  Search,
  Flame,
  Award,
  Globe,
  Star,
  KeyRound,
} from "lucide-react";
import { isExternalUnconfiguredModel } from "../../lib/honestyRegistry";

export type ModelMode =
  | "auto"
  | "ensemble"
  | "gemini_4_hydrogen"
  | "gemini_4_neon"
  | "gemini_4_carbon"
  | "gemini_3_1_lite"
  | "gemini_pro"
  | "gemini_3_preview"
  | "standard"
  | "thinking"
  | "pro"
  | "gemma_4"
  | "astra"
  | "claude_sonnet"
  | "claude_opus"
  | "deepseek";

export interface ModelOption {
  id: ModelMode;
  name: string;
  tagline: string;
  actualModel: string;
  badge: string;
  benchScore: string;
  benchmarkSystem: string;
  category: "champion" | "specialized" | "workhorse" | "router";
  icon: React.ComponentType<{ className?: string }>;
  accentColor: string;
  statsDetail: string;
}

export const MODEL_OPTIONS: ModelOption[] = [
  // 1. Auto & Ensemble Routers
  {
    id: "auto",
    name: "Auto Mode (Smart Router)",
    tagline: "Dynamically routes prompts across verified Gemini & configured engines based on task complexity",
    actualModel: "auto",
    badge: "Smart Router",
    benchScore: "Dynamic",
    benchmarkSystem: "Universal Router",
    category: "router",
    icon: Layers,
    accentColor: "from-blue-600 via-indigo-600 to-cyan-500",
    statsDetail: "Routes across live Gemini models & configured external providers",
  },
  {
    id: "ensemble",
    name: "All-In-One Parallel Ensemble",
    tagline: "Runs Gemini 3 Flash, Grounded Flash-Lite & Rapid Execution engines simultaneously in parallel",
    actualModel: "all-in-one-ensemble",
    badge: "All Engines Parallel",
    benchScore: "Multi-Engine",
    benchmarkSystem: "All Engines Parallel",
    category: "router",
    icon: Flame,
    accentColor: "from-cyan-500 via-blue-600 to-indigo-600",
    statsDetail: "Parallel execution: Gemini 3 Flash + Flash-Lite Latest + Active External Engines",
  },

  // 2. Gemini Verified Frontier Models
  {
    id: "gemini_4_hydrogen",
    name: "Gemini 4 Hydrogen",
    tagline: "Frontier-class Google DeepMind reasoning, multimodal comprehension & live Google Search grounding",
    actualModel: "gemini-4-hydrogen",
    badge: "Frontier Live",
    benchScore: "Live Catalog",
    benchmarkSystem: "Google Search",
    category: "champion",
    icon: Trophy,
    accentColor: "from-violet-500 via-indigo-500 to-cyan-500",
    statsDetail: "Google Gemini 4 Hydrogen • Verified Live Catalog Model",
  },
  {
    id: "gemini_4_neon",
    name: "Gemini 4 Neon",
    tagline: "Complex STEM, coding, multi-step synthesis & live Google Search grounding",
    actualModel: "gemini-4-neon",
    badge: "4.0 Pro Tier",
    benchScore: "Live Stem/Code",
    benchmarkSystem: "Google Search",
    category: "champion",
    icon: Sparkles,
    accentColor: "from-fuchsia-500 via-violet-500 to-indigo-600",
    statsDetail: "Google Gemini 4 Neon • Advanced Reasoning & Code Engine",
  },
  {
    id: "gemini_4_carbon",
    name: "Gemini 4 Carbon",
    tagline: "Deepest reasoning compute for architecture, proofs, root-cause debugging & security audits",
    actualModel: "gemini-4-carbon",
    badge: "4.0 Deep Compute",
    benchScore: "Max Depth",
    benchmarkSystem: "Google Search",
    category: "champion",
    icon: Brain,
    accentColor: "from-indigo-600 via-slate-700 to-cyan-600",
    statsDetail: "Google Gemini 4 Carbon • Highest Reasoning Depth",
  },
  {
    id: "gemini_3_1_lite",
    name: "Gemini 3.1 Flash-Lite",
    tagline: "Low-latency Gemini 3.1 Flash-Lite route with live Google Search grounding when available",
    actualModel: "gemini-3.1-flash-lite",
    badge: "3.1 Flash-Lite",
    benchScore: "Catalog Listed",
    benchmarkSystem: "Google Search",
    category: "champion",
    icon: Zap,
    accentColor: "from-emerald-500 via-cyan-500 to-blue-600",
    statsDetail: "Google Gemini 3.1 Flash-Lite • Live Catalog Entry",
  },
  {
    id: "gemini_pro",
    name: "Gemini 3.1 Pro Preview",
    tagline: "Highest-depth reasoning, complex architecture, STEM derivations & Search-grounded synthesis",
    actualModel: "gemini-3.1-pro-preview",
    badge: "Deep STEM & Code",
    benchScore: "Live Catalog",
    benchmarkSystem: "Google Search",
    category: "champion",
    icon: Trophy,
    accentColor: "from-cyan-400 via-blue-500 to-indigo-600",
    statsDetail: "Google Gemini 3.1 Pro Preview • Live Search Grounding & Extended Reasoning",
  },
  {
    id: "gemini_3_preview",
    name: "Gemini 3 Flash Preview",
    tagline: "Next-gen high-speed preview reasoning model with live Google Search grounding",
    actualModel: "gemini-3-flash-preview",
    badge: "Verified Live",
    benchScore: "Live Verified",
    benchmarkSystem: "Google Search",
    category: "champion",
    icon: Flame,
    accentColor: "from-indigo-500 via-violet-500 to-cyan-500",
    statsDetail: "Google Gemini 3 Flash Preview • Verified Live Working Model",
  },

  // 3. External Real Provider Models
  {
    id: "claude_sonnet",
    name: "Claude Sonnet 4",
    tagline: "Anthropic flagship balanced reasoning & multi-file coding workhorse (claude-sonnet-4-20250514)",
    actualModel: "claude-sonnet-4-20250514",
    badge: "Anthropic Flagship",
    benchScore: "Coding & Prose",
    benchmarkSystem: "Anthropic Route",
    category: "champion",
    icon: Award,
    accentColor: "from-amber-500 via-orange-500 to-amber-600",
    statsDetail: "External Anthropic SDK (requires ANTHROPIC_API_KEY or opt-in Gemini Persona Fallback)",
  },
  {
    id: "claude_opus",
    name: "Claude 3.7 Sonnet (Extended)",
    tagline: "Anthropic hybrid reasoning & software refactoring engine (claude-3-7-sonnet-20250219)",
    actualModel: "claude-3-7-sonnet-20250219",
    badge: "Hybrid Reasoning",
    benchScore: "Architecture",
    benchmarkSystem: "Anthropic Route",
    category: "champion",
    icon: Star,
    accentColor: "from-purple-500 via-violet-600 to-indigo-500",
    statsDetail: "External Anthropic SDK (requires ANTHROPIC_API_KEY or opt-in Gemini Persona Fallback)",
  },
  {
    id: "astra",
    name: "OpenAI GPT-4o",
    tagline: "OpenAI multimodal flagship engine for coding, structured analysis & general reasoning",
    actualModel: "gpt-4o",
    badge: "OpenAI Flagship",
    benchScore: "Multimodal",
    benchmarkSystem: "OpenAI Route",
    category: "champion",
    icon: Sparkles,
    accentColor: "from-amber-400 via-yellow-500 to-orange-500",
    statsDetail: "External OpenAI SDK (requires OPENAI_API_KEY or opt-in Gemini Persona Fallback)",
  },

  // 4. Open-Weights & Specialized Engines
  {
    id: "deepseek",
    name: "DeepSeek Chat",
    tagline: "DeepSeek open-weights reasoning and code generation engine via native DeepSeek API",
    actualModel: "deepseek-chat",
    badge: "Open-Weights API",
    benchScore: "Code & Math",
    benchmarkSystem: "DeepSeek Route",
    category: "specialized",
    icon: Globe,
    accentColor: "from-emerald-400 via-teal-500 to-cyan-600",
    statsDetail: "External DeepSeek API (requires DEEPSEEK_API_KEY or opt-in Gemini Persona Fallback)",
  },
  {
    id: "gemma_4",
    name: "Gemma 4 31B IT",
    tagline: "Google open-weights instruction-tuned 31B model served live via Google GenAI",
    actualModel: "gemma-4-31b-it",
    badge: "Google Open Weights",
    benchScore: "31B Live",
    benchmarkSystem: "Google GenAI",
    category: "specialized",
    icon: Cpu,
    accentColor: "from-teal-500 via-emerald-500 to-green-600",
    statsDetail: "Live Google Gemma 4 31B IT • Verified Catalog Model",
  },

  // 5. Gemini Live Workhorse Tier
  {
    id: "standard",
    name: "Standard AI (Gemini 3 Flash)",
    tagline: "High-speed everyday conversational responses with real-time live web & search grounding",
    actualModel: "gemini-3-flash-preview",
    badge: "Search Grounded",
    benchScore: "Live Verified",
    benchmarkSystem: "Google Search",
    category: "workhorse",
    icon: Zap,
    accentColor: "from-sky-500 to-blue-600",
    statsDetail: "Live web grounding + verified citations + crisp conversational execution",
  },
  {
    id: "thinking",
    name: "Thinking AI (Gemini 3.5 Flash-Lite)",
    tagline: "Ultra-responsive verified reasoning, STEM checks & algorithmic constraint analysis",
    actualModel: "gemini-3.5-flash-lite",
    badge: "Fast Reasoning",
    benchScore: "Live Verified",
    benchmarkSystem: "High Throughput",
    category: "workhorse",
    icon: Brain,
    accentColor: "from-purple-500 to-indigo-600",
    statsDetail: "Verified live Gemini 3.5 Flash-Lite execution with search grounding",
  },
  {
    id: "pro",
    name: "Rapid AI (Gemini Flash-Lite Latest)",
    tagline: "Ultra-fast streaming throughput for rapid live chat, summaries & low-latency tasks",
    actualModel: "gemini-flash-lite-latest",
    badge: "Max Speed",
    benchScore: "Live Verified",
    benchmarkSystem: "Max Throughput",
    category: "workhorse",
    icon: Cpu,
    accentColor: "from-teal-400 to-emerald-500",
    statsDetail: "Fastest live Gemini response latency with low token overhead",
  },
];

interface ModelSelectorProps {
  selectedMode: ModelMode;
  onChangeMode: (mode: ModelMode, actualModel: string) => void;
  isDark?: boolean;
  allowFallback?: boolean;
  onToggleAllowFallback?: (next: boolean) => void;
}

export const ModelSelector: React.FC<ModelSelectorProps> = ({
  selectedMode,
  onChangeMode,
  allowFallback = false,
  onToggleAllowFallback,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<"all" | "champion" | "specialized" | "workhorse">("all");
  const [providerAvailability, setProviderAvailability] = useState<{
    openaiConfigured: boolean;
    anthropicConfigured: boolean;
    deepseekConfigured: boolean;
  }>({ openaiConfigured: false, anthropicConfigured: false, deepseekConfigured: false });
  const [catalogStatus, setCatalogStatus] = useState<string | null>(null);
  const [catalogModels, setCatalogModels] = useState<
    Record<string, { availabilityVerified: boolean; providerAvailable: boolean }>
  >({});
  const dropdownRef = useRef<HTMLDivElement>(null);

  const activeOption = MODEL_OPTIONS.find((m) => m.id === selectedMode) || MODEL_OPTIONS[0];
  const Icon = activeOption.icon;

  useEffect(() => {
    Promise.all([
      fetch("/api/models/providers").then((res) => (res.ok ? res.json() : null)).catch(() => null),
      fetch("/api/models/catalog").then((res) => (res.ok ? res.json() : null)).catch(() => null),
    ]).then(([provData, catData]) => {
      if (provData?.providers) {
        setProviderAvailability({
          openaiConfigured: Boolean(provData.providers.astra?.isConfigured),
          anthropicConfigured: Boolean(provData.providers.claude?.isConfigured),
          deepseekConfigured: Boolean(provData.providers.deepseek?.isConfigured),
        });
      }
      if (catData) {
        if (catData.catalogStatus) {
          setCatalogStatus(String(catData.catalogStatus));
        }
        if (Array.isArray(catData.models)) {
          const map: Record<string, { availabilityVerified: boolean; providerAvailable: boolean }> = {};
          for (const m of catData.models) {
            if (m?.actualModelId) {
              map[m.actualModelId] = {
                availabilityVerified: Boolean(m.availabilityVerified),
                providerAvailable: Boolean(m.providerAvailable),
              };
            }
          }
          setCatalogModels(map);
        }
      }
    });
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const filteredOptions = MODEL_OPTIONS.filter((opt) => {
    if (
      activeCategory !== "all" &&
      opt.category !== activeCategory &&
      !(activeCategory === "champion" && (opt.id === "auto" || opt.id === "ensemble"))
    ) {
      return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      opt.name.toLowerCase().includes(q) ||
      opt.badge.toLowerCase().includes(q) ||
      opt.tagline.toLowerCase().includes(q) ||
      opt.actualModel.toLowerCase().includes(q) ||
      opt.statsDetail.toLowerCase().includes(q)
    );
  });

  const championCount = MODEL_OPTIONS.filter((m) => m.category === "champion").length;
  const specializedCount = MODEL_OPTIONS.filter((m) => m.category === "specialized").length;
  const workhorseCount = MODEL_OPTIONS.filter((m) => m.category === "workhorse").length;

  return (
    <div className="relative inline-block text-left min-w-0 shrink max-w-[175px] sm:max-w-[240px]" ref={dropdownRef}>
      {/* Dropdown Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1 rounded-xl border border-slate-300 dark:border-slate-700/60 bg-white/90 dark:bg-slate-900/90 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 transition shadow-sm backdrop-blur-md text-xs font-semibold group w-full min-w-0"
      >
        <div className={`p-1 rounded-md bg-gradient-to-br ${activeOption.accentColor} text-white shadow-xs shrink-0`}>
          <Icon className="w-3.5 h-3.5" />
        </div>
        <div className="flex flex-col text-left min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{activeOption.name}</span>
            <span className="hidden 2xl:inline-block text-[10px] px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 border border-slate-200 dark:border-slate-700 font-mono shrink-0">
              {activeOption.badge}
            </span>
          </div>
        </div>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0 transition-transform duration-200 group-hover:text-slate-900 dark:group-hover:text-slate-200 ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute top-full mt-2 left-0 w-[min(22rem,calc(100vw-1.5rem))] sm:w-96 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-2xl z-50 overflow-hidden backdrop-blur-2xl animate-in fade-in zoom-in-95 duration-150">
          {/* Header & Benchmark Summary */}
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span className="text-[11px] font-bold tracking-wider text-slate-800 dark:text-slate-200 uppercase">
                  Verified Engine Roster ({MODEL_OPTIONS.length} Models)
                </span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 border border-slate-300 dark:border-slate-700 font-mono">
                Server Provider Status
              </span>
            </div>

            {/* Routing capability summary */}
            <div className="text-[10px] text-slate-600 dark:text-slate-400 flex flex-wrap gap-1 leading-snug">
              <span className="text-cyan-700 dark:text-cyan-300 font-semibold">Live Native:</span> Gemini 3 / Flash-Lite Latest &amp; Gemma 4 •
              <span className="text-amber-700 dark:text-amber-300 font-semibold"> External Keys:</span> OpenAI / Anthropic / DeepSeek
            </div>

            {/* Search Input */}
            <div className="relative mt-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search verified models, capabilities..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center gap-1 pt-1 overflow-x-auto text-[10px]">
              <button
                type="button"
                onClick={() => setActiveCategory("all")}
                className={`px-2 py-0.5 rounded-md transition font-medium ${
                  activeCategory === "all"
                    ? "bg-slate-800 dark:bg-slate-700 text-white font-bold"
                    : "bg-slate-200/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                All ({MODEL_OPTIONS.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveCategory("champion")}
                className={`px-2 py-0.5 rounded-md transition font-medium ${
                  activeCategory === "champion"
                    ? "bg-amber-600 text-white font-bold"
                    : "bg-slate-200/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                Frontier ({championCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveCategory("specialized")}
                className={`px-2 py-0.5 rounded-md transition font-medium ${
                  activeCategory === "specialized"
                    ? "bg-emerald-600 text-white font-bold"
                    : "bg-slate-200/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                Open Weights ({specializedCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveCategory("workhorse")}
                className={`px-2 py-0.5 rounded-md transition font-medium ${
                  activeCategory === "workhorse"
                    ? "bg-cyan-600 text-white font-bold"
                    : "bg-slate-200/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                ⚡ Speed ({workhorseCount})
              </button>
            </div>
          </div>

          {/* Model List */}
          <div className="p-1.5 space-y-1 max-h-96 overflow-y-auto">
            {filteredOptions.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No verified models matched &quot;{searchQuery}&quot;
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const OptIcon = opt.icon;
                const isSelected = opt.id === selectedMode;
                const extStatus = isExternalUnconfiguredModel(opt.actualModel, providerAvailability);
                const needsKey = extStatus.isExternal && !extStatus.configured;
                const isRouter = opt.category === "router";
                const catEntry = catalogModels[opt.actualModel];
                const isLiveCatalog = catalogStatus === "LIVE_VERIFIED";
                const geminiStatusLabel = isRouter
                  ? "Multi-Engine"
                  : catEntry?.availabilityVerified
                  ? "Catalog Verified"
                  : isLiveCatalog && !catEntry
                  ? "Not Listed Live"
                  : "Live Gemini";

                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChangeMode(opt.id, opt.actualModel);
                      setIsOpen(false);
                    }}
                    className={`w-full flex items-start gap-2.5 p-2 rounded-xl text-left transition ${
                      isSelected
                        ? "bg-slate-100 dark:bg-slate-800/95 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white shadow-sm ring-1 ring-cyan-500/30"
                        : "hover:bg-slate-100/70 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-transparent"
                    }`}
                  >
                    <div className={`p-1.5 rounded-lg bg-gradient-to-br ${opt.accentColor} text-white mt-0.5 shadow-xs shrink-0`}>
                      <OptIcon className="w-3.5 h-3.5" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{opt.name}</span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0 flex items-center gap-1 ${
                            needsKey || (isLiveCatalog && !isRouter && !extStatus.isExternal && !catEntry)
                              ? "bg-amber-50 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70"
                              : extStatus.isExternal
                              ? "bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70"
                              : "bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800/60"
                          }`}
                        >
                          {needsKey && <KeyRound className="w-2.5 h-2.5" />}
                          {needsKey
                            ? "API Key Req · Opt-In Fallback"
                            : extStatus.isExternal
                            ? "Direct API Connected"
                            : geminiStatusLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                        {opt.tagline}
                      </p>
                      <div className="text-[9px] text-slate-500 font-mono mt-1 flex items-center justify-between gap-2">
                        <span className="truncate">{opt.statsDetail}</span>
                        <span className="text-slate-600 dark:text-slate-400 shrink-0">{opt.badge}</span>
                      </div>
                    </div>

                    {isSelected && (
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 self-center" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Benchmark Attribution & Opt-In Fallback Toggle */}
          <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950/80 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-[10px] text-slate-600 dark:text-slate-400">
            {onToggleAllowFallback && (
              <label className="flex items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                <span>Allow Gemini Persona Fallback for unconfigured labs</span>
                <input
                  type="checkbox"
                  checked={allowFallback}
                  onChange={(e) => onToggleAllowFallback(e.target.checked)}
                  className="w-4 h-4 rounded accent-cyan-500 cursor-pointer"
                />
              </label>
            )}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span>Real routing • Zero silent substitution</span>
              </div>
              <span className="text-cyan-600 dark:text-cyan-400 font-mono font-bold">Gemini Verified</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
