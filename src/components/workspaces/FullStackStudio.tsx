import React, { useState } from "react";
import {
  Code,
  Play,
  Sparkles,
  Download,
  Copy,
  Check,
  RefreshCw,
  Monitor,
  Smartphone,
  Tablet,
  FileCode,
  Terminal,
  Cpu,
  Layers,
  CheckCircle2,
  AlertCircle,
  FolderOpen,
  Save,
  ExternalLink,
} from "lucide-react";
import { authFetch } from "../../lib/authFetch";

export const FullStackStudio: React.FC = () => {
  const [studioMode, setStudioMode] = useState<"webapp" | "backend_execution">("webapp");
  const [prompt, setPrompt] = useState<string>(
    "Build a modern quantitative portfolio risk dashboard with Sharpe ratio calculator, interactive chart, and asset allocation breakdown"
  );
  const [pythonScript, setPythonScript] = useState<string>(`import math

def calculate_portfolio_metrics(returns, risk_free_rate=0.045):
    mean_return = sum(returns) / len(returns)
    variance = sum((r - mean_return) ** 2 for r in returns) / len(returns)
    std_dev = math.sqrt(variance)
    sharpe_ratio = (mean_return - risk_free_rate) / std_dev if std_dev > 0 else 0
    return {
        "expected_annual_return": f"{mean_return * 100:.2f}%",
        "volatility": f"{std_dev * 100:.2f}%",
        "sharpe_ratio": f"{sharpe_ratio:.3f}"
    }

sample_returns = [0.12, 0.08, -0.04, 0.18, 0.15, 0.06, 0.22]
metrics = calculate_portfolio_metrics(sample_returns)
print("=== SARVAGYA REAL QUANTITATIVE METRICS ===")
for k, v in metrics.items():
    print(f"{k}: {v}")
`);
  const [pythonOutput, setPythonOutput] = useState<string | null>(null);
  const [isExecutingPython, setIsExecutingPython] = useState<boolean>(false);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isOptimizingPrompt, setIsOptimizingPrompt] = useState<boolean>(false);
  const [activeViewMode, setActiveViewMode] = useState<"preview" | "code" | "split">("split");
  const [viewportWidth, setViewportWidth] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [copied, setCopied] = useState<boolean>(false);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [studioSources, setStudioSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [localFiles, setLocalFiles] = useState<Array<{ name: string; content: string }>>([]);
  const [activeLocalFileName, setActiveLocalFileName] = useState<string | null>(null);
  const [fsNotice, setFsNotice] = useState<string | null>(null);
  const singleFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const folderInputRef = React.useRef<HTMLInputElement | null>(null);

  // Live web application code
  const [generatedCode, setGeneratedCode] = useState<string>(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Real-Time Quantitative Portfolio Matrix</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background-color: #020617;
      color: #f8fafc;
      font-family: system-ui, -apple-system, sans-serif;
      min-height: 100vh;
      padding: 24px;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .container { max-width: 896px; width: 100%; display: flex; flex-direction: column; gap: 20px; }
    .glass { background: rgba(15, 23, 42, 0.8); backdrop-filter: blur(12px); border: 1px solid rgba(51, 65, 85, 0.7); border-radius: 16px; padding: 20px; }
    .header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; }
    .title { font-size: 1.25rem; font-weight: 700; color: #38bdf8; }
    .subtitle { font-size: 0.75rem; color: #94a3b8; margin-top: 4px; }
    .status-pill { font-size: 0.75rem; font-family: monospace; font-weight: 600; padding: 4px 12px; border-radius: 6px; background: rgba(16, 185, 129, 0.12); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3); }
    .metrics-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
    .metric-label { font-size: 0.75rem; color: #94a3b8; display: block; }
    .metric-val { font-size: 1.5rem; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .cyan { color: #67e8f9; } .indigo { color: #a5b4fc; } .rose { color: #fb7185; } .emerald { color: #34d399; }
    .metric-sub { font-size: 0.7rem; font-weight: 500; margin-top: 2px; display: block; color: #94a3b8; }
    .slider-title { font-size: 0.875rem; font-weight: 700; color: #e2e8f0; margin-bottom: 14px; }
    .sliders-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; font-size: 0.75rem; }
    .slider-head { display: flex; justify-content: space-between; margin-bottom: 6px; color: #94a3b8; }
    .slider-val { font-family: monospace; font-weight: 700; }
    input[type="range"] { width: 100%; accent-color: #22d3ee; cursor: pointer; }
  </style>
</head>
<body>
  <div class="container">
    <!-- Header -->
    <div class="glass header">
      <div>
        <h1 class="title">Quantitative Portfolio Risk Matrix</h1>
        <p class="subtitle">Starter Quantitative Template — click Compile App above to generate a live web application via Gemini + Search</p>
      </div>
      <div>
        <span class="status-pill">Starter Template Ready</span>
      </div>
    </div>

    <!-- Metrics Cards -->
    <div class="metrics-grid">
      <div class="glass">
        <span class="metric-label">Total Portfolio Value</span>
        <div class="metric-val cyan" id="totalValue">$2,480,000</div>
        <span class="metric-sub emerald">+14.8% Model Scenario</span>
      </div>
      <div class="glass">
        <span class="metric-label">Sharpe Ratio</span>
        <div class="metric-val indigo" id="sharpeVal">2.18</div>
        <span class="metric-sub cyan">Benchmark: 1.40</span>
      </div>
      <div class="glass">
        <span class="metric-label">Value at Risk (95% VaR)</span>
        <div class="metric-val rose" id="varVal">-$38,500</div>
        <span class="metric-sub">Daily 95% Confidence</span>
      </div>
    </div>

    <!-- Interactive Sliders -->
    <div class="glass">
      <h3 class="slider-title">Asset Allocation Adjuster</h3>
      <div class="sliders-grid">
        <div>
          <div class="slider-head">
            <span>Equities Weight:</span>
            <span id="eqVal" class="slider-val cyan">60%</span>
          </div>
          <input type="range" id="eqRange" min="10" max="90" value="60" aria-label="Equities Weight">
        </div>
        <div>
          <div class="slider-head">
            <span>Fixed Income / Bonds:</span>
            <span id="bondVal" class="slider-val indigo">40%</span>
          </div>
          <input type="range" id="bondRange" min="10" max="90" value="40" aria-label="Fixed Income Weight">
        </div>
      </div>
    </div>
  </div>

  <script>
    const eqRange = document.getElementById('eqRange');
    const bondRange = document.getElementById('bondRange');
    const eqVal = document.getElementById('eqVal');
    const bondVal = document.getElementById('bondVal');
    const sharpeVal = document.getElementById('sharpeVal');

    function update() {
      const eq = parseInt(eqRange.value, 10);
      const bond = 100 - eq;
      bondRange.value = String(bond);
      eqVal.innerText = eq + '%';
      bondVal.innerText = bond + '%';

      const calculatedSharpe = (1.2 + (eq * 0.018) - (bond * 0.004)).toFixed(2);
      sharpeVal.innerText = calculatedSharpe;
    }

    eqRange.addEventListener('input', update);
    bondRange.addEventListener('input', () => {
      eqRange.value = String(100 - parseInt(bondRange.value, 10));
      update();
    });
  </script>
</body>
</html>`);

  const handleOptimizePrompt = async () => {
    if (!prompt.trim()) return;
    setIsOptimizingPrompt(true);
    setStudioError(null);
    try {
      const res = await fetch("/api/ai/optimize-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, domain: "fullstack-software-engineering" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Prompt optimization failed (HTTP ${res.status})`);
      }
      if (data.optimizedPrompt) {
        setPrompt(data.optimizedPrompt);
      }
      if (Array.isArray(data.sources) && data.sources.length > 0) {
        setStudioSources(data.sources);
      }
    } catch (err: any) {
      setStudioError(err?.message || "Prompt optimization failed.");
    } finally {
      setIsOptimizingPrompt(false);
    }
  };

  const generateCodeApp = async () => {
    if (!prompt.trim()) return;
    setIsGenerating(true);
    setStudioError(null);
    setStudioSources([]);

    try {
      const res = await fetch("/api/ai/code-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Code synthesis failed (HTTP ${res.status})`);
      }
      if (data.code) {
        setGeneratedCode(data.code);
      }
      if (Array.isArray(data.sources)) {
        setStudioSources(data.sources);
      }
    } catch (err: any) {
      setStudioError(err?.message || "Application synthesis failed.");
    } finally {
      setIsGenerating(false);
    }
  };

  const executePythonScript = async () => {
    if (!pythonScript.trim()) return;
    setIsExecutingPython(true);
    setPythonOutput(null);
    setStudioError(null);

    try {
      const res = await authFetch("/api/code/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: pythonScript, language: "python" }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        throw new Error("Sign in with Google to execute Python on the host runtime.");
      }
      if (!res.ok || data.error) {
        throw new Error(data.error || `Execution failed (HTTP ${res.status})`);
      }
      setPythonOutput(data.output || data.text || "Execution finished with 0 errors.");
    } catch (err: any) {
      setStudioError(err?.message || "Python script execution failed.");
      setPythonOutput("Execution error: " + (err?.message || "Unknown error"));
    } finally {
      setIsExecutingPython(false);
    }
  };

  const copyCode = () => {
    const textToCopy = studioMode === "webapp" ? generatedCode : pythonScript;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadFile = () => {
    const isWeb = studioMode === "webapp";
    const blob = new Blob([isWeb ? generatedCode : pythonScript], {
      type: isWeb ? "text/html;charset=utf-8;" : "text/plain;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = isWeb ? `sarvagya_app_${Date.now()}.html` : `sarvagya_script_${Date.now()}.py`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const applyOpenedFileContent = (name: string, text: string) => {
    setActiveLocalFileName(name);
    if (name.endsWith(".py") || studioMode === "backend_execution") {
      setStudioMode("backend_execution");
      setPythonScript(text);
    } else {
      setStudioMode("webapp");
      setGeneratedCode(text);
    }
    setFsNotice(`Loaded ${name}`);
  };

  const handleOpenLocalFile = async () => {
    setFsNotice(null);
    const picker = (window as any).showOpenFilePicker;
    if (typeof picker === "function") {
      try {
        const [handle] = await picker({ multiple: false });
        if (!handle) return;
        const file = await handle.getFile();
        const text = await file.text();
        applyOpenedFileContent(file.name, text);
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      }
    }
    singleFileInputRef.current?.click();
  };

  const handleOpenLocalFolder = async () => {
    setFsNotice(null);
    const dirPicker = (window as any).showDirectoryPicker;
    if (typeof dirPicker === "function") {
      try {
        const dirHandle = await dirPicker();
        const collected: Array<{ name: string; content: string }> = [];
        for await (const [, entry] of dirHandle.entries()) {
          if (entry.kind === "file" && collected.length < 25) {
            try {
              const f = await entry.getFile();
              if (f.size <= 500000) {
                collected.push({ name: f.name, content: await f.text() });
              }
            } catch {}
          }
        }
        if (collected.length > 0) {
          setLocalFiles(collected);
          applyOpenedFileContent(collected[0].name, collected[0].content);
          setFsNotice(`Opened folder (${collected.length} files)`);
        }
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      }
    }
    folderInputRef.current?.click();
  };

  const handleSaveAsLocalFile = async () => {
    setFsNotice(null);
    const contentToSave = studioMode === "webapp" ? generatedCode : pythonScript;
    const defaultName =
      activeLocalFileName ||
      (studioMode === "webapp" ? "sarvagya_app.html" : "sarvagya_script.py");
    const savePicker = (window as any).showSaveFilePicker;
    if (typeof savePicker === "function") {
      try {
        const handle = await savePicker({ suggestedName: defaultName });
        const writable = await handle.createWritable();
        await writable.write(contentToSave);
        await writable.close();
        setFsNotice(`Saved ${handle.name || defaultName} to disk`);
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      }
    }
    downloadFile();
    setFsNotice(`Downloaded ${defaultName}`);
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-y-auto p-4 md:p-6 space-y-5">
      {/* Studio Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="p-2 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30">
              <Code className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold bg-gradient-to-r from-cyan-600 via-sky-600 to-indigo-600 dark:from-cyan-400 dark:via-sky-300 dark:to-indigo-400 bg-clip-text text-transparent">
              Full-Stack Software Engineering Studio
            </h1>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
              100% Real Server Execution
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Prompt-to-Software Compiler • Live Browser Application Engine • Gemini Server-Side Code Execution
          </p>
        </div>

        {/* Studio Mode Selector & Local File System Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={singleFileInputRef}
            type="file"
            accept=".html,.htm,.py,.js,.ts,.tsx,.jsx,.css,.json,.md,.txt"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                applyOpenedFileContent(f.name, await f.text());
              }
              e.target.value = "";
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={async (e) => {
              const fileList = Array.from(e.target.files || []).slice(0, 25);
              const loaded: Array<{ name: string; content: string }> = [];
              for (const f of fileList) {
                if (f.size <= 500000) {
                  loaded.push({ name: f.name, content: await f.text() });
                }
              }
              if (loaded.length > 0) {
                setLocalFiles(loaded);
                applyOpenedFileContent(loaded[0].name, loaded[0].content);
                setFsNotice(`Opened ${loaded.length} local files`);
              }
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={handleOpenLocalFile}
            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileCode className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
            Open Local File
          </button>
          <button
            type="button"
            onClick={handleOpenLocalFolder}
            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Open Folder
          </button>
          <button
            type="button"
            onClick={handleSaveAsLocalFile}
            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Save As
          </button>

          <div className="flex items-center p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-semibold shadow-sm dark:shadow-none">
            <button
              type="button"
              onClick={() => setStudioMode("webapp")}
              className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                studioMode === "webapp"
                  ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              Live Web App Engine
            </button>
            <button
              type="button"
              onClick={() => setStudioMode("backend_execution")}
              className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                studioMode === "backend_execution"
                  ? "bg-indigo-500/15 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Server Code Runner
            </button>
          </div>
        </div>
      </div>

      {(fsNotice || localFiles.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {localFiles.map((lf) => (
              <button
                key={lf.name}
                type="button"
                onClick={() => applyOpenedFileContent(lf.name, lf.content)}
                className={`px-2 py-0.5 rounded font-mono text-[11px] border transition ${
                  activeLocalFileName === lf.name
                    ? "bg-cyan-500/15 dark:bg-cyan-500/20 border-cyan-500/50 text-cyan-700 dark:text-cyan-200"
                    : "bg-slate-100 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {lf.name}
              </button>
            ))}
          </div>
          {fsNotice && <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">{fsNotice}</span>}
        </div>
      )}

      {studioError && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{studioError}</span>
          </div>
          <button
            type="button"
            onClick={() => setStudioError(null)}
            className="text-rose-700 dark:text-rose-200 hover:underline text-[11px]"
          >
            Dismiss
          </button>
        </div>
      )}

      {studioMode === "webapp" ? (
        /* Web Application Mode */
        <>
          {/* Prompt Bar with Prompt Optimizer */}
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                Describe the Web Application to Engineer:
              </label>
              <button
                onClick={handleOptimizePrompt}
                disabled={!prompt.trim() || isOptimizingPrompt}
                className="text-[11px] text-amber-600 hover:text-amber-500 dark:text-amber-400 dark:hover:text-amber-300 flex items-center gap-1 disabled:opacity-40"
                title="Supercharge prompt via Gemini Prompt Optimizer"
              >
                <Sparkles className={`w-3 h-3 ${isOptimizingPrompt ? "animate-spin" : ""}`} />
                {isOptimizingPrompt ? "Optimizing..." : "Magic Prompt Optimizer"}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={2}
                className="flex-1 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-cyan-500/60 resize-none"
                placeholder="e.g. Build an interactive mortgage calculator with amortization schedule and charts..."
              />
              <button
                onClick={generateCodeApp}
                disabled={isGenerating || !prompt.trim()}
                className="px-6 py-2 rounded-lg bg-gradient-to-r from-cyan-600 via-sky-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 shrink-0"
              >
                <Play className={`w-3.5 h-3.5 fill-current ${isGenerating ? "animate-spin" : ""}`} />
                {isGenerating ? "Engineering..." : "Compile App"}
              </button>
            </div>
            {studioSources.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-cyan-700 dark:text-cyan-400">
                  Verified Docs &amp; Web Context:
                </span>
                {studioSources.map((src, i) => (
                  <a
                    key={i}
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-300 border border-slate-200 dark:border-slate-700"
                  >
                    <span className="truncate max-w-[200px]">{src.title || src.uri}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* View Mode Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            {/* Viewport Width Switches */}
            <div className="flex items-center p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 dark:text-slate-400">
              <button
                onClick={() => setViewportWidth("desktop")}
                className={`p-1.5 rounded ${viewportWidth === "desktop" ? "bg-slate-100 dark:bg-slate-800 text-cyan-700 dark:text-cyan-300" : "hover:text-slate-900 dark:hover:text-slate-200"}`}
                title="Desktop View"
              >
                <Monitor className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewportWidth("tablet")}
                className={`p-1.5 rounded ${viewportWidth === "tablet" ? "bg-slate-100 dark:bg-slate-800 text-cyan-700 dark:text-cyan-300" : "hover:text-slate-900 dark:hover:text-slate-200"}`}
                title="Tablet View"
              >
                <Tablet className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewportWidth("mobile")}
                className={`p-1.5 rounded ${viewportWidth === "mobile" ? "bg-slate-100 dark:bg-slate-800 text-cyan-700 dark:text-cyan-300" : "hover:text-slate-900 dark:hover:text-slate-200"}`}
                title="Mobile View"
              >
                <Smartphone className="w-4 h-4" />
              </button>
            </div>

            {/* Split / Preview / Code Toggles & Export */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-semibold">
                <button
                  onClick={() => setActiveViewMode("preview")}
                  className={`px-3 py-1 rounded transition ${activeViewMode === "preview" ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"}`}
                >
                  Live Run
                </button>
                <button
                  onClick={() => setActiveViewMode("code")}
                  className={`px-3 py-1 rounded transition ${activeViewMode === "code" ? "bg-indigo-500/15 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"}`}
                >
                  Source Code
                </button>
                <button
                  onClick={() => setActiveViewMode("split")}
                  className={`px-3 py-1 rounded transition ${activeViewMode === "split" ? "bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"}`}
                >
                  Split View
                </button>
              </div>

              <button
                onClick={downloadFile}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1"
                title="Download HTML file"
              >
                <Download className="w-3.5 h-3.5" /> HTML
              </button>
              <button
                onClick={copyCode}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          {/* Main Stage: Code and Live Run */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-[500px]">
            {(activeViewMode === "code" || activeViewMode === "split") && (
              <div className={`${activeViewMode === "split" ? "lg:col-span-5" : "lg:col-span-12"} flex flex-col rounded-xl bg-slate-950 border border-slate-300 dark:border-slate-800 overflow-hidden`}>
                <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-xs font-mono text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <FileCode className="w-3.5 h-3.5 text-cyan-400" />
                    index.html
                  </span>
                  <span className="text-slate-400">{generatedCode.length} bytes</span>
                </div>
                <textarea
                  value={generatedCode}
                  onChange={(e) => setGeneratedCode(e.target.value)}
                  className="flex-1 w-full p-3 bg-slate-950 text-cyan-300 font-mono text-xs leading-relaxed focus:outline-none resize-none border-none selection:bg-cyan-500/30 overflow-y-auto"
                  spellCheck={false}
                />
              </div>
            )}

            {(activeViewMode === "preview" || activeViewMode === "split") && (
              <div className={`${activeViewMode === "split" ? "lg:col-span-7" : "lg:col-span-12"} flex flex-col rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm dark:shadow-none`}>
                <div className="px-4 py-2.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <Monitor className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Live Application View</span>
                  </div>
                  <span className="text-[11px] font-mono text-cyan-700 dark:text-cyan-400">{viewportWidth.toUpperCase()}</span>
                </div>

                <div className="flex-1 p-2 bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-auto">
                  <div
                    className={`h-full transition-all duration-200 border border-slate-300 dark:border-slate-800 rounded-lg overflow-hidden shadow-2xl bg-black ${
                      viewportWidth === "mobile"
                        ? "w-[375px]"
                        : viewportWidth === "tablet"
                        ? "w-[768px]"
                        : "w-full"
                    }`}
                  >
                    <iframe
                      title="Live Run Preview"
                      srcDoc={generatedCode}
                      sandbox="allow-scripts allow-modals allow-forms"
                      className="w-full h-full min-h-[460px] bg-white"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Backend Python Execution Engine Mode */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start flex-1">
          {/* Script Editor (6 Cols) */}
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 font-mono">
                  <Cpu className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  script.py (Gemini Server-Side Execution)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={downloadFile}
                    className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] text-slate-700 dark:text-slate-300 flex items-center gap-1 border border-slate-200 dark:border-slate-700"
                  >
                    <Download className="w-3 h-3" /> Python
                  </button>
                  <button
                    onClick={copyCode}
                    className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] text-slate-700 dark:text-slate-300 flex items-center gap-1 border border-slate-200 dark:border-slate-700"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>

              <textarea
                value={pythonScript}
                onChange={(e) => setPythonScript(e.target.value)}
                rows={14}
                className="w-full p-3 bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-emerald-300 font-mono text-xs leading-relaxed focus:outline-none focus:border-indigo-500/60 resize-none"
                spellCheck={false}
              />

              <button
                onClick={executePythonScript}
                disabled={isExecutingPython || !pythonScript.trim()}
                className="w-full py-2.5 rounded-lg bg-gradient-to-r from-indigo-600 via-sky-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/20 transition"
              >
                <Play className={`w-3.5 h-3.5 fill-current ${isExecutingPython ? "animate-spin" : ""}`} />
                {isExecutingPython ? "Executing in Server-Side Python Runtime..." : "Execute Python Script"}
              </button>
            </div>
          </div>

          {/* Standard Output Console (6 Cols) */}
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 min-h-[440px] flex flex-col space-y-3 shadow-sm dark:shadow-none">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 font-mono">
                  <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  stdout / Standard Output Stream
                </span>
                <span className="text-[10px] text-slate-500">Zero Mock • Host Python 3 & Gemini Compute Engine</span>
              </div>

              <div className="flex-1 bg-slate-950 p-4 rounded-lg border border-slate-300 dark:border-slate-800 font-mono text-xs overflow-y-auto max-h-[380px]">
                {isExecutingPython ? (
                  <div className="h-full flex flex-col items-center justify-center space-y-2 py-12 text-slate-400">
                    <div className="w-8 h-8 border-4 border-indigo-500/20 border-t-indigo-400 rounded-full animate-spin" />
                    <span>Executing Python 3 on host Linux runtime & Gemini engine...</span>
                  </div>
                ) : pythonOutput ? (
                  <pre className="text-emerald-400 whitespace-pre-wrap leading-relaxed">
                    {pythonOutput}
                  </pre>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 py-16 space-y-1">
                    <Terminal className="w-8 h-8 text-slate-600" />
                    <span>Awaiting execution. Click "Execute Python Script" to run live code.</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
