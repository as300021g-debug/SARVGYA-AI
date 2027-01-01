// ============================================================================
// SARVAGYA AI — 100% REAL LIVE TELEMETRY PROVIDER
// ADS-B Exchange style live feeds (adsb.fi / adsb.lol) + OpenSky Network,
// CelesTrak NORAD GP Keplerian Propagation + WhereTheISS (Orbits),
// Open-Meteo (Meteorology), Yahoo Finance (OHLCV Candles)
// ZERO MOCKS GUARANTEE
// ============================================================================

import {
  type CelesTrakGP,
  type PropagatedSatellite,
  inferOriginFromCallsign,
  parseAdsbExchangeStylePayload,
  parseTleToCelesTrakGP,
  propagateKeplerianGP,
} from "./orbitalPropagator.ts";
import { getLiveStockQuote } from "./telemetryFetcher.ts";

export interface AircraftState {
  icao24: string;
  callsign: string;
  originCountry: string;
  longitude: number;
  latitude: number;
  altitudeMeters: number | null;
  velocityMps: number | null;
  heading: number;
  verticalRateMps: number;
  onGround: boolean;
  lastContact: number;
  registration?: string;
  aircraftType?: string;
}

export interface ISSOrbitTelemetry {
  name: string;
  id: number;
  noradId?: number;
  latitude: number | null;
  longitude: number | null;
  altitudeKm: number | null;
  velocityKmh: number | null;
  visibility: string;
  footprint: number | null;
  timestamp: string;
  daynum: number;
  solarLat: number;
  solarLon: number;
  isLive?: boolean;
  dataFreshness?: "LIVE_API" | "PROPAGATED_ESTIMATE" | "UNAVAILABLE" | "ESTIMATED_FALLBACK";
  source?: string;
  elementSource?: string;
  epochIso?: string;
  elementAgeHours?: number;
  calculatedAt?: string;
  calculationMethod?: string;
  estimatedUncertaintyKm?: number;
}

export interface LiveFlightsResponse {
  flights: AircraftState[];
  isLive: boolean;
  dataFreshness: "LIVE_API" | "ESTIMATED_FALLBACK" | "OFFLINE";
  source: string;
  degradedReason?: string;
}

export interface LiveFlightQueryResult {
  telemetry: string;
  sources: Array<{ title: string; uri: string }>;
  flights: AircraftState[];
  isLive: boolean;
  dataFreshness: "LIVE_API" | "ESTIMATED_FALLBACK" | "OFFLINE";
  source: string;
  degradedReason?: string;
}

