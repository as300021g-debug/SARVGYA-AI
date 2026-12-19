import React, { useState, useRef, useEffect, useMemo } from "react";
import DOMPurify from "dompurify";
import {
  Palette,
  Image as ImageIcon,
  Video,
  Music,
  Download,
  Sparkles,
  RefreshCw,
  Film,
  Upload,
  X,
  Wand2,
  Layers,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Type,
  Link2,
} from "lucide-react";
import { AudioPlayer } from "./visual/MediaViewer.tsx";
import { downloadImageAsPng } from "../lib/mediaDownload.ts";
import { renderStoryboardToWebm } from "../lib/storyboardVideo.ts";
import { validateAttachmentMeta } from "../lib/attachmentUtils.ts";
import {
  ensureLayeredSvg,
  extractSvgLayers,
  extractSvgTextNodes,
  moveSvgLayer,
  recolorSvgLayer,
  toggleSvgLayerVisibility,
  updateSvgTextNode,
} from "../lib/svgLayerEditor.ts";

export const CreativeModule: React.FC = () => {
  const [activeSubTab, setActiveSubTab] = useState<"image" | "video" | "music">("image");

  // Image Gen States
  const [imagePrompt, setImagePrompt] = useState("A hyper-futuristic laboratory with glowing holographic data manifolds, cinematic lighting, 8k render.");
  const [imageModel, setImageModel] = useState<string>("gemini-nano-banana-2.1");
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [imageSize, setImageSize] = useState("2K");
  const [imageTask, setImageTask] = useState<"standard" | "svg_layering" | "upscale" | "raster_decompose">("standard");
  const [transparentBackground, setTransparentBackground] = useState(false);
  const [baseImage, setBaseImage] = useState<string | null>(null);
  const refImageInputRef = useRef<HTMLInputElement>(null);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [svgContent, setSvgContent] = useState<string | null>(null);
  const [decomposedLayers, setDecomposedLayers] = useState<Array<{ index: number; label: string; imageUrl: string }>>([]);
  const [imageMode, setImageMode] = useState<string | null>(null);
  const [imageFreeTier, setImageFreeTier] = useState(false);
  const [loadingImage, setLoadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [catalogMediaStatus, setCatalogMediaStatus] = useState<{
    imageModels: Array<{ id: string; displayName: string; description?: string }>;
    musicModels: Array<{ id: string; displayName: string }>;
    videoAvailable: boolean;
    musicAvailable: boolean;
  }>({
    imageModels: [
      { id: "gemini-nano-banana-2.1", displayName: "Gemini Nano Banana 2.1 (Primary Image)" },
      { id: "gemini-nano-banana-3", displayName: "Nano Banana 3 (Ultra HD 4K Image)" },
      { id: "gemini-3.1-flash-lite-image", displayName: "Gemini 3.1 Flash Lite Image" },
      { id: "gemini-3.1-flash-image", displayName: "Gemini 3.1 Flash Image" },
      { id: "gemini-3-pro-image-preview", displayName: "Gemini 3 Pro Image Preview" },
      { id: "gemini-2.5-flash-image", displayName: "Gemini 2.5 Flash Image" },
    ],
    musicModels: [
      { id: "lyria-3-clip-preview", displayName: "Lyria 3 Clip (<=30s Fast)" },
      { id: "lyria-3-pro-preview", displayName: "Lyria 3 Pro (Full Track)" },
    ],
    videoAvailable: true,
    musicAvailable: true,
  });

  useEffect(() => {
    fetch("/api/models/catalog")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!Array.isArray(data?.models)) return;
        const normalizeOps = (m: any): string[] =>
          Array.isArray(m?.supportedOperations)
            ? m.supportedOperations
            : Array.isArray(m?.supportedOps)
            ? m.supportedOps
            : [];
        const getId = (m: any): string => String(m?.actualModelId || m?.id || "").trim();

        const imgModels = data.models
          .filter((m: any) => normalizeOps(m).includes("image") && getId(m))
          .map((m: any) => ({ id: getId(m), displayName: String(m.displayName || getId(m)) }));
        const musModels = data.models
          .filter((m: any) => (normalizeOps(m).includes("music") || getId(m).toLowerCase().includes("lyria")) && getId(m))
          .map((m: any) => ({ id: getId(m), displayName: String(m.displayName || getId(m)) }));
        const hasVideo = data.models.some((m: any) => normalizeOps(m).includes("video"));
        const fallbackImgModels = [
          { id: "gemini-nano-banana-2.1", displayName: "Gemini Nano Banana 2.1 (Primary Image)" },
          { id: "gemini-nano-banana-3", displayName: "Nano Banana 3 (Ultra HD 4K Image)" },
          { id: "gemini-3.1-flash-lite-image", displayName: "Gemini 3.1 Flash Lite Image" },
          { id: "gemini-3-pro-image-preview", displayName: "Gemini 3 Pro Image Preview" },
          { id: "gemini-2.5-flash-image", displayName: "Gemini 2.5 Flash Image" },
        ];
        const fallbackMusicModels = [
          { id: "lyria-3-clip-preview", displayName: "Lyria 3 Clip (<=30s Fast)" },
          { id: "lyria-3-pro-preview", displayName: "Lyria 3 Pro (Full Track)" },
        ];
        const mergedImg = imgModels.length > 0 ? imgModels : fallbackImgModels;
        const mergedMusic = musModels.length > 0 ? musModels : fallbackMusicModels;
        setCatalogMediaStatus({
          imageModels: mergedImg,
          musicModels: mergedMusic,
          videoAvailable: hasVideo,
          musicAvailable: mergedMusic.length > 0,
        });
        if (mergedImg.length > 0 && !mergedImg.some((m: any) => m.id === imageModel)) {
          setImageModel(mergedImg[0].id);
        }
        if (mergedMusic.length > 0 && !mergedMusic.some((m: any) => m.id === musicModel)) {
          setMusicModel(mergedMusic[0].id);
        }
      })
      .catch(() => {});
  }, []);

  // Video Gen States (Text-to-Video & Image-to-Video Animation via gemini-omni-1.2-flash)
  const [videoPrompt, setVideoPrompt] = useState("A drone flying across a vibrant neo-tokyo skyline during a gentle bioluminescent twilight rain.");
  const [videoAspect, setVideoAspect] = useState<"16:9" | "9:16">("16:9");
  const [videoDuration, setVideoDuration] = useState<"5s" | "10s">("5s");
  const [videoResolution, setVideoResolution] = useState<"360p" | "720p" | "1080p" | "4k">("720p");
  const [videoBackground, setVideoBackground] = useState<boolean>(true);
  const [videoInteractionId, setVideoInteractionId] = useState<string | null>(null);
  const [chainPreviousVideo, setChainPreviousVideo] = useState<boolean>(false);
  const [videoStatusNote, setVideoStatusNote] = useState<string | null>(null);
  const [videoImage, setVideoImage] = useState<string | null>(null);
  const [generatedVideo, setGeneratedVideo] = useState<string | null>(null);
  const [videoMode, setVideoMode] = useState<string | null>(null);
  const [videoFreeTier, setVideoFreeTier] = useState(false);
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Music Gen States
  const [musicPrompt, setMusicPrompt] = useState("Ambient cyberpunk synthwave with gentle arpeggiated bells and deep sub-bass pulse.");
  const [musicModel, setMusicModel] = useState<string>("lyria-3-clip-preview");
  const [musicBaseImage, setMusicBaseImage] = useState<string | null>(null);
  const musicRefInputRef = useRef<HTMLInputElement>(null);
  const [generatedMusic, setGeneratedMusic] = useState<{ audioUrl: string; lyrics?: string; model?: string; fallback?: boolean } | null>(null);
  const [loadingMusic, setLoadingMusic] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);

  // Revoke previous generatedVideo blob URL when replaced or on unmount
  useEffect(() => {
    return () => {
      if (generatedVideo && generatedVideo.startsWith("blob:")) {
        URL.revokeObjectURL(generatedVideo);
      }
    };
  }, [generatedVideo]);

  // Handle Photo Upload for Video Animation
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVideoError(null);
    const check = validateAttachmentMeta(file.name, file.type, file.size);
    if (!check.ok) {
      setVideoError(check.error);
      e.target.value = "";
      return;
    }
    if (!check.normalizedMimeType.startsWith("image/")) {
      setVideoError(`Unsupported file type "${check.normalizedMimeType}". Please upload an image for animation.`);
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setVideoError("Failed to read uploaded image.");
    reader.onload = (event) => {
      const result = event.target?.result as string;
      setVideoImage(result);
      if (!videoPrompt || videoPrompt.startsWith("A drone flying")) {
        setVideoPrompt("Gentle cinematic camera push-in with dynamic soft lighting and subtle realistic motion.");
      }
    };
    reader.readAsDataURL(file);
  };

  const removeUploadedPhoto = () => {
    setVideoImage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const sendImageToVideoAnimation = (imageUrl: string) => {
    setVideoImage(imageUrl);
    setVideoPrompt("Slow cinematic camera orbit, lifelike atmospheric motion, and soft volumetric lighting.");
    setActiveSubTab("video");
  };

  const handleReferenceImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageError(null);
    const check = validateAttachmentMeta(file.name, file.type, file.size);
    if (!check.ok) {
      setImageError(check.error);
      e.target.value = "";
      return;
    }
    if (!check.normalizedMimeType.startsWith("image/")) {
      setImageError(`Unsupported file type "${check.normalizedMimeType}". Upload a PNG, JPEG, or WebP reference image.`);
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setImageError("Failed to read reference image.");
    reader.onload = (event) => {
      setBaseImage(String(event.target?.result || "") || null);
    };
    reader.readAsDataURL(file);
  };

  // Sanitized interactive SVG & extracted layers/text nodes
  const sanitizedSvg = useMemo(() => {
    if (!svgContent) return "";
    return DOMPurify.sanitize(svgContent, {
      USE_PROFILES: { svg: true },
      ADD_TAGS: ["g", "defs", "linearGradient", "radialGradient", "stop", "text"],
      ADD_ATTR: [
        "id",
        "data-layer-name",
        "data-hidden",
        "display",
        "viewBox",
        "stop-color",
        "stop-opacity",
        "gradientUnits",
        "text-anchor",
      ],
    });
  }, [svgContent]);

  const svgLayers = useMemo(() => (svgContent ? extractSvgLayers(svgContent) : []), [svgContent]);
  const svgTextNodes = useMemo(() => (svgContent ? extractSvgTextNodes(svgContent) : []), [svgContent]);

  const mutateSvg = (updater: (currentSvg: string) => string) => {
    setSvgContent((prev) => (prev ? ensureLayeredSvg(updater(prev)) : prev));
  };

  useEffect(() => {
    if (!svgContent) return;
    try {
      const encoded = btoa(unescape(encodeURIComponent(svgContent)));
      setGeneratedImage(`data:image/svg+xml;base64,${encoded}`);
    } catch {}
  }, [svgContent]);

  const downloadSvgFile = (markup: string) => {
    const blob = new Blob([markup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sarvagya-vector-layers-${Date.now()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Handle Image Generation
  const handleGenerateImage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (loadingImage) return;
    if (imageTask !== "upscale" && !imagePrompt.trim()) return;
    if ((imageTask === "upscale" || imageTask === "raster_decompose") && !baseImage) {
      setImageError(`Please upload a reference image first for ${imageTask.replace("_", " ")}.`);
      return;
    }

    setLoadingImage(true);
    setImageError(null);

    try {
      const res = await fetch("/api/image-gen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: imagePrompt.trim(),
          aspectRatio,
          imageSize,
          model: imageModel,
          task: imageTask,
          transparentBackground,
          baseImage: baseImage || null,
          allowFreeFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Image generation API returned HTTP ${res.status}`);
      }
      if (data.imageUrl) {
        setGeneratedImage(data.imageUrl);
        setImageFreeTier(Boolean(data.freeTierSynthesis));
        setImageMode(data.mode || imageModel);
        if (typeof data.svgContent === "string" && data.svgContent.includes("<svg")) {
          setSvgContent(ensureLayeredSvg(data.svgContent));
        } else {
          setSvgContent(null);
        }
        setDecomposedLayers(Array.isArray(data.layers) ? data.layers : []);
      } else {
        throw new Error(data.error || "Image generation did not return image data.");
      }
    } catch (err: any) {
      setGeneratedImage(null);
      setSvgContent(null);
      setDecomposedLayers([]);
      setImageFreeTier(false);
      setImageMode(null);
      setImageError(err.message || "Failed to generate image.");
    } finally {
      setLoadingImage(false);
    }
  };

  // Handle Video Generation (sync + async polling via gemini-omni-1.2-flash + Free-Tier Storyboard WebM)
  const handleGenerateVideo = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!videoPrompt.trim() || loadingVideo) return;

    setLoadingVideo(true);
    setVideoError(null);
    setVideoFreeTier(false);
    setVideoStatusNote(videoBackground ? "Submitting Omni Video / Free-Tier request..." : "Generating video sequence...");

    try {
      const res = await fetch("/api/video-gen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: videoPrompt.trim(),
          aspectRatio: videoAspect,
          duration: videoDuration,
          resolution: videoResolution,
          baseImage: videoImage || null,
          background: videoBackground,
          ...(chainPreviousVideo && videoInteractionId ? { previousInteractionId: videoInteractionId } : {}),
          allowFreeFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Server video API returned HTTP ${res.status}`);
      }
      if (data.interactionId) {
        setVideoInteractionId(String(data.interactionId));
      }
      if (data.videoBase64) {
        const videoBlob = `data:${data.mimeType || "video/mp4"};base64,${data.videoBase64}`;
        setGeneratedVideo(videoBlob);
        setVideoFreeTier(false);
        setVideoMode(data.mode || data.model || "gemini-omni-1.2-flash");
        setVideoStatusNote(null);
      } else if (data.storyboard) {
        setVideoStatusNote("Rendering animated Canvas WebM video...");
        const webmUrl = await renderStoryboardToWebm(data.storyboard, videoAspect, videoImage);
        setGeneratedVideo(webmUrl);
        setVideoFreeTier(true);
        setVideoMode(data.mode || "gemini-3.5-flash-storyboard-free-tier");
        setVideoStatusNote(null);
      } else if (data.pending && data.interactionId) {
        const jobId = String(data.interactionId);
        let resolved = false;
        for (let attempt = 1; attempt <= 20; attempt++) {
          setVideoStatusNote(`Polling background video job (${attempt * 3}s)...`);
          await new Promise((r) => setTimeout(r, 3000));
          const pollRes = await fetch(`/api/video-gen/${encodeURIComponent(jobId)}`);
          const pollData = await pollRes.json().catch(() => ({}));
          if (!pollRes.ok) {
            throw new Error(pollData.error || `Video job poll failed (HTTP ${pollRes.status})`);
          }
          if (pollData.interactionId) {
            setVideoInteractionId(String(pollData.interactionId));
          }
          if (pollData.videoBase64) {
            const videoBlob = `data:${pollData.mimeType || "video/mp4"};base64,${pollData.videoBase64}`;
            setGeneratedVideo(videoBlob);
            setVideoFreeTier(false);
            setVideoMode(pollData.model || pollData.mode || "gemini-omni-1.2-flash");
            setVideoStatusNote(null);
            resolved = true;
            break;
          }
          if (!pollData.pending) {
            throw new Error(pollData.error || `Video interaction completed without video output (status: ${pollData.status || "unknown"}).`);
          }
        }
        if (!resolved) {
          throw new Error("Video job is still running on Google servers. Re-try polling shortly.");
        }
      } else {
        setGeneratedVideo(null);
        setVideoMode(null);
        setVideoStatusNote(null);
        setVideoError(
          data.error ||
            "Video generation did not return video output."
        );
      }
    } catch (err: any) {
      setGeneratedVideo(null);
      setVideoFreeTier(false);
      setVideoMode(null);
      setVideoStatusNote(null);
      setVideoError(
        err?.message || "Video generation request failed."
      );
    } finally {
      setLoadingVideo(false);
    }
  };

  const handleMusicRefImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMusicError(null);
    const check = validateAttachmentMeta(file.name, file.type, file.size);
    if (!check.ok) {
      setMusicError(check.error);
      e.target.value = "";
      return;
    }
    if (!check.normalizedMimeType.startsWith("image/")) {
      setMusicError(`Unsupported file type "${check.normalizedMimeType}". Upload a PNG, JPEG, or WebP inspiration image.`);
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setMusicError("Failed to read inspiration image.");
    reader.onload = (event) => {
      setMusicBaseImage(String(event.target?.result || "") || null);
    };
    reader.readAsDataURL(file);
  };

  // Handle Music Generation (Lyria 3 Clip & Pro + Free-Tier Gemini PCM WAV Synth)
  const handleGenerateMusic = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!musicPrompt.trim() || loadingMusic) return;

    setLoadingMusic(true);
    setMusicError(null);

    try {
      const res = await fetch("/api/music", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: musicPrompt.trim(),
          model: musicModel,
          baseImage: musicBaseImage || null,
          allowFreeFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Music API failed (HTTP ${res.status})`);
      }
      if (data.audioBase64) {
        const audioUrl = `data:${data.mimeType || "audio/mpeg"};base64,${data.audioBase64}`;
        setGeneratedMusic({
          audioUrl,
          lyrics: data.lyrics,
          model: data.model,
          fallback: Boolean(data.freeTierSynthesis),
        });
      } else {
        throw new Error(data.error || "Music engine did not return audio data.");
      }
    } catch (err: any) {
      setGeneratedMusic(null);
      setMusicError(err.message || "Music generation failed.");
    } finally {
      setLoadingMusic(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20">
              <Palette className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Creative Media Studio</h1>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Image synthesis (Nano Banana 2.1), Omni 1.2 Flash text/image-to-video, and Lyria 3 stereo music composition.
          </p>
        </div>

        {/* Sub-Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            onClick={() => setActiveSubTab("image")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeSubTab === "image"
                ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Image Studio</span>
          </button>
          <button
            onClick={() => setActiveSubTab("video")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeSubTab === "video"
                ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>Video Engine</span>
          </button>
          <button
            onClick={() => setActiveSubTab("music")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeSubTab === "music"
                ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span>Lyria Music</span>
          </button>
        </div>
      </div>

      {/* 1. IMAGE STUDIO */}
      {activeSubTab === "image" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-lg dark:shadow-black/20">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                    Gemini Image Studio • Verified Server Image Synthesis
                  </h2>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Generates real images via verified server catalog models with aspect ratio control.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono text-cyan-700 dark:text-cyan-400 bg-cyan-500/10 border border-cyan-500/30 shrink-0">
                  {imageModel}
                </span>
              </div>

              <form onSubmit={handleGenerateImage} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                    <span>Verified Image Model</span>
                    <span className="text-[10px] text-cyan-700 dark:text-cyan-400 font-mono">Live Server Catalog</span>
                  </label>
                  <select
                    aria-label="Image generation model"
                    value={imageModel}
                    onChange={(e) => setImageModel(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200 text-xs focus:outline-none focus:border-cyan-500 font-semibold"
                  >
                    {catalogMediaStatus.imageModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName} ({m.id})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Task Mode + Transparent Background Controls */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Studio Mode
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={transparentBackground}
                        onChange={(e) => setTransparentBackground(e.target.checked)}
                        className="w-3.5 h-3.5 accent-cyan-500"
                      />
                      <span>Transparent BG (PNG/SVG)</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {[
                      { id: "standard", label: "Standard Image" },
                      { id: "svg_layering", label: "Editable SVG Layers" },
                      { id: "upscale", label: "Upscale Image" },
                      { id: "raster_decompose", label: "Decompose Layers" },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setImageTask(t.id as any)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                          imageTask === t.id
                            ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/50"
                            : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-400"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  {(imageTask === "upscale" || imageTask === "raster_decompose") && !baseImage && (
                    <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                      <span>Attach a Reference Image below (or reuse your latest artwork) to run {imageTask.replace("_", " ")}.</span>
                      {generatedImage && (
                        <button
                          type="button"
                          onClick={() => setBaseImage(generatedImage)}
                          className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-semibold shrink-0"
                        >
                          Use Current Art
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Text Prompt {imageTask === "upscale" ? "(Optional for Upscale)" : ""}
                  </label>
                  <textarea
                    rows={4}
                    value={imagePrompt}
                    onChange={(e) => setImagePrompt(e.target.value)}
                    placeholder="Describe the image you want to generate in detail..."
                    className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-xs focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Aspect Ratio
                    </label>
                    <select
                      aria-label="Image aspect ratio"
                      value={aspectRatio}
                      onChange={(e) => setAspectRatio(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200 text-xs focus:outline-none focus:border-cyan-500"
                    >
                      <option value="1:1">1:1 (Square)</option>
                      <option value="16:9">16:9 (Landscape)</option>
                      <option value="9:16">9:16 (Portrait / Reel)</option>
                      <option value="4:3">4:3 (Standard)</option>
                      <option value="3:4">3:4 (Portrait Standard)</option>
                      <option value="3:2">3:2 (Classic 35mm)</option>
                      <option value="2:3">2:3 (Tall Portrait)</option>
                      <option value="21:9">21:9 (Cinematic Ultrawide)</option>
                      <option value="1:4">1:4 (Vertical Banner)</option>
                      <option value="4:1">4:1 (Horizontal Panorama)</option>
                      <option value="1:8">1:8 (Ultra Tall Strip)</option>
                      <option value="8:1">8:1 (Ultra Wide Ribbon)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Output Resolution
                    </label>
                    <select
                      aria-label="Image output resolution"
                      value={imageSize}
                      onChange={(e) => setImageSize(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200 text-xs focus:outline-none focus:border-cyan-500"
                    >
                      <option value="1K">1K (Standard HD)</option>
                      <option value="2K">2K (2560x1440)</option>
                      <option value="4K">4K (Studio UHD)</option>
                      <option value="8K">8K (Ultra HD — Nano Banana 3)</option>
                    </select>
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                      1K–8K &amp; SVG Layering powered by Nano Banana 3 (v1beta) + Free Vector Engine.
                    </p>
                  </div>
                </div>

                {/* Optional Reference Image for Image-to-Image Editing / Style Conditioning */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                      Reference Image to Edit / Remix (Optional)
                    </label>
                    {baseImage && (
                      <button
                        type="button"
                        onClick={() => {
                          setBaseImage(null);
                          if (refImageInputRef.current) refImageInputRef.current.value = "";
                        }}
                        className="text-[11px] text-rose-500 hover:underline flex items-center gap-1"
                      >
                        <X className="w-3 h-3" />
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    ref={refImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleReferenceImageUpload}
                    className="hidden"
                  />
                  {baseImage ? (
                    <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-cyan-500/40">
                      <img
                        src={baseImage}
                        alt="Reference preview"
                        className="w-12 h-12 rounded-lg object-cover border border-slate-300 dark:border-slate-700"
                      />
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        Reference image attached for conditioning/editing.
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => refImageInputRef.current?.click()}
                      className="w-full py-2 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 hover:border-cyan-500/60 hover:text-cyan-600 dark:hover:text-cyan-300 transition flex items-center justify-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Reference Image
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loadingImage || (imageTask !== "upscale" && !imagePrompt.trim())}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white font-semibold text-xs disabled:opacity-50 flex items-center justify-center gap-2 shadow-md shadow-cyan-950/40"
                >
                  {loadingImage ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Synthesizing High-Res Artwork...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      {imageTask === "svg_layering"
                        ? "Generate Editable SVG Layers"
                        : imageTask === "upscale"
                        ? `Upscale Image to ${imageSize}`
                        : imageTask === "raster_decompose"
                        ? "Decompose Image into RGBA Layers"
                        : "Generate Image with Gemini"}
                    </>
                  )}
                </button>
              </form>

              {imageError && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300 text-xs">
                  {imageError}
                </div>
              )}
            </div>
          </div>

          {/* Image & Editable SVG Layer Studio Display */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col items-center justify-center min-h-[350px] space-y-4">
            {generatedImage ? (
              <div className="space-y-4 w-full flex flex-col items-center">
                {svgContent && sanitizedSvg ? (
                  <div
                    aria-label="Interactive Editable SVG Preview"
                    className="w-full rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 shadow-2xl bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:14px_14px] flex items-center justify-center p-2"
                  >
                    <div
                      className="w-full max-h-[380px] flex items-center justify-center [&>svg]:max-h-[360px] [&>svg]:w-full [&>svg]:h-auto"
                      dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
                    />
                  </div>
                ) : (
                  <img
                    src={generatedImage}
                    alt="Generated"
                    referrerPolicy="no-referrer"
                    className="rounded-xl max-h-[420px] object-contain shadow-2xl border border-slate-300 dark:border-slate-700 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:14px_14px]"
                  />
                )}

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadImageAsPng(generatedImage, "sarvagya-ai-image")}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 border border-slate-300 dark:border-slate-700"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PNG
                  </button>
                  {svgContent && (
                    <button
                      type="button"
                      onClick={() => downloadSvgFile(svgContent)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1.5 border border-emerald-500/30"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .SVG
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setBaseImage(generatedImage)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium flex items-center gap-1.5 border border-slate-300 dark:border-slate-700"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Use as Reference
                  </button>
                  <button
                    type="button"
                    onClick={() => sendImageToVideoAnimation(generatedImage)}
                    className="px-3 py-1.5 rounded-lg bg-indigo-500/15 dark:bg-indigo-600/30 hover:bg-indigo-500/25 dark:hover:bg-indigo-600/50 text-indigo-700 dark:text-indigo-200 text-xs font-medium flex items-center gap-1.5 border border-indigo-500/30"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    Animate with Video AI
                  </button>
                  <span className="text-xs text-slate-500">Ratio: {aspectRatio} | Size: {imageSize}</span>
                </div>

                {imageMode && (
                  <div className="text-[11px] font-mono px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 text-slate-700 dark:text-slate-300">
                    {imageFreeTier
                      ? `Engine: ${imageMode} (Free-Tier Editable Layered SVG Engine)`
                      : `Engine: ${imageMode} (Native Gemini Image)`}
                  </div>
                )}

                {/* Interactive SVG Layer Studio Panel */}
                {svgContent && svgLayers.length > 0 && (
                  <div className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-cyan-500" />
                        Interactive SVG Layer Studio ({svgLayers.length} layers)
                      </span>
                      <span className="text-[10px] text-slate-500">Visibility • Z-Order • Fill • Text</span>
                    </div>

                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {svgLayers.map((layer, idx) => (
                        <div
                          key={layer.id}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              aria-label={layer.visible ? `Hide ${layer.label}` : `Show ${layer.label}`}
                              onClick={() => mutateSvg((curr) => toggleSvgLayerVisibility(curr, layer.id))}
                              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                            >
                              {layer.visible ? <Eye className="w-3.5 h-3.5 text-cyan-500" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                            </button>
                            <span className={`font-medium truncate ${layer.visible ? "text-slate-800 dark:text-slate-200" : "text-slate-400 line-through"}`}>
                              {layer.label}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">
                              ({layer.elementCount})
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <input
                              type="color"
                              value={/^#[0-9a-fA-F]{6}$/.test(layer.primaryColor) ? layer.primaryColor : "#38bdf8"}
                              onChange={(e) => {
                                const val = e.target.value;
                                mutateSvg((curr) => recolorSvgLayer(curr, layer.id, val));
                              }}
                              title={`Recolor ${layer.label}`}
                              aria-label={`Recolor ${layer.label}`}
                              className="w-6 h-6 rounded border border-slate-300 dark:border-slate-700 cursor-pointer bg-transparent p-0"
                            />
                            <button
                              type="button"
                              disabled={idx === 0}
                              aria-label={`Move ${layer.label} back`}
                              onClick={() => mutateSvg((curr) => moveSvgLayer(curr, layer.id, "up"))}
                              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-600 dark:text-slate-300"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === svgLayers.length - 1}
                              aria-label={`Move ${layer.label} forward`}
                              onClick={() => mutateSvg((curr) => moveSvgLayer(curr, layer.id, "down"))}
                              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-600 dark:text-slate-300"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {svgTextNodes.length > 0 && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                          <Type className="w-3 h-3 text-cyan-500" />
                          Editable SVG Text Elements
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {svgTextNodes.map((node) => (
                            <input
                              key={`${node.id}-${node.index}`}
                              type="text"
                              value={node.text}
                              onChange={(e) => {
                                const val = e.target.value;
                                mutateSvg((curr) => updateSvgTextNode(curr, node.index, val));
                              }}
                              aria-label={`Edit SVG text ${node.id}`}
                              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Raster Decomposed RGBA Layers Grid */}
                {decomposedLayers.length > 0 && (
                  <div className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Decomposed RGBA Layers ({decomposedLayers.length})
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {decomposedLayers.map((layer) => (
                        <div
                          key={layer.index}
                          className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5"
                        >
                          <img
                            src={layer.imageUrl}
                            alt={layer.label}
                            className="w-full aspect-video object-contain rounded bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:10px_10px]"
                          />
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span className="font-semibold text-slate-700 dark:text-slate-300 truncate">{layer.label}</span>
                            <button
                              type="button"
                              onClick={() => downloadImageAsPng(layer.imageUrl, `sarvagya-layer-${layer.index}`)}
                              className="text-cyan-600 dark:text-cyan-400 hover:underline shrink-0"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center space-y-2 text-slate-500">
                <ImageIcon className="w-12 h-12 mx-auto stroke-1" />
                <p className="text-xs">Your generated artwork will be presented here in high resolution.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. VIDEO ENGINE */}
      {activeSubTab === "video" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-lg dark:shadow-black/20">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Film className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                    Omni Video Studio (gemini-omni-1.2-flash)
                  </h2>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Real text-to-video and image-to-video generation powered by Google Interactions API (<code>gemini-omni-1.2-flash</code>).
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border shrink-0 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/20">
                  {videoImage ? "Image-to-Video" : "Text-to-Video"}
                </span>
              </div>

              {!catalogMediaStatus.videoAvailable && (
                <div className="px-3 py-2 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-800 dark:text-cyan-200 text-[11px] leading-relaxed">
                  Free-Tier Active: Generates animated Gemini Storyboard WebM videos directly in-browser (and upgrades automatically to Omni 1.2 Flash if billed access is attached).
                </div>
              )}

              {/* Photo Animation Input */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    Source Photo to Animate (Optional)
                  </label>
                  {videoImage && (
                    <button
                      type="button"
                      onClick={removeUploadedPhoto}
                      className="text-[11px] text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-1"
                    >
                      <X className="w-3 h-3" /> Remove Photo
                    </button>
                  )}
                </div>

                {videoImage ? (
                  <div className="relative rounded-xl border border-indigo-500/30 bg-indigo-50 dark:bg-indigo-950/20 p-2 flex items-center gap-3">
                    <img
                      src={videoImage}
                      alt="Source for animation"
                      className="w-16 h-16 object-cover rounded-lg border border-indigo-500/40"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-indigo-900 dark:text-indigo-200">Source Image Attached</p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">Submitted to server /api/video-gen if video capability is enabled.</p>
                    </div>
                  </div>
                ) : (
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500/50 bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800/70 rounded-xl p-3.5 text-center cursor-pointer transition"
                    >
                      <Upload className="w-5 h-5 mx-auto text-slate-500 dark:text-slate-400 mb-1" />
                      <p className="text-xs text-slate-700 dark:text-slate-300 font-medium">Click to upload photo to animate</p>
                      <p className="text-[10px] text-slate-500">Supports PNG, JPG, WebP. Animate portraits, landscapes, or generated art.</p>
                    </button>
                  </div>
                )}
              </div>

              <form onSubmit={handleGenerateVideo} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {videoImage ? "Animation Dynamics & Camera Motion Prompt" : "Scene Description & Motion Prompt"}
                  </label>
                  <textarea
                    rows={3}
                    value={videoPrompt}
                    onChange={(e) => setVideoPrompt(e.target.value)}
                    placeholder={
                      videoImage
                        ? "Describe how this photo should move (e.g., gentle cinematic camera pan, wind through trees, hair drifting, subtle blinking)..."
                        : "Describe scene action, camera motion, and visual transitions..."
                    }
                    className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-xs focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Aspect Ratio
                    </label>
                    <select
                      aria-label="Video aspect ratio"
                      value={videoAspect}
                      onChange={(e) => setVideoAspect(e.target.value as any)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200 text-xs focus:outline-none focus:border-cyan-500"
                    >
                      <option value="16:9">16:9 (Landscape)</option>
                      <option value="9:16">9:16 (Vertical)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Duration
                    </label>
                    <select
                      aria-label="Video duration"
                      value={videoDuration}
                      onChange={(e) => setVideoDuration(e.target.value as any)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200 text-xs focus:outline-none focus:border-cyan-500"
                    >
                      <option value="5s">5 Seconds Clip</option>
                      <option value="10s">10 Seconds Extended</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Resolution
                    </label>
                    <select
                      aria-label="Video resolution"
                      value={videoResolution}
                      onChange={(e) => setVideoResolution(e.target.value as any)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200 text-xs focus:outline-none focus:border-cyan-500"
                    >
                      <option value="360p">360p (Fast Preview)</option>
                      <option value="720p">720p (HD Cinema)</option>
                      <option value="1080p">1080p (Full HD)</option>
                      <option value="4k">4K (Omni Studio)</option>
                    </select>
                  </div>
                </div>

                {videoInteractionId && (
                  <div className="p-2.5 rounded-lg bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-between gap-2 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer text-indigo-800 dark:text-indigo-200 font-medium">
                      <input
                        type="checkbox"
                        checked={chainPreviousVideo}
                        onChange={(e) => setChainPreviousVideo(e.target.checked)}
                        className="w-3.5 h-3.5 accent-indigo-500"
                      />
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Multi-Turn Edit / Extend Previous Clip</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setChainPreviousVideo(false);
                        setVideoInteractionId(null);
                      }}
                      className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 hover:underline shrink-0"
                    >
                      Clear Chain
                    </button>
                  </div>
                )}

                <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs cursor-pointer">
                  <span className="text-slate-700 dark:text-slate-300">Async Background Job + Status Polling</span>
                  <input
                    type="checkbox"
                    checked={videoBackground}
                    onChange={(e) => setVideoBackground(e.target.checked)}
                    className="w-4 h-4 accent-indigo-500"
                  />
                </label>

                <button
                  type="submit"
                  disabled={loadingVideo || !videoPrompt.trim()}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-semibold text-xs disabled:opacity-50 flex items-center justify-center gap-2 shadow-md shadow-purple-950/40"
                >
                  {loadingVideo ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      {videoStatusNote || "Synthesizing Omni Video..."}
                    </>
                  ) : (
                    <>
                      {videoImage ? <Wand2 className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
                      {chainPreviousVideo && videoInteractionId
                        ? "Edit / Extend Chained Clip"
                        : videoImage
                        ? "Animate Photo into Video"
                        : "Generate Video"}
                    </>
                  )}
                </button>
              </form>

              {videoError && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300 text-xs">
                  {videoError}
                </div>
              )}
            </div>
          </div>

          {/* Video Display */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col items-center justify-center min-h-[350px]">
            {generatedVideo ? (
              <div className="space-y-3 w-full flex flex-col items-center">
                <video
                  src={generatedVideo}
                  controls
                  autoPlay
                  loop
                  className="rounded-xl max-h-[420px] shadow-2xl border border-slate-300 dark:border-slate-700"
                />
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <a
                    href={generatedVideo}
                    download={generatedVideo.startsWith("blob:") ? "sarvagya-ai-video.webm" : "sarvagya-ai-video.mp4"}
                    className="px-4 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 border border-slate-300 dark:border-slate-700"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Video
                  </a>
                  {videoInteractionId && (
                    <button
                      type="button"
                      onClick={() => setChainPreviousVideo(true)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 text-xs font-medium flex items-center gap-1.5 border border-indigo-500/30"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Chain Follow-Up Edit
                    </button>
                  )}
                </div>
                {videoMode && (
                  <div className="text-[11px] font-mono px-2.5 py-1 rounded border border-cyan-500/30 bg-cyan-500/10 dark:bg-cyan-950/30 text-cyan-800 dark:text-cyan-200">
                    {videoFreeTier
                      ? `Rendered via Free-Tier Canvas WebM Storyboard (${videoMode} • ${videoResolution})`
                      : `Rendered via Gemini Omni Interactions API (${videoMode} • ${videoResolution})`}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center space-y-2 text-slate-500">
                <Video className="w-12 h-12 mx-auto stroke-1" />
                <p className="text-xs">Generated video playback will appear here once rendered.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. LYRIA MUSIC */}
      {activeSubTab === "music" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-lg dark:shadow-black/20">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Music className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Lyria 3 Music Studio (Stereo Audio + Lyrics)
                </h2>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  {musicModel}
                </span>
              </div>

              <form onSubmit={handleGenerateMusic} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Lyria Model Tier
                  </label>
                  <select
                    aria-label="Music generation model"
                    value={musicModel}
                    onChange={(e) => setMusicModel(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-200 text-xs focus:outline-none focus:border-emerald-500 font-semibold"
                  >
                    {catalogMediaStatus.musicModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName} ({m.id})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Musical Direction, Tempo &amp; Lyrics Brief
                  </label>
                  <textarea
                    rows={4}
                    value={musicPrompt}
                    onChange={(e) => setMusicPrompt(e.target.value)}
                    placeholder="Describe tempo, instruments, mood, vocals, and genre..."
                    className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-xs focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {/* Optional Visual Inspiration Image */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      Inspiration Artwork (Optional)
                    </label>
                    {musicBaseImage && (
                      <button
                        type="button"
                        onClick={() => {
                          setMusicBaseImage(null);
                          if (musicRefInputRef.current) musicRefInputRef.current.value = "";
                        }}
                        className="text-[11px] text-rose-500 hover:underline flex items-center gap-1"
                      >
                        <X className="w-3 h-3" /> Clear
                      </button>
                    )}
                  </div>
                  <input
                    ref={musicRefInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleMusicRefImageUpload}
                    className="hidden"
                  />
                  {musicBaseImage ? (
                    <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-emerald-500/40">
                      <img src={musicBaseImage} alt="Music visual prompt" className="w-10 h-10 rounded-lg object-cover border border-slate-300 dark:border-slate-700" />
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">Visual prompt attached for Lyria audio conditioning.</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => musicRefInputRef.current?.click()}
                      className="w-full py-1.5 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 hover:border-emerald-500/60 hover:text-emerald-600 dark:hover:text-emerald-300 transition flex items-center justify-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Mood Image (Optional)
                    </button>
                  )}
                </div>

                {/* Genre presets */}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Cinematic Orchestral",
                    "Lo-Fi Chill Hop",
                    "Cyberpunk Synthwave",
                    "Piano Meditation",
                    "Upbeat Acoustic",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setMusicPrompt(`${preset} track with dynamic rhythm and melodic richness`)}
                      className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[11px] border border-slate-300 dark:border-slate-700"
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={loadingMusic || !musicPrompt.trim()}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold text-xs disabled:opacity-50 flex items-center justify-center gap-2 shadow-md shadow-emerald-950/40"
                >
                  {loadingMusic ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Composing Music Track via Lyria 3...
                    </>
                  ) : (
                    <>
                      <Music className="w-3.5 h-3.5" />
                      Compose Stereo Music with Lyria 3
                    </>
                  )}
                </button>
              </form>

              {musicError && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300 text-xs">
                  {musicError}
                </div>
              )}
            </div>
          </div>

          {/* Music Player Display */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-center min-h-[350px]">
            {generatedMusic ? (
              <div className="w-full space-y-4">
                <div className="text-[11px] font-mono px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 text-slate-700 dark:text-slate-300">
                  {generatedMusic.fallback
                    ? `Engine: ${generatedMusic.model || musicModel} (Free-Tier Gemini Score + PCM WAV Synth)`
                    : `Engine: ${generatedMusic.model || musicModel}`}
                </div>
                <AudioPlayer
                  src={generatedMusic.audioUrl}
                  title={generatedMusic.fallback ? "Gemini Free-Tier PCM Audio Synthesis" : "Lyria 3 Audio Synthesis"}
                  subtitle={musicPrompt}
                />
                {generatedMusic.lyrics && (
                  <div className="p-3 rounded-none bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-left text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-48 overflow-y-auto font-mono">
                    <p className="font-bold text-emerald-700 dark:text-emerald-400 mb-1">Generated Lyrics &amp; Structure:</p>
                    {generatedMusic.lyrics}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center space-y-2 text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                <Music className="w-12 h-12 mx-auto stroke-1" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Lyria 3 Audio &amp; Lyrics Stage
                </p>
                <p className="text-[11px]">
                  Compose up to 30s stereo clips with Lyria 3 Clip or full multi-section compositions with Lyria 3 Pro.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
