import test from "node:test";
import assert from "node:assert/strict";
import {
  buildOfficialRailPortals,
  checkPartnerPnrStatus,
  computeTrainTimeline,
  deriveStationCode,
  finalizeTrainRecordWithGeocoding,
  getAuthoritativeTrainJourney,
  getIstMinutesOfDay,
  getLiveTrainJourney,
  listCorridorTrains,
  parseGroundedTrainRecord,
  parseGroundedTrainRecordFlexible,
  PREMIER_TRAINS_CORRIDOR,
} from "./railwayDataProvider.ts";

test("PREMIER_TRAINS_CORRIDOR includes 12952 NDLS-MMCT Tejas Rajdhani Express", () => {
  const train12952 = PREMIER_TRAINS_CORRIDOR["12952"];
  assert.ok(train12952);
  assert.equal(train12952.source.code, "NDLS");
  assert.equal(train12952.destination.code, "MMCT");
  assert.ok(train12952.stations.length >= 6);
});

test("getIstMinutesOfDay converts UTC timestamps accurately to Asia/Kolkata (+05:30)", () => {
  // 04:50 UTC == 10:20 IST (10*60 + 20 = 620)
  const sample = new Date("2026-11-23T04:50:00Z");
  assert.equal(getIstMinutesOfDay(sample), 620);

  // 20:00 UTC == 01:30 IST next day (90)
  const nightSample = new Date("2026-11-23T20:00:00Z");
  assert.equal(getIstMinutesOfDay(nightSample), 90);
});

test("computeTrainTimeline produces strictly non-decreasing offsets across midnight for overnight trains", () => {
  const timeline = computeTrainTimeline(PREMIER_TRAINS_CORRIDOR["12951"].stations);
  assert.equal(timeline[0].depOffset, 17 * 60);
  for (let i = 1; i < timeline.length; i++) {
    assert.ok(timeline[i].arrOffset >= timeline[i - 1].depOffset);
    assert.ok(timeline[i].depOffset >= timeline[i].arrOffset);
  }
  const finalStop = timeline[timeline.length - 1];
  // 08:32 next day = 1440 + 512 = 1952
  assert.equal(finalStop.arrOffset, 1440 + 8 * 60 + 32);
});

test("getLiveTrainJourney tracks daytime Shatabdi 12002 accurately along IST corridor", () => {
  // 10:20 IST = 04:50 UTC -> mid-run (~50% of 06:00-14:40 IST)
  const middayUtc = new Date("2026-11-23T04:50:00Z");
  const journey = getLiveTrainJourney("12002", middayUtc);
  assert.ok(journey);

  assert.equal(journey.trainNumber, "12002");
  assert.equal(journey.status, "SCHEDULED_TIMETABLE");
  assert.equal(journey.dataFreshness, "CALCULATED_ESTIMATE");
  assert.equal(journey.currentDelayMinutes, null);
  assert.equal(journey.liveTrackingAvailable, false);
  assert.ok(journey.progressPercentage >= 45 && journey.progressPercentage <= 58, `unexpected progress: ${journey.progressPercentage}`);
  assert.equal(journey.currentStation?.code, "GWL");
  assert.equal(journey.nextStation?.code, "VGLJ");

  // 16:00 IST = 10:30 UTC -> arrived after 14:40 IST
  const eveningUtc = new Date("2026-11-23T10:30:00Z");
  const arrived = getLiveTrainJourney("12002", eveningUtc);
  assert.ok(arrived);
  assert.equal(arrived.status, "ARRIVED");
  assert.equal(arrived.progressPercentage, 100);
  assert.equal(arrived.speedKmh, 0);
});

