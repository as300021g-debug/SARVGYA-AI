import React, { useEffect, useState } from "react";
import { Mic, MicOff, Volume2, VolumeX } from "lucide-react";

interface VoiceWaveformProps {
  isListening: boolean;
  isSpeaking: boolean;
  onToggleListen: () => void;
  onStopSpeaking: () => void;
  lang?: string;
}

export const VoiceWaveform: React.FC<VoiceWaveformProps> = ({
  isListening,
  isSpeaking,
  onToggleListen,
  onStopSpeaking,
  lang = "en-US",
}) => {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (!isListening && !isSpeaking) return;

    const interval = setInterval(() => {
      setPhase((p) => (p + 0.45) % (Math.PI * 2));
    }, 80);

    return () => clearInterval(interval);
  }, [isListening, isSpeaking]);

  const bars = [0, 1, 2, 3, 4, 5, 6].map((idx) => {
    if (!isListening && !isSpeaking) return 6;
    const min = 8;
    const span = isSpeaking ? 44 : 34;
    const envelope = 1 - Math.abs(idx - 3) * 0.14;
    return Math.round(min + span * envelope * (0.5 + 0.5 * Math.sin(phase + idx * 0.85)));
  });

  return (
    <div className="flex items-center gap-1.5 sm:gap-3 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full bg-white/90 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/60 shadow-lg backdrop-blur-md shrink-0">
      {/* Animated bars */}
      <div className={`${isListening || isSpeaking ? "flex" : "hidden sm:flex"} items-center gap-1 h-5 sm:h-6 px-0.5 sm:px-1`}>
        {bars.map((height, i) => (
          <div
            key={i}
            className={`w-1 rounded-full transition-all duration-100 ${
              isSpeaking
                ? "bg-gradient-to-t from-emerald-500 to-teal-300 shadow-[0_0_8px_rgba(20,184,166,0.5)]"
                : isListening
                ? "bg-gradient-to-t from-blue-500 to-purple-400 shadow-[0_0_8px_rgba(99,102,241,0.5)]"
                : "bg-slate-300 dark:bg-slate-600"
            }`}
            style={{
              height: `${isListening || isSpeaking ? height : 6}px`,
            }}
          />
        ))}
      </div>

      {/* Status label */}
      <span className={`${isListening || isSpeaking ? "inline" : "hidden xl:inline"} text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap`}>
        {isSpeaking
          ? "Speaking..."
          : isListening
          ? "Listening..."
          : "Voice Assistant"}
      </span>

      {/* Action button */}
      {isSpeaking ? (
        <button
          type="button"
          onClick={onStopSpeaking}
          className="p-1 rounded-full bg-rose-500/15 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25 dark:hover:bg-rose-500/30 transition text-xs flex items-center gap-1 px-2"
          title="Stop reading aloud"
        >
          <VolumeX className="w-3.5 h-3.5" />
          <span>Stop</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={onToggleListen}
          className={`p-1.5 rounded-full transition ${
            isListening
              ? "bg-red-500 text-white animate-pulse shadow-md shadow-red-500/30"
              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          }`}
          title={isListening ? "Stop listening" : "Start speaking"}
        >
          {isListening ? (
            <MicOff className="w-3.5 h-3.5" />
          ) : (
            <Mic className="w-3.5 h-3.5" />
          )}
        </button>
      )}
    </div>
  );
};