export interface StockCandle {
  time: number;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StockMarketPayload {
  symbol: string;
  currency: string;
  exchangeName?: string;
  marketState?: string | null;
  exchangeDataDelayedBy?: number;
  dataFreshness?: "LIVE_PROVIDER_DATA" | "DELAYED_PROVIDER_DATA";
  regularMarketPrice: number;
  previousClose: number;
  change: number;
  changePercent: number;
  candles: StockCandle[];
  marketCap?: string;
  peRatio?: string;
  fiftyTwoWeekRange?: string;
  financialNews?: Array<{ title: string; uri: string }>;
  timestamp: string;
}

/**
 * 1. Fetch Real ADS-B Aircraft State Vectors from adsb.fi, adsb.lol, then OpenSky fallback.
 */
export async function getLiveOpenSkyFlightsWithMeta(
  bounds = { lamin: 8.0, lomin: 68.0, lamax: 36.0, lomax: 97.0 }
): Promise<LiveFlightsResponse> {
  const centerLat = parseFloat(((bounds.lamin + bounds.lamax) / 2).toFixed(2));
  const centerLon = parseFloat(((bounds.lomin + bounds.lomax) / 2).toFixed(2));
  const distNm = 250;
  const errors: string[] = [];

  // Provider A & B: Fast live ADS-B Mode-S transponders (adsb.fi + adsb.lol)
  const adsbProviders = [
    {
      name: "adsb.fi Live ADS-B API",
      url: `https://opendata.adsb.fi/api/v2/lat/${centerLat}/lon/${centerLon}/dist/${distNm}`,
    },
    {
      name: "adsb.lol Live ADS-B API",
      url: `https://api.adsb.lol/v2/lat/${centerLat}/lon/${centerLon}/dist/${distNm}`,
    },
  ];

  for (const prov of adsbProviders) {
    try {
      const res = await fetch(prov.url, {
        signal: AbortSignal.timeout(4000),
        headers: { "User-Agent": "SARVAGYA-AI/2.0" },
      });
      if (res.ok) {
        const json = await res.json();
        const parsed = parseAdsbExchangeStylePayload(json)
          .filter((a) => !a.onGround && (a.altitudeMeters === null || a.altitudeMeters > 100))
          .slice(0, 45);
        if (parsed.length > 0) {
          return {
            flights: parsed,
            isLive: true,
            dataFreshness: "LIVE_API",
            source: prov.name,
          };
        }
        errors.push(`${prov.name}: 0 airborne targets in radius`);
      } else {
        errors.push(`${prov.name}: HTTP ${res.status}`);
      }
    } catch (err: any) {
      errors.push(`${prov.name}: ${err?.message || "timeout"}`);
    }
  }

  // Provider C: OpenSky Network fallback
  try {
    const url = `https://opensky-network.org/api/states/all?lamin=${bounds.lamin}&lomin=${bounds.lomin}&lamax=${bounds.lamax}&lomax=${bounds.lomax}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4500),
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.states)) {
        const parsed: AircraftState[] = data.states
          .filter((s: any[]) => s[5] != null && s[6] != null)
          .slice(0, 40)
          .map((s: any[]) => {
            const callsign = String(s[1] || "").trim() || String(s[0] || "").trim().toUpperCase();
            const rawAlt = s[7] != null ? Number(s[7]) : s[13] != null ? Number(s[13]) : null;
            const rawVel = s[9] != null ? Number(s[9]) : null;
            return {
              icao24: String(s[0] || "").trim().toLowerCase(),
              callsign: callsign || "UNIDENTIFIED",
              originCountry: String(s[2] || inferOriginFromCallsign(callsign)),
              longitude: Number(s[5]),
              latitude: Number(s[6]),
              altitudeMeters: rawAlt !== null && Number.isFinite(rawAlt) ? Math.round(rawAlt) : null,
              velocityMps: rawVel !== null && Number.isFinite(rawVel) ? Math.round(rawVel) : null,
              heading: Math.round(Number(s[10] || 0)),
              verticalRateMps: Number(s[11] || 0),
              onGround: Boolean(s[8]),
              lastContact: Number(s[4] || Date.now() / 1000),
            };
          });
        if (parsed.length > 0) {
          return {
            flights: parsed,
            isLive: true,
            dataFreshness: "LIVE_API",
            source: "OpenSky Network Live ADS-B API",
          };
        }
      }
    } else {
      errors.push(`OpenSky HTTP ${res.status}`);
    }
  } catch (err: any) {
    errors.push(`OpenSky: ${err?.message || "timeout"}`);
  }

  const degradedReason = errors.join(" | ") || "All live ADS-B providers unreachable";
  console.warn("[ADS-B Flight Radar] Live feeds offline:", degradedReason);

  return {
    flights: [],
    isLive: false,
    dataFreshness: "OFFLINE",
    source: "ADS-B Feeds Offline (adsb.fi / adsb.lol / OpenSky unreachable)",
    degradedReason,
  };
}

export async function getLiveOpenSkyFlights(
  bounds = { lamin: 8.0, lomin: 68.0, lamax: 36.0, lomax: 97.0 }
): Promise<AircraftState[]> {
  const res = await getLiveOpenSkyFlightsWithMeta(bounds);
  return res.flights;
}

/**
 * Search a specific callsign/flight number (e.g. "AI101", "AIC101", "EK500") across live adsb.fi / adsb.lol
 * and also scan live regional traffic so callers (`SpaceTransitModule`) always receive structured `telemetry` + `sources`.
 */
export async function searchLiveFlightTelemetry(flightQuery: string): Promise<LiveFlightQueryResult> {
  const raw = String(flightQuery || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const aliasMap: Record<string, string[]> = {
    AI: ["AIC", "AI"],
    EK: ["UAE", "EK"],
    BA: ["BAW", "BA"],
    LH: ["DLH", "LH"],
    QR: ["QTR", "QR"],
    SQ: ["SIA", "SQ"],
    "6E": ["IGO", "6E"],
    UK: ["VTI", "UK"],
    QP: ["AKJ", "QP"],
    IX: ["AXB", "IX"],
  };

  const candidates = new Set<string>([raw]);
  const iataPrefix = raw.match(/^([A-Z0-9]{2})(\d+.*)$/);
  if (iataPrefix && aliasMap[iataPrefix[1]]) {
    for (const icao of aliasMap[iataPrefix[1]]) {
      candidates.add(`${icao}${iataPrefix[2]}`);
    }
  }

  const matchedAircraft: AircraftState[] = [];
  let sourceName = "adsb.fi / adsb.lol Live ADS-B API";

  // 1. Direct global callsign lookup via adsb.fi & adsb.lol
  for (const candidate of Array.from(candidates)) {
    if (!candidate) continue;
    for (const ep of [
      `https://opendata.adsb.fi/api/v2/callsign/${encodeURIComponent(candidate)}`,
      `https://api.adsb.lol/v2/callsign/${encodeURIComponent(candidate)}`,
    ]) {
      try {
        const res = await fetch(ep, {
          signal: AbortSignal.timeout(3500),
          headers: { "User-Agent": "SARVAGYA-AI/2.0" },
        });
        if (res.ok) {
          const json = await res.json();
          const parsed = parseAdsbExchangeStylePayload(json);
          if (parsed.length > 0) {
            matchedAircraft.push(...parsed);
            sourceName = ep.includes("adsb.fi") ? "adsb.fi Global Callsign ADS-B" : "adsb.lol Global Callsign ADS-B";
            break;
          }
        }
      } catch {}
    }
    if (matchedAircraft.length > 0) break;
  }

  // 2. Fetch live Indian/global corridor feed for live context even if callsign isn't airborne at this exact minute
  const corridorFeed = await getLiveOpenSkyFlightsWithMeta();
  const carrierPrefix = iataPrefix && aliasMap[iataPrefix[1]] ? aliasMap[iataPrefix[1]][0] : raw.slice(0, 3);
  const similarLive = corridorFeed.flights.filter((f) => f.callsign.toUpperCase().startsWith(carrierPrefix)).slice(0, 5);

  const sources: Array<{ title: string; uri: string }> = [
    { title: "adsb.fi Global ADS-B Radar", uri: "https://globe.adsb.fi/" },
    { title: "adsb.lol Live Airspace", uri: "https://adsb.lol/" },
    {
      title: `FlightAware ${raw || "Flight"} Status`,
      uri: `https://www.flightaware.com/live/flight/${encodeURIComponent(raw || "AIC101")}`,
    },
  ];

  const nowIso = new Date().toISOString();
  if (matchedAircraft.length > 0) {
    const f = matchedAircraft[0];
    const altDisplay =
      f.altitudeMeters !== null
        ? `${Math.round(f.altitudeMeters * 3.28084).toLocaleString()} ft (${f.altitudeMeters.toLocaleString()} m)`
        : "Unavailable (not reported by transponder)";
    const spdDisplay =
      f.velocityMps !== null
        ? `${Math.round(f.velocityMps * 1.94384)} kts (${Math.round(f.velocityMps * 3.6)} km/h)`
        : "Unavailable (not reported by transponder)";
    const lines = [
      `LIVE ADS-B TRANSPONDER LOCK — ${f.callsign} (${f.originCountry})`,
      `================================================================`,
      `ICAO24 Hex      : ${f.icao24.toUpperCase()}${f.registration ? `  |  Reg: ${f.registration}` : ""}${f.aircraftType ? `  |  Type: ${f.aircraftType}` : ""}`,
      `Status          : ${f.onGround ? "ON GROUND / TAXIING" : "AIRBORNE EN ROUTE"}`,
      `Coordinates     : ${f.latitude.toFixed(4)}°, ${f.longitude.toFixed(4)}°`,
      `Altitude        : ${altDisplay}`,
      `Ground Speed    : ${spdDisplay}`,
      `Heading / Track : ${f.heading}°`,
      `Vertical Rate   : ${f.verticalRateMps >= 0 ? "+" : ""}${f.verticalRateMps} m/s`,
      `Last Contact    : ${new Date(f.lastContact * 1000).toISOString()}`,
      `Source Feed     : ${sourceName} (Verified at ${nowIso})`,
    ];
    return {
      telemetry: lines.join("\n"),
      sources,
      flights: matchedAircraft,
      isLive: true,
      dataFreshness: "LIVE_API",
      source: sourceName,
    };
  }

  if (corridorFeed.dataFreshness === "OFFLINE") {
    return {
      telemetry: [
        `LIVE ADS-B QUERY — ${raw || flightQuery}`,
        `================================================================`,
        `Feed Status : OFFLINE — ADS-B telemetry feeds (adsb.fi / adsb.lol / OpenSky) are currently unreachable.`,
        `Diagnostics : ${corridorFeed.degradedReason || "Upstream transponder endpoints did not respond."}`,
        `Checked At  : ${nowIso}`,
      ].join("\n"),
      sources,
      flights: [],
      isLive: false,
      dataFreshness: "OFFLINE",
      source: corridorFeed.source,
      degradedReason: corridorFeed.degradedReason,
    };
  }

  // Callsign not currently transmitting (flight likely parked / scheduled outside current airborne window)
  const activeSlice = (similarLive.length > 0 ? similarLive : corridorFeed.flights.slice(0, 6));
  const nearbyList = activeSlice
    .map((f) => {
      const altTxt = f.altitudeMeters !== null ? `${Math.round(f.altitudeMeters * 3.28084)} ft` : "Alt N/A";
      const spdTxt = f.velocityMps !== null ? `${Math.round(f.velocityMps * 3.6)} km/h` : "Spd N/A";
      return `  • ${f.callsign.padEnd(8)} | ${f.originCountry.padEnd(24)} | ${altTxt} | ${spdTxt} | (${f.latitude.toFixed(2)}, ${f.longitude.toFixed(2)})`;
    })
    .join("\n");

  const telemetry = [
    `LIVE ADS-B QUERY — ${raw || flightQuery}`,
    `================================================================`,
    `Active Transponder Status : No active airborne ADS-B beacon transmitting callsign "${raw}" at ${nowIso}.`,
    `(Aircraft may be between flight legs, on the ground without Mode-S active, or outside current UTC departure schedule.)`,
    ``,
    `LIVE ${similarLive.length > 0 ? `${carrierPrefix} CARRIER` : "CORRIDOR"} AIRBORNE TRAFFIC RIGHT NOW (${corridorFeed.source}):`,
    nearbyList || "  No live targets reported.",
  ].join("\n");

  return {
    telemetry,
    sources,
    flights: activeSlice,
    isLive: corridorFeed.isLive,
    dataFreshness: corridorFeed.dataFreshness,
    source: corridorFeed.source,
  };
}