test("getLiveTrainJourney keeps overnight Rajdhani 12951 & 12952 active past midnight IST and returns null for unknown trains", () => {
  // 01:30 IST = 20:00 UTC -> active overnight between Ratlam (00:28) and Kota (03:15)
  const nightUtc = new Date("2026-11-23T20:00:00Z");
  const j12951 = getLiveTrainJourney("12951", nightUtc);
  assert.ok(j12951);
  assert.equal(j12951.status, "SCHEDULED_TIMETABLE");
  assert.equal(j12951.currentDelayMinutes, null);
  assert.ok(j12951.progressPercentage >= 45 && j12951.progressPercentage <= 65, `unexpected overnight progress: ${j12951.progressPercentage}`);
  assert.equal(j12951.currentStation?.code, "RTM");
  assert.equal(j12951.nextStation?.code, "KOTA");

  const j12952 = getLiveTrainJourney("12952", nightUtc);
  assert.ok(j12952);
  assert.equal(j12952.trainNumber, "12952");
  assert.equal(j12952.status, "SCHEDULED_TIMETABLE");
  assert.equal(j12952.currentStation?.code, "RTM");
  assert.equal(j12952.nextStation?.code, "BRC");

  assert.equal(getLiveTrainJourney("99999", nightUtc), null);
});

test("listCorridorTrains returns expanded 10-train roster including Gatimaan and Mysuru Vande Bharat", () => {
  const list = listCorridorTrains();
  assert.equal(list.length, 10);
  assert.ok(list.some((t) => t.trainNumber === "12050"));
  assert.ok(list.some((t) => t.trainNumber === "20608"));
  const gatimaan = getLiveTrainJourney("12050", new Date("2026-11-23T04:50:00Z"));
  assert.ok(gatimaan);
  assert.equal(gatimaan?.sourceStation.code, "NZM");
});

test("checkPartnerPnrStatus validates 10-digit PNRs, refuses fabrication when unconfigured, and parses configured partner responses", async () => {
  const invalid = await checkPartnerPnrStatus("12345");
  assert.equal(invalid.status, "INVALID_PNR");
  assert.equal(invalid.livePnrAvailable, false);

  const prevKey = process.env.INDIAN_RAILWAYS_API_KEY;
  const prevPnrUrl = process.env.INDIAN_RAILWAYS_PNR_URL;
  delete process.env.INDIAN_RAILWAYS_API_KEY;
  delete process.env.INDIAN_RAILWAYS_PNR_URL;

  try {
    const unconfigured = await checkPartnerPnrStatus("2468135790");
    assert.equal(unconfigured.success, false);
    assert.equal(unconfigured.status, "CONFIGURATION_REQUIRED");
    assert.equal(unconfigured.livePnrAvailable, false);
    assert.deepEqual(unconfigured.requiredCredentials, ["INDIAN_RAILWAYS_API_KEY", "INDIAN_RAILWAYS_PNR_URL"]);

    process.env.INDIAN_RAILWAYS_API_KEY = "test-rail-partner-key";
    process.env.INDIAN_RAILWAYS_PNR_URL = "https://rail-partner.example.com/v1/pnr";

    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            data: {
              trainNumber: "12002",
              trainName: "Bhopal Shatabdi",
              boardingPoint: "NDLS",
              destinationStation: "RKMP",
              chartPrepared: true,
              passengers: [{ bookingStatus: "CNF/C2/14", currentStatus: "CNF", coach: "C2", berth: "14" }],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )) as typeof fetch;

      const confirmed = await checkPartnerPnrStatus("2468135790");
      assert.equal(confirmed.success, true);
      assert.equal(confirmed.status, "LIVE_CONFIRMED");
      assert.equal(confirmed.livePnrAvailable, true);
      assert.equal(confirmed.trainNumber, "12002");
      assert.equal(confirmed.passengers?.[0]?.coach, "C2");
    } finally {
      globalThis.fetch = origFetch;
    }
  } finally {
    if (prevKey === undefined) delete process.env.INDIAN_RAILWAYS_API_KEY;
    else process.env.INDIAN_RAILWAYS_API_KEY = prevKey;
    if (prevPnrUrl === undefined) delete process.env.INDIAN_RAILWAYS_PNR_URL;
    else process.env.INDIAN_RAILWAYS_PNR_URL = prevPnrUrl;
  }
});

