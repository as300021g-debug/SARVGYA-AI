// ============================================================================
// SARVAGYA AI — PURE KEPLERIAN ORBITAL PROPAGATOR & ADS-B NORMALIZER
// Computes real-time satellite geodetic (lat, lng, altitudeKm, velocityKmh)
// from live CelesTrak NORAD GP (OMM JSON) elements and normalizes ADS-B feeds.
// ============================================================================

export interface CelesTrakGP {
  OBJECT_NAME?: string;
  OBJECT_ID?: string;
  EPOCH: string;
  MEAN_MOTION: number; // rev / day
  ECCENTRICITY: number;
  INCLINATION: number; // deg
  RA_OF_ASC_NODE: number; // deg
  ARG_OF_PERICENTER: number; // deg
  MEAN_ANOMALY: number; // deg
  NORAD_CAT_ID?: number;
}

export interface PropagatedSatellite {
  catnr: number;
  name: string;
  latitude: number;
  longitude: number;
  altitudeKm: number;
  velocityKmh: number;
  inclinationDeg: number;
  orbitalPeriodMin: number;
  epochIso: string;
}

const MU_EARTH_KM3_S2 = 398600.4418;
const R_EARTH_KM = 6378.137;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;
const J2 = 1.08262668e-3;

function parseCelesTrakEpochMs(epochStr: string): number {
  const s = String(epochStr || "").trim();
  if (!s) return NaN;
  const iso = /[zZ]|[+-]\d{2}:\d{2}$/.test(s) ? s : `${s}Z`;
  return Date.parse(iso);
}

/**
 * Converts a standard NORAD 2-line TLE record (such as tle.ivanstanojevic.me JSON)
 * into a CelesTrakGP object suitable for Keplerian orbital propagation.
 */
export function parseTleToCelesTrakGP(input: {
  satelliteId?: number;
  name?: string;
  date?: string;
  line1?: string;
  line2?: string;
}): CelesTrakGP | null {
  const line2 = String(input?.line2 || "").trim();
  const epoch = String(input?.date || "").trim();
  if (!line2.startsWith("2 ") || line2.length < 63 || !epoch) return null;
  if (!Number.isFinite(parseCelesTrakEpochMs(epoch))) return null;

  const inclination = parseFloat(line2.slice(8, 16).trim());
  const raan = parseFloat(line2.slice(17, 25).trim());
  const eccDigits = line2.slice(26, 33).trim();
  const eccentricity = /^\d+$/.test(eccDigits) ? parseFloat(`0.${eccDigits}`) : NaN;
  const argPericenter = parseFloat(line2.slice(34, 42).trim());
  const meanAnomaly = parseFloat(line2.slice(43, 51).trim());
  const meanMotion = parseFloat(line2.slice(52, 63).trim());
  const catnrRaw = Number(input?.satelliteId ?? line2.slice(2, 7).trim());

  if (
    !Number.isFinite(inclination) ||
    !Number.isFinite(raan) ||
    !Number.isFinite(eccentricity) ||
    !Number.isFinite(argPericenter) ||
    !Number.isFinite(meanAnomaly) ||
    !Number.isFinite(meanMotion) ||
    meanMotion <= 0 ||
    eccentricity < 0 ||
    eccentricity >= 1
  ) {
    return null;
  }

  return {
    OBJECT_NAME: String(input?.name || `NORAD ${catnrRaw}`).trim(),
    NORAD_CAT_ID: Number.isFinite(catnrRaw) && catnrRaw > 0 ? catnrRaw : undefined,
    EPOCH: epoch,
    MEAN_MOTION: meanMotion,
    ECCENTRICITY: eccentricity,
    INCLINATION: inclination,
    RA_OF_ASC_NODE: raan,
    ARG_OF_PERICENTER: argPericenter,
    MEAN_ANOMALY: meanAnomaly,
  };
}

/**
 * Greenwich Mean Sidereal Time (radians) from Unix epoch ms.
 */
export function computeGmstRadians(timeMs: number): number {
  const jd = timeMs / 86400000 + 2440587.5;
  const t = (jd - 2451545.0) / 36525.0;
  let gmstDeg =
    280.46061837 +
    360.98564736629 * (jd - 2451545.0) +
    0.000387933 * t * t -
    (t * t * t) / 38710000.0;
  gmstDeg = ((gmstDeg % 360) + 360) % 360;
  return gmstDeg * DEG2RAD;
}

function solveKepler(M: number, e: number): number {
  let E = M;
  for (let i = 0; i < 8; i++) {
    const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-10) break;
  }
  return E;
}

/**
 * Propagates NORAD GP (OMM JSON) elements with secular J2 nodal/apsidal rates
 * to a target timestamp (Unix ms) and returns geodetic coordinates.
 */
