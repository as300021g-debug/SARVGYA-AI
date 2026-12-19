import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateHaversineKm,
  kmToMiles,
  formatDurationSeconds,
  buildGoogleMapsDirectionsUrl,
  parseOsrmRouteResponse,
  parseGoogleRoutesApiResponse,
} from "./routeHelpers.ts";

describe("routeHelpers", () => {
  it("calculates Haversine geodesic distance accurately between New Delhi and Bengaluru", () => {
    const km = calculateHaversineKm(28.6139, 77.209, 12.9716, 77.5946);
    assert.ok(km > 1730 && km < 1760, `Expected ~1740 km, got ${km}`);
    const miles = kmToMiles(km);
    assert.ok(miles > 1070 && miles < 1100);
  });

  it("formats duration and builds compliant Google Maps directions URLs", () => {
    assert.equal(formatDurationSeconds(3660), "1h 1m");
    assert.equal(formatDurationSeconds(90060), "1d 1h 1m");
    const url = buildGoogleMapsDirectionsUrl("Tokyo", "Kyoto", "cycling");
    assert.ok(url.includes("google.com/maps/dir/?api=1"));
    assert.ok(url.includes("travelmode=bicycling"));
    assert.ok(url.includes("gmp_mcp_codeassist_v1_aistudio"));
  });

  it("parses OSRM and Google Routes API v2 responses cleanly", () => {
    const osrm = parseOsrmRouteResponse({
      routes: [
        {
          distance: 14500,
          duration: 1200,
          legs: [
            {
              steps: [
                { maneuver: { type: "turn", modifier: "left" }, name: "MG Road", distance: 500, duration: 60 },
              ],
            },
          ],
        },
      ],
    });
    assert.equal(osrm?.distanceKm, 14.5);
    assert.equal(osrm?.durationFormatted, "20m");
    assert.equal(osrm?.steps[0].instruction, "Turn left onto MG Road");

    const gr = parseGoogleRoutesApiResponse({
      routes: [
        {
          distanceMeters: 42000,
          duration: "2700s",
          legs: [
            {
              steps: [
                {
                  distanceMeters: 1200,
                  staticDuration: "90s",
                  navigationInstruction: { instructions: "Head north on NH 48" },
                },
              ],
            },
          ],
        },
      ],
    });
    assert.equal(gr?.distanceKm, 42);
    assert.equal(gr?.durationFormatted, "45m");
    assert.equal(gr?.steps[0].instruction, "Head north on NH 48");
  });
});
