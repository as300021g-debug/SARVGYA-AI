import React from "react";
import { Mic, X } from "lucide-react";
import { VOICE_LOCALE_OPTIONS, VoiceLocaleId } from "../lib/themeUtils";

interface SiriAuraOverlayProps {
  active: boolean;
  label?: string;
  transcript?: string;
  voiceLocale?: VoiceLocaleId;
  onChangeVoiceLocale?: (loc: VoiceLocaleId) => void;
  onDismiss?: () => void;
}

export const SiriAuraOverlay: React.FC<SiriAuraOverlayProps> = ({
  active,
  label = "Foreground Voice Listening...",
  transcript,
  voiceLocale = "en-US",
  onChangeVoiceLocale,
  onDismiss,
}) => {
  if (!active) return null;

  return (
    <div
      className="fixed inset-0 z-[70] pointer-events-none select-none overflow-hidden"
      aria-live="polite"
      data-testid="siri-aura-overlay"
    >
      {/* Glowing rainbow/iridescent edge border */}
      <div
        className="absolute inset-0 rounded-none border-[3px] border-transparent animate-pulse"
        style={{
          boxShadow:
            "inset 0 0 38px 6px rgba(56, 189, 248, 0.35), inset 0 0 72px 10px rgba(168, 85, 247, 0.28), inset 0 0 110px 12px rgba(244, 114, 182, 0.22)",
        }}
      />
      <div
        className="absolute inset-0 opacity-60"
        style={{
          background:
            "linear-gradient(90deg, rgba(34,211,238,0.12), transparent 8%, transparent 92%, rgba(232,121,249,0.12)), linear-gradient(180deg, rgba(168,85,247,0.12), transparent 8%, transparent 92%, rgba(251,146,60,0.14))",
        }}
      />

      {/* Compact bottom voice bar */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-slate-950/92 border border-cyan-500/40 text-slate-100 shadow-2xl backdrop-blur-xl max-w-lg w-[92vw] sm:w-auto">
        <span className="w-7 h-7 rounded-full bg-gradient-to-tr from-cyan-500 via-fuchsia-500 to-amber-400 flex items-center justify-center shrink-0">
          <Mic className="w-3.5 h-3.5 text-white" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-cyan-300 truncate">{label}</p>
          <p className="text-[10px] text-slate-400 truncate">
            Active browser tab only (no OS background mic)
          </p>
          {transcript && (
            <p className="text-[11px] text-slate-200 truncate mt-0.5">{transcript}</p>
          )}
        </div>
        {onChangeVoiceLocale && (
          <div className="flex items-center gap-1 shrink-0">
            {VOICE_LOCALE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeVoiceLocale(opt.id)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition ${
                  voiceLocale === opt.id
                    ? "bg-cyan-500 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:text-white"
                }`}
                title={opt.label}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Stop listening"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