test("getAuthoritativeTrainJourney upgrades to LIVE_CONFIRMED when partner live URL is configured", async () => {
  const prevKey = process.env.INDIAN_RAILWAYS_API_KEY;
  const prevLiveUrl = process.env.INDIAN_RAILWAYS_LIVE_URL;
  delete process.env.INDIAN_RAILWAYS_API_KEY;
  delete process.env.INDIAN_RAILWAYS_LIVE_URL;

  try {
    const fallback = await getAuthoritativeTrainJourney("12002", new Date("2026-11-23T04:50:00Z"));
    assert.ok(fallback);
    assert.equal(fallback?.dataFreshness, "CALCULATED_ESTIMATE");
    assert.equal(fallback?.liveTrackingAvailable, false);

    process.env.INDIAN_RAILWAYS_API_KEY = "test-rail-partner-key";
    process.env.INDIAN_RAILWAYS_LIVE_URL = "https://rail-partner.example.com/v1/live";
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            data: {
              delayMinutes: 12,
              currentStation: { code: "GWL", name: "Gwalior Junction" },
              nextStation: { code: "VGLJ", name: "VGL Jhansi Junction" },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )) as typeof fetch;

      const live = await getAuthoritativeTrainJourney("12002", new Date("2026-11-23T04:50:00Z"));
      assert.ok(live);
      assert.equal(live?.dataFreshness, "LIVE_CONFIRMED");
      assert.equal(live?.liveTrackingAvailable, true);
      assert.equal(live?.currentDelayMinutes, 12);
      assert.equal(live?.status, "DELAYED");
    } finally {
      globalThis.fetch = origFetch;
    }
  } finally {
    if (prevKey === undefined) delete process.env.INDIAN_RAILWAYS_API_KEY;
    else process.env.INDIAN_RAILWAYS_API_KEY = prevKey;
    if (prevLiveUrl === undefined) delete process.env.INDIAN_RAILWAYS_LIVE_URL;
    else process.env.INDIAN_RAILWAYS_LIVE_URL = prevLiveUrl;
  }
});

test("finalizeTrainRecordWithGeocoding interpolates missing intermediate station coordinates when 2+ corridor anchors geocode", async () => {
  const flex = parseGroundedTrainRecordFlexible(
    JSON.stringify({
      found: true,
      trainNumber: "12423",
      trainName: "Dibrugarh Rajdhani Express",
      trainType: "Rajdhani",
      totalDistanceKm: 2434,
      stations: [
        { code: "DBRG", name: "Dibrugarh", distanceKm: 0, scheduledArr: "20:55", scheduledDep: "20:55", lat: null, lng: null },
        { code: "GHY", name: "Guwahati", distanceKm: 556, scheduledArr: "06:35", scheduledDep: "06:50", lat: null, lng: null },
        { code: "NDLS", name: "New Delhi", distanceKm: 2434, scheduledArr: "10:30", scheduledDep: "10:30", lat: null, lng: null },
      ],
    }),
    "12423"
  );
  assert.ok(flex);

  const mockCoords: Record<string, { lat: number; lng: number }> = {
    Dibrugarh: { lat: 27.4728, lng: 94.912 },
    "New Delhi": { lat: 28.6429, lng: 77.2195 },
  };

  const finalized = await finalizeTrainRecordWithGeocoding(
    flex!,
    async (name) => mockCoords[name] || null
  );
  assert.ok(finalized);
  assert.equal(finalized?.stations.length, 3);
  assert.ok(finalized!.stations[1].lat > 27.4 && finalized!.stations[1].lat < 28.7);
  assert.ok(finalized!.stations[1].lng > 77.2 && finalized!.stations[1].lng < 94.9);
});


