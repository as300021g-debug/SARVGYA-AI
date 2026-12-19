import React, { useState, useEffect } from "react";
import {
  X,
  Sliders,
  Cpu,
  Sparkles,
  Search,
  Brain,
  Download,
  Upload,
  Check,
  Shield,
  Layers,
  Zap,
  Code,
  Eye,
  FileText,
  RefreshCw,
  BarChart3,
  Trash2,
} from "lucide-react";
import { ModelParameters, CompanionProfileType } from "../types";
import {
  getApiUsageSummary,
  clearApiUsageTelemetry,
  ApiUsageSummary,
} from "../lib/usageTracker";
import {
  HYPERPARAMETER_LIMITS,
  SYSTEM_INSTRUCTION_PRESETS,
  clampMaxOutputTokens,
  clampTemperature,
  clampTopP,
} from "../lib/workspacePresets";

export type IntelligenceMode =
  | "auto"
  | "quick"
  | "reasoning"
  | "research"
  | "creative"
  | "coding"
  | "vision"
  | "long_doc"
  | "council";

interface ModelConfigDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  params: ModelParameters;
  onUpdateParams: (params: Partial<ModelParameters>) => void;
  onExportBackup: () => void;
  onImportBackup: (e: React.ChangeEvent<HTMLInputElement>) => void;
  activeMode?: IntelligenceMode;
  onSelectMode?: (mode: IntelligenceMode) => void;
}

