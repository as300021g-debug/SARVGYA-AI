// ============================================================================
// SARVAGYA AI — MAXIMUM-COVERAGE LIVE WORLD, SPACE & SCIENTIFIC TELEMETRY
// (`src/server/worldTelemetry.ts`) — 100% Real Public APIs, Zero Mocks
// ============================================================================

export interface GlobalEarthquake {
  id: string;
  magnitude: number;
  place: string;
  timeIso: string;
  depthKm: number;
  latitude: number;
  longitude: number;
  tsunamiAlert: boolean;
  url: string;
}

export interface NasaNaturalEvent {
  id: string;
  title: string;
  category: string;
  dateIso: string;
  latitude: number;
  longitude: number;
  sourceUrl: string;
}

// 1. Live USGS Global Earthquakes (Last 24 Hours, Magnitude 2.5+)
export async function fetchLiveEarthquakes(): Promise<GlobalEarthquake[]> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson", {
      signal: controller.signal,
      headers: { "User-Agent": "SARVAGYA-AI-Telemetry/1.0" },
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`USGS API HTTP ${res.status}`);
    const data: any = await res.json();

    return (data.features || []).slice(0, 40).map((f: any) => ({
      id: f.id,
      magnitude: f.properties?.mag ?? 0,
      place: f.properties?.place || "Unknown Region",
      timeIso: new Date(f.properties?.time || Date.now()).toISOString(),
      depthKm: f.geometry?.coordinates?.[2] ?? 0,
      longitude: f.geometry?.coordinates?.[0] ?? 0,
      latitude: f.geometry?.coordinates?.[1] ?? 0,
      tsunamiAlert: Boolean(f.properties?.tsunami),
      url: f.properties?.url || "",
    }));
  } catch (err: any) {
    console.warn("[USGS] Warning:", err?.message);
    return [];
  }
}

// 2. Live NASA EONET v3 Active Natural Disasters (Wildfires, Volcanoes, Storms)
export async function fetchNasaNaturalEvents(): Promise<NasaNaturalEvent[]> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=25", {
      signal: controller.signal,
      headers: { "User-Agent": "SARVAGYA-AI-Telemetry/1.0" },
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`NASA EONET HTTP ${res.status}`);
    const data: any = await res.json();

    return (data.events || [])
      .map((ev: any) => {
        const latestGeo = ev.geometry?.[ev.geometry.length - 1];
        const coords = latestGeo?.coordinates || [0, 0];
        return {
          id: ev.id,
          title: ev.title,
          category: ev.categories?.[0]?.title || "Planetary Event",
          dateIso: latestGeo?.date || new Date().toISOString(),
          longitude: typeof coords[0] === "number" ? coords[0] : 0,
          latitude: typeof coords[1] === "number" ? coords[1] : 0,
          sourceUrl: ev.sources?.[0]?.url || "https://eonet.gsfc.nasa.gov",
        };
      })
      .filter((e: NasaNaturalEvent) => e.latitude !== 0 || e.longitude !== 0);
  } catch (err: any) {
    console.warn("[NASA EONET] Warning:", err?.message);
    return [];
  }
}

