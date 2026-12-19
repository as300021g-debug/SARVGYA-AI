import React, { useState, useEffect } from "react";
import {
  Layers,
  Zap,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Flame,
  Globe,
  Eye,
  EyeOff,
  Trophy,
  Server,
  Columns2,
  MessageSquare,
  Scale,
  KeyRound,
  ExternalLink,
} from "lucide-react";
import { MatrixResponseItem } from "../types";

type CompareMode = "all" | "dual" | "triple";

interface JudgeScoreItem {
  name: string;
  accuracy: number;
  completeness: number;
  clarity: number;
  evidence: number;
  overall: number;
  rationale: string;
}

interface JudgeReport {
  winnerName: string;
  verdictSummary: string;
  scores: JudgeScoreItem[];
  modelUsed?: string;
}

export const MatrixModule: React.FC = () => {
  const [prompt, setPrompt] = useState(
    "Compare quantum computing qubits vs classical bits, explain Shor's algorithm impact on RSA cryptography, and provide a verified Python simulation."
  );
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<MatrixResponseItem[] | null>(null);
  const [totalLatency, setTotalLatency] = useState<number | null>(null);
  const [synthesis, setSynthesis] = useState<string | null>(null);
  const [synthesizing, setSynthesizing] = useState(false);
  const [debateRunning, setDebateRunning] = useState(false);
  const [debateResult, setDebateResult] = useState<string | null>(null);
  const [debateSources, setDebateSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [judgeRunning, setJudgeRunning] = useState(false);
  const [judgeReport, setJudgeReport] = useState<(JudgeReport & { sources?: Array<{ title: string; uri: string }> }) | null>(null);
  const [allowPersonaFallback, setAllowPersonaFallback] = useState(false);
  const [category, setCategory] = useState<
    "all_in_one" | "benchmark_champions" | "frontier" | "gemini_family" | "gpt_family" | "claude_family" | "open_weights"
  >("all_in_one");
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [ecosystemSyncNotice, setEcosystemSyncNotice] = useState<string | null>(null);

  // Comparison & Blind Test Controls
  const [compareMode, setCompareMode] = useState<CompareMode>("all");
  const [blindMode, setBlindMode] = useState(false);
  const [identitiesRevealed, setIdentitiesRevealed] = useState(true);
  const [selectedWinnerIndex, setSelectedWinnerIndex] = useState<number | null>(null);

  // Real Server Provider Availability
  const [providerStatus, setProviderStatus] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    fetch("/api/models/providers")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.providers) setProviderStatus(data.providers);
      })
      .catch(() => {});
  }, []);

  const handleRunMatrix = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!prompt.trim() || loading) return;

    setLoading(true);
    setResults(null);
    setSynthesis(null);
    setDebateResult(null);
    setJudgeReport(null);
    setMatrixError(null);
    setEcosystemSyncNotice(null);
    setSelectedWinnerIndex(null);
    setIdentitiesRevealed(!blindMode);

    try {
      const res = await fetch("/api/orchestrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          category,
          allowPersonaFallback,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}: Failed to execute Multi-Model Matrix`);
      }

      if (data.matrixResponses) {
        setResults(data.matrixResponses);
        setTotalLatency(data.latencyMs ?? null);
        if (data.ecosystemSync) setEcosystemSyncNotice(data.ecosystemSync);
      } else {
        throw new Error("Empty response returned by orchestration service");
      }
    } catch (err: any) {
      setMatrixError(err?.message || "Failed to execute Multi-Model Matrix");
    } finally {
      setLoading(false);
    }
  };

  const handleSynthesize = async () => {
    if (!results || synthesizing) return;
    const valid = results.filter((r) => r.success && r.answer?.trim());
    if (valid.length === 0) {
      setMatrixError("No successful responses available to synthesize. Enable Gemini Persona Fallback or choose Gemini Ensemble.");
      return;
    }
    setSynthesizing(true);
    setMatrixError(null);

    try {
      const combinedAnswers = valid
        .map((r) => `[${r.name} (${r.provider})]:\n${r.answer}`)
        .join("\n\n");
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Synthesize the following AI perspectives into one verified, concise, complete consensus answer:\n\n${combinedAnswers}`,
          model: "gemini-4-hydrogen",
          highThinking: true,
          enableSearch: true,
          allowFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}: Consensus synthesis failed`);
      }
      if (data.reply) {
        setSynthesis(data.reply);
      } else {
        throw new Error("Consensus synthesis returned no content");
      }
    } catch (err: any) {
      setMatrixError(err?.message || "Consensus synthesis failed");
    } finally {
      setSynthesizing(false);
    }
  };

  const handleRunDebate = async () => {
    if (!results || debateRunning) return;
    const valid = results.filter((r) => r.success && r.answer?.trim());
    if (valid.length < 2) {
      setMatrixError("At least 2 successful model outputs are required to run an AI Debate.");
      return;
    }
    setDebateRunning(true);
    setMatrixError(null);
    setDebateSources([]);
    try {
      const res = await fetch("/api/matrix/debate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.trim(), responses: valid }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.debateMarkdown) {
        throw new Error(data.error || `HTTP ${res.status}: AI Debate failed`);
      }
      setDebateResult(data.debateMarkdown);
      setDebateSources(Array.isArray(data.sources) ? data.sources : []);
    } catch (err: any) {
      setMatrixError(err?.message || "AI Debate failed");
    } finally {
      setDebateRunning(false);
    }
  };

  const handleRunJudge = async () => {
    if (!results || judgeRunning) return;
    const valid = results.filter((r) => r.success && r.answer?.trim());
    if (valid.length === 0) {
      setMatrixError("At least 1 successful model output is required to run Model Judge.");
      return;
    }
    setJudgeRunning(true);
    setMatrixError(null);
    try {
      const res = await fetch("/api/matrix/judge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.trim(), responses: valid }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(data.scores)) {
        throw new Error(data.error || `HTTP ${res.status}: Model Judge failed`);
      }
      setJudgeReport({
        winnerName: data.winnerName,
        verdictSummary: data.verdictSummary,
        scores: data.scores,
        modelUsed: data.modelUsed,
        sources: Array.isArray(data.sources) ? data.sources : [],
      });
    } catch (err: any) {
      setMatrixError(err?.message || "Model Judge failed");
    } finally {
      setJudgeRunning(false);
    }
  };

  const toggleBlindMode = () => {
    const next = !blindMode;
    setBlindMode(next);
    setIdentitiesRevealed(!next);
    setSelectedWinnerIndex(null);
  };

  const visibleResults = results
    ? compareMode === "dual"
      ? results.slice(0, 2)
      : compareMode === "triple"
      ? results.slice(0, 3)
      : results
    : null;

  const blindLabels = ["Responder A", "Responder B", "Responder C", "Responder D", "Responder E", "Responder F", "Responder G"];

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="p-1.5 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
              <Layers className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Multi-Model Comparison Matrix
            </h1>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Execute a single prompt across parallel models, inspect measured response latency and execution providers, or test blindly before revealing identities.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Compare Mode */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5 text-xs">
            {(
              [
                { id: "all", label: "All Active" },
                { id: "dual", label: "Dual (2)" },
                { id: "triple", label: "Triple (3)" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setCompareMode(mode.id)}
                className={`px-2.5 py-1 rounded-md font-semibold whitespace-nowrap transition ${
                  compareMode === mode.id
                    ? "bg-cyan-600 text-white"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {/* Blind Test Toggle */}
          <button
            type="button"
            onClick={toggleBlindMode}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition ${
              blindMode
                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            {blindMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{blindMode ? "Blind Mode On" : "Blind Test Mode"}</span>
          </button>

          {totalLatency !== null && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs tabular-nums">
              <Clock className="w-3.5 h-3.5 text-cyan-500" />
              <span className="text-slate-500 dark:text-slate-400">Parallel Wall Time:</span>
              <span className="font-bold text-cyan-600 dark:text-cyan-300">{totalLatency}ms</span>
            </div>
          )}
        </div>
      </div>

      {/* Live Server Provider Transparency Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
            <Server className="w-4 h-4 text-cyan-500" />
            <span>Configured Server Execution Providers</span>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Unconfigured external labs display API Key Required by default unless you opt in to Gemini Persona Fallback below.
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          {[
            { key: "gemini", label: "Google Gemini" },
            { key: "astra", label: "OpenAI (GPT Series)" },
            { key: "claude", label: "Anthropic Claude" },
            { key: "deepseek", label: "DeepSeek AI" },
          ].map(({ key, label }) => {
            const p = providerStatus?.[key];
            const configured = Boolean(p?.isConfigured);
            return (
              <div
                key={key}
                className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800"
              >
                <span className="font-semibold text-slate-800 dark:text-slate-200">{label}</span>
                <span
                  className={`text-[11px] font-mono font-semibold ${
                    configured ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {providerStatus ? (configured ? "Configured" : "API Key Required") : "Checking..."}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Category Selector Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setCategory("all_in_one")}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
            category === "all_in_one"
              ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-200 border border-cyan-500/40"
              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200"
          }`}
        >
          <Zap className="w-3.5 h-3.5 text-cyan-500" />
          <span>Gemini Ensemble (4 Hydrogen • 3.1 Pro • 3.5 Flash-Lite • 3 Flash Preview)</span>
        </button>

        <button
          type="button"
          onClick={() => setCategory("benchmark_champions")}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
            category === "benchmark_champions"
              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40"
              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200"
          }`}
        >
          <Columns2 className="w-3.5 h-3.5 text-amber-500" />
          <span>Cross-Provider Frontier Council</span>
        </button>

        <button
          type="button"
          onClick={() => setCategory("gemini_family")}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
            category === "gemini_family"
              ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/40"
              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200"
          }`}
        >
          <Flame className="w-3.5 h-3.5 text-sky-500" />
          <span>Gemini Ecosystem</span>
        </button>

        <button
          type="button"
          onClick={() => setCategory("gpt_family")}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
            category === "gpt_family"
              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40"
              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
          <span>OpenAI Series</span>
        </button>

        <button
          type="button"
          onClick={() => setCategory("claude_family")}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
            category === "claude_family"
              ? "bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/40"
              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200"
          }`}
        >
          <Layers className="w-3.5 h-3.5 text-purple-500" />
          <span>Anthropic Claude Series</span>
        </button>

        <button
          type="button"
          onClick={() => setCategory("open_weights")}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
            category === "open_weights"
              ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40"
              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200"
          }`}
        >
          <Globe className="w-3.5 h-3.5 text-indigo-500" />
          <span>Open-Weights Personas</span>
        </button>
      </div>

      {/* Input query form */}
      <form onSubmit={handleRunMatrix} className="space-y-3">
        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Enter a prompt to test across multiple models simultaneously..."
          className="w-full px-4 py-3 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>
                {ecosystemSyncNotice ||
                  "Each card reports measured execution latency and actual provider status."}
              </span>
            </div>

            <label className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer text-[11px] font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={allowPersonaFallback}
                onChange={(e) => setAllowPersonaFallback(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-amber-500"
              />
              <span>Allow Gemini Persona Fallback (Unconfigured Labs)</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white font-semibold text-xs disabled:opacity-50 flex items-center gap-2 whitespace-nowrap transition-all shadow-sm"
          >
            {loading ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Executing Parallel Matrix...
              </>
            ) : (
              <>
                <Zap className="w-3.5 h-3.5" />
                Execute Multi-Model Matrix
              </>
            )}
          </button>
        </div>

        {matrixError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
              <span>{matrixError}</span>
            </div>
            <button
              type="button"
              onClick={() => setMatrixError(null)}
              className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-xs font-semibold"
            >
              Dismiss
            </button>
          </div>
        )}
      </form>

      {/* Session Comparison Summary & Blind Reveal / Consensus Controls */}
      {visibleResults && visibleResults.length > 0 && (
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                Showing {visibleResults.length} of {results?.length} Model Responses
              </span>{" "}
              {blindMode && !identitiesRevealed && "— Model names hidden for blind evaluation."}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {blindMode && (
                <button
                  type="button"
                  onClick={() => setIdentitiesRevealed((prev) => !prev)}
                  className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap"
                >
                  {identitiesRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {identitiesRevealed ? "Hide Identities" : "Reveal Model Identities"}
                </button>
              )}

              <button
                type="button"
                onClick={handleSynthesize}
                disabled={synthesizing}
                className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {synthesizing ? "Synthesizing..." : "Synthesize Consensus"}
              </button>

              <button
                type="button"
                onClick={handleRunDebate}
                disabled={debateRunning}
                className="px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                {debateRunning ? "Running Debate..." : "Run AI Debate"}
              </button>

              <button
                type="button"
                onClick={handleRunJudge}
                disabled={judgeRunning}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Scale className="w-3.5 h-3.5" />
                {judgeRunning ? "Judging..." : "Run Model Judge"}
              </button>
            </div>
          </div>

          {/* Measured Latency & Output Length Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-1.5 pr-3 font-semibold">Responder</th>
                  <th className="py-1.5 pr-3 font-semibold">Execution Path</th>
                  <th className="py-1.5 pr-3 font-semibold">Measured Latency</th>
                  <th className="py-1.5 pr-3 font-semibold">Output Chars</th>
                  <th className="py-1.5 font-semibold">Choice</th>
                </tr>
              </thead>
              <tbody>
                {visibleResults.map((item, i) => {
                  const displayName =
                    blindMode && !identitiesRevealed ? blindLabels[i] || `Responder ${i + 1}` : item.name;
                  return (
                    <tr key={item.slug + i} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-1.5 pr-3 font-semibold text-slate-800 dark:text-slate-200">{displayName}</td>
                      <td className="py-1.5 pr-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {blindMode && !identitiesRevealed
                          ? "Hidden until reveal"
                          : item.connectionState === "API_KEY_REQUIRED"
                          ? "API Key Required"
                          : item.emulatedViaGemini
                          ? "Gemini Persona Fallback"
                          : item.executedModel || item.actualProvider || "Direct"}
                      </td>
                      <td className="py-1.5 pr-3 font-mono text-cyan-600 dark:text-cyan-300">{item.latencyMs}ms</td>
                      <td className="py-1.5 pr-3 font-mono text-slate-600 dark:text-slate-300">
                        {item.answer?.length || 0}
                      </td>
                      <td className="py-1.5">
                        {selectedWinnerIndex === i ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                            <Trophy className="w-3 h-3" /> Selected
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedWinnerIndex(i);
                              if (blindMode) setIdentitiesRevealed(true);
                            }}
                            className="text-cyan-600 dark:text-cyan-400 hover:underline font-semibold"
                          >
                            Pick Winner
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {synthesis && (
        <div className="p-5 rounded-2xl bg-indigo-50/70 dark:bg-gradient-to-br dark:from-indigo-950/40 dark:via-slate-900 dark:to-slate-900 border border-indigo-200 dark:border-indigo-500/30 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider">
            <Sparkles className="w-4 h-4" />
            Consensus Synthesis
          </div>
          <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
            {synthesis}
          </div>
        </div>
      )}

      {debateResult && (
        <div className="p-5 rounded-2xl bg-cyan-50/60 dark:bg-gradient-to-br dark:from-cyan-950/35 dark:via-slate-900 dark:to-slate-900 border border-cyan-200 dark:border-cyan-500/30 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-cyan-700 dark:text-cyan-300 uppercase tracking-wider">
            <MessageSquare className="w-4 h-4" />
            Cross-Model Roundtable Debate
          </div>
          <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
            {debateResult}
          </div>
          {debateSources.length > 0 && (
            <div className="pt-2 border-t border-cyan-200 dark:border-cyan-800/50 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-cyan-700 dark:text-cyan-300">Verified Sources:</span>
              {debateSources.map((s, idx) => (
                <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1">
                  {s.title} <ExternalLink className="w-2.5 h-2.5" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {judgeReport && (
        <div className="p-5 rounded-2xl bg-emerald-50/60 dark:bg-gradient-to-br dark:from-emerald-950/35 dark:via-slate-900 dark:to-slate-900 border border-emerald-200 dark:border-emerald-500/30 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">
              <Scale className="w-4 h-4" />
              Automated Rubric Judge Verdict
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold">
              Winner: {judgeReport.winnerName}
            </span>
          </div>
          {judgeReport.verdictSummary && (
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {judgeReport.verdictSummary}
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-emerald-200 dark:border-emerald-800/60 text-slate-600 dark:text-slate-400">
                  <th className="py-1.5 pr-3 font-semibold">Model</th>
                  <th className="py-1.5 pr-3 font-semibold">Accuracy</th>
                  <th className="py-1.5 pr-3 font-semibold">Completeness</th>
                  <th className="py-1.5 pr-3 font-semibold">Clarity</th>
                  <th className="py-1.5 pr-3 font-semibold">Evidence</th>
                  <th className="py-1.5 pr-3 font-semibold">Overall</th>
                  <th className="py-1.5 font-semibold">Rationale</th>
                </tr>
              </thead>
              <tbody>
                {judgeReport.scores.map((row, idx) => (
                  <tr key={row.name + idx} className="border-b border-emerald-100/70 dark:border-slate-800/70">
                    <td className="py-2 pr-3 font-bold text-slate-900 dark:text-slate-100">{row.name}</td>
                    <td className="py-2 pr-3 font-mono">{row.accuracy}/10</td>
                    <td className="py-2 pr-3 font-mono">{row.completeness}/10</td>
                    <td className="py-2 pr-3 font-mono">{row.clarity}/10</td>
                    <td className="py-2 pr-3 font-mono">{row.evidence}/10</td>
                    <td className="py-2 pr-3 font-mono font-bold text-emerald-700 dark:text-emerald-300">
                      {row.overall}
                    </td>
                    <td className="py-2 text-slate-600 dark:text-slate-300">{row.rationale}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {judgeReport.sources && judgeReport.sources.length > 0 && (
            <div className="pt-2 border-t border-emerald-200 dark:border-emerald-800/50 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">Verified Sources:</span>
              {judgeReport.sources.map((s, idx) => (
                <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1">
                  {s.title} <ExternalLink className="w-2.5 h-2.5" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Side-by-Side Response Cards */}
      {visibleResults && (
        <div
          className={`grid grid-cols-1 ${
            compareMode === "triple" ? "lg:grid-cols-3" : "md:grid-cols-2"
          } gap-4`}
        >
          {visibleResults.map((item, index) => {
            const hideIdentity = blindMode && !identitiesRevealed;
            const isWinner = selectedWinnerIndex === index;

            return (
              <div
                key={index}
                className={`flex flex-col bg-white dark:bg-slate-900/90 rounded-2xl border p-4 space-y-3 shadow-sm ${
                  isWinner
                    ? "border-emerald-500 ring-1 ring-emerald-500/30"
                    : "border-slate-200 dark:border-slate-800"
                }`}
              >
                {/* Card Header */}
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold border bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 shrink-0">
                      {hideIdentity ? "BLIND" : item.provider}
                    </span>
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {hideIdentity ? blindLabels[index] || `Responder ${index + 1}` : item.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs shrink-0 tabular-nums">
                    <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400 text-[11px]">
                      <Clock className="w-3 h-3 text-cyan-500" />
                      {item.latencyMs}ms
                    </span>
                    {item.success ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    )}
                  </div>
                </div>

                {/* Execution Transparency */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono">
                  <span className="truncate">
                    {hideIdentity
                      ? "Identity hidden during blind comparison"
                      : item.executedModel
                      ? `Engine: ${item.executedModel}`
                      : `Slug: ${item.slug}`}
                  </span>
                  {!hideIdentity && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border inline-flex items-center gap-1 ${
                        item.connectionState === "API_KEY_REQUIRED"
                          ? "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30"
                          : item.emulatedViaGemini
                          ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                          : item.connectionState === "TIMED_OUT_FALLBACK"
                          ? "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30"
                          : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                      }`}
                    >
                      {item.connectionState === "API_KEY_REQUIRED" && <KeyRound className="w-2.5 h-2.5" />}
                      {item.connectionState === "API_KEY_REQUIRED"
                        ? "API Key Required"
                        : item.emulatedViaGemini
                        ? "Gemini Persona Fallback"
                        : item.connectionState === "TIMED_OUT_FALLBACK"
                        ? "Timeout Fallback"
                        : item.actualProvider === "openai"
                        ? "Direct OpenAI API"
                        : item.actualProvider === "anthropic"
                        ? "Direct Anthropic API"
                        : item.actualProvider === "deepseek"
                        ? "Direct DeepSeek API"
                        : "Live Gemini Engine"}
                    </span>
                  )}
                </div>

                {/* Answer Content */}
                <div className="flex-1 text-xs text-slate-800 dark:text-slate-200 leading-relaxed overflow-y-auto max-h-96 whitespace-pre-wrap pr-1">
                  {item.answer}
                </div>

                {/* Winner Pick Footer */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedWinnerIndex(index);
                      if (blindMode) setIdentitiesRevealed(true);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition ${
                      isWinner
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    <Trophy className="w-3 h-3" />
                    {isWinner ? "Preferred Output" : "Pick Winner"}
                  </button>

                  {item.sources && item.sources.length > 0 && !hideIdentity && (
                    <div className="text-[11px] truncate">
                      <span className="text-cyan-600 dark:text-cyan-400 font-semibold">Sources: </span>
                      {item.sources.slice(0, 2).map((s, i) => (
                        <a
                          key={i}
                          href={s.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="text-slate-500 dark:text-slate-400 hover:text-cyan-600 dark:hover:text-cyan-300 underline mr-2"
                        >
                          {s.title}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