test("Indian Railways partner API rejects same-name placeholder values without performing outbound fetch", async () => {
  const prevKey = process.env.INDIAN_RAILWAYS_API_KEY;
  const prevHost = process.env.INDIAN_RAILWAYS_API_HOST;
  const prevLiveUrl = process.env.INDIAN_RAILWAYS_LIVE_URL;
  const prevPnrUrl = process.env.INDIAN_RAILWAYS_PNR_URL;

  process.env.INDIAN_RAILWAYS_API_KEY = "INDIAN_RAILWAYS_API_KEY";
  process.env.INDIAN_RAILWAYS_API_HOST = "INDIAN_RAILWAYS_API_HOST";
  process.env.INDIAN_RAILWAYS_LIVE_URL = "INDIAN_RAILWAYS_LIVE_URL";
  process.env.INDIAN_RAILWAYS_PNR_URL = "INDIAN_RAILWAYS_PNR_URL";

  let fetchCalled = false;
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error("Should not fetch when credentials are placeholders");
  }) as typeof fetch;

  try {
    const pnrRes = await checkPartnerPnrStatus("2468135790");
    assert.equal(pnrRes.success, false);
    assert.equal(pnrRes.status, "PLACEHOLDER_VALUE");
    assert.equal(pnrRes.dataFreshness, "PLACEHOLDER_VALUE");
    assert.equal(pnrRes.livePnrAvailable, false);
    assert.ok(Array.isArray(pnrRes.placeholderVars) && pnrRes.placeholderVars.includes("INDIAN_RAILWAYS_API_KEY"));
    assert.ok(pnrRes.placeholderVars.includes("INDIAN_RAILWAYS_PNR_URL"));
    assert.equal(fetchCalled, false);

    const journey = await getAuthoritativeTrainJourney("12002", new Date("2026-11-23T04:50:00Z"));
    assert.ok(journey);
    assert.equal(journey?.dataFreshness, "CALCULATED_ESTIMATE");
    assert.equal(journey?.liveTrackingAvailable, false);
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = origFetch;
    if (prevKey === undefined) delete process.env.INDIAN_RAILWAYS_API_KEY;
    else process.env.INDIAN_RAILWAYS_API_KEY = prevKey;
    if (prevHost === undefined) delete process.env.INDIAN_RAILWAYS_API_HOST;
    else process.env.INDIAN_RAILWAYS_API_HOST = prevHost;
    if (prevLiveUrl === undefined) delete process.env.INDIAN_RAILWAYS_LIVE_URL;
    else process.env.INDIAN_RAILWAYS_LIVE_URL = prevLiveUrl;
    if (prevPnrUrl === undefined) delete process.env.INDIAN_RAILWAYS_PNR_URL;
    else process.env.INDIAN_RAILWAYS_PNR_URL = prevPnrUrl;
  }
});

test("buildOfficialRailPortals links NTES, IRCTC, RailYatri, ConfirmTkt, and ixigo for train and PNR queries", () => {
  const trainPortals = buildOfficialRailPortals("12302");
  assert.ok(trainPortals.some((p) => p.url.includes("enquiry.indianrail.gov.in")));
  assert.ok(trainPortals.some((p) => p.url.includes("irctc.co.in")));
  assert.ok(trainPortals.some((p) => p.url.includes("railyatri.in/live-train-status/12302")));

  const pnrPortals = buildOfficialRailPortals(undefined, "2468135790");
  assert.ok(pnrPortals.some((p) => p.url.includes("indianrail.gov.in/enquiry/PNR")));
  assert.ok(pnrPortals.some((p) => p.url.includes("railyatri.in/pnr-status/2468135790")));
});

