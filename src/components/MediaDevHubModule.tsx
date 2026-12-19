import React, { useState, useEffect, useCallback } from "react";
import {
  Youtube,
  Image as ImageIcon,
  Cloud,
  Gauge,
  Smartphone,
  Chrome,
  ExternalLink,
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Upload,
  Sparkles,
  Database,
  ShieldCheck,
} from "lucide-react";
import { ActiveTab } from "../types";
import { SimpleMarkdownBlock } from "./SimpleMarkdownBlock";
import { validateAttachmentMeta } from "../lib/attachmentUtils";

import { useFirebase } from "../lib/FirebaseContext";

interface MediaDevHubModuleProps {
  initialSection?: "media" | "dev";
  onNavigateTab: (tab: ActiveTab) => void;
  onAskGemini?: (prompt: string) => void;
}

interface YouTubeDataApiPayload {
  configured?: boolean;
  videoDetails?: {
    videoId: string;
    title: string;
    channelTitle: string;
    publishedAt: string | null;
    duration: string | null;
    viewCount: number | null;
    likeCount: number | null;
    commentCount: number | null;
    descriptionSnippet: string | null;
  } | null;
  searchResults?: Array<{
    videoId: string;
    title: string;
    channelTitle: string;
    publishedAt: string | null;
    thumbnailUrl: string | null;
    url: string;
  }>;
  error?: string;
}

interface YouTubeResearchResult {
  oembed?: {
    title: string;
    authorName: string;
    authorUrl?: string;
    thumbnailUrl?: string;
    providerName: string;
    canonicalUrl: string;
  } | null;
  oembedNotice?: string | null;
  youtubeDataApiConfigured?: boolean;
  youtubeDataApi?: YouTubeDataApiPayload | null;
  summary: string;
  sources: Array<{ title: string; uri: string }>;
  modelUsed?: string;
}

interface PageSpeedResult {
  url: string;
  strategy: "mobile" | "desktop";
  fetchTime: string;
  probeSource?: string;
  note?: string;
  scores: {
    performance: number | null;
    accessibility: number | null;
    bestPractices: number | null;
    seo: number | null;
  };
  metrics: {
    firstContentfulPaint: string;
    largestContentfulPaint: string;
    cumulativeLayoutShift: string;
    totalBlockingTime: string;
    speedIndex: string;
  };
}

