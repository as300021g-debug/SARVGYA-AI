import React, { useState, useEffect, useRef } from "react";
import { PnrStatusResult, TrainJourneyData } from "./types.ts";
import {
  Train,
  Clock,
  RefreshCw,
  Search,
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Newspaper,
  Ticket,
  KeyRound,
} from "lucide-react";
import { DataFreshnessBadge } from "./DataFreshnessBadge.tsx";
import { deriveFreshnessStatus } from "../../lib/freshnessUtils.ts";
import { SimpleMarkdownBlock } from "../SimpleMarkdownBlock.tsx";

export interface TrainTrackerProps {
  title?: string;
  initialTrainNumber?: string;
  autoRefreshIntervalSeconds?: number;
  className?: string;
}

export const TrainTracker: React.FC<TrainTrackerProps> = ({
  title,
  initialTrainNumber = "12002",
  autoRefreshIntervalSeconds = 30,
  className = "",
}) => {
  const [trainQuery, setTrainQuery] = useState(initialTrainNumber);
  const [journeyData, setJourneyData] = useState<TrainJourneyData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorPortals, setErrorPortals] = useState<Array<{ name: string; url: string; purpose?: string }>>([]);
  const [routeAdvisory, setRouteAdvisory] = useState<{
    query: string;
    report: string;
    sources: Array<{ title: string; uri: string }>;
    portals: Array<{ name: string; url: string; purpose?: string }>;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<"running" | "route" | "stations">("running");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [countdown, setCountdown] = useState(autoRefreshIntervalSeconds);
  const [lastRetrievedAt, setLastRetrievedAt] = useState<number | null>(null);
  const [pnrInput, setPnrInput] = useState("");
  const [pnrLoading, setPnrLoading] = useState(false);
  const [pnrResult, setPnrResult] = useState<PnrStatusResult | null>(null);
  const [pnrError, setPnrError] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const fetchTrainStatus = async (queryToFetch?: string) => {
    const q = (queryToFetch ?? trainQuery).trim();
    if (!q) return;

    setLoading(true);
    setError(null);
    setErrorPortals([]);
    setRouteAdvisory(null);

    try {
      const res = await fetch(`/api/transit/train-live/${encodeURIComponent(q)}`);
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const looksLikeRouteOrStation =
          /\b(to|from|via|between|station|junction|exp|express|mail)\b/i.test(q) ||
          /^[A-Za-z]{2,5}$/.test(q);
        const looksLikeTrainNumber = /^\d{3,5}$/.test(q);

        if (res.status === 404 && (looksLikeRouteOrStation || looksLikeTrainNumber || q.length >= 2)) {
          const fallbackRes = await fetch("/api/transit/trains", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              trainNumber: looksLikeTrainNumber ? q : undefined,
              route: q,
              station: q,
            }),
          });
          const fallbackJson = await fallbackRes.json().catch(() => ({}));
          if (fallbackRes.ok && fallbackJson?.corridorTelemetry?.stations) {
            const c = fallbackJson.corridorTelemetry;
            setJourneyData({
              ...c,
              isLive: Boolean(c.liveTrackingAvailable),
              isLiveGrounded: c.dataFreshness === "LIVE_GROUNDED",
            } as TrainJourneyData);
            setLastRetrievedAt(Date.now());
            setCountdown(autoRefreshIntervalSeconds);
            return;
          }
          if (fallbackRes.ok && fallbackJson?.statusReport) {
            setRouteAdvisory({
              query: q,
              report: fallbackJson.statusReport,
              sources: Array.isArray(fallbackJson.sources) ? fallbackJson.sources : [],
              portals: Array.isArray(fallbackJson.officialPortals) ? fallbackJson.officialPortals : [],
            });
            setLastRetrievedAt(Date.now());
            setCountdown(autoRefreshIntervalSeconds);
            return;
          }
        }

        if (Array.isArray(errBody?.officialPortals)) {
          setErrorPortals(errBody.officialPortals);
        }
        throw new Error(errBody?.error || `Railway server returned HTTP ${res.status}`);
      }
      const json = await res.json();
      const rawData: TrainJourneyData = json && json.data ? json.data : json;
      if (rawData && Array.isArray(rawData.stations)) {
        const freshness = json?.dataFreshness || (rawData as any).dataFreshness || "CALCULATED_ESTIMATE";
        const enriched = {
          ...rawData,
          isLive: Boolean(json?.isLive ?? (rawData as any).isLive),
          isLiveGrounded: Boolean(
            json?.isLiveGrounded ?? (rawData as any).isLiveGrounded ?? freshness === "LIVE_GROUNDED"
          ),
          dataFreshness: freshness,
        };
        setJourneyData(enriched as TrainJourneyData);
        setLastRetrievedAt(Date.now());
      } else {
        throw new Error("Invalid railway telemetry payload format received.");
      }
      setCountdown(autoRefreshIntervalSeconds);
    } catch (err: any) {
      console.error("[TrainTracker Error]:", err);
      setError(err?.message || "Failed to load live railway running telemetry.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTrainStatus(initialTrainNumber);
  }, [initialTrainNumber]);

  // Auto-refresh interval ticker
  useEffect(() => {
    if (!autoRefresh) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    timerRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          fetchTrainStatus();
          return autoRefreshIntervalSeconds;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [autoRefresh, trainQuery]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchTrainStatus();
  };

  const selectPreset = (num: string) => {
    setTrainQuery(num);
    fetchTrainStatus(num);
  };

  const handlePnrLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pnrInput.replace(/\D/g, "");
    if (!/^\d{10}$/.test(cleaned)) {
      setPnrError("Enter a valid 10-digit numeric Indian Railways PNR.");
      setPnrResult(null);
      return;
    }

    setPnrLoading(true);
    setPnrError(null);
    try {
      const res = await fetch("/api/transit/pnr-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pnr: cleaned }),
      });
      const json: PnrStatusResult = await res.json();
      setPnrResult(json);
      if (json.status === "INVALID_PNR" || json.status === "ERROR") {
        setPnrError(json.error || `PNR lookup returned ${json.status}.`);
      }
    } catch (err: any) {
      setPnrError(err?.message || "Failed to contact PNR verification service.");
    } finally {
      setPnrLoading(false);
    }
  };

  // SVG Railway Map projection
  const renderRailwayMap = () => {
    if (!journeyData || !journeyData.stations || journeyData.stations.length < 2) return null;

    const stations = journeyData.stations;
    const lats = stations.map((s) => s.coordinates.lat);
    const lngs = stations.map((s) => s.coordinates.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const latRange = maxLat - minLat || 1;
    const lngRange = maxLng - minLng || 1;

    const svgW = 750;
    const svgH = 380;
    const padX = 56;
    const padTop = 48;
    const padBottom = 116;

    const project = (lat: number, lng: number) => {
      const x = padX + ((lng - minLng) / lngRange) * (svgW - padX * 2);
      const y = padTop + ((maxLat - lat) / latRange) * (svgH - padTop - padBottom);
      return { x, y };
    };

    const pathPoints = stations.map((s) => project(s.coordinates.lat, s.coordinates.lng));
    const pathD = pathPoints.reduce(
      (acc, p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`),
      ""
    );

    const trainPos = journeyData.currentLocation
      ? project(journeyData.currentLocation.lat, journeyData.currentLocation.lng)
      : pathPoints[0] || { x: 56, y: 56 };
    const tooltipDx = Math.max(50 - trainPos.x, Math.min(svgW - 50 - trainPos.x, 0));
    const tooltipDy = trainPos.y < 64 ? 26 : -22;

    return (
      <div className="relative w-full rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden select-none">
        <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-96">
          <defs>
            <linearGradient id="trainTrackGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#10b981" />
              <stop offset="50%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#6366f1" />
            </linearGradient>
            <pattern id="railGrid" width="30" height="30" patternUnits="userSpaceOnUse">
              <path d="M 30 0 L 0 0 0 30" fill="none" stroke="#1e293b" strokeWidth="0.5" />
            </pattern>
          </defs>

          {/* Grid background */}
          <rect width={svgW} height={svgH} fill="#060911" />
          <rect width={svgW} height={svgH} fill="url(#railGrid)" opacity="0.4" />

          {/* Glowing Outer Track */}
          <path
            d={pathD}
            fill="none"
            stroke="#38bdf8"
            strokeWidth="6"
            opacity="0.2"
            strokeLinecap="round"
          />

          {/* Main Track */}
          <path
            d={pathD}
            fill="none"
            stroke="url(#trainTrackGrad)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="8 4"
          />

          {/* Station Markers */}
          {stations.map((s, idx) => {
            const { x, y } = pathPoints[idx];
            const isPassed = s.status === "PASSED";
            const isCurrent = s.status === "CURRENT";
            const isNext = s.status === "NEXT";

            const pinColor = isCurrent
              ? "#10b981"
              : isNext
              ? "#38bdf8"
              : isPassed
              ? "#64748b"
              : "#475569";

            return (
              <g key={s.code} transform={`translate(${x}, ${y})`}>
                <circle
                  r={isCurrent ? 7 : isNext ? 5.5 : 4}
                  fill={pinColor}
                  stroke="#0f172a"
                  strokeWidth="2"
                />
                <text
                  y={idx % 2 === 0 ? -12 : 16}
                  textAnchor="middle"
                  className={`text-[9px] font-mono font-semibold ${
                    isCurrent
                      ? "fill-emerald-400 font-bold"
                      : isNext
                      ? "fill-sky-300"
                      : "fill-slate-400"
                  }`}
                >
                  {s.code}
                </text>
              </g>
            );
          })}

          {/* LIVE MOVING TRAIN MARKER */}
          <g transform={`translate(${trainPos.x}, ${trainPos.y})`}>
            {/* Animated Radar Pulse */}
            <circle r="15" fill="#10b981" opacity="0.22" />
            <circle r="10" fill="#10b981" opacity="0.4" />
            <circle r="6" fill="#10b981" stroke="#ffffff" strokeWidth="1.5" />
            {/* Tooltip Badge */}
            <g transform={`translate(${tooltipDx}, ${tooltipDy})`}>
              <rect
                x="-46"
                y="-14"
                width="92"
                height="18"
                rx="4"
                fill="#0f172a"
                stroke="#10b981"
                strokeWidth="1"
              />
              <text
                x="0"
                y="-2"
                textAnchor="middle"
                className="text-[9px] fill-emerald-300 font-mono font-bold"
              >
                {journeyData.speedKmh} km/h •{" "}
                {(journeyData as any).isLive
                  ? "LIVE"
                  : journeyData.dataFreshness === "LIVE_GROUNDED"
                  ? "WEB"
                  : "EST"}
              </text>
            </g>
          </g>
        </svg>

        {/* Floating Telemetry Overlay */}
        <div className="absolute bottom-3 left-3 right-3 p-3 rounded-xl bg-slate-900/90 border border-slate-800 backdrop-blur-md flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Train className="w-4 h-4" />
            </span>
            <div>
              <div className="font-bold text-slate-100">{journeyData.currentLocation.description}</div>
              <div className="text-[11px] text-slate-400 font-mono">
                {journeyData.currentLocation.lat.toFixed(4)}°N, {journeyData.currentLocation.lng.toFixed(4)}°E
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 text-slate-300 font-mono text-[11px]">
            <div>
              <span className="text-slate-500">Speed:</span>{" "}
              <span className="text-emerald-400 font-bold">{journeyData.speedKmh} km/h</span>
            </div>
            <div>
              <span className="text-slate-500">Progress:</span>{" "}
              <span className="text-sky-400 font-bold">{journeyData.progressPercentage}%</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={`p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-5 ${className}`}>
      {/* 1. Header & Live Indicator */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <Train className="w-4 h-4" />
            </span>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {title || "Indian Railways Running & Corridor Tracker"}
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            {(journeyData as any)?.liveTrackingAvailable
              ? "Connected to authorized live partner NTES telemetry with station ETA & corridor route."
              : journeyData?.dataFreshness === "LIVE_GROUNDED"
              ? "Connected to Google Search & NTES / IRCTC / RailYatri / ConfirmTkt Web Grounding with official verification portals."
              : "Published timetable route interpolation, live rail news wire, and Official NTES / IRCTC verification portals."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <DataFreshnessBadge
            status={deriveFreshnessStatus({
              isLoading: loading,
              hasError: Boolean(error),
              isLive: Boolean((journeyData as any)?.isLive || journeyData?.liveTrackingAvailable),
              isLiveGrounded: Boolean(
                !journeyData?.liveTrackingAvailable &&
                  (journeyData?.dataFreshness === "LIVE_GROUNDED" || (journeyData as any)?.isLiveGrounded)
              ),
              isCalculatedEstimate: Boolean(
                journeyData &&
                  !(journeyData as any)?.isLive &&
                  !journeyData.liveTrackingAvailable &&
                  journeyData.dataFreshness !== "LIVE_CONFIRMED" &&
                  journeyData.dataFreshness !== "LIVE_GROUNDED"
              ),
              lastRetrievedAt,
            })}
            source={
              journeyData?.providerAttribution ||
              "Indian Railways NTES & Web Grounded Corridor"
            }
            lastRetrievedAt={lastRetrievedAt}
            error={error}
            onRefresh={() => fetchTrainStatus()}
            isRefreshing={loading}
          />

          {/* Auto Refresh Toggle */}
          <button
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={`px-2.5 py-1 rounded-lg text-xs font-mono border transition flex items-center gap-1.5 ${
              autoRefresh
                ? "bg-sky-50 dark:bg-slate-800 text-sky-700 dark:text-sky-400 border-sky-500/30"
                : "bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700"
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>Auto: {autoRefresh ? `${countdown}s` : "Off"}</span>
          </button>
        </div>
      </div>

      {/* 2. Search Bar & Preset Trains */}
      <div className="space-y-2.5">
        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              value={trainQuery}
              onChange={(e) => setTrainQuery(e.target.value)}
              placeholder="Search ANY 5-digit Indian Railways Train Number, Name, or Station Code (e.g. 12302, 12951, 22436, 12002, MAS)..."
              className="w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-emerald-500 font-mono"
            />
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          </div>
          <button
            type="submit"
            disabled={loading || !trainQuery.trim()}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold text-xs disabled:opacity-50 flex items-center gap-1.5 shadow-md"
          >
            {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Train className="w-3.5 h-3.5" />}
            <span>Track Train</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 pb-1 text-xs">
          <span className="text-[11px] text-slate-500 font-mono shrink-0 mr-1">Corridors:</span>
          {[
            { num: "12002", name: "Bhopal Shatabdi" },
            { num: "22436", name: "Varanasi Vande Bharat" },
            { num: "12951", name: "Mumbai Rajdhani" },
            { num: "12952", name: "Delhi Rajdhani" },
            { num: "12301", name: "Howrah Rajdhani" },
            { num: "12004", name: "Lucknow Shatabdi" },
            { num: "12050", name: "Gatimaan Express" },
            { num: "12622", name: "Tamil Nadu Exp" },
            { num: "12904", name: "Golden Temple Mail" },
            { num: "20608", name: "Mysuru Vande Bharat" },
          ].map((t) => (
            <button
              key={t.num}
              type="button"
              onClick={() => selectPreset(t.num)}
              className={`px-2.5 py-1 rounded-lg text-xs font-mono border transition shrink-0 ${
                journeyData?.trainNumber === t.num
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 font-semibold"
                  : "bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border-slate-300 dark:border-slate-700/60"
              }`}
            >
              {t.num} • {t.name}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs space-y-2.5">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          {errorPortals.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-rose-500/20">
              <span className="text-[11px] font-mono font-semibold">Official Verification Portals:</span>
              {errorPortals.map((portal) => (
                <a
                  key={portal.name}
                  href={portal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={portal.purpose}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-500/30 bg-white/60 dark:bg-slate-900/60 text-[11px] font-mono text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition"
                >
                  <span>{portal.name}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {routeAdvisory && (
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-emerald-500/30 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-emerald-700 dark:text-emerald-300 font-mono">
              Live Rail Corridor Intelligence: {routeAdvisory.query}
            </span>
          </div>
          <SimpleMarkdownBlock text={routeAdvisory.report} />
          {routeAdvisory.sources.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              {routeAdvisory.sources.map((src, i) => (
                <a
                  key={i}
                  href={src.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] font-mono text-sky-600 dark:text-sky-400"
                >
                  <span className="truncate max-w-[220px]">{src.title}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              ))}
            </div>
          )}
          {routeAdvisory.portals.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-400">
                Official Portals:
              </span>
              {routeAdvisory.portals.map((portal) => (
                <a
                  key={portal.name}
                  href={portal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-teal-500/30 bg-teal-500/10 text-[11px] font-mono text-teal-700 dark:text-teal-300"
                >
                  <span>{portal.name}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {journeyData && journeyData.sourceStation && journeyData.destinationStation && (
        <>
          {/* 3. Train Overview Hero Card */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono">
                  {journeyData.trainNumber}
                </span>
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  {journeyData.trainName}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-400 border border-slate-300 dark:border-slate-700">
                  {journeyData.trainType}
                </span>
              </div>

              <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                <span>{journeyData.sourceStation.name} ({journeyData.sourceStation.code})</span>
                <ArrowRight className="w-3 h-3 text-slate-500 dark:text-slate-600" />
                <span>{journeyData.destinationStation.name} ({journeyData.destinationStation.code})</span>
                <span className="text-slate-400 dark:text-slate-600">•</span>
                <span className="font-mono">{journeyData.totalDistanceKm} km Total</span>
              </div>
            </div>

            {/* Status Cards */}
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-right">
                <div className="text-[10px] text-slate-500 uppercase font-mono">Schedule Status</div>
                <div
                  className={`text-xs font-bold font-mono mt-0.5 ${
                    journeyData.currentDelayMinutes === null
                      ? "text-sky-600 dark:text-sky-400"
                      : journeyData.currentDelayMinutes === 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {journeyData.currentDelayMinutes === null
                    ? journeyData.dataFreshness === "LIVE_GROUNDED"
                      ? "NTES / WEB GROUNDED SCHEDULE"
                      : "SCHEDULED TIMETABLE ESTIMATE"
                    : journeyData.currentDelayMinutes === 0
                    ? "REPORTED ON TIME"
                    : `DELAYED BY ${journeyData.currentDelayMinutes} MINS`}
                </div>
              </div>

              {journeyData.nextStation && (
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-right">
                  <div className="text-[10px] text-slate-500 uppercase font-mono">Next Station ETA</div>
                  <div className="text-xs font-bold text-sky-600 dark:text-sky-400 font-mono mt-0.5">
                    {journeyData.nextStation.name} ({journeyData.nextStation.eta})
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 4. View Mode Switcher */}
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveTab("running")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  activeTab === "running"
                    ? "bg-emerald-600 text-white font-semibold"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                Running View
              </button>
              <button
                onClick={() => setActiveTab("route")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  activeTab === "route"
                    ? "bg-emerald-600 text-white font-semibold"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                Route Map
              </button>
              <button
                onClick={() => setActiveTab("stations")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  activeTab === "stations"
                    ? "bg-emerald-600 text-white font-semibold"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                Station Itinerary ({journeyData.stations.length})
              </button>
            </div>

            <span className="text-[11px] text-slate-500 font-mono hidden sm:inline">
              Data Updated: {new Date(journeyData.lastUpdated).toLocaleTimeString()}
            </span>
          </div>

          {/* 5. Active Tab Contents */}
          {activeTab === "running" && (
            <div className="space-y-4">
              {renderRailwayMap()}

              {/* Station Progress Track */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 font-mono">
                  <span>Current Station: <strong className="text-slate-900 dark:text-slate-200">{journeyData.currentStation?.name}</strong></span>
                  <span>Next Station: <strong className="text-sky-600 dark:text-sky-400">{journeyData.nextStation?.name}</strong> ({journeyData.nextStation?.distanceKm} km away)</span>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-sky-500 to-indigo-500 transition-all duration-500"
                    style={{ width: `${journeyData.progressPercentage}%` }}
                  />
                </div>

                {(journeyData.webRunningSummary || journeyData.reportedStation) && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                    {journeyData.reportedStation && (
                      <div className="font-mono text-[11px] text-teal-700 dark:text-teal-300 font-semibold">
                        Reported Station Context: {journeyData.reportedStation}
                      </div>
                    )}
                    {journeyData.webRunningSummary && (
                      <SimpleMarkdownBlock text={journeyData.webRunningSummary} />
                    )}
                  </div>
                )}

                {Array.isArray(journeyData.officialPortals) && journeyData.officialPortals.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-400">
                      Official Portals:
                    </span>
                    {journeyData.officialPortals.map((portal) => (
                      <a
                        key={portal.name}
                        href={portal.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={portal.purpose}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-teal-500/30 bg-teal-500/10 text-[11px] font-mono text-teal-700 dark:text-teal-300 hover:bg-teal-500/20 transition"
                      >
                        <span>{portal.name}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "route" && (
            <div className="space-y-4">
              {renderRailwayMap()}
              <div className="text-xs text-slate-600 dark:text-slate-400 font-mono text-center">
                Interactive Indian Railways GIS Track Projection • Source: {journeyData.providerAttribution}
              </div>
            </div>
          )}

          {activeTab === "stations" && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 font-mono border-b border-slate-200 dark:border-slate-800">
                    <th className="p-3">Status</th>
                    <th className="p-3">Station</th>
                    <th className="p-3">Code</th>
                    <th className="p-3">Sched. Arr / Dep</th>
                    <th className="p-3">Actual / Delay</th>
                    <th className="p-3">Halt</th>
                    <th className="p-3">Platform</th>
                    <th className="p-3 text-right">Dist. (km)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300 font-mono">
                  {journeyData.stations.map((st) => {
                    const isPassed = st.status === "PASSED";
                    const isCurrent = st.status === "CURRENT";
                    const isNext = st.status === "NEXT";

                    return (
                      <tr
                        key={st.code}
                        className={`transition ${
                          isCurrent
                            ? "bg-emerald-500/10 font-bold"
                            : isNext
                            ? "bg-sky-500/10"
                            : isPassed
                            ? "opacity-60 hover:bg-slate-100 dark:hover:bg-slate-800/20"
                            : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        }`}
                      >
                        <td className="p-3">
                          {isCurrent ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                              CURRENT
                            </span>
                          ) : isNext ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] bg-sky-500/15 text-sky-700 dark:text-sky-400 border border-sky-500/30">
                              NEXT
                            </span>
                          ) : isPassed ? (
                            <span className="text-slate-500 text-[10px]">PASSED</span>
                          ) : (
                            <span className="text-slate-500 text-[10px]">UPCOMING</span>
                          )}
                        </td>
                        <td className="p-3 font-semibold text-slate-900 dark:text-slate-200">{st.name}</td>
                        <td className="p-3 text-sky-600 dark:text-sky-400">{st.code}</td>
                        <td className="p-3 text-slate-600 dark:text-slate-400">
                          {st.scheduledArrival} / {st.scheduledDeparture}
                        </td>
                        <td className="p-3">
                          {st.delayArrivalMinutes === null ? (
                            <span className="text-slate-500 dark:text-slate-400">Scheduled Only</span>
                          ) : st.delayArrivalMinutes === 0 ? (
                            <span className="text-emerald-600 dark:text-emerald-400">Right Time</span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">+{st.delayArrivalMinutes}m Late</span>
                          )}
                        </td>
                        <td className="p-3">{st.haltMinutes}m</td>
                        <td className="p-3 text-slate-600 dark:text-slate-400">PF #{st.platform || "1"}</td>
                        <td className="p-3 text-right text-slate-600 dark:text-slate-400">{st.distanceKm}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* 6. Live Google News Corridor Advisories */}
          {(Array.isArray(journeyData.webHeadlines) && journeyData.webHeadlines.length > 0) ||
          (Array.isArray(journeyData.webSources) && journeyData.webSources.length > 0) ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <Newspaper className="w-4 h-4 text-sky-500" />
                  <span>Live Rail Corridor Advisories &amp; News Wire</span>
                </div>
                {journeyData.webGroundedAt && (
                  <span className="text-[10px] font-mono text-slate-500">
                    Grounded: {new Date(journeyData.webGroundedAt).toLocaleTimeString()}
                  </span>
                )}
              </div>
              {Array.isArray(journeyData.webHeadlines) && journeyData.webHeadlines.length > 0 && (
                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                  {journeyData.webHeadlines.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              )}
              {Array.isArray(journeyData.webSources) && journeyData.webSources.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {journeyData.webSources.map((src, i) => (
                    <a
                      key={i}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] font-mono text-sky-600 dark:text-sky-400 hover:border-sky-500/50 transition"
                    >
                      <span className="truncate max-w-[220px]">{src.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </>
      )}

      {/* 7. IRCTC / CRIS Live PNR Status Verification Gateway */}
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ticket className="w-4 h-4 text-amber-500" />
            <div>
              <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                PNR Status Verification (Authorized IRCTC / CRIS Gateway)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Queries official partner APIs when server credentials are configured; never fabricates passenger bookings.
              </p>
            </div>
          </div>
          {pnrResult && (
            <DataFreshnessBadge
              status={deriveFreshnessStatus({
                isLive: pnrResult.livePnrAvailable,
                isPlaceholderValue: pnrResult.status === "PLACEHOLDER_VALUE",
                isInvalidConfiguration: pnrResult.status === "INVALID_CONFIGURATION",
                isConfigurationRequired: pnrResult.status === "CONFIGURATION_REQUIRED",
                hasError: pnrResult.status === "ERROR" || pnrResult.status === "INVALID_PNR",
                lastRetrievedAt: pnrResult.checkedAt,
              })}
              source={pnrResult.providerAttribution}
              lastRetrievedAt={pnrResult.checkedAt}
              compact
            />
          )}
        </div>

        <form onSubmit={handlePnrLookup} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            inputMode="numeric"
            maxLength={10}
            value={pnrInput}
            onChange={(e) => setPnrInput(e.target.value.replace(/\D/g, "").slice(0, 10))}
            placeholder="Enter 10-digit PNR number..."
            aria-label="10-digit Indian Railways PNR number"
            className="flex-1 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={pnrLoading || pnrInput.length !== 10}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 font-semibold text-xs disabled:opacity-50 flex items-center justify-center gap-1.5 transition"
          >
            {pnrLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Ticket className="w-3.5 h-3.5" />}
            <span>Check PNR Status</span>
          </button>
        </form>

        {pnrError && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{pnrError}</span>
          </div>
        )}

        {(pnrResult?.status === "CONFIGURATION_REQUIRED" ||
          pnrResult?.status === "PLACEHOLDER_VALUE" ||
          pnrResult?.status === "INVALID_CONFIGURATION") && (
          <div
            className={`p-3 rounded-xl border text-xs space-y-1.5 ${
              pnrResult.status === "INVALID_CONFIGURATION"
                ? "bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200"
                : "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200"
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>
                {pnrResult.status === "PLACEHOLDER_VALUE"
                  ? `Placeholder Credentials Rejected for Live PNR Lookup (${pnrResult.pnr})`
                  : pnrResult.status === "INVALID_CONFIGURATION"
                  ? `Invalid Partner Endpoint Configuration for PNR Lookup (${pnrResult.pnr})`
                  : `Partner Credentials Required for Live PNR Lookup (${pnrResult.pnr})`}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed">{pnrResult.error}</p>
            {Array.isArray(pnrResult.placeholderVars) && pnrResult.placeholderVars.length > 0 && (
              <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300">
                Placeholder Variables Detected: {pnrResult.placeholderVars.join(", ")}
              </div>
            )}
            {Array.isArray(pnrResult.invalidVars) && pnrResult.invalidVars.length > 0 && (
              <div className="text-[10px] font-mono text-rose-700 dark:text-rose-300">
                Malformed Configuration Variables: {pnrResult.invalidVars.join(", ")}
              </div>
            )}
            {Array.isArray(pnrResult.requiredCredentials) && pnrResult.requiredCredentials.length > 0 && (
              <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300">
                Server Environment Variables: {pnrResult.requiredCredentials.join(", ")}
              </div>
            )}
          </div>
        )}

        {pnrResult?.status === "LIVE_CONFIRMED" && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                PNR {pnrResult.pnr} • {pnrResult.trainNumber} {pnrResult.trainName}
              </span>
              <span className="text-emerald-700 dark:text-emerald-300">
                {pnrResult.boardingStation} → {pnrResult.destinationStation} • {pnrResult.chartStatus}
              </span>
            </div>
            {Array.isArray(pnrResult.passengers) && pnrResult.passengers.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {pnrResult.passengers.map((p) => (
                  <div
                    key={p.passengerIndex}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[11px] flex items-center justify-between"
                  >
                    <span>Pax #{p.passengerIndex} ({p.bookingStatus})</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {p.currentStatus}
                      {p.coach ? ` • ${p.coach}${p.berth ? `/${p.berth}` : ""}` : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {Array.isArray(pnrResult?.officialPortals) && pnrResult.officialPortals.length > 0 && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-400">
              Verify Directly on Official Portals:
            </span>
            {pnrResult.officialPortals.map((portal) => (
              <a
                key={portal.name}
                href={portal.url}
                target="_blank"
                rel="noopener noreferrer"
                title={portal.purpose}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-500/30 bg-amber-500/10 text-[11px] font-mono text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 transition"
              >
                <span>{portal.name}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
