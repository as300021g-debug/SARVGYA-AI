import React, { Suspense, lazy, useState, useEffect } from "react";
import {
  FlaskConical,
  Activity,
  Cpu,
  Dna,
  Play,
  RotateCcw,
  Sparkles,
  Sliders,
  CheckCircle2,
  Atom,
  BarChart3,
  Upload,
  Rocket,
  Globe,
  Maximize2,
  Minimize2,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import type { ChartType } from "./visual/types.ts";

const ScientificSimulation = lazy(() =>
  import("./visual/ScientificSimulation.tsx").then((m) => ({ default: m.ScientificSimulation }))
);
const ChartRenderer = lazy(() =>
  import("./visual/ChartRenderer.tsx").then((m) => ({ default: m.ChartRenderer }))
);
const OrbitalBastionGame = lazy(() =>
  import("./game/OrbitalBastionGame").then((m) => ({ default: m.OrbitalBastionGame }))
);
const GenieWorldStudio = lazy(() =>
  import("./workspaces/GenieWorldStudio").then((m) => ({ default: m.GenieWorldStudio }))
);
import { SimpleMarkdownBlock } from "./SimpleMarkdownBlock";
import {
  buildChartSeriesFromDataset,
  computeDatasetColumnStats,
  parseCsvOrJsonDataset,
} from "../lib/dataAnalyticsUtils";
import { recordActivityEvent } from "../lib/activityLog";

export type LabType =
  | "physics"
  | "chemistry"
  | "genetics"
  | "circuits"
  | "advanced_simulations"
  | "analytics"
  | "arcade"
  | "genie";

export const InteractiveLabsModule: React.FC<{ initialLab?: LabType }> = ({ initialLab }) => {
  const [activeLab, setActiveLab] = useState<LabType>(initialLab || "physics");
  const [isGameShellFullscreen, setIsGameShellFullscreen] = useState<boolean>(false);

  useEffect(() => {
    if (!isGameShellFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsGameShellFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isGameShellFullscreen]);

  // Data Analytics Workbench State (Live WWW first, zero sample default)
  const [rawDatasetText, setRawDatasetText] = useState<string>("");
  const [isSampleDataset, setIsSampleDataset] = useState<boolean>(false);
  const [chartType, setChartType] = useState<ChartType>("bar");
  const [selectedLabelCol, setSelectedLabelCol] = useState<string>("");
  const [selectedValueCol, setSelectedValueCol] = useState<string>("");
  const [analyticsAiInsight, setAnalyticsAiInsight] = useState<string>("");
  const [analyticsAiLoading, setAnalyticsAiLoading] = useState<boolean>(false);
  const [liveDatasetLoading, setLiveDatasetLoading] = useState<boolean>(false);
  const [liveDatasetMeta, setLiveDatasetMeta] = useState<{ title: string; sourceUrl: string; retrievedAt: string } | null>(null);
  const [liveDatasetError, setLiveDatasetError] = useState<string | null>(null);

  const handleFetchLiveWwwDataset = async (sourceId: "usgs_earthquakes" | "global_weather" | "npm_ai_packages" | "crypto_markets") => {
    setLiveDatasetLoading(true);
    setLiveDatasetError(null);
    try {
      const res = await fetch(`/api/labs/live-dataset?source=${encodeURIComponent(sourceId)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.rawJson) {
        throw new Error(data.error || `Failed to load live dataset (HTTP ${res.status})`);
      }
      setRawDatasetText(data.rawJson);
      setIsSampleDataset(false);
      setSelectedLabelCol("");
      setSelectedValueCol("");
      setAnalyticsAiInsight("");
      setLiveDatasetMeta({
        title: data.title || sourceId,
        sourceUrl: data.sourceUrl || "",
        retrievedAt: data.retrievedAt || new Date().toISOString(),
      });
      recordActivityEvent("analytics", "Live WWW Dataset Loaded", `${data.title} (${data.rowCount || 0} rows)`);
    } catch (err: any) {
      setLiveDatasetError(err?.message || "Live WWW dataset fetch failed.");
    } finally {
      setLiveDatasetLoading(false);
    }
  };

  useEffect(() => {
    if (
      activeLab === "analytics" &&
      !rawDatasetText &&
      !liveDatasetMeta &&
      !liveDatasetLoading &&
      !liveDatasetError
    ) {
      void handleFetchLiveWwwDataset("usgs_earthquakes");
    }
  }, [activeLab, rawDatasetText, liveDatasetMeta, liveDatasetLoading, liveDatasetError]);

  // Physics Simulation: Simple Harmonic Pendulum
  const [gravity, setGravity] = useState<number>(9.8);
  const [length, setLength] = useState<number>(2.0);
  const [pendulumAngle, setPendulumAngle] = useState<number>(0);
  const [isSimulating, setIsSimulating] = useState<boolean>(true);

  // Chemistry Compound Analysis Studio (Live PubChem + Google Search Grounding)
  const [element1, setElement1] = useState("Hydrogen (H2)");
  const [element2, setElement2] = useState("Oxygen (O2)");
  const [reactionLoading, setReactionLoading] = useState<boolean>(false);
  const [reactionError, setReactionError] = useState<string | null>(null);
  const [reactionData, setReactionData] = useState<{
    reactionAnalysis: string;
    reactantData?: any;
    sources?: Array<{ title: string; uri: string }>;
  } | null>(null);

  // Live Google Search Lab Verification Insight State (Physics / Genetics / Circuits)
  const [labInsight, setLabInsight] = useState<{
    labType: string;
    insight: string;
    sources: Array<{ title: string; uri: string }>;
  } | null>(null);
  const [labInsightLoading, setLabInsightLoading] = useState<boolean>(false);
  const [labInsightError, setLabInsightError] = useState<string | null>(null);

  // Genetics: Monohybrid Punnett Square
  const [parent1, setParent1] = useState<"BB" | "Bb" | "bb">("Bb");
  const [parent2, setParent2] = useState<"BB" | "Bb" | "bb">("Bb");

  // Circuits: Digital Logic Gates
  const [gateType, setGateType] = useState<"AND" | "OR" | "XOR" | "NAND">("AND");
  const [inputA, setInputA] = useState<boolean>(true);
  const [inputB, setInputB] = useState<boolean>(false);

  // Pendulum animation loop
  useEffect(() => {
    if (!isSimulating || activeLab !== "physics") return;
    let animId: number;
    let startTime = Date.now();

    const loop = () => {
      const t = (Date.now() - startTime) / 1000;
      // omega = sqrt(g / L)
      const omega = Math.sqrt(gravity / Math.max(0.5, length));
      // theta(t) = theta0 * cos(omega * t)
      const theta = 35 * Math.cos(omega * t);
      setPendulumAngle(theta);
      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [gravity, length, isSimulating, activeLab]);

  const handleSynthesizeReaction = async () => {
    if (!element1.trim() || !element2.trim() || reactionLoading) return;
    setReactionLoading(true);
    setReactionError(null);
    try {
      const res = await fetch("/api/science/reaction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reactant1: element1.trim(), reactant2: element2.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Reaction query failed (HTTP ${res.status})`);
      }
      setReactionData({
        reactionAnalysis: data.reactionAnalysis,
        reactantData: data.reactantData,
        sources: Array.isArray(data.sources) ? data.sources : [],
      });
      recordActivityEvent("analytics", "Live Reaction Analyzed", `${element1} + ${element2}`);
    } catch (err: any) {
      setReactionError(err?.message || "Failed to retrieve live PubChem/Gemini reaction analysis.");
    } finally {
      setReactionLoading(false);
    }
  };

  const handleVerifyLabWithGoogle = async (lab: "physics" | "genetics" | "circuits", parameters: Record<string, any>) => {
    if (labInsightLoading) return;
    setLabInsightLoading(true);
    setLabInsightError(null);
    try {
      const res = await fetch("/api/science/lab-insight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ labType: lab, parameters }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Google Search verification unavailable (HTTP ${res.status})`);
      }
      setLabInsight({
        labType: lab,
        insight: data.insight,
        sources: Array.isArray(data.sources) ? data.sources : [],
      });
    } catch (err: any) {
      setLabInsightError(err?.message || "Failed to connect to Google Search verification.");
    } finally {
      setLabInsightLoading(false);
    }
  };

  // Logic gate calculation
  const computeGateOutput = () => {
    switch (gateType) {
      case "AND":
        return inputA && inputB;
      case "OR":
        return inputA || inputB;
      case "XOR":
        return inputA !== inputB;
      case "NAND":
        return !(inputA && inputB);
      default:
        return false;
    }
  };

  const gateOutput = computeGateOutput();

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-teal-50 dark:bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-200 dark:border-teal-500/20">
              <FlaskConical className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Interactive Science Labs</h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30">
              🇮🇳 Made in India • Aryan Sharma
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Created by Aryan Sharma. Real-time parameter manipulation for physics, chemistry, genetics, digital electronics, and mathematical kinetic simulations.
          </p>
        </div>

        {/* Lab Switcher */}
        <div className="flex flex-wrap items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1 gap-1 shadow-sm dark:shadow-none">
          <button
            onClick={() => setActiveLab("physics")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeLab === "physics" ? "bg-teal-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Physics Pendulum
          </button>
          <button
            onClick={() => setActiveLab("chemistry")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeLab === "chemistry" ? "bg-teal-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Chemical Reaction
          </button>
          <button
            onClick={() => setActiveLab("genetics")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeLab === "genetics" ? "bg-teal-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Dna className="w-3.5 h-3.5" />
            Genetics Punnett
          </button>
          <button
            onClick={() => setActiveLab("circuits")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeLab === "circuits" ? "bg-teal-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            Logic Gates
          </button>
          <button
            onClick={() => setActiveLab("advanced_simulations")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeLab === "advanced_simulations" ? "bg-teal-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Atom className="w-3.5 h-3.5" />
            Kinetic Simulations
          </button>
          <button
            onClick={() => setActiveLab("analytics")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeLab === "analytics" ? "bg-teal-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Data Analytics (CSV/JSON)
          </button>
          <button
            onClick={() => setActiveLab("arcade")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeLab === "arcade" ? "bg-cyan-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Rocket className="w-3.5 h-3.5" />
            Orbital Bastion 2D
          </button>
          <button
            onClick={() => setActiveLab("genie")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeLab === "genie" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Genie 4 World
          </button>
        </div>
      </div>

      {/* 1. PHYSICS PENDULUM */}
      {activeLab === "physics" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              Gravitational &amp; Length Controls
            </h2>

            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 mb-1.5">
                  <span>Gravity (g)</span>
                  <span className="font-mono text-teal-700 dark:text-teal-400">{gravity.toFixed(1)} m/s²</span>
                </div>
                <input
                  type="range"
                  aria-label="Gravity acceleration m/s^2"
                  min="1.6"
                  max="24.8"
                  step="0.2"
                  value={gravity}
                  onChange={(e) => setGravity(parseFloat(e.target.value))}
                  className="w-full accent-teal-500"
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>Moon (1.6)</span>
                  <span>Earth (9.8)</span>
                  <span>Jupiter (24.8)</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 mb-1.5">
                  <span>String Length (L)</span>
                  <span className="font-mono text-teal-700 dark:text-teal-400">{length.toFixed(1)} meters</span>
                </div>
                <input
                  type="range"
                  aria-label="Pendulum string length in meters"
                  min="0.5"
                  max="5.0"
                  step="0.1"
                  value={length}
                  onChange={(e) => setLength(parseFloat(e.target.value))}
                  className="w-full accent-teal-500"
                />
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  onClick={() => setIsSimulating(!isSimulating)}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-medium text-xs flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" />
                  {isSimulating ? "Pause Harmonic Motion" : "Resume Motion"}
                </button>
                <button
                  onClick={() => {
                    setGravity(9.8);
                    setLength(2.0);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs flex items-center gap-1.5 border border-slate-300 dark:border-slate-700"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Earth STP
                </button>
                <button
                  type="button"
                  disabled={labInsightLoading}
                  onClick={() =>
                    handleVerifyLabWithGoogle("physics", {
                      gravityMs2: gravity,
                      cordLengthM: length,
                      periodSeconds: Number((2 * Math.PI * Math.sqrt(length / gravity)).toFixed(3)),
                    })
                  }
                  className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium text-xs flex items-center gap-1.5"
                >
                  {labInsightLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                  Verify Law via Google Search
                </button>
              </div>

              {/* Calculated Metrics */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 uppercase font-mono">Calculated Period (T)</div>
                  <div className="text-base font-bold text-teal-700 dark:text-teal-300 font-mono">
                    {(2 * Math.PI * Math.sqrt(length / gravity)).toFixed(2)}s
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 uppercase font-mono">Current Amplitude</div>
                  <div className="text-base font-bold text-emerald-700 dark:text-emerald-400 font-mono">
                    {Math.abs(pendulumAngle).toFixed(1)}°
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* SVG Real-Time Harmonic Pendulum Visualizer */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col items-center justify-center min-h-[350px] shadow-sm dark:shadow-none">
            <svg width="280" height="280" className="overflow-visible">
              {/* Pivot */}
              <circle cx="140" cy="40" r="6" fill="#0d9488" />
              <line x1="100" y1="40" x2="180" y2="40" stroke="currentColor" strokeWidth="4" className="text-slate-400 dark:text-slate-700" />

              {/* Pendulum Cord */}
              {(() => {
                const rad = (pendulumAngle * Math.PI) / 180;
                const px = 140 + Math.sin(rad) * (length * 40);
                const py = 40 + Math.cos(rad) * (length * 40);
                return (
                  <>
                    <line x1="140" y1="40" x2={px} y2={py} stroke="#14b8a6" strokeWidth="2" strokeDasharray="3,3" />
                    <circle cx={px} cy={py} r="16" fill="#0f766e" stroke="#2dd4bf" strokeWidth="2.5" />
                    <circle cx={px} cy={py} r="4" fill="#ffffff" />
                  </>
                );
              })()}
            </svg>
            <div className="text-xs text-slate-600 dark:text-slate-400 font-mono mt-4">
              θ(t) = θ₀ · cos(√(g/L) · t)
            </div>
          </div>

          {labInsight?.labType === "physics" && (
            <div className="lg:col-span-2 bg-white dark:bg-slate-900/90 rounded-2xl border border-indigo-300 dark:border-indigo-500/40 p-5 space-y-3 text-xs">
              <div className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                <Globe className="w-4 h-4" />
                <span>Google Search Scientific Verification — Physics Pendulum</span>
              </div>
              <SimpleMarkdownBlock text={labInsight.insight} />
              {labInsight.sources.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {labInsight.sources.map((s, idx) => (
                    <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-cyan-600 dark:text-cyan-400 hover:underline px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span>{s.title}</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
          {labInsightError && activeLab === "physics" && (
            <div className="lg:col-span-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
              {labInsightError}
            </div>
          )}
        </div>
      )}

      {/* 2. CHEMISTRY COMPOUND SYNTHESIZER (LIVE PUBCHEM + GOOGLE SEARCH) */}
      {activeLab === "chemistry" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              Live PubChem &amp; Google Search Reaction Chamber
            </h2>

            <div className="flex flex-wrap gap-1.5">
              {[
                ["Hydrogen (H2)", "Oxygen (O2)"],
                ["Sodium (Na)", "Chlorine (Cl2)"],
                ["Methane (CH4)", "Oxygen (O2)"],
                ["Hydrochloric acid", "Sodium hydroxide"],
              ].map(([r1, r2]) => (
                <button
                  key={`${r1}+${r2}`}
                  type="button"
                  onClick={() => {
                    setElement1(r1);
                    setElement2(r2);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/40 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300"
                >
                  {r1} + {r2}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="chem-reactant-1" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Reactant 1 (Name or Formula)</label>
                <input
                  id="chem-reactant-1"
                  type="text"
                  aria-label="Reactant 1"
                  value={element1}
                  onChange={(e) => setElement1(e.target.value)}
                  placeholder="e.g. H2, Na, Aspirin, Glucose"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-200"
                />
              </div>

              <div>
                <label htmlFor="chem-reactant-2" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Reactant 2 (Name or Formula)</label>
                <input
                  id="chem-reactant-2"
                  type="text"
                  aria-label="Reactant 2"
                  value={element2}
                  onChange={(e) => setElement2(e.target.value)}
                  placeholder="e.g. O2, Cl2, HCl, Water"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-200"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={reactionLoading || !element1.trim() || !element2.trim()}
                onClick={handleSynthesizeReaction}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-sm dark:shadow-md dark:shadow-teal-950/40"
              >
                {reactionLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {reactionLoading ? "Querying PubChem & Google Search..." : "Analyze Reaction via PubChem + Google"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setElement1("Hydrogen (H2)");
                  setElement2("Oxygen (O2)");
                  setReactionData(null);
                  setReactionError(null);
                }}
                className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs flex items-center gap-1.5 border border-slate-300 dark:border-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between space-y-3 shadow-sm dark:shadow-none">
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Live Stoichiometric &amp; Thermodynamic Output</h3>
              {reactionError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
                  {reactionError}
                </div>
              )}
              {reactionData ? (
                <div className="space-y-3">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                    <SimpleMarkdownBlock text={reactionData.reactionAnalysis} />
                  </div>
                  {reactionData.sources && reactionData.sources.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {reactionData.sources.map((src, idx) => (
                        <a
                          key={idx}
                          href={src.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-cyan-600 dark:text-cyan-400 hover:underline px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                        >
                          <span>{src.title}</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-48 flex items-center justify-center text-slate-500 text-xs text-center px-4">
                  Enter any two chemical reactants and run live analysis backed by NCBI PubChem and Google Search grounding.
                </div>
              )}
            </div>
            <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-200 dark:border-slate-800">
              Live lookups grounded via NCBI PubChem PUG REST + Google Search / NIST Chemistry WebBook.
            </div>
          </div>
        </div>
      )}

      {/* 3. GENETICS PUNNETT SQUARE */}
      {activeLab === "genetics" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Dna className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              Mendelian Monohybrid Inheritance
            </h2>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="genetics-p1" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Maternal Genotype (Parent 1)</label>
                <select
                  id="genetics-p1"
                  aria-label="Maternal Genotype"
                  value={parent1}
                  onChange={(e) => setParent1(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-200"
                >
                  <option value="BB">Homozygous Dominant (BB)</option>
                  <option value="Bb">Heterozygous (Bb)</option>
                  <option value="bb">Homozygous Recessive (bb)</option>
                </select>
              </div>

              <div>
                <label htmlFor="genetics-p2" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Paternal Genotype (Parent 2)</label>
                <select
                  id="genetics-p2"
                  aria-label="Paternal Genotype"
                  value={parent2}
                  onChange={(e) => setParent2(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-200"
                >
                  <option value="BB">Homozygous Dominant (BB)</option>
                  <option value="Bb">Heterozygous (Bb)</option>
                  <option value="bb">Homozygous Recessive (bb)</option>
                </select>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
              <div><strong className="text-slate-900 dark:text-slate-200">B:</strong> Dominant Allele (e.g., Brown Eyes)</div>
              <div><strong className="text-slate-900 dark:text-slate-200">b:</strong> Recessive Allele (e.g., Blue Eyes)</div>
            </div>

            {(() => {
              const combos: string[] = [];
              for (const a1 of parent1.split("")) {
                for (const a2 of parent2.split("")) {
                  combos.push([a1, a2].sort().join(""));
                }
              }
              const bbDom = combos.filter((c) => c === "BB").length * 25;
              const het = combos.filter((c) => c === "Bb").length * 25;
              const bbRec = combos.filter((c) => c === "bb").length * 25;
              const domPct = bbDom + het;
              return (
                <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500 font-mono">BB</div>
                    <div className="text-sm font-bold text-teal-700 dark:text-teal-300 font-mono">{bbDom}%</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500 font-mono">Bb</div>
                    <div className="text-sm font-bold text-cyan-700 dark:text-cyan-300 font-mono">{het}%</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500 font-mono">bb</div>
                    <div className="text-sm font-bold text-slate-700 dark:text-slate-300 font-mono">{bbRec}%</div>
                  </div>
                  <div className="col-span-3 p-2 rounded-xl bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-500/20 text-teal-800 dark:text-teal-200 font-mono text-[11px]">
                    Phenotype Ratio: {domPct}% Dominant : {bbRec}% Recessive
                  </div>
                </div>
              );
            })()}
          </div>

          {/* 2x2 Punnett Matrix */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col items-center justify-center shadow-sm dark:shadow-none">
            <div className="grid grid-cols-2 gap-2 text-center w-64">
              {parent1.split("").map((a1, i) =>
                parent2.split("").map((a2, j) => {
                  const combo = [a1, a2].sort().join("");
                  const isDom = combo.includes("B");
                  return (
                    <div
                      key={`${i}-${j}`}
                      className={`p-4 rounded-xl border font-mono font-bold text-lg ${
                        isDom
                          ? "bg-teal-50 dark:bg-teal-500/10 border-teal-300 dark:border-teal-500/30 text-teal-700 dark:text-teal-300"
                          : "bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {combo}
                      <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400 mt-1 font-sans">
                        {isDom ? "Dominant Phenotype" : "Recessive Phenotype"}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-2 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
            <span className="text-xs text-slate-600 dark:text-slate-400">
              Ground this cross ({parent1} × {parent2}) in real biological examples via Google Gemini + Search:
            </span>
            <button
              type="button"
              disabled={labInsightLoading}
              onClick={() => handleVerifyLabWithGoogle("genetics", { parent1, parent2 })}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5"
            >
              {labInsightLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
              Verify via Google Search
            </button>
          </div>
          {labInsight?.labType === "genetics" && (
            <div className="lg:col-span-2 bg-white dark:bg-slate-900/90 rounded-2xl border border-indigo-300 dark:border-indigo-500/40 p-5 space-y-3 text-xs">
              <div className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                <Globe className="w-4 h-4" />
                <span>Google Search Verification — Genetics ({parent1} × {parent2})</span>
              </div>
              <SimpleMarkdownBlock text={labInsight.insight} />
              {labInsight.sources.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {labInsight.sources.map((s, idx) => (
                    <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-cyan-600 dark:text-cyan-400 hover:underline px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span>{s.title}</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. DIGITAL LOGIC GATES */}
      {activeLab === "circuits" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              Digital Logic Breadboard
            </h2>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Gate Operator</label>
                <div className="grid grid-cols-4 gap-2">
                  {(["AND", "OR", "XOR", "NAND"] as const).map((g) => (
                    <button
                      key={g}
                      onClick={() => setGateType(g)}
                      className={`py-2 rounded-lg text-xs font-bold border transition ${
                        gateType === g
                          ? "bg-teal-600 text-white border-teal-500"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <button
                  onClick={() => setInputA(!inputA)}
                  className={`p-3 rounded-xl border text-center font-mono font-bold transition ${
                    inputA
                      ? "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-400 dark:border-emerald-500/40"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-700"
                  }`}
                >
                  Input A: {inputA ? "1 (HIGH)" : "0 (LOW)"}
                </button>

                <button
                  onClick={() => setInputB(!inputB)}
                  className={`p-3 rounded-xl border text-center font-mono font-bold transition ${
                    inputB
                      ? "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-400 dark:border-emerald-500/40"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-700"
                  }`}
                >
                  Input B: {inputB ? "1 (HIGH)" : "0 (LOW)"}
                </button>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col items-center justify-center space-y-4 shadow-sm dark:shadow-none">
            <div className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-mono">
              Output Line: {gateType} Gate
            </div>
            <div
              className={`w-32 h-32 rounded-3xl flex flex-col items-center justify-center border-2 transition-all ${
                gateOutput
                  ? "bg-emerald-50 dark:bg-emerald-500/20 border-emerald-500 dark:border-emerald-400 text-emerald-700 dark:text-emerald-300 shadow-lg dark:shadow-xl shadow-emerald-500/20"
                  : "bg-slate-100 dark:bg-slate-950 border-slate-300 dark:border-slate-800 text-slate-500 dark:text-slate-600"
              }`}
            >
              <span className="text-4xl font-black font-mono">{gateOutput ? "1" : "0"}</span>
              <span className="text-xs font-bold mt-1">{gateOutput ? "TRUE / HIGH" : "FALSE / LOW"}</span>
            </div>
            <div className="text-xs text-slate-500 font-mono">
              {inputA ? "1" : "0"} {gateType} {inputB ? "1" : "0"} = {gateOutput ? "1" : "0"}
            </div>
          </div>

          <div className="lg:col-span-2 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
            <span className="text-xs text-slate-600 dark:text-slate-400">
              Query CMOS hardware realization &amp; IC datasheets for {gateType} via Google Gemini + Search:
            </span>
            <button
              type="button"
              disabled={labInsightLoading}
              onClick={() => handleVerifyLabWithGoogle("circuits", { gateType, inputA, inputB, gateOutput })}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5"
            >
              {labInsightLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
              Verify IC &amp; Truth Table via Google
            </button>
          </div>
          {labInsight?.labType === "circuits" && (
            <div className="lg:col-span-2 bg-white dark:bg-slate-900/90 rounded-2xl border border-indigo-300 dark:border-indigo-500/40 p-5 space-y-3 text-xs">
              <div className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                <Globe className="w-4 h-4" />
                <span>Google Search Verification — {gateType} Logic Gate</span>
              </div>
              <SimpleMarkdownBlock text={labInsight.insight} />
              {labInsight.sources.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {labInsight.sources.map((s, idx) => (
                    <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-cyan-600 dark:text-cyan-400 hover:underline px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span>{s.title}</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 5. ADVANCED KINETIC & ORBITAL SIMULATIONS */}
      {activeLab === "advanced_simulations" && (
        <div className="space-y-4">
          <Suspense fallback={<div className="p-8 rounded-2xl border border-slate-800 bg-slate-950/60 text-xs text-slate-400 text-center">Loading 3D Kinetic Simulation Engine...</div>}>
            <ScientificSimulation defaultPreset="orbital_velocity" />
          </Suspense>
        </div>
      )}

      {/* 6. REAL DATA ANALYTICS WORKBENCH (CSV / JSON) */}
      {activeLab === "analytics" && (() => {
        const parsed = parseCsvOrJsonDataset(rawDatasetText);
        const colStats = parsed.error ? [] : computeDatasetColumnStats(parsed.headers, parsed.rows);
        const numericCols = colStats.filter((c) => c.type === "numeric").map((c) => c.column);
        const activeLabelCol =
          parsed.headers.includes(selectedLabelCol) ? selectedLabelCol : parsed.headers[0] || "";
        const activeValueCol =
          numericCols.includes(selectedValueCol) ? selectedValueCol : numericCols[0] || "";
        const chartSeries =
          activeLabelCol && activeValueCol
            ? buildChartSeriesFromDataset({
                rows: parsed.rows,
                labelCol: activeLabelCol,
                valueCol: activeValueCol,
              })
            : [];

        const handleDatasetFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const text = String(reader.result || "");
            setRawDatasetText(text);
            setIsSampleDataset(false);
            setLiveDatasetMeta(null);
            setAnalyticsAiInsight("");
            recordActivityEvent("analytics", "Dataset Uploaded", `Loaded ${file.name} (${text.length} chars)`);
          };
          reader.readAsText(file);
        };

        const handleGenerateDatasetInsight = async () => {
          if (parsed.error || colStats.length === 0 || analyticsAiLoading) return;
          setAnalyticsAiLoading(true);
          try {
            const summaryJson = JSON.stringify({
              format: parsed.format,
              rowCount: parsed.rows.length,
              columns: colStats,
              sampleRows: parsed.rows.slice(0, 5),
              liveWebSource: liveDatasetMeta || null,
            });
            const res = await fetch("/api/chat", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                message: `Analyze this computed dataset summary strictly from these exact statistics (do not invent columns or values):\n\n${summaryJson}\n\nProvide 4 concise, actionable analytical takeaways and highlight outliers or trends.`,
                enableSearch: true,
                model: "gemini-4-hydrogen",
                allowFallback: true,
              }),
            });
            const data = await res.json().catch(() => ({}));
            setAnalyticsAiInsight(data.reply || data.error || "Unable to synthesize insights.");
          } catch (err: any) {
            setAnalyticsAiInsight(`Error: ${err?.message || "Insight synthesis failed"}`);
          } finally {
            setAnalyticsAiLoading(false);
          }
        };

        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Upload / Input Card */}
              <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <span>Dataset Input (CSV / JSON)</span>
                  </h2>
                  <label className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold cursor-pointer flex items-center gap-1">
                    <Upload className="w-3 h-3" />
                    <span>Upload File</span>
                    <input
                      type="file"
                      accept=".csv,.json,.txt"
                      onChange={handleDatasetFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-teal-700 dark:text-teal-300 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5" />
                    <span>Live World Wide Web Datasets (Real-Time)</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={liveDatasetLoading}
                      onClick={() => handleFetchLiveWwwDataset("usgs_earthquakes")}
                      className="px-2.5 py-1 rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-[11px] font-semibold"
                    >
                      {liveDatasetLoading ? "Fetching..." : "USGS Live Earthquakes"}
                    </button>
                    <button
                      type="button"
                      disabled={liveDatasetLoading}
                      onClick={() => handleFetchLiveWwwDataset("global_weather")}
                      className="px-2.5 py-1 rounded-md bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-[11px] font-semibold"
                    >
                      Live Global Weather
                    </button>
                    <button
                      type="button"
                      disabled={liveDatasetLoading}
                      onClick={() => handleFetchLiveWwwDataset("npm_ai_packages")}
                      className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[11px] font-semibold"
                    >
                      npm AI Telemetry
                    </button>
                    <button
                      type="button"
                      disabled={liveDatasetLoading}
                      onClick={() => handleFetchLiveWwwDataset("crypto_markets")}
                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-semibold"
                    >
                      Live Crypto &amp; FX
                    </button>
                  </div>
                  {liveDatasetMeta && (
                    <div className="text-[10px] text-emerald-700 dark:text-emerald-300 flex flex-wrap items-center gap-1.5">
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      <span>Live WWW Feed: {liveDatasetMeta.title}</span>
                      {liveDatasetMeta.sourceUrl && (
                        <a
                          href={liveDatasetMeta.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="underline text-cyan-600 dark:text-cyan-400"
                        >
                          Source
                        </a>
                      )}
                    </div>
                  )}
                  {liveDatasetError && (
                    <div className="text-[10px] text-rose-600 dark:text-rose-400 flex items-center gap-2">
                      <span>{liveDatasetError}</span>
                      <button
                        type="button"
                        onClick={() => handleFetchLiveWwwDataset("usgs_earthquakes")}
                        className="underline font-semibold"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                </div>

                <textarea
                  rows={8}
                  value={rawDatasetText}
                  onChange={(e) => {
                    setRawDatasetText(e.target.value);
                    setIsSampleDataset(false);
                    setLiveDatasetMeta(null);
                  }}
                  aria-label="CSV or JSON dataset input"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-900 dark:text-slate-200 focus:outline-none focus:border-teal-500"
                />

                {parsed.error ? (
                  <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                    {parsed.error}
                  </div>
                ) : (
                  <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 flex items-center justify-between">
                    <span>
                      Parsed {parsed.rows.length} rows × {parsed.headers.length} columns ({parsed.format.toUpperCase()})
                    </span>
                    <button
                      type="button"
                      onClick={handleGenerateDatasetInsight}
                      disabled={analyticsAiLoading}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-sans font-semibold text-[11px] disabled:opacity-50"
                    >
                      {analyticsAiLoading ? "Analyzing..." : "AI Insights"}
                    </button>
                  </div>
                )}
              </div>

              {/* Interactive Chart */}
              <div className="lg:col-span-2 space-y-4">
                {!parsed.error && chartSeries.length > 0 ? (
                  <>
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3 text-xs shadow-sm dark:shadow-none">
                      <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <span>Label Column:</span>
                        <select
                          value={activeLabelCol}
                          onChange={(e) => setSelectedLabelCol(e.target.value)}
                          className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-200"
                        >
                          {parsed.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <span>Metric Column:</span>
                        <select
                          value={activeValueCol}
                          onChange={(e) => setSelectedValueCol(e.target.value)}
                          className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-200"
                        >
                          {numericCols.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <span>Chart Type:</span>
                        <select
                          value={chartType}
                          onChange={(e) => setChartType(e.target.value as ChartType)}
                          className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-200"
                        >
                          <option value="bar">Bar</option>
                          <option value="horizontal_bar">Horizontal Bar</option>
                          <option value="line">Line</option>
                          <option value="area">Area</option>
                          <option value="pie">Pie</option>
                          <option value="doughnut">Doughnut</option>
                        </select>
                      </label>
                    </div>

                    <Suspense fallback={<div className="p-8 rounded-2xl border border-slate-800 bg-slate-950/60 text-xs text-slate-400 text-center">Loading Chart Visualization Engine...</div>}>
                      <ChartRenderer
                        config={{
                          type: chartType,
                          title: `${activeValueCol} by ${activeLabelCol}`,
                          description: liveDatasetMeta
                            ? `Live World Wide Web feed: ${liveDatasetMeta.title} (${new Date(liveDatasetMeta.retrievedAt).toLocaleTimeString()})`
                            : "User-uploaded CSV/JSON dataset visualization.",
                          data: chartSeries,
                          isSimulated: false,
                        }}
                      />
                    </Suspense>
                  </>
                ) : liveDatasetLoading ? (
                  <div className="p-10 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 text-center text-xs text-teal-600 dark:text-teal-300">
                    Fetching live real-time dataset from World Wide Web (USGS Earthquakes)...
                  </div>
                ) : (
                  <div className="p-10 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-600 dark:text-slate-400">
                    Select a live World Wide Web feed or upload a CSV/JSON dataset containing at least one numeric column to plot charts.
                  </div>
                )}
              </div>
            </div>

            {/* Descriptive Statistics Table */}
            {colStats.length > 0 && (
              <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm dark:shadow-none">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Descriptive Column Statistics ({colStats.length} columns)
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-mono">
                        <th className="p-2">Column</th>
                        <th className="p-2">Type</th>
                        <th className="p-2 text-right">Count</th>
                        <th className="p-2 text-right">Min</th>
                        <th className="p-2 text-right">Max</th>
                        <th className="p-2 text-right">Mean</th>
                        <th className="p-2 text-right">Median</th>
                        <th className="p-2 text-right">Std Dev</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-800 dark:text-slate-200 font-mono">
                      {colStats.map((st) => (
                        <tr key={st.column} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="p-2 font-sans font-semibold">{st.column}</td>
                          <td className="p-2 text-teal-700 dark:text-teal-400">{st.type}</td>
                          <td className="p-2 text-right">{st.nonNullCount}</td>
                          <td className="p-2 text-right">{st.min ?? "—"}</td>
                          <td className="p-2 text-right">{st.max ?? "—"}</td>
                          <td className="p-2 text-right">{st.mean ?? "—"}</td>
                          <td className="p-2 text-right">{st.median ?? "—"}</td>
                          <td className="p-2 text-right">{st.stdDev ?? st.topCategory ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {analyticsAiInsight && (
              <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-indigo-300 dark:border-indigo-500/40 p-5 space-y-2 text-xs text-slate-800 dark:text-slate-200 shadow-sm dark:shadow-none">
                <div className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>Gemini Statistical Synthesis</span>
                </div>
                <SimpleMarkdownBlock text={analyticsAiInsight} />
              </div>
            )}
          </div>
        );
      })()}

      {/* 7. ORBITAL BASTION 2D SIMULATION ARCADE */}
      {activeLab === "arcade" && (
        <div
          className={
            isGameShellFullscreen
              ? "fixed inset-0 z-50 bg-slate-950 flex flex-col justify-center p-2 sm:p-4 overflow-auto"
              : "space-y-3"
          }
        >
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsGameShellFullscreen((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
            >
              {isGameShellFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Exit Game Shell</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Full-Viewport Game Shell</span>
                </>
              )}
            </button>
          </div>
          <Suspense fallback={<div className="p-8 rounded-2xl border border-slate-800 bg-slate-950/60 text-xs text-slate-400 text-center">Loading Orbital Bastion Engine...</div>}>
            <OrbitalBastionGame />
          </Suspense>
        </div>
      )}

      {/* 8. GENIE 4 PLAYABLE INTERACTIVE WORLDS */}
      {activeLab === "genie" && (
        <div className="space-y-4">
          <Suspense fallback={<div className="p-8 rounded-2xl border border-slate-800 bg-slate-950/60 text-xs text-slate-400 text-center">Loading Genie 4 World Studio...</div>}>
            <GenieWorldStudio />
          </Suspense>
        </div>
      )}
    </div>
  );
};