export const ModelConfigDrawer: React.FC<ModelConfigDrawerProps> = ({
  isOpen,
  onClose,
  params,
  onUpdateParams,
  onExportBackup,
  onImportBackup,
  activeMode = "auto",
  onSelectMode,
}) => {
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { success: boolean; latencyMs?: number; message?: string }>>({});
  const [providerStatuses, setProviderStatuses] = useState<Record<string, any>>({});
  const [usageSummary, setUsageSummary] = useState<ApiUsageSummary>(() => getApiUsageSummary());

  useEffect(() => {
    const syncUsage = () => setUsageSummary(getApiUsageSummary());
    window.addEventListener("sarvagya:usage-updated", syncUsage);
    return () => window.removeEventListener("sarvagya:usage-updated", syncUsage);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setUsageSummary(getApiUsageSummary());
      fetch("/api/models/providers")
        .then((res) => res.json())
        .then((data) => {
          if (data.providers) {
            setProviderStatuses(data.providers);
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTestConnection = async (provider: string) => {
    setTestingProvider(provider);
    try {
      const res = await fetch("/api/models/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      const data = await res.json();
      setTestResults((prev) => ({
        ...prev,
        [provider]: {
          success: data.success,
          latencyMs: data.latencyMs,
          message: data.sampleResponse || data.message || (data.success ? "Connected successfully" : "Connection failed"),
        },
      }));
    } catch (err: any) {
      setTestResults((prev) => ({
        ...prev,
        [provider]: { success: false, message: err.message || "Network error" },
      }));
    } finally {
      setTestingProvider(null);
    }
  };

  const intelligenceModes: Array<{
    id: IntelligenceMode;
    title: string;
    description: string;
    provider: string;
    badge: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "auto",
      title: "Auto Select",
      description: "SARVAGYA Central Brain routes dynamically based on complexity & tools",
      provider: "Intelligent Router",
      badge: "Adaptive",
      icon: <Brain className="w-4 h-4 text-cyan-400" />,
    },
    {
      id: "quick",
      title: "Fast Response",
      description: "Sub-second, low-latency execution for everyday questions",
      provider: "Gemini 4 Hydrogen / 3.5 Flash-Lite",
      badge: "Instant",
      icon: <Zap className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />,
    },
    {
      id: "reasoning",
      title: "Advanced Reasoning",
      description: "Deep test-time compute, mathematical proofs, and chain-of-thought",
      provider: "Gemini 4 Carbon / 3.1 Pro / Claude",
      badge: "Deep Think",
      icon: <Cpu className="w-4 h-4 text-purple-500 dark:text-purple-400" />,
    },
    {
      id: "research",
      title: "Deep Research",
      description: "Live multi-source web crawl with verified links and fact checks",
      provider: "Google Search Grounded",
      badge: "Empirical",
      icon: <Search className="w-4 h-4 text-sky-400" />,
    },
    {
      id: "coding",
      title: "Coding Intelligence",
      description: "Full-stack code generation, refactoring, and automated testing",
      provider: "OpenAI GPT-4o / Claude / Gemini",
      badge: "Executable",
      icon: <Code className="w-4 h-4 text-amber-400" />,
    },
    {
      id: "vision",
      title: "Vision Intelligence",
      description: "Diagram, screenshot, formula, and document image comprehension",
      provider: "Native Multimodal Gemini",
      badge: "Visual",
      icon: <Eye className="w-4 h-4 text-pink-400" />,
    },
    {
      id: "long_doc",
      title: "Long-Document Analysis",
      description: "Comprehensive parsing of massive PDFs, research papers & codebases",
      provider: "Claude / Gemini 1M+ Context",
      badge: "Massive Context",
      icon: <FileText className="w-4 h-4 text-indigo-400" />,
    },
    {
      id: "creative",
      title: "Creative Intelligence",
      description: "Literary writing, world-building, and media generation prompts",
      provider: "Creative Media Studio",
      badge: "Aesthetic",
      icon: <Sparkles className="w-4 h-4 text-rose-400" />,
    },
    {
      id: "council",
      title: "Multi-Model Council",
      description: "Parallel cross-examination across Gemini, OpenAI & Claude with consensus verdict",
      provider: "Tri-Model Council",
      badge: "Consensus",
      icon: <Layers className="w-4 h-4 text-emerald-400" />,
    },
  ];

  const personas: Array<{ id: CompanionProfileType; label: string; desc: string }> = [
    {
      id: "MENTOR",
      label: "Mentor Persona",
      desc: "Patient, step-by-step guidance, educational explanations, Socratic inquiry",
    },
    {
      id: "CREATOR",
      label: "Creator Persona",
      desc: "Imaginative writing, visual aesthetic prompts, storyboards, lateral thinking",
    },
    {
      id: "ANALYST",
      label: "Analyst Persona",
      desc: "Quantitative data, rigorous citations, systematic logic, risk factors",
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-lg h-full bg-white dark:bg-slate-950 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl p-6 overflow-y-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30">
              <Sliders className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">SARVAGYA Central Brain &amp; Engine Config</h2>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Multi-Model Routing &amp; Provider Management</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close configuration drawer"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Active Model Selector & Live Telemetry */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <label htmlFor="drawer-active-model" className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400" />
              Active Primary Model
            </label>
            <span className="text-[10px] text-cyan-600 dark:text-cyan-400 font-mono">{params.model}</span>
          </div>
          <select
            id="drawer-active-model"
            value={params.model}
            onChange={(e) => onUpdateParams({ model: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 font-medium focus:outline-none focus:border-cyan-500"
          >
            <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Frontier Default)</option>
            <option value="gemini-4-neon">Gemini 4 Neon (STEM &amp; Code)</option>
            <option value="gemini-4-carbon">Gemini 4 Carbon (Deep Reasoning)</option>
            <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash-Lite (Fast)</option>
            <option value="gemini-flash-lite-latest">Gemini Flash-Lite Latest (Ultra Fast)</option>
            <option value="gemini-3-flash-preview">Gemini 3 Flash Preview (Balanced Live)</option>
            <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite (Fast Workhorse)</option>
            <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro Preview (Deep Reasoning)</option>
          </select>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                Live Session Usage &amp; Telemetry
              </span>
              {usageSummary.totalRequests > 0 && (
                <button
                  type="button"
                  onClick={() => clearApiUsageTelemetry()}
                  className="text-rose-500 dark:text-rose-400 hover:text-rose-600 dark:hover:text-rose-300 flex items-center gap-1 text-[10px]"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums">
              <div className="p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500">Requests</div>
                <div className="font-mono font-bold text-slate-900 dark:text-slate-100">{usageSummary.totalRequests}</div>
              </div>
              <div className="p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500">Avg Latency</div>
                <div className="font-mono font-bold text-cyan-600 dark:text-cyan-300">{usageSummary.avgLatencyMs}ms</div>
              </div>
              <div className="p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500">Est. Tokens</div>
                <div className="font-mono font-bold text-emerald-600 dark:text-emerald-300">{usageSummary.totalEstimatedTokens}</div>
              </div>
            </div>
            {Object.keys(usageSummary.modelCounts).length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {Object.entries(usageSummary.modelCounts).map(([m, count]) => (
                  <span key={m} className="text-[10px] font-mono px-2 py-0.5 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                    {m}: {count}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 1. Intelligence Mode Presets */}
        <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Brain className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400" />
              Intelligence Mode Presets
            </label>
            <span className="text-[10px] text-cyan-600 dark:text-cyan-400 font-mono">9 Modes</span>
          </div>
          <div className="grid grid-cols-1 gap-2 max-h-72 overflow-y-auto pr-1">
            {intelligenceModes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMode && onSelectMode(m.id)}
                className={`w-full text-left p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                  activeMode === m.id
                    ? "bg-cyan-500/10 dark:bg-cyan-950/40 border-cyan-500/80 text-cyan-900 dark:text-cyan-100 shadow-md ring-1 ring-cyan-500/40"
                    : "bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700 text-slate-600 dark:text-slate-400"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-200">
                    {m.icon}
                    <span>{m.title}</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-white dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 border border-slate-200 dark:border-slate-700 font-mono">
                    {m.badge}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 pl-6">{m.description}</p>
                <div className="mt-1 pl-6 text-[10px] text-slate-500 font-mono">Engine: {m.provider}</div>
              </button>
            ))}
          </div>
        </div>

        {/* 2. Server-Managed Engine Diagnostics */}
        <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
              Server Engine Diagnostics &amp; Routing
            </label>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono">Server-Side Only</span>
          </div>

          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
            All AI models execute securely on the SARVAGYA server. Unconfigured external providers report API Key Required unless you explicitly enable Gemini Persona Fallback.
          </p>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 cursor-pointer">
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-200">Allow Gemini Persona Fallback</div>
              <div className="text-[10px] text-slate-600 dark:text-slate-400">
                When off (strict), unconfigured OpenAI/Anthropic models return an explicit API Key Required notice instead of substituting Gemini.
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(params.allowPersonaFallback)}
              onChange={(e) => onUpdateParams({ allowPersonaFallback: e.target.checked })}
              className="w-4 h-4 accent-cyan-400 shrink-0"
            />
          </label>

          {/* Google Gemini Card */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-200">Google Gemini Frontier</span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`text-[10px] px-2 py-0.5 rounded border ${
                    providerStatuses.gemini?.isConfigured
                      ? "bg-emerald-500/15 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 dark:border-emerald-800"
                      : "bg-amber-500/15 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-500/30 dark:border-amber-800"
                  }`}
                >
                  {Object.keys(providerStatuses).length === 0
                    ? "Checking..."
                    : providerStatuses.gemini?.isConfigured
                    ? "Configured"
                    : "API Key Required"}
                </span>
                <button
                  onClick={() => handleTestConnection("gemini")}
                  disabled={testingProvider === "gemini"}
                  className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs text-slate-800 dark:text-slate-200 transition"
                >
                  {testingProvider === "gemini" ? <RefreshCw className="w-3 h-3 animate-spin" /> : "Test"}
                </button>
              </div>
            </div>
            <p className="text-[10px] text-slate-600 dark:text-slate-400">
              Primary built-in provider (Gemini 4 Hydrogen, 3.5 Flash-Lite, 3 Flash Preview &amp; 3.1 Pro Preview) with live Google Search Grounding.
            </p>
            {testResults.gemini && (
              <p className={`text-[10px] ${testResults.gemini.success ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
                {testResults.gemini.message} ({testResults.gemini.latencyMs}ms)
              </p>
            )}
          </div>

          {/* OpenAI Astra Route Card */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className={`w-3.5 h-3.5 ${providerStatuses.astra?.isConfigured ? "text-emerald-500 dark:text-emerald-400" : "text-cyan-500 dark:text-cyan-400"}`} />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-200">Astra Reasoning Route</span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] px-2 py-0.5 rounded border ${providerStatuses.astra?.isConfigured ? "bg-emerald-500/15 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 dark:border-emerald-800" : "bg-amber-500/15 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-500/30 dark:border-amber-800"}`}>
                  {providerStatuses.astra?.isConfigured ? "Connected" : "API Key Required"}
                </span>
                <button
                  onClick={() => handleTestConnection("astra")}
                  disabled={testingProvider === "astra"}
                  className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs text-slate-800 dark:text-slate-200 transition"
                >
                  {testingProvider === "astra" ? <RefreshCw className="w-3 h-3 animate-spin" /> : "Test"}
                </button>
              </div>
            </div>
            {testResults.astra && (
              <p className={`text-[10px] ${testResults.astra.success ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
                {testResults.astra.message}
              </p>
            )}
          </div>

          {/* Claude Route Card */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className={`w-3.5 h-3.5 ${providerStatuses.claude?.isConfigured ? "text-emerald-500 dark:text-emerald-400" : "text-cyan-500 dark:text-cyan-400"}`} />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-200">Claude Synthesis Route</span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] px-2 py-0.5 rounded border ${providerStatuses.claude?.isConfigured ? "bg-emerald-500/15 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 dark:border-emerald-800" : "bg-amber-500/15 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-500/30 dark:border-amber-800"}`}>
                  {providerStatuses.claude?.isConfigured ? "Connected" : "API Key Required"}
                </span>
                <button
                  onClick={() => handleTestConnection("claude")}
                  disabled={testingProvider === "claude"}
                  className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs text-slate-800 dark:text-slate-200 transition"
                >
                  {testingProvider === "claude" ? <RefreshCw className="w-3 h-3 animate-spin" /> : "Test"}
                </button>
              </div>
            </div>
            {testResults.claude && (
              <p className={`text-[10px] ${testResults.claude.success ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
                {testResults.claude.message}
              </p>
            )}
          </div>
        </div>

        {/* 3. AI Companion Persona */}
        <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
            AI Companion Persona
          </label>
          <div className="grid grid-cols-1 gap-2">
            {personas.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onUpdateParams({ activePersona: p.id })}
                className={`w-full text-left p-2.5 rounded-lg border text-xs cursor-pointer transition ${
                  params.activePersona === p.id
                    ? "bg-indigo-500/10 dark:bg-indigo-950/40 border-indigo-500/60 text-indigo-900 dark:text-indigo-200"
                    : "bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700 text-slate-600 dark:text-slate-400"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-slate-200">{p.label}</span>
                  {params.activePersona === p.id && (
                    <Check className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">{p.desc}</p>
              </button>
            ))}
          </div>
        </div>

        {/* 4. Fine-Tuning Sliders */}
        <div className="space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
            Hyperparameters
          </label>

          {/* Temperature (0.0 - 2.0) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="drawer-temp-slider" className="text-slate-600 dark:text-slate-400">
                Temperature (0.0 – 2.0)
              </label>
              <span className="font-mono text-cyan-600 dark:text-cyan-300">{params.temperature}</span>
            </div>
            <input
              id="drawer-temp-slider"
              type="range"
              min={HYPERPARAMETER_LIMITS.temperature.min}
              max={HYPERPARAMETER_LIMITS.temperature.max}
              step="0.05"
              value={params.temperature}
              onChange={(e) => onUpdateParams({ temperature: clampTemperature(e.target.value) })}
              className="w-full accent-cyan-400 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-lg cursor-pointer"
            />
          </div>

          {/* Top-P (0.05 - 1.0) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="drawer-topp-slider" className="text-slate-600 dark:text-slate-400">
                Top-P (0.05 – 1.0)
              </label>
              <span className="font-mono text-cyan-600 dark:text-cyan-300">{params.topP}</span>
            </div>
            <input
              id="drawer-topp-slider"
              type="range"
              min={HYPERPARAMETER_LIMITS.topP.min}
              max={HYPERPARAMETER_LIMITS.topP.max}
              step="0.05"
              value={params.topP}
              onChange={(e) => onUpdateParams({ topP: clampTopP(e.target.value) })}
              className="w-full accent-cyan-400 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-lg cursor-pointer"
            />
          </div>

          {/* Max Output Tokens (256 - 32768) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="drawer-maxtokens-slider" className="text-slate-600 dark:text-slate-400">
                Max Output Tokens
              </label>
              <span className="font-mono text-cyan-600 dark:text-cyan-300">
                {params.maxOutputTokens ?? HYPERPARAMETER_LIMITS.maxOutputTokens.default}
              </span>
            </div>
            <input
              id="drawer-maxtokens-slider"
              type="range"
              min={HYPERPARAMETER_LIMITS.maxOutputTokens.min}
              max={HYPERPARAMETER_LIMITS.maxOutputTokens.max}
              step="256"
              value={params.maxOutputTokens ?? HYPERPARAMETER_LIMITS.maxOutputTokens.default}
              onChange={(e) => onUpdateParams({ maxOutputTokens: clampMaxOutputTokens(e.target.value) })}
              className="w-full accent-cyan-400 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-lg cursor-pointer"
            />
          </div>
        </div>

        {/* 5. Custom System Instructions + One-Click Presets */}
        <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <label htmlFor="drawer-system-instruction" className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
              Custom System Instructions
            </label>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">One-Click Presets</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SYSTEM_INSTRUCTION_PRESETS.map((preset) => {
              const isSelected = params.systemInstruction.trim() === preset.instruction.trim();
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onUpdateParams({ systemInstruction: preset.instruction })}
                  title={preset.shortDesc}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                    isSelected
                      ? "bg-cyan-500/20 text-cyan-800 dark:text-cyan-200 border-cyan-500/60"
                      : "bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 hover:text-slate-950 dark:hover:text-white"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <textarea
            id="drawer-system-instruction"
            value={params.systemInstruction}
            onChange={(e) => onUpdateParams({ systemInstruction: e.target.value })}
            rows={4}
            className="w-full p-2.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-cyan-500/60 resize-none font-mono"
            placeholder="e.g. Always format mathematical formulas with LaTeX and code in clean TypeScript..."
          />
        </div>

        {/* 6. Full Data Backup (JSON Export / Import) */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
            Workspace Persistence &amp; Backup
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onExportBackup}
              className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 font-semibold flex items-center justify-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400" />
              Export JSON Backup
            </button>
            <label className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
              Import JSON Backup
              <input type="file" accept=".json" onChange={onImportBackup} className="hidden" />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
