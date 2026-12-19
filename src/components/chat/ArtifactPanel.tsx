import React, { useEffect, useState } from "react";
import {
  X,
  Copy,
  Check,
  Download,
  Code2,
  Eye,
  RefreshCw,
  Maximize2,
  Minimize2,
  History,
  AlertTriangle,
  Wand2,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { ArtifactItem } from "../../types";
import {
  ArtifactVersion,
  buildArtifactSandboxHtml,
  pushArtifactVersion,
} from "../../lib/omniverseUtils";
import { authFetch } from "../../lib/authFetch";

interface ArtifactPanelProps {
  artifact: ArtifactItem | null;
  onClose: () => void;
  isDark?: boolean;
  onUpdateArtifact?: (updated: ArtifactItem) => void;
}

export const ArtifactPanel: React.FC<ArtifactPanelProps> = ({
  artifact,
  onClose,
  onUpdateArtifact,
  isDark = true,
}) => {
  const [activeTab, setActiveTab] = useState<"preview" | "code" | "versions">("preview");
  const [copied, setCopied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [panelWidth, setPanelWidth] = useState<number>(520);
  const [isResizing, setIsResizing] = useState(false);
  const [versionsByArtifact, setVersionsByArtifact] = useState<Record<string, ArtifactVersion[]>>({});
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [isAutoFixing, setIsAutoFixing] = useState(false);
  const [autoFixError, setAutoFixError] = useState<string | null>(null);

  // Sync incoming artifact into version stack
  useEffect(() => {
    if (!artifact) return;
    setRuntimeError(null);
    setAutoFixError(null);
    setVersionsByArtifact((prev) => {
      const existing = prev[artifact.id] || [];
      const nextStack = pushArtifactVersion(existing, artifact.content, artifact.language);
      if (nextStack === existing) return prev;
      return { ...prev, [artifact.id]: nextStack };
    });
  }, [artifact]);

  // Listen to iframe runtime error bridge
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.data && ev.data.source === "sarvagya-artifact" && ev.data.type === "runtime_error") {
        setRuntimeError(String(ev.data.message || "Runtime error inside artifact sandbox"));
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Drag resize handler
  useEffect(() => {
    if (!isResizing) return;
    const onMove = (e: MouseEvent) => {
      const next = Math.max(360, Math.min(880, window.innerWidth - e.clientX));
      setPanelWidth(next);
    };
    const onUp = () => setIsResizing(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [isResizing]);

  if (!artifact) return null;

  const versions = versionsByArtifact[artifact.id] || [];

  const handleCopy = () => {
    navigator.clipboard.writeText(artifact.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const ext = artifact.type === "html" ? "html" : artifact.type === "svg" ? "svg" : artifact.language || "txt";
    const filename = `${artifact.title.toLowerCase().replace(/[^a-z0-9]/g, "_")}.${ext}`;
    const blob = new Blob([artifact.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreVersion = (ver: ArtifactVersion) => {
    setRuntimeError(null);
    onUpdateArtifact?.({
      ...artifact,
      content: ver.code,
      language: ver.language,
    });
    setActiveTab("preview");
    setRefreshKey((k) => k + 1);
  };

  const handleAutoFixRuntimeError = async () => {
    if (!runtimeError || isAutoFixing) return;
    setIsAutoFixing(true);
    setAutoFixError(null);
    try {
      const res = await authFetch("/api/ai/deliverable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "artifact_autofix",
          code: artifact.content,
          language: artifact.language,
          runtimeError,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.fixedCode) {
        setVersionsByArtifact((prev) => ({
          ...prev,
          [artifact.id]: pushArtifactVersion(
            prev[artifact.id] || [],
            data.fixedCode,
            artifact.language,
            "Auto-Fixed"
          ),
        }));
        onUpdateArtifact?.({
          ...artifact,
          content: data.fixedCode,
        });
        setRuntimeError(null);
        setAutoFixError(null);
        setRefreshKey((k) => k + 1);
      } else {
        setAutoFixError(data.error || `Auto-fix failed (HTTP ${res.status})`);
      }
    } catch (err: any) {
      setAutoFixError(err?.message || "Network error during artifact auto-fix.");
    } finally {
      setIsAutoFixing(false);
    }
  };

  const srcDoc = buildArtifactSandboxHtml(artifact.content, artifact.language);

  return (
    <div
      style={isFullscreen ? undefined : { width: `${panelWidth}px` }}
      className={`relative flex flex-col border-l border-slate-200 dark:border-slate-700/60 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl shadow-2xl z-30 shrink-0 ${
        isFullscreen
          ? "fixed inset-0 w-full h-full border-none"
          : "max-w-[92vw] h-full"
      }`}
    >
      {/* Left drag-resize grip (desktop) */}
      {!isFullscreen && (
        <div
          onMouseDown={() => setIsResizing(true)}
          title="Drag to resize artifact pane"
          className="hidden lg:block absolute left-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-cyan-500/40 transition z-40"
        />
      )}

      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70">
        <div className="flex items-center gap-2 overflow-hidden min-w-0">
          <div className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
            {activeTab === "preview" ? <Eye className="w-4 h-4" /> : activeTab === "code" ? <Code2 className="w-4 h-4" /> : <History className="w-4 h-4" />}
          </div>
          <div className="truncate">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-200 truncate">{artifact.title}</h3>
            <span className="text-[10px] uppercase font-mono text-indigo-600 dark:text-indigo-400 tracking-wider">
              {artifact.type} • {artifact.language} • v{versions[versions.length - 1]?.versionNumber || 1}
            </span>
          </div>
        </div>

        {/* Tab switcher */}
        <div className="flex items-center gap-1 bg-slate-200/70 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-300 dark:border-slate-700/60 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("preview")}
            className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition ${
              activeTab === "preview"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("code")}
            className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition ${
              activeTab === "code"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Code</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("versions")}
            className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition ${
              activeTab === "versions"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>{versions.length || 1}</span>
          </button>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 shrink-0">
          {activeTab === "preview" && (
            <button
              type="button"
              onClick={() => {
                setRuntimeError(null);
                setRefreshKey((k) => k + 1);
              }}
              className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
              title="Refresh Preview"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
            title="Copy Code"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
            title="Download File"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition"
            title="Close Panel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Runtime Error Auto-Fix Banner */}
      {(runtimeError || autoFixError) && (
        <div className="px-3.5 py-2 bg-rose-50 dark:bg-rose-950/80 border-b border-rose-200 dark:border-rose-500/40 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800 dark:text-rose-200">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span className="truncate font-mono text-[11px]">{autoFixError || runtimeError}</span>
          </div>
          {runtimeError && (
            <button
              type="button"
              disabled={isAutoFixing}
              onClick={handleAutoFixRuntimeError}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] shrink-0 transition"
            >
              {isAutoFixing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />}
              <span>{isAutoFixing ? "Fixing..." : "Auto-Fix Error"}</span>
            </button>
          )}
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 overflow-hidden relative">
        {activeTab === "preview" ? (
          <iframe
            key={refreshKey}
            title={artifact.title}
            srcDoc={srcDoc}
            sandbox="allow-scripts allow-modals"
            className={`w-full h-full border-none ${isDark ? "bg-slate-950" : "bg-white"}`}
          />
        ) : activeTab === "code" ? (
          <div className="h-full overflow-auto p-4 font-mono text-xs text-slate-200 bg-slate-950 border-t border-slate-300 dark:border-slate-800 leading-relaxed selection:bg-indigo-500/30">
            <pre className="whitespace-pre-wrap break-all">{artifact.content}</pre>
          </div>
        ) : (
          <div className="h-full overflow-y-auto p-4 space-y-2.5 bg-slate-50 dark:bg-slate-950">
            {versions.map((ver) => {
              const isCurrent = ver.code === artifact.content;
              return (
                <div
                  key={ver.id}
                  className={`p-3 rounded-xl border transition ${
                    isCurrent
                      ? "bg-indigo-50 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-500/40"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-indigo-700 dark:text-indigo-300">
                        {ver.label}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(ver.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => handleRestoreVersion(ver)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-[11px] font-medium text-slate-800 dark:text-slate-200 transition"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore</span>
                      </button>
                    )}
                  </div>
                  <pre className="text-[11px] font-mono text-slate-600 dark:text-slate-400 line-clamp-3 whitespace-pre-wrap">
                    {ver.code}
                  </pre>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 flex items-center justify-between bg-slate-50 dark:bg-slate-900/40">
        <span>Sandboxed React/Mermaid/HTML Runtime</span>
        <span>{artifact.content.length.toLocaleString()} chars</span>
      </div>
    </div>
  );
};
