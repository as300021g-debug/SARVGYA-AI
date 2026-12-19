import React, { useEffect, useState } from "react";
import {
  X,
  Sparkles,
  Check,
  Copy,
  Wand2,
  Loader2,
  StickyNote,
  ArrowRight,
  ListChecks,
  Table2,
  FileText,
} from "lucide-react";
import { useFirebase } from "../lib/FirebaseContext";

interface WritingToolsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  initialText?: string;
  onSendToChat?: (text: string) => void;
}

interface ProofreadChange {
  original: string;
  correction: string;
  reason: string;
}

export const WritingToolsDrawer: React.FC<WritingToolsDrawerProps> = ({
  isOpen,
  onClose,
  initialText = "",
  onSendToChat,
}) => {
  const { saveNoteToKeep } = useFirebase();
  const [sourceText, setSourceText] = useState(initialText);
  const [customInstruction, setCustomInstruction] = useState("");
  const [resultText, setResultText] = useState("");
  const [changes, setChanges] = useState<ProofreadChange[]>([]);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (isOpen && initialText.trim()) {
      setSourceText(initialText);
    }
  }, [isOpen, initialText]);

  if (!isOpen) return null;

  const runAction = async (action: string, custom?: string) => {
    const clean = sourceText.trim();
    if (!clean) {
      setErrorMsg("Enter or paste text above first.");
      return;
    }
    setIsLoading(true);
    setActiveAction(action);
    setErrorMsg(null);
    setChanges([]);
    try {
      const res = await fetch("/api/ai/writing-tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: clean,
          action,
          ...(custom ? { customInstruction: custom } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Writing Tools request failed.");
      }
      setResultText(data.rewritten || "");
      setChanges(Array.isArray(data.changes) ? data.changes : []);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to process writing transform.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = () => {
    if (!resultText) return;
    navigator.clipboard.writeText(resultText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveToKeep = async () => {
    const body = resultText || sourceText;
    if (!body.trim()) return;
    await saveNoteToKeep({
      title: `Writing Tools (${activeAction || "Draft"})`,
      content: body,
      color: "blossom",
      labels: "Writing Tools",
      pinned: false,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const toneButtons = [
    { id: "proofread", label: "Proofread" },
    { id: "friendly", label: "Friendly" },
    { id: "professional", label: "Professional" },
    { id: "concise", label: "Concise" },
  ];

  const formatButtons = [
    { id: "summarize", label: "Summarize", icon: <FileText className="w-3.5 h-3.5" /> },
    { id: "key_points", label: "Key Points", icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: "list", label: "List", icon: <ListChecks className="w-3.5 h-3.5" /> },
    { id: "table", label: "Table", icon: <Table2 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-slate-950/60 backdrop-blur-xs">
      <div
        className="w-full max-w-lg h-full bg-white dark:bg-slate-950 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
        role="dialog"
        aria-label="Global Writing Tools"
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/70">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30">
              <Wand2 className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Writing Tools
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Proofread, rewrite tone, summarize &amp; structure anywhere
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Writing Tools"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
              Source Text
            </label>
            <textarea
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              rows={5}
              placeholder="Paste or type any email, essay, note, or code comment..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
              Proofread &amp; Tone
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {toneButtons.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  disabled={isLoading}
                  onClick={() => runAction(b.id)}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold transition ${
                    activeAction === b.id
                      ? "bg-cyan-600 text-white border-cyan-500"
                      : "bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-cyan-500/50"
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
              Summarize &amp; Format
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {formatButtons.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  disabled={isLoading}
                  onClick={() => runAction(b.id)}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition ${
                    activeAction === b.id
                      ? "bg-indigo-600 text-white border-indigo-500"
                      : "bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-indigo-500/50"
                  }`}
                >
                  {b.icon}
                  <span>{b.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={customInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              placeholder="Custom change (e.g. Translate to Hindi or turn into executive memo)..."
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
            />
            <button
              type="button"
              disabled={isLoading || !customInstruction.trim()}
              onClick={() => runAction("custom", customInstruction)}
              className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold transition"
            >
              Describe
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {isLoading && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-500" />
              <span>Analyzing and rewriting with Gemini...</span>
            </div>
          )}

          {!isLoading && resultText && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Transformed Output
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSourceText(resultText)}
                    className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Replace Input
                  </button>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                {resultText}
              </div>

              {changes.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                    Proofread Corrections ({changes.length})
                  </span>
                  <div className="space-y-1.5">
                    {changes.map((c, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="line-through text-rose-500 dark:text-rose-400">{c.original}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">{c.correction}</span>
                        </div>
                        {c.reason && <p className="text-[11px] text-slate-500 dark:text-slate-400">{c.reason}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleSaveToKeep}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs font-semibold transition"
                >
                  {savedNotice ? <Check className="w-3.5 h-3.5" /> : <StickyNote className="w-3.5 h-3.5" />}
                  <span>{savedNotice ? "Saved to Keep" : "Save to Keep"}</span>
                </button>
                {onSendToChat && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendToChat(resultText);
                      onClose();
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Continue in Chat</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
