import React, { useRef, useEffect, useState } from "react";
import {
  ArrowUp,
  Square,
  Plus,
  Image as ImageIcon,
  FileText,
  X,
  Mic,
  MicOff,
  Globe,
  Sparkles,
  AlertTriangle,
  ShieldCheck,
} from "lucide-react";
import type { ChatAttachment } from "../../types";
import { MAX_TEXT_ATTACHMENT_CHARS, validateAttachmentMeta } from "../../lib/attachmentUtils";

interface ChatInputProps {
  input: string;
  setInput: (val: string) => void;
  onSend: () => void;
  onStop?: () => void;
  isStreaming: boolean;
  attachments: ChatAttachment[];
  onAddAttachment: (att: ChatAttachment) => void;
  onRemoveAttachment: (index: number) => void;
  enableSearch: boolean;
  onToggleSearch: () => void;
  strictWebOnly?: boolean;
  onToggleStrictWebOnly?: () => void;
  isListening: boolean;
  onToggleVoice: () => void;
  activeModelName?: string;
  placeholder?: string;
}

export const ChatInput: React.FC<ChatInputProps> = ({
  input,
  setInput,
  onSend,
  onStop,
  isStreaming,
  attachments,
  onAddAttachment,
  onRemoveAttachment,
  enableSearch,
  onToggleSearch,
  strictWebOnly = false,
  onToggleStrictWebOnly,
  isListening,
  onToggleVoice,
  activeModelName = "Standard AI",
  placeholder = "Message SARVAGYA AI...",
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      const nextHeight = Math.min(textareaRef.current.scrollHeight, 150);
      textareaRef.current.style.height = `${Math.max(nextHeight, 40)}px`;
    }
  }, [input]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (!e.shiftKey || e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (!isStreaming && (input.trim() || attachments.length > 0)) {
        onSend();
      }
    }
  };

  const processFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAttachmentError(null);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const check = validateAttachmentMeta(file.name, file.type, file.size);
      if (!check.ok) {
        setAttachmentError(check.error);
        continue;
      }

      const reader = new FileReader();
      if (check.kind === "text") {
        reader.onload = () => {
          const textContent = String(reader.result || "").slice(0, MAX_TEXT_ATTACHMENT_CHARS);
          onAddAttachment({
            kind: "text",
            textContent,
            mimeType: check.normalizedMimeType,
            name: file.name,
            sizeBytes: file.size,
          });
        };
        reader.onerror = () => setAttachmentError(`Failed to read text file "${file.name}".`);
        reader.readAsText(file);
      } else {
        const isImg = check.normalizedMimeType.startsWith("image/");
        reader.onload = () => {
          const result = String(reader.result || "");
          const base64 = result.split(",")[1] || "";
          onAddAttachment({
            kind: "binary",
            data: base64,
            mimeType: check.normalizedMimeType,
            name: file.name,
            sizeBytes: file.size,
            previewUrl: isImg ? result : undefined,
          });
        };
        reader.onerror = () => setAttachmentError(`Failed to read file "${file.name}".`);
        reader.readAsDataURL(file);
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    processFiles(e.target.files);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-2 sm:px-4 pb-1.5 sm:pb-2 shrink-0">
      {attachmentError && (
        <div className="mb-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            <span className="truncate">{attachmentError}</span>
          </div>
          <button
            type="button"
            onClick={() => setAttachmentError(null)}
            className="text-rose-600 dark:text-rose-300 hover:text-rose-900 dark:hover:text-white shrink-0"
            aria-label="Dismiss attachment error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Attachment Previews */}
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2 p-2 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 backdrop-blur-md shadow-sm">
          {attachments.map((att, i) => (
            <div
              key={i}
              className="group relative flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
            >
              {att.previewUrl ? (
                <img
                  src={att.previewUrl}
                  alt={att.name || "Preview"}
                  className="w-7 h-7 object-cover rounded-md"
                />
              ) : (
                <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              )}
              <span className="truncate max-w-[140px] font-mono text-[11px]">
                {att.name || "Attachment"}
              </span>
              <button
                type="button"
                onClick={() => onRemoveAttachment(i)}
                className="p-0.5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
                title="Remove"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Floating Composer Container */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          processFiles(e.dataTransfer.files);
        }}
        className={`relative flex flex-col rounded-2xl sm:rounded-3xl bg-white/95 dark:bg-slate-900/95 border shadow-xl dark:shadow-2xl backdrop-blur-xl transition-all focus-within:border-indigo-500/80 focus-within:ring-2 focus-within:ring-indigo-500/20 ${
          isDragging ? "border-cyan-500 dark:border-cyan-400 ring-2 ring-cyan-400/30" : "border-slate-200 dark:border-slate-700/80"
        }`}
      >
        {/* Hidden File Input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,application/pdf,audio/*,video/*,text/*,.md,.json,.csv,.tsv,.ts,.tsx,.js,.jsx,.py,.sql,.yaml,.yml,.xml,.log,.docx,.xlsx,.pptx"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Text Area */}
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={1}
          className="w-full px-4 sm:px-5 pt-2.5 pb-1.5 bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none resize-none leading-snug min-h-[40px] max-h-[150px]"
        />

        {/* Bottom Bar: Action buttons & Send trigger */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 sm:px-3 py-1.5 border-t border-slate-200 dark:border-slate-800/60">
          {/* Left Buttons */}
          <div className="flex items-center gap-1.5">
            {/* Attachment Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach files"
              className="p-2 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              title="Attach Images or Documents"
            >
              <Plus className="w-4 h-4" />
            </button>

            {/* Web Search Grounding Toggle */}
            <button
              type="button"
              onClick={onToggleSearch}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition border ${
                enableSearch
                  ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-500/30"
                  : "bg-slate-100 dark:bg-slate-800/50 text-slate-600 dark:text-slate-500 border-slate-200 dark:border-slate-700/50 hover:text-slate-900 dark:hover:text-slate-300"
              }`}
              title="Live Google Search Grounding"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Search {enableSearch ? "On" : "Off"}</span>
            </button>

            {/* Strict Web-Only Gatekeeper Toggle */}
            {onToggleStrictWebOnly && (
              <button
                type="button"
                aria-pressed={strictWebOnly}
                onClick={onToggleStrictWebOnly}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition border ${
                  strictWebOnly
                    ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40"
                    : "bg-slate-100 dark:bg-slate-800/50 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700/50 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
                title="Fail closed (HTTP 422) if no live web sources or search queries are verified"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Strict Web {strictWebOnly ? "On" : "Off"}</span>
              </button>
            )}

            {/* Model Badge */}
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              <Sparkles className="w-3 h-3 text-amber-500 dark:text-amber-400" />
              <span>{activeModelName}</span>
            </span>
          </div>

          {/* Right Buttons: Voice & Send */}
          <div className="flex items-center gap-2">
            {/* Voice Input Button */}
            <button
              type="button"
              onClick={onToggleVoice}
              aria-label="Toggle voice input"
              className={`p-2 rounded-full transition ${
                isListening
                  ? "bg-rose-500 text-white animate-pulse shadow-md shadow-rose-500/40"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
              title={isListening ? "Listening... Click to stop" : "Speak message"}
            >
              {isListening ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>

            {/* Send / Stop Button */}
            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop generation"
                className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 hover:bg-rose-600 text-slate-800 dark:text-white hover:text-white flex items-center justify-center transition shadow-md"
                title="Stop generation"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!input.trim() && attachments.length === 0}
                aria-label="Send message"
                className={`w-8 h-8 rounded-full flex items-center justify-center transition shadow-md ${
                  input.trim() || attachments.length > 0
                    ? "bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-500/30"
                    : "bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed"
                }`}
                title="Send message"
              >
                <ArrowUp className="w-4 h-4 stroke-[2.5]" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="hidden sm:block text-center mt-1">
        <span className="text-[10px] text-slate-500 dark:text-slate-400">
          SARVAGYA AI can make mistakes. Verify critical facts &amp; financial quotes.
        </span>
      </div>
    </div>
  );
};