test("parseGroundedTrainRecord validates South Asia coordinates, monotonic distances, and rejects found=false", () => {
  assert.equal(parseGroundedTrainRecord('{"found": false}', "99999"), null);

  const parsed = parseGroundedTrainRecord(
    JSON.stringify({
      found: true,
      trainNumber: "12302",
      trainName: "Howrah Rajdhani Express",
      trainType: "Rajdhani",
      totalDistanceKm: 1447,
      source: { code: "NDLS", name: "New Delhi" },
      destination: { code: "HWH", name: "Howrah Junction" },
      stations: [
        { code: "NDLS", name: "New Delhi", distanceKm: 0, scheduledArr: "16:50", scheduledDep: "16:50", lat: 28.6429, lng: 77.2195 },
        { code: "CNB", name: "Kanpur Central", distanceKm: 440, scheduledArr: "21:30", scheduledDep: "21:35", lat: 26.4539, lng: 80.3512 },
        { code: "HWH", name: "Howrah Junction", distanceKm: 1447, scheduledArr: "09:55", scheduledDep: "09:55", lat: 22.5839, lng: 88.3426 },
        { code: "BAD", name: "Invalid Outside India", distanceKm: 2000, scheduledArr: "12:00", scheduledDep: "12:00", lat: 51.5, lng: -0.1 },
      ],
      currentStatusSummary: "Running between New Delhi and Kanpur.",
      reportedDelayMinutes: 4,
      reportedStation: "Kanpur Central",
    }),
    "12302"
  );

  assert.ok(parsed);
  assert.equal(parsed?.record.trainNumber, "12302");
  assert.equal(parsed?.record.stations.length, 3);
  assert.equal(parsed?.reportedDelayMinutes, 4);
  assert.equal(parsed?.reportedStation, "Kanpur Central");
});

test("getAuthoritativeTrainJourney resolves non-corridor Indian train via webLookupFn as LIVE_GROUNDED", async () => {
  const prevKey = process.env.INDIAN_RAILWAYS_API_KEY;
  const prevLiveUrl = process.env.INDIAN_RAILWAYS_LIVE_URL;
  delete process.env.INDIAN_RAILWAYS_API_KEY;
  delete process.env.INDIAN_RAILWAYS_LIVE_URL;

  try {
    const journey = await getAuthoritativeTrainJourney("12302", new Date("2026-11-23T16:30:00Z"), {
      webLookupFn: async () => ({
        structuredJsonText: JSON.stringify({
          found: true,
          trainNumber: "12302",
          trainName: "Howrah Rajdhani Express",
          trainType: "Rajdhani",
          totalDistanceKm: 1447,
          stations: [
            { code: "NDLS", name: "New Delhi", distanceKm: 0, scheduledArr: "16:50", scheduledDep: "16:50", lat: 28.6429, lng: 77.2195 },
            { code: "CNB", name: "Kanpur Central", distanceKm: 440, scheduledArr: "21:30", scheduledDep: "21:35", lat: 26.4539, lng: 80.3512 },
            { code: "HWH", name: "Howrah Junction", distanceKm: 1447, scheduledArr: "09:55", scheduledDep: "09:55", lat: 22.5839, lng: 88.3426 },
          ],
        }),
        runningSummary: "Verified via NTES & RailYatri running feed.",
        sources: [{ title: "NTES Official", uri: "https://enquiry.indianrail.gov.in/mntes/" }],
      }),
    });

    assert.ok(journey);
    assert.equal(journey?.trainNumber, "12302");
    assert.equal(journey?.dataFreshness, "LIVE_GROUNDED");
    assert.equal(journey?.webRunningSummary, "Verified via NTES & RailYatri running feed.");
    assert.ok(Array.isArray(journey?.officialPortals) && journey!.officialPortals!.length >= 4);
  } finally {
    if (prevKey === undefined) delete process.env.INDIAN_RAILWAYS_API_KEY;
    else process.env.INDIAN_RAILWAYS_API_KEY = prevKey;
    if (prevLiveUrl === undefined) delete process.env.INDIAN_RAILWAYS_LIVE_URL;
    else process.env.INDIAN_RAILWAYS_LIVE_URL = prevLiveUrl;
  }
});

