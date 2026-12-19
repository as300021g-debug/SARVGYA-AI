// ============================================================================
// SARVAGYA AI — UNIVERSAL GOOGLE MAPS LIVE TELEMETRY EXPLORER
// Built in India • Created by Aryan Sharma
// 100% Zero-Legacy Compliant with Google Maps Platform Standards
// Uses @vis.gl/react-google-maps with AdvancedMarkerElement & DEMO_MAP_ID
// ============================================================================

import React, { useState, useEffect } from "react";
import {
  APIProvider,
  Map,
  AdvancedMarker,
  Pin,
  InfoWindow,
} from "@vis.gl/react-google-maps";
import {
  MapPin,
  Plane,
  Satellite,
  Train,
  ShieldCheck,
  ExternalLink,
  Layers,
  Search,
  Compass,
  Radio,
  Eye,
  Crosshair,
} from "lucide-react";
import { DataFreshnessBadge } from "./visual/DataFreshnessBadge";
import { deriveFreshnessStatus } from "../lib/freshnessUtils";
import { validateClientMapsKey } from "../lib/envConfigUtils";

export interface TelemetryEntity {
  id: string;
  name: string;
  type: "flight" | "satellite" | "train" | "hub";
  lat: number | null;
  lng: number | null;
  altitude?: string;
  speed?: string;
  status: string;
  origin?: string;
  destination?: string;
  details: string;
  operator?: string;
  isLive?: boolean;
  dataFreshness?:
    | "LIVE_API"
    | "LIVE_CONFIRMED"
    | "LIVE_GROUNDED"
    | "PROPAGATED_ESTIMATE"
    | "CALCULATED_ESTIMATE"
    | "ESTIMATED_FALLBACK"
    | "SCHEDULED_TIMETABLE"
    | "SCHEDULED_ESTIMATE"
    | "REFERENCE_HUB"
    | "UNAVAILABLE"
    | "OFFLINE";
}

const REFERENCE_HUB_ENTITIES: TelemetryEntity[] = [
  {
    id: "hub-bengaluru",
    name: "Bengaluru Space & AI Tech Corridor",
    type: "hub",
    lat: 12.9716,
    lng: 77.5946,
    status: "Static Reference Hub",
    details: "Reference coordinates for Bengaluru aerospace and technology corridor.",
    operator: "Static Reference Node",
    isLive: false,
    dataFreshness: "REFERENCE_HUB",
  },
  {
    id: "hub-delhi",
    name: "New Delhi National Innovation Core",
    type: "hub",
    lat: 28.6139,
    lng: 77.2090,
    status: "Static Reference Hub",
    details: "Reference coordinates for New Delhi civic and rail terminus hub.",
    operator: "Static Reference Node",
    isLive: false,
    dataFreshness: "REFERENCE_HUB",
  },
];