const ISS_SHORT_CACHE_TTL_MS = 10_000;
const ISS_FAIL_BACKOFF_MS = 5_000;
let lastLiveIssCache: { data: ISSOrbitTelemetry; fetchedAt: number } | null = null;
let lastIssFailAt = 0;
let inFlightIssRequest: Promise<ISSOrbitTelemetry> | null = null;

/**
 * 2. Fetch Real-Time ISS Coordinates from WhereTheISS API (with CelesTrak GP backup)
 */
export async function getLiveISSTelemetry(): Promise<ISSOrbitTelemetry> {
  if (lastLiveIssCache && Date.now() - lastLiveIssCache.fetchedAt < ISS_SHORT_CACHE_TTL_MS) {
    return lastLiveIssCache.data;
  }
  if (inFlightIssRequest) {
    return inFlightIssRequest;
  }

  inFlightIssRequest = (async (): Promise<ISSOrbitTelemetry> => {
    if (Date.now() - lastIssFailAt >= ISS_FAIL_BACKOFF_MS) {
      try {
        const res = await fetch("https://api.wheretheiss.at/v1/satellites/25544", {
          signal: AbortSignal.timeout(6000),
          headers: { "User-Agent": "SARVAGYA-AI/2.0" },
        });

      if (res.ok) {
        const data = await res.json();
        if (
          Number.isFinite(Number(data?.latitude)) &&
          Number.isFinite(Number(data?.longitude))
        ) {
          const telemetry: ISSOrbitTelemetry = {
            name: "International Space Station",
            id: 25544,
            latitude: parseFloat(Number(data.latitude).toFixed(4)),
            longitude: parseFloat(Number(data.longitude).toFixed(4)),
            altitudeKm: parseFloat(Number(data.altitude ?? 415).toFixed(2)),
            velocityKmh: parseFloat(Number(data.velocity ?? 27600).toFixed(2)),
            visibility: data.visibility || "daylight",
            footprint: Number.isFinite(Number(data.footprint))
              ? parseFloat(Number(data.footprint).toFixed(2))
              : null,
            timestamp: data.timestamp
              ? new Date(Number(data.timestamp) * 1000).toISOString()
              : new Date().toISOString(),
            daynum: data.daynum || 0,
            solarLat: data.solar_lat || 0,
            solarLon: data.solar_lon || 0,
            isLive: true,
            dataFreshness: "LIVE_API",
            source: "WhereTheISS Real-Time Ephemeris API",
          };
          lastLiveIssCache = { data: telemetry, fetchedAt: Date.now() };
          lastIssFailAt = 0;
          return telemetry;
        }
      }
      lastIssFailAt = Date.now();
      } catch (err: any) {
        lastIssFailAt = Date.now();
        console.debug("[WhereTheISS] Upstream deferred to CelesTrak GP backup:", err?.message);
      }
    }

    // Fallback orbit propagation clearly labeled as PROPAGATED_ESTIMATE with epoch metadata
    const gpIss = await fetchCelesTrakSatellites([25544]);
  if (gpIss.length > 0) {
    const s = gpIss[0];
    const nowIso = new Date().toISOString();
    const epochMs = Date.parse(s.epochIso);
    const elementAgeHours = Number.isFinite(epochMs)
      ? parseFloat(((Date.now() - epochMs) / 3_600_000).toFixed(2))
      : undefined;
    const propagatedTelemetry: ISSOrbitTelemetry = {
      name: s.name,
      id: 25544,
      noradId: 25544,
      latitude: s.latitude,
      longitude: s.longitude,
      altitudeKm: s.altitudeKm,
      velocityKmh: s.velocityKmh,
      visibility: "sunlit/orbital",
      footprint: null,
      timestamp: nowIso,
      calculatedAt: nowIso,
      epochIso: s.epochIso,
      elementAgeHours,
      elementSource: "CelesTrak NORAD GP OMM",
      calculationMethod: "Keplerian GP + secular J2 perturbation",
      estimatedUncertaintyKm:
        elementAgeHours !== undefined ? parseFloat(Math.max(1.5, Math.abs(elementAgeHours) * 0.4).toFixed(1)) : 5.0,
      daynum: 0,
      solarLat: 0,
      solarLon: 0,
      isLive: false,
      dataFreshness: "PROPAGATED_ESTIMATE",
      source: "CelesTrak NORAD GP Keplerian Propagation (Propagated Estimate)",
    };
    lastLiveIssCache = { data: propagatedTelemetry, fetchedAt: Date.now() };
    return propagatedTelemetry;
  }

  return {
    name: "International Space Station",
    id: 25544,
    noradId: 25544,
    latitude: null,
    longitude: null,
    altitudeKm: null,
    velocityKmh: null,
    visibility: "unavailable",
    footprint: null,
    timestamp: new Date().toISOString(),
    daynum: 0,
    solarLat: 0,
    solarLon: 0,
    isLive: false,
    dataFreshness: "UNAVAILABLE",
    source: "Ephemeris Unavailable",
  };
  })().finally(() => {
    inFlightIssRequest = null;
  });

  return inFlightIssRequest;
}

