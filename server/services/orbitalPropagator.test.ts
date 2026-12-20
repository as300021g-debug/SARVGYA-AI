import test from "node:test";
import assert from "node:assert/strict";
import {
  computeGmstRadians,
  inferOriginFromCallsign,
  parseAdsbExchangeStylePayload,
  parseTleToCelesTrakGP,
  propagateKeplerianGP,
  type CelesTrakGP,
} from "./orbitalPropagator.ts";

const SAMPLE_ISS_GP: CelesTrakGP = {
  OBJECT_NAME: "ISS (ZARYA)",
  OBJECT_ID: "1998-067A",
  EPOCH: "2026-11-22T12:00:00.000000",
  MEAN_MOTION: 15.495,
  ECCENTRICITY: 0.00065,
  INCLINATION: 51.6416,
  RA_OF_ASC_NODE: 120.5,
  ARG_OF_PERICENTER: 45.2,
  MEAN_ANOMALY: 210.8,
  NORAD_CAT_ID: 25544,
};

test("computeGmstRadians returns finite normalized angle in [0, 2*PI)", () => {
  const gmst = computeGmstRadians(Date.parse("2026-11-23T08:00:00Z"));
  assert.ok(Number.isFinite(gmst));
  assert.ok(gmst >= 0 && gmst < Math.PI * 2);
});

test("propagateKeplerianGP produces physically realistic LEO coordinates for ISS and advances over time", () => {
  const t0 = Date.parse("2026-11-23T00:00:00Z");
  const t1 = t0 + 23 * 60 * 1000; // ~1/4 orbit later

  const p0 = propagateKeplerianGP(SAMPLE_ISS_GP, t0);
  const p1 = propagateKeplerianGP(SAMPLE_ISS_GP, t1);

  assert.ok(p0 !== null);
  assert.ok(p1 !== null);
  assert.equal(p0.catnr, 25544);
  assert.equal(p0.name, "ISS (ZARYA)");
  assert.ok(p0.latitude >= -52.5 && p0.latitude <= 52.5, `lat out of inclination envelope: ${p0.latitude}`);
  assert.ok(p0.longitude >= -180 && p0.longitude <= 180, `lng out of bounds: ${p0.longitude}`);
  assert.ok(p0.altitudeKm >= 380 && p0.altitudeKm <= 460, `unexpected ISS altitude: ${p0.altitudeKm}`);
  assert.ok(p0.velocityKmh >= 26500 && p0.velocityKmh <= 28500, `unexpected orbital speed: ${p0.velocityKmh}`);

  const angularDelta = Math.hypot(p1.latitude - p0.latitude, p1.longitude - p0.longitude);
  assert.ok(angularDelta > 15, `expected substantial sub-satellite motion after 23m, got ${angularDelta}`);
});

test("propagateKeplerianGP rejects malformed GP elements safely", () => {
  assert.equal(propagateKeplerianGP({ ...SAMPLE_ISS_GP, MEAN_MOTION: 0 }, Date.now()), null);
  assert.equal(propagateKeplerianGP({ ...SAMPLE_ISS_GP, ECCENTRICITY: 1.2 }, Date.now()), null);
  assert.equal(propagateKeplerianGP({ ...SAMPLE_ISS_GP, EPOCH: "" }, Date.now()), null);
});

test("parseAdsbExchangeStylePayload normalizes adsb.fi aircraft arrays and carrier origins", () => {
  const nowSec = 1795420800;
  const parsed = parseAdsbExchangeStylePayload(
    {
      ac: [
        {
          hex: "80045A",
          flight: "AIC101  ",
          r: "VT-ALJ",
          t: "B77W",
          lat: 28.5562,
          lon: 77.1,
          alt_baro: 36000,
          gs: 480,
          track: 315.4,
          baro_rate: 1200,
          seen: 4,
        },
        {
          hex: "80112B",
          flight: "IGO214",
          r: "VT-IZD",
          lat: 19.0896,
          lon: 72.8656,
          alt_baro: "ground",
          gs: 0,
          track: -10,
          seen: 1,
        },
        {
          hex: "bad123",
          lat: "not-a-number",
          lon: 77,
        },
      ],
    },
    nowSec
  );

  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].callsign, "AIC101");
  assert.equal(parsed[0].icao24, "80045a");
  assert.equal(parsed[0].originCountry, "India (Air India)");
  assert.equal(parsed[0].onGround, false);
  assert.equal(parsed[0].altitudeMeters, Math.round(36000 * 0.3048));
  assert.equal(parsed[0].velocityMps, Math.round(480 * 0.514444));
  assert.equal(parsed[0].heading, 315);
  assert.equal(parsed[0].lastContact, nowSec - 4);

  assert.equal(parsed[1].originCountry, "India (IndiGo)");
  assert.equal(parsed[1].onGround, true);
  assert.equal(parsed[1].altitudeMeters, 0);
  assert.equal(parsed[1].heading, 350);

  assert.equal(inferOriginFromCallsign("UNKNOWN", "VT-XYZ"), "India");
  assert.equal(inferOriginFromCallsign("UAE512", "A6-EUN"), "UAE (Emirates)");
});

test("parseTleToCelesTrakGP parses valid NORAD TLE JSON into propagatable GP elements and rejects invalid input", () => {
  const gp = parseTleToCelesTrakGP({
    satelliteId: 48274,
    name: "CSS [Segment 28]",
    date: "2026-12-20T06:00:00+00:00",
    line1: "1 48274C 21035A   26354.25000000  .00046392  00000+0  56720-3 0   281",
    line2: "2 48274  41.4691 243.9057 0005720 129.2240 120.5000 15.59500000  1234",
  });
  assert.ok(gp !== null);
  assert.equal(gp.NORAD_CAT_ID, 48274);
  assert.equal(gp.OBJECT_NAME, "CSS [Segment 28]");
  assert.equal(gp.INCLINATION, 41.4691);
  assert.equal(gp.RA_OF_ASC_NODE, 243.9057);
  assert.equal(gp.ECCENTRICITY, 0.000572);
  assert.equal(gp.MEAN_MOTION, 15.595);

  const sat = propagateKeplerianGP(gp, Date.parse("2026-12-20T07:00:00Z"));
  assert.ok(sat !== null);
  assert.ok(sat.altitudeKm >= 340 && sat.altitudeKm <= 450, `unexpected Tiangong altitude: ${sat.altitudeKm}`);

  assert.equal(parseTleToCelesTrakGP({ line2: "invalid", date: "2026-12-20T06:00:00Z" }), null);
  assert.equal(parseTleToCelesTrakGP({ line2: "2 48274  41.4691 243.9057 0005720 129.2240 120.5000 15.59500000  1234", date: "" }), null);
});
