import React, { useState, useRef, useEffect } from "react";
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Camera,
  Video,
  Radio,
  Sparkles,
  RefreshCw,
  User,
  Activity,
  Headphones,
  Settings2,
  AlertCircle,
  Play,
  Square,
  Monitor,
  Languages,
} from "lucide-react";
import { detectWakeWord } from "../../lib/omniverseUtils";
import {
  VoiceLocaleId,
  VOICE_LOCALE_OPTIONS,
  normalizeVoiceLocale,
} from "../../lib/themeUtils";

interface CaptionItem {
  id: string;
  sender: "user" | "agent";
  text: string;
  timestamp: string;
}

export const LiveVoiceAgent: React.FC = () => {
  const [isActive, setIsActive] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isWakeWordEnabled, setIsWakeWordEnabled] = useState(false);
  const [lastWakeWord, setLastWakeWord] = useState<string | null>(null);
  const [selectedVoice, setSelectedVoice] = useState<string>("Kore");
  const [liveModel, setLiveModel] = useState<"gemini-4-live" | "gemini-3.8-live">("gemini-4-live");
  const [liveThinkingLevel, setLiveThinkingLevel] = useState<"MINIMAL" | "LOW" | "MEDIUM" | "HIGH">("MINIMAL");
  const liveModelRef = useRef<"gemini-4-live" | "gemini-3.8-live">("gemini-4-live");
  const liveThinkingLevelRef = useRef<"MINIMAL" | "LOW" | "MEDIUM" | "HIGH">("MINIMAL");
  useEffect(() => {
    liveModelRef.current = liveModel;
  }, [liveModel]);
  useEffect(() => {
    liveThinkingLevelRef.current = liveThinkingLevel;
  }, [liveThinkingLevel]);
  const [voiceLocale, setVoiceLocale] = useState<VoiceLocaleId>(() => {
    try {
      return normalizeVoiceLocale(localStorage.getItem("sarvagya_voice_locale_v1"));
    } catch {
      return "en-US";
    }
  });
  const [captions, setCaptions] = useState<CaptionItem[]>([]);
  const [currentSpeech, setCurrentSpeech] = useState<string>("");
  const [agentSpeaking, setAgentSpeaking] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>("Standby • Ready to activate");
  const [engineMode, setEngineMode] = useState<"gemini-live-duplex" | "http-chat-tts-fallback" | "standby">("standby");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [audioLevel, setAudioLevel] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const visionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const wakeRecRef = useRef<any>(null);
  const isWakeWordEnabledRef = useRef<boolean>(false);
  const wsRef = useRef<WebSocket | null>(null);
  const visionIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const scheduledSourcesRef = useRef<AudioBufferSourceNode[]>([]);

  // Refs synced with reactive UI state so audio/WS callbacks never see stale closures
  const isActiveRef = useRef<boolean>(false);
  const isMicMutedRef = useRef<boolean>(false);
  const isSpeakerMutedRef = useRef<boolean>(false);
  const isLiveDuplexRef = useRef<boolean>(false);
  const selectedVoiceRef = useRef<string>("Kore");
  const voiceLocaleRef = useRef<VoiceLocaleId>(voiceLocale);

  useEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  useEffect(() => {
    isSpeakerMutedRef.current = isSpeakerMuted;
  }, [isSpeakerMuted]);

  useEffect(() => {
    selectedVoiceRef.current = selectedVoice;
  }, [selectedVoice]);

  useEffect(() => {
    voiceLocaleRef.current = voiceLocale;
    try {
      localStorage.setItem("sarvagya_voice_locale_v1", voiceLocale);
    } catch {}
    if (recognitionRef.current) {
      recognitionRef.current.lang = voiceLocale;
    }
    if (wakeRecRef.current) {
      wakeRecRef.current.lang = voiceLocale;
    }
  }, [voiceLocale]);

  const voices = [
    { id: "Kore", label: "Kore (Harmonic & Articulate)", gender: "Female", pitch: "Balanced" },
    { id: "Fenrir", label: "Fenrir (Authoritative & Deep)", gender: "Male", pitch: "Deep" },
    { id: "Puck", label: "Puck (Energetic & Dynamic)", gender: "Neutral", pitch: "Bright" },
    { id: "Aoede", label: "Aoede (Melodic & Warm)", gender: "Female", pitch: "Warm" },
    { id: "Charon", label: "Charon (Calm & Stoic)", gender: "Male", pitch: "Baritone" },
  ];

  const int16ToBase64 = (bytes: Uint8Array): string => {
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  };

  const clearScheduledAudio = () => {
    for (const src of scheduledSourcesRef.current) {
      try {
        src.stop();
      } catch {}
    }
    scheduledSourcesRef.current = [];
    if (outputAudioCtxRef.current) {
      nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    setAgentSpeaking(false);
  };

  const playPcm24kChunk = async (base64Pcm: string) => {
    if (isSpeakerMutedRef.current || !base64Pcm) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!outputAudioCtxRef.current) {
        outputAudioCtxRef.current = new AudioCtx({ sampleRate: 24000 });
        nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
      }
      const ctx = outputAudioCtxRef.current;
      if (ctx.state === "suspended") {
        await ctx.resume();
      }

      const bin = atob(base64Pcm);
      const len = bin.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);

      const sampleCount = Math.floor(bytes.byteLength / 2);
      if (sampleCount <= 0) return;
      const int16 = new Int16Array(bytes.buffer, 0, sampleCount);
      const float32 = new Float32Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) {
        float32[i] = int16[i] / 32768;
      }

      const audioBuffer = ctx.createBuffer(1, sampleCount, 24000);
      audioBuffer.getChannelData(0).set(float32);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      const startAt = Math.max(now, nextStartTimeRef.current);
      source.start(startAt);
      nextStartTimeRef.current = startAt + audioBuffer.duration;
      scheduledSourcesRef.current.push(source);
      setAgentSpeaking(true);

      source.onended = () => {
        scheduledSourcesRef.current = scheduledSourcesRef.current.filter((s) => s !== source);
        if (scheduledSourcesRef.current.length === 0) {
          setAgentSpeaking(false);
        }
      };
    } catch {
      // Ignore transient decode failure
    }
  };

  const appendLiveCaption = (sender: "user" | "agent", delta: string) => {
    const cleaned = delta;
    if (!cleaned.trim()) return;
    setCaptions((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.sender === sender && last.id.startsWith("stream-")) {
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          text: `${last.text}${last.text.endsWith(" ") || cleaned.startsWith(" ") ? "" : " "}${cleaned.trim()}`,
          timestamp: new Date().toLocaleTimeString(),
        };
        return updated;
      }
      return [
        ...prev,
        {
          id: `stream-${sender}-${Date.now()}`,
          sender,
          text: cleaned.trim(),
          timestamp: new Date().toLocaleTimeString(),
        },
      ];
    });
  };

  // Start / Stop Live Session
  const toggleLiveSession = async () => {
    if (isActive) {
      stopLiveSession();
    } else {
      await startLiveSession();
    }
  };

  const stopSpeechRecognition = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if recognition already halted
      }
      recognitionRef.current = null;
    }
  };

  const startSpeechRecognition = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec || recognitionRef.current || isLiveDuplexRef.current) return;

    try {
      const recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = voiceLocaleRef.current;

      recognition.onresult = (event: any) => {
        if (isLiveDuplexRef.current) return;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0]?.transcript?.trim();
          if (!transcript) continue;
          if (event.results[i].isFinal) {
            sendVoiceQuery(transcript);
          } else {
            setStatusMessage(`Hearing: "${transcript.slice(0, 48)}${transcript.length > 48 ? "..." : ""}"`);
          }
        }
      };

      recognition.onerror = () => {
        // Keep session active via text prompt even if browser speech recognizer declines
      };

      recognition.onend = () => {
        recognitionRef.current = null;
      };

      recognition.start();
      recognitionRef.current = recognition;
    } catch {
      recognitionRef.current = null;
    }
  };

  const connectLiveWebSocket = (voiceName: string) => {
    try {
      const proto = window.location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${proto}://${window.location.host}/ws/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "START_LIVE_SESSION",
            model: liveModelRef.current,
            thinkingLevel: liveThinkingLevelRef.current,
            voice: voiceName,
            systemInstruction:
              "You are SARVAGYA Live Voice & Vision Agent. Speak concisely, clearly, and conversationally.",
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "LIVE_CONNECTED") {
            isLiveDuplexRef.current = true;
            setEngineMode("gemini-live-duplex");
            stopSpeechRecognition();
            setStatusMessage(`Gemini Live Duplex Active (${msg.voice || voiceName}) • 16kHz/24kHz PCM`);
          } else if (msg.type === "LIVE_AUDIO" && msg.audio) {
            playPcm24kChunk(msg.audio);
          } else if (msg.type === "INPUT_TRANSCRIPT" && msg.text) {
            appendLiveCaption("user", msg.text);
          } else if (msg.type === "OUTPUT_TRANSCRIPT" && msg.text) {
            appendLiveCaption("agent", msg.text);
          } else if (msg.type === "INTERRUPTED") {
            clearScheduledAudio();
            setStatusMessage(`Barge-in interrupted • Listening (${selectedVoiceRef.current})`);
          } else if (msg.type === "TURN_COMPLETE") {
            setCaptions((prev) =>
              prev.map((c) => (c.id.startsWith("stream-") ? { ...c, id: `done-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` } : c))
            );
          } else if (msg.type === "LIVE_UNAVAILABLE" || msg.type === "LIVE_CLOSED") {
            const wasDuplex = isLiveDuplexRef.current;
            isLiveDuplexRef.current = false;
            if (isActiveRef.current) {
              setEngineMode("http-chat-tts-fallback");
              setStatusMessage(
                wasDuplex
                  ? `HTTP Chat + Neural TTS Fallback (${selectedVoiceRef.current}) • ${msg.reason || "Live socket closed"}`
                  : `HTTP Chat + Neural TTS Fallback (${selectedVoiceRef.current})`
              );
              if (!isMicMutedRef.current) startSpeechRecognition();
            }
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onerror = () => {
        isLiveDuplexRef.current = false;
        if (isActiveRef.current) {
          setEngineMode("http-chat-tts-fallback");
          setStatusMessage(`HTTP Chat + Neural TTS Fallback (${selectedVoiceRef.current})`);
          if (!isMicMutedRef.current) startSpeechRecognition();
        }
      };

      ws.onclose = () => {
        isLiveDuplexRef.current = false;
        if (isActiveRef.current) {
          setEngineMode("http-chat-tts-fallback");
          if (!isMicMutedRef.current) startSpeechRecognition();
        }
      };
    } catch {
      isLiveDuplexRef.current = false;
      setEngineMode("http-chat-tts-fallback");
    }
  };

  const startLiveSession = async () => {
    try {
      setVoiceError(null);
      setStatusMessage("Connecting to SARVAGYA Gemini 4 Live Multimodal Engine...");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: 16000 });
      audioContextRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      // Capture 16kHz PCM audio frames when WS Live duplex is active
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;
      processor.onaudioprocess = (ev) => {
        if (!isLiveDuplexRef.current || isMicMutedRef.current) return;
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;

        const input = ev.inputBuffer.getChannelData(0);
        const pcm16 = new Int16Array(input.length);
        for (let i = 0; i < input.length; i++) {
          const s = Math.max(-1, Math.min(1, input[i]));
          pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }
        const b64 = int16ToBase64(new Uint8Array(pcm16.buffer));
        ws.send(JSON.stringify({ type: "AUDIO_FRAME", audio: b64 }));
      };
      source.connect(processor);
      processor.connect(ctx.destination);

      isActiveRef.current = true;
      setIsActive(true);
      setEngineMode("http-chat-tts-fallback");
      setStatusMessage(`Connecting Live Duplex (${selectedVoice})...`);
      drawWaveform();
      connectLiveWebSocket(selectedVoice);

      setCaptions((prev) => [
        ...prev,
        {
          id: "greet-" + Date.now(),
          sender: "agent",
          text: `SARVAGYA Live Agent active with voice profile '${selectedVoice}'. Speak into your microphone or enter a prompt below.`,
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
    } catch (err: any) {
      setEngineMode("standby");
      setVoiceError("Audio permission unavailable: " + err.message);
      setStatusMessage("Audio permission unavailable — text queries still supported via HTTP fallback");
    }
  };

  const stopLiveSession = () => {
    isActiveRef.current = false;
    isLiveDuplexRef.current = false;
    stopSpeechRecognition();
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "STOP_LIVE_SESSION" }));
        }
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }
    clearScheduledAudio();
    if (outputAudioCtxRef.current) {
      outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {}
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    stopCamera();
    setIsActive(false);
    setEngineMode("standby");
    setAgentSpeaking(false);
    setAudioLevel(0);
    setStatusMessage("Session ended • Ready to reconnect");
  };

  const toggleMicMute = () => {
    const nextMuted = !isMicMuted;
    isMicMutedRef.current = nextMuted;
    setIsMicMuted(nextMuted);
    if (micStreamRef.current) {
      micStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
    }
    if (nextMuted) {
      stopSpeechRecognition();
      setStatusMessage(`Microphone Muted (${selectedVoice})`);
    } else if (isActive) {
      if (!isLiveDuplexRef.current) startSpeechRecognition();
      setStatusMessage(
        isLiveDuplexRef.current
          ? `Gemini 4 Live Duplex (${selectedVoice}) • Listening`
          : `HTTP Fallback Active (${selectedVoice}) • Listening`
      );
    }
  };

  const toggleSpeakerMute = () => {
    const nextMuted = !isSpeakerMuted;
    isSpeakerMutedRef.current = nextMuted;
    setIsSpeakerMuted(nextMuted);
    if (nextMuted) {
      clearScheduledAudio();
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setAgentSpeaking(false);
      if (isActive) {
        setStatusMessage(`Live Voice Active (${selectedVoice}) • Speaker Muted`);
      }
    } else if (isActive) {
      setStatusMessage(`Live Voice Active (${selectedVoice}) • Listening`);
    }
  };

  const startVisionFramePump = () => {
    if (visionIntervalRef.current) clearInterval(visionIntervalRef.current);
    visionIntervalRef.current = setInterval(() => {
      const video = videoRef.current;
      const ws = wsRef.current;
      if (!video || !ws || ws.readyState !== WebSocket.OPEN || !isLiveDuplexRef.current) return;
      if (!visionCanvasRef.current) {
        visionCanvasRef.current = document.createElement("canvas");
      }
      const c = visionCanvasRef.current;
      c.width = video.videoWidth || 640;
      c.height = video.videoHeight || 480;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL("image/jpeg", 0.7);
      const b64 = dataUrl.split(",")[1];
      if (b64) {
        ws.send(JSON.stringify({ type: "VISION_FRAME", imageBase64: b64 }));
      }
    }, 1000);
  };

  const toggleCamera = async () => {
    if (isCameraActive) {
      stopCamera();
    } else {
      stopCamera();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
        cameraStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
        }
        setIsCameraActive(true);
        setIsScreenSharing(false);
        startVisionFramePump();
      } catch (err: any) {
        setStatusMessage("Camera access error: " + err.message);
      }
    }
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      stopCamera();
    } else {
      stopCamera();
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        cameraStreamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        if (track) {
          track.onended = () => stopCamera();
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
        }
        setIsScreenSharing(true);
        setIsCameraActive(false);
        startVisionFramePump();
      } catch (err: any) {
        setStatusMessage("Screen share canceled or unavailable: " + err.message);
      }
    }
  };

  const stopCamera = () => {
    if (visionIntervalRef.current) {
      clearInterval(visionIntervalRef.current);
      visionIntervalRef.current = null;
    }
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setIsScreenSharing(false);
  };

  const stopWakeWordListener = () => {
    isWakeWordEnabledRef.current = false;
    setIsWakeWordEnabled(false);
    if (wakeRecRef.current) {
      try {
        wakeRecRef.current.onend = null;
        wakeRecRef.current.stop();
      } catch {}
      wakeRecRef.current = null;
    }
  };

  const toggleWakeWordListener = () => {
    if (isWakeWordEnabled) {
      stopWakeWordListener();
      setStatusMessage("Wake-word listener off");
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceError("Browser SpeechRecognition unavailable for wake-word listener.");
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang = voiceLocaleRef.current;
      rec.onresult = (ev: any) => {
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          if (!ev.results[i].isFinal) continue;
          const phrase = ev.results[i][0]?.transcript?.trim() || "";
          const match = detectWakeWord(phrase);
          if (match.matched) {
            setLastWakeWord(match.wakeWord || "sarvagya");
            setTimeout(() => setLastWakeWord(null), 3500);
            if (!isActiveRef.current) {
              void startLiveSession();
            }
            if (match.trailingCommand) {
              void sendVoiceQuery(match.trailingCommand);
            } else {
              setStatusMessage(`Wake word "${match.wakeWord}" detected — listening`);
            }
          }
        }
      };
      rec.onend = () => {
        if (isWakeWordEnabledRef.current) {
          try {
            rec.start();
          } catch {}
        }
      };
      rec.onerror = () => {
        stopWakeWordListener();
      };
      isWakeWordEnabledRef.current = true;
      setIsWakeWordEnabled(true);
      wakeRecRef.current = rec;
      rec.start();
      setStatusMessage('Wake-word listener active ("Hey Omni", "Hey Google", "Hey Siri", "Alexa")');
    } catch (err: any) {
      setVoiceError("Wake-word init error: " + err?.message);
    }
  };

  // Real-Time Audio Waveform Visualizer
  const drawWaveform = () => {
    const canvas = canvasRef.current;
    if (!canvas || !analyserRef.current) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const bufferLength = analyserRef.current.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const render = () => {
      animationFrameRef.current = requestAnimationFrame(render);
      analyserRef.current!.getByteFrequencyData(dataArray);

      let sum = 0;
      for (let i = 0; i < bufferLength; i++) {
        sum += dataArray[i];
      }
      const avg = sum / bufferLength;
      setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const barWidth = (canvas.width / bufferLength) * 2.2;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        const barHeight = (dataArray[i] / 255) * canvas.height * 0.9;

        const gradient = ctx.createLinearGradient(0, canvas.height, 0, 0);
        gradient.addColorStop(0, "#06b6d4");
        gradient.addColorStop(0.5, "#3b82f6");
        gradient.addColorStop(1, "#a855f7");

        ctx.fillStyle = gradient;
        ctx.fillRect(x, canvas.height - barHeight, barWidth - 1, barHeight);
        x += barWidth;
      }
    };

    render();
  };

  // Barge-in interruption
  const handleBargeIn = () => {
    clearScheduledAudio();
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setStatusMessage("Barge-in detected • Agent audio halted, listening to Commander.");
  };

  // Send spoken or typed voice query through WebSocket Live Duplex OR Gemini + Neural TTS HTTP pipeline
  const sendVoiceQuery = async (queryText: string) => {
    if (!queryText.trim()) return;

    setCaptions((prev) => [
      ...prev,
      {
        id: "user-" + Date.now(),
        sender: "user",
        text: queryText,
        timestamp: new Date().toLocaleTimeString(),
      },
    ]);

    if (isLiveDuplexRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
      setVoiceError(null);
      setStatusMessage("Streaming turn via Gemini 3.8 Live Duplex...");
      wsRef.current.send(JSON.stringify({ type: "LIVE_TEXT", text: queryText }));
      return;
    }

    if (engineMode === "standby") {
      setEngineMode("http-chat-tts-fallback");
    }
    setAgentSpeaking(true);
    setVoiceError(null);
    setStatusMessage("Processing neural voice response...");
    const startMs = performance.now();

    try {
      const chatRes = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: queryText,
          allowFallback: true,
          systemInstruction:
            "You are SARVAGYA Live Voice Agent. Keep verbal answers concise, punchy, spoken-friendly, conversational, and direct (under 60 words).",
        }),
      });

      const chatData = await chatRes.json().catch(() => ({}));
      if (!chatRes.ok || chatData.error || !chatData.reply) {
        throw new Error(chatData.error || `Voice AI request failed (HTTP ${chatRes.status})`);
      }
      const reply = chatData.reply;
      setLatencyMs(Math.max(1, Math.round(performance.now() - startMs)));

      setCaptions((prev) => [
        ...prev,
        {
          id: "agent-" + Date.now(),
          sender: "agent",
          text: reply,
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);

      if (!isSpeakerMutedRef.current) {
        let playedNeural = false;
        try {
          const ttsRes = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: reply, voice: selectedVoiceRef.current }),
          });
          if (ttsRes.ok) {
            const ttsData = await ttsRes.json();
            if (ttsData.audioBase64 && !isSpeakerMutedRef.current) {
              if (activeAudioRef.current) {
                activeAudioRef.current.pause();
              }
              const audio = new Audio(
                `data:${ttsData.mimeType || "audio/wav"};base64,${ttsData.audioBase64}`
              );
              activeAudioRef.current = audio;
              audio.onended = () => {
                activeAudioRef.current = null;
                setAgentSpeaking(false);
                setStatusMessage(
                  isActiveRef.current ? `HTTP Fallback Active (${selectedVoiceRef.current}) • Listening` : "Ready"
                );
              };
              audio.onerror = () => {
                activeAudioRef.current = null;
                setAgentSpeaking(false);
              };
              await audio.play();
              playedNeural = true;
            }
          }
        } catch {
          playedNeural = false;
        }

        if (!playedNeural && !isSpeakerMutedRef.current && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(reply);
          utterance.lang = voiceLocaleRef.current;
          utterance.rate = 1.05;
          utterance.onend = () => {
            setAgentSpeaking(false);
            setStatusMessage(
              isActiveRef.current ? `HTTP Fallback Active (${selectedVoiceRef.current}) • Listening` : "Ready"
            );
          };
          window.speechSynthesis.speak(utterance);
        } else if (!playedNeural) {
          setAgentSpeaking(false);
          setStatusMessage(
            isActiveRef.current
              ? `HTTP Fallback Active (${selectedVoiceRef.current}) • ${isSpeakerMutedRef.current ? "Muted Speaker" : "Listening"}`
              : "Ready"
          );
        }
      } else {
        setAgentSpeaking(false);
        setStatusMessage(isActiveRef.current ? `Live Voice Active (${selectedVoiceRef.current}) • Muted Speaker` : "Ready");
      }
    } catch (err: any) {
      setAgentSpeaking(false);
      const errMsg = err?.message || "Voice request failed — please retry.";
      setVoiceError(errMsg);
      setStatusMessage("Voice request failed — retry ready");
      setCaptions((prev) => [
        ...prev,
        {
          id: "err-" + Date.now(),
          sender: "agent",
          text: `Voice processing unavailable: ${errMsg}`,
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
    }
  };

  useEffect(() => {
    return () => {
      stopWakeWordListener();
      stopLiveSession();
    };
  }, []);

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-y-auto p-4 md:p-6 space-y-6">
      {/* Header & Status Indicator */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="p-2 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30">
              <Radio className={`w-5 h-5 ${isActive ? "text-cyan-600 dark:text-cyan-400" : ""}`} />
            </span>
            <h1 className="text-xl font-bold bg-gradient-to-r from-cyan-600 via-sky-600 to-indigo-600 dark:from-cyan-400 dark:via-sky-300 dark:to-indigo-400 bg-clip-text text-transparent">
              Live Real-Time Voice & Vision Agent
            </h1>
            <span
              data-testid="live-engine-badge"
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                engineMode === "gemini-live-duplex"
                  ? "bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                  : engineMode === "http-chat-tts-fallback"
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800"
              }`}
            >
              {engineMode === "gemini-live-duplex"
                ? "Gemini 4 Live Duplex"
                : engineMode === "http-chat-tts-fallback"
                ? "HTTP Chat + Neural TTS Fallback"
                : "Standby"}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Bidirectional Audio Streaming • 16kHz PCM Duplex • Barge-In Interruption • Neural TTS & Speech Recognition
          </p>
        </div>

        {/* Global Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Live Voice Engine Model"
            value={`${liveModel}:${liveThinkingLevel}`}
            onChange={(e) => {
              const [m, t] = e.target.value.split(":");
              setLiveModel(m === "gemini-3.8-live" ? "gemini-3.8-live" : "gemini-4-live");
              setLiveThinkingLevel(
                t === "HIGH" || t === "MEDIUM" || t === "LOW" ? t : "MINIMAL"
              );
            }}
            disabled={isActive}
            className="px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 disabled:opacity-60"
          >
            <option value="gemini-4-live:MINIMAL">Gemini 4 Live (Fast Duplex)</option>
            <option value="gemini-4-live:MEDIUM">Gemini 4 Live (Medium Thinking)</option>
            <option value="gemini-4-live:HIGH">Gemini 4 Live (High Thinking)</option>
            <option value="gemini-3.8-live:MINIMAL">Gemini 3.8 Live (Legacy Duplex)</option>
          </select>
          <button
            onClick={toggleLiveSession}
            className={`px-4 py-2 rounded-lg font-bold text-xs flex items-center gap-2 transition shadow-md ${
              isActive
                ? "bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30"
                : "bg-cyan-600 hover:bg-cyan-500 text-white shadow-cyan-500/30"
            }`}
          >
            {isActive ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
            {isActive ? "Disconnect Voice Agent" : "Connect Live Voice Agent"}
          </button>
        </div>
      </div>

      {/* Main Grid: Interactive Audio Visualizer Stage (Left) & Captions (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Col: Live Stage (6 Cols) */}
        <div className="lg:col-span-6 space-y-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-gradient-to-b dark:from-slate-900/90 dark:to-slate-950 border border-slate-200 dark:border-slate-800 space-y-5 relative overflow-hidden shadow-md dark:shadow-xl">
            {/* Live Indicator Badge */}
            <div className="flex items-center justify-between text-xs gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <Radio className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-slate-500"}`} />
                <span className="font-semibold text-slate-700 dark:text-slate-300 truncate">{statusMessage}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isActive && (
                  <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/40">
                    LVL {audioLevel}%
                  </span>
                )}
                <span className="font-mono text-[11px] text-cyan-700 dark:text-cyan-400 px-2 py-0.5 rounded bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800/40">
                  {latencyMs !== null ? `${latencyMs}ms RTT` : "Awaiting query"}
                </span>
              </div>
            </div>

            {/* Central Visualizer Sphere / Waveform Canvas (Intentional Dark Stage) */}
            <div className="relative h-48 rounded-xl bg-slate-950 border border-slate-300 dark:border-slate-800/80 flex flex-col items-center justify-center overflow-hidden">
              <div
                className={`absolute w-32 h-32 rounded-full blur-3xl transition-opacity duration-300 ${
                  isActive ? "bg-cyan-500/20 opacity-100" : "opacity-0"
                }`}
              />

              <div
                className={`w-20 h-20 rounded-full flex items-center justify-center transition-all duration-200 z-10 ${
                  agentSpeaking
                    ? "bg-gradient-to-tr from-cyan-500 to-indigo-500 shadow-xl shadow-cyan-500/40 scale-110"
                    : isActive
                    ? "bg-slate-800 border-2 border-cyan-400/60 shadow-lg"
                    : "bg-slate-900 border border-slate-800 text-slate-500"
                }`}
              >
                {agentSpeaking ? (
                  <Headphones className="w-8 h-8 text-white" />
                ) : (
                  <Mic className={`w-8 h-8 ${isActive ? "text-cyan-300" : "text-slate-500"}`} />
                )}
              </div>

              <canvas
                ref={canvasRef}
                width={500}
                height={70}
                className="absolute bottom-0 inset-x-0 w-full h-16 pointer-events-none opacity-80"
              />

              {agentSpeaking && (
                <div className="absolute top-3 inset-x-0 flex justify-center">
                  <span className="px-3 py-1 rounded-md bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-[10px] font-bold tracking-wider uppercase">
                    Speaking • Click Barge-In to Interrupt
                  </span>
                </div>
              )}
            </div>

            {/* In-Call Controls */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                onClick={toggleMicMute}
                disabled={!isActive}
                className={`p-3 rounded-full border text-xs font-medium transition ${
                  isMicMuted
                    ? "bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-500/50"
                    : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                }`}
                title={isMicMuted ? "Unmute Mic" : "Mute Mic"}
              >
                {isMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <button
                onClick={toggleSpeakerMute}
                disabled={!isActive}
                aria-label={isSpeakerMuted ? "Unmute Speaker" : "Mute Speaker"}
                className={`p-3 rounded-full border text-xs font-medium transition ${
                  isSpeakerMuted
                    ? "bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-500/50"
                    : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                }`}
                title={isSpeakerMuted ? "Unmute Speaker" : "Mute Speaker"}
              >
                {isSpeakerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={toggleCamera}
                disabled={!isActive}
                className={`p-3 rounded-full border text-xs font-medium transition ${
                  isCameraActive
                    ? "bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 border-indigo-500/50"
                    : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                }`}
                title="Toggle 1 FPS Webcam Vision Streaming"
                aria-label="Toggle Webcam Vision"
              >
                <Camera className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleScreenShare}
                disabled={!isActive}
                className={`p-3 rounded-full border text-xs font-medium transition ${
                  isScreenSharing
                    ? "bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/50"
                    : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                }`}
                title="Toggle 1 FPS Screen Share Streaming"
                aria-label="Toggle Screen Share Vision"
              >
                <Monitor className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleWakeWordListener}
                className={`px-3 py-2 rounded-lg border text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  isWakeWordEnabled
                    ? "bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/50"
                    : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                }`}
                title='Listen for "Hey Omni", "Hey Google", "Hey Siri", "Alexa"'
              >
                {isWakeWordEnabled ? "Wake-Word On" : "Wake-Word Off"}
              </button>

              <button
                type="button"
                onClick={handleBargeIn}
                disabled={!agentSpeaking}
                className="px-4 py-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-amber-800 dark:text-amber-300 border border-amber-500/40 text-xs font-bold transition disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                Barge-In (Stop Agent)
              </button>
            </div>

            {/* Speech Locale Selector & Foreground Disclosure */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800/70 text-[11px]">
              <div className="flex items-center gap-1.5">
                <Languages className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                <span className="text-slate-600 dark:text-slate-400 font-medium">Speech Locale:</span>
                <div className="flex items-center gap-1">
                  {VOICE_LOCALE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setVoiceLocale(opt.id)}
                      className={`px-2 py-0.5 rounded border font-semibold transition ${
                        voiceLocale === opt.id
                          ? "bg-cyan-500/15 dark:bg-cyan-500/20 border-cyan-500/50 text-cyan-700 dark:text-cyan-200"
                          : "bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
              <span className="text-[10px] text-slate-500">
                Active browser tab only (no OS background wake/lock-screen mic)
              </span>
            </div>

            {lastWakeWord && (
              <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-200 text-xs text-center font-semibold">
                Wake phrase &ldquo;{lastWakeWord}&rdquo; detected
              </div>
            )}

            {voiceError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{voiceError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setVoiceError(null)}
                  className="text-[11px] underline text-rose-700 dark:text-rose-200"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Webcam or Screen Share Live Frame Hook */}
            {(isCameraActive || isScreenSharing) && (
              <div className="relative rounded-lg overflow-hidden border border-indigo-500/30 bg-black aspect-video flex items-center justify-center">
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-contain" />
                <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 text-[10px] text-indigo-300 font-mono border border-indigo-500/40">
                  {isScreenSharing ? "LIVE SCREEN SHARE: 1 FPS SYNC" : "LIVE WEBCAM VISION: 1 FPS SYNC"}
                </div>
              </div>
            )}

            {/* Voice Persona Selector */}
            <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                Selectable Voice Persona
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {voices.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => setSelectedVoice(v.id)}
                    className={`p-2 rounded-lg text-left text-xs border transition ${
                      selectedVoice === v.id
                        ? "bg-cyan-50 dark:bg-cyan-500/20 border-cyan-500/60 text-cyan-800 dark:text-cyan-200 font-bold"
                        : "bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    <span className="block text-slate-900 dark:text-slate-200">{v.id}</span>
                    <span className="text-[10px] text-slate-500 block">{v.pitch}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right Col: Live Transcription Captions & Dialogue (6 Cols) */}
        <div className="lg:col-span-6 space-y-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col h-[520px] shadow-md dark:shadow-none">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                Live Transcription & Dialogue Stream
              </span>
              <button
                onClick={() => setCaptions([])}
                className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-300"
              >
                Clear Captions
              </button>
            </div>

            {/* Captions Scroll Area */}
            <div className="flex-1 overflow-y-auto py-3 space-y-3 pr-1">
              {captions.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 p-8 space-y-2">
                  <Mic className="w-8 h-8 text-slate-400 dark:text-slate-700" />
                  <span className="text-xs">No active conversation yet.</span>
                  <p className="text-[11px] text-slate-500 dark:text-slate-600 max-w-xs">
                    Connect the voice agent and speak into your microphone or type a query below to test live speech round-trips.
                  </p>
                </div>
              ) : (
                captions.map((cap) => (
                  <div
                    key={cap.id}
                    className={`p-3 rounded-xl border text-xs max-w-[90%] space-y-1 ${
                      cap.sender === "user"
                        ? "ml-auto bg-cyan-50 dark:bg-cyan-950/40 border-cyan-200 dark:border-cyan-800/40 text-slate-900 dark:text-cyan-100"
                        : "mr-auto bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4 text-[10px] text-slate-500">
                      <span className="font-semibold uppercase text-cyan-700 dark:text-cyan-400">
                        {cap.sender === "user" ? "Commander" : `SARVAGYA (${selectedVoice})`}
                      </span>
                      <span>{cap.timestamp}</span>
                    </div>
                    <p className="leading-relaxed">{cap.text}</p>
                  </div>
                ))
              )}
            </div>

            {/* Spoken Query Input */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <input
                type="text"
                value={currentSpeech}
                onChange={(e) => setCurrentSpeech(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && currentSpeech.trim()) {
                    sendVoiceQuery(currentSpeech);
                    setCurrentSpeech("");
                  }
                }}
                placeholder="Say or type a spoken prompt..."
                className="flex-1 py-2 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-cyan-500/60"
              />
              <button
                onClick={() => {
                  if (currentSpeech.trim()) {
                    sendVoiceQuery(currentSpeech);
                    setCurrentSpeech("");
                  }
                }}
                disabled={!currentSpeech.trim()}
                className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white font-bold text-xs"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