export function propagateKeplerianGP(gp: CelesTrakGP, targetTimeMs: number = Date.now()): PropagatedSatellite | null {
  const epochMs = parseCelesTrakEpochMs(gp.EPOCH);
  const meanMotionRevDay = Number(gp.MEAN_MOTION);
  const e = Number(gp.ECCENTRICITY);
  const incDeg = Number(gp.INCLINATION);
  const raanDeg = Number(gp.RA_OF_ASC_NODE);
  const argpDeg = Number(gp.ARG_OF_PERICENTER);
  const meanAnomDeg = Number(gp.MEAN_ANOMALY);

  if (
    !Number.isFinite(epochMs) ||
    !Number.isFinite(meanMotionRevDay) ||
    meanMotionRevDay <= 0 ||
    !Number.isFinite(e) ||
    e < 0 ||
    e >= 1 ||
    !Number.isFinite(incDeg) ||
    !Number.isFinite(raanDeg) ||
    !Number.isFinite(argpDeg) ||
    !Number.isFinite(meanAnomDeg)
  ) {
    return null;
  }

  const dtSec = (targetTimeMs - epochMs) / 1000;
  const nRadPerSec = (meanMotionRevDay * TWO_PI) / 86400;
  const aKm = Math.cbrt(MU_EARTH_KM3_S2 / (nRadPerSec * nRadPerSec));
  const inc = incDeg * DEG2RAD;

  // Secular J2 nodal regression & apsidal precession rates (rad/s)
  const pKm = aKm * (1 - e * e);
  const ratio = R_EARTH_KM / pKm;
  const j2Factor = -1.5 * J2 * ratio * ratio * nRadPerSec;
  const raanDot = j2Factor * Math.cos(inc);
  const argpDot = 0.75 * J2 * ratio * ratio * nRadPerSec * (5 * Math.cos(inc) * Math.cos(inc) - 1);

  const M = ((meanAnomDeg * DEG2RAD + nRadPerSec * dtSec) % TWO_PI + TWO_PI) % TWO_PI;
  const E = solveKepler(M, e);

  const sinE = Math.sin(E);
  const cosE = Math.cos(E);
  const nu = Math.atan2(Math.sqrt(1 - e * e) * sinE, cosE - e);
  const rKm = aKm * (1 - e * cosE);

  const raan = raanDeg * DEG2RAD + raanDot * dtSec;
  const argp = argpDeg * DEG2RAD + argpDot * dtSec;
  const u = argp + nu;

  const cosO = Math.cos(raan);
  const sinO = Math.sin(raan);
  const cosI = Math.cos(inc);
  const sinI = Math.sin(inc);
  const cosU = Math.cos(u);
  const sinU = Math.sin(u);

  const xEci = rKm * (cosO * cosU - sinO * sinU * cosI);
  const yEci = rKm * (sinO * cosU + cosO * sinU * cosI);
  const zEci = rKm * (sinU * sinI);

  const gmst = computeGmstRadians(targetTimeMs);
  const cosG = Math.cos(gmst);
  const sinG = Math.sin(gmst);

  const xEcef = cosG * xEci + sinG * yEci;
  const yEcef = -sinG * xEci + cosG * yEci;
  const zEcef = zEci;

  const lonRad = Math.atan2(yEcef, xEcef);
  const pXy = Math.hypot(xEcef, yEcef);
  const latRad = Math.atan2(zEcef, pXy);

  // WGS84 ellipsoid radius correction for altitude accuracy
  const latSin = Math.sin(latRad);
  const wgsRadius = R_EARTH_KM * (1 - 0.0033528 * latSin * latSin);
  const altKm = Math.max(120, rKm - wgsRadius);
  const speedKms = Math.sqrt(MU_EARTH_KM3_S2 * (2 / rKm - 1 / aKm));

  return {
    catnr: Number(gp.NORAD_CAT_ID || 0),
    name: String(gp.OBJECT_NAME || `NORAD-${gp.NORAD_CAT_ID || "SAT"}`).trim(),
    latitude: parseFloat((latRad * RAD2DEG).toFixed(4)),
    longitude: parseFloat((((lonRad * RAD2DEG + 540) % 360) - 180).toFixed(4)),
    altitudeKm: parseFloat(altKm.toFixed(2)),
    velocityKmh: parseFloat((speedKms * 3600).toFixed(2)),
    inclinationDeg: parseFloat(incDeg.toFixed(2)),
    orbitalPeriodMin: parseFloat((1440 / meanMotionRevDay).toFixed(1)),
    epochIso: new Date(epochMs).toISOString(),
  };
}