test("parseGroundedTrainRecordFlexible + finalizeTrainRecordWithGeocoding resolves missing station coordinates via geocodeStationFn", async () => {
  assert.equal(deriveStationCode("Kolhapur CSMT Junction", 0), "KOLH");
  assert.equal(deriveStationCode("New Delhi", 0), "ND");
  assert.equal(parseGroundedTrainRecordFlexible('{"found": false}', "00000"), null);

  const flex = parseGroundedTrainRecordFlexible(
    JSON.stringify({
      found: true,
      trainNumber: "20674",
      trainName: "Pune - Kolhapur Vande Bharat Express",
      trainType: "Vande Bharat",
      totalDistanceKm: 326,
      stations: [
        { name: "Pune Junction", distanceKm: 0, scheduledArr: "14:15", scheduledDep: "14:15", lat: null, lng: null },
        { code: "STR", name: "Satara", distanceKm: 145, scheduledArr: "16:05", scheduledDep: "16:07", lat: null, lng: null },
        { code: "KOP", name: "Kolhapur", distanceKm: 326, scheduledArr: "19:25", scheduledDep: "19:25", lat: null, lng: null },
      ],
      currentStatusSummary: "Grounded from NTES and Wikipedia Vande Bharat schedule.",
    }),
    "20674"
  );

  assert.ok(flex);
  assert.equal(flex?.stations[0].code, "PUNE");

  const mockCoords: Record<string, { lat: number; lng: number }> = {
    "Pune Junction": { lat: 18.5289, lng: 73.8744 },
    Satara: { lat: 17.6805, lng: 74.0183 },
    Kolhapur: { lat: 16.705, lng: 74.2433 },
  };

  const finalized = await finalizeTrainRecordWithGeocoding(
    flex!,
    async (name) => mockCoords[name] || null
  );
  assert.ok(finalized);
  assert.equal(finalized?.stations.length, 3);
  assert.equal(finalized?.stations[0].lat, 18.5289);
  assert.equal(finalized?.stations[2].code, "KOP");

  const prevKey = process.env.INDIAN_RAILWAYS_API_KEY;
  const prevLiveUrl = process.env.INDIAN_RAILWAYS_LIVE_URL;
  delete process.env.INDIAN_RAILWAYS_API_KEY;
  delete process.env.INDIAN_RAILWAYS_LIVE_URL;
  try {
    const journey = await getAuthoritativeTrainJourney("20674", new Date("2026-11-23T10:30:00Z"), {
      webLookupFn: async () => ({
        structuredJsonText: JSON.stringify({
          found: true,
          trainNumber: "20674",
          trainName: "Pune - Kolhapur Vande Bharat Express",
          trainType: "Vande Bharat",
          stations: [
            { code: "PUNE", name: "Pune Junction", distanceKm: 0, scheduledArr: "14:15", scheduledDep: "14:15", lat: null, lng: null },
            { code: "KOP", name: "Kolhapur", distanceKm: 326, scheduledArr: "19:25", scheduledDep: "19:25", lat: null, lng: null },
          ],
        }),
        sources: [{ title: "Wikipedia", uri: "https://en.wikipedia.org/wiki/Pune%E2%80%93Kolhapur_Vande_Bharat_Express" }],
      }),
      geocodeStationFn: async (name) => mockCoords[name] || null,
    });
    assert.ok(journey);
    assert.equal(journey?.trainNumber, "20674");
    assert.equal(journey?.dataFreshness, "LIVE_GROUNDED");
  } finally {
    if (prevKey === undefined) delete process.env.INDIAN_RAILWAYS_API_KEY;
    else process.env.INDIAN_RAILWAYS_API_KEY = prevKey;
    if (prevLiveUrl === undefined) delete process.env.INDIAN_RAILWAYS_LIVE_URL;
    else process.env.INDIAN_RAILWAYS_LIVE_URL = prevLiveUrl;
  }
});



