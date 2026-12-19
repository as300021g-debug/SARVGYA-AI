import React, { useEffect, useState } from "react";
import {
  APIProvider,
  Map,
  AdvancedMarker,
  Pin,
  InfoWindow,
} from "@vis.gl/react-google-maps";
import {
  MapPin,
  Search,
  ExternalLink,
  ShieldCheck,
  Compass,
  Map as MapIcon,
  Sparkles,
  Radio,
  Route,
  ArrowRightLeft,
  Clock,
} from "lucide-react";
import { UniversalMapExplorer } from "./UniversalMapExplorer";
import { VisualizationErrorBoundary } from "./visual/VisualizationErrorBoundary.tsx";
import { validateClientMapsKey } from "../lib/envConfigUtils";

interface LocationItem {
  name: string;
  lat: number;
  lng: number;
  description: string;
  category: string;
}

interface RouteResponseData {
  origin: { name: string; lat: number; lng: number };
  destination: { name: string; lat: number; lng: number };
  mode: "driving" | "cycling" | "walking";
  haversineKm: number;
  haversineMiles: number;
  distanceKm: number;
  distanceMiles: number;
  durationFormatted: string;
  steps: Array<{ instruction: string; distanceMeters: number; durationSeconds: number }>;
  routeSource: string;
  isStraightLineEstimate: boolean;
  note?: string;
  googleMapsDirectionsUrl: string;
}

