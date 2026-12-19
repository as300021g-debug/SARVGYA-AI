import React, { useState, useEffect } from "react";
import {
  Rocket,
  Compass,
  Globe,
  Radio,
  Satellite,
  Clock,
  Sparkles,
  MapPin,
  RefreshCw,
  Eye,
  Layers,
  ArrowRight,
  ExternalLink,
  Plane,
  Train,
  CloudSun,
  Newspaper,
  ShieldCheck,
  Search,
  Wind,
  Droplets,
  Sun,
  Activity,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { TrainTracker } from "./visual/TrainTracker.tsx";
import { ThreeDViewer } from "./visual/ThreeDViewer.tsx";
import { VisualizationErrorBoundary } from "./visual/VisualizationErrorBoundary.tsx";
import { GlobalEarthPulse } from "./GlobalEarthPulse";
import { DataFreshnessBadge } from "./visual/DataFreshnessBadge";
import { deriveFreshnessStatus } from "../lib/freshnessUtils";
import { SimpleMarkdownBlock } from "./SimpleMarkdownBlock";

export const SpaceTransitModule: React.FC = () => {
  type SubTab = "space" | "flights" | "trains" | "weather" | "news" | "earth_pulse";
  const [activeSubTab, setActiveSubTab] = useState<SubTab>("space");

  // --- 1. Space & Planetary States ---
  const [planetSelected, setPlanetSelected] = useState<string>("Mars");
  const [planetSearchInput, setPlanetSearchInput] = useState<string>("");
  const [liveSatellites, setLiveSatellites] = useState<Array<{
    id: string;
    name: string;
    lat: number | null;
    lng: number | null;
    altitude: string;
    speed: string;
    status: string;
    operator: string;
    isLive?: boolean;
    dataFreshness?: string;
  }>>([]);
  const [liveLaunches, setLiveLaunches] = useState<Array<{
    id: string;
    name: string;
    provider: string;
    status: string;
    net: string;
    pad: string;
  }>>([]);
  const [loadingSpaceFeeds, setLoadingSpaceFeeds] = useState(false);

  const [planetLiveTelemetry, setPlanetLiveTelemetry] = useState<{
    planet: string;
    telemetry: {
      gravityMs2?: number | null;
      meanRadiusKm?: number | null;
      moonsCount?: number | null;
      avgTempK?: number | null;
      sideralOrbitDays?: number | null;
    } | null;
    articles: Array<{ title: string; url: string; newsSite: string; publishedAt: string; summary: string }>;
    briefing: string;
    sources: Array<{ title: string; uri: string }>;
    isLive: boolean;
    timestamp: string;
  } | null>(null);
  const [loadingPlanet, setLoadingPlanet] = useState(false);
  const [planetError, setPlanetError] = useState<string | null>(null);
  const [planetLastAt, setPlanetLastAt] = useState<number | null>(null);

  const loadLiveSpaceTelemetry = async () => {
    setLoadingSpaceFeeds(true);
    try {
      const [satRes, pulseRes] = await Promise.allSettled([
        fetch("/api/space/satellites").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/world/live-pulse").then((r) => (r.ok ? r.json() : null)),
      ]);
      if (satRes.status === "fulfilled" && Array.isArray(satRes.value?.satellites)) {
        setLiveSatellites(satRes.value.satellites);
      }
      if (pulseRes.status === "fulfilled" && Array.isArray(pulseRes.value?.upcomingLaunches)) {
        setLiveLaunches(pulseRes.value.upcomingLaunches.slice(0, 6));
      }
    } finally {
      setLoadingSpaceFeeds(false);
    }
  };

  const fetchPlanetLive = async (targetPlanet: string) => {
    setLoadingPlanet(true);
    setPlanetError(null);
    try {
      const res = await fetch(`/api/space/planet?planet=${encodeURIComponent(targetPlanet)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Planetary live telemetry failed (HTTP ${res.status})`);
      }
      setPlanetLiveTelemetry(data);
      setPlanetLastAt(Date.now());
    } catch (err: any) {
      setPlanetError(err?.message || "Failed to fetch live planetary telemetry.");
    } finally {
      setLoadingPlanet(false);
    }
  };

  useEffect(() => {
    loadLiveSpaceTelemetry();
  }, []);

  useEffect(() => {
    void fetchPlanetLive(planetSelected);
  }, [planetSelected]);

  const activeMissions = [
    { name: "Chandrayaan-3 Propulsion Module (SHAPE)", agency: "ISRO", target: "Earth-Moon Corridor", status: "Active Relay", countdown: "Halo Payload Active" },
    { name: "Aditya-L1 Solar Observatory", agency: "ISRO", target: "Sun-Earth L1 Halo", status: "Continuous Observation", countdown: "1.49M km Station-Keeping" },
    { name: "Europa Clipper", agency: "NASA", target: "Jupiter's Moon Europa", status: "Interplanetary Cruise", countdown: "En Route to Jovian System" },
    { name: "James Webb Space Telescope (JWST)", agency: "NASA / ESA / CSA", target: "Sun-Earth L2 Point", status: "Deep Space Imaging", countdown: "1.5M km from Earth" },
    { name: "Gaganyaan Orbital Program", agency: "ISRO", target: "Low Earth Orbit", status: "Flight Integration", countdown: "ISTRAC Tracked" },
    { name: "Artemis Lunar Exploration Program", agency: "NASA / ESA", target: "Cislunar Orbit", status: "Mission Staging", countdown: "KSC Ground Prep" },
  ];

  const [selectedMissionName, setSelectedMissionName] = useState<string | null>(null);
  const [missionBriefing, setMissionBriefing] = useState<{
    name: string;
    agency: string;
    answer: string;
    sources: Array<{ title: string; uri: string }>;
    timestamp: string;
  } | null>(null);
  const [loadingMission, setLoadingMission] = useState(false);
  const [missionError, setMissionError] = useState<string | null>(null);

  const handleInspectMission = async (mission: { name: string; agency: string; target: string }) => {
    if (loadingMission) return;
    setSelectedMissionName(mission.name);
    setLoadingMission(true);
    setMissionError(null);
    try {
      const res = await fetch("/api/web/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Provide latest verified status, scientific objectives, and recent mission updates for ${mission.name} (${mission.agency}, Target: ${mission.target}).`,
          enableSearch: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Mission lookup failed (HTTP ${res.status})`);
      }
      setMissionBriefing({
        name: mission.name,
        agency: mission.agency,
        answer: data.synthesis || data.answer || data.reply || "Live mission briefing retrieved.",
        sources: Array.isArray(data.sources) ? data.sources : [],
        timestamp: new Date().toLocaleTimeString(),
      });
    } catch (err: any) {
      setMissionError(err?.message || "Failed to retrieve live mission telemetry.");
    } finally {
      setLoadingMission(false);
    }
  };

  const planetaryData: Record<string, { distance: string; gravity: string; moons: number; atmosphere: string; desc: string }> = {
    Mercury: { distance: "77M km", gravity: "3.7 m/s²", moons: 0, atmosphere: "Trace Exosphere", desc: "Smallest planet in the Solar System, heavily cratered with dramatic thermal swings." },
    Venus: { distance: "41M km", gravity: "8.87 m/s²", moons: 0, atmosphere: "Dense CO2 / Sulfuric Acid", desc: "Runaway greenhouse atmosphere with surface pressures exceeding 90 bars." },
    Earth: { distance: "0 km (Home)", gravity: "9.81 m/s²", moons: 1, atmosphere: "N2 (78%) & O2 (21%)", desc: "Ocean-covered rocky biosphere at 1 AU with protective magnetosphere." },
    Mars: { distance: "225M km", gravity: "3.72 m/s²", moons: 2, atmosphere: "Thin CO2 (95%)", desc: "The Red Planet, home to Olympus Mons and extensive dry ancient riverbeds." },
    Jupiter: { distance: "778M km", gravity: "24.79 m/s²", moons: 95, atmosphere: "Hydrogen & Helium", desc: "Gas giant with iconic Great Red Spot storm and ocean moons Europa and Ganymede." },
    Saturn: { distance: "1.4B km", gravity: "10.44 m/s²", moons: 146, atmosphere: "Hydrogen & Helium", desc: "Spectacular ring system composed of billions of ice and rock particles." },
    Uranus: { distance: "2.9B km", gravity: "8.69 m/s²", moons: 28, atmosphere: "H2, He & Methane Ice", desc: "Tilted 98° ice giant rotating almost sideways with a faint ring system." },
    Neptune: { distance: "4.5B km", gravity: "11.15 m/s²", moons: 16, atmosphere: "H2, He & Methane Storms", desc: "Outermost major planet swept by supersonic winds exceeding 2,000 km/h." },
  };

  // --- 2. Live Flight Tracker States ---
  const [flightNumber, setFlightNumber] = useState("AI101");
  const [flightData, setFlightData] = useState<{
    telemetry: string;
    sources: Array<{ title: string; uri: string }>;
    isLive?: boolean;
    dataFreshness?: string;
    source?: string;
    degradedReason?: string;
  } | null>(null);
  const [loadingFlight, setLoadingFlight] = useState(false);
  const [flightError, setFlightError] = useState<string | null>(null);
  const [flightLastAt, setFlightLastAt] = useState<number | null>(null);

  // --- 3. Live Train Tracker State (delegated to TrainTracker) ---
  const [trainQuery] = useState("12002");

  // --- 4. Live Multi-Source Weather States ---
  const [weatherCity, setWeatherCity] = useState("New Delhi, India");
  const [weatherData, setWeatherData] = useState<{
    weatherReport: string;
    sources: Array<{ title: string; uri: string }>;
    isLive?: boolean;
    dataFreshness?: string;
  } | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherLastAt, setWeatherLastAt] = useState<number | null>(null);

  // --- 5. Live News Feed States ---
  const [newsCategory, setNewsCategory] = useState("technology");
  const [newsData, setNewsData] = useState<{ newsDigest: string; sources: Array<{ title: string; uri: string }> } | null>(null);
  const [loadingNews, setLoadingNews] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);
  const [newsLastAt, setNewsLastAt] = useState<number | null>(null);

  // Track Flight
  const handleTrackFlight = async (e?: React.FormEvent, overrideFlight?: string) => {
    if (e) e.preventDefault();
    const targetFlight = (overrideFlight ?? flightNumber).trim();
    if (!targetFlight || loadingFlight) return;
    setLoadingFlight(true);
    setFlightData(null);
    setFlightError(null);
    try {
      const res = await fetch("/api/transit/flights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flightNumber: targetFlight }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Flight telemetry failed (HTTP ${res.status})`);
      }
      setFlightData(data);
      setFlightLastAt(Date.now());
    } catch (err: any) {
      setFlightError(err?.message || "Failed to fetch live flight radar telemetry.");
    } finally {
      setLoadingFlight(false);
    }
  };

  // Fetch Weather
  const handleFetchWeather = async (e?: React.FormEvent, overrideCity?: string) => {
    if (e) e.preventDefault();
    const targetCity = (overrideCity ?? weatherCity).trim();
    if (!targetCity || loadingWeather) return;
    setLoadingWeather(true);
    setWeatherData(null);
    setWeatherError(null);
    try {
      const res = await fetch("/api/weather/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location: targetCity }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Weather telemetry failed (HTTP ${res.status})`);
      }
      setWeatherData(data);
      setWeatherLastAt(Date.now());
    } catch (err: any) {
      setWeatherError(err?.message || "Failed to retrieve live weather telemetry.");
    } finally {
      setLoadingWeather(false);
    }
  };

  // Fetch News
  const handleFetchNews = async (cat?: string) => {
    const targetCat = cat || newsCategory;
    setLoadingNews(true);
    setNewsData(null);
    setNewsError(null);
    try {
      const res = await fetch("/api/news/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: targetCat, country: "global" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `News feed failed (HTTP ${res.status})`);
      }
      setNewsData(data);
      setNewsLastAt(Date.now());
    } catch (err: any) {
      setNewsError(err?.message || "Failed to retrieve live breaking news.");
    } finally {
      setLoadingNews(false);
    }
  };

  const activePlanet = planetaryData[planetSelected] || {
    distance: "Live OpenData",
    gravity:
      planetLiveTelemetry?.telemetry?.gravityMs2 != null
        ? `${planetLiveTelemetry.telemetry.gravityMs2} m/s²`
        : "Querying live telemetry...",
    moons: planetLiveTelemetry?.telemetry?.moonsCount ?? 0,
    atmosphere: "Live NASA / Solar System OpenData",
    desc: `Live Solar System OpenData & NASA/ESA Search briefing for celestial body ${planetSelected}.`,
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
              <Rocket className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Universal Planetary, Transit & Global Telemetry</h1>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Real-time orbital mechanics, live global flight radar, Indian Railways train tracker, multi-source weather, and breaking news.
          </p>
        </div>

        {/* 5-SubTab Switcher */}
        <div className="flex flex-wrap items-center bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1 gap-1">
          <button
            onClick={() => setActiveSubTab("space")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeSubTab === "space" ? "bg-sky-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Satellite className="w-3.5 h-3.5" />
            Space & Orbit
          </button>
          <button
            onClick={() => {
              setActiveSubTab("flights");
              if (!flightData && !loadingFlight) handleTrackFlight();
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeSubTab === "flights" ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Plane className="w-3.5 h-3.5" />
            Live Flight Radar
          </button>
          <button
            onClick={() => setActiveSubTab("trains")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeSubTab === "trains" ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Train className="w-3.5 h-3.5" />
            Train Tracker (Live NTES & Web)
          </button>
          <button
            onClick={() => {
              setActiveSubTab("weather");
              if (!weatherData && !loadingWeather) handleFetchWeather();
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeSubTab === "weather" ? "bg-amber-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <CloudSun className="w-3.5 h-3.5" />
            Live Weather
          </button>
          <button
            onClick={() => {
              setActiveSubTab("news");
              if (!newsData && !loadingNews) handleFetchNews();
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeSubTab === "news" ? "bg-rose-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Newspaper className="w-3.5 h-3.5" />
            Global News
          </button>
          <button
            onClick={() => setActiveSubTab("earth_pulse")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              activeSubTab === "earth_pulse" ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Live Earth Pulse
          </button>
        </div>
      </div>

      {/* 1. SPACE & PLANETARY ORBITS */}
      {activeSubTab === "space" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Globe className="w-4 h-4 text-sky-500 dark:text-sky-400" />
                Select Celestial Body
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = planetSearchInput.trim();
                  if (!clean) return;
                  const formatted = clean.charAt(0).toUpperCase() + clean.slice(1);
                  setPlanetSelected(formatted);
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={planetSearchInput}
                    onChange={(e) => setPlanetSearchInput(e.target.value)}
                    placeholder="Any body (Pluto, Europa, Titan...)"
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!planetSearchInput.trim() || loadingPlanet}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Inspect
                </button>
              </form>
              <div className="grid grid-cols-1 gap-2">
                {Object.keys(planetaryData).map((planet) => (
                  <button
                    key={planet}
                    onClick={() => setPlanetSelected(planet)}
                    className={`p-3 rounded-xl border text-left text-xs font-medium transition flex items-center justify-between ${
                      planetSelected === planet
                        ? "bg-sky-500/15 dark:bg-sky-500/20 text-sky-800 dark:text-sky-200 border-sky-500/50"
                        : "bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span className="font-bold text-sm">{planet}</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {planetaryData[planet].distance} from Earth
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2 bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5 flex flex-col justify-between shadow-sm">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-sky-600 dark:text-sky-400 font-semibold font-mono">
                      Live Solar System OpenData &amp; NASA/ESA Grounding
                    </span>
                    <h2 className="text-2xl font-black text-slate-900 dark:text-white">{planetSelected}</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <DataFreshnessBadge
                      status={deriveFreshnessStatus({
                        isLoading: loadingPlanet,
                        hasError: Boolean(planetError),
                        isLive: Boolean(planetLiveTelemetry?.isLive),
                        lastRetrievedAt: planetLastAt,
                      })}
                      source="Solar System OpenData + Spaceflight News + Google Search"
                      lastRetrievedAt={planetLastAt}
                      error={planetError}
                      onRefresh={() => void fetchPlanetLive(planetSelected)}
                      isRefreshing={loadingPlanet}
                      compact
                    />
                    <span className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-700 dark:text-sky-300 font-mono text-xs">
                      {planetLiveTelemetry?.telemetry?.gravityMs2 != null
                        ? `${planetLiveTelemetry.telemetry.gravityMs2} m/s²`
                        : activePlanet.gravity}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{activePlanet.desc}</p>
                <div className="border border-slate-300 dark:border-slate-800 rounded-xl overflow-hidden">
                  <VisualizationErrorBoundary fallbackTitle="3D Planetary & Orbital Engine">
                    <ThreeDViewer
                      sceneType="planet"
                      modelIdentifier={planetSelected.toLowerCase()}
                      title={`${planetSelected} 3D Orbital Geometry`}
                      height={260}
                    />
                  </VisualizationErrorBoundary>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500 uppercase font-mono">
                      {planetLiveTelemetry?.telemetry?.meanRadiusKm != null ? "Mean Radius / Orbit" : "Mean Distance"}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 font-mono mt-0.5">
                      {planetLiveTelemetry?.telemetry?.meanRadiusKm != null
                        ? `${Math.round(planetLiveTelemetry.telemetry.meanRadiusKm).toLocaleString()} km`
                        : activePlanet.distance}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500 uppercase font-mono">Surface Gravity</div>
                    <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 font-mono mt-0.5">
                      {planetLiveTelemetry?.telemetry?.gravityMs2 != null
                        ? `${planetLiveTelemetry.telemetry.gravityMs2} m/s²`
                        : activePlanet.gravity}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500 uppercase font-mono">Moons (Live OpenData)</div>
                    <div className="text-sm font-bold text-sky-600 dark:text-sky-300 font-mono mt-0.5">
                      {planetLiveTelemetry?.telemetry?.moonsCount != null
                        ? `${planetLiveTelemetry.telemetry.moonsCount} Known`
                        : `${activePlanet.moons} Known`}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500 uppercase font-mono">
                      {planetLiveTelemetry?.telemetry?.avgTempK != null ? "Mean Temp / Period" : "Atmosphere"}
                    </div>
                    <div className="text-xs font-semibold text-amber-700 dark:text-amber-300 truncate mt-0.5">
                      {planetLiveTelemetry?.telemetry?.avgTempK != null
                        ? `${planetLiveTelemetry.telemetry.avgTempK} K · ${planetLiveTelemetry.telemetry.sideralOrbitDays ? `${Math.round(planetLiveTelemetry.telemetry.sideralOrbitDays)}d orbit` : activePlanet.atmosphere}`
                        : activePlanet.atmosphere}
                    </div>
                  </div>
                </div>

                {planetLiveTelemetry?.briefing && (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-sky-500/30 space-y-2 text-xs">
                    <div className="font-bold text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Live Google Search &amp; NASA/ESA Exploration Briefing ({planetSelected})</span>
                    </div>
                    <SimpleMarkdownBlock text={planetLiveTelemetry.briefing} />
                  </div>
                )}

                {Array.isArray(planetLiveTelemetry?.articles) && planetLiveTelemetry.articles.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-mono uppercase font-semibold text-slate-600 dark:text-slate-400">
                      Live Spaceflight News Feed ({planetSelected})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {planetLiveTelemetry.articles.map((art, i) => (
                        <a
                          key={i}
                          href={art.url}
                          target="_blank"
                          rel="noreferrer"
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-sky-500/50 transition space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-sky-600 dark:text-sky-400">
                            <span>{art.newsSite}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">{art.title}</div>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {Array.isArray(planetLiveTelemetry?.sources) && planetLiveTelemetry.sources.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sky-600 dark:text-sky-400">Verified Planetary Sources:</span>
                    {planetLiveTelemetry.sources.slice(0, 6).map((s, idx) => (
                      <a
                        key={idx}
                        href={s.uri}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                      >
                        <span className="truncate max-w-[200px]">{s.title}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
              <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-500/20 text-xs text-sky-700 dark:text-sky-300 flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0 text-sky-500 dark:text-sky-400" />
                <span>Connected to Solar System OpenData API, Spaceflight News v4, and Google Search Grounding + 3D orbital geometry.</span>
              </div>
            </div>
          </div>

          {/* Live CelesTrak / WhereTheISS Orbital Tracker */}
          {liveSatellites.length > 0 && (
            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Satellite className="w-4 h-4 text-sky-500 dark:text-sky-400" />
                  Live Orbital Satellites (WhereTheISS + CelesTrak NORAD GP)
                </h2>
                <button
                  type="button"
                  onClick={loadLiveSpaceTelemetry}
                  disabled={loadingSpaceFeeds}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs text-slate-700 dark:text-slate-200 flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingSpaceFeeds ? "animate-spin" : ""}`} />
                  Refresh Orbits
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {liveSatellites.map((sat) => (
                  <div key={sat.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{sat.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                          sat.isLive ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30" : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                        }`}
                      >
                        {sat.isLive ? "LIVE ORBIT" : sat.dataFreshness || "UNAVAILABLE"}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-sky-700 dark:text-sky-300">
                      {typeof sat.lat === "number" && typeof sat.lng === "number"
                        ? `Lat ${sat.lat}° · Lng ${sat.lng}° · ${sat.speed}`
                        : `Coordinates unavailable · ${sat.speed}`}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">{sat.altitude}</div>
                    <div className="text-[10px] text-slate-500 truncate">{sat.status}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live Upcoming Orbital Launches (Space Devs) + Deep Space Programs */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Radio className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
                {liveLaunches.length > 0 ? "Live Orbital Launch Manifest & Deep Space Missions" : "Exploration Missions Roster & Deep Space Program Tracker"}
              </h2>
              <span className="text-[11px] text-sky-600 dark:text-sky-400 font-mono">
                {liveLaunches.length > 0 ? "Space Devs Live Feed + Deep Space Catalog" : "Mission Catalog • Live Earth Pulse Available"}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {liveLaunches.map((l) => (
                <div key={l.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-sky-500/25 dark:border-sky-500/20 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-sky-500/15 text-sky-700 dark:text-sky-300 font-mono truncate max-w-[140px]">
                      {l.provider}
                    </span>
                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono truncate">{l.status}</span>
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 line-clamp-1">{l.name}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-2">
                    <span className="truncate">{l.pad}</span>
                    <span className="text-amber-700 dark:text-amber-300 font-mono text-[11px] shrink-0">
                      {l.net ? new Date(l.net).toLocaleDateString() : "NET Live"}
                    </span>
                  </div>
                </div>
              ))}
              {activeMissions.map((m, idx) => {
                const isSelected = selectedMissionName === m.name;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleInspectMission(m)}
                    className={`p-4 rounded-xl text-left border space-y-2 transition ${
                      isSelected
                        ? "bg-sky-50 dark:bg-sky-950/40 border-sky-500/60"
                        : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800/80 hover:border-sky-500/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono">
                        {m.agency}
                      </span>
                      <span className="text-[11px] text-sky-600 dark:text-sky-400 font-mono">{m.status}</span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{m.name}</div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-2">
                      <span>Target: {m.target}</span>
                      <span className="text-emerald-700 dark:text-emerald-300 font-mono text-[11px]">
                        {loadingMission && isSelected ? "Fetching Live..." : "Live Brief ->"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {missionError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{missionError}</span>
              </div>
            )}

            {missionBriefing && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-sky-500/30 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    Live Mission Briefing: {missionBriefing.name} ({missionBriefing.agency})
                  </div>
                  <span className="text-[11px] font-mono text-sky-600 dark:text-sky-400">
                    Grounded {missionBriefing.timestamp}
                  </span>
                </div>
                <div className="max-h-72 overflow-y-auto pr-1">
                  <SimpleMarkdownBlock text={missionBriefing.answer} />
                </div>
                {missionBriefing.sources.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sky-600 dark:text-sky-400">Verified Sources:</span>
                    {missionBriefing.sources.map((s, idx) => (
                      <a
                        key={idx}
                        href={s.uri}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                      >
                        {s.title} <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. LIVE FLIGHT TRACKER */}
      {activeSubTab === "flights" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Plane className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Live Commercial Flight Radar
            </h2>

            <form onSubmit={handleTrackFlight} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Flight Number or Route (e.g. AI101, EK500, BA178)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={flightNumber}
                    onChange={(e) => setFlightNumber(e.target.value)}
                    placeholder="Enter Flight Number..."
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-blue-500 uppercase font-mono"
                  />
                  <Plane className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                </div>
              </div>

              <button
                type="submit"
                disabled={loadingFlight || !flightNumber.trim()}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold text-xs disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm"
              >
                {loadingFlight ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Tracking Global ATC Airspace...
                  </>
                ) : (
                  <>
                    <Search className="w-3.5 h-3.5" />
                    Query Live Flight Telemetry
                  </>
                )}
              </button>
            </form>

            <div className="space-y-2 pt-2">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">Popular Commercial Corridors</div>
              <div className="flex flex-wrap gap-1.5">
                {["AI101", "EK500", "BA178", "LH760", "QR570", "SQ402"].map((f) => (
                  <button
                    key={f}
                    onClick={() => {
                      setFlightNumber(f);
                      handleTrackFlight(undefined, f);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs font-mono hover:text-slate-900 dark:hover:text-white"
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between shadow-sm">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Radio className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
                  Live ADS-B Radar Telemetry &amp; Status
                </h3>
                <DataFreshnessBadge
                  status={deriveFreshnessStatus({
                    isLoading: loadingFlight,
                    hasError: Boolean(flightError || flightData?.dataFreshness === "OFFLINE"),
                    isLive: Boolean(flightData?.isLive),
                    isEstimated: Boolean(flightData && !flightData.isLive && flightData.dataFreshness !== "OFFLINE"),
                    lastRetrievedAt: flightLastAt,
                  })}
                  source={flightData?.source || "adsb.fi / adsb.lol / OpenSky ADS-B"}
                  lastRetrievedAt={flightLastAt}
                  error={
                    flightError ||
                    (flightData?.dataFreshness === "OFFLINE"
                      ? flightData?.degradedReason || "All ADS-B telemetry providers unreachable."
                      : null)
                  }
                  onRefresh={() => handleTrackFlight()}
                  isRefreshing={loadingFlight}
                />
              </div>

              {flightError ? (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{flightError}</span>
                </div>
              ) : flightData?.dataFreshness === "OFFLINE" ? (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Live ADS-B Telemetry Temporarily Unreachable</p>
                      <p className="mt-0.5 text-[11px] opacity-90">
                        {flightData.degradedReason || "adsb.fi, adsb.lol, and OpenSky did not return live vectors. Synthetic fallback aircraft have been disabled."}
                      </p>
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap max-h-[340px] overflow-y-auto font-mono">
                    {flightData.telemetry}
                  </div>
                </div>
              ) : flightData ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap max-h-[420px] overflow-y-auto font-mono">
                  {flightData.telemetry}
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-slate-500 text-xs space-y-2">
                  <Plane className="w-10 h-10 stroke-1" />
                  <p>Enter flight number to retrieve live altitude, speed, and en route coordinates.</p>
                </div>
              )}
            </div>

            {flightData?.sources && flightData.sources.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                <span>Verified Sources:</span>
                {flightData.sources.map((s, i) => (
                  <a key={i} href={s.uri} target="_blank" rel="noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1">
                    {s.title} <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. INDIAN RAILWAYS LIVE NTES & WEB TRACKER */}
      {activeSubTab === "trains" && (
        <div className="space-y-6">
          <VisualizationErrorBoundary fallbackTitle="Railway Telemetry Radar">
            <TrainTracker
              initialTrainNumber={trainQuery || "12002"}
              title="Indian Railways Live Tracker • NTES, IRCTC, RailYatri & Web Grounded"
            />
          </VisualizationErrorBoundary>
        </div>
      )}

      {/* 4. LIVE MULTI-SOURCE WEATHER */}
      {activeSubTab === "weather" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <CloudSun className="w-4 h-4 text-amber-500 dark:text-amber-400" />
              Live Global Weather Observation
            </h2>

            <form onSubmit={handleFetchWeather} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">City / Region</label>
                <div className="relative">
                  <input
                    type="text"
                    value={weatherCity}
                    onChange={(e) => setWeatherCity(e.target.value)}
                    placeholder="e.g. New Delhi, Mumbai, Tokyo, New York..."
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-amber-500"
                  />
                  <MapPin className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                </div>
              </div>

              <button
                type="submit"
                disabled={loadingWeather || !weatherCity.trim()}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-semibold text-xs disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm"
              >
                {loadingWeather ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Fetching Weather Telemetry...
                  </>
                ) : (
                  <>
                    <Sun className="w-3.5 h-3.5" />
                    Retrieve Live Weather & AQI
                  </>
                )}
              </button>
            </form>

            <div className="space-y-2 pt-2">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">Quick Cities</div>
              <div className="flex flex-wrap gap-1.5">
                {["New Delhi", "Mumbai", "Bengaluru", "London", "Tokyo", "New York", "Dubai"].map((city) => (
                  <button
                    key={city}
                    onClick={() => {
                      setWeatherCity(city);
                      handleFetchWeather(undefined, city);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs hover:text-slate-900 dark:hover:text-white"
                  >
                    {city}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between shadow-sm">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Sun className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                  Meteorological Station Telemetry
                </h3>
                <DataFreshnessBadge
                  status={deriveFreshnessStatus({
                    isLoading: loadingWeather,
                    hasError: Boolean(weatherError),
                    isLive: Boolean(weatherData?.isLive),
                    isEstimated: Boolean(weatherData && !weatherData.isLive),
                    lastRetrievedAt: weatherLastAt,
                  })}
                  source="Open-Meteo Meteorological Feed"
                  lastRetrievedAt={weatherLastAt}
                  error={weatherError}
                  onRefresh={() => handleFetchWeather()}
                  isRefreshing={loadingWeather}
                />
              </div>

              {weatherError ? (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{weatherError}</span>
                </div>
              ) : weatherData ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap max-h-[420px] overflow-y-auto">
                  {weatherData.weatherReport}
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-slate-500 text-xs space-y-2">
                  <CloudSun className="w-10 h-10 stroke-1" />
                  <p>Enter city to query live temperature, humidity, wind, and AQI.</p>
                </div>
              )}
            </div>

            {weatherData?.sources && weatherData.sources.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                <span>Verified Weather Data Sources:</span>
                {weatherData.sources.map((s, i) => (
                  <a key={i} href={s.uri} target="_blank" rel="noreferrer" className="text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1">
                    {s.title} <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. LIVE GLOBAL BREAKING NEWS FEED */}
      {activeSubTab === "news" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900/90 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex items-center gap-2">
              <Newspaper className="w-5 h-5 text-rose-500 dark:text-rose-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Live Breaking News Wire</h2>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: "technology", label: "Technology & AI" },
                { id: "markets", label: "Markets & Finance" },
                { id: "science", label: "Science & Space" },
                { id: "world", label: "World Headlines" },
                { id: "india", label: "India National" },
              ].map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    setNewsCategory(c.id);
                    handleFetchNews(c.id);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-medium border transition ${
                    newsCategory === c.id
                      ? "bg-rose-600 text-white border-rose-500"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between shadow-sm">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-rose-500 dark:text-rose-400" />
                  Verified Global News Feed: {newsCategory.toUpperCase()}
                </h3>
                <DataFreshnessBadge
                  status={deriveFreshnessStatus({
                    isLoading: loadingNews,
                    hasError: Boolean(newsError),
                    isLive: Boolean(newsData),
                    lastRetrievedAt: newsLastAt,
                  })}
                  source="Google Search Grounding Wire"
                  lastRetrievedAt={newsLastAt}
                  error={newsError}
                  onRefresh={() => handleFetchNews()}
                  isRefreshing={loadingNews}
                />
              </div>

              {newsError ? (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{newsError}</span>
                </div>
              ) : newsData ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap max-h-[480px] overflow-y-auto">
                  {newsData.newsDigest}
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-slate-500 text-xs space-y-2">
                  <Newspaper className="w-10 h-10 stroke-1" />
                  <p>Fetching real-time news headlines with live Google Search Grounding...</p>
                </div>
              )}
            </div>

            {newsData?.sources && newsData.sources.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                <span>Verified News Sources:</span>
                {newsData.sources.map((s, i) => (
                  <a key={i} href={s.uri} target="_blank" rel="noreferrer" className="text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1">
                    {s.title} <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. LIVE EARTH PULSE, SEISMIC & SPACE WEATHER */}
      {activeSubTab === "earth_pulse" && <GlobalEarthPulse />}
    </div>
  );
};