export const MediaDevHubModule: React.FC<MediaDevHubModuleProps> = ({
  initialSection = "media",
  onNavigateTab,
  onAskGemini,
}) => {
  const [section, setSection] = useState<"media" | "dev">(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // YouTube Discovery & Research state
  const [ytUrl, setYtUrl] = useState("");
  const [ytQuery, setYtQuery] = useState("");
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytResult, setYtResult] = useState<YouTubeResearchResult | null>(null);

  // Local Photo Vision Analyzer state (honest companion to Google Photos)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoPrompt, setPhotoPrompt] = useState("Identify objects, extract visible text, and summarize key context cleanly.");
  const [photoAnalysis, setPhotoAnalysis] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Cloud & Dev Telemetry state
  const { accessToken } = useFirebase();
  const [healthInfo, setHealthInfo] = useState<any>(null);
  const [cloudSqlInfo, setCloudSqlInfo] = useState<any>(null);
  const [providersInfo, setProvidersInfo] = useState<Record<string, any> | null>(null);
  const [gcsStatus, setGcsStatus] = useState<any>(null);
  const [gcsBucket, setGcsBucket] = useState("gcp-public-data-landsat");
  const [gcsPrefix, setGcsPrefix] = useState("");
  const [gcsLoading, setGcsLoading] = useState(false);
  const [gcsError, setGcsError] = useState<string | null>(null);
  const [gcsResult, setGcsResult] = useState<any>(null);
  const [devTelemetryLoading, setDevTelemetryLoading] = useState(false);

  // PageSpeed Insights state
  const [psiUrl, setPsiUrl] = useState("https://example.com");
  const [psiStrategy, setPsiStrategy] = useState<"mobile" | "desktop">("mobile");
  const [psiLoading, setPsiLoading] = useState(false);
  const [psiError, setPsiError] = useState<string | null>(null);
  const [psiResult, setPsiResult] = useState<PageSpeedResult | null>(null);

  const loadDevTelemetry = useCallback(async () => {
    setDevTelemetryLoading(true);
    try {
      const [h, sql, prov, gcs] = await Promise.allSettled([
        fetch("/api/health").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/cloudsql/status").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/models/providers").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/google/storage/status").then((r) => (r.ok ? r.json() : null)),
      ]);
      if (h.status === "fulfilled") setHealthInfo(h.value);
      if (sql.status === "fulfilled") setCloudSqlInfo(sql.value);
      if (prov.status === "fulfilled" && prov.value?.providers) setProvidersInfo(prov.value.providers);
      if (gcs.status === "fulfilled" && gcs.value) {
        setGcsStatus(gcs.value);
        if (gcs.value.defaultBucket) {
          setGcsBucket(gcs.value.defaultBucket);
        }
      }
    } finally {
      setDevTelemetryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (section === "dev") {
      loadDevTelemetry();
    }
  }, [section, loadDevTelemetry]);

  const handleInspectGcsBucket = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanBucket = gcsBucket.trim();
    if (!cleanBucket) return;
    setGcsLoading(true);
    setGcsError(null);
    setGcsResult(null);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      const res = await fetch("/api/google/storage/objects", {
        method: "POST",
        headers,
        body: JSON.stringify({
          bucket: cleanBucket,
          prefix: gcsPrefix.trim() || undefined,
          maxResults: 15,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || `GCS API returned HTTP ${res.status}`);
      }
      setGcsResult(data);
    } catch (err: any) {
      setGcsError(err?.message || "Could not inspect Google Cloud Storage bucket.");
    } finally {
      setGcsLoading(false);
    }
  };

  const handleRunYouTubeResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytUrl.trim() && !ytQuery.trim()) return;
    setYtLoading(true);
    setYtError(null);
    setYtResult(null);
    try {
      const res = await fetch("/api/youtube/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoUrl: ytUrl.trim(),
          query: ytQuery.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setYtResult(data);
    } catch (err: any) {
      setYtError(err?.message || "YouTube research request failed.");
    } finally {
      setYtLoading(false);
    }
  };

  const handleLocalImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoAnalysis(null);
    setPhotoError(null);
    const check = validateAttachmentMeta(file.name, file.type, file.size);
    if (!check.ok) {
      setPhotoError(check.error);
      e.target.value = "";
      return;
    }
    if (!check.normalizedMimeType.startsWith("image/")) {
      setPhotoError(`Unsupported file type "${check.normalizedMimeType}". Please select an image file (PNG, JPEG, WebP, GIF).`);
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setPhotoError("Failed to read selected image file.");
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPhotoPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzeLocalPhoto = async () => {
    if (!photoPreview) return;
    setPhotoLoading(true);
    setPhotoError(null);
    try {
      const res = await fetch("/api/vision/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: photoPreview,
          prompt: photoPrompt.trim() || "Analyze this image accurately.",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setPhotoAnalysis(data.analysis || "No observation returned.");
    } catch (err: any) {
      setPhotoError(err?.message || "Image analysis failed.");
    } finally {
      setPhotoLoading(false);
    }
  };

  const handleRunPageSpeed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!psiUrl.trim()) return;
    setPsiLoading(true);
    setPsiError(null);
    setPsiResult(null);
    try {
      const res = await fetch("/api/dev/pagespeed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: psiUrl.trim(),
          strategy: psiStrategy,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setPsiResult(data);
    } catch (err: any) {
      setPsiError(err?.message || "PageSpeed Insights request failed.");
    } finally {
      setPsiLoading(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto w-full space-y-6">
      {/* Header & Section Toggle */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            SARVAGYA AI · Media &amp; Developer Platforms
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {section === "media"
              ? "YouTube Research & Google Photos Portal"
              : "Google Cloud, Firebase, PageSpeed & Android Dev"}
          </h1>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-1 shrink-0">
          <button
            type="button"
            onClick={() => setSection("media")}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition ${
              section === "media"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            <Youtube className="w-3.5 h-3.5 text-rose-500" />
            <span>YouTube &amp; Photos</span>
          </button>
          <button
            type="button"
            onClick={() => setSection("dev")}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition ${
              section === "dev"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            <Cloud className="w-3.5 h-3.5 text-cyan-500" />
            <span>Cloud, Web &amp; Android</span>
          </button>
        </div>
      </div>

      {/* ========================= SECTION 1: YOUTUBE & PHOTOS ========================= */}
      {section === "media" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* YouTube Official Discovery & Study Research */}
          <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="space-y-0.5">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Youtube className="w-4 h-4 text-rose-500" />
                  <span>YouTube Official Discovery &amp; Study Lab</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Live official YouTube oEmbed metadata + Search-grounded study notes. Zero copyrighted stream downloading.
                </p>
              </div>
              <a
                href="https://www.youtube.com"
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline flex items-center gap-1 shrink-0"
              >
                Open YouTube <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <form onSubmit={handleRunYouTubeResearch} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Official YouTube URL (optional — fetches live oEmbed metadata)
                </label>
                <input
                  type="url"
                  value={ytUrl}
                  onChange={(e) => setYtUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Topic or Research Question
                </label>
                <input
                  type="text"
                  value={ytQuery}
                  onChange={(e) => setYtQuery(e.target.value)}
                  placeholder="e.g. Transformer attention mechanism MIT lecture or creator study guide"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={ytLoading || (!ytUrl.trim() && !ytQuery.trim())}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  {ytLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>{ytLoading ? "Researching..." : "Fetch Metadata & Study Guide"}</span>
                </button>
                <a
                  href="https://studio.youtube.com"
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-cyan-500/50 flex items-center gap-1"
                >
                  YouTube Studio <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href="https://music.youtube.com"
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-cyan-500/50 flex items-center gap-1"
                >
                  YT Music <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </form>

            {ytError && (
              <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{ytError}</span>
              </div>
            )}

            {ytResult && (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                {ytResult.oembed && (
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex gap-3">
                    {ytResult.oembed.thumbnailUrl && (
                      <img
                        src={ytResult.oembed.thumbnailUrl}
                        alt={ytResult.oembed.title}
                        className="w-28 h-16 object-cover rounded border border-slate-200 dark:border-slate-800 shrink-0"
                      />
                    )}
                    <div className="min-w-0 space-y-1 text-xs">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                        {ytResult.oembed.title}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        Channel: {ytResult.oembed.authorName}
                      </div>
                      <a
                        href={ytResult.oembed.canonicalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 hover:underline font-medium"
                      >
                        Watch on YouTube <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                )}

                {ytResult.oembedNotice && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">{ytResult.oembedNotice}</p>
                )}

                {ytResult.youtubeDataApiConfigured === false && (
                  <div className="px-3 py-2 rounded-lg border border-amber-500/30 bg-amber-500/5 text-[11px] text-amber-700 dark:text-amber-300 font-mono">
                    oEmbed + Google Search Grounding Active · Set server YOUTUBE_DATA_API_KEY for full YouTube Data API v3 view counts &amp; search stats.
                  </div>
                )}

                {ytResult.youtubeDataApi?.error && (
                  <div className="px-3 py-2 rounded-lg border border-amber-500/30 bg-amber-500/5 text-[11px] text-amber-700 dark:text-amber-300">
                    YouTube Data API v3 notice: {ytResult.youtubeDataApi.error}
                  </div>
                )}

                {ytResult.youtubeDataApi?.videoDetails && (
                  <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/5 text-xs space-y-1.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      YouTube Data API v3 Live Statistics
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px] font-mono text-slate-700 dark:text-slate-300">
                      <span>Channel: {ytResult.youtubeDataApi.videoDetails.channelTitle}</span>
                      {ytResult.youtubeDataApi.videoDetails.viewCount !== null && (
                        <span>Views: {ytResult.youtubeDataApi.videoDetails.viewCount.toLocaleString()}</span>
                      )}
                      {ytResult.youtubeDataApi.videoDetails.likeCount !== null && (
                        <span>Likes: {ytResult.youtubeDataApi.videoDetails.likeCount.toLocaleString()}</span>
                      )}
                      {ytResult.youtubeDataApi.videoDetails.duration && (
                        <span>Duration: {ytResult.youtubeDataApi.videoDetails.duration}</span>
                      )}
                    </div>
                  </div>
                )}

                {ytResult.youtubeDataApi?.searchResults && ytResult.youtubeDataApi.searchResults.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      YouTube Data API v3 Matches ({ytResult.youtubeDataApi.searchResults.length})
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {ytResult.youtubeDataApi.searchResults.map((item) => (
                        <a
                          key={item.videoId}
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-rose-500/50 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{item.title}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{item.channelTitle}</div>
                          </div>
                          <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 max-h-80 overflow-y-auto">
                  <SimpleMarkdownBlock text={ytResult.summary} />
                </div>

                {ytResult.sources?.length > 0 && (
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold text-slate-700 dark:text-slate-300">Grounded Sources:</div>
                    <div className="flex flex-wrap gap-2">
                      {ytResult.sources.slice(0, 5).map((src, i) => (
                        <a
                          key={i}
                          href={src.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-cyan-700 dark:text-cyan-400 hover:underline"
                        >
                          <span className="truncate max-w-[180px]">{src.title || src.uri}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Google Photos Honest Portal + Local Vision Lab */}
          <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="space-y-0.5">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-sky-500" />
                  <span>Google Photos &amp; Vision Image Analyzer</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Honest API transparency + real Gemini Vision inspection for your own uploaded images.
                </p>
              </div>
              <a
                href="https://photos.google.com"
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline flex items-center gap-1 shrink-0"
              >
                Google Photos <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 space-y-1.5">
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />
                <span>Why Bulk Photo Library Sync Is Disabled by Google</span>
              </div>
              <p className="leading-relaxed">
                Effective March 31, 2025, Google removed broad <code className="font-mono">photoslibrary.readonly</code> scopes for third-party web apps. Only explicit session-based Google Photos Picker selection is permitted. Use Google Photos Web above, or upload any local photo below for instant Gemini Vision OCR &amp; analysis.
              </p>
              <a
                href="https://developers.google.com/photos/picker/guides/get-started-picker"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold hover:underline"
              >
                Photos Picker API Reference <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {/* Real Local Photo Upload -> Gemini Vision */}
            <div className="space-y-3">
              <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-cyan-500/60 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300 transition">
                <Upload className="w-4 h-4 text-cyan-500" />
                <span>Select Image to Inspect with Gemini Vision</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLocalImageSelect}
                  className="hidden"
                />
              </label>

              {photoPreview && (
                <div className="space-y-2.5">
                  <img
                    src={photoPreview}
                    alt="Selected for Gemini Vision inspection"
                    className="max-h-48 w-full object-contain rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    value={photoPrompt}
                    onChange={(e) => setPhotoPrompt(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleAnalyzeLocalPhoto}
                    disabled={photoLoading}
                    className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    {photoLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>{photoLoading ? "Analyzing Image..." : "Analyze with Gemini Vision"}</span>
                  </button>
                </div>
              )}

              {photoError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{photoError}</p>
              )}

              {photoAnalysis && (
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 max-h-64 overflow-y-auto">
                  <SimpleMarkdownBlock text={photoAnalysis} />
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateTab("vision-lab")}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-cyan-500/50"
                >
                  Open Full Vision &amp; Document Lab
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab("creative")}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-cyan-500/50"
                >
                  Open Creative Studio (Imagen / Veo)
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ========================= SECTION 2: CLOUD, WEB & ANDROID ========================= */}
      {section === "dev" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Live PageSpeed Insights v5 Auditor */}
            <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Gauge className="w-4 h-4 text-emerald-500" />
                    <span>Google PageSpeed Insights v5 (Live Lighthouse)</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    SSRF-safe proxy to Google&apos;s official PageSpeed Insights API for real Performance, Accessibility &amp; SEO scores.
                  </p>
                </div>
                <a
                  href="https://pagespeed.web.dev/"
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline flex items-center gap-1 shrink-0"
                >
                  Web Portal <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <form onSubmit={handleRunPageSpeed} className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={psiUrl}
                    onChange={(e) => setPsiUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                  <select
                    aria-label="Lighthouse strategy"
                    value={psiStrategy}
                    onChange={(e) => setPsiStrategy(e.target.value as "mobile" | "desktop")}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                  >
                    <option value="mobile">Mobile</option>
                    <option value="desktop">Desktop</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={psiLoading || !psiUrl.trim()}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  {psiLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Gauge className="w-3.5 h-3.5" />
                  )}
                  <span>{psiLoading ? "Running Live Lighthouse..." : "Run PageSpeed Audit"}</span>
                </button>
              </form>

              {psiError && (
                <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{psiError}</span>
                </div>
              )}

              {psiResult && (
                <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {psiResult.note && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {psiResult.note}
                    </div>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    {[
                      { label: "Performance", val: psiResult.scores.performance },
                      { label: "Accessibility", val: psiResult.scores.accessibility },
                      { label: "Best Practices", val: psiResult.scores.bestPractices },
                      { label: "SEO", val: psiResult.scores.seo },
                    ].map((s) => (
                      <div
                        key={s.label}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                      >
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{s.label}</div>
                        <div
                          className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                            typeof s.val === "number" && s.val >= 90
                              ? "text-emerald-600 dark:text-emerald-400"
                              : typeof s.val === "number" && s.val >= 50
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {s.val ?? "N/A"}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {[
                      ["First Contentful Paint", psiResult.metrics.firstContentfulPaint],
                      ["Largest Contentful Paint", psiResult.metrics.largestContentfulPaint],
                      ["Cumulative Layout Shift", psiResult.metrics.cumulativeLayoutShift],
                      ["Total Blocking Time", psiResult.metrics.totalBlockingTime],
                      ["Speed Index", psiResult.metrics.speedIndex],
                    ].map(([k, v]) => (
                      <div key={k} className="px-3 py-2 flex items-center justify-between">
                        <span className="text-slate-600 dark:text-slate-400">{k}</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {v}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Runtime Firebase, Cloud SQL & GCP Telemetry */}
            <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Database className="w-4 h-4 text-cyan-500" />
                  <span>Live Firebase, Cloud SQL &amp; GCP Environment</span>
                </h2>
                <button
                  type="button"
                  onClick={loadDevTelemetry}
                  disabled={devTelemetryLoading}
                  aria-label="Refresh environment telemetry"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${devTelemetryLoading ? "animate-spin" : ""}`} />
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="p-3 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Firebase Project ID</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    gen-lang-client-0638132824
                  </span>
                </div>
                <div className="p-3 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Server Runtime Health</span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {healthInfo ? `${healthInfo.status} (${healthInfo.uptimeSeconds}s)` : "Checking..."}
                  </span>
                </div>
                <div className="p-3 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Persistence Mode</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {cloudSqlInfo?.mode === "postgresql" ? "postgresql" : "firestore_atomic_json"}
                  </span>
                </div>
                <div className="p-3 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Gemini API Key</span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                    {providersInfo?.gemini?.isConfigured ? "Server-Side Active" : "Verify Config"}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  GCP / IAM &amp; Billing Policy
                </div>
                <p className="leading-relaxed">
                  SARVAGYA never exposes secrets or modifies Google Cloud IAM, Compute instances, or billing accounts from browser UI. Manage billing &amp; service accounts directly inside Google Cloud Console.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href="https://console.cloud.google.com"
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-cyan-500/50 flex items-center gap-1"
                >
                  Google Cloud Console <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href="https://console.firebase.google.com"
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-cyan-500/50 flex items-center gap-1"
                >
                  Firebase Console <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => onNavigateTab("software-studio")}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold"
                >
                  Open Software Studio
                </button>
              </div>
            </section>
          </div>

          {/* Google Cloud Storage (GCS) Bucket & Object Inspector */}
          <section
            data-testid="gcs-bucket-inspector"
            className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-sky-500" />
                  <span>Google Cloud Storage (GCS) Bucket &amp; Object Inspector</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Live SSRF-safe proxy to the official GCS JSON API v1 (<code className="font-mono">storage.googleapis.com/storage/v1</code>). Inspect public Google Cloud datasets or authorized private buckets.
                </p>
              </div>
              <span className="text-[11px] font-mono px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 shrink-0">
                {gcsStatus?.defaultBucket
                  ? `Default: ${gcsStatus.defaultBucket}`
                  : accessToken
                  ? "Workspace OAuth Ready"
                  : "Public / On-Demand Mode"}
              </span>
            </div>

            <form onSubmit={handleInspectGcsBucket} className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <div className="md:col-span-5">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  GCS Bucket Name
                </label>
                <input
                  type="text"
                  value={gcsBucket}
                  onChange={(e) => setGcsBucket(e.target.value)}
                  placeholder="gcp-public-data-landsat"
                  aria-label="GCS bucket name"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Object Prefix (optional)
                </label>
                <input
                  type="text"
                  value={gcsPrefix}
                  onChange={(e) => setGcsPrefix(e.target.value)}
                  placeholder="e.g. L8/001/"
                  aria-label="GCS object prefix"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>
              <div className="md:col-span-3 flex items-end">
                <button
                  type="submit"
                  disabled={gcsLoading || !gcsBucket.trim()}
                  className="w-full px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  {gcsLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Database className="w-3.5 h-3.5" />
                  )}
                  <span>{gcsLoading ? "Listing..." : "List Bucket Objects"}</span>
                </button>
              </div>
            </form>

            {gcsError && (
              <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{gcsError}</span>
              </div>
            )}

            {gcsResult && (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-600 dark:text-slate-300">
                  <span>
                    Bucket: <strong className="text-slate-900 dark:text-slate-100">gs://{gcsResult.bucket}</strong>
                  </span>
                  <span>
                    Auth Mode: <strong className="text-emerald-600 dark:text-emerald-400">{gcsResult.authMode}</strong> ·{" "}
                    {Array.isArray(gcsResult.objects) ? gcsResult.objects.length : 0} objects
                  </span>
                </div>

                {Array.isArray(gcsResult.objects) && gcsResult.objects.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-300">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Object Key</th>
                          <th className="px-3 py-2 font-semibold">Content-Type</th>
                          <th className="px-3 py-2 font-semibold text-right">Size</th>
                          <th className="px-3 py-2 font-semibold text-right">Updated</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-[11px]">
                        {gcsResult.objects.map((obj: any) => (
                          <tr key={obj.name} className="hover:bg-slate-50 dark:hover:bg-slate-950/60">
                            <td className="px-3 py-2 text-slate-900 dark:text-slate-100 break-all">{obj.name}</td>
                            <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{obj.contentType}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                              {obj.sizeBytes?.toLocaleString?.() ?? obj.sizeBytes} B
                            </td>
                            <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">
                              {obj.updated ? new Date(obj.updated).toLocaleDateString() : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bucket reachable ({gcsResult.authMode}), but 0 objects matched the current prefix.
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Android, Chrome & Developer Portals */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-slate-100">
                <Smartphone className="w-4 h-4 text-emerald-500" />
                <span>Android &amp; Play Console</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Kotlin, Jetpack Compose, Android Studio, and Google Play Publishing API documentation.
              </p>
              <div className="flex flex-wrap gap-2 pt-1 text-xs">
                <a
                  href="https://developer.android.com"
                  target="_blank"
                  rel="noreferrer"
                  className="text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1"
                >
                  Android Dev <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href="https://play.google.com/console"
                  target="_blank"
                  rel="noreferrer"
                  className="text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1"
                >
                  Play Console <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-slate-100">
                <Chrome className="w-4 h-4 text-sky-500" />
                <span>Chrome, Web &amp; Search Console</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Chrome DevTools, Chrome Web Store extensions, Core Web Vitals, and Search Console verification.
              </p>
              <div className="flex flex-wrap gap-2 pt-1 text-xs">
                <a
                  href="https://developer.chrome.com/docs/devtools"
                  target="_blank"
                  rel="noreferrer"
                  className="text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1"
                >
                  DevTools Docs <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href="https://search.google.com/search-console"
                  target="_blank"
                  rel="noreferrer"
                  className="text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1"
                >
                  Search Console <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-slate-100">
                <Sparkles className="w-4 h-4 text-purple-500" />
                <span>AI Cloud &amp; Architecture Assistant</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Launch Gemini pre-configured with Cloud, Firestore security rules, and Android Kotlin instructions.
              </p>
              {onAskGemini && (
                <button
                  type="button"
                  onClick={() =>
                    onAskGemini(
                      "Help me design a secure production Google Cloud + Firebase architecture with Firestore rules and least-privilege IAM."
                    )
                  }
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-cyan-500/50"
                >
                  Ask Cloud Architect Gemini
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