export interface NormalizedAdsbAircraft {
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

const PREFIX_COUNTRY_MAP: Array<[string, string]> = [
  ["AIC", "India (Air India)"],
  ["IGO", "India (IndiGo)"],
  ["VTI", "India (Air India · VTI)"],
  ["AXB", "India (Air India Express)"],
  ["AKJ", "India (Akasa Air)"],
  ["SEJ", "India (SpiceJet)"],
  ["UAE", "UAE (Emirates)"],
  ["ETD", "UAE (Etihad)"],
  ["FDB", "UAE (flydubai)"],
  ["QTR", "Qatar (Qatar Airways)"],
  ["SIA", "Singapore (Singapore Airlines)"],
  ["BAW", "UK (British Airways)"],
  ["DLH", "Germany (Lufthansa)"],
  ["AFR", "France (Air France)"],
  ["KLM", "Netherlands (KLM)"],
  ["THY", "Turkey (Turkish Airlines)"],
  ["UAL", "USA (United)"],
  ["AAL", "USA (American)"],
  ["DAL", "USA (Delta)"],
  ["ANA", "Japan (ANA)"],
  ["JAL", "Japan (JAL)"],
];

export function inferOriginFromCallsign(callsign: string, registration?: string): string {
  const cs = String(callsign || "").trim().toUpperCase();
  for (const [prefix, label] of PREFIX_COUNTRY_MAP) {
    if (cs.startsWith(prefix)) return label;
  }
  const reg = String(registration || "").trim().toUpperCase();
  if (reg.startsWith("VT-")) return "India";
  if (reg.startsWith("A6-")) return "United Arab Emirates";
  if (reg.startsWith("A7-")) return "Qatar";
  if (reg.startsWith("9V-")) return "Singapore";
  if (reg.startsWith("N")) return "United States";
  if (reg.startsWith("G-")) return "United Kingdom";
  if (reg.startsWith("D-")) return "Germany";
  if (reg.startsWith("JA")) return "Japan";
  return "International Airspace";
}

/**
 * Normalizes `opendata.adsb.fi` / `api.adsb.lol` JSON response payloads.
 */
export function parseAdsbExchangeStylePayload(payload: any, nowEpochSec = Math.floor(Date.now() / 1000)): NormalizedAdsbAircraft[] {
  const list = Array.isArray(payload?.ac) ? payload.ac : Array.isArray(payload?.aircraft) ? payload.aircraft : [];
  const results: NormalizedAdsbAircraft[] = [];

  for (const ac of list) {
    const lat = Number(ac?.lat);
    const lon = Number(ac?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const rawHex = String(ac?.hex || "").trim().toLowerCase();
    const icao24 = /^[0-9a-f]{4,8}$/.test(rawHex) ? rawHex : rawHex;
    const callsign = String(ac?.flight || ac?.callsign || ac?.r || rawHex || "").trim();
    if (!icao24 && !callsign) continue;
    const registration = ac?.r ? String(ac.r).trim() : undefined;
    const altRaw = ac?.alt_geom ?? ac?.alt_baro;
    const isGround = altRaw === "ground" || Boolean(ac?.nogps && altRaw === 0);
    const altFeet = typeof altRaw === "number" && Number.isFinite(altRaw) ? altRaw : isGround ? 0 : null;
    const altitudeMeters = altFeet !== null ? Math.max(0, Math.round(altFeet * 0.3048)) : null;
    const knots = Number(ac?.gs);
    const velocityMps =
      Number.isFinite(knots) && knots >= 0 ? Math.round(knots * 0.514444) : isGround ? 0 : null;
    const heading = Number.isFinite(Number(ac?.track)) ? Math.round(((Number(ac.track) % 360) + 360) % 360) : 0;
    const baroRateFpm = Number(ac?.baro_rate ?? ac?.geom_rate ?? 0);
    const verticalRateMps = Number.isFinite(baroRateFpm) ? parseFloat((baroRateFpm * 0.00508).toFixed(2)) : 0;
    const seenSec = Number(ac?.seen ?? 0);

    results.push({
      icao24,
      callsign: callsign || icao24.toUpperCase(),
      originCountry: inferOriginFromCallsign(callsign || icao24, registration),
      longitude: parseFloat(lon.toFixed(4)),
      latitude: parseFloat(lat.toFixed(4)),
      altitudeMeters,
      velocityMps,
      heading,
      verticalRateMps,
      onGround: isGround,
      lastContact: Math.max(0, Math.round(nowEpochSec - (Number.isFinite(seenSec) ? seenSec : 0))),
      registration,
      aircraftType: ac?.t ? String(ac.t).trim() : undefined,
    });
  }

  return results;
}