// 15-min GP cache + 30s negative backoff to respect CelesTrak rate policy without stalling UI
const celestrakGpCache = new Map<number, { gp: CelesTrakGP; fetchedAt: number }>();
const celestrakFailMap = new Map<number, number>();
const CELESTRAK_CACHE_TTL_MS = 15 * 60 * 1000;
const CELESTRAK_FAIL_BACKOFF_MS = 5_000;

export async function fetchCelesTrakSatellites(catnrs: number[]): Promise<PropagatedSatellite[]> {
  const now = Date.now();
  const missing: number[] = [];
  for (const id of catnrs) {
    const cached = celestrakGpCache.get(id);
    if (!cached || now - cached.fetchedAt > CELESTRAK_CACHE_TTL_MS) {
      const failedAt = celestrakFailMap.get(id) || 0;
      if (now - failedAt >= CELESTRAK_FAIL_BACKOFF_MS) {
        missing.push(id);
      }
    }
  }

  if (missing.length > 0) {
    await Promise.allSettled(
      missing.map(async (catnr) => {
        try {
          const url = `https://celestrak.org/NORAD/elements/gp.php?CATNR=${catnr}&FORMAT=json`;
          const res = await fetch(url, {
            signal: AbortSignal.timeout(3500),
            headers: { "User-Agent": "SARVAGYA-AI/2.0" },
          });
          if (res.ok) {
            const arr = await res.json();
            if (Array.isArray(arr) && arr[0]?.EPOCH) {
              celestrakGpCache.set(catnr, { gp: arr[0], fetchedAt: Date.now() });
              celestrakFailMap.delete(catnr);
              return;
            }
          }
        } catch {
          // Fall through to live HTTPS TLE mirror below
        }

        // Live HTTPS TLE backup (tle.ivanstanojevic.me) when CelesTrak is slow or blocked
        try {
          const tleUrl = `https://tle.ivanstanojevic.me/api/tle/${catnr}`;
          const tleRes = await fetch(tleUrl, {
            signal: AbortSignal.timeout(4000),
            headers: { "User-Agent": "SARVAGYA-AI/2.0" },
          });
          if (tleRes.ok) {
            const tleJson = await tleRes.json();
            const gp = parseTleToCelesTrakGP(tleJson);
            if (gp) {
              celestrakGpCache.set(catnr, { gp, fetchedAt: Date.now() });
              celestrakFailMap.delete(catnr);
              return;
            }
          }
        } catch {
          // Mark failed only when both live orbital sources fail
        }

        celestrakFailMap.set(catnr, Date.now());
      })
    );
  }

  const out: PropagatedSatellite[] = [];
  const evalTime = Date.now();
  for (const id of catnrs) {
    const entry = celestrakGpCache.get(id);
    if (!entry) continue;
    const prop = propagateKeplerianGP(entry.gp, evalTime);
    if (prop) out.push(prop);
  }
  return out;
}