export const UniversalMapExplorer: React.FC = () => {
  const [entities, setEntities] = useState<TelemetryEntity[]>(REFERENCE_HUB_ENTITIES);
  const [activeType, setActiveType] = useState<"all" | "flight" | "satellite" | "train" | "hub">("all");
  const [selectedEntity, setSelectedEntity] = useState<TelemetryEntity>(REFERENCE_HUB_ENTITIES[0]);
  const [isInfoWindowOpen, setIsInfoWindowOpen] = useState(true);
  const [searchFilter, setSearchFilter] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRetrievedAt, setLastRetrievedAt] = useState<number | null>(null);
  const [isLiveFeed, setIsLiveFeed] = useState<boolean>(false);
  const [feedError, setFeedError] = useState<string | null>(null);

  const apiKey = (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || "";
  const hasValidMapsKey = validateClientMapsKey(apiKey).valid;

  const hasValidCoords = (ent: TelemetryEntity | null | undefined): ent is TelemetryEntity & { lat: number; lng: number } =>
    Boolean(ent && typeof ent.lat === "number" && Number.isFinite(ent.lat) && typeof ent.lng === "number" && Number.isFinite(ent.lng));

  // Poll live telemetry endpoints if available
  const fetchLiveTelemetry = async () => {
    setIsRefreshing(true);
    setFeedError(null);
    try {
      const [satRes, fltRes, trnRes] = await Promise.allSettled([
        fetch("/api/space/satellites").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Satellites HTTP ${r.status}`)))),
        fetch("/api/transit/flights").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Flights HTTP ${r.status}`)))),
        fetch("/api/transit/trains").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Trains HTTP ${r.status}`)))),
      ]);

      const hasLiveSats = satRes.status === "fulfilled" && Array.isArray(satRes.value?.satellites) && satRes.value.satellites.length > 0;
      const hasLiveFlights = fltRes.status === "fulfilled" && Array.isArray(fltRes.value?.flights) && fltRes.value.flights.length > 0;
      const hasLiveTrains = trnRes.status === "fulfilled" && Array.isArray(trnRes.value?.trains) && trnRes.value.trains.length > 0;

      const liveList: TelemetryEntity[] = [];
      let liveFeedsCount = 0;
      let retrievedAny = false;

      if (hasLiveSats) {
        retrievedAny = true;
        const satLive = Boolean(satRes.value.isLive);
        if (satLive) liveFeedsCount++;
        satRes.value.satellites.forEach((s: any) => {
          const satItemLive = Boolean(s.isLive ?? (s.id === "sat-iss" && satLive));
          const satFreshness = s.dataFreshness || (satItemLive ? "LIVE_API" : "PROPAGATED_ESTIMATE");
          liveList.push({
            ...s,
            lat: typeof s.lat === "number" ? s.lat : null,
            lng: typeof s.lng === "number" ? s.lng : null,
            isLive: satItemLive,
            dataFreshness: satFreshness,
          });
        });
      }

      if (hasLiveFlights) {
        retrievedAny = true;
        const fltLive = Boolean(fltRes.value.isLive);
        if (fltLive) liveFeedsCount++;
        const fltFreshness = fltRes.value.dataFreshness || (fltLive ? "LIVE_API" : "OFFLINE");
        fltRes.value.flights.forEach((f: any) => {
          liveList.push({
            ...f,
            lat: typeof f.lat === "number" ? f.lat : null,
            lng: typeof f.lng === "number" ? f.lng : null,
            isLive: Boolean(f.isLive ?? fltLive),
            dataFreshness: f.dataFreshness || fltFreshness,
          });
        });
      }

      if (hasLiveTrains) {
        retrievedAny = true;
        const trnLive = Boolean(trnRes.value.isLive || trnRes.value.isLiveGrounded);
        if (trnLive) liveFeedsCount++;
        const trnDefaultFreshness = trnRes.value.dataFreshness || (trnLive ? "LIVE_GROUNDED" : "SCHEDULED_TIMETABLE");
        trnRes.value.trains.forEach((t: any) => {
          const itemLive = Boolean(t.liveTrackingAvailable || t.isLive || trnRes.value.isLive);
          liveList.push({
            ...t,
            lat: typeof t.lat === "number" ? t.lat : null,
            lng: typeof t.lng === "number" ? t.lng : null,
            isLive: itemLive,
            dataFreshness: t.dataFreshness || trnDefaultFreshness,
          });
        });
      }

      // Append only genuine static reference ground hubs (never fake satellites, flights, or trains)
      REFERENCE_HUB_ENTITIES.forEach((item) => {
        if (!liveList.some((e) => e.id === item.id)) {
          liveList.push(item);
        }
      });

      const failedFeeds = [satRes, fltRes, trnRes].filter((r) => r.status === "rejected").length;
      setEntities(liveList);
      setSelectedEntity((prev) => {
        const matched = liveList.find((e) => e.id === prev.id);
        if (matched && (matched.isLive || prev.id !== REFERENCE_HUB_ENTITIES[0].id)) return matched;
        return liveList.find((e) => e.isLive) || liveList[0] || prev;
      });
      setIsLiveFeed(liveFeedsCount > 0);
      if (retrievedAny) {
        setLastRetrievedAt(Date.now());
      }
      if (failedFeeds === 3) {
        setFeedError("All live spatial endpoints failed; showing static reference hubs only.");
      } else if (failedFeeds > 0) {
        setFeedError(`${failedFeeds} telemetry feed(s) degraded; available feeds and reference hubs shown.`);
      }
    } catch (err: any) {
      setIsLiveFeed(false);
      setFeedError(err?.message || "Failed to contact live geospatial endpoints.");
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchLiveTelemetry();
    const interval = setInterval(fetchLiveTelemetry, 30000);
    return () => clearInterval(interval);
  }, []);

  const filteredEntities = entities.filter((e) => {
    const matchesType = activeType === "all" || e.type === activeType;
    const matchesSearch =
      e.name.toLowerCase().includes(searchFilter.toLowerCase()) ||
      (e.details && e.details.toLowerCase().includes(searchFilter.toLowerCase())) ||
      (e.operator && e.operator.toLowerCase().includes(searchFilter.toLowerCase()));
    return matchesType && matchesSearch;
  });

  const getMarkerColors = (type: string) => {
    switch (type) {
      case "satellite":
        return { bg: "#8b5cf6", border: "#6d28d9", glyph: "#ede9fe" };
      case "flight":
        return { bg: "#0284c7", border: "#0369a1", glyph: "#e0f2fe" };
      case "train":
        return { bg: "#10b981", border: "#047857", glyph: "#ecfdf5" };
      default:
        return { bg: "#f59e0b", border: "#b45309", glyph: "#fef3c7" };
    }
  };

  const getEntityIcon = (type: string) => {
    switch (type) {
      case "satellite":
        return <Satellite className="w-4 h-4 text-purple-400" />;
      case "flight":
        return <Plane className="w-4 h-4 text-sky-400" />;
      case "train":
        return <Train className="w-4 h-4 text-emerald-400" />;
      default:
        return <MapPin className="w-4 h-4 text-amber-400" />;
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header with Made in India attribution */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
              <Compass className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Universal Space, Transit & Maps Radar
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
              🇮🇳 Made in India • Aryan Sharma
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Real-time geospatial tracking for orbital satellites, Indian Railways timetable corridors, and live ADS-B flights.
          </p>
        </div>

        {/* Refresh & Honest Freshness Status */}
        <DataFreshnessBadge
          status={deriveFreshnessStatus({
            isLoading: isRefreshing,
            hasError: Boolean(feedError && !lastRetrievedAt),
            isLive: isLiveFeed,
            isEstimated: !isLiveFeed,
            lastRetrievedAt,
          })}
          source="WhereTheISS / CelesTrak / ADS-B / Published Rail Timetable"
          lastRetrievedAt={lastRetrievedAt}
          error={feedError}
          onRefresh={fetchLiveTelemetry}
          isRefreshing={isRefreshing}
        />
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 shadow-sm">
        {/* Layer Selectors */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveType("all")}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              activeType === "all"
                ? "bg-amber-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>All Entities ({entities.length})</span>
          </button>

          <button
            onClick={() => setActiveType("satellite")}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              activeType === "satellite"
                ? "bg-purple-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700"
            }`}
          >
            <Satellite className="w-3.5 h-3.5 text-purple-500 dark:text-purple-300" />
            <span>Satellites ({entities.filter((e) => e.type === "satellite").length})</span>
          </button>

          <button
            onClick={() => setActiveType("flight")}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              activeType === "flight"
                ? "bg-sky-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700"
            }`}
          >
            <Plane className="w-3.5 h-3.5 text-sky-500 dark:text-sky-300" />
            <span>Flights ({entities.filter((e) => e.type === "flight").length})</span>
          </button>

          <button
            onClick={() => setActiveType("train")}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              activeType === "train"
                ? "bg-emerald-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700"
            }`}
          >
            <Train className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-300" />
            <span>Trains ({entities.filter((e) => e.type === "train").length})</span>
          </button>

          <button
            onClick={() => setActiveType("hub")}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              activeType === "hub"
                ? "bg-amber-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700"
            }`}
          >
            <MapPin className="w-3.5 h-3.5 text-amber-500 dark:text-amber-300" />
            <span>Tech Hubs ({entities.filter((e) => e.type === "hub").length})</span>
          </button>
        </div>

        {/* Search */}
        <div className="relative min-w-[240px]">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Search telemetry ID or craft..."
            className="w-full pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-xs focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Main Grid: Entity List & Map */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Entity Inspector & List */}
        <div className="space-y-4">
          {/* Active Target Card */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-xl">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0">
                  {getEntityIcon(selectedEntity.type)}
                </span>
                <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                  {selectedEntity.name}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {selectedEntity.dataFreshness && (
                  <span
                    className={`text-[9px] uppercase font-mono px-2 py-0.5 rounded border ${
                      selectedEntity.dataFreshness === "LIVE_API" || selectedEntity.dataFreshness === "LIVE_CONFIRMED"
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                        : selectedEntity.dataFreshness === "LIVE_GROUNDED"
                        ? "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/30"
                        : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                    }`}
                  >
                    {selectedEntity.dataFreshness}
                  </span>
                )}
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  {selectedEntity.type}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-950/70 p-3 rounded-xl border border-slate-200 dark:border-slate-800/80">
                <div>
                  <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Latitude</span>
                  <span className="font-mono text-amber-700 dark:text-amber-300 font-bold">
                    {typeof selectedEntity.lat === "number" ? `${selectedEntity.lat.toFixed(4)}°` : "Unavailable"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Longitude</span>
                  <span className="font-mono text-amber-700 dark:text-amber-300 font-bold">
                    {typeof selectedEntity.lng === "number" ? `${selectedEntity.lng.toFixed(4)}°` : "Unavailable"}
                  </span>
                </div>
                {selectedEntity.altitude && (
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Altitude</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300">{selectedEntity.altitude}</span>
                  </div>
                )}
                {selectedEntity.speed && (
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Velocity / Speed</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300">{selectedEntity.speed}</span>
                  </div>
                )}
              </div>

              <div>
                <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Telemetry Status</span>
                <span className="font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  {selectedEntity.status}
                </span>
              </div>

              {selectedEntity.origin && (
                <div className="grid grid-cols-2 gap-2 text-slate-600 dark:text-slate-400">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Origin:</span>
                    <span className="text-slate-800 dark:text-slate-200 font-medium">{selectedEntity.origin}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Destination:</span>
                    <span className="text-slate-800 dark:text-slate-200 font-medium">{selectedEntity.destination}</span>
                  </div>
                </div>
              )}

              <div>
                <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Operational Note</span>
                <p className="text-slate-700 dark:text-slate-300 text-xs mt-1 leading-relaxed">{selectedEntity.details}</p>
              </div>

              {selectedEntity.operator && (
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  <span className="text-slate-500">Controller / Operator:</span>{" "}
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">{selectedEntity.operator}</span>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              {hasValidCoords(selectedEntity) ? (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${selectedEntity.lat},${selectedEntity.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-amber-700 dark:text-amber-300 font-semibold text-xs flex items-center justify-center gap-2 border border-slate-200 dark:border-slate-700 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Coordinates in Google Maps</span>
                </a>
              ) : (
                <div className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-medium text-xs flex items-center justify-center border border-slate-200 dark:border-slate-700">
                  Live coordinates unavailable for this target
                </div>
              )}
            </div>
          </div>

          {/* List of Entities to click */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 max-h-[300px] overflow-y-auto shadow-sm">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider pb-1 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span>Tracked Targets ({filteredEntities.length})</span>
              <Eye className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
            </div>

            <div className="space-y-1.5 pt-1">
              {filteredEntities.map((e) => (
                <button
                  key={e.id}
                  onClick={() => {
                    setSelectedEntity(e);
                    setIsInfoWindowOpen(true);
                  }}
                  className={`w-full text-left p-2.5 rounded-xl text-xs flex items-center justify-between transition-all ${
                    selectedEntity.id === e.id
                      ? "bg-amber-500/15 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/40"
                      : "bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    {getEntityIcon(e.type)}
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{e.name}</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 shrink-0">
                    {hasValidCoords(e) ? `${e.lat.toFixed(1)}°, ${e.lng.toFixed(1)}°` : "N/A"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Google Maps Interactive Canvas */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between min-h-[580px] shadow-sm dark:shadow-xl relative overflow-hidden">
          {/* Map Header Attribution */}
          <div className="flex flex-wrap items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 z-10 gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-800 dark:text-slate-300">
              <Compass className="w-4 h-4 text-amber-500 dark:text-amber-400" />
              <span className="font-bold">Google Maps Geodetic Telemetry Canvas</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setSelectedEntity({ ...selectedEntity });
                  setIsInfoWindowOpen(true);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-amber-700 dark:text-amber-300 text-[11px] font-medium border border-slate-200 dark:border-slate-700 flex items-center gap-1"
              >
                <Crosshair className="w-3 h-3" />
                <span>Center on Target</span>
              </button>
            </div>
          </div>

          {/* Interactive Map Surface */}
          <div className="flex-1 my-3 rounded-xl bg-slate-950 border border-slate-300 dark:border-slate-800 relative overflow-hidden min-h-[440px]">
            {hasValidMapsKey ? (
              <APIProvider apiKey={apiKey} language="en" region="US">
                <Map
                  mapId="DEMO_MAP_ID"
                  center={
                    hasValidCoords(selectedEntity)
                      ? { lat: selectedEntity.lat, lng: selectedEntity.lng }
                      : { lat: 20.5937, lng: 78.9629 }
                  }
                  zoom={selectedEntity.type === "satellite" ? 4 : selectedEntity.type === "train" ? 7 : 6}
                  style={{ width: "100%", height: "100%" }}
                  internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
                  gestureHandling="greedy"
                  disableDefaultUI={false}
                >
                  {filteredEntities.filter(hasValidCoords).map((ent) => {
                    const colors = getMarkerColors(ent.type);
                    const isSelected = selectedEntity.id === ent.id;

                    return (
                      <AdvancedMarker
                        key={ent.id}
                        position={{ lat: ent.lat, lng: ent.lng }}
                        onClick={() => {
                          setSelectedEntity(ent);
                          setIsInfoWindowOpen(true);
                        }}
                        title={ent.name}
                      >
                        <Pin
                          background={colors.bg}
                          borderColor={isSelected ? "#f59e0b" : colors.border}
                          glyphColor={colors.glyph}
                          scale={isSelected ? 1.3 : 1.0}
                        />
                      </AdvancedMarker>
                    );
                  })}

                  {hasValidCoords(selectedEntity) && isInfoWindowOpen && (
                    <InfoWindow
                      position={{ lat: selectedEntity.lat, lng: selectedEntity.lng }}
                      onCloseClick={() => setIsInfoWindowOpen(false)}
                    >
                      <div className="p-1 max-w-[220px] text-slate-900 font-sans">
                        <div className="font-bold text-xs flex items-center gap-1 text-slate-900">
                          <span>{selectedEntity.name}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-1">
                          {selectedEntity.status}
                        </div>
                        {selectedEntity.speed && (
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                            Speed: {selectedEntity.speed}
                          </div>
                        )}
                        <div className="text-[10px] font-mono text-amber-700 mt-1">
                          {selectedEntity.lat.toFixed(3)}°, {selectedEntity.lng.toFixed(3)}°
                        </div>
                      </div>
                    </InfoWindow>
                  )}
                </Map>
              </APIProvider>
            ) : (
              /* High-tech vector radar visualization when no external Google Maps key is set */
              <div className="w-full h-full relative bg-slate-950 flex flex-col items-center justify-center p-6 text-center select-none overflow-hidden">
                {/* Radar Grid Circles */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-30">
                  <div className="w-[600px] h-[600px] rounded-full border border-emerald-500/40" />
                  <div className="w-[420px] h-[420px] rounded-full border border-emerald-500/50 absolute" />
                  <div className="w-[240px] h-[240px] rounded-full border border-emerald-500/60 absolute" />
                  <div className="w-full h-[1px] bg-emerald-500/30 absolute" />
                  <div className="h-full w-[1px] bg-emerald-500/30 absolute" />
                  <div className="w-[600px] h-[600px] rounded-full absolute border border-dashed border-amber-500/30 animate-[spin_60s_linear_infinite]" />
                </div>

                {/* Active Live Geodetic Entities in Viewport */}
                <div className="absolute inset-8 pointer-events-auto">
                  {filteredEntities.filter(hasValidCoords).map((ent) => {
                    // Map lat (8 to 35) and lng (68 to 96) to percentage of container
                    const topPercent = 100 - Math.min(Math.max(((ent.lat - 8) / (36 - 8)) * 100, 5), 95);
                    const leftPercent = Math.min(Math.max(((ent.lng - 68) / (96 - 68)) * 100, 5), 95);
                    const isSelected = selectedEntity.id === ent.id;

                    return (
                      <button
                        key={ent.id}
                        onClick={() => setSelectedEntity(ent)}
                        style={{ top: `${topPercent}%`, left: `${leftPercent}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 group transition-transform ${
                          isSelected ? "scale-125 z-20" : "scale-100 z-10 hover:scale-110"
                        }`}
                        title={`${ent.name} (${ent.lat.toFixed(2)}, ${ent.lng.toFixed(2)})`}
                      >
                        <div
                          className={`p-1.5 rounded-full border shadow-lg flex items-center justify-center ${
                            ent.type === "satellite"
                              ? "bg-purple-600/90 border-purple-300 text-purple-100 shadow-purple-900/60"
                              : ent.type === "flight"
                              ? "bg-sky-600/90 border-sky-300 text-sky-100 shadow-sky-900/60"
                              : ent.type === "train"
                              ? "bg-emerald-600/90 border-emerald-300 text-emerald-100 shadow-emerald-900/60"
                              : "bg-amber-600/90 border-amber-300 text-amber-100 shadow-amber-900/60"
                          } ${isSelected ? "ring-2 ring-amber-400 ring-offset-2 ring-offset-slate-950" : ""}`}
                        >
                          {getEntityIcon(ent.type)}
                        </div>
                        <span
                          className={`absolute left-1/2 -translate-x-1/2 -bottom-5 px-1.5 py-0.5 rounded text-[9px] font-mono whitespace-nowrap shadow ${
                            isSelected
                              ? "bg-amber-500 text-slate-950 font-bold block"
                              : "bg-slate-900/90 text-slate-300 border border-slate-700 hidden group-hover:block"
                          }`}
                        >
                          {ent.name.split(" ")[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Center Target Info Overlay */}
                <div className="relative z-10 max-w-md bg-slate-900/90 backdrop-blur-md p-4 rounded-2xl border border-slate-700/80 shadow-2xl">
                  <div className="flex items-center justify-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
                    <Radio className="w-4 h-4 text-emerald-400" />
                    <span>
                      {selectedEntity.dataFreshness === "LIVE_API" || selectedEntity.dataFreshness === "LIVE_CONFIRMED"
                        ? "Live Geospatial Feed Active"
                        : selectedEntity.dataFreshness === "LIVE_GROUNDED"
                        ? "Web Grounded Route & Telemetry"
                        : selectedEntity.dataFreshness || "Reference Telemetry"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-2">
                    Viewing <span className="text-amber-300 font-bold">{selectedEntity.name}</span>{" "}
                    {hasValidCoords(selectedEntity) ? (
                      <>
                        at{" "}
                        <code className="text-emerald-400 font-mono">
                          {selectedEntity.lat.toFixed(4)}°N, {selectedEntity.lng.toFixed(4)}°E
                        </code>
                      </>
                    ) : (
                      <span className="text-slate-400">(live coordinates unavailable)</span>
                    )}
                    .
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {selectedEntity.status} • {selectedEntity.details}
                  </p>
                  <div className="mt-3 pt-2 border-t border-slate-800 flex flex-wrap items-center justify-center gap-2">
                    <span className="text-[10px] text-slate-500 font-mono">
                      Target locked: {selectedEntity.id}
                    </span>
                    {hasValidCoords(selectedEntity) && (
                      <>
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${selectedEntity.lat},${selectedEntity.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 font-semibold"
                        >
                          Google Maps ↗
                        </a>
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${selectedEntity.lat}&mlon=${selectedEntity.lng}#map=8/${selectedEntity.lat}/${selectedEntity.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30 font-semibold"
                        >
                          Live OSM ↗
                        </a>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Mandatory Google Maps Platform Terms & Billing Attribution Footer */}
          <div className="bg-slate-50 dark:bg-slate-950/80 rounded-xl p-3 border border-slate-200 dark:border-slate-800/80 text-[10px] text-slate-600 dark:text-slate-400 space-y-1">
            <div className="flex items-center gap-1.5 text-slate-800 dark:text-slate-300 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Google Maps Platform Compliance Notice</span>
            </div>
            <p className="leading-relaxed">
              Interactive geodetic surface powered by Google Maps Platform. Map visualization subject to the{" "}
              <a
                href="https://docs.cloud.google.com/api-keys/docs/add-restrictions-api-keys?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                target="_blank"
                rel="noreferrer"
                className="text-amber-600 dark:text-amber-400 underline hover:text-amber-500 dark:hover:text-amber-300"
              >
                Cloud Console Security Guide
              </a>
              . Usage may incur costs against your Google Cloud billing account under the{" "}
              <a
                href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                target="_blank"
                rel="noreferrer"
                className="text-amber-600 dark:text-amber-400 underline hover:text-amber-500 dark:hover:text-amber-300"
              >
                Google Maps Platform Terms of Service
              </a>
              .
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