// 3. Live Open-Meteo Air Quality & Atmospheric Telemetry
export async function fetchLiveAirQuality(latitude: number, longitude: number) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}&longitude=${longitude}&current=us_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,uv_index&timezone=auto`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`Open-Meteo AQI HTTP ${res.status}`);
    return await res.json();
  } catch (err: any) {
    console.warn("[Open-Meteo AQI] Warning:", err?.message);
    return null;
  }
}

// 4. Live Upcoming Orbital Rocket Launches (ISRO, SpaceX, NASA, ESA)
export async function fetchUpcomingSpaceLaunches() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch("https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=8&mode=list", {
      signal: controller.signal,
      headers: { "User-Agent": "SARVAGYA-AI-Telemetry/1.0" },
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`Launch Library HTTP ${res.status}`);
    const data: any = await res.json();

    return (data.results || []).map((l: any) => ({
      id: l.id,
      name: l.name,
      status: l.status?.name || "Scheduled",
      windowStart: l.window_start,
      provider: l.lsp_name || "Launch Provider",
      mission: l.mission || "Orbital Mission",
      pad: l.pad || "Launch Complex",
      location: l.location || "Spaceport",
    }));
  } catch (err: any) {
    console.warn("[Launch Library] Warning:", err?.message);
    return [];
  }
}

// 5. Live Global Forex (USD/INR/EUR/GBP/JPY) & Crypto Spot Prices
export async function fetchLiveForexAndCrypto() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const [forexRes, cryptoRes] = await Promise.allSettled([
      fetch("https://open.er-api.com/v6/latest/USD", { signal: controller.signal }),
      fetch(
        "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd,inr&include_24hr_change=true",
        { signal: controller.signal }
      ),
    ]);
    clearTimeout(timeout);

    const forexData: any =
      forexRes.status === "fulfilled" && forexRes.value.ok ? await forexRes.value.json() : null;
    const cryptoData: any =
      cryptoRes.status === "fulfilled" && cryptoRes.value.ok ? await cryptoRes.value.json() : null;

    const hasForex = Boolean(forexData?.rates);
    const hasCrypto = Boolean(cryptoData?.bitcoin?.usd != null);

    return {
      isLive: hasForex || hasCrypto,
      forexLive: hasForex,
      cryptoLive: hasCrypto,
      unavailableReason:
        !hasForex && !hasCrypto
          ? "Upstream Forex and CoinGecko feeds temporarily unreachable."
          : !hasForex
            ? "Upstream Forex rate feed temporarily unreachable."
            : !hasCrypto
              ? "Upstream CoinGecko crypto feed temporarily unreachable."
              : undefined,
      baseCurrency: "USD",
      rates: hasForex
        ? {
            INR: forexData.rates.INR,
            EUR: forexData.rates.EUR,
            GBP: forexData.rates.GBP,
            JPY: forexData.rates.JPY,
            AED: forexData.rates.AED,
            SGD: forexData.rates.SGD,
          }
        : null,
      crypto: hasCrypto ? cryptoData : null,
      updatedAt: new Date().toISOString(),
    };
  } catch (err: any) {
    console.warn("[Forex/Crypto] Warning:", err?.message);
    return {
      isLive: false,
      forexLive: false,
      cryptoLive: false,
      unavailableReason: err?.message || "Upstream Forex and CoinGecko feeds temporarily unreachable.",
      baseCurrency: "USD",
      rates: null,
      crypto: null,
      updatedAt: new Date().toISOString(),
    };
  }
}

// 6. Live NOAA Space Weather & Solar Geomagnetic Storm Kp-Index
export async function fetchNoaaSpaceWeather() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json", {
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`NOAA SWPC HTTP ${res.status}`);
    const rows: any[][] = await res.json();
    // First row is header: ["time_tag","Kp","a_running","station_count"]
    const recent = rows
      .slice(1)
      .slice(-6)
      .map((r) => ({
        timeTag: r[0],
        kpIndex: Number(r[1]),
        aRunning: Number(r[2]),
        stationCount: Number(r[3]),
      }))
      .filter((r) => Number.isFinite(r.kpIndex));

    const latest = recent.length > 0 ? recent[recent.length - 1] : null;
    return {
      isLive: Boolean(latest),
      unavailableReason: latest ? undefined : "NOAA SWPC feed returned no valid Kp records.",
      latestKp: latest,
      recentReadings: recent,
    };
  } catch (err: any) {
    console.warn("[NOAA Space Weather] Warning:", err?.message);
    return {
      isLive: false,
      unavailableReason: err?.message || "NOAA SWPC feed temporarily unreachable.",
      latestKp: null,
      recentReadings: [],
    };
  }
}

// 7. Live Biomedical & AI Scientific Papers (Europe PMC / PubMed REST API)
export async function fetchLiveScientificPapers(query = "artificial intelligence") {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&format=json&pageSize=6`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`Europe PMC HTTP ${res.status}`);
    const data: any = await res.json();

    return (data.resultList?.result || []).map((p: any) => ({
      id: p.id,
      title: p.title,
      journal: p.journalTitle || p.bookOrReportDetails?.publisher || "Scientific Publication",
      pubYear: p.pubYear,
      authorString: p.authorString,
      doiUrl: p.doi ? `https://doi.org/${p.doi}` : `https://europepmc.org/article/${p.source}/${p.id}`,
    }));
  } catch (err: any) {
    console.warn("[Europe PMC] Warning:", err?.message);
    return [];
  }
}

// 8. Live World Bank Global Macroeconomic Indicators (India, USA, World GDP)
export async function fetchWorldBankMacroIndicators() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const url = "https://api.worldbank.org/v2/country/IND;USA;WLD/indicator/NY.GDP.MKTP.CD?format=json&per_page=12";
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`World Bank HTTP ${res.status}`);
    const data: any = await res.json();
    const entries: any[] = Array.isArray(data?.[1]) ? data[1] : [];

    return entries
      .filter((e) => e.value !== null)
      .slice(0, 6)
      .map((e) => ({
        country: e.country?.value,
        countryCode: e.countryiso3code,
        year: e.date,
        gdpUsd: e.value,
      }));
  } catch (err: any) {
    console.warn("[World Bank] Warning:", err?.message);
    return [];
  }
}