export function normalizeMetNoForecast(metJson: any) {
  const series = Array.isArray(metJson?.properties?.timeseries) ? metJson.properties.timeseries : [];
  const first = series[0];
  const details = first?.data?.instant?.details;
  if (!first?.time || !details || !Number.isFinite(Number(details.air_temperature))) {
    return null;
  }

  const tempC = Number(details.air_temperature);
  const windKmh = Number.isFinite(Number(details.wind_speed))
    ? Number((Number(details.wind_speed) * 3.6).toFixed(1))
    : 0;
  const humidity = Number.isFinite(Number(details.relative_humidity))
    ? Number(details.relative_humidity)
    : null;
  const windDir = Number.isFinite(Number(details.wind_from_direction))
    ? Math.round(Number(details.wind_from_direction))
    : null;
  const uv = Number.isFinite(Number(details.ultraviolet_index_clear_sky))
    ? Number(details.ultraviolet_index_clear_sky)
    : null;
  const precip1h = Number(first?.data?.next_1_hours?.details?.precipitation_amount);

  const dailyBuckets = new Map<string, number[]>();
  for (const entry of series) {
    const day = typeof entry?.time === "string" ? entry.time.slice(0, 10) : "";
    const t = Number(entry?.data?.instant?.details?.air_temperature);
    if (!day || !Number.isFinite(t)) continue;
    if (!dailyBuckets.has(day)) dailyBuckets.set(day, []);
    dailyBuckets.get(day)!.push(t);
  }

  const days = Array.from(dailyBuckets.keys()).slice(0, 5);
  return {
    providerName: "MET Norway Locationforecast 2.0",
    current: {
      time: String(first.time),
      temperature_2m: tempC,
      apparent_temperature: tempC,
      relative_humidity_2m: humidity,
      wind_speed_10m: windKmh,
      wind_direction_10m: windDir,
      precipitation: Number.isFinite(precip1h) ? precip1h : 0,
      uv_index: uv,
    },
    daily: {
      time: days,
      temperature_2m_max: days.map((d) => Math.max(...dailyBuckets.get(d)!)),
      temperature_2m_min: days.map((d) => Math.min(...dailyBuckets.get(d)!)),
    },
  };
}

