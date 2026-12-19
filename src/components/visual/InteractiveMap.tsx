import React, { useState } from "react";
import { MapMarker, RouteWaypoint } from "./types.ts";
import { MapPin, Navigation, ZoomIn, ZoomOut, RotateCcw, Layers, Compass, Globe } from "lucide-react";

export interface InteractiveMapProps {
  title?: string;
  markers?: MapMarker[];
  routes?: RouteWaypoint[][];
  center?: { lat: number; lng: number };
  zoom?: number;
  height?: number | string;
  enableControls?: boolean;
}

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  title = "Geospatial Radar & Route Explorer",
  markers = [],
  routes = [],
  center = { lat: 28.6139, lng: 77.209 }, // Default New Delhi
  zoom = 6,
  height = 360,
  enableControls = true,
}) => {
  const [currentZoom, setCurrentZoom] = useState(zoom);
  const [selectedMarker, setSelectedMarker] = useState<MapMarker | null>(null);
  const [mapLayer, setMapLayer] = useState<"standard" | "satellite" | "transit">("transit");
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });

  // Web Mercator projection synchronized with live OpenStreetMap XYZ tiles
  const mapWidth = 800;
  const mapHeight = 500;
  const tileZoom = Math.min(16, Math.max(2, Math.round(currentZoom)));
  const nTiles = Math.pow(2, tileZoom);

  const lngToTileX = (lng: number) => ((lng + 180) / 360) * nTiles;
  const latToTileY = (lat: number) => {
    const clamped = Math.max(-85, Math.min(85, lat));
    const rad = (clamped * Math.PI) / 180;
    return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * nTiles;
  };

  const centerTileX = lngToTileX(center.lng);
  const centerTileY = latToTileY(center.lat);
  const tileSize = 256;

  const project = (lat: number, lng: number) => {
    const dx = (lngToTileX(lng) - centerTileX) * tileSize;
    const dy = (latToTileY(lat) - centerTileY) * tileSize;
    return {
      x: mapWidth / 2 + dx + panOffset.x,
      y: mapHeight / 2 + dy + panOffset.y,
    };
  };

  const baseTx = Math.floor(centerTileX);
  const baseTy = Math.floor(centerTileY);
  const tiles: Array<{ key: string; url: string; x: number; y: number }> = [];
  for (let ox = -2; ox <= 2; ox++) {
    for (let oy = -2; oy <= 2; oy++) {
      const tx = ((baseTx + ox) % nTiles + nTiles) % nTiles;
      const ty = baseTy + oy;
      if (ty < 0 || ty >= nTiles) continue;
      const x = mapWidth / 2 + (baseTx + ox - centerTileX) * tileSize + panOffset.x;
      const y = mapHeight / 2 + (ty - centerTileY) * tileSize + panOffset.y;
      tiles.push({
        key: `${tileZoom}-${tx}-${ty}`,
        url: `https://tile.openstreetmap.org/${tileZoom}/${tx}/${ty}.png`,
        x,
        y,
      });
    }
  }

  const handleZoom = (delta: number) => {
    setCurrentZoom((z) => Math.min(18, Math.max(2, z + delta)));
  };

  const resetView = () => {
    setCurrentZoom(zoom);
    setPanOffset({ x: 0, y: 0 });
    setSelectedMarker(null);
  };

  return (
    <div className="p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-4">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <span className="p-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            <Globe className="w-4 h-4" />
          </span>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h3>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-700">
            {markers.length} POIs • Zoom {currentZoom}x
          </span>
        </div>

        {enableControls && (
          <div className="flex items-center gap-2">
            {/* Layer selector */}
            <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">
              {(["transit", "satellite", "standard"] as const).map((l) => (
                <button
                  key={l}
                  onClick={() => setMapLayer(l)}
                  className={`px-2 py-1 rounded capitalize transition ${
                    mapLayer === l
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-semibold shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>

            {/* Zoom / Reset */}
            <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-300 dark:border-slate-700">
              <button
                onClick={() => handleZoom(1)}
                className="p-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => handleZoom(-1)}
                className="p-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={resetView}
                className="p-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition border-l border-slate-300 dark:border-slate-700"
                title="Reset Map View"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Map Canvas */}
      <div
        className="relative w-full rounded-xl overflow-hidden border border-slate-300 dark:border-slate-800 bg-slate-950 select-none"
        style={{ height }}
      >
        <svg
          viewBox={`0 0 ${mapWidth} ${mapHeight}`}
          className="w-full h-full cursor-grab active:cursor-grabbing"
        >
          <defs>
            {/* Grid Pattern */}
            <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" strokeWidth="0.75" />
            </pattern>
            {/* Transit Route Gradient */}
            <linearGradient id="routeGradient" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#10b981" />
              <stop offset="50%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#6366f1" />
            </linearGradient>
          </defs>

          {/* Background Grid & Live OpenStreetMap Tiles */}
          <rect width={mapWidth} height={mapHeight} fill="#090d16" />
          <rect width={mapWidth} height={mapHeight} fill="url(#grid)" opacity="0.45" />
          <g opacity={mapLayer === "standard" ? 0.85 : 0.42}>
            {tiles.map((t) => (
              <image
                key={t.key}
                href={t.url}
                x={t.x}
                y={t.y}
                width={tileSize}
                height={tileSize}
              />
            ))}
          </g>

          {/* Render Route Paths */}
          {routes.map((route, rIdx) => {
            if (route.length < 2) return null;
            const pathStr = route.reduce((acc, pt, i) => {
              const { x, y } = project(pt.lat, pt.lng);
              return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
            }, "");

            return (
              <g key={rIdx}>
                {/* Glow Track */}
                <path
                  d={pathStr}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="5"
                  opacity="0.25"
                  strokeLinecap="round"
                />
                {/* Active Railway / Route Track */}
                <path
                  d={pathStr}
                  fill="none"
                  stroke="url(#routeGradient)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeDasharray="6 3"
                />
              </g>
            );
          })}

          {/* Render Markers */}
          {markers.map((m) => {
            const { x, y } = project(m.lat, m.lng);
            const isSelected = selectedMarker?.id === m.id;
            const markerColor = m.color || (m.category === "station" ? "#10b981" : "#38bdf8");

            return (
              <g
                key={m.id}
                transform={`translate(${x}, ${y})`}
                onClick={() => setSelectedMarker(m)}
                className="cursor-pointer group"
              >
                {/* Selection halo */}
                <circle
                  r={isSelected ? 12 : 8}
                  fill={markerColor}
                  opacity={isSelected ? "0.28" : "0.14"}
                />
                <circle
                  r={isSelected ? 8 : 5}
                  fill={markerColor}
                  stroke="#0f172a"
                  strokeWidth="2"
                  className="transition-all duration-200"
                />
                {/* Label */}
                <text
                  y="-10"
                  textAnchor="middle"
                  className="text-[10px] font-mono fill-slate-300 font-semibold drop-shadow"
                >
                  {m.title}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Selected Marker Detail Card */}
        {selectedMarker && (
          <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:max-w-xs p-3.5 rounded-xl bg-slate-900/95 border border-slate-700 shadow-2xl backdrop-blur-sm space-y-1.5 text-xs animate-in fade-in">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-100 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                {selectedMarker.title}
              </span>
              <button
                onClick={() => setSelectedMarker(null)}
                className="text-slate-400 hover:text-white font-mono p-1"
              >
                ✕
              </button>
            </div>
            {selectedMarker.description && (
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {selectedMarker.description}
              </p>
            )}
            <div className="text-[10px] text-slate-500 font-mono pt-1 border-t border-slate-800 flex items-center justify-between">
              <span>
                {selectedMarker.lat.toFixed(4)}°N, {selectedMarker.lng.toFixed(4)}°E
              </span>
              <span className="capitalize text-emerald-400 font-semibold">
                {selectedMarker.category || "Location"}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