export const MapsModule: React.FC = () => {
  const [viewMode, setViewMode] = useState<"universal" | "city" | "route">("universal");
  const [searchQuery, setSearchQuery] = useState("Tokyo, Japan");
  const [activeLocation, setActiveLocation] = useState<LocationItem>({
    name: "Tokyo, Japan",
    lat: 35.6762,
    lng: 139.6503,
    description: "Global metropolitan center of technology, robotics, and culture.",
    category: "Metropolis",
  });
  const [infoOpen, setInfoOpen] = useState(true);

  const apiKey = (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || "";
  const mapsKeyValidation = validateClientMapsKey(apiKey);
  const hasValidMapsKey = mapsKeyValidation.valid;

  const [searchingGeo, setSearchingGeo] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [placesQuery, setPlacesQuery] = useState("Research labs, universities, and transit hubs");
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [mapsGroundResult, setMapsGroundResult] = useState<{
    text: string;
    places: Array<{ title: string; uri: string; placeId?: string; reviewSnippets?: string[] }>;
    modelUsed: string;
    timestamp: string;
  } | null>(null);

  const [routeOrigin, setRouteOrigin] = useState("New Delhi");
  const [routeDestination, setRouteDestination] = useState("Agra");
  const [routeMode, setRouteMode] = useState<"driving" | "cycling" | "walking">("driving");
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeResult, setRouteResult] = useState<RouteResponseData | null>(null);
  const [osmZoomDelta, setOsmZoomDelta] = useState(0);
  const [localWeather, setLocalWeather] = useState<{ tempC: number; windKmh: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${activeLocation.lat}&longitude=${activeLocation.lng}&current=temperature_2m,wind_speed_10m`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.current && Number.isFinite(Number(d.current.temperature_2m))) {
          setLocalWeather({
            tempC: Number(d.current.temperature_2m),
            windKmh: Number(d.current.wind_speed_10m || 0),
          });
        }
      })
      .catch(() => {
        if (!cancelled) setLocalWeather(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeLocation.lat, activeLocation.lng]);

  const handleCalculateRoute = async (
    e?: React.FormEvent,
    override?: { origin?: string; destination?: string; mode?: "driving" | "cycling" | "walking" }
  ) => {
    if (e) e.preventDefault();
    const originVal = (override?.origin ?? routeOrigin).trim();
    const destVal = (override?.destination ?? routeDestination).trim();
    const modeVal = override?.mode ?? routeMode;
    if (!originVal || !destVal || routeLoading) return;

    setRouteLoading(true);
    setRouteError(null);
    try {
      const res = await fetch("/api/maps/route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origin: originVal, destination: destVal, mode: modeVal }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Route calculation failed (HTTP ${res.status})`);
      }
      setRouteResult(data);
    } catch (err: any) {
      setRouteError(err?.message || "Failed to calculate directions.");
    } finally {
      setRouteLoading(false);
    }
  };

  const handleMapsGroundSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = placesQuery.trim();
    if (!q || placesLoading) return;
    setPlacesLoading(true);
    setPlacesError(null);
    try {
      const res = await fetch("/api/maps/ground", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `${q} near ${activeLocation.name}`,
          latitude: activeLocation.lat,
          longitude: activeLocation.lng,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Maps Grounding unavailable (HTTP ${res.status})`);
      }
      setMapsGroundResult({
        text: data.text,
        places: Array.isArray(data.places) ? data.places : [],
        modelUsed: data.modelUsed || "gemini-4-hydrogen",
        timestamp: data.timestamp || new Date().toISOString(),
      });
    } catch (err: any) {
      setPlacesError(err?.message || "Failed to query Gemini Google Maps Grounding.");
    } finally {
      setPlacesLoading(false);
    }
  };

  const popularLocations: LocationItem[] = [
    { name: "Tokyo, Japan", lat: 35.6762, lng: 139.6503, description: "Global metropolitan center of tech and culture.", category: "Tech Hub" },
    { name: "San Francisco, CA", lat: 37.7749, lng: -122.4194, description: "Silicon Valley innovation corridor and AI epicenter.", category: "AI Research" },
    { name: "New Delhi, India", lat: 28.6139, lng: 77.209, description: "Historic capital city of India with high-growth tech ecosystems.", category: "Innovation Hub" },
    { name: "Geneva, Switzerland", lat: 46.2044, lng: 6.1432, description: "Global scientific & diplomatic center (CERN, Large Hadron Collider).", category: "Scientific Lab" },
    { name: "Bengaluru, India", lat: 12.9716, lng: 77.5946, description: "Silicon Plateau & major aerospace and software development hub.", category: "Aerospace & Tech" },
  ];

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    setGeoError(null);

    const found = popularLocations.find((l) => l.name.toLowerCase().includes(trimmed.toLowerCase()));
    if (found) {
      setActiveLocation(found);
      setInfoOpen(true);
      return;
    }

    setSearchingGeo(true);
    try {
      const res = await fetch(`/api/maps/geocode?q=${encodeURIComponent(trimmed)}`);
      const data = await res.json().catch(() => ({}));
      const hit = data?.location || data;
      if (!res.ok || !hit || typeof hit.lat !== "number" || typeof hit.lng !== "number") {
        setGeoError(
          data?.error ||
            `No geographic coordinates found for "${trimmed}". Try a city, landmark, station, or lat,lng pair.`
        );
        return;
      }
      setActiveLocation({
        name: hit.name || trimmed,
        lat: Number(hit.lat),
        lng: Number(hit.lng),
        description:
          hit.description ||
          `Live coordinates resolved for ${hit.name || trimmed} via ${hit.provider || "Geocoding"}.`,
        category: hit.category || hit.provider || "Geocoded Location",
      });
      setInfoOpen(true);
    } catch {
      setGeoError(`Unable to geocode "${trimmed}" right now.`);
    } finally {
      setSearchingGeo(false);
    }
  };

  return (
    <div className="p-3 sm:p-6 w-full max-w-7xl mx-auto space-y-6 min-w-0">
      {/* View Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900/90 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-none">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setViewMode("universal")}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
              viewMode === "universal"
                ? "bg-amber-600 text-white shadow-md shadow-amber-950/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 bg-slate-100 dark:bg-slate-800/60"
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Universal Radar (Flights, Satellites &amp; Rail Timetables)</span>
          </button>
          <button
            onClick={() => setViewMode("city")}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
              viewMode === "city"
                ? "bg-amber-600 text-white shadow-md shadow-amber-950/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 bg-slate-100 dark:bg-slate-800/60"
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>City &amp; Innovation Hub Geocoder</span>
          </button>
          <button
            onClick={() => setViewMode("route")}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
              viewMode === "route"
                ? "bg-amber-600 text-white shadow-md shadow-amber-950/40"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 bg-slate-100 dark:bg-slate-800/60"
            }`}
          >
            <Route className="w-3.5 h-3.5" />
            <span>Directions &amp; Distance Calculator</span>
          </button>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
          🇮🇳 Made in India • Aryan Sharma
        </span>
      </div>

      {viewMode === "universal" ? (
        <VisualizationErrorBoundary fallbackTitle="Google Maps Platform Geodetic Radar">
          <UniversalMapExplorer />
        </VisualizationErrorBoundary>
      ) : viewMode === "route" ? (
        <div className="space-y-5">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm dark:shadow-none">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Route className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                  <span>Live Directions, Distance &amp; Route Planner</span>
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Computes exact Haversine geodesic distance plus live road/cycling/walking ETAs via OSRM / Google Routes v2 (zero legacy Maps SDK classes).
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {[
                  { label: "Delhi → Agra", o: "New Delhi", d: "Agra" },
                  { label: "Tokyo → Kyoto", o: "Tokyo", d: "Kyoto" },
                  { label: "SF → LA", o: "San Francisco", d: "Los Angeles" },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setRouteOrigin(preset.o);
                      setRouteDestination(preset.d);
                      handleCalculateRoute(undefined, { origin: preset.o, destination: preset.d });
                    }}
                    className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleCalculateRoute} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4 space-y-1">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400 block">Origin City / Coordinates</label>
                <input
                  type="text"
                  value={routeOrigin}
                  onChange={(e) => setRouteOrigin(e.target.value)}
                  placeholder="e.g. New Delhi or 28.61,77.20"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="md:col-span-1 flex justify-center pb-1">
                <button
                  type="button"
                  onClick={() => {
                    const o = routeOrigin;
                    setRouteOrigin(routeDestination);
                    setRouteDestination(o);
                  }}
                  aria-label="Swap origin and destination"
                  className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="md:col-span-4 space-y-1">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400 block">Destination City / Coordinates</label>
                <input
                  type="text"
                  value={routeDestination}
                  onChange={(e) => setRouteDestination(e.target.value)}
                  placeholder="e.g. Bengaluru or 12.97,77.59"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="md:col-span-3 flex gap-2">
                <select
                  aria-label="Travel mode"
                  value={routeMode}
                  onChange={(e) => setRouteMode(e.target.value as "driving" | "cycling" | "walking")}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="driving">Driving</option>
                  <option value="cycling">Cycling</option>
                  <option value="walking">Walking</option>
                </select>
                <button
                  type="submit"
                  disabled={routeLoading || !routeOrigin.trim() || !routeDestination.trim()}
                  className="flex-1 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-semibold text-xs"
                >
                  {routeLoading ? "Routing..." : "Calculate Route"}
                </button>
              </div>
            </form>

            {routeError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                {routeError}
              </div>
            )}
          </div>

          {routeResult && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-4 text-xs shadow-sm dark:shadow-none">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
                  <span className="font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">Route Metrics</span>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 border border-slate-300 dark:border-slate-700">
                    {routeResult.routeSource}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase">Route Distance</div>
                    <div className="text-lg font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                      {routeResult.distanceKm} km
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{routeResult.distanceMiles} mi</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1">
                      <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                      <span>Estimated ETA</span>
                    </div>
                    <div className="text-lg font-bold font-mono text-emerald-700 dark:text-emerald-400 mt-1">
                      {routeResult.durationFormatted}
                    </div>
                    <div className="text-[11px] capitalize text-slate-500 dark:text-slate-400">{routeResult.mode}</div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase">Straight-Line Geodesic (Haversine)</div>
                  <div className="font-mono text-amber-700 dark:text-amber-300 font-semibold">
                    {routeResult.haversineKm} km ({routeResult.haversineMiles} mi)
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    From: {routeResult.origin.name} ({routeResult.origin.lat.toFixed(3)}, {routeResult.origin.lng.toFixed(3)})
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    To: {routeResult.destination.name} ({routeResult.destination.lat.toFixed(3)}, {routeResult.destination.lng.toFixed(3)})
                  </div>
                </div>

                {routeResult.note && (
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200">
                    {routeResult.note}
                  </div>
                )}

                <a
                  href={routeResult.googleMapsDirectionsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Directions in Google Maps</span>
                </a>
              </div>

              <div className="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800 text-xs">
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    Turn-by-Turn Route Summary ({routeResult.steps.length} segments)
                  </span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-400">
                    {routeResult.origin.name} → {routeResult.destination.name}
                  </span>
                </div>

                {routeResult.steps.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No overland road maneuvers returned for this corridor. Use the Google Maps link for multimodal transit flights &amp; ferries.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1 text-xs">
                    {routeResult.steps.map((s, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-800 text-amber-700 dark:text-amber-300 font-mono text-[10px] flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <span className="text-slate-800 dark:text-slate-200 truncate">{s.instruction}</span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 shrink-0">
                          {s.distanceMeters >= 1000
                            ? `${(s.distanceMeters / 1000).toFixed(1)} km`
                            : `${s.distanceMeters} m`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                  <MapPin className="w-5 h-5" />
                </span>
                <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Interactive Google Maps Explorer</h1>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                  Zero-Legacy Compliant
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Created by Aryan Sharma. Spatial navigation powered by official @vis.gl/react-google-maps with AdvancedMarkerElement & DEMO_MAP_ID.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {popularLocations.map((loc) => (
                <button
                  key={loc.name}
                  onClick={() => {
                    setSearchQuery(loc.name);
                    setActiveLocation(loc);
                    setInfoOpen(true);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    activeLocation.name === loc.name
                      ? "bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40"
                      : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-800"
                  }`}
                >
                  {loc.name.split(",")[0]}
                </button>
              ))}
            </div>
          </div>

          {/* Search Bar */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm dark:shadow-lg dark:shadow-black/20 space-y-2">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="flex-1 relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search any city or place worldwide (live geocoding)..."
              className="w-full pl-9 pr-4 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-xs focus:outline-none focus:border-amber-500 font-sans"
            />
          </div>
          <button
            type="submit"
            disabled={searchingGeo}
            className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-amber-950/40 shrink-0"
          >
            <Compass className={`w-3.5 h-3.5 ${searchingGeo ? "animate-spin" : ""}`} />
            <span>{searchingGeo ? "Locating..." : "Locate Coordinates"}</span>
          </button>
        </form>
        {geoError && <p className="text-xs text-rose-600 dark:text-rose-400">{geoError}</p>}
      </div>

      {/* Map & Telemetry Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Spatial Metadata Card */}
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <span className="font-bold text-xs text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                Spatial Telemetry
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                {activeLocation.category}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Location Name:</span>
                <span className="font-bold text-sm text-slate-900 dark:text-slate-100">{activeLocation.name}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Latitude:</span>
                  <span className="font-mono text-amber-700 dark:text-amber-300 font-bold">{activeLocation.lat.toFixed(4)}° N</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Longitude:</span>
                  <span className="font-mono text-amber-700 dark:text-amber-300 font-bold">{activeLocation.lng.toFixed(4)}° E</span>
                </div>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Overview:</span>
                <p className="text-slate-700 dark:text-slate-300 text-xs mt-0.5 leading-relaxed">{activeLocation.description}</p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(activeLocation.name)}`}
                target="_blank"
                rel="noreferrer"
                className="w-full py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-amber-700 dark:text-amber-300 font-semibold text-xs flex items-center justify-center gap-1.5 border border-slate-300 dark:border-slate-700 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open in Official Google Maps</span>
              </a>
            </div>
          </div>

          {/* Compliance & Verification Box */}
          <div className="bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800/80 p-4 text-[11px] text-slate-600 dark:text-slate-400 space-y-2.5">
            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Zero-Legacy Compliance Verified</span>
            </div>
            <p className="leading-relaxed">
              Implemented exclusively with <code className="text-slate-800 dark:text-slate-200">@vis.gl/react-google-maps</code>, featuring <code className="text-slate-800 dark:text-slate-200">AdvancedMarker</code> and <code className="text-slate-800 dark:text-slate-200">mapId="DEMO_MAP_ID"</code>. Deprecated Marker, Directions, and PlacesService classes are completely avoided.
            </p>
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 space-y-1.5 text-[10px]">
              <div className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1">
                <ExternalLink className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                <span>API Key Restrictions & Billing Notice:</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400">
                Administrators must restrict API keys to authorized HTTP referrers and designated APIs via the{" "}
                <a
                  href="https://docs.cloud.google.com/api-keys/docs/add-restrictions-api-keys?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-700 dark:text-amber-400 underline hover:text-amber-600 dark:hover:text-amber-300"
                >
                  Cloud Console Security Guide
                </a>
                . Usage may incur costs against your Google Cloud billing account under the{" "}
                <a
                  href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-700 dark:text-amber-400 underline hover:text-amber-600 dark:hover:text-amber-300"
                >
                  Google Maps Platform Terms of Service
                </a>
                .
              </p>
            </div>
          </div>

          {/* Gemini Google Maps Grounding Card */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-cyan-700 dark:text-cyan-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                Gemini Google Maps Grounding
              </span>
              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">googleMaps tool</span>
            </div>
            <form onSubmit={handleMapsGroundSearch} className="space-y-2">
              <input
                type="text"
                value={placesQuery}
                onChange={(e) => setPlacesQuery(e.target.value)}
                placeholder="Ask Gemini Maps for places near selected city..."
                className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                disabled={placesLoading || !placesQuery.trim()}
                className="w-full py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-semibold text-xs transition"
              >
                {placesLoading ? "Querying Google Maps Grounding..." : "Discover Verified Places"}
              </button>
            </form>
            {placesError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 space-y-1.5">
                <p className="text-[11px] text-rose-700 dark:text-rose-300 leading-snug">{placesError}</p>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${placesQuery} ${activeLocation.name}`)}&utm_campaign=gmp_mcp_codeassist_v1_aistudio`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300 hover:text-cyan-600 dark:hover:text-cyan-200 underline"
                >
                  <span>Search directly on Google Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
            {mapsGroundResult && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap max-h-36 overflow-y-auto">
                  {mapsGroundResult.text}
                </p>
                {mapsGroundResult.places.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-cyan-700 dark:text-cyan-400 block">
                      Verified Google Maps Sources ({mapsGroundResult.places.length})
                    </span>
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {mapsGroundResult.places.map((p, i) => (
                        <div
                          key={i}
                          className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 transition space-y-1"
                        >
                          <a
                            href={p.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-between gap-2 text-cyan-700 dark:text-cyan-300 hover:text-cyan-600 dark:hover:text-cyan-200"
                          >
                            <span className="font-semibold text-[11px] truncate">{p.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          {Array.isArray(p.reviewSnippets) && p.reviewSnippets.length > 0 && (
                            <p className="text-[10px] text-slate-600 dark:text-slate-400 italic leading-snug line-clamp-2">
                              &ldquo;{p.reviewSnippets[0]}&rdquo;
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Visual Map Surface */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between min-h-[460px] relative overflow-hidden shadow-sm dark:shadow-none">
          {/* Top Attribution Badge */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 z-10">
            <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <MapIcon className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span className="font-bold">Google Maps Platform Live Explorer</span>
              <span className="text-[10px] text-slate-500 font-mono">mapId: "DEMO_MAP_ID"</span>
            </div>
            <span className="text-[10px] text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono">
              internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio']
            </span>
          </div>

          {/* Interactive Map Surface */}
          <div className="flex-1 my-3 rounded-xl bg-slate-950 border border-slate-300 dark:border-slate-800 relative overflow-hidden min-h-[340px]">
            {hasValidMapsKey ? (
              <APIProvider apiKey={apiKey} language="en" region="US">
                <Map
                  mapId="DEMO_MAP_ID"
                  center={{ lat: activeLocation.lat, lng: activeLocation.lng }}
                  zoom={12}
                  style={{ width: "100%", height: "100%" }}
                  internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
                  gestureHandling="greedy"
                  disableDefaultUI={false}
                >
                  <AdvancedMarker
                    position={{ lat: activeLocation.lat, lng: activeLocation.lng }}
                    onClick={() => setInfoOpen(!infoOpen)}
                  >
                    <Pin background="#f59e0b" glyphColor="#020617" borderColor="#78350f" />
                  </AdvancedMarker>

                  {infoOpen && (
                    <InfoWindow
                      position={{ lat: activeLocation.lat, lng: activeLocation.lng }}
                      onCloseClick={() => setInfoOpen(false)}
                    >
                      <div className="p-2 text-slate-900 max-w-[200px]">
                        <h4 className="font-bold text-xs">{activeLocation.name}</h4>
                        <p className="text-[11px] text-slate-600 mt-1">{activeLocation.description}</p>
                      </div>
                    </InfoWindow>
                  )}
                </Map>
              </APIProvider>
            ) : (
              /* Real Live OpenStreetMap Interactive Embed + Live Open-Meteo Telemetry (no Google Maps JS key required) */
              <div className="w-full h-full min-h-[340px] relative flex flex-col">
                {(() => {
                  const span = Math.max(0.015, Math.min(0.45, 0.08 * Math.pow(0.65, osmZoomDelta)));
                  const bbox = [
                    (activeLocation.lng - span).toFixed(5),
                    (activeLocation.lat - span * 0.7).toFixed(5),
                    (activeLocation.lng + span).toFixed(5),
                    (activeLocation.lat + span * 0.7).toFixed(5),
                  ].join(",");
                  const osmEmbedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${activeLocation.lat.toFixed(5)},${activeLocation.lng.toFixed(5)}`;
                  const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${activeLocation.lat},${activeLocation.lng}`;
                  const osmOpenUrl = `https://www.openstreetmap.org/?mlat=${activeLocation.lat}&mlon=${activeLocation.lng}#map=12/${activeLocation.lat}/${activeLocation.lng}`;
                  return (
                    <>
                      <iframe
                        title={`Live OpenStreetMap - ${activeLocation.name}`}
                        src={osmEmbedUrl}
                        className="w-full flex-1 min-h-[340px] border-0 bg-slate-900"
                        loading="lazy"
                      />
                      <div className="absolute top-3 left-3 z-10 p-2.5 rounded-xl bg-slate-950/90 backdrop-blur-md border border-slate-700/80 text-xs text-slate-200 max-w-xs shadow-xl space-y-1">
                        <div className="flex items-center gap-1.5 font-bold text-amber-400">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{activeLocation.name}</span>
                        </div>
                        <div className="flex items-center gap-3 text-[10px] font-mono text-slate-300">
                          <span>{activeLocation.lat.toFixed(4)}°, {activeLocation.lng.toFixed(4)}°</span>
                          {localWeather && (
                            <span className="text-emerald-400 font-semibold">
                              {localWeather.tempC}°C · {localWeather.windKmh} km/h
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setOsmZoomDelta((z) => Math.min(4, z + 1))}
                          className="px-2 py-1 rounded-lg bg-slate-950/90 hover:bg-slate-800 text-slate-100 border border-slate-700 text-xs font-bold"
                          title="Zoom In"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => setOsmZoomDelta((z) => Math.max(-3, z - 1))}
                          className="px-2 py-1 rounded-lg bg-slate-950/90 hover:bg-slate-800 text-slate-100 border border-slate-700 text-xs font-bold"
                          title="Zoom Out"
                        >
                          −
                        </button>
                        <a
                          href={gmapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 shadow"
                        >
                          <span>Google Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <a
                          href={osmOpenUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded-lg bg-slate-900/95 hover:bg-slate-800 text-slate-200 border border-slate-700 text-[11px] font-semibold flex items-center gap-1"
                        >
                          <span>OSM</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Mandatory Policy Footer */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 text-[10px] text-slate-500 text-center space-x-1">
            <span>Google Maps features are governed by the</span>
            <a
              href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
              target="_blank"
              rel="noreferrer"
              className="text-amber-700 dark:text-amber-400/80 underline hover:text-amber-600 dark:hover:text-amber-300"
            >
              Google Maps Platform Terms of Service
            </a>
            <span>and billing guidelines. No map data is cached in client service workers.</span>
          </div>
        </div>
      </div>
    </>
  )}
</div>
);
};