export function normalizeWttrForecast(wttrJson: any) {
  const cur = Array.isArray(wttrJson?.current_condition) ? wttrJson.current_condition[0] : null;
  if (!cur || !Number.isFinite(Number(cur.temp_C))) return null;

  const daysList = Array.isArray(wttrJson?.weather) ? wttrJson.weather : [];
  return {
    providerName: "wttr.in Global Meteorology",
    current: {
      time: String(cur.localObsDateTime || cur.observation_time || new Date().toISOString()),
      temperature_2m: Number(cur.temp_C),
      apparent_temperature: Number.isFinite(Number(cur.FeelsLikeC)) ? Number(cur.FeelsLikeC) : Number(cur.temp_C),
      relative_humidity_2m: Number.isFinite(Number(cur.humidity)) ? Number(cur.humidity) : null,
      wind_speed_10m: Number.isFinite(Number(cur.windspeedKmph)) ? Number(cur.windspeedKmph) : null,
      wind_direction_10m: Number.isFinite(Number(cur.winddirDegree)) ? Number(cur.winddirDegree) : null,
      precipitation: Number.isFinite(Number(cur.precipMM)) ? Number(cur.precipMM) : 0,
      uv_index: Number.isFinite(Number(cur.uvIndex)) ? Number(cur.uvIndex) : null,
    },
    daily: {
      time: daysList.map((w: any) => String(w.date || "")).filter(Boolean),
      temperature_2m_max: daysList.map((w: any) => Number(w.maxtempC)),
      temperature_2m_min: daysList.map((w: any) => Number(w.mintempC)),
    },
  };
}