export interface UpstreamFeedStatus {
  status: "CONNECTED" | "CONFIGURATION_REQUIRED" | "PROVIDER_OFFLINE" | "CONNECTION_ERROR";
  ok: boolean;
  count: number | null;
  latencyMs: number;
  retrievedAt: string;
  error: string | null;
}

async function probeStructuredFeed<T>(
  runner: () => Promise<{ data: T; count: number | null; ok: boolean; error?: string | null }>
): Promise<{ data: T | null; meta: UpstreamFeedStatus }> {
  const start = Date.now();
  try {
    const out = await runner();
    return {
      data: out.data,
      meta: {
        status: out.ok ? "CONNECTED" : "PROVIDER_OFFLINE",
        ok: out.ok,
        count: out.count,
        latencyMs: Date.now() - start,
        retrievedAt: new Date().toISOString(),
        error: out.error || (out.ok ? null : "Upstream returned empty or invalid payload"),
      },
    };
  } catch (err: any) {
    return {
      data: null,
      meta: {
        status: "CONNECTION_ERROR",
        ok: false,
        count: 0,
        latencyMs: Date.now() - start,
        retrievedAt: new Date().toISOString(),
        error: err?.message || "Upstream request failed",
      },
    };
  }
}

export async function fetchWorldTelemetrySnapshot(coords?: { latitude: number; longitude: number } | null) {
  const hasExplicitCoords =
    Boolean(coords) &&
    Number.isFinite(coords?.latitude) &&
    Number.isFinite(coords?.longitude);

  const [eqRes, nasaRes, aqiRes, launchRes, mktRes, swRes, sciRes, wbRes] = await Promise.all([
    probeStructuredFeed(async () => {
      const res = await fetch("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson", {
        signal: AbortSignal.timeout(5000),
        headers: { "User-Agent": "SARVAGYA-AI-Telemetry/1.0" },
      });
      if (!res.ok) throw new Error(`USGS HTTP ${res.status}`);
      const data: any = await res.json();
      const list: GlobalEarthquake[] = (data.features || []).slice(0, 40).map((f: any) => ({
        id: f.id,
        magnitude: f.properties?.mag ?? 0,
        place: f.properties?.place || "Unknown Region",
        timeIso: new Date(f.properties?.time || Date.now()).toISOString(),
        depthKm: f.geometry?.coordinates?.[2] ?? 0,
        longitude: f.geometry?.coordinates?.[0] ?? 0,
        latitude: f.geometry?.coordinates?.[1] ?? 0,
        tsunamiAlert: Boolean(f.properties?.tsunami),
        url: f.properties?.url || "",
      }));
      return { data: list, count: list.length, ok: true };
    }),
    probeStructuredFeed(async () => {
      const res = await fetch("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=25", {
        signal: AbortSignal.timeout(5000),
        headers: { "User-Agent": "SARVAGYA-AI-Telemetry/1.0" },
      });
      if (!res.ok) throw new Error(`NASA EONET HTTP ${res.status}`);
      const data: any = await res.json();
      const list: NasaNaturalEvent[] = (data.events || [])
        .map((ev: any) => {
          const latestGeo = ev.geometry?.[ev.geometry.length - 1];
          const c = latestGeo?.coordinates || [0, 0];
          return {
            id: ev.id,
            title: ev.title,
            category: ev.categories?.[0]?.title || "Planetary Event",
            dateIso: latestGeo?.date || new Date().toISOString(),
            longitude: typeof c[0] === "number" ? c[0] : 0,
            latitude: typeof c[1] === "number" ? c[1] : 0,
            sourceUrl: ev.sources?.[0]?.url || "https://eonet.gsfc.nasa.gov",
          };
        })
        .filter((e: NasaNaturalEvent) => e.latitude !== 0 || e.longitude !== 0);
      return { data: list, count: list.length, ok: true };
    }),
    hasExplicitCoords
      ? probeStructuredFeed(async () => {
          const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${coords!.latitude}&longitude=${coords!.longitude}&current=us_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,uv_index&timezone=auto`;
          const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
          if (!res.ok) throw new Error(`Open-Meteo AQI HTTP ${res.status}`);
          const json: any = await res.json();
          const hasCurrent = Boolean(json?.current && typeof json.current.time === "string");
          return {
            data: hasCurrent ? json : null,
            count: hasCurrent ? 1 : 0,
            ok: hasCurrent,
            error: hasCurrent ? null : "Missing current AQI observation block",
          };
        })
      : Promise.resolve({
          data: null,
          meta: {
            status: "CONFIGURATION_REQUIRED" as const,
            ok: false,
            count: 0,
            latencyMs: 0,
            retrievedAt: new Date().toISOString(),
            error: "Explicit latitude and longitude are required for localized air quality telemetry (no default coordinates assumed).",
          },
        }),
    probeStructuredFeed(async () => {
      const res = await fetch("https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=8&mode=list", {
        signal: AbortSignal.timeout(5000),
        headers: { "User-Agent": "SARVAGYA-AI-Telemetry/1.0" },
      });
      if (!res.ok) throw new Error(`Launch Library HTTP ${res.status}`);
      const data: any = await res.json();
      const list = (data.results || []).map((l: any) => ({
        id: l.id,
        name: l.name,
        status: l.status?.name || "Scheduled",
        windowStart: l.window_start,
        provider: l.lsp_name || "Launch Provider",
        mission: l.mission || "Orbital Mission",
        pad: l.pad || "Launch Complex",
        location: l.location || "Spaceport",
      }));
      return { data: list, count: list.length, ok: true };
    }),
    probeStructuredFeed(async () => {
      const m = await fetchLiveForexAndCrypto();
      return {
        data: m,
        count: (m.forexLive ? 1 : 0) + (m.cryptoLive ? 1 : 0),
        ok: m.isLive,
        error: m.unavailableReason || null,
      };
    }),
    probeStructuredFeed(async () => {
      const sw = await fetchNoaaSpaceWeather();
      return {
        data: sw,
        count: sw.recentReadings.length,
        ok: sw.isLive,
        error: sw.unavailableReason || null,
      };
    }),
    probeStructuredFeed(async () => {
      const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent("artificial intelligence quantum computing space exploration")}&format=json&pageSize=6`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`Europe PMC HTTP ${res.status}`);
      const data: any = await res.json();
      const list = (data.resultList?.result || []).map((p: any) => ({
        id: p.id,
        title: p.title,
        journal: p.journalTitle || p.bookOrReportDetails?.publisher || "Scientific Publication",
        pubYear: p.pubYear,
        authorString: p.authorString,
        doiUrl: p.doi ? `https://doi.org/${p.doi}` : `https://europepmc.org/article/${p.source}/${p.id}`,
      }));
      return { data: list, count: list.length, ok: true };
    }),
    probeStructuredFeed(async () => {
      const url = "https://api.worldbank.org/v2/country/IND;USA;WLD/indicator/NY.GDP.MKTP.CD?format=json&per_page=12";
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`World Bank HTTP ${res.status}`);
      const data: any = await res.json();
      const entries: any[] = Array.isArray(data?.[1]) ? data[1] : [];
      const list = entries
        .filter((e) => e.value !== null)
        .slice(0, 6)
        .map((e) => ({
          country: e.country?.value,
          countryCode: e.countryiso3code,
          year: e.date,
          gdpUsd: e.value,
        }));
      return { data: list, count: list.length, ok: true };
    }),
  ]);

  const providers = {
    earthquakes: eqRes.meta,
    nasaEvents: nasaRes.meta,
    airQuality: aqiRes.meta,
    upcomingLaunches: launchRes.meta,
    forexAndCrypto: mktRes.meta,
    spaceWeather: swRes.meta,
    scientificPapers: sciRes.meta,
    macroIndicators: wbRes.meta,
  };

  const healthyCount = Object.values(providers).filter((p) => p.ok).length;

  return {
    success: healthyCount > 0,
    locationProvided: hasExplicitCoords,
    coordinatesUsed: hasExplicitCoords ? { latitude: coords!.latitude, longitude: coords!.longitude } : null,
    healthyProviderCount: healthyCount,
    totalProviderCount: Object.keys(providers).length,
    providers,
    earthquakes: eqRes.data || [],
    nasaEvents: nasaRes.data || [],
    airQuality: aqiRes.data || null,
    upcomingLaunches: launchRes.data || [],
    forexAndCrypto: mktRes.data || null,
    spaceWeather: swRes.data || null,
    scientificPapers: sciRes.data || [],
    macroIndicators: wbRes.data || [],
    timestamp: new Date().toISOString(),
  };
}
