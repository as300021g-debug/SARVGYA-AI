import React, { useMemo, useRef, useState } from "react";
import {
  Braces,
  Sparkles,
  Copy,
  Check,
  Download,
  Upload,
  AlertCircle,
  Wand2,
  Send,
  FileJson,
  RefreshCw,
  X,
  CheckCircle2,
  Layers,
  ExternalLink,
} from "lucide-react";
import {
  STRUCTURED_SCHEMA_PRESETS,
  validateJsonSchemaInput,
} from "../../lib/workspacePresets";
import { MAX_TEXT_ATTACHMENT_CHARS, validateAttachmentMeta } from "../../lib/attachmentUtils";
import type { ChatAttachment } from "../../types";

interface StructuredPromptStudioProps {
  defaultModel?: string;
  onOpenInChat?: (promptText: string) => void;
}

interface PromptOptimizeResult {
  systemRole: string;
  taskObjective: string;
  constraints: string[];
  fewShotExamples: Array<{ input: string; output: string }>;
  outputFormat: string;
  assembledMegaPrompt: string;
}

export const StructuredPromptStudio: React.FC<StructuredPromptStudioProps> = ({
  defaultModel = "gemini-3-flash-preview",
  onOpenInChat,
}) => {
  const [studioTab, setStudioTab] = useState<"extractor" | "optimizer" | "decisions">("extractor");
  const initialPreset = STRUCTURED_SCHEMA_PRESETS[0];

  // Mode D: Structured JSON Extractor State
  const [selectedPresetId, setSelectedPresetId] = useState<string>(initialPreset.id);
  const [sourceText, setSourceText] = useState<string>(initialPreset.sampleInput);
  const [schemaText, setSchemaText] = useState<string>(
    JSON.stringify(initialPreset.schemaJson, null, 2)
  );
  const [extractModel, setExtractModel] = useState<string>(
    defaultModel && defaultModel !== "auto" && defaultModel !== "gemini-4-hydrogen"
      ? defaultModel
      : "gemini-3-flash-preview"
  );
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractedJson, setExtractedJson] = useState<string>("");
  const [extractedModelUsed, setExtractedModelUsed] = useState<string>("");
  const [extractedSources, setExtractedSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [copiedJson, setCopiedJson] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Mode E: Prompt Engineer & Optimizer State
  const [roughIdea, setRoughIdea] = useState<string>(
    "Create a weekly personal expense analyzer that categorizes CSV bank statements and flags unusual subscriptions."
  );
  const [targetGoal, setTargetGoal] = useState<string>("Full-Stack Engineering");
  const [includeConstraints, setIncludeConstraints] = useState<boolean>(true);
  const [includeFewShot, setIncludeFewShot] = useState<boolean>(true);
  const [includeOutputFormat, setIncludeOutputFormat] = useState<boolean>(true);
  const [isOptimizing, setIsOptimizing] = useState<boolean>(false);
  const [optimizeError, setOptimizeError] = useState<string | null>(null);
  const [optimizedResult, setOptimizedResult] = useState<PromptOptimizeResult | null>(null);
  const [optimizedModelUsed, setOptimizedModelUsed] = useState<string>("");
  const [optimizedSources, setOptimizedSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [copiedMegaPrompt, setCopiedMegaPrompt] = useState<boolean>(false);

  // Mode F: Calibrated Decisions Evaluator (gemini-decision-1)
  const [decisionMode, setDecisionMode] = useState<"single" | "rank">("single");
  const [decisionInput, setDecisionInput] = useState<string>(
    "Quarterly telemetry audit confirmed 99.98% API uptime, zero P0 regressions, and full database encryption across all regions."
  );
  const [decisionType, setDecisionType] = useState<"noul" | "choice" | "score">("noul");
  const [decisionCriteria, setDecisionCriteria] = useState<string>(
    "The response confirms verified production reliability and clean security posture without unverified claims."
  );
  const [decisionChoices, setDecisionChoices] = useState<string>("Production Ready, Needs Remediation, Critical Blocker");
  const [rankItemsText, setRankItemsText] = useState<string>(
    "Deploy automated canary rollback on 1% error spike with zero manual intervention\nSkip staging verification and push schema migration straight to production\nEnable multi-region read replicas with cryptographic audit logging\nDisable rate limiting across public unauthenticated REST endpoints"
  );
  const [rankCriterion, setRankCriterion] = useState<string>(
    "Production security posture, operational resilience, and zero-downtime deployment reliability"
  );
  const [isEvaluatingDecision, setIsEvaluatingDecision] = useState<boolean>(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionResult, setDecisionResult] = useState<{
    model?: string;
    answers: Array<{
      id: string;
      decisionType: string;
      value: string | number;
      confidence?: number;
      reasoning?: string;
    }>;
    promptFeedback?: string;
  } | null>(null);
  const [rankedResult, setRankedResult] = useState<{
    model?: string;
    rankedItems: Array<{
      rank: number;
      item: string;
      calibratedProbability: number;
      reasoning?: string;
    }>;
  } | null>(null);

  const schemaValidation = useMemo(() => validateJsonSchemaInput(schemaText), [schemaText]);

  const handleSelectPreset = (presetId: string) => {
    const preset = STRUCTURED_SCHEMA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setSchemaText(JSON.stringify(preset.schemaJson, null, 2));
    setSourceText(preset.sampleInput);
    setExtractError(null);
    setExtractedJson("");
  };

  const processUploadedFile = (file: File) => {
    const check = validateAttachmentMeta(file.name, file.type, file.size);
    if (!check.ok) {
      setExtractError(check.error);
      return;
    }
    setExtractError(null);
    const reader = new FileReader();
    if (check.kind === "text") {
      reader.onload = () => {
        const textContent = String(reader.result || "").slice(0, MAX_TEXT_ATTACHMENT_CHARS);
        setAttachment({
          kind: "text",
          textContent,
          mimeType: check.normalizedMimeType,
          name: file.name,
          sizeBytes: file.size,
        });
      };
      reader.onerror = () => setExtractError(`Failed to read file "${file.name}".`);
      reader.readAsText(file);
    } else {
      reader.onload = () => {
        const result = String(reader.result || "");
        const base64 = result.split(",")[1] || "";
        setAttachment({
          kind: "binary",
          data: base64,
          mimeType: check.normalizedMimeType,
          name: file.name,
          sizeBytes: file.size,
          previewUrl: check.normalizedMimeType.startsWith("image/") ? result : undefined,
        });
      };
      reader.onerror = () => setExtractError(`Failed to read binary file "${file.name}".`);
      reader.readAsDataURL(file);
    }
  };

  const handleExtractJson = async () => {
    setExtractError(null);
    if (!sourceText.trim() && !attachment) {
      setExtractError("Provide unstructured source text or attach a document/image first.");
      return;
    }
    if (!schemaValidation.ok) {
      setExtractError(schemaValidation.error);
      return;
    }

    setIsExtracting(true);
    try {
      const res = await fetch("/api/structured-extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: sourceText,
          schema: schemaValidation.schema,
          model: extractModel,
          allowFallback: true,
          attachment: attachment || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Structured extraction failed (HTTP ${res.status})`);
      }
      setExtractedJson(data.rawJson || JSON.stringify(data.data, null, 2));
      setExtractedModelUsed(data.modelUsed || extractModel);
      setExtractedSources(Array.isArray(data.sources) ? data.sources : []);
    } catch (err: any) {
      setExtractError(err?.message || "Failed to extract structured JSON.");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleDownloadJson = () => {
    if (!extractedJson) return;
    const blob = new Blob([extractedJson], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sarvagya_extracted_${selectedPresetId}_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyJson = () => {
    if (!extractedJson) return;
    navigator.clipboard.writeText(extractedJson);
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  };

  const handleOptimizePrompt = async () => {
    setOptimizeError(null);
    if (!roughIdea.trim()) {
      setOptimizeError("Enter a rough prompt or idea before running Prompt Architect.");
      return;
    }

    setIsOptimizing(true);
    try {
      const res = await fetch("/api/prompt-optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roughIdea,
          targetGoal,
          includeConstraints,
          includeFewShot,
          includeOutputFormat,
          model: extractModel,
          allowFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.result) {
        throw new Error(data.error || `Prompt optimization failed (HTTP ${res.status})`);
      }
      setOptimizedResult(data.result);
      setOptimizedModelUsed(data.modelUsed || extractModel);
      setOptimizedSources(Array.isArray(data.sources) ? data.sources : []);
    } catch (err: any) {
      setOptimizeError(err?.message || "Failed to optimize prompt.");
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleCopyMegaPrompt = () => {
    if (!optimizedResult?.assembledMegaPrompt) return;
    navigator.clipboard.writeText(optimizedResult.assembledMegaPrompt);
    setCopiedMegaPrompt(true);
    setTimeout(() => setCopiedMegaPrompt(false), 2000);
  };

  const handleEvaluateDecision = async () => {
    setDecisionError(null);
    if (!decisionInput.trim() || !decisionCriteria.trim()) {
      setDecisionError("Provide both input text and evaluation criteria.");
      return;
    }
    setIsEvaluatingDecision(true);
    try {
      const questionPayload: Record<string, any> = {
        id: "eval_1",
        type: decisionType,
        instructions: decisionCriteria.trim(),
      };
      if (decisionType === "noul") {
        questionPayload.trueDescription = "Criterion satisfied / YES";
        questionPayload.falseDescription = "Criterion not satisfied / NO";
      } else if (decisionType === "choice") {
        const opts = decisionChoices
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        questionPayload.choices = opts.length >= 2 ? opts : ["Approve", "Reject"];
      } else {
        questionPayload.minScore = 1;
        questionPayload.maxScore = 5;
        questionPayload.scoreRubric = decisionCriteria.trim();
      }

      const res = await fetch("/api/decisions/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: decisionInput,
          questions: [questionPayload],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Decisions API failed (HTTP ${res.status})`);
      }

      const rawAnswers = data.answers;
      const normalizedAnswers = Array.isArray(rawAnswers)
        ? rawAnswers
        : rawAnswers && typeof rawAnswers === "object"
        ? Object.entries(rawAnswers).map(([id, ans]: [string, any]) => {
            const dType = String(ans?.type || decisionType);
            if (ans?.type === "noul") {
              const prob = Number(ans.noul ?? ans.confidence ?? 0);
              return {
                id,
                decisionType: dType,
                value: `${prob >= 0.5 ? "YES" : "NO"} (${Math.round(prob * 100)}% probability)`,
                confidence: Number(ans.confidence ?? prob),
                reasoning: ans.reasoning || `Calibrated noul score: ${prob.toFixed(3)}`,
              };
            }
            if (ans?.type === "choice") {
              return {
                id,
                decisionType: dType,
                value: String(ans.choice ?? ans.value ?? "Unknown"),
                confidence: typeof ans.confidence === "number" ? ans.confidence : undefined,
                reasoning: ans.probabilities
                  ? `Class probabilities: ${Object.entries(ans.probabilities)
                      .map(([k, v]) => `${k}: ${Math.round(Number(v) * 100)}%`)
                      .join(" · ")}`
                  : ans.reasoning,
              };
            }
            return {
              id,
              decisionType: dType,
              value: `Score: ${ans?.score ?? ans?.value ?? "—"}${decisionType === "score" ? " / 5" : ""}`,
              confidence: typeof ans?.confidence === "number" ? ans.confidence : undefined,
              reasoning: ans?.reasoning,
            };
          })
        : [];

      setDecisionResult({
        model: data.model || "gemini-decision-1",
        answers: normalizedAnswers,
        promptFeedback: data.promptFeedback,
      });
    } catch (err: any) {
      setDecisionError(err?.message || "Failed to evaluate decision.");
    } finally {
      setIsEvaluatingDecision(false);
    }
  };

  const handleRankDecisions = async () => {
    setDecisionError(null);
    const items = rankItemsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (items.length < 2 || !rankCriterion.trim()) {
      setDecisionError("Enter at least 2 candidate items (one per line) and a ranking criterion.");
      return;
    }
    setIsEvaluatingDecision(true);
    try {
      const res = await fetch("/api/decisions/rank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items,
          criterion: rankCriterion.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Decisions batch ranking failed (HTTP ${res.status})`);
      }
      const rawList = Array.isArray(data.rankedItems)
        ? data.rankedItems
        : Array.isArray(data.ranked)
        ? data.ranked
        : [];
      setRankedResult({
        model: data.model || "gemini-decision-1",
        rankedItems: rawList.map((entry: any, idx: number) => ({
          rank: Number(entry?.rank) || idx + 1,
          item: String(entry?.item || entry?.label || entry?.text || `Candidate ${idx + 1}`),
          calibratedProbability: Number(
            entry?.calibratedProbability ?? entry?.combinedScore ?? entry?.suitabilityProb ?? 0
          ),
          reasoning: entry?.reasoning ? String(entry.reasoning) : undefined,
        })),
      });
    } catch (err: any) {
      setDecisionError(err?.message || "Failed to rank and sort candidates.");
    } finally {
      setIsEvaluatingDecision(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-y-auto p-4 md:p-6 space-y-5">
      {/* Studio Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="p-2 rounded-lg bg-cyan-50 dark:bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border border-cyan-200 dark:border-cyan-500/30">
              <Braces className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Structured JSON &amp; Prompt Engineering Studio
            </h1>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Schema-enforced JSON extraction via Gemini <code>responseSchema</code> &bull; Production Mega-Prompt Architect
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold shrink-0 shadow-sm dark:shadow-none">
          <button
            type="button"
            onClick={() => setStudioTab("extractor")}
            className={`px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition ${
              studioTab === "extractor"
                ? "bg-cyan-50 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-300 dark:border-cyan-500/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent"
            }`}
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>Structured JSON Extractor</span>
          </button>
          <button
            type="button"
            onClick={() => setStudioTab("optimizer")}
            className={`px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition ${
              studioTab === "optimizer"
                ? "bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-500/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent"
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Prompt Engineer &amp; Optimizer</span>
          </button>
          <button
            type="button"
            onClick={() => setStudioTab("decisions")}
            className={`px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition ${
              studioTab === "decisions"
                ? "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Decisions Evaluator</span>
          </button>
        </div>
      </div>

      {/* MODE D: STRUCTURED JSON EXTRACTOR */}
      {studioTab === "extractor" ? (
        <div className="space-y-4">
          {/* Schema Presets Strip */}
          <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shadow-sm dark:shadow-none">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mr-1">
                Schema Presets:
              </span>
              {STRUCTURED_SCHEMA_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
                    selectedPresetId === preset.id
                      ? "bg-cyan-50 dark:bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-300 dark:border-cyan-500/40"
                      : "bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                  }`}
                  title={preset.description}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="structured-model-select" className="text-[11px] text-slate-500 dark:text-slate-400">
                Engine:
              </label>
              <select
                id="structured-model-select"
                value={extractModel}
                onChange={(e) => setExtractModel(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-cyan-500"
              >
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (Frontier Gemini 4)</option>
                <option value="gemini-flash-lite-latest">gemini-flash-lite-latest (Live Verified)</option>
                <option value="gemini-3-flash-preview">gemini-3-flash-preview (Balanced Live)</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fastest Live)</option>
                <option value="gemini-3.1-pro-preview">gemini-3.1-pro-preview (Highest Reasoning)</option>
              </select>
            </div>
          </div>

          {extractError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-200 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>{extractError}</span>
              </div>
              <button
                type="button"
                onClick={() => setExtractError(null)}
                aria-label="Dismiss extraction error"
                className="p-1 text-rose-600 dark:text-rose-300 hover:text-rose-900 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Main Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Inputs: Unstructured Data + JSON Schema */}
            <div className="lg:col-span-6 space-y-4">
              {/* Source Text & File Upload */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) processUploadedFile(dropped);
                }}
                className={`p-4 rounded-xl bg-white dark:bg-slate-900/70 border space-y-2.5 transition shadow-sm dark:shadow-none ${
                  isDraggingFile ? "border-cyan-500 dark:border-cyan-400 bg-cyan-50 dark:bg-cyan-950/20" : "border-slate-200 dark:border-slate-800"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="structured-source-input"
                    className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    1. Unstructured Source Content (or Drop File)
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1"
                    >
                      <Upload className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
                      <span>Upload File</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,application/pdf,text/*,.md,.csv,.json,.log,.docx,.xlsx,.pptx"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) processUploadedFile(f);
                        if (fileInputRef.current) fileInputRef.current.value = "";
                      }}
                    />
                  </div>
                </div>

                {attachment && (
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-cyan-300 dark:border-cyan-500/30 text-xs">
                    <span className="font-mono text-cyan-700 dark:text-cyan-300 truncate">
                      Attached: {attachment.name} ({attachment.mimeType})
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttachment(null)}
                      aria-label="Remove attached file"
                      className="p-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <textarea
                  id="structured-source-input"
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value)}
                  rows={6}
                  placeholder="Paste raw invoice text, meeting notes, article excerpt, or upload an image/PDF above..."
                  className="w-full p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500 leading-relaxed resize-y"
                />
              </div>

              {/* JSON Schema Editor */}
              <div className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-sm dark:shadow-none">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="structured-schema-editor"
                    className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    2. Target JSON Schema (Enforced on Server)
                  </label>
                  {schemaValidation.ok ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Valid Schema
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-rose-600 dark:text-rose-400">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Invalid Schema
                    </span>
                  )}
                </div>

                <textarea
                  id="structured-schema-editor"
                  value={schemaText}
                  onChange={(e) => setSchemaText(e.target.value)}
                  rows={10}
                  spellCheck={false}
                  className="w-full p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-cyan-700 dark:text-cyan-300 focus:outline-none focus:border-cyan-500 leading-relaxed resize-y"
                />

                {!schemaValidation.ok && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">{schemaValidation.error}</p>
                )}

                <button
                  type="button"
                  onClick={handleExtractJson}
                  disabled={isExtracting || !schemaValidation.ok || (!sourceText.trim() && !attachment)}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
                >
                  {isExtracting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Extracting Validated JSON...</span>
                    </>
                  ) : (
                    <>
                      <Braces className="w-4 h-4" />
                      <span>Extract Structured JSON</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Right Output: Validated JSON Result */}
            <div className="lg:col-span-6 p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-col min-h-[520px] space-y-3 shadow-sm dark:shadow-none">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <FileJson className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Strict Schema JSON Output
                  </span>
                  {extractedModelUsed && (
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px] text-cyan-700 dark:text-cyan-300">
                      {extractedModelUsed}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    disabled={!extractedJson}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 text-xs text-slate-700 dark:text-slate-200 flex items-center gap-1"
                  >
                    {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedJson ? "Copied" : "Copy JSON"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    disabled={!extractedJson}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 text-xs text-slate-700 dark:text-slate-200 flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .json</span>
                  </button>
                </div>
              </div>

              {isExtracting ? (
                <div className="flex-1 flex flex-col items-center justify-center text-xs text-slate-500 dark:text-slate-400 gap-3 py-16">
                  <RefreshCw className="w-7 h-7 animate-spin text-cyan-600 dark:text-cyan-400" />
                  <span>Enforcing JSON Schema against live Gemini model...</span>
                </div>
              ) : extractedJson ? (
                <div className="space-y-3 flex-1 flex flex-col">
                  <pre className="flex-1 p-4 rounded-xl bg-slate-900 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 font-mono text-xs text-emerald-300 overflow-auto max-h-[540px] leading-relaxed">
                    {extractedJson}
                  </pre>
                  {extractedSources.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold text-cyan-700 dark:text-cyan-400">
                        Verified Web Sources:
                      </span>
                      {extractedSources.map((src, i) => (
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
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-500 space-y-2">
                  <Braces className="w-8 h-8 text-slate-300 dark:text-slate-700" />
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Ready to extract deterministic JSON
                  </p>
                  <p className="text-[11px] max-w-sm">
                    Pick a preset schema or customize your own, supply source text or upload a file, and click Extract Structured JSON.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : studioTab === "optimizer" ? (
        /* MODE E: PROMPT ENGINEER & OPTIMIZER */
        <div className="space-y-4">
          {optimizeError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-200 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>{optimizeError}</span>
              </div>
              <button
                type="button"
                onClick={() => setOptimizeError(null)}
                aria-label="Dismiss optimizer error"
                className="p-1 text-rose-600 dark:text-rose-300 hover:text-rose-900 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Config */}
            <div className="lg:col-span-5 p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm dark:shadow-none">
              <div>
                <label htmlFor="rough-idea-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200 block mb-1.5">
                  Rough Idea or Raw Prompt
                </label>
                <textarea
                  id="rough-idea-input"
                  value={roughIdea}
                  onChange={(e) => setRoughIdea(e.target.value)}
                  rows={5}
                  placeholder="Describe what you want an AI to do in plain words..."
                  className="w-full p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500 leading-relaxed resize-y"
                />
              </div>

              <div>
                <label htmlFor="prompt-domain-select" className="text-xs font-semibold text-slate-800 dark:text-slate-200 block mb-1.5">
                  Target Domain &amp; Persona
                </label>
                <select
                  id="prompt-domain-select"
                  value={targetGoal}
                  onChange={(e) => setTargetGoal(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="Full-Stack Engineering">Full-Stack Engineering</option>
                  <option value="Data Science & Quantitative Analysis">Data Science &amp; Quantitative Analysis</option>
                  <option value="Executive Strategy & Product Spec">Executive Strategy &amp; Product Spec</option>
                  <option value="Academic & Scientific Research">Academic &amp; Scientific Research</option>
                  <option value="Creative Direction & Storytelling">Creative Direction &amp; Storytelling</option>
                  <option value="General Multi-Step Assistant">General Multi-Step Assistant</option>
                </select>
              </div>

              <div className="space-y-2 pt-1 text-xs">
                <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <span className="text-slate-800 dark:text-slate-200">Include Hard Constraints &amp; Guardrails</span>
                  <input
                    type="checkbox"
                    checked={includeConstraints}
                    onChange={(e) => setIncludeConstraints(e.target.checked)}
                    className="w-4 h-4 accent-indigo-500"
                  />
                </label>
                <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <span className="text-slate-800 dark:text-slate-200">Generate Few-Shot Input/Output Examples</span>
                  <input
                    type="checkbox"
                    checked={includeFewShot}
                    onChange={(e) => setIncludeFewShot(e.target.checked)}
                    className="w-4 h-4 accent-indigo-500"
                  />
                </label>
                <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <span className="text-slate-800 dark:text-slate-200">Specify Explicit Output Format Schema</span>
                  <input
                    type="checkbox"
                    checked={includeOutputFormat}
                    onChange={(e) => setIncludeOutputFormat(e.target.checked)}
                    className="w-4 h-4 accent-indigo-500"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={handleOptimizePrompt}
                disabled={isOptimizing || !roughIdea.trim()}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
              >
                {isOptimizing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Engineering Structured Mega-Prompt...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>Architect Mega-Prompt</span>
                  </>
                )}
              </button>
            </div>

            {/* Right Output: Structured Blueprint & Mega-Prompt */}
            <div className="lg:col-span-7 p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 min-h-[500px] flex flex-col space-y-4 shadow-sm dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Engineered Mega-Prompt Blueprint
                  </span>
                  {optimizedModelUsed && (
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px] text-indigo-700 dark:text-indigo-300">
                      {optimizedModelUsed}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyMegaPrompt}
                    disabled={!optimizedResult?.assembledMegaPrompt}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 text-xs text-slate-700 dark:text-slate-200 flex items-center gap-1"
                  >
                    {copiedMegaPrompt ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedMegaPrompt ? "Copied" : "Copy Mega-Prompt"}</span>
                  </button>
                  {onOpenInChat && (
                    <button
                      type="button"
                      onClick={() => {
                        if (optimizedResult?.assembledMegaPrompt) {
                          onOpenInChat(optimizedResult.assembledMegaPrompt);
                        }
                      }}
                      disabled={!optimizedResult?.assembledMegaPrompt}
                      className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-30 text-xs font-semibold text-white flex items-center gap-1"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Run in Chat</span>
                    </button>
                  )}
                </div>
              </div>

              {isOptimizing ? (
                <div className="flex-1 flex flex-col items-center justify-center text-xs text-slate-500 dark:text-slate-400 gap-3 py-16">
                  <Sparkles className="w-7 h-7 animate-pulse text-indigo-600 dark:text-indigo-400" />
                  <span>Synthesizing system role, constraints, and few-shot examples...</span>
                </div>
              ) : optimizedResult ? (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                      <span className="text-[10px] font-bold uppercase text-cyan-700 dark:text-cyan-400">System Role</span>
                      <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{optimizedResult.systemRole}</p>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                      <span className="text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-400">Output Format</span>
                      <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{optimizedResult.outputFormat}</p>
                    </div>
                  </div>

                  {optimizedResult.constraints?.length > 0 && (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                      <span className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">Constraints &amp; Guardrails</span>
                      <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                        {optimizedResult.constraints.map((c, idx) => (
                          <li key={idx}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {optimizedResult.fewShotExamples?.length > 0 && (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Few-Shot Examples</span>
                      <div className="space-y-2">
                        {optimizedResult.fewShotExamples.map((ex, idx) => (
                          <div key={idx} className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                            <div className="text-slate-600 dark:text-slate-400"><strong className="text-slate-900 dark:text-slate-200">Input:</strong> {ex.input}</div>
                            <div className="text-slate-700 dark:text-slate-300"><strong className="text-emerald-700 dark:text-emerald-300">Output:</strong> {ex.output}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      Complete Assembled Mega-Prompt
                    </span>
                    <pre className="p-3.5 rounded-xl bg-slate-900 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 font-mono text-xs text-slate-100 whitespace-pre-wrap max-h-64 overflow-y-auto leading-relaxed">
                      {optimizedResult.assembledMegaPrompt}
                    </pre>
                  </div>

                  {optimizedSources.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
                        Verified Reference Sources:
                      </span>
                      {optimizedSources.map((src, i) => (
                        <a
                          key={i}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-300 border border-slate-200 dark:border-slate-700"
                        >
                          <span className="truncate max-w-[200px]">{src.title || src.uri}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-500 space-y-2">
                  <Wand2 className="w-8 h-8 text-slate-300 dark:text-slate-700" />
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Turn any rough idea into a production mega-prompt
                  </p>
                  <p className="text-[11px] max-w-sm">
                    Generates role framing, explicit constraints, few-shot pairs, and an output specification ready to copy or launch directly in Chat.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* MODE F: CALIBRATED DECISIONS EVALUATOR & BATCH SORTER (gemini-decision-1) */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-none">
            <div className="text-xs text-slate-700 dark:text-slate-300 font-medium">
              Engine: <span className="font-mono text-emerald-700 dark:text-emerald-300">gemini-decision-1 (v1beta)</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setDecisionMode("single");
                  setDecisionError(null);
                }}
                className={`px-3 py-1.5 rounded-lg font-semibold border transition ${
                  decisionMode === "single"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                    : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800"
                }`}
              >
                Single Claim Check / Rubric
              </button>
              <button
                type="button"
                onClick={() => {
                  setDecisionMode("rank");
                  setDecisionError(null);
                }}
                className={`px-3 py-1.5 rounded-lg font-semibold border transition ${
                  decisionMode === "rank"
                    ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/40"
                    : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800"
                }`}
              >
                Batch Sort &amp; Rank
              </button>
            </div>
          </div>

          {decisionMode === "single" ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-5 p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm dark:shadow-none">
                <div>
                  <label htmlFor="decision-input-text" className="text-xs font-semibold text-slate-800 dark:text-slate-200 block mb-1.5">
                    Content or Claim to Evaluate
                  </label>
                  <textarea
                    id="decision-input-text"
                    value={decisionInput}
                    onChange={(e) => setDecisionInput(e.target.value)}
                    rows={4}
                    className="w-full p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label htmlFor="decision-type-select" className="text-xs font-semibold text-slate-800 dark:text-slate-200 block mb-1.5">
                    Calibration Mode (gemini-decision-1)
                  </label>
                  <select
                    id="decision-type-select"
                    value={decisionType}
                    onChange={(e) => setDecisionType(e.target.value as "noul" | "choice" | "score")}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="noul">Binary Check (YES / NO + calibrated probability)</option>
                    <option value="choice">Discrete Multi-Choice Classification</option>
                    <option value="score">Rubric Scoring (1 to 5 scale)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="decision-criteria-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200 block mb-1.5">
                    Evaluation Rubric / Criteria
                  </label>
                  <textarea
                    id="decision-criteria-input"
                    value={decisionCriteria}
                    onChange={(e) => setDecisionCriteria(e.target.value)}
                    rows={3}
                    className="w-full p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {decisionType === "choice" && (
                  <div>
                    <label htmlFor="decision-choices-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200 block mb-1.5">
                      Comma-Separated Choices
                    </label>
                    <input
                      id="decision-choices-input"
                      type="text"
                      value={decisionChoices}
                      onChange={(e) => setDecisionChoices(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}

                {decisionError && (
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs">
                    {decisionError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleEvaluateDecision}
                  disabled={isEvaluatingDecision}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
                >
                  {isEvaluatingDecision ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Evaluating Calibrated Decision...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Run Calibrated Evaluation</span>
                    </>
                  )}
                </button>
              </div>

              <div className="lg:col-span-7 p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 min-h-[420px] flex flex-col space-y-4 shadow-sm dark:shadow-none">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    Calibrated Verdict &amp; Confidence
                  </span>
                  {decisionResult?.model && (
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                      {decisionResult.model}
                    </span>
                  )}
                </div>

                {decisionResult ? (
                  <div className="space-y-3 text-xs">
                    {decisionResult.answers.map((ans) => (
                      <div key={ans.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                            {String(ans.value)}
                          </span>
                          {typeof ans.confidence === "number" && (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                              Confidence: {Math.round(ans.confidence * 100)}%
                            </span>
                          )}
                        </div>
                        {typeof ans.confidence === "number" && (
                          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500"
                              style={{ width: `${Math.max(4, Math.min(100, Math.round(ans.confidence * 100)))}%` }}
                            />
                          </div>
                        )}
                        {ans.reasoning && (
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{ans.reasoning}</p>
                        )}
                      </div>
                    ))}
                    {decisionResult.promptFeedback && (
                      <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300">
                        Feedback: {decisionResult.promptFeedback}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-500 space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-slate-300 dark:text-slate-700" />
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Run binary, classification, or rubric scoring evaluations via Gemini Decisions API.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-5 p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm dark:shadow-none">
                <div>
                  <label htmlFor="rank-items-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200 block mb-1.5">
                    Candidate Items to Sort &amp; Rank (One Per Line)
                  </label>
                  <textarea
                    id="rank-items-input"
                    value={rankItemsText}
                    onChange={(e) => setRankItemsText(e.target.value)}
                    rows={6}
                    className="w-full p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label htmlFor="rank-criterion-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200 block mb-1.5">
                    Sorting / Ranking Criterion
                  </label>
                  <textarea
                    id="rank-criterion-input"
                    value={rankCriterion}
                    onChange={(e) => setRankCriterion(e.target.value)}
                    rows={3}
                    className="w-full p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>

                {decisionError && (
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs">
                    {decisionError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleRankDecisions}
                  disabled={isEvaluatingDecision}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
                >
                  {isEvaluatingDecision ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Sorting &amp; Ranking via gemini-decision-1...</span>
                    </>
                  ) : (
                    <>
                      <Layers className="w-4 h-4" />
                      <span>Sort &amp; Rank Candidates</span>
                    </>
                  )}
                </button>
              </div>

              <div className="lg:col-span-7 p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 min-h-[420px] flex flex-col space-y-4 shadow-sm dark:shadow-none">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-cyan-500" />
                    Calibrated Batch Ranking Results
                  </span>
                  {rankedResult?.model && (
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px] text-cyan-700 dark:text-cyan-300">
                      {rankedResult.model}
                    </span>
                  )}
                </div>

                {rankedResult && rankedResult.rankedItems.length > 0 ? (
                  <div className="space-y-2.5 text-xs">
                    {rankedResult.rankedItems.map((entry) => (
                      <div key={entry.rank} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 font-mono text-[11px]">
                              #{entry.rank}
                            </span>
                            <span>{entry.item}</span>
                          </span>
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums">
                            {Math.round(entry.calibratedProbability * 100)}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-cyan-500"
                            style={{ width: `${Math.max(4, Math.min(100, Math.round(entry.calibratedProbability * 100)))}%` }}
                          />
                        </div>
                        {entry.reasoning && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-400">{entry.reasoning}</p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-500 space-y-2">
                    <Layers className="w-8 h-8 text-slate-300 dark:text-slate-700" />
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Calibrate and sort multiple candidates simultaneously using Gemini Decisions API.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