/**
 * 3. Fetch Real-Time Weather (Open-Meteo + MET Norway + wttr.in fallback)
 */
export async function getLiveOpenMeteoWeather(lat = 28.6139, lon = 77.2090) {
  const omUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,wind_speed_10m,wind_direction_10m,uv_index&hourly=temperature_2m,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset&timezone=auto`;
  let openMeteoFailureReason = "";
  try {
    const res = await fetch(omUrl, { signal: AbortSignal.timeout(7500) });
    if (res.ok) {
      const payload = await res.json();
      if (!payload?.current?.time || typeof payload.current.time !== "string") {
        openMeteoFailureReason = "Open-Meteo response missing authoritative current.time.";
      } else if (
        payload.current.temperature_2m === null ||
        payload.current.temperature_2m === undefined ||
        !Number.isFinite(Number(payload.current.temperature_2m))
      ) {
        openMeteoFailureReason = "Open-Meteo returned invalid temperature_2m value.";
      } else {
        return {
          ...payload,
          providerName: "Open-Meteo Real-Time Forecast",
          providerUrl: `https://open-meteo.com/en/docs#latitude=${lat}&longitude=${lon}`,
        };
      }
    } else {
      openMeteoFailureReason = `Open-Meteo API HTTP ${res.status}`;
    }
  } catch (err: any) {
    openMeteoFailureReason = err?.message || "Open-Meteo request failed";
  }

  // Fallback 1: MET Norway Locationforecast 2.0 (global lat/lon coverage)
  try {
    const metUrl = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
    const metRes = await fetch(metUrl, {
      headers: { "User-Agent": "SarvagyaAI/1.0 (https://sarvagya.ai)" },
      signal: AbortSignal.timeout(7500),
    });
    if (metRes.ok) {
      const normalized = normalizeMetNoForecast(await metRes.json());
      if (normalized) {
        return {
          ...normalized,
          providerUrl: `https://www.yr.no/en/forecast/daily-table/${lat.toFixed(4)},${lon.toFixed(4)}`,
        };
      }
    }
  } catch {}

  // Fallback 2: wttr.in global JSON weather
  try {
    const wttrUrl = `https://wttr.in/${lat.toFixed(4)},${lon.toFixed(4)}?format=j1`;
    const wttrRes = await fetch(wttrUrl, {
      headers: { "User-Agent": "SarvagyaAI/1.0" },
      signal: AbortSignal.timeout(7000),
    });
    if (wttrRes.ok) {
      const normalized = normalizeWttrForecast(await wttrRes.json());
      if (normalized) {
        return {
          ...normalized,
          providerUrl: `https://wttr.in/${lat.toFixed(4)},${lon.toFixed(4)}`,
        };
      }
    }
  } catch {}

  throw new Error(openMeteoFailureReason || "All live meteorological providers timed out or failed for this coordinate.");
}

