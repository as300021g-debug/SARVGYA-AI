import React, { useState } from "react";
import {
  Volume2,
  Languages,
  Play,
  Pause,
  Download,
  Copy,
  Check,
  Sparkles,
  RefreshCw,
  Globe,
  Radio,
  FileText,
  AlertCircle,
  Mic,
  MicOff,
  ArrowLeftRight,
  Trash2,
} from "lucide-react";
import {
  InterpreterTurn,
  formatInterpreterTxt,
  formatInterpreterSrt,
} from "../../lib/omniverseUtils";

export const SpeechTranslateStudio: React.FC = () => {
  const [activeTab, setActiveTab] = useState<"tts" | "translate" | "interpreter">("tts");

  // Galaxy Live Interpreter State
  const [speakerALang, setSpeakerALang] = useState<string>("English");
  const [speakerBLang, setSpeakerBLang] = useState<string>("Hindi");
  const [speakerAInput, setSpeakerAInput] = useState<string>("");
  const [speakerBInput, setSpeakerBInput] = useState<string>("");
  const [interpreterTurns, setInterpreterTurns] = useState<InterpreterTurn[]>([]);
  const [isTranslatingTurn, setIsTranslatingTurn] = useState<"A" | "B" | null>(null);
  const [listeningSpeaker, setListeningSpeaker] = useState<"A" | "B" | null>(null);
  const [interpreterError, setInterpreterError] = useState<string | null>(null);
  const recognitionRef = React.useRef<any>(null);

  // Live WebSocket Voice Interpreter State (/ws/live START_LIVE_TRANSLATE)
  const [liveWsStatus, setLiveWsStatus] = useState<"idle" | "connecting" | "connected" | "unavailable" | "error">("idle");
  const [liveWsMessage, setLiveWsMessage] = useState<string | null>(null);
  const [liveInterimText, setLiveInterimText] = useState<string>("");
  const liveWsRef = React.useRef<WebSocket | null>(null);
  const liveMicStreamRef = React.useRef<MediaStream | null>(null);
  const liveMicCtxRef = React.useRef<AudioContext | null>(null);
  const liveMicProcRef = React.useRef<ScriptProcessorNode | null>(null);
  const livePlaybackCtxRef = React.useRef<AudioContext | null>(null);
  const liveNextPlayTimeRef = React.useRef<number>(0);

  // TTS State
  const [ttsMode, setTtsMode] = useState<"single" | "multi_speaker">("single");
  const [ttsText, setTtsText] = useState<string>(
    "Welcome to SARVAGYA AI, the universal multimodal super-intelligence. All systems are operational with real server-side grounding."
  );
  const [selectedVoice, setSelectedVoice] = useState<string>("Kore");
  const [ttsStyle, setTtsStyle] = useState<string>("Clear, articulate AI companion");
  const [voiceDesign, setVoiceDesign] = useState<string>("");
  const [speaker1Name, setSpeaker1Name] = useState<string>("Aryan");
  const [speaker1Voice, setSpeaker1Voice] = useState<string>("Fenrir");
  const [speaker2Name, setSpeaker2Name] = useState<string>("Aria");
  const [speaker2Voice, setSpeaker2Voice] = useState<string>("Kore");
  const [isSynthesizingTts, setIsSynthesizingTts] = useState<boolean>(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  // Translation State
  const [sourceText, setSourceText] = useState<string>(
    "Knowledge is of no value unless you put it into practice. Through innovation, India leads the global frontier in super-intelligence."
  );
  const [targetLang, setTargetLang] = useState<string>("Hindi");
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const [translatedResult, setTranslatedResult] = useState<{
    translatedText: string;
    phoneticPronunciation?: string;
    culturalNuanceNotes?: string;
    detectedLanguage?: string;
  } | null>(null);

  const [copied, setCopied] = useState<boolean>(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [ttsEngineMode, setTtsEngineMode] = useState<"gemini-neural-wav" | "browser-webspeech-fallback" | null>(null);

  const voices = [
    { id: "Kore", label: "Kore", desc: "Warm, balanced, executive persona" },
    { id: "Fenrir", label: "Fenrir", desc: "Authoritative, resonant baritone" },
    { id: "Puck", label: "Puck", desc: "Enthusiastic, energetic, bright tone" },
    { id: "Aoede", label: "Aoede", desc: "Articulate, expressive, melodic" },
    { id: "Charon", label: "Charon", desc: "Calm, analytical, measured speech" },
  ];

  const popularLanguages = [
    "Hindi",
    "Sanskrit",
    "Spanish",
    "Japanese",
    "French",
    "German",
    "Russian",
    "Arabic",
    "Mandarin Chinese",
    "Bengali",
    "Tamil",
    "Telugu",
  ];

  const handleSynthesizeTts = async () => {
    if (!ttsText.trim()) return;
    setIsSynthesizingTts(true);
    setTtsError(null);

    try {
      const payload: Record<string, any> =
        ttsMode === "multi_speaker"
          ? {
              text: ttsText,
              style: ttsStyle,
              voiceDesign: voiceDesign.trim() || undefined,
              model: "gemini-3.8-flash-tts",
              speakers: [
                { speaker: speaker1Name.trim() || "Speaker 1", voice: speaker1Voice },
                { speaker: speaker2Name.trim() || "Speaker 2", voice: speaker2Voice },
              ],
            }
          : {
              text: ttsText,
              voice: selectedVoice,
              style: ttsStyle,
              voiceDesign: voiceDesign.trim() || undefined,
            };

      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.audioBase64) {
        const audioSrc = `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`;
        setAudioUrl(audioSrc);
        setTtsEngineMode("gemini-neural-wav");
      } else {
        if ("speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(ttsText);
          window.speechSynthesis.speak(utterance);
          setTtsEngineMode("browser-webspeech-fallback");
        } else {
          throw new Error(data.error || `Neural TTS unavailable (HTTP ${res.status})`);
        }
      }
    } catch (err: any) {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(ttsText);
        window.speechSynthesis.speak(utterance);
        setTtsEngineMode("browser-webspeech-fallback");
      } else {
        setTtsError(err?.message || "Speech synthesis failed.");
      }
    } finally {
      setIsSynthesizingTts(false);
    }
  };

  const handleTranslate = async () => {
    if (!sourceText.trim()) return;
    setIsTranslating(true);
    setTranslateError(null);

    try {
      const res = await fetch("/api/ai/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: sourceText,
          targetLanguage: targetLang,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Translation failed (HTTP ${res.status})`);
      }
      if (data.translatedText) {
        setTranslatedResult(data);
      } else {
        throw new Error("Empty translation response returned.");
      }
    } catch (err: any) {
      setTranslateError(err?.message || "Translation failed.");
    } finally {
      setIsTranslating(false);
    }
  };

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const speakTranslatedTurn = async (text: string) => {
    if (!text.trim()) return;
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice: selectedVoice }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.audioBase64) {
          const audio = new Audio(`data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`);
          await audio.play();
          return;
        }
      }
    } catch {}
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    }
  };

  const handleInterpreterTurn = async (speaker: "A" | "B", rawText: string) => {
    const clean = rawText.trim();
    if (!clean || isTranslatingTurn) return;
    const sourceLang = speaker === "A" ? speakerALang : speakerBLang;
    const targetLangChoice = speaker === "A" ? speakerBLang : speakerALang;
    setIsTranslatingTurn(speaker);
    setInterpreterError(null);
    if (speaker === "A") setSpeakerAInput("");
    else setSpeakerBInput("");

    try {
      const res = await fetch("/api/ai/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: clean,
          targetLanguage: targetLangChoice,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error || !data.translatedText) {
        throw new Error(data.error || `Translation failed (HTTP ${res.status})`);
      }
      const turn: InterpreterTurn = {
        id: `turn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speaker,
        sourceLang,
        targetLang: targetLangChoice,
        originalText: clean,
        translatedText: data.translatedText,
        timestampMs: Date.now(),
      };
      setInterpreterTurns((prev) => [...prev, turn]);
      void speakTranslatedTurn(data.translatedText);
    } catch (err: any) {
      setInterpreterError(err?.message || "Interpreter turn failed.");
    } finally {
      setIsTranslatingTurn(null);
    }
  };

  const toggleInterpreterMic = (speaker: "A" | "B") => {
    if (listeningSpeaker === speaker) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setListeningSpeaker(null);
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setInterpreterError("Browser speech recognition is unavailable; type your message instead.");
      return;
    }
    try {
      recognitionRef.current?.stop();
    } catch {}
    const langMap: Record<string, string> = {
      English: "en-US",
      Hindi: "hi-IN",
      Spanish: "es-ES",
      Japanese: "ja-JP",
      French: "fr-FR",
      German: "de-DE",
      Russian: "ru-RU",
      Arabic: "ar-SA",
      "Mandarin Chinese": "zh-CN",
      Bengali: "bn-IN",
      Tamil: "ta-IN",
      Telugu: "te-IN",
      Sanskrit: "sa-IN",
    };
    const chosenLang = speaker === "A" ? speakerALang : speakerBLang;
    const rec = new SpeechRec();
    rec.lang = langMap[chosenLang] || "en-US";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (ev: any) => {
      const spoken = ev.results?.[0]?.[0]?.transcript?.trim();
      if (spoken) {
        void handleInterpreterTurn(speaker, spoken);
      }
    };
    rec.onerror = () => setListeningSpeaker(null);
    rec.onend = () => setListeningSpeaker(null);
    recognitionRef.current = rec;
    setListeningSpeaker(speaker);
    rec.start();
  };

  const downloadInterpreterExport = (fmt: "txt" | "srt") => {
    const content = fmt === "srt" ? formatInterpreterSrt(interpreterTurns) : formatInterpreterTxt(interpreterTurns);
    if (!content) return;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `galaxy_interpreter_${Date.now()}.${fmt}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const stopLiveVoiceInterpreter = React.useCallback(() => {
    try {
      if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
        liveWsRef.current.send(JSON.stringify({ type: "STOP_LIVE_SESSION" }));
      }
      liveWsRef.current?.close();
    } catch {}
    liveWsRef.current = null;
    try {
      liveMicProcRef.current?.disconnect();
    } catch {}
    liveMicProcRef.current = null;
    try {
      liveMicCtxRef.current?.close();
    } catch {}
    liveMicCtxRef.current = null;
    if (liveMicStreamRef.current) {
      liveMicStreamRef.current.getTracks().forEach((t) => t.stop());
      liveMicStreamRef.current = null;
    }
    try {
      livePlaybackCtxRef.current?.close();
    } catch {}
    livePlaybackCtxRef.current = null;
    liveNextPlayTimeRef.current = 0;
    setLiveInterimText("");
    setLiveWsStatus((prev) => (prev === "unavailable" || prev === "error" ? prev : "idle"));
  }, []);

  React.useEffect(() => {
    return () => {
      stopLiveVoiceInterpreter();
    };
  }, [stopLiveVoiceInterpreter]);

  const schedulePcm24kAudio = (base64Pcm: string) => {
    if (!base64Pcm) return;
    try {
      if (!livePlaybackCtxRef.current) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        livePlaybackCtxRef.current = new AudioCtx({ sampleRate: 24000 });
        liveNextPlayTimeRef.current = livePlaybackCtxRef.current.currentTime;
      }
      const ctx = livePlaybackCtxRef.current;
      const bin = atob(base64Pcm);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const int16 = new Int16Array(bytes.buffer);
      const float32 = new Float32Array(int16.length);
      for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768;
      const audioBuf = ctx.createBuffer(1, float32.length, 24000);
      audioBuf.copyToChannel(float32, 0);
      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      src.connect(ctx.destination);
      const startAt = Math.max(ctx.currentTime, liveNextPlayTimeRef.current);
      src.start(startAt);
      liveNextPlayTimeRef.current = startAt + audioBuf.duration;
    } catch {}
  };

  const startLiveVoiceInterpreter = async () => {
    if (liveWsStatus === "connected" || liveWsStatus === "connecting") {
      stopLiveVoiceInterpreter();
      return;
    }

    const isoMap: Record<string, string> = {
      English: "en",
      Hindi: "hi",
      Spanish: "es",
      Japanese: "ja",
      French: "fr",
      German: "de",
      Russian: "ru",
      Arabic: "ar",
      "Mandarin Chinese": "zh",
      Bengali: "bn",
      Tamil: "ta",
      Telugu: "te",
      Sanskrit: "sa",
    };

    const sourceLanguageCode = isoMap[speakerALang] || "en";
    const targetLanguageCode = isoMap[speakerBLang] || "hi";

    setLiveWsStatus("connecting");
    setLiveWsMessage(`Connecting live translation stream (${speakerALang} -> ${speakerBLang})...`);
    setInterpreterError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      liveMicStreamRef.current = stream;

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/live`);
      liveWsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "START_LIVE_TRANSLATE",
            sourceLanguageCode,
            targetLanguageCode,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data || "{}"));
          if (msg.type === "LIVE_CONNECTED") {
            setLiveWsStatus("connected");
            setLiveWsMessage(`Live translation stream active (${speakerALang} -> ${speakerBLang}) via ${msg.model || "gemini-4-live-translate"}. Speak into your microphone.`);
            // Start 16kHz Int16 PCM capture
            const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
            const micCtx = new AudioCtx();
            liveMicCtxRef.current = micCtx;
            const source = micCtx.createMediaStreamSource(stream);
            const processor = micCtx.createScriptProcessor(4096, 1, 1);
            liveMicProcRef.current = processor;

            processor.onaudioprocess = (e) => {
              if (!liveWsRef.current || liveWsRef.current.readyState !== WebSocket.OPEN) return;
              const inputData = e.inputBuffer.getChannelData(0);
              const targetRate = 16000;
              const ratio = micCtx.sampleRate / targetRate;
              const outLen = Math.max(1, Math.floor(inputData.length / ratio));
              const pcm = new Int16Array(outLen);
              for (let i = 0; i < outLen; i++) {
                const idx = Math.min(inputData.length - 1, Math.floor(i * ratio));
                const s = Math.max(-1, Math.min(1, inputData[idx]));
                pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
              }
              const bytes = new Uint8Array(pcm.buffer);
              let bin = "";
              for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
              liveWsRef.current.send(JSON.stringify({ type: "AUDIO_FRAME", audio: btoa(bin) }));
            };

            source.connect(processor);
            processor.connect(micCtx.destination);
          } else if (msg.type === "LIVE_UNAVAILABLE") {
            setLiveWsStatus("unavailable");
            setLiveWsMessage(msg.reason || "Live WebSocket translation unavailable on this API key tier.");
            stopLiveVoiceInterpreter();
          } else if (msg.type === "INTERIM_TRANSCRIPT" && msg.text) {
            setLiveInterimText(String(msg.text));
          } else if (msg.type === "INPUT_TRANSCRIPT" && msg.text) {
            const spokenText = String(msg.text).trim();
            if (spokenText) {
              setLiveInterimText("");
              setInterpreterTurns((prev) => [
                ...prev,
                {
                  id: `ws-in-${Date.now()}`,
                  speaker: "A",
                  sourceLang: speakerALang,
                  targetLang: speakerBLang,
                  originalText: spokenText,
                  translatedText: "(Live speech received — awaiting translated output)",
                  timestampMs: Date.now(),
                },
              ]);
            }
          } else if (msg.type === "OUTPUT_TRANSCRIPT" && msg.text) {
            const outText = String(msg.text).trim();
            if (outText) {
              setInterpreterTurns((prev) => {
                const last = prev[prev.length - 1];
                if (last && last.translatedText === "(Live speech received — awaiting translated output)") {
                  return [...prev.slice(0, -1), { ...last, translatedText: outText }];
                }
                return [
                  ...prev,
                  {
                    id: `ws-out-${Date.now()}`,
                    speaker: "A",
                    sourceLang: speakerALang,
                    targetLang: speakerBLang,
                    originalText: "[Live Voice Stream]",
                    translatedText: outText,
                    timestampMs: Date.now(),
                  },
                ];
              });
            }
          } else if (msg.type === "LIVE_AUDIO" && msg.audio) {
            schedulePcm24kAudio(String(msg.audio));
          } else if (msg.type === "LIVE_CLOSED") {
            stopLiveVoiceInterpreter();
          }
        } catch {}
      };

      ws.onerror = () => {
        setLiveWsStatus("error");
        setLiveWsMessage("Live translation WebSocket connection failed.");
        stopLiveVoiceInterpreter();
      };

      ws.onclose = () => {
        if (liveWsRef.current === ws) {
          stopLiveVoiceInterpreter();
        }
      };
    } catch (err: any) {
      setLiveWsStatus("error");
      setLiveWsMessage(err?.message || "Microphone access denied or WebSocket live stream unavailable.");
      stopLiveVoiceInterpreter();
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-y-auto p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/30">
              <Volume2 className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold bg-gradient-to-r from-purple-600 via-pink-600 to-indigo-600 dark:from-purple-400 dark:via-pink-300 dark:to-indigo-400 bg-clip-text text-transparent">
              Speech Synthesis & Multilingual Translator Studio
            </h1>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Gemini Neural Text-to-Speech • WAV Audio Download • 70+ Language Cultural Nuance Translation
          </p>
        </div>

        {/* Tab Toggle */}
        <div className="flex items-center p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-semibold overflow-x-auto shadow-sm dark:shadow-none">
          <button
            type="button"
            onClick={() => setActiveTab("tts")}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
              activeTab === "tts"
                ? "bg-purple-500/15 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-500/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            Text-to-Speech (TTS)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("translate")}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
              activeTab === "translate"
                ? "bg-indigo-500/15 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Languages className="w-3.5 h-3.5" />
            Neural Translator
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("interpreter")}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
              activeTab === "interpreter"
                ? "bg-sky-500/15 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Galaxy Live Interpreter
          </button>
        </div>
      </div>

      {activeTab === "tts" && (
        /* Text-to-Speech Studio View */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Controls & Voice Selection (5 Cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm dark:shadow-none">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                  Speech Mode &amp; Voice Setup
                </span>
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-950 p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setTtsMode("single")}
                    className={`px-2 py-1 rounded-md transition ${
                      ttsMode === "single"
                        ? "bg-purple-600 text-white"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    Single Voice
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTtsMode("multi_speaker");
                      if (!ttsText.includes(":")) {
                        setTtsText(
                          `${speaker1Name}: Welcome to Sarvagya AI's multi-speaker synthesis studio.\n${speaker2Name}: Thanks! Both speakers are synthesized natively in one neural audio stream.`
                        );
                      }
                    }}
                    className={`px-2 py-1 rounded-md transition ${
                      ttsMode === "multi_speaker"
                        ? "bg-indigo-600 text-white"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    2-Speaker Podcast
                  </button>
                </div>
              </div>

              {ttsMode === "single" ? (
                <div className="grid grid-cols-1 gap-2">
                  {voices.map((v) => (
                    <div
                      key={v.id}
                      onClick={() => setSelectedVoice(v.id)}
                      className={`p-3 rounded-lg border text-xs cursor-pointer transition ${
                        selectedVoice === v.id
                          ? "bg-purple-50 dark:bg-purple-950/40 border-purple-500/60 text-purple-800 dark:text-purple-200 shadow-sm"
                          : "bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700 text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 dark:text-slate-200">{v.label}</span>
                        {selectedVoice === v.id && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-500/15 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300">
                            Active
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 mt-0.5 block">{v.desc}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-indigo-500/30 text-xs">
                  <div className="text-[11px] text-indigo-700 dark:text-indigo-300 font-semibold">
                    Multi-Speaker Configuration (gemini-3.8-flash-tts)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-1">Speaker 1 Name</label>
                      <input
                        type="text"
                        value={speaker1Name}
                        onChange={(e) => setSpeaker1Name(e.target.value)}
                        className="w-full p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-1">Speaker 1 Voice</label>
                      <select
                        aria-label="Speaker 1 voice"
                        value={speaker1Voice}
                        onChange={(e) => setSpeaker1Voice(e.target.value)}
                        className="w-full p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                      >
                        {voices.map((v) => (
                          <option key={v.id} value={v.id}>{v.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-1">Speaker 2 Name</label>
                      <input
                        type="text"
                        value={speaker2Name}
                        onChange={(e) => setSpeaker2Name(e.target.value)}
                        className="w-full p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-1">Speaker 2 Voice</label>
                      <select
                        aria-label="Speaker 2 voice"
                        value={speaker2Voice}
                        onChange={(e) => setSpeaker2Voice(e.target.value)}
                        className="w-full p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                      >
                        {voices.map((v) => (
                          <option key={v.id} value={v.id}>{v.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Voice Delivery Style:
                </label>
                <input
                  type="text"
                  value={ttsStyle}
                  onChange={(e) => setTtsStyle(e.target.value)}
                  className="w-full p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-purple-500/60"
                  placeholder="e.g. Energetic podcast host, calm meditation guide..."
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Custom Voice Design Description (Optional, Gemini 3.8):
                </label>
                <input
                  type="text"
                  value={voiceDesign}
                  onChange={(e) => setVoiceDesign(e.target.value)}
                  className="w-full p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-indigo-500/60"
                  placeholder="e.g. Crisp British narrator with steady pacing and warm timbre..."
                />
              </div>

              <button
                onClick={handleSynthesizeTts}
                disabled={isSynthesizingTts || !ttsText.trim()}
                className="w-full py-2.5 rounded-lg bg-gradient-to-r from-purple-600 via-pink-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-purple-500/20 transition"
              >
                <Play className={`w-3.5 h-3.5 fill-current ${isSynthesizingTts ? "animate-spin" : ""}`} />
                {isSynthesizingTts ? "Synthesizing Speech..." : "Generate Spoken Audio"}
              </button>
            </div>
          </div>

          {/* Script Editor & Audio Player (7 Cols) */}
          <div className="lg:col-span-7 space-y-4">
            <div className="p-5 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm dark:shadow-none">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                Script / Content to Speak
              </span>

              <textarea
                value={ttsText}
                onChange={(e) => setTtsText(e.target.value)}
                rows={6}
                className="w-full p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-purple-500/60 leading-relaxed resize-none"
                placeholder="Enter text to turn into expressive speech..."
              />

              {ttsError && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{ttsError}</span>
                </div>
              )}

              {ttsEngineMode && (
                <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px]">
                  <span className="text-slate-600 dark:text-slate-400">Active Audio Engine:</span>
                  <span
                    className={`font-semibold ${
                      ttsEngineMode === "gemini-neural-wav" ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {ttsEngineMode === "gemini-neural-wav"
                      ? "Gemini Neural WAV TTS"
                      : "Browser Web Speech Fallback (Offline / Quota)"}
                  </span>
                </div>
              )}

              {/* Spoken Audio Deliverable Player */}
              {audioUrl ? (
                <div className="p-4 rounded-xl bg-purple-50 dark:bg-slate-950 border border-purple-300 dark:border-purple-500/30 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-purple-700 dark:text-purple-300 flex items-center gap-2">
                      <Volume2 className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                      Synthesized Audio ({selectedVoice})
                    </span>
                    <a
                      href={audioUrl}
                      download={`sarvagya_speech_${selectedVoice}_${Date.now()}.wav`}
                      className="px-2.5 py-1 rounded bg-purple-100 hover:bg-purple-200 dark:bg-purple-950 dark:hover:bg-purple-900 text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-800/60 text-xs font-semibold flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" /> Download WAV
                    </a>
                  </div>

                  <audio src={audioUrl} controls autoPlay className="w-full" />
                </div>
              ) : (
                <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800/80 text-center text-xs text-slate-500 space-y-1">
                  <span>
                    {ttsEngineMode === "browser-webspeech-fallback"
                      ? "Spoken via Browser Web Speech API fallback (WAV download requires Gemini Neural TTS)."
                      : 'No audio generated yet. Click "Generate Spoken Audio" to render speech.'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === "translate" && (
        /* 70+ Multilingual Neural Translator View */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Source Text (6 Cols) */}
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Source Text (Auto-Detect)
              </span>

              <textarea
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                rows={5}
                className="w-full p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-indigo-500/60 leading-relaxed resize-none"
                placeholder="Enter text in any language..."
              />

              {/* Target Language Chips */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">Target Language:</span>
                <div className="flex flex-wrap gap-1.5">
                  {popularLanguages.map((lang) => (
                    <button
                      key={lang}
                      onClick={() => setTargetLang(lang)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                        targetLang === lang
                          ? "bg-indigo-500/15 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/50"
                          : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-950 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              </div>

              <button
                onClick={handleTranslate}
                disabled={isTranslating || !sourceText.trim()}
                className="w-full py-2.5 rounded-lg bg-gradient-to-r from-indigo-600 via-sky-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/20 transition"
              >
                <Languages className={`w-3.5 h-3.5 ${isTranslating ? "animate-spin" : ""}`} />
                {isTranslating ? "Translating with Nuance..." : `Translate to ${targetLang}`}
              </button>
            </div>
          </div>

          {/* Translation Result & Nuance (6 Cols) */}
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 min-h-[360px] flex flex-col space-y-4 shadow-sm dark:shadow-none">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Languages className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                  Neural Translation ({targetLang})
                </span>

                {translatedResult?.translatedText && (
                  <button
                    onClick={() => copyText(translatedResult.translatedText)}
                    className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] text-slate-700 dark:text-slate-300 flex items-center gap-1 border border-slate-200 dark:border-slate-700"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                )}
              </div>

              {translateError && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{translateError}</span>
                </div>
              )}

              {isTranslating ? (
                <div className="flex-1 flex flex-col items-center justify-center space-y-2 py-16">
                  <div className="w-8 h-8 border-4 border-indigo-500/20 border-t-indigo-500 dark:border-t-indigo-400 rounded-full animate-spin" />
                  <span className="text-xs text-slate-600 dark:text-slate-400">Processing linguistic nuance...</span>
                </div>
              ) : translatedResult ? (
                <div className="space-y-4 text-xs">
                  {/* Translated Text Block */}
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed font-sans">
                      {translatedResult.translatedText}
                    </p>
                  </div>

                  {/* Phonetic Pronunciation */}
                  {translatedResult.phoneticPronunciation && (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] uppercase font-bold text-cyan-700 dark:text-cyan-400 block mb-1">
                        Phonetic Pronunciation Guide
                      </span>
                      <p className="text-slate-700 dark:text-slate-300 font-mono italic">
                        {translatedResult.phoneticPronunciation}
                      </p>
                    </div>
                  )}

                  {/* Cultural Nuance Notes */}
                  {translatedResult.culturalNuanceNotes && (
                    <div className="p-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-900/40">
                      <span className="text-[10px] uppercase font-bold text-indigo-700 dark:text-indigo-300 block mb-1">
                        Cultural Context & Linguistic Nuance
                      </span>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        {translatedResult.culturalNuanceNotes}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-500 space-y-1">
                  <Globe className="w-8 h-8 text-slate-400 dark:text-slate-700" />
                  <span className="text-xs">Translation output will appear here.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === "interpreter" && (
        /* Galaxy Live Interpreter Split-Screen Conversation */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs shadow-sm dark:shadow-none">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-slate-600 dark:text-slate-400 font-medium">Speaker A</label>
              <select
                aria-label="Speaker A language"
                value={speakerALang}
                onChange={(e) => setSpeakerALang(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                {["English", ...popularLanguages].map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  const prevA = speakerALang;
                  setSpeakerALang(speakerBLang);
                  setSpeakerBLang(prevA);
                }}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-sky-700 dark:text-sky-300 border border-slate-200 dark:border-slate-700"
                aria-label="Swap speaker languages"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>

              <label className="text-slate-600 dark:text-slate-400 font-medium">Speaker B</label>
              <select
                aria-label="Speaker B language"
                value={speakerBLang}
                onChange={(e) => setSpeakerBLang(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                {["English", ...popularLanguages].map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadInterpreterExport("txt")}
                disabled={interpreterTurns.length === 0}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-800 dark:text-slate-200 flex items-center gap-1 whitespace-nowrap shrink-0 border border-slate-200 dark:border-slate-700"
              >
                <Download className="w-3.5 h-3.5" /> Export .TXT
              </button>
              <button
                type="button"
                onClick={() => downloadInterpreterExport("srt")}
                disabled={interpreterTurns.length === 0}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-sky-700 dark:text-sky-300 flex items-center gap-1 whitespace-nowrap shrink-0 border border-slate-200 dark:border-slate-700"
              >
                <Download className="w-3.5 h-3.5" /> Export .SRT
              </button>
              <button
                type="button"
                onClick={() => setInterpreterTurns([])}
                disabled={interpreterTurns.length === 0}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950 disabled:opacity-40 text-slate-700 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-1 border border-slate-200 dark:border-slate-700"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear
              </button>
            </div>
          </div>

          {/* Live WebSocket Voice Interpreter Panel (/ws/live START_LIVE_TRANSLATE) */}
          <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900/70 border border-sky-500/30 space-y-2.5 shadow-sm dark:shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" />
                  <span>Live WebSocket Voice Interpreter ({speakerALang} &rarr; {speakerBLang})</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Streams 16kHz PCM microphone audio to Gemini Live Translation and plays synthesized translated speech.
                </p>
              </div>
              <button
                type="button"
                onClick={startLiveVoiceInterpreter}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shrink-0 ${
                  liveWsStatus === "connected" || liveWsStatus === "connecting"
                    ? "bg-rose-600 hover:bg-rose-500 text-white"
                    : "bg-sky-600 hover:bg-sky-500 text-white"
                }`}
              >
                {liveWsStatus === "connected" || liveWsStatus === "connecting" ? (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    <span>{liveWsStatus === "connecting" ? "Connecting..." : "Stop Live Stream"}</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span>Start Live Voice Stream</span>
                  </>
                )}
              </button>
            </div>

            {liveWsMessage && (
              <div
                className={`px-3 py-2 rounded-lg text-[11px] border ${
                  liveWsStatus === "connected"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                    : liveWsStatus === "unavailable" || liveWsStatus === "error"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300"
                    : "bg-slate-100 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {liveWsMessage}
              </div>
            )}

            {liveInterimText && (
              <div className="px-3 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-[11px] font-mono text-sky-700 dark:text-sky-300">
                Interim: {liveInterimText}
              </div>
            )}
          </div>

          {interpreterError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{interpreterError}</span>
            </div>
          )}

          {/* Split-Screen Speaker Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Speaker A Pane */}
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sky-700 dark:text-sky-300">
                  Speaker A ({speakerALang})
                </span>
                <button
                  type="button"
                  onClick={() => toggleInterpreterMic("A")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    listeningSpeaker === "A"
                      ? "bg-rose-600 text-white"
                      : "bg-sky-600 hover:bg-sky-500 text-white"
                  }`}
                >
                  {listeningSpeaker === "A" ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  {listeningSpeaker === "A" ? "Stop Mic" : `Speak ${speakerALang}`}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={speakerAInput}
                  onChange={(e) => setSpeakerAInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleInterpreterTurn("A", speakerAInput)}
                  placeholder={`Type or dictate in ${speakerALang}...`}
                  className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={() => handleInterpreterTurn("A", speakerAInput)}
                  disabled={!speakerAInput.trim() || isTranslatingTurn !== null}
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-bold whitespace-nowrap shrink-0"
                >
                  {isTranslatingTurn === "A" ? "Translating..." : `-> ${speakerBLang}`}
                </button>
              </div>
            </div>

            {/* Speaker B Pane */}
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                  Speaker B ({speakerBLang})
                </span>
                <button
                  type="button"
                  onClick={() => toggleInterpreterMic("B")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    listeningSpeaker === "B"
                      ? "bg-rose-600 text-white"
                      : "bg-indigo-600 hover:bg-indigo-500 text-white"
                  }`}
                >
                  {listeningSpeaker === "B" ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  {listeningSpeaker === "B" ? "Stop Mic" : `Speak ${speakerBLang}`}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={speakerBInput}
                  onChange={(e) => setSpeakerBInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleInterpreterTurn("B", speakerBInput)}
                  placeholder={`Type or dictate in ${speakerBLang}...`}
                  className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => handleInterpreterTurn("B", speakerBInput)}
                  disabled={!speakerBInput.trim() || isTranslatingTurn !== null}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold whitespace-nowrap shrink-0"
                >
                  {isTranslatingTurn === "B" ? "Translating..." : `-> ${speakerALang}`}
                </button>
              </div>
            </div>
          </div>

          {/* Live Interpreter Transcript Feed */}
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 min-h-[260px] space-y-3 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Two-Way Live Transcript ({interpreterTurns.length} turns)
              </span>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                Auto-Spoken via Neural TTS
              </span>
            </div>

            {interpreterTurns.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Speak or type in either Speaker A or Speaker B above to start live two-way translation.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {interpreterTurns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`p-3 rounded-lg border text-xs space-y-1 ${
                      turn.speaker === "A"
                        ? "bg-sky-50 dark:bg-sky-950/25 border-sky-200 dark:border-sky-800/40"
                        : "bg-indigo-50 dark:bg-indigo-950/25 border-indigo-200 dark:border-indigo-800/40"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        Speaker {turn.speaker} ({turn.sourceLang} &rarr; {turn.targetLang})
                      </span>
                      <button
                        type="button"
                        onClick={() => speakTranslatedTurn(turn.translatedText)}
                        className="text-sky-700 hover:text-sky-600 dark:text-sky-300 dark:hover:text-sky-200 flex items-center gap-1"
                      >
                        <Volume2 className="w-3 h-3" /> Replay
                      </button>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">{turn.originalText}</p>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{turn.translatedText}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
