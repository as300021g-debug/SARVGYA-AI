import React, { useMemo, useState } from "react";
import {
  Brain,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  Scale,
  Search,
  Sparkles,
} from "lucide-react";
import {
  AI_EVOLUTION_STAGES,
  type AIEvolutionStageId,
  FRONTIER_LAB_CONTENDERS,
  evaluateSingletonScenario,
} from "../../lib/frontierScenarioMath.ts";
import { SimpleMarkdownBlock } from "../SimpleMarkdownBlock";

interface LiveBenchmarkSource {
  title: string;
  url: string;
  snippet?: string;
}

interface FrontierAIObservatoryProps {
  liveGeminiModelCount?: number;
  latestFrontierModelId?: string | null;
}

export const FrontierAIObservatory: React.FC<FrontierAIObservatoryProps> = ({
  liveGeminiModelCount = 0,
  latestFrontierModelId = null,
}) => {
  const [selectedStageId, setSelectedStageId] = useState<AIEvolutionStageId>("ani");
  const [openWeightDiffusion, setOpenWeightDiffusion] = useState(72);
  const [computeConcentration, setComputeConcentration] = useState(52);
  const [recursiveSpeed, setRecursiveSpeed] = useState(40);

  const [benchLoading, setBenchLoading] = useState(false);
  const [benchError, setBenchError] = useState<string | null>(null);
  const [benchSummary, setBenchSummary] = useState<string | null>(null);
  const [benchSources, setBenchSources] = useState<LiveBenchmarkSource[]>([]);
  const [benchFetchedAt, setBenchFetchedAt] = useState<string | null>(null);

  const activeStage = useMemo(
    () => AI_EVOLUTION_STAGES.find((s) => s.id === selectedStageId) ?? AI_EVOLUTION_STAGES[0],
    [selectedStageId]
  );

  const scenario = useMemo(
    () =>
      evaluateSingletonScenario({
        openWeightDiffusion,
        computeConcentration,
        recursiveSpeed,
      }),
    [openWeightDiffusion, computeConcentration, recursiveSpeed]
  );

  const fetchLiveBenchmarks = async () => {
    setBenchLoading(true);
    setBenchError(null);
    try {
      const res = await fetch("/api/web/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: "top AI model benchmark leaderboards latest frontier releases today",
        }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} fetching live benchmark leaders`);
      }
      const data = await res.json();
      setBenchSummary(typeof data?.summary === "string" ? data.summary : null);
      const rawResults = Array.isArray(data?.results) ? data.results : [];
      const cleanedSources: LiveBenchmarkSource[] = rawResults
        .filter((item: any) => typeof item?.url === "string" && /^https?:\/\//i.test(item.url))
        .slice(0, 6)
        .map((item: any) => ({
          title: String(item.title || item.url),
          url: String(item.url),
          snippet: typeof item.snippet === "string" ? item.snippet : undefined,
        }));
      setBenchSources(cleanedSources);
      setBenchFetchedAt(new Date().toLocaleTimeString());
    } catch (err: any) {
      setBenchError(err?.message || "Could not load live AI benchmarks right now.");
    } finally {
      setBenchLoading(false);
    }
  };

  const regimeBadgeClass =
    scenario.regime === "SINGLETON_RISK"
      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
      : scenario.regime === "CONTESTED_FRONTIER"
      ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/40"
      : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40";

  return (
    <section className="scroll-mt-28 p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="p-1.5 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20 shrink-0 mt-0.5">
            <Brain className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Frontier AI Observatory: ANI → AGI → ASI &amp; Singleton vs. Multipolar Race
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              Explores whether AI converges on one &ldquo;final&rdquo; singleton or stays a multipolar race—plus live benchmark lookup across the World Wide Web.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={fetchLiveBenchmarks}
          disabled={benchLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white text-xs font-semibold transition shrink-0"
        >
          {benchLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Search className="w-3.5 h-3.5" />
          )}
          <span>{benchLoading ? "Checking Web..." : "Fetch Live Benchmark Leaders"}</span>
        </button>
      </div>

      {/* Live Web Benchmark Result */}
      {(benchError || benchSummary || benchSources.length > 0) && (
        <div className="p-3.5 rounded-xl bg-cyan-500/5 border border-cyan-500/20 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-cyan-800 dark:text-cyan-200">
              <Globe className="w-3.5 h-3.5" />
              Live Web Benchmark Snapshot
            </span>
            {benchFetchedAt && (
              <span className="font-mono text-[10px] text-slate-500">Retrieved {benchFetchedAt}</span>
            )}
          </div>
          {benchError && (
            <p className="text-rose-600 dark:text-rose-400">{benchError}</p>
          )}
          {benchSummary && (
            <div className="max-h-[320px] overflow-y-auto pr-2 text-slate-700 dark:text-slate-300 leading-relaxed">
              <SimpleMarkdownBlock text={benchSummary} />
            </div>
          )}
          {benchSources.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {benchSources.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-cyan-700 dark:text-cyan-300 hover:border-cyan-500 transition max-w-full"
                >
                  <span className="truncate max-w-[220px]">{src.title}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 1. AI Evolution Ladder (ANI -> AGI -> ASI) */}
      <div className="space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
          <Layers className="w-3.5 h-3.5 text-indigo-500" />
          The AI Evolution Ladder
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {AI_EVOLUTION_STAGES.map((stage, idx) => {
            const selected = stage.id === selectedStageId;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => setSelectedStageId(stage.id)}
                className={`text-left p-3.5 rounded-xl border transition ${
                  selected
                    ? "bg-indigo-500/10 border-indigo-500/50 text-slate-900 dark:text-white"
                    : "bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 hover:border-slate-400 text-slate-700 dark:text-slate-300"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
                    {idx + 1}. {stage.code}
                  </span>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {stage.statusLabel}
                  </span>
                </div>
                <div className="text-sm font-bold mt-1">{stage.title}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {stage.subtitle}
                </div>
              </button>
            );
          })}
        </div>
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="md:col-span-1 space-y-1">
            <div className="font-bold text-slate-900 dark:text-slate-100">
              {activeStage.code}: {activeStage.title}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              {activeStage.summary}
            </p>
          </div>
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
              Key Capabilities
            </div>
            <ul className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300 list-disc pl-4">
              {activeStage.capabilities.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">
              Reality Check &amp; Limits
            </div>
            <ul className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300 list-disc pl-4">
              {activeStage.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* 2. Singleton vs Multipolar Interactive Conceptual Explorer */}
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
            <Scale className="w-3.5 h-3.5 text-emerald-500" />
            Singleton vs. Multipolar Explorer (Conceptual Model — Not a Prediction)
          </div>
          <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${regimeBadgeClass}`}>
            {scenario.label} · {scenario.singletonScore}/100
          </span>
        </div>

        <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 via-cyan-500 to-amber-500 transition-all duration-300"
            style={{ width: `${scenario.singletonScore}%` }}
          />
        </div>
        <div className="flex justify-between text-[10px] font-mono text-slate-500">
          <span>Multipolar Race</span>
          <span>Contested Frontier</span>
          <span>Singleton Risk</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs pt-1">
          <label className="space-y-1.5 block">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Open-Weight Diffusion</span>
              <span className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                {openWeightDiffusion}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={openWeightDiffusion}
              onChange={(e) => setOpenWeightDiffusion(Number(e.target.value))}
              aria-label="Open-weight diffusion speed"
              className="w-full accent-emerald-500"
            />
          </label>
          <label className="space-y-1.5 block">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Compute Concentration</span>
              <span className="font-mono text-cyan-600 dark:text-cyan-400 tabular-nums">
                {computeConcentration}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={computeConcentration}
              onChange={(e) => setComputeConcentration(Number(e.target.value))}
              aria-label="Compute concentration across frontier labs"
              className="w-full accent-cyan-500"
            />
          </label>
          <label className="space-y-1.5 block">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Recursive Improvement Speed</span>
              <span className="font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                {recursiveSpeed}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={recursiveSpeed}
              onChange={(e) => setRecursiveSpeed(Number(e.target.value))}
              aria-label="Recursive self-improvement speed"
              className="w-full accent-amber-500"
            />
          </label>
        </div>
        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
          {scenario.explanation}
        </p>
      </div>

      {/* 3. Frontrunners Grid (Late 2026 Snapshot) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
            <Sparkles className="w-3.5 h-3.5 text-cyan-500" />
            Frontier Labs Landscape (Late 2026 Snapshot)
          </div>
          {liveGeminiModelCount > 0 && (
            <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
              Live Gemini catalog connected: {liveGeminiModelCount} models
              {latestFrontierModelId ? ` · latest: ${latestFrontierModelId}` : ""}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {FRONTIER_LAB_CONTENDERS.map((entry) => (
            <div
              key={entry.id}
              className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 dark:text-slate-100">{entry.lab}</span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {entry.category}
                </span>
              </div>
              <div className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400 font-semibold">
                {entry.flagship}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                {entry.positionSummary}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