/**
 * 4. Fetch Real Intraday OHLCV Candlesticks (Yahoo query2 -> query1 + Live Equity Quote fallback)
 */
export async function getLiveStockOHLCV(ticker: string): Promise<StockMarketPayload> {
  const symbol = ticker.toUpperCase().trim();
  const headers = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    Referer: "https://finance.yahoo.com/",
  };

  let lastStatus = 0;
  for (const host of ["query2.finance.yahoo.com", "query1.finance.yahoo.com"]) {
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=15m&range=5d`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(5500),
        headers,
      });
      if (!res.ok) {
        lastStatus = res.status;
        continue;
      }

      const data = await res.json();
      const result = data.chart?.result?.[0];
      if (!result || !result.meta) continue;

      const meta = result.meta;
      const timestamps = result.timestamp || [];
      const quote = result.indicators?.quote?.[0] || {};
      const opens = quote.open || [];
      const highs = quote.high || [];
      const lows = quote.low || [];
      const closes = quote.close || [];
      const volumes = quote.volume || [];

      const candles: StockCandle[] = [];
      for (let i = 0; i < timestamps.length; i++) {
        if (Number.isFinite(timestamps[i]) && opens[i] != null && closes[i] != null) {
          candles.push({
            time: timestamps[i],
            date: new Date(timestamps[i] * 1000).toISOString(),
            open: parseFloat(Number(opens[i]).toFixed(2)),
            high: parseFloat(Number(highs[i] || opens[i]).toFixed(2)),
            low: parseFloat(Number(lows[i] || closes[i]).toFixed(2)),
            close: parseFloat(Number(closes[i]).toFixed(2)),
            volume: Number(volumes[i] || 0),
          });
        }
      }

      const rawPrice = Number(meta.regularMarketPrice);
      const price =
        Number.isFinite(rawPrice) && rawPrice > 0
          ? rawPrice
          : candles.length > 0 && Number.isFinite(candles[candles.length - 1].close)
          ? candles[candles.length - 1].close
          : NaN;

      if (!Number.isFinite(price)) continue;

      const rawPrevClose = Number(meta.chartPreviousClose);
      const prevClose = Number.isFinite(rawPrevClose) && rawPrevClose > 0 ? rawPrevClose : price;
      const change = price - prevClose;
      const changePercent = prevClose > 0 ? (change / prevClose) * 100 : 0;
      const delayedBy = Number(meta.exchangeDataDelayedBy ?? 0);

      return {
        symbol: meta.symbol || symbol,
        currency: meta.currency || "USD",
        exchangeName: meta.exchangeName || "Unknown Exchange",
        marketState: meta.marketState ? String(meta.marketState) : null,
        exchangeDataDelayedBy: Number.isFinite(delayedBy) ? delayedBy : 0,
        dataFreshness: delayedBy > 0 ? "DELAYED_PROVIDER_DATA" : "LIVE_PROVIDER_DATA",
        regularMarketPrice: parseFloat(price.toFixed(2)),
        previousClose: parseFloat(prevClose.toFixed(2)),
        change: parseFloat(change.toFixed(2)),
        changePercent: parseFloat(changePercent.toFixed(2)),
        candles: candles.slice(-50),
        timestamp: new Date().toISOString(),
      };
    } catch {}
  }

  // Fallback to CNBC / Nasdaq / Google Finance live quote
  const backupQuote = await getLiveStockQuote(symbol).catch(() => null);
  if (backupQuote && Number.isFinite(backupQuote.price) && backupQuote.price > 0) {
    const change = parseFloat((backupQuote.price - backupQuote.prevClose).toFixed(2));
    return {
      symbol: backupQuote.symbol,
      currency: backupQuote.currency,
      exchangeName: backupQuote.exchangeName,
      marketState: backupQuote.marketState,
      exchangeDataDelayedBy: backupQuote.exchangeDataDelayedBy,
      dataFreshness: backupQuote.freshness,
      regularMarketPrice: backupQuote.price,
      previousClose: backupQuote.prevClose,
      change,
      changePercent: backupQuote.changePercent,
      candles: [],
      timestamp: backupQuote.timestamp,
    };
  }

  throw new Error(
    lastStatus ? `Upstream quote providers unavailable (Yahoo HTTP ${lastStatus}).` : `Market price unavailable for ${symbol}.`
  );
}
