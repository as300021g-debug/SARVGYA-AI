import React, { useEffect, useState } from "react";
import {
  X,
  Sun,
  Moon,
  Laptop,
  Trash2,
  Download,
  Upload,
  Cpu,
  Sliders,
  Type,
  ShieldCheck,
  Check,
  AlertCircle,
} from "lucide-react";
import { AccessibilitySettings, ModelParameters } from "../../types";
import {
  ACCENT_PRESETS,
  AccentColorId,
  ThemePreference,
} from "../../lib/themeUtils";
import {
  HYPERPARAMETER_LIMITS,
  SYSTEM_INSTRUCTION_PRESETS,
  clampMaxOutputTokens,
  clampTemperature,
  clampTopP,
} from "../../lib/workspacePresets";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  modelParams: ModelParameters;
  onUpdateParams: (updates: Partial<ModelParameters>) => void;
  onClearAllChats: () => void;
  onExportBackup: () => void;
  onImportBackup: (e: React.ChangeEvent<HTMLInputElement>) => void;
  theme: ThemePreference;
  onToggleTheme: (t: ThemePreference) => void;
  accentColor?: AccentColorId;
  onSelectAccentColor?: (accent: AccentColorId) => void;
  fontStyle: "sans" | "serif";
  onToggleFont: (f: "sans" | "serif") => void;
  accessibility?: AccessibilitySettings;
  onUpdateAccessibility?: (updates: Partial<AccessibilitySettings>) => void;
  backupStatus?: { type: "success" | "error"; message: string } | null;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  modelParams,
  onUpdateParams,
  onClearAllChats,
  onExportBackup,
  onImportBackup,
  theme,
  onToggleTheme,
  accentColor = "cyan",
  onSelectAccentColor,
  fontStyle,
  onToggleFont,
  accessibility,
  onUpdateAccessibility,
  backupStatus,
}) => {
  const [activeTab, setActiveTab] = useState<"general" | "model" | "data">("general");
  const [clearedConfirm, setClearedConfirm] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleClear = () => {
    onClearAllChats();
    setClearedConfirm(true);
    setTimeout(() => setClearedConfirm(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
          <h2 id="settings-modal-title" className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <span>Settings &amp; Preferences</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center px-6 border-b border-slate-200 dark:border-slate-800/80 bg-slate-50/60 dark:bg-slate-900/50">
          <button
            type="button"
            onClick={() => setActiveTab("general")}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition ${
              activeTab === "general"
                ? "border-indigo-500 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            General &amp; Appearance
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("model")}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition ${
              activeTab === "model"
                ? "border-indigo-500 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            AI Intelligence &amp; Persona
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("data")}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition ${
              activeTab === "data"
                ? "border-indigo-500 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            Data &amp; Privacy
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-sm text-slate-700 dark:text-slate-300">
          {/* 1. General & Appearance */}
          {activeTab === "general" && (
            <div className="space-y-5">
              {/* Theme Mode */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-200 block">Theme Mode</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Light, Dark, or follow System</span>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => onToggleTheme("light")}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                      theme === "light"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>Light</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleTheme("dark")}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                      theme === "dark"
                        ? "bg-slate-900 text-white shadow-sm"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>Dark</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleTheme("system")}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                      theme === "system"
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    <Laptop className="w-3.5 h-3.5" />
                    <span>System</span>
                  </button>
                </div>
              </div>

              {/* Accent Color */}
              {onSelectAccentColor && (
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-200 block">Accent Color</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">Highlight focus &amp; active accent</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {ACCENT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectAccentColor(preset.id)}
                        aria-label={`Accent ${preset.label}`}
                        title={preset.label}
                        className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition ${
                          accentColor === preset.id
                            ? "border-slate-900 dark:border-white scale-105"
                            : "border-transparent opacity-80 hover:opacity-100"
                        }`}
                        style={{ backgroundColor: preset.hex }}
                      >
                        {accentColor === preset.id && <Check className="w-3.5 h-3.5 text-white" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Typography */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-200 block">Font Typography</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Select reading typeface</span>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => onToggleFont("sans")}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      fontStyle === "sans"
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    <Type className="w-3.5 h-3.5" />
                    <span>Modern Sans</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFont("serif")}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      fontStyle === "serif"
                        ? "bg-indigo-600 text-white shadow-sm font-serif"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-serif"
                    }`}
                  >
                    <Type className="w-3.5 h-3.5" />
                    <span>Editorial Serif</span>
                  </button>
                </div>
              </div>

              {/* Google Search Grounding default */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-200 block">Default Google Search Grounding</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Pull verified real-time facts automatically</span>
                </div>
                <input
                  type="checkbox"
                  checked={modelParams.searchGroundingEnabled}
                  onChange={(e) => onUpdateParams({ searchGroundingEnabled: e.target.checked })}
                  className="w-4 h-4 rounded text-indigo-600 bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 focus:ring-indigo-500"
                />
              </div>

              {/* Accessibility Quick Controls */}
              {accessibility && onUpdateAccessibility && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-slate-200 block">Font Scale</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">Adjust global readability sizing</span>
                    </div>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                      {(["normal", "large", "xl"] as const).map((scale) => (
                        <button
                          key={scale}
                          type="button"
                          onClick={() => onUpdateAccessibility({ fontScale: scale })}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold uppercase transition ${
                            accessibility.fontScale === scale
                              ? "bg-indigo-600 text-white"
                              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                          }`}
                        >
                          {scale}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-slate-200 block">High Contrast Mode</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">Stronger borders and text legibility</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={accessibility.highContrast}
                      onChange={(e) => onUpdateAccessibility({ highContrast: e.target.checked })}
                      className="w-4 h-4 rounded accent-indigo-500"
                    />
                  </label>

                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-slate-200 block">Reduced Motion</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">Disable smooth animations &amp; transitions</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={accessibility.reducedMotion}
                      onChange={(e) => onUpdateAccessibility({ reducedMotion: e.target.checked })}
                      className="w-4 h-4 rounded accent-indigo-500"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* 2. AI Intelligence & Persona */}
          {activeTab === "model" && (
            <div className="space-y-5">
              {/* Default Model */}
              <div>
                <label className="font-semibold text-slate-900 dark:text-slate-200 block mb-1">
                  Default Foundation Model
                </label>
                <select
                  aria-label="Active AI model"
                  value={modelParams.model}
                  onChange={(e) => onUpdateParams({ model: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-200 text-sm focus:outline-none focus:border-indigo-500"
                >
                  <option value="gemini-flash-lite-latest">gemini-flash-lite-latest (Live Verified Default)</option>
                  <option value="gemini-3-flash-preview">gemini-3-flash-preview (Balanced Live Verified)</option>
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Rapid Live Verified)</option>
                  <option value="gemini-3.1-pro-preview">gemini-3.1-pro-preview (Frontier Reasoning)</option>
                </select>
              </div>

              {/* Opt-In Gemini Persona Fallback */}
              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-200 block text-xs">
                    Allow Gemini Persona Fallback
                  </span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-400 block">
                    Off by default. When enabled, unconfigured OpenAI/Anthropic/open-weights models transparently route via Gemini with disclosure.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(modelParams.allowPersonaFallback)}
                  onChange={(e) => onUpdateParams({ allowPersonaFallback: e.target.checked })}
                  className="w-4 h-4 rounded accent-amber-500 shrink-0"
                />
              </label>

              {/* Temperature Slider (0.0 - 2.0) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="settings-temp-slider" className="font-semibold text-slate-900 dark:text-slate-200">
                    Creativity &amp; Temperature
                  </label>
                  <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400">{modelParams.temperature}</span>
                </div>
                <input
                  id="settings-temp-slider"
                  type="range"
                  min={HYPERPARAMETER_LIMITS.temperature.min}
                  max={HYPERPARAMETER_LIMITS.temperature.max}
                  step="0.05"
                  value={modelParams.temperature}
                  onChange={(e) => onUpdateParams({ temperature: clampTemperature(e.target.value) })}
                  className="w-full accent-indigo-500 bg-slate-200 dark:bg-slate-800"
                />
                <div className="flex justify-between text-[11px] text-slate-500 mt-1">
                  <span>0.0 Precise</span>
                  <span>1.0 Balanced</span>
                  <span>2.0 Maximum Creativity</span>
                </div>
              </div>

              {/* Top-P & Max Output Tokens */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="settings-topp-slider" className="text-xs font-semibold text-slate-900 dark:text-slate-200">
                      Top-P Sampling
                    </label>
                    <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400">{modelParams.topP}</span>
                  </div>
                  <input
                    id="settings-topp-slider"
                    type="range"
                    min={HYPERPARAMETER_LIMITS.topP.min}
                    max={HYPERPARAMETER_LIMITS.topP.max}
                    step="0.05"
                    value={modelParams.topP}
                    onChange={(e) => onUpdateParams({ topP: clampTopP(e.target.value) })}
                    className="w-full accent-indigo-500 bg-slate-200 dark:bg-slate-800"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="settings-maxtokens-slider" className="text-xs font-semibold text-slate-900 dark:text-slate-200">
                      Max Output Tokens
                    </label>
                    <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400">
                      {modelParams.maxOutputTokens ?? HYPERPARAMETER_LIMITS.maxOutputTokens.default}
                    </span>
                  </div>
                  <input
                    id="settings-maxtokens-slider"
                    type="range"
                    min={HYPERPARAMETER_LIMITS.maxOutputTokens.min}
                    max={HYPERPARAMETER_LIMITS.maxOutputTokens.max}
                    step="256"
                    value={modelParams.maxOutputTokens ?? HYPERPARAMETER_LIMITS.maxOutputTokens.default}
                    onChange={(e) => onUpdateParams({ maxOutputTokens: clampMaxOutputTokens(e.target.value) })}
                    className="w-full accent-indigo-500 bg-slate-200 dark:bg-slate-800"
                  />
                </div>
              </div>

              {/* Custom System Instruction + One-Click Persona Presets */}
              <div className="space-y-2">
                <label htmlFor="settings-system-prompt" className="font-semibold text-slate-900 dark:text-slate-200 block">
                  Custom Instructions / System Prompt
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {SYSTEM_INSTRUCTION_PRESETS.map((preset) => {
                    const isSelected = modelParams.systemInstruction.trim() === preset.instruction.trim();
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onUpdateParams({ systemInstruction: preset.instruction })}
                        title={preset.shortDesc}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                          isSelected
                            ? "bg-indigo-600 text-white border-indigo-500"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:text-slate-950 dark:hover:text-white"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <textarea
                  id="settings-system-prompt"
                  value={modelParams.systemInstruction}
                  onChange={(e) => onUpdateParams({ systemInstruction: e.target.value })}
                  rows={4}
                  placeholder="What would you like SARVAGYA to know about you to provide better responses?"
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-200 text-xs focus:outline-none focus:border-indigo-500 leading-relaxed resize-none"
                />
              </div>
            </div>
          )}

          {/* 3. Data & Storage */}
          {activeTab === "data" && (
            <div className="space-y-5">
              {backupStatus && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                    backupStatus.type === "error"
                      ? "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300"
                      : "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  {backupStatus.type === "error" ? (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  ) : (
                    <Check className="w-4 h-4 shrink-0" />
                  )}
                  <span>{backupStatus.message}</span>
                </div>
              )}

              {/* Export Backup */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-200 block">Export Data Backup</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Download conversations, settings, and memory to JSON</span>
                </div>
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-xs font-semibold transition border border-slate-300 dark:border-slate-700"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export</span>
                </button>
              </div>

              {/* Import Backup */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-200 block">Import Data Backup</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Restore conversations and configurations</span>
                </div>
                <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-xs font-semibold transition border border-slate-300 dark:border-slate-700 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import</span>
                  <input
                    type="file"
                    accept=".json"
                    onChange={onImportBackup}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Clear All Chats */}
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-semibold text-rose-600 dark:text-rose-400 block">Clear All Conversations</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Permanently delete local chat history</span>
                </div>
                <button
                  type="button"
                  onClick={handleClear}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold transition border border-rose-500/30"
                >
                  {clearedConfirm ? <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" /> : <Trash2 className="w-3.5 h-3.5" />}
                  <span>{clearedConfirm ? "Cleared" : "Clear History"}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Browser Local Cache + Firebase Cloud Sync</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
