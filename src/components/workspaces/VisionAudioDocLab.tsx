import React, { useState, useRef, useEffect } from "react";
import {
  Eye,
  Camera,
  Mic,
  Upload,
  FileText,
  Video,
  Scan,
  Sparkles,
  Download,
  Copy,
  Check,
  RefreshCw,
  Layers,
  AlertCircle,
  Play,
  Pause,
  Trash2,
  Search,
  Crop,
  ExternalLink,
} from "lucide-react";
import { validateAttachmentMeta } from "../../lib/attachmentUtils";

interface DetectedObject {
  label: string;
  confidence: number;
  box_2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] (0 - 1000)
}

export const VisionAudioDocLab: React.FC = () => {
  const [activeMode, setActiveMode] = useState<"detection" | "circle_search" | "ocr" | "video_summary" | "audio_transcription">("detection");
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>("image/png");
  const [fileName, setFileName] = useState<string>("");
  const [customPrompt, setCustomPrompt] = useState<string>("");
  const [isOptimizingPrompt, setIsOptimizingPrompt] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Results
  const [detectionResults, setDetectionResults] = useState<{ summary: string; objects: DetectedObject[] } | null>(null);
  const [circleResults, setCircleResults] = useState<{
    analysis: string;
    sources: Array<{ title: string; uri: string }>;
    modelUsed?: string;
    croppedPreview?: string;
  } | null>(null);
  const [circleCropUrl, setCircleCropUrl] = useState<string | null>(null);
  const [hasCircleSelection, setHasCircleSelection] = useState(false);
  const [ocrResults, setOcrResults] = useState<{ title: string; fullText: string; entities?: any; tables?: any[] } | null>(null);
  const [videoResults, setVideoResults] = useState<{ summary: string; timeline: Array<{ time: string; action: string; subjects?: string[] }>; keyTakeaways: string[] } | null>(null);
  const [audioResults, setAudioResults] = useState<{ language: string; fullTranscript: string; segments: Array<{ speaker: string; time: string; text: string }>; summary: string } | null>(null);

  const [hoveredBoxIndex, setHoveredBoxIndex] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [isWebcamActive, setIsWebcamActive] = useState(false);

  // Quick Audio Transcribe (/api/transcribe via gemini-3.5-transcribe)
  const [quickTranscribing, setQuickTranscribing] = useState(false);
  const [quickTranscriptResult, setQuickTranscriptResult] = useState<{ transcript: string; modelUsed?: string } | null>(null);

  // Live Mic Real-Time Transcription over /ws/live (START_LIVE_TRANSCRIBE)
  const [liveTranscribeStatus, setLiveTranscribeStatus] = useState<"idle" | "connecting" | "connected" | "unavailable" | "error">("idle");
  const [liveTranscribeNotice, setLiveTranscribeNotice] = useState<string | null>(null);
  const [liveInterimLine, setLiveInterimLine] = useState<string>("");
  const [liveFinalLines, setLiveFinalLines] = useState<string[]>([]);
  const liveTranscribeWsRef = useRef<WebSocket | null>(null);
  const liveTranscribeStreamRef = useRef<MediaStream | null>(null);
  const liveTranscribeCtxRef = useRef<AudioContext | null>(null);
  const liveTranscribeProcRef = useRef<ScriptProcessorNode | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef<boolean>(false);
  const lassoPointsRef = useRef<Array<{ x: number; y: number }>>([]);

  // Load sample on mount if empty
  useEffect(() => {
    const saved = localStorage.getItem("sarvagya_vision_lab_cache");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.mediaPreview) setMediaPreview(parsed.mediaPreview);
        if (parsed.detectionResults) setDetectionResults(parsed.detectionResults);
        if (parsed.ocrResults) setOcrResults(parsed.ocrResults);
        if (parsed.activeMode) setActiveMode(parsed.activeMode);
      } catch {}
    }
  }, []);

  const saveCache = (update: any) => {
    try {
      const existing = localStorage.getItem("sarvagya_vision_lab_cache");
      const current = existing ? JSON.parse(existing) : {};
      localStorage.setItem("sarvagya_vision_lab_cache", JSON.stringify({ ...current, ...update }));
    } catch {}
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const check = validateAttachmentMeta(file.name, file.type, file.size);
    if (!check.ok) {
      setErrorMsg(check.error);
      e.target.value = "";
      return;
    }

    setFileName(file.name);
    setMimeType(check.normalizedMimeType || file.type || "image/png");
    setErrorMsg(null);

    const reader = new FileReader();
    reader.onerror = () => setErrorMsg("Failed to read uploaded media file.");
    reader.onload = () => {
      const result = reader.result as string;
      setMediaPreview(result);
      saveCache({ mediaPreview: result });
      // Reset prior analysis
      setDetectionResults(null);
      setCircleResults(null);
      setCircleCropUrl(null);
      setHasCircleSelection(false);
      setOcrResults(null);
      setVideoResults(null);
      setAudioResults(null);
    };
    reader.readAsDataURL(file);
  };

  const startWebcam = async () => {
    try {
      setIsWebcamActive(true);
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
    } catch (err: any) {
      setErrorMsg("Webcam permission denied or camera unavailable: " + err.message);
      setIsWebcamActive(false);
    }
  };

  const captureWebcamSnapshot = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/png");
      setMediaPreview(dataUrl);
      setMimeType("image/png");
      setFileName("webcam_snapshot_" + Date.now() + ".png");
      saveCache({ mediaPreview: dataUrl });
      stopWebcam();
    }
  };

  const stopWebcam = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setIsWebcamActive(false);
  };

  const stopLiveTranscribe = () => {
    try {
      if (liveTranscribeWsRef.current && liveTranscribeWsRef.current.readyState === WebSocket.OPEN) {
        liveTranscribeWsRef.current.send(JSON.stringify({ type: "STOP_LIVE_SESSION" }));
      }
      liveTranscribeWsRef.current?.close();
    } catch {}
    liveTranscribeWsRef.current = null;
    try {
      liveTranscribeProcRef.current?.disconnect();
    } catch {}
    liveTranscribeProcRef.current = null;
    try {
      liveTranscribeCtxRef.current?.close();
    } catch {}
    liveTranscribeCtxRef.current = null;
    if (liveTranscribeStreamRef.current) {
      liveTranscribeStreamRef.current.getTracks().forEach((t) => t.stop());
      liveTranscribeStreamRef.current = null;
    }
    setLiveInterimLine("");
    setLiveTranscribeStatus((prev) => (prev === "unavailable" || prev === "error" ? prev : "idle"));
  };

  const toggleLiveTranscribe = async () => {
    if (liveTranscribeStatus === "connected" || liveTranscribeStatus === "connecting") {
      stopLiveTranscribe();
      return;
    }
    setLiveTranscribeStatus("connecting");
    setLiveTranscribeNotice("Connecting live microphone transcription stream...");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      liveTranscribeStreamRef.current = stream;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/live`);
      liveTranscribeWsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: "START_LIVE_TRANSCRIBE" }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data || "{}"));
          if (msg.type === "LIVE_CONNECTED") {
            setLiveTranscribeStatus("connected");
            setLiveTranscribeNotice(`Live transcription active (${msg.model || "gemini-3.5-transcribe-live"}).`);
            const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
            const micCtx = new AudioCtx();
            liveTranscribeCtxRef.current = micCtx;
            const source = micCtx.createMediaStreamSource(stream);
            const proc = micCtx.createScriptProcessor(4096, 1, 1);
            liveTranscribeProcRef.current = proc;
            proc.onaudioprocess = (ev) => {
              if (!liveTranscribeWsRef.current || liveTranscribeWsRef.current.readyState !== WebSocket.OPEN) return;
              const input = ev.inputBuffer.getChannelData(0);
              const ratio = micCtx.sampleRate / 16000;
              const outLen = Math.max(1, Math.floor(input.length / ratio));
              const pcm = new Int16Array(outLen);
              for (let i = 0; i < outLen; i++) {
                const idx = Math.min(input.length - 1, Math.floor(i * ratio));
                const s = Math.max(-1, Math.min(1, input[idx]));
                pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
              }
              const bytes = new Uint8Array(pcm.buffer);
              let bin = "";
              for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
              liveTranscribeWsRef.current.send(JSON.stringify({ type: "AUDIO_FRAME", audio: btoa(bin) }));
            };
            source.connect(proc);
            proc.connect(micCtx.destination);
          } else if (msg.type === "LIVE_UNAVAILABLE") {
            setLiveTranscribeStatus("unavailable");
            setLiveTranscribeNotice(msg.reason || "Live WebSocket transcription unavailable on this API key tier.");
            stopLiveTranscribe();
          } else if (msg.type === "INTERIM_TRANSCRIPT" && msg.text) {
            setLiveInterimLine(String(msg.text));
          } else if (msg.type === "INPUT_TRANSCRIPT" && msg.text) {
            const line = String(msg.text).trim();
            if (line) {
              setLiveInterimLine("");
              setLiveFinalLines((prev) => [...prev, line]);
            }
          } else if (msg.type === "LIVE_CLOSED") {
            stopLiveTranscribe();
          }
        } catch {}
      };

      ws.onerror = () => {
        setLiveTranscribeStatus("error");
        setLiveTranscribeNotice("Live transcription WebSocket connection error.");
        stopLiveTranscribe();
      };
    } catch (err: any) {
      setLiveTranscribeStatus("error");
      setLiveTranscribeNotice(err?.message || "Microphone access denied or live stream failed.");
      stopLiveTranscribe();
    }
  };

  const runQuickAudioTranscribe = async () => {
    if (!mediaPreview || quickTranscribing) return;
    if (!mimeType.startsWith("audio/")) {
      setErrorMsg("Quick Audio Transcribe requires an uploaded audio file (WAV, MP3, OGG, M4A).");
      return;
    }
    setQuickTranscribing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64: mediaPreview,
          mimeType,
          model: "gemini-3.5-transcribe",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Audio transcription failed (HTTP ${res.status})`);
      }
      setQuickTranscriptResult({
        transcript: String(data.transcript || ""),
        modelUsed: data.modelUsed || "gemini-3.5-transcribe",
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Quick audio transcription failed.");
    } finally {
      setQuickTranscribing(false);
    }
  };

  useEffect(() => {
    return () => {
      stopWebcam();
      stopLiveTranscribe();
    };
  }, []);

  const handleOptimizePrompt = async () => {
    if (!customPrompt.trim()) return;
    setIsOptimizingPrompt(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ai/optimize-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: customPrompt, domain: "computer-vision-multimodal" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Prompt optimizer failed (HTTP ${res.status})`);
      }
      if (data.optimizedPrompt) {
        setCustomPrompt(data.optimizedPrompt);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to optimize prompt.");
    } finally {
      setIsOptimizingPrompt(false);
    }
  };

  const syncDrawCanvasSize = () => {
    const canvas = drawCanvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const rect = img.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      canvas.width = Math.round(rect.width);
      canvas.height = Math.round(rect.height);
    }
  };

  useEffect(() => {
    if (activeMode === "circle_search" && mediaPreview && !mimeType.startsWith("audio")) {
      const id = setTimeout(syncDrawCanvasSize, 60);
      return () => clearTimeout(id);
    }
  }, [activeMode, mediaPreview, mimeType]);

  const clearCircleSelection = () => {
    const canvas = drawCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    lassoPointsRef.current = [];
    setHasCircleSelection(false);
    setCircleCropUrl(null);
  };

  const getPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(canvas.width, e.clientX - rect.left)),
      y: Math.max(0, Math.min(canvas.height, e.clientY - rect.top)),
    };
  };

  const handleCirclePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeMode !== "circle_search") return;
    syncDrawCanvasSize();
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);
    const pt = getPointerCoords(e);
    isDrawingRef.current = true;
    lassoPointsRef.current = [pt];
    setHasCircleSelection(false);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  const handleCirclePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || activeMode !== "circle_search") return;
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pt = getPointerCoords(e);
    lassoPointsRef.current.push(pt);
    const pts = lassoPointsRef.current;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(56, 189, 248, 0.7)";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();
  };

  const cropSelectedRegionDataUrl = (): string | null => {
    const img = imgRef.current;
    const canvas = drawCanvasRef.current;
    const pts = lassoPointsRef.current;
    if (!img || !canvas || pts.length < 3 || !img.naturalWidth || !img.naturalHeight) {
      return mediaPreview;
    }
    let minX = canvas.width;
    let minY = canvas.height;
    let maxX = 0;
    let maxY = 0;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const w = maxX - minX;
    const h = maxY - minY;
    if (w < 12 || h < 12) return mediaPreview;

    const scaleX = img.naturalWidth / canvas.width;
    const scaleY = img.naturalHeight / canvas.height;
    const sx = Math.max(0, Math.floor(minX * scaleX));
    const sy = Math.max(0, Math.floor(minY * scaleY));
    const sw = Math.min(img.naturalWidth - sx, Math.ceil(w * scaleX));
    const sh = Math.min(img.naturalHeight - sy, Math.ceil(h * scaleY));

    const offscreen = document.createElement("canvas");
    offscreen.width = Math.max(1, sw);
    offscreen.height = Math.max(1, sh);
    const octx = offscreen.getContext("2d");
    if (!octx) return mediaPreview;
    octx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

    // Draw clean dashed crop guide on overlay canvas
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.save();
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.fillStyle = "rgba(34, 211, 238, 0.12)";
      ctx.fillRect(minX, minY, w, h);
      ctx.strokeRect(minX, minY, w, h);
      ctx.restore();
    }

    return offscreen.toDataURL("image/jpeg", 0.95);
  };

  const executeCircleSearch = async (croppedOverride?: string) => {
    const targetImg = croppedOverride || circleCropUrl || mediaPreview;
    if (!targetImg) {
      setErrorMsg("Please upload an image or capture from webcam first.");
      return;
    }
    setIsAnalyzing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ai/circle-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: targetImg,
          mimeType: targetImg.startsWith("data:image/png") ? "image/png" : "image/jpeg",
          hint: customPrompt.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Circle to Search failed (HTTP ${res.status})`);
      }
      setCircleResults({
        analysis: data.analysis || "",
        sources: Array.isArray(data.sources) ? data.sources : [],
        modelUsed: data.modelUsed,
        croppedPreview: targetImg,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Circle to Search failed.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleCirclePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    drawCanvasRef.current?.releasePointerCapture?.(e.pointerId);
    const cropped = cropSelectedRegionDataUrl();
    if (cropped) {
      setCircleCropUrl(cropped);
      setHasCircleSelection(true);
      void executeCircleSearch(cropped);
    }
  };

  const runAnalysis = async () => {
    if (!mediaPreview) {
      setErrorMsg("Please upload an image, audio file, or capture from webcam first.");
      return;
    }

    if (activeMode === "circle_search") {
      await executeCircleSearch();
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/ai/vision-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: mediaPreview,
          audioBase64: mediaPreview,
          mimeType,
          fileName: fileName || undefined,
          mode: activeMode,
          customPrompt,
        }),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || "Analysis failed");
      }

      if (activeMode === "detection") {
        setDetectionResults({ summary: data.summary, objects: data.objects || [] });
        saveCache({ detectionResults: { summary: data.summary, objects: data.objects || [] } });
      } else if (activeMode === "ocr") {
        setOcrResults({
          title: data.title || "Extracted Document",
          fullText: data.fullText || "",
          entities: data.entities,
          tables: data.tables,
        });
        saveCache({ ocrResults: data });
      } else if (activeMode === "video_summary") {
        setVideoResults(data);
        saveCache({ videoResults: data });
      } else if (activeMode === "audio_transcription") {
        setAudioResults(data);
        saveCache({ audioResults: data });
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to analyze media via Gemini Vision API.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadJson = (obj: any, name: string) => {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name}_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Palette for bounding box colors
  const boxColors = [
    { stroke: "#06b6d4", fill: "rgba(6, 182, 212, 0.2)", text: "#22d3ee" }, // cyan
    { stroke: "#10b981", fill: "rgba(16, 185, 129, 0.2)", text: "#34d399" }, // emerald
    { stroke: "#f59e0b", fill: "rgba(245, 158, 11, 0.2)", text: "#fbbf24" }, // amber
    { stroke: "#a855f7", fill: "rgba(168, 85, 247, 0.2)", text: "#c084fc" }, // purple
    { stroke: "#ec4899", fill: "rgba(236, 72, 153, 0.2)", text: "#f472b6" }, // pink
    { stroke: "#3b82f6", fill: "rgba(59, 130, 246, 0.2)", text: "#60a5fa" }, // blue
  ];

  return (
    <div className="flex-1 flex flex-col h-full bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-y-auto p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30">
              <Eye className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold bg-gradient-to-r from-indigo-600 via-cyan-600 to-sky-600 dark:from-indigo-400 dark:via-cyan-300 dark:to-sky-400 bg-clip-text text-transparent">
              Multimodal Vision, Audio & Document Lab
            </h1>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            2D Object Bounding Boxes • Deep OCR & Document-to-JSON • Video Action Summarization • Speaker Diarization
          </p>
        </div>

        {/* Mode Selector Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveMode("detection")}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
              activeMode === "detection"
                ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Scan className="w-3.5 h-3.5" />
            Bounding Boxes
          </button>
          <button
            type="button"
            onClick={() => setActiveMode("circle_search")}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
              activeMode === "circle_search"
                ? "bg-sky-500/15 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
            Circle to Search
          </button>
          <button
            type="button"
            onClick={() => setActiveMode("ocr")}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
              activeMode === "ocr"
                ? "bg-indigo-500/15 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            OCR to JSON
          </button>
          <button
            type="button"
            onClick={() => setActiveMode("video_summary")}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
              activeMode === "video_summary"
                ? "bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            Video Timeline
          </button>
          <button
            type="button"
            onClick={() => setActiveMode("audio_transcription")}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
              activeMode === "audio_transcription"
                ? "bg-purple-500/15 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-500/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            Audio Diarization
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200">
            ✕
          </button>
        </div>
      )}

      {/* Main Grid: Upload / Preview on Left, Analysis Results on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Col: Media Stage & Controls (5 Cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                Media Input Stage
              </span>
              {mediaPreview && (
                <button
                  onClick={() => {
                    setMediaPreview(null);
                    setDetectionResults(null);
                    setOcrResults(null);
                  }}
                  className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> Clear
                </button>
              )}
            </div>

            {/* Webcam Live Stream View */}
            {isWebcamActive ? (
              <div className="relative rounded-lg overflow-hidden border border-cyan-500/40 bg-black aspect-video flex flex-col items-center justify-center">
                <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
                <div className="absolute bottom-3 flex items-center gap-2">
                  <button
                    onClick={captureWebcamSnapshot}
                    className="px-4 py-1.5 rounded-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg shadow-cyan-500/30"
                  >
                    <Camera className="w-3.5 h-3.5" /> Capture Snapshot
                  </button>
                  <button
                    onClick={stopWebcam}
                    className="px-3 py-1.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : mediaPreview ? (
              /* Media Preview Container with SVG Bounding Box Overlay */
              <div className="relative rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-950 max-h-[460px] flex items-center justify-center">
                {mimeType.startsWith("audio") ? (
                  <div className="w-full p-8 flex flex-col items-center justify-center space-y-3">
                    <Mic className="w-12 h-12 text-purple-400" />
                    <span className="text-xs font-mono text-slate-300">{fileName || "Audio File"}</span>
                    <audio src={mediaPreview} controls className="w-full mt-2" />
                  </div>
                ) : mimeType.includes("officedocument") || mimeType === "application/pdf" ? (
                  <div className="w-full p-8 flex flex-col items-center justify-center space-y-2 text-center">
                    <FileText className="w-12 h-12 text-indigo-400" />
                    <span className="text-xs font-mono text-slate-200">{fileName || "Uploaded Document"}</span>
                    <span className="text-[11px] font-mono text-slate-400">{mimeType}</span>
                  </div>
                ) : (
                  <div className="relative w-full h-full flex items-center justify-center">
                    <img
                      ref={imgRef}
                      src={mediaPreview}
                      alt="Uploaded media"
                      onLoad={syncDrawCanvasSize}
                      className="max-w-full max-h-[440px] object-contain select-none block"
                    />

                    {/* Interactive Circle-to-Search Lasso Canvas */}
                    {activeMode === "circle_search" && (
                      <>
                        <canvas
                          ref={drawCanvasRef}
                          data-testid="circle-search-canvas"
                          onPointerDown={handleCirclePointerDown}
                          onPointerMove={handleCirclePointerMove}
                          onPointerUp={handleCirclePointerUp}
                          className="absolute inset-0 m-auto cursor-crosshair touch-none"
                        />
                        <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
                          <span className="px-2.5 py-1 rounded bg-slate-950/85 border border-sky-500/40 text-[11px] font-medium text-sky-200">
                            Draw a circle or box around any item to search
                          </span>
                          {hasCircleSelection && (
                            <button
                              type="button"
                              onClick={clearCircleSelection}
                              className="pointer-events-auto px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-300 hover:text-white"
                            >
                              Reset Crop
                            </button>
                          )}
                        </div>
                      </>
                    )}

                    {/* SVG Bounding Box Overlay for Object Detection */}
                    {activeMode === "detection" && detectionResults?.objects && (
                      <svg
                        className="absolute inset-0 w-full h-full pointer-events-none"
                        viewBox="0 0 1000 1000"
                        preserveAspectRatio="none"
                      >
                        {detectionResults.objects.map((obj, i) => {
                          const [ymin, xmin, ymax, xmax] = obj.box_2d;
                          const width = xmax - xmin;
                          const height = ymax - ymin;
                          const color = boxColors[i % boxColors.length];
                          const isHovered = hoveredBoxIndex === i;

                          return (
                            <g key={i} className="transition-all duration-150">
                              <rect
                                x={xmin}
                                y={ymin}
                                width={width}
                                height={height}
                                fill={isHovered ? color.stroke + "40" : color.fill}
                                stroke={color.stroke}
                                strokeWidth={isHovered ? 4 : 2.5}
                                strokeDasharray={isHovered ? "none" : "none"}
                                rx={4}
                              />
                              {/* Label Badge */}
                              <rect
                                x={xmin}
                                y={Math.max(0, ymin - 24)}
                                width={Math.max(80, obj.label.length * 8 + 36)}
                                height={22}
                                fill={color.stroke}
                                rx={3}
                              />
                              <text
                                x={xmin + 6}
                                y={Math.max(16, ymin - 8)}
                                fill="#0f172a"
                                fontSize={12}
                                fontWeight="bold"
                                fontFamily="sans-serif"
                              >
                                {obj.label} {Math.round(obj.confidence * 100)}%
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* Dropzone Placeholder */
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-cyan-500/60 rounded-xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition group bg-slate-50 dark:bg-slate-950/40"
              >
                <div className="w-12 h-12 rounded-full bg-slate-200 dark:bg-slate-800 group-hover:bg-cyan-500/20 text-slate-500 dark:text-slate-400 group-hover:text-cyan-600 dark:group-hover:text-cyan-300 flex items-center justify-center transition mb-3">
                  <Upload className="w-6 h-6" />
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Drop image, audio, or document here
                </span>
                <span className="text-[11px] text-slate-500 mt-1">
                  Supports PNG, JPEG, WebP, PDF, DOCX, XLSX, PPTX, CSV, MP3, WAV
                </span>
              </div>
            )}

            {/* Hidden File Input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,audio/*,.pdf,.csv,.docx,.xlsx,.pptx"
              onChange={handleFileUpload}
              className="hidden"
            />

            {/* Capture Buttons */}
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition border border-slate-200 dark:border-slate-700"
              >
                <Upload className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                Browse File
              </button>
              <button
                onClick={startWebcam}
                className="flex-1 py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition border border-slate-200 dark:border-slate-700"
              >
                <Camera className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Webcam Capture
              </button>
            </div>

            {/* Custom Instruction with Prompt Optimizer */}
            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Custom Extraction Prompt (Optional)
                </label>
                <button
                  onClick={handleOptimizePrompt}
                  disabled={!customPrompt.trim() || isOptimizingPrompt}
                  className="text-[10px] text-amber-600 hover:text-amber-500 dark:text-amber-400 dark:hover:text-amber-300 flex items-center gap-1 disabled:opacity-40"
                  title="Enhance prompt via Gemini Prompt Optimizer"
                >
                  <Sparkles className={`w-3 h-3 ${isOptimizingPrompt ? "animate-spin" : ""}`} />
                  {isOptimizingPrompt ? "Optimizing..." : "Optimize Prompt"}
                </button>
              </div>
              <textarea
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="e.g. Focus on product pricing, nutritional facts, or car license plates..."
                className="w-full h-16 p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-cyan-500/60 resize-none"
              />
            </div>

            {/* Execute Button */}
            <button
              onClick={runAnalysis}
              disabled={isAnalyzing || !mediaPreview}
              className="w-full py-2.5 rounded-lg bg-gradient-to-r from-cyan-600 via-sky-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 transition"
            >
              <Sparkles className={`w-4 h-4 ${isAnalyzing ? "animate-spin" : ""}`} />
              {isAnalyzing ? "Processing through Gemini Vision Matrix..." : "Execute 1-Click Analysis"}
            </button>

            {activeMode === "audio_transcription" && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                      Quick Transcribe (gemini-3.5-transcribe)
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Fast verbatim audio-to-text pass on uploaded audio.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={runQuickAudioTranscribe}
                    disabled={quickTranscribing || !mediaPreview || !mimeType.startsWith("audio/")}
                    className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 transition"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${quickTranscribing ? "animate-spin" : ""}`} />
                    {quickTranscribing ? "Transcribing..." : "Quick Transcribe"}
                  </button>
                </div>

                {quickTranscriptResult && (
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-cyan-500/30 text-xs space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono text-cyan-700 dark:text-cyan-300">
                      <span>Model: {quickTranscriptResult.modelUsed || "gemini-3.5-transcribe"}</span>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard?.writeText(quickTranscriptResult.transcript).catch(() => {})}
                        className="hover:underline"
                      >
                        Copy Text
                      </button>
                    </div>
                    <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {quickTranscriptResult.transcript}
                    </p>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-purple-700 dark:text-purple-300 flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5" />
                    Real-Time Mic Transcription
                  </span>
                  <button
                    type="button"
                    onClick={toggleLiveTranscribe}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                      liveTranscribeStatus === "connected" || liveTranscribeStatus === "connecting"
                        ? "bg-rose-600 hover:bg-rose-500 text-white"
                        : "bg-purple-600 hover:bg-purple-500 text-white"
                    }`}
                  >
                    {liveTranscribeStatus === "connected"
                      ? "Stop Live Mic"
                      : liveTranscribeStatus === "connecting"
                      ? "Connecting..."
                      : "Start Live Mic"}
                  </button>
                </div>
                {liveTranscribeNotice && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">{liveTranscribeNotice}</p>
                )}
                {(liveInterimLine || liveFinalLines.length > 0) && (
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-purple-500/30 text-xs space-y-1 max-h-40 overflow-y-auto">
                    {liveFinalLines.map((line, idx) => (
                      <p key={idx} className="text-slate-800 dark:text-slate-200">{line}</p>
                    ))}
                    {liveInterimLine && (
                      <p className="text-purple-600 dark:text-purple-300 italic">{liveInterimLine}</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Deep Analysis Viewport (7 Cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 min-h-[480px] flex flex-col shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                Live Analysis Results
              </span>

              {/* Action Buttons */}
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    const data = detectionResults || circleResults || ocrResults || videoResults || audioResults;
                    if (data) downloadJson(data, activeMode);
                  }}
                  disabled={!detectionResults && !circleResults && !ocrResults && !videoResults && !audioResults}
                  className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-30 text-[11px] text-slate-700 dark:text-slate-300 flex items-center gap-1 transition border border-slate-200 dark:border-slate-700"
                  title="Download JSON Export"
                >
                  <Download className="w-3 h-3" /> JSON
                </button>
                <button
                  onClick={() => {
                    const data = detectionResults || circleResults || ocrResults || videoResults || audioResults;
                    if (data) copyToClipboard(JSON.stringify(data, null, 2));
                  }}
                  disabled={!detectionResults && !circleResults && !ocrResults && !videoResults && !audioResults}
                  className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-30 text-[11px] text-slate-700 dark:text-slate-300 flex items-center gap-1 transition border border-slate-200 dark:border-slate-700"
                  title="Copy Results"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>

            {/* Analysis Content Based on Active Mode */}
            <div className="flex-1 py-4">
              {isAnalyzing ? (
                <div className="h-full flex flex-col items-center justify-center space-y-3 py-16">
                  <div className="w-10 h-10 border-4 border-cyan-500/20 border-t-cyan-500 dark:border-t-cyan-400 rounded-full animate-spin" />
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Running multimodal tensor extraction...
                  </span>
                </div>
              ) : activeMode === "detection" && detectionResults ? (
                /* Object Detection Breakdown */
                <div className="space-y-4">
                  {detectionResults.summary && (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-semibold text-cyan-700 dark:text-cyan-400 block mb-1">Visual Overview:</span>
                      {detectionResults.summary}
                    </div>
                  )}

                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      Detected Entities ({detectionResults.objects.length}):
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {detectionResults.objects.map((obj, i) => {
                        const color = boxColors[i % boxColors.length];
                        const isHovered = hoveredBoxIndex === i;

                        return (
                          <div
                            key={i}
                            onMouseEnter={() => setHoveredBoxIndex(i)}
                            onMouseLeave={() => setHoveredBoxIndex(null)}
                            className={`p-2.5 rounded-lg border text-xs transition cursor-pointer flex items-center justify-between ${
                              isHovered
                                ? "bg-cyan-50 dark:bg-slate-800 border-cyan-500 dark:border-cyan-400 shadow-md"
                                : "bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="w-3 h-3 rounded-full shrink-0"
                                style={{ backgroundColor: color.stroke }}
                              />
                              <span className="font-semibold text-slate-800 dark:text-slate-200 capitalize">
                                {obj.label}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-cyan-700 dark:text-cyan-300">
                              {Math.round(obj.confidence * 100)}%
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : activeMode === "circle_search" && circleResults ? (
                /* Circle to Search Grounded Result */
                <div className="space-y-4 text-xs">
                  <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                    {circleResults.croppedPreview && (
                      <img
                        src={circleResults.croppedPreview}
                        alt="Selected region"
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 object-contain rounded border border-sky-500/40 bg-black shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
                          <Search className="w-3.5 h-3.5" />
                          Circle to Search Visual Match
                        </span>
                        {circleResults.modelUsed && (
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {circleResults.modelUsed}
                          </span>
                        )}
                      </div>
                      <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {circleResults.analysis}
                      </p>
                    </div>
                  </div>

                  {circleResults.sources.length > 0 && (
                    <div className="space-y-2">
                      <span className="font-semibold text-slate-600 dark:text-slate-400">
                        Live Google Search Grounding Sources ({circleResults.sources.length})
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {circleResults.sources.map((src, idx) => (
                          <a
                            key={idx}
                            href={src.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-sky-500/50 text-sky-700 dark:text-sky-300 flex items-center justify-between gap-2 transition"
                          >
                            <span className="truncate font-medium">{src.title || src.uri}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : activeMode === "ocr" && ocrResults ? (
                /* OCR & Document Breakdown */
                <div className="space-y-4 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                    <span className="font-bold text-indigo-700 dark:text-indigo-400 text-sm block mb-1">
                      {ocrResults.title}
                    </span>
                    <div className="text-slate-800 dark:text-slate-300 whitespace-pre-wrap leading-relaxed font-mono bg-white dark:bg-slate-900/60 p-3 rounded border border-slate-200 dark:border-slate-800 max-h-60 overflow-y-auto">
                      {ocrResults.fullText}
                    </div>
                  </div>

                  {ocrResults.entities && (
                    <div className="grid grid-cols-2 gap-2">
                      {Object.entries(ocrResults.entities).map(([key, val]: [string, any]) => (
                        <div key={key} className="p-2.5 rounded bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                          <span className="font-semibold text-slate-500 dark:text-slate-400 uppercase text-[10px] block mb-1">
                            {key}
                          </span>
                          <span className="text-slate-800 dark:text-slate-200">
                            {Array.isArray(val) ? val.join(", ") || "None detected" : String(val)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : activeMode === "video_summary" && videoResults ? (
                /* Video Action Timeline Breakdown */
                <div className="space-y-4 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                    <span className="font-bold text-amber-700 dark:text-amber-400 text-sm block mb-1">
                      Scene Narrative Summary
                    </span>
                    <p className="text-slate-700 dark:text-slate-300">{videoResults.summary}</p>
                  </div>

                  <div className="space-y-2">
                    <span className="font-semibold text-slate-600 dark:text-slate-400">Chronological Action Timeline:</span>
                    <div className="space-y-2">
                      {videoResults.timeline?.map((step, idx) => (
                        <div key={idx} className="p-2.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start gap-3">
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-mono text-[11px] font-bold shrink-0">
                            {step.time}
                          </span>
                          <div>
                            <span className="text-slate-800 dark:text-slate-200 block">{step.action}</span>
                            {step.subjects && (
                              <span className="text-[10px] text-slate-500 mt-0.5 block">
                                Subjects: {step.subjects.join(", ")}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : activeMode === "audio_transcription" && audioResults ? (
                /* Audio Diarization Breakdown */
                <div className="space-y-4 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-purple-700 dark:text-purple-400 text-sm block">
                        Spoken Discussion Summary
                      </span>
                      <p className="text-slate-700 dark:text-slate-300 mt-1">{audioResults.summary}</p>
                    </div>
                    <span className="px-2 py-1 rounded bg-purple-500/15 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 font-mono text-[10px] uppercase">
                      Lang: {audioResults.language}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <span className="font-semibold text-slate-600 dark:text-slate-400">Speaker Dialogue:</span>
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {audioResults.segments?.map((seg, idx) => (
                        <div key={idx} className="p-3 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-cyan-700 dark:text-cyan-300">{seg.speaker}</span>
                            <span className="font-mono text-slate-500">{seg.time}</span>
                          </div>
                          <p className="text-slate-800 dark:text-slate-200 font-serif italic text-sm">"{seg.text}"</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                /* Empty state guide */
                <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-500 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center text-slate-500 dark:text-slate-400">
                    <Eye className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">Ready for Multimodal Input</h3>
                    <p className="text-xs text-slate-500 max-w-sm mt-1">
                      Upload an image, audio clip, or webcam capture on the left and select an analysis mode to run real server-side Gemini intelligence.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
