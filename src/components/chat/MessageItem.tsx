import React, { useState } from "react";
import {
  Copy,
  Check,
  RotateCcw,
  Edit2,
  Volume2,
  VolumeX,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  ExternalLink,
  Code2,
  User,
  StickyNote,
  ArrowRightCircle,
  AlertTriangle,
  KeyRound,
  FileText,
} from "lucide-react";
import { ChatMessage, ArtifactItem } from "../../types";
import { parseMarkdownBlocks } from "../../lib/chatUtils";
import { authFetch } from "../../lib/authFetch";

interface MessageItemProps {
  message: ChatMessage;
  isStreaming?: boolean;
  onRegenerate?: () => void;
  onContinue?: () => void;
  onRetryWithFallback?: () => void;
  onEditMessage?: (newContent: string) => void;
  onOpenArtifact?: (artifact: ArtifactItem) => void;
  onPlayTTS?: (text: string) => void;
  onStopTTS?: () => void;
  isPlayingTTS?: boolean;
  onSaveToKeep?: (message: ChatMessage) => Promise<void> | void;
  onCanvasReplace?: (messageId: string, updatedContent: string) => void;
}

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  isStreaming = false,
  onRegenerate,
  onContinue,
  onRetryWithFallback,
  onEditMessage,
  onOpenArtifact,
  onPlayTTS,
  onStopTTS,
  isPlayingTTS = false,
  onSaveToKeep,
  onCanvasReplace,
}) => {
  const isUser = message.role === "user";
  const [copied, setCopied] = useState(false);
  const [savedToKeep, setSavedToKeep] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(message.content);
  const [feedback, setFeedback] = useState<"up" | "down" | null>(null);
  const [selectedSnippet, setSelectedSnippet] = useState<string>("");
  const [isCanvasEditing, setIsCanvasEditing] = useState(false);
  const [canvasError, setCanvasError] = useState<string | null>(null);

  const handleTextMouseUp = () => {
    if (isUser || isStreaming) return;
    const sel = window.getSelection?.()?.toString().trim() || "";
    if (sel.length >= 6 && message.content.includes(sel)) {
      setSelectedSnippet(sel);
      setCanvasError(null);
    }
  };

  const handleCanvasAction = async (instruction: string) => {
    if (!selectedSnippet || isCanvasEditing) return;
    setIsCanvasEditing(true);
    setCanvasError(null);
    try {
      const res = await authFetch("/api/ai/deliverable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "canvas_inline_edit",
          selection: selectedSnippet,
          instruction,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.replacement && onCanvasReplace) {
        const updated = message.content.replace(selectedSnippet, data.replacement);
        onCanvasReplace(message.id, updated);
        setSelectedSnippet("");
      } else {
        setCanvasError(data.error || `Canvas edit failed (HTTP ${res.status})`);
      }
    } catch (err: any) {
      setCanvasError(err?.message || "Network error applying canvas edit.");
    } finally {
      setIsCanvasEditing(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveEdit = () => {
    if (editContent.trim() && onEditMessage) {
      onEditMessage(editContent.trim());
      setIsEditing(false);
    }
  };

  // Helper to extract code blocks and render with syntax highlighting & artifact buttons
  const renderFormattedContent = (content: string) => {
    // Check if the message contains code blocks
    const codeBlockRegex = /```([a-zA-Z0-9_\-\+]*)\n([\s\S]*?)```/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match;
    let blockIndex = 0;

    while ((match = codeBlockRegex.exec(content)) !== null) {
      const precedingText = content.substring(lastIndex, match.index);
      if (precedingText) {
        parts.push(
          <div key={`text-${blockIndex}`} className="prose-content whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
            {renderMarkdown(precedingText)}
          </div>
        );
      }

      const lang = match[1]?.trim().toLowerCase() || "code";
      const codeSnippet = match[2];
      const isWebSnippet = ["html", "svg", "react", "jsx", "tsx", "xml"].includes(lang) ||
        codeSnippet.includes("<html") ||
        codeSnippet.includes("<svg") ||
        codeSnippet.includes("export default function");

      const currentArtifact: ArtifactItem = {
        id: `art-${message.id}-${blockIndex}`,
        title: isWebSnippet
          ? `${lang.toUpperCase()} Component`
          : `${lang.toUpperCase()} Script`,
        type: lang === "svg" ? "svg" : lang === "html" ? "html" : "code",
        language: lang,
        content: codeSnippet,
      };

      parts.push(
        <div
          key={`code-${blockIndex}`}
          className="my-3 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700/60 bg-slate-950 shadow-md font-mono text-xs max-w-full"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-3.5 py-1.5 bg-slate-900 border-b border-slate-800 text-slate-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400">
              {lang || "code"}
            </span>

            <div className="flex items-center gap-1.5">
              {isWebSnippet && onOpenArtifact && (
                <button
                  type="button"
                  onClick={() => onOpenArtifact(currentArtifact)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20 border border-indigo-500/30 transition"
                  title="Open live preview in Artifact panel"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Preview</span>
                </button>
              )}

              <CopyCodeButton code={codeSnippet} />
            </div>
          </div>

          {/* Code body */}
          <pre className="p-3.5 overflow-x-auto max-w-full text-slate-200 leading-relaxed selection:bg-indigo-500/30">
            <code>{codeSnippet}</code>
          </pre>
        </div>
      );

      lastIndex = match.index + match[0].length;
      blockIndex++;
    }

    const remainingText = content.substring(lastIndex);
    if (remainingText) {
      parts.push(
        <div key={`text-final`} className="prose-content whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
          {renderMarkdown(remainingText)}
        </div>
      );
    }

    return parts;
  };

  // Basic Markdown Renderer: tables, display math, bold, italics, headers, lists, blockquotes, equations
  const renderMarkdown = (text: string) => {
    const blocks = parseMarkdownBlocks(text);
    return blocks.map((block, bIdx) => {
      if (block.type === "table") {
        return (
          <div key={`tbl-${bIdx}`} className="my-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-950/70 shadow-sm">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700/80">
                <tr>
                  {block.headers.map((h, hIdx) => (
                    <th key={hIdx} className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatInline(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {block.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 text-slate-700 dark:text-slate-200 align-top">
                        {formatInline(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }

      if (block.type === "math_block") {
        return (
          <div
            key={`math-${bIdx}`}
            className="my-3 px-4 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-500/30 font-mono text-xs text-indigo-800 dark:text-indigo-200 overflow-x-auto text-center"
          >
            {block.content}
          </div>
        );
      }

      return (
        <React.Fragment key={`blk-${bIdx}`}>
          {block.lines.map((line, idx) => {
            if (line.startsWith("### ")) {
              return (
                <h3 key={idx} className="text-base font-bold text-slate-900 dark:text-slate-100 mt-3 mb-1">
                  {formatInline(line.slice(4))}
                </h3>
              );
            }
            if (line.startsWith("## ")) {
              return (
                <h2 key={idx} className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-4 mb-2 pb-1 border-b border-slate-200 dark:border-slate-800/80">
                  {formatInline(line.slice(3))}
                </h2>
              );
            }
            if (line.startsWith("# ")) {
              return (
                <h1 key={idx} className="text-xl font-extrabold text-slate-900 dark:text-slate-100 mt-5 mb-3">
                  {formatInline(line.slice(2))}
                </h1>
              );
            }
            if (line.match(/^[\*\-]\s+/)) {
              return (
                <div key={idx} className="flex items-start gap-2 my-1 pl-2">
                  <span className="text-indigo-600 dark:text-indigo-400 mt-1 text-sm">•</span>
                  <span className="flex-1">{formatInline(line.replace(/^[\*\-]\s+/, ""))}</span>
                </div>
              );
            }
            if (line.match(/^\d+\.\s+/)) {
              const num = line.match(/^\d+\./)?.[0] || "1.";
              return (
                <div key={idx} className="flex items-start gap-2 my-1 pl-2">
                  <span className="text-slate-500 dark:text-slate-400 font-mono text-xs mt-0.5">{num}</span>
                  <span className="flex-1">{formatInline(line.replace(/^\d+\.\s+/, ""))}</span>
                </div>
              );
            }
            if (line.startsWith("> ")) {
              return (
                <blockquote key={idx} className="border-l-2 border-indigo-500 pl-3 my-2 text-slate-600 dark:text-slate-400 italic">
                  {formatInline(line.slice(2))}
                </blockquote>
              );
            }
            if (line.trim() === "---" || line.trim() === "***") {
              return <hr key={idx} className="border-slate-200 dark:border-slate-800 my-4" />;
            }
            if (!line.trim()) {
              return <div key={idx} className="h-2" />;
            }
            return (
              <p key={idx} className="my-1">
                {formatInline(line)}
              </p>
            );
          })}
        </React.Fragment>
      );
    });
  };

  // Inline formatting: bold (**text**), code (`code`), math ($x$), italics (*text*)
  const formatInline = (str: string) => {
    // Regex splits by code, bold, math, italic
    const parts = str.split(/(\`[^\`]+\`|\*\*[^\*]+\*\*|\*[^\*]+\*|\$[^\$]+\$)/g);

    return parts.map((part, i) => {
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code key={i} className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-100 dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 font-mono text-xs border border-slate-200 dark:border-slate-700/60">
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={i} className="font-bold text-slate-900 dark:text-slate-100">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("*") && part.endsWith("*")) {
        return (
          <em key={i} className="italic text-slate-700 dark:text-slate-300">
            {part.slice(1, -1)}
          </em>
        );
      }
      if (part.startsWith("$") && part.endsWith("$")) {
        return (
          <span key={i} className="font-mono text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 px-1 py-0.5 rounded text-xs">
            {part.slice(1, -1)}
          </span>
        );
      }
      return part;
    });
  };

  return (
    <div className={`w-full py-2 sm:py-2.5 transition-colors ${isUser ? "flex justify-end" : "flex justify-start"}`}>
      <div className={`flex gap-2.5 sm:gap-3 max-w-4xl ${isUser ? "flex-row-reverse" : "flex-row"} w-full min-w-0`}>
        {/* Avatar */}
        <div className="shrink-0 mt-0.5">
          {isUser ? (
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-600 to-violet-500 text-white flex items-center justify-center text-xs font-semibold shadow-md">
              <User className="w-4 h-4" />
            </div>
          ) : (
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-500 via-orange-500 to-indigo-600 text-white flex items-center justify-center text-xs shadow-md shadow-indigo-500/20">
              <Sparkles className="w-4 h-4" />
            </div>
          )}
        </div>

        {/* Message Container */}
        <div className={`flex flex-col flex-1 min-w-0 ${isUser ? "items-end" : "items-start"}`}>
          {/* Header Metadata */}
          <div className="flex items-center gap-2 mb-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {isUser ? "You" : message.modelUsed || "SARVAGYA AI"}
            </span>
            <span className="text-[10px] text-slate-500">{message.timestamp}</span>
          </div>

          {/* Bubble / Text Body */}
          {isUser ? (
            isEditing ? (
              <div className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-3 shadow-lg">
                <textarea
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="w-full bg-transparent text-slate-900 dark:text-slate-100 text-sm focus:outline-none resize-none min-h-[70px]"
                />
                <div className="flex items-center justify-end gap-2 mt-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="px-2.5 py-1 text-xs rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="px-3 py-1 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition shadow-sm"
                  >
                    Save & Submit
                  </button>
                </div>
              </div>
            ) : (
              <div className="group relative max-w-[85%] px-4 py-2.5 rounded-2xl bg-indigo-600/95 hover:bg-indigo-600 text-white text-sm shadow-md leading-relaxed selection:bg-indigo-300 selection:text-indigo-950 break-words [overflow-wrap:anywhere]">
                {message.attachments && message.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {message.attachments.map((att, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-950/50 border border-indigo-300/30 text-[11px] font-mono text-indigo-100"
                      >
                        <FileText className="w-3 h-3" />
                        <span className="truncate max-w-[160px]">{att.name || att.mimeType}</span>
                      </span>
                    ))}
                  </div>
                )}
                <div className="whitespace-pre-wrap">{message.content}</div>

                {/* Edit Button on hover (always subtly visible on touch) */}
                {onEditMessage && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditContent(message.content);
                      setIsEditing(true);
                    }}
                    className="absolute -left-8 top-2 p-1 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition"
                    title="Edit Message"
                    aria-label="Edit message"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )
          ) : (
            <div className="w-full min-w-0 text-slate-800 dark:text-slate-200 text-sm leading-relaxed selection:bg-indigo-500/30 break-words [overflow-wrap:anywhere]">
              {!isStreaming && (message.fallbackUsed || message.emulatedViaGemini) && !message.requiresApiKey && (
                <div className="mb-2.5 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    Gemini Persona Fallback Active —{" "}
                    <strong className="font-mono">{message.requestedModel || "External model"}</strong> API key not configured; answered via{" "}
                    <strong className="font-mono">{message.modelUsed || "Gemini"}</strong>.
                  </span>
                </div>
              )}

              {!isStreaming && message.isQuotaFallback && !message.requiresApiKey && (
                <div className="mb-2.5 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    Adaptive Resilience Notice — Live Gemini API capacity was temporarily unavailable or rate-limited; generated via{" "}
                    <strong className="font-mono">{message.modelUsed || "local resilience engine"}</strong>.
                  </span>
                </div>
              )}

              {!isStreaming && message.isError && !message.requiresApiKey && (
                <div className="mb-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>
                      Request could not complete due to an upstream model or network error.
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {message.canFallback && onRetryWithFallback && (
                      <button
                        type="button"
                        onClick={onRetryWithFallback}
                        className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold flex items-center gap-1 transition"
                      >
                        <Sparkles className="w-3 h-3" />
                        Retry via Auto Gemini Fallback
                      </button>
                    )}
                    {onRegenerate && (
                      <button
                        type="button"
                        onClick={onRegenerate}
                        className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 transition"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Retry Request
                      </button>
                    )}
                  </div>
                </div>
              )}

              {!isStreaming && message.requiresApiKey && (
                <div className="mb-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-800 dark:text-rose-200 space-y-2">
                  <div className="flex items-start gap-2">
                    <KeyRound className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-rose-900 dark:text-rose-100 block">
                        API Key Required ({message.requestedModel || "External Lab Model"})
                      </span>
                      <span className="text-[11px] text-rose-700 dark:text-rose-200/90">
                        Silent model substitution is disabled by default so you never receive a disguised answer.
                      </span>
                    </div>
                  </div>
                  {message.canFallback && onRetryWithFallback && (
                    <button
                      type="button"
                      onClick={onRetryWithFallback}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold transition shadow-xs"
                    >
                      Run via Gemini Persona Fallback
                    </button>
                  )}
                </div>
              )}

              {message.content ? (
                <div className="w-full min-w-0" onMouseUp={handleTextMouseUp}>
                  {selectedSnippet && onCanvasReplace && (
                    <div className="mb-2.5 p-2 rounded-xl bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-500/40 flex flex-wrap items-center gap-1.5 text-[11px] shadow-lg">
                      <span className="font-semibold text-indigo-700 dark:text-indigo-300 px-1.5">
                        Canvas Edit:
                      </span>
                      {[
                        { label: "Make Concise", instr: "Make this snippet tighter and more concise." },
                        { label: "Polish Prose", instr: "Polish grammar, clarity, and flow." },
                        { label: "Fix Bugs", instr: "Inspect for logic/syntax bugs and fix them." },
                        { label: "Simpler Level", instr: "Rewrite for clear everyday readability." },
                      ].map((act) => (
                        <button
                          key={act.label}
                          type="button"
                          disabled={isCanvasEditing}
                          onClick={() => handleCanvasAction(act.instr)}
                          className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 text-slate-800 dark:text-slate-200 hover:text-white transition"
                        >
                          {isCanvasEditing ? "Applying..." : act.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSnippet("");
                          setCanvasError(null);
                        }}
                        className="ml-auto px-2 py-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      >
                        Dismiss
                      </button>
                      {canvasError && (
                        <span className="w-full px-1.5 pt-1 text-[11px] text-rose-600 dark:text-rose-400">
                          {canvasError}
                        </span>
                      )}
                    </div>
                  )}
                  {renderFormattedContent(message.content)}
                  {isStreaming && (
                    <span className="inline-block w-2 h-4 ml-1 bg-indigo-500 dark:bg-indigo-400 animate-pulse align-middle" />
                  )}
                </div>
              ) : isStreaming ? (
                <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-xs py-2 animate-pulse">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 animate-spin" />
                  <span>Thinking and synthesizing...</span>
                </div>
              ) : (
                <p className="text-slate-500 dark:text-slate-400 italic">No content generated.</p>
              )}

              {/* Citations / Sources & Executed Web Queries */}
              {((message.sources && message.sources.length > 0) ||
                (message.webSearchQueries && message.webSearchQueries.length > 0) ||
                (message.searchSuggestions && message.searchSuggestions.length > 0)) && (
                <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 space-y-2">
                  {message.sources && message.sources.length > 0 && (
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1.5">
                        Verified Live Citations
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {message.sources.slice(0, 6).map((s, idx) => (
                          <a
                            key={idx}
                            href={s.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-300 transition shadow-xs"
                          >
                            <ExternalLink className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                            <span className="truncate max-w-[200px]">{s.title || s.uri}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {message.webSearchQueries && message.webSearchQueries.length > 0 && (
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">
                        Executed Google Search Queries
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {message.webSearchQueries.map((q) => (
                          <span
                            key={q}
                            className="px-2 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-500/30 text-[10px] font-mono text-cyan-800 dark:text-cyan-200"
                          >
                            {q}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {message.searchSuggestions && message.searchSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {message.searchSuggestions.map((chip) => (
                        <a
                          key={chip.url}
                          href={chip.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[10px] text-cyan-700 dark:text-cyan-300 hover:underline"
                        >
                          <span className="truncate max-w-[180px]">{chip.label}</span>
                          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Action Toolbar on Bottom */}
              {!isStreaming && message.content && (
                <div className="flex flex-wrap items-center gap-1 mt-3 pt-1 text-slate-500 dark:text-slate-400">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="p-1.5 rounded-lg hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition text-xs flex items-center gap-1"
                    title="Copy message"
                    aria-label="Copy message"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>

                  {onRegenerate && (
                    <button
                      type="button"
                      onClick={onRegenerate}
                      className="p-1.5 rounded-lg hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition text-xs flex items-center gap-1"
                      title="Regenerate response"
                      aria-label="Regenerate response"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {onContinue && !message.requiresApiKey && (
                    <button
                      type="button"
                      onClick={onContinue}
                      className="px-2 py-1 rounded-lg hover:text-cyan-700 dark:hover:text-cyan-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition text-xs flex items-center gap-1 whitespace-nowrap"
                      title="Continue response cleanly"
                    >
                      <ArrowRightCircle className="w-3.5 h-3.5" />
                      <span className="text-[11px]">Continue</span>
                    </button>
                  )}

                  {onPlayTTS && (
                    <button
                      type="button"
                      onClick={() => (isPlayingTTS && onStopTTS ? onStopTTS() : onPlayTTS(message.content))}
                      className="p-1.5 rounded-lg hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition text-xs flex items-center gap-1"
                      title={isPlayingTTS ? "Stop voice audio" : "Read aloud"}
                      aria-label={isPlayingTTS ? "Stop voice audio" : "Read message aloud"}
                    >
                      {isPlayingTTS ? (
                        <VolumeX className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}

                  {onSaveToKeep && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onSaveToKeep(message);
                        setSavedToKeep(true);
                        setTimeout(() => setSavedToKeep(false), 2500);
                      }}
                      className={`px-2 py-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition text-xs flex items-center gap-1 whitespace-nowrap ${
                        savedToKeep ? "text-amber-700 dark:text-amber-300 bg-amber-500/15" : "hover:text-amber-700 dark:hover:text-amber-300"
                      }`}
                      title="Save insight to Google Keep Notes"
                    >
                      {savedToKeep ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Saved to Keep</span>
                        </>
                      ) : (
                        <>
                          <StickyNote className="w-3.5 h-3.5" />
                          <span className="text-[11px]">Save to Keep</span>
                        </>
                      )}
                    </button>
                  )}

                  <div className="w-[1px] h-3 bg-slate-200 dark:bg-slate-800 mx-1" />

                  <button
                    type="button"
                    onClick={() => setFeedback(feedback === "up" ? null : "up")}
                    className={`p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition ${
                      feedback === "up" ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10" : "hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                    title="Helpful"
                    aria-label="Mark helpful"
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setFeedback(feedback === "down" ? null : "down")}
                    className={`p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition ${
                      feedback === "down" ? "text-rose-600 dark:text-rose-400 bg-rose-500/10" : "hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                    title="Needs improvement"
                    aria-label="Mark needs improvement"
                  >
                    <ThumbsDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// Copy code button helper
const CopyCodeButton: React.FC<{ code: string }> = ({ code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition"
      title="Copy Code"
    >
      {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
      <span>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
};
