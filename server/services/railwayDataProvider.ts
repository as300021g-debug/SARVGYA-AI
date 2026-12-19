// ============================================================================
// SARVAGYA AI — INDIAN RAILWAYS TIMETABLE SCHEDULE CORRIDOR ENGINE
// Authoritative station-by-station schedules & exact Asia/Kolkata IST progress
// Supports daytime & overnight runs + missing "12952" NDLS-MMCT Rajdhani
// ============================================================================

import {
  TrainJourneyData,
  TrainStation,
  TrainRunningStatus,
  PnrStatusResult,
} from "../../src/components/visual/types.ts";
import { globalConnectivityEngine } from "./globalConnectivityEngine.ts";
import { evaluateEnvVariable } from "./envConfigRegistry.ts";
import { validateHttpsUrl } from "../../src/lib/envConfigUtils.ts";

export interface TrainDatabaseRecord {
  trainNumber: string;
  trainName: string;
  trainType: "Vande Bharat" | "Rajdhani" | "Shatabdi" | "Duronto" | "Superfast" | "Mail/Express";
  source: { code: string; name: string };
  destination: { code: string; name: string };
  totalDistanceKm: number;
  stations: Array<{
    code: string;
    name: string;
    distanceKm: number;
    scheduledArr: string;
    scheduledDep: string;
    platform: string;
    haltMin: number;
    lat: number;
    lng: number;
  }>;
}

// Canonical database of premier Indian Railways corridors
export const PREMIER_TRAINS_CORRIDOR: Record<string, TrainDatabaseRecord> = {
  "12002": {
    trainNumber: "12002",
    trainName: "New Delhi - Rani Kamlapati (Bhopal) Shatabdi Express",
    trainType: "Shatabdi",
    source: { code: "NDLS", name: "New Delhi" },
    destination: { code: "RKMP", name: "Rani Kamlapati (Bhopal)" },
    totalDistanceKm: 708,
    stations: [
      { code: "NDLS", name: "New Delhi", distanceKm: 0, scheduledArr: "06:00", scheduledDep: "06:00", platform: "1", haltMin: 0, lat: 28.6429, lng: 77.2195 },
      { code: "MTJ", name: "Mathura Junction", distanceKm: 141, scheduledArr: "07:19", scheduledDep: "07:20", platform: "1", haltMin: 1, lat: 27.4924, lng: 77.6737 },
      { code: "AGC", name: "Agra Cantt", distanceKm: 195, scheduledArr: "07:50", scheduledDep: "07:55", platform: "1", haltMin: 5, lat: 27.1592, lng: 78.0071 },
      { code: "DHO", name: "Dholpur Junction", distanceKm: 248, scheduledArr: "08:39", scheduledDep: "08:40", platform: "2", haltMin: 1, lat: 26.7028, lng: 77.8964 },
      { code: "MRA", name: "Morena", distanceKm: 275, scheduledArr: "08:57", scheduledDep: "08:58", platform: "1", haltMin: 1, lat: 26.4947, lng: 77.9942 },
      { code: "GWL", name: "Gwalior Junction", distanceKm: 313, scheduledArr: "09:23", scheduledDep: "09:28", platform: "1", haltMin: 5, lat: 26.2183, lng: 78.1828 },
      { code: "VGLJ", name: "VGL Jhansi Junction", distanceKm: 411, scheduledArr: "10:45", scheduledDep: "10:50", platform: "1", haltMin: 5, lat: 25.4484, lng: 78.5685 },
      { code: "LAR", name: "Lalitpur Junction", distanceKm: 501, scheduledArr: "11:42", scheduledDep: "11:43", platform: "2", haltMin: 1, lat: 24.6897, lng: 78.4116 },
      { code: "BINA", name: "Bina Junction", distanceKm: 564, scheduledArr: "12:40", scheduledDep: "12:42", platform: "3", haltMin: 2, lat: 24.1782, lng: 78.1884 },
      { code: "BPL", name: "Bhopal Junction", distanceKm: 702, scheduledArr: "14:12", scheduledDep: "14:15", platform: "1", haltMin: 3, lat: 23.2599, lng: 77.4126 },
      { code: "RKMP", name: "Rani Kamlapati", distanceKm: 708, scheduledArr: "14:40", scheduledDep: "14:40", platform: "1", haltMin: 0, lat: 23.2045, lng: 77.4363 },
    ],
  },
  "22436": {
    trainNumber: "22436",
    trainName: "New Delhi - Varanasi Vande Bharat Express",
    trainType: "Vande Bharat",
    source: { code: "NDLS", name: "New Delhi" },
    destination: { code: "BSB", name: "Varanasi Junction" },
    totalDistanceKm: 759,
    stations: [
      { code: "NDLS", name: "New Delhi", distanceKm: 0, scheduledArr: "06:00", scheduledDep: "06:00", platform: "16", haltMin: 0, lat: 28.6429, lng: 77.2195 },
      { code: "CNB", name: "Kanpur Central", distanceKm: 440, scheduledArr: "10:08", scheduledDep: "10:10", platform: "5", haltMin: 2, lat: 26.4547, lng: 80.3507 },
      { code: "PRYJ", name: "Prayagraj Junction", distanceKm: 635, scheduledArr: "12:08", scheduledDep: "12:10", platform: "6", haltMin: 2, lat: 25.4437, lng: 81.8295 },
      { code: "BSB", name: "Varanasi Junction", distanceKm: 759, scheduledArr: "14:00", scheduledDep: "14:00", platform: "1", haltMin: 0, lat: 25.3284, lng: 82.9868 },
    ],
  },
  "12951": {
    trainNumber: "12951",
    trainName: "Mumbai Central - New Delhi Tejas Rajdhani Express",
    trainType: "Rajdhani",
    source: { code: "MMCT", name: "Mumbai Central" },
    destination: { code: "NDLS", name: "New Delhi" },
    totalDistanceKm: 1386,
    stations: [
      { code: "MMCT", name: "Mumbai Central", distanceKm: 0, scheduledArr: "17:00", scheduledDep: "17:00", platform: "1", haltMin: 0, lat: 18.9696, lng: 72.8193 },
      { code: "BVI", name: "Borivali", distanceKm: 30, scheduledArr: "17:22", scheduledDep: "17:24", platform: "6", haltMin: 2, lat: 19.2294, lng: 72.8576 },
      { code: "ST", name: "Surat", distanceKm: 263, scheduledArr: "19:43", scheduledDep: "19:48", platform: "1", haltMin: 5, lat: 21.2049, lng: 72.8406 },
      { code: "BRC", name: "Vadodara Junction", distanceKm: 393, scheduledArr: "21:06", scheduledDep: "21:16", platform: "2", haltMin: 10, lat: 22.3107, lng: 73.1812 },
      { code: "RTM", name: "Ratlam Junction", distanceKm: 653, scheduledArr: "00:25", scheduledDep: "00:28", platform: "5", haltMin: 3, lat: 23.3441, lng: 75.0416 },
      { code: "KOTA", name: "Kota Junction", distanceKm: 920, scheduledArr: "03:15", scheduledDep: "03:20", platform: "1", haltMin: 5, lat: 25.2138, lng: 75.8648 },
      { code: "NDLS", name: "New Delhi", distanceKm: 1386, scheduledArr: "08:32", scheduledDep: "08:32", platform: "2", haltMin: 0, lat: 28.6429, lng: 77.2195 },
    ],
  },
  "12952": {
    trainNumber: "12952",
    trainName: "New Delhi - Mumbai Central Tejas Rajdhani Express",
    trainType: "Rajdhani",
    source: { code: "NDLS", name: "New Delhi" },
    destination: { code: "MMCT", name: "Mumbai Central" },
    totalDistanceKm: 1386,
    stations: [
      { code: "NDLS", name: "New Delhi", distanceKm: 0, scheduledArr: "16:55", scheduledDep: "16:55", platform: "3", haltMin: 0, lat: 28.6429, lng: 77.2195 },
      { code: "KOTA", name: "Kota Junction", distanceKm: 465, scheduledArr: "21:30", scheduledDep: "21:40", platform: "1", haltMin: 10, lat: 25.2138, lng: 75.8648 },
      { code: "RTM", name: "Ratlam Junction", distanceKm: 732, scheduledArr: "00:25", scheduledDep: "00:28", platform: "4", haltMin: 3, lat: 23.3441, lng: 75.0416 },
      { code: "BRC", name: "Vadodara Junction", distanceKm: 993, scheduledArr: "03:40", scheduledDep: "03:50", platform: "2", haltMin: 10, lat: 22.3107, lng: 73.1812 },
      { code: "ST", name: "Surat", distanceKm: 1123, scheduledArr: "05:13", scheduledDep: "05:18", platform: "1", haltMin: 5, lat: 21.2049, lng: 72.8406 },
      { code: "BVI", name: "Borivali", distanceKm: 1356, scheduledArr: "07:53", scheduledDep: "07:55", platform: "6", haltMin: 2, lat: 19.2294, lng: 72.8576 },
      { code: "MMCT", name: "Mumbai Central", distanceKm: 1386, scheduledArr: "08:35", scheduledDep: "08:35", platform: "1", haltMin: 0, lat: 18.9696, lng: 72.8193 },
    ],
  },
  "12301": {
    trainNumber: "12301",
    trainName: "Howrah - New Delhi Rajdhani Express (via Gaya)",
    trainType: "Rajdhani",
    source: { code: "HWH", name: "Howrah Junction" },
    destination: { code: "NDLS", name: "New Delhi" },
    totalDistanceKm: 1451,
    stations: [
      { code: "HWH", name: "Howrah Junction", distanceKm: 0, scheduledArr: "16:50", scheduledDep: "16:50", platform: "9", haltMin: 0, lat: 22.5855, lng: 88.3426 },
      { code: "ASN", name: "Asansol Junction", distanceKm: 200, scheduledArr: "18:57", scheduledDep: "19:00", platform: "4", haltMin: 3, lat: 23.6841, lng: 86.9649 },
      { code: "DHN", name: "Dhanbad Junction", distanceKm: 259, scheduledArr: "19:50", scheduledDep: "19:55", platform: "3", haltMin: 5, lat: 23.7917, lng: 86.4304 },
      { code: "PNME", name: "Parasnath", distanceKm: 306, scheduledArr: "20:30", scheduledDep: "20:32", platform: "3", haltMin: 2, lat: 23.9575, lng: 86.0772 },
      { code: "GAYA", name: "Gaya Junction", distanceKm: 459, scheduledArr: "22:19", scheduledDep: "22:22", platform: "1", haltMin: 3, lat: 24.8016, lng: 84.9994 },
      { code: "DDU", name: "Pt. Deen Dayal Upadhyaya", distanceKm: 664, scheduledArr: "00:45", scheduledDep: "00:55", platform: "7", haltMin: 10, lat: 25.2818, lng: 83.1189 },
      { code: "PRYJ", name: "Prayagraj Junction", distanceKm: 816, scheduledArr: "02:33", scheduledDep: "02:35", platform: "1", haltMin: 2, lat: 25.4437, lng: 81.8295 },
      { code: "CNB", name: "Kanpur Central", distanceKm: 1011, scheduledArr: "04:40", scheduledDep: "04:45", platform: "1", haltMin: 5, lat: 26.4547, lng: 80.3507 },
      { code: "NDLS", name: "New Delhi", distanceKm: 1451, scheduledArr: "10:05", scheduledDep: "10:05", platform: "6", haltMin: 0, lat: 28.6429, lng: 77.2195 },
    ],
  },
  "12004": {
    trainNumber: "12004",
    trainName: "New Delhi - Lucknow Swarna Shatabdi Express",
    trainType: "Shatabdi",
    source: { code: "NDLS", name: "New Delhi" },
    destination: { code: "LJN", name: "Lucknow Junction" },
    totalDistanceKm: 512,
    stations: [
      { code: "NDLS", name: "New Delhi", distanceKm: 0, scheduledArr: "06:10", scheduledDep: "06:10", platform: "2", haltMin: 0, lat: 28.6429, lng: 77.2195 },
      { code: "GZB", name: "Ghaziabad Junction", distanceKm: 25, scheduledArr: "06:48", scheduledDep: "06:50", platform: "2", haltMin: 2, lat: 28.6678, lng: 77.4326 },
      { code: "ALJN", name: "Aligarh Junction", distanceKm: 131, scheduledArr: "07:49", scheduledDep: "07:50", platform: "3", haltMin: 1, lat: 27.8974, lng: 78.0777 },
      { code: "TDL", name: "Tundla Junction", distanceKm: 209, scheduledArr: "08:43", scheduledDep: "08:45", platform: "5", haltMin: 2, lat: 27.2066, lng: 78.2393 },
      { code: "ETW", name: "Etawah Junction", distanceKm: 301, scheduledArr: "09:40", scheduledDep: "09:42", platform: "3", haltMin: 2, lat: 26.7824, lng: 79.0277 },
      { code: "CNB", name: "Kanpur Central", distanceKm: 440, scheduledArr: "11:20", scheduledDep: "11:25", platform: "5", haltMin: 5, lat: 26.4547, lng: 80.3507 },
      { code: "LJN", name: "Lucknow Junction", distanceKm: 512, scheduledArr: "12:55", scheduledDep: "12:55", platform: "6", haltMin: 0, lat: 26.8322, lng: 80.9221 },
    ],
  },
  "12050": {
    trainNumber: "12050",
    trainName: "Hazrat Nizamuddin - VGL Jhansi Gatimaan Express",
    trainType: "Shatabdi",
    source: { code: "NZM", name: "Hazrat Nizamuddin" },
    destination: { code: "VGLJ", name: "VGL Jhansi Junction" },
    totalDistanceKm: 403,
    stations: [
      { code: "NZM", name: "Hazrat Nizamuddin", distanceKm: 0, scheduledArr: "08:10", scheduledDep: "08:10", platform: "2", haltMin: 0, lat: 28.5877, lng: 77.2508 },
      { code: "AGC", name: "Agra Cantt", distanceKm: 188, scheduledArr: "09:50", scheduledDep: "09:55", platform: "1", haltMin: 5, lat: 27.1592, lng: 78.0071 },
      { code: "GWL", name: "Gwalior Junction", distanceKm: 306, scheduledArr: "11:07", scheduledDep: "11:09", platform: "1", haltMin: 2, lat: 26.2183, lng: 78.1828 },
      { code: "VGLJ", name: "VGL Jhansi Junction", distanceKm: 403, scheduledArr: "12:35", scheduledDep: "12:35", platform: "1", haltMin: 0, lat: 25.4484, lng: 78.5685 },
    ],
  },
  "12622": {
    trainNumber: "12622",
    trainName: "New Delhi - MGR Chennai Central Tamil Nadu Express",
    trainType: "Superfast",
    source: { code: "NDLS", name: "New Delhi" },
    destination: { code: "MAS", name: "MGR Chennai Central" },
    totalDistanceKm: 2182,
    stations: [
      { code: "NDLS", name: "New Delhi", distanceKm: 0, scheduledArr: "21:05", scheduledDep: "21:05", platform: "7", haltMin: 0, lat: 28.6429, lng: 77.2195 },
      { code: "AGC", name: "Agra Cantt", distanceKm: 195, scheduledArr: "23:25", scheduledDep: "23:30", platform: "1", haltMin: 5, lat: 27.1592, lng: 78.0071 },
      { code: "VGLJ", name: "VGL Jhansi Junction", distanceKm: 411, scheduledArr: "02:30", scheduledDep: "02:38", platform: "1", haltMin: 8, lat: 25.4484, lng: 78.5685 },
      { code: "BPL", name: "Bhopal Junction", distanceKm: 702, scheduledArr: "06:35", scheduledDep: "06:45", platform: "1", haltMin: 10, lat: 23.2599, lng: 77.4126 },
      { code: "NGP", name: "Nagpur Junction", distanceKm: 1091, scheduledArr: "12:25", scheduledDep: "12:30", platform: "1", haltMin: 5, lat: 21.1528, lng: 79.0886 },
      { code: "BZA", name: "Vijayawada Junction", distanceKm: 1752, scheduledArr: "23:25", scheduledDep: "23:35", platform: "6", haltMin: 10, lat: 16.5186, lng: 80.6197 },
      { code: "MAS", name: "MGR Chennai Central", distanceKm: 2182, scheduledArr: "06:15", scheduledDep: "06:15", platform: "4", haltMin: 0, lat: 13.0827, lng: 80.275 },
    ],
  },
  "12904": {
    trainNumber: "12904",
    trainName: "Amritsar - Mumbai Central Golden Temple Mail",
    trainType: "Superfast",
    source: { code: "ASR", name: "Amritsar Junction" },
    destination: { code: "MMCT", name: "Mumbai Central" },
    totalDistanceKm: 1893,
    stations: [
      { code: "ASR", name: "Amritsar Junction", distanceKm: 0, scheduledArr: "18:55", scheduledDep: "18:55", platform: "2", haltMin: 0, lat: 31.6331, lng: 74.8673 },
      { code: "LDH", name: "Ludhiana Junction", distanceKm: 136, scheduledArr: "21:10", scheduledDep: "21:20", platform: "1", haltMin: 10, lat: 30.912, lng: 75.8477 },
      { code: "NZM", name: "Hazrat Nizamuddin", distanceKm: 507, scheduledArr: "03:45", scheduledDep: "04:00", platform: "3", haltMin: 15, lat: 28.5877, lng: 77.2508 },
      { code: "KOTA", name: "Kota Junction", distanceKm: 965, scheduledArr: "10:15", scheduledDep: "10:25", platform: "1", haltMin: 10, lat: 25.2138, lng: 75.8648 },
      { code: "BRC", name: "Vadodara Junction", distanceKm: 1493, scheduledArr: "17:58", scheduledDep: "18:08", platform: "2", haltMin: 10, lat: 22.3107, lng: 73.1812 },
      { code: "ST", name: "Surat", distanceKm: 1623, scheduledArr: "19:45", scheduledDep: "19:50", platform: "1", haltMin: 5, lat: 21.2049, lng: 72.8406 },
      { code: "MMCT", name: "Mumbai Central", distanceKm: 1893, scheduledArr: "23:35", scheduledDep: "23:35", platform: "4", haltMin: 0, lat: 18.9696, lng: 72.8193 },
    ],
  },
  "20608": {
    trainNumber: "20608",
    trainName: "Mysuru - MGR Chennai Central Vande Bharat Express",
    trainType: "Vande Bharat",
    source: { code: "MYS", name: "Mysuru Junction" },
    destination: { code: "MAS", name: "MGR Chennai Central" },
    totalDistanceKm: 497,
    stations: [
      { code: "MYS", name: "Mysuru Junction", distanceKm: 0, scheduledArr: "06:00", scheduledDep: "06:00", platform: "1", haltMin: 0, lat: 12.3156, lng: 76.6458 },
      { code: "SBC", name: "KSR Bengaluru", distanceKm: 138, scheduledArr: "07:45", scheduledDep: "07:50", platform: "7", haltMin: 5, lat: 12.9781, lng: 77.5699 },
      { code: "KPD", name: "Katpadi Junction", distanceKm: 367, scheduledArr: "10:33", scheduledDep: "10:35", platform: "1", haltMin: 2, lat: 12.9718, lng: 79.1384 },
      { code: "MAS", name: "MGR Chennai Central", distanceKm: 497, scheduledArr: "12:20", scheduledDep: "12:20", platform: "1", haltMin: 0, lat: 13.0827, lng: 80.275 },
    ],
  },
};

export function listCorridorTrains(): Array<{
  trainNumber: string;
  trainName: string;
  trainType: TrainDatabaseRecord["trainType"];
  source: { code: string; name: string };
  destination: { code: string; name: string };
  totalDistanceKm: number;
}> {
  return Object.values(PREMIER_TRAINS_CORRIDOR).map((t) => ({
    trainNumber: t.trainNumber,
    trainName: t.trainName,
    trainType: t.trainType,
    source: t.source,
    destination: t.destination,
    totalDistanceKm: t.totalDistanceKm,
  }));
}

function parseHmToMins(hm: string): number {
  const [hStr, mStr] = hm.split(":");
  const h = Number.parseInt(hStr, 10) || 0;
  const m = Number.parseInt(mStr, 10) || 0;
  return h * 60 + m;
}

/**
 * Computes exact Asia/Kolkata IST minute-of-day [0..1439] without DST skew.
 */
export function getIstMinutesOfDay(date: Date = new Date()): number {
  const istMs = date.getTime() + 330 * 60_000;
  const istDate = new Date(istMs);
  return istDate.getUTCHours() * 60 + istDate.getUTCMinutes();
}

/**
 * Calculates monotonic cumulative timeline minutes from departure for all stops,
 * cleanly handling overnight transitions across midnight.
 */
export function computeTrainTimeline(
  stations: TrainDatabaseRecord["stations"]
): Array<{ arrOffset: number; depOffset: number }> {
  const timeline: Array<{ arrOffset: number; depOffset: number }> = [];
  let dayRollover = 0;
  let lastMin = parseHmToMins(stations[0].scheduledDep);

  for (let i = 0; i < stations.length; i++) {
    const arrMin = parseHmToMins(stations[i].scheduledArr);
    if (i > 0 && arrMin + dayRollover < lastMin) {
      dayRollover += 1440;
    }
    const arrOffset = arrMin + dayRollover;
    lastMin = arrOffset;

    const depMin = parseHmToMins(stations[i].scheduledDep);
    if (depMin + dayRollover < lastMin) {
      dayRollover += 1440;
    }
    const depOffset = depMin + dayRollover;
    lastMin = depOffset;

    timeline.push({ arrOffset, depOffset });
  }
  return timeline;
}

/**
 * Builds authoritative direct verification portals for NTES, IRCTC, RailYatri, ConfirmTkt, and ixigo.
 */
export function buildOfficialRailPortals(
  trainQuery?: string,
  pnr?: string
): Array<{ name: string; url: string; purpose: string }> {
  const raw = String(trainQuery || "").trim();
  const digitsMatch = raw.match(/\b(\d{5})\b/);
  const trainNum = digitsMatch ? digitsMatch[1] : /^\d{5}$/.test(raw) ? raw : "";
  const cleanPnr = String(pnr || "").replace(/\D/g, "");

  const portals: Array<{ name: string; url: string; purpose: string }> = [
    {
      name: "Official NTES (enquiry.indianrail.gov.in)",
      url: "https://enquiry.indianrail.gov.in/mntes/",
      purpose: "Official Indian Railways National Train Enquiry System live running & spot status",
    },
    {
      name: "IRCTC Official Portal",
      url: "https://www.irctc.co.in/",
      purpose: "Official IRCTC train reservation, charts & schedule lookup",
    },
  ];

  if (cleanPnr && /^\d{10}$/.test(cleanPnr)) {
    portals.push(
      {
        name: "Official Indian Railways PNR Enquiry",
        url: "https://www.indianrail.gov.in/enquiry/PNR/PnrEnquiry.html",
        purpose: `Official CRIS/IRCTC live PNR verification portal (${cleanPnr})`,
      },
      {
        name: "ConfirmTkt PNR Status",
        url: `https://www.confirmtkt.com/pnr-status`,
        purpose: "Web PNR status & prediction portal",
      },
      {
        name: "RailYatri PNR Status",
        url: `https://www.railyatri.in/pnr-status/${cleanPnr}`,
        purpose: "Live web PNR verification",
      }
    );
  } else {
    portals.push(
      {
        name: "RailYatri Live Status",
        url: trainNum
          ? `https://www.railyatri.in/live-train-status/${trainNum}`
          : "https://www.railyatri.in/live-train-status",
        purpose: trainNum ? `Crowdsourced GPS & delay history for ${trainNum}` : "Live Indian train tracker",
      },
      {
        name: "ConfirmTkt Running Status",
        url: trainNum
          ? `https://www.confirmtkt.com/train-running-status/${trainNum}`
          : "https://www.confirmtkt.com/train-running-status",
        purpose: trainNum ? `Live station status for train ${trainNum}` : "Train running status",
      },
      {
        name: "ixigo Trains Status",
        url: trainNum
          ? `https://www.ixigo.com/trains/${trainNum}-running-status`
          : "https://www.ixigo.com/trains",
        purpose: trainNum ? `Schedule & platform lookup for ${trainNum}` : "Indian Railways schedule & tracker",
      }
    );
  }

  return portals;
}

function normalizeHmString(raw: unknown, fallback = "06:00"): string {
  const s = String(raw || "").trim();
  const match = s.match(/(\d{1,2}):(\d{2})/);
  if (!match) return fallback;
  const hh = Math.min(23, Math.max(0, Number.parseInt(match[1], 10)));
  const mm = Math.min(59, Math.max(0, Number.parseInt(match[2], 10)));
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export interface GroundedTrainWebPayload {
  structuredJsonText?: string;
  runningSummary?: string;
  reportedDelayMinutes?: number | null;
  reportedStation?: string;
  headlines?: string[];
  sources?: Array<{ title: string; uri: string }>;
}

export type TrainWebGroundingCallback = (
  trainQuery: string,
  knownRecord: TrainJourneyData | null
) => Promise<GroundedTrainWebPayload | null>;

export type StationGeocodeCallback = (
  stationName: string,
  stationCode?: string
) => Promise<{ lat: number; lng: number } | null>;

export interface FlexibleParsedTrainResult {
  trainNumber: string;
  trainName: string;
  trainType: TrainDatabaseRecord["trainType"];
  source: { code: string; name: string };
  destination: { code: string; name: string };
  totalDistanceKm: number;
  stations: Array<{
    code: string;
    name: string;
    distanceKm: number;
    scheduledArr: string;
    scheduledDep: string;
    platform: string;
    haltMin: number;
    lat: number | null;
    lng: number | null;
  }>;
  runningSummary?: string;
  reportedDelayMinutes?: number | null;
  reportedStation?: string;
}

export function deriveStationCode(name: string, index: number): string {
  const cleaned = String(name || "")
    .replace(/\b(junction|jn|central|terminus|cantt|csmt|railways?|station)\b/gi, " ")
    .replace(/[^A-Za-z0-9\s]/g, " ")
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .map((w) => w[0])
      .join("")
      .toUpperCase()
      .slice(0, 5);
  }
  const single = (words[0] || `STN${index + 1}`).toUpperCase().replace(/[^A-Z0-9]/g, "");
  return single.slice(0, 4) || `S${index + 1}`;
}

export function parseGroundedTrainRecordFlexible(
  rawText: string,
  fallbackQuery: string
): FlexibleParsedTrainResult | null {
  const cleaned = String(rawText || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
  if (!cleaned) return null;

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  let parsed: any;
  try {
    parsed = JSON.parse(jsonMatch[0]);
  } catch {
    return null;
  }

  if (!parsed || parsed.found === false) return null;

  const trainName = String(parsed.trainName || "").trim();
  const numMatch =
    String(parsed.trainNumber || "").match(/\b(\d{4,5})\b/) ||
    String(trainName || "").match(/\b(\d{5})\b/) ||
    String(fallbackQuery || "").match(/\b(\d{4,5})\b/);
  const trainNumber = numMatch ? numMatch[1] : "";
  if (!trainNumber || !trainName) return null;

  const rawStations = Array.isArray(parsed.stations) ? parsed.stations : [];
  if (rawStations.length < 2) return null;

  const normalizedStations: FlexibleParsedTrainResult["stations"] = [];
  let prevDist = -1;
  for (let i = 0; i < rawStations.length; i++) {
    const s = rawStations[i];
    const name = String(s?.name || "").trim();
    if (!name) continue;
    const rawCode = String(s?.code || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 6);
    const code = rawCode || deriveStationCode(name, i);

    const latRaw = s?.lat === null || s?.lat === undefined || s?.lat === "" ? NaN : Number(s.lat);
    const lngRaw = s?.lng === null || s?.lng === undefined || s?.lng === "" ? NaN : Number(s.lng);
    const validCoord =
      Number.isFinite(latRaw) &&
      Number.isFinite(lngRaw) &&
      latRaw >= 6 &&
      latRaw <= 38 &&
      lngRaw >= 67 &&
      lngRaw <= 98;

    const rawDist = Number(s?.distanceKm);
    const dist =
      Number.isFinite(rawDist) && rawDist >= 0
        ? Math.round(rawDist)
        : i === 0
        ? 0
        : Math.max(0, prevDist + 110);
    const monoDist = i === 0 ? Math.max(0, dist) : dist > prevDist ? dist : prevDist + 45;
    prevDist = monoDist;

    const arr = normalizeHmString(s?.scheduledArr || s?.scheduledDep, i === 0 ? "06:00" : "12:00");
    const dep = normalizeHmString(s?.scheduledDep || s?.scheduledArr, arr);
    const haltMin = Number.isFinite(Number(s?.haltMin))
      ? Math.max(0, Math.min(60, Math.round(Number(s.haltMin))))
      : i === 0 || i === rawStations.length - 1
      ? 0
      : 2;
    const platform = String(s?.platform || "1").trim() || "1";

    normalizedStations.push({
      code,
      name,
      distanceKm: monoDist,
      scheduledArr: arr,
      scheduledDep: dep,
      platform,
      haltMin,
      lat: validCoord ? Number(latRaw.toFixed(4)) : null,
      lng: validCoord ? Number(lngRaw.toFixed(4)) : null,
    });
  }

  if (normalizedStations.length < 2) return null;

  const rawType = String(parsed.trainType || "Superfast");
  const normalizedType: TrainDatabaseRecord["trainType"] =
    rawType.includes("Vande")
      ? "Vande Bharat"
      : rawType.includes("Rajdhani")
      ? "Rajdhani"
      : rawType.includes("Shatabdi")
      ? "Shatabdi"
      : rawType.includes("Duronto")
      ? "Duronto"
      : rawType.includes("Superfast")
      ? "Superfast"
      : "Mail/Express";

  const first = normalizedStations[0];
  const last = normalizedStations[normalizedStations.length - 1];
  const rawTotalDist = Number(parsed.totalDistanceKm);
  const totalDistanceKm =
    Number.isFinite(rawTotalDist) && rawTotalDist >= last.distanceKm
      ? Math.round(rawTotalDist)
      : Math.max(10, last.distanceKm);

  const delayRaw = parsed.reportedDelayMinutes;
  const reportedDelayMinutes =
    delayRaw !== null && delayRaw !== undefined && Number.isFinite(Number(delayRaw))
      ? Math.max(0, Math.round(Number(delayRaw)))
      : null;

  return {
    trainNumber,
    trainName,
    trainType: normalizedType,
    source: {
      code: String(parsed.source?.code || first.code).toUpperCase().slice(0, 6) || first.code,
      name: String(parsed.source?.name || first.name),
    },
    destination: {
      code: String(parsed.destination?.code || last.code).toUpperCase().slice(0, 6) || last.code,
      name: String(parsed.destination?.name || last.name),
    },
    totalDistanceKm,
    stations: normalizedStations,
    runningSummary: typeof parsed.currentStatusSummary === "string" ? parsed.currentStatusSummary.trim() : undefined,
    reportedDelayMinutes,
    reportedStation: typeof parsed.reportedStation === "string" ? parsed.reportedStation.trim() : undefined,
  };
}

export async function finalizeTrainRecordWithGeocoding(
  flex: FlexibleParsedTrainResult,
  geocodeStationFn?: StationGeocodeCallback
): Promise<TrainDatabaseRecord | null> {
  const enrichedStations: TrainDatabaseRecord["stations"] = [];

  const resolvedCoords = await Promise.all(
    flex.stations.map(async (st) => {
      if (st.lat !== null && st.lng !== null) {
        return { lat: st.lat, lng: st.lng };
      }
      if (!geocodeStationFn) return null;
      const geo = await geocodeStationFn(st.name, st.code).catch(() => null);
      if (
        geo &&
        Number.isFinite(geo.lat) &&
        Number.isFinite(geo.lng) &&
        geo.lat >= 6 &&
        geo.lat <= 38 &&
        geo.lng >= 67 &&
        geo.lng <= 98
      ) {
        return { lat: Number(geo.lat.toFixed(4)), lng: Number(geo.lng.toFixed(4)) };
      }
      return null;
    })
  );

  const resolvedCount = resolvedCoords.filter(Boolean).length;
  if (resolvedCount < 2) return null;

  // Fill any intermediate station that missed geocoding via distance-proportional linear interpolation
  // between its nearest resolved predecessor and successor stations.
  const filledCoords: Array<{ lat: number; lng: number } | null> = resolvedCoords.map((c) => (c ? { ...c } : null));
  for (let i = 0; i < filledCoords.length; i++) {
    if (filledCoords[i]) continue;
    let prevIdx = i - 1;
    while (prevIdx >= 0 && !filledCoords[prevIdx]) prevIdx--;
    let nextIdx = i + 1;
    while (nextIdx < filledCoords.length && !filledCoords[nextIdx]) nextIdx++;

    if (prevIdx >= 0 && nextIdx < filledCoords.length) {
      const p0 = filledCoords[prevIdx]!;
      const p1 = filledCoords[nextIdx]!;
      const d0 = flex.stations[prevIdx].distanceKm;
      const d1 = flex.stations[nextIdx].distanceKm;
      const span = d1 - d0;
      const ratio = span > 0 ? Math.max(0, Math.min(1, (flex.stations[i].distanceKm - d0) / span)) : (i - prevIdx) / (nextIdx - prevIdx);
      filledCoords[i] = {
        lat: Number((p0.lat + (p1.lat - p0.lat) * ratio).toFixed(4)),
        lng: Number((p0.lng + (p1.lng - p0.lng) * ratio).toFixed(4)),
      };
    }
  }

  for (let i = 0; i < flex.stations.length; i++) {
    const coords = filledCoords[i];
    if (!coords) continue;
    const st = flex.stations[i];
    enrichedStations.push({
      code: st.code,
      name: st.name,
      distanceKm: st.distanceKm,
      scheduledArr: st.scheduledArr,
      scheduledDep: st.scheduledDep,
      platform: st.platform,
      haltMin: st.haltMin,
      lat: coords.lat,
      lng: coords.lng,
    });
  }

  if (enrichedStations.length < 2) return null;

  const first = enrichedStations[0];
  const last = enrichedStations[enrichedStations.length - 1];
  return {
    trainNumber: flex.trainNumber,
    trainName: flex.trainName,
    trainType: flex.trainType,
    source: {
      code: flex.source.code || first.code,
      name: flex.source.name || first.name,
    },
    destination: {
      code: flex.destination.code || last.code,
      name: flex.destination.name || last.name,
    },
    totalDistanceKm: Math.max(flex.totalDistanceKm, last.distanceKm, 10),
    stations: enrichedStations,
  };
}

/**
 * Parses a structured JSON train corridor returned by Google Search Grounding into a validated
 * TrainDatabaseRecord suitable for real-time IST corridor progression & map projection.
 */
export function parseGroundedTrainRecord(
  rawText: string,
  fallbackQuery: string
): {
  record: TrainDatabaseRecord;
  runningSummary?: string;
  reportedDelayMinutes?: number | null;
  reportedStation?: string;
} | null {
  const cleaned = String(rawText || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
  if (!cleaned) return null;

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  let parsed: any;
  try {
    parsed = JSON.parse(jsonMatch[0]);
  } catch {
    return null;
  }

  if (!parsed || parsed.found === false) return null;

  const numMatch =
    String(parsed.trainNumber || fallbackQuery || "").match(/\b(\d{5})\b/) ||
    String(parsed.trainNumber || "").match(/(\d{4,5})/);
  const trainNumber = numMatch ? numMatch[1] : "";
  const trainName = String(parsed.trainName || "").trim();
  if (!trainNumber || !trainName) return null;

  const rawStations = Array.isArray(parsed.stations) ? parsed.stations : [];
  if (rawStations.length < 2) return null;

  const validStations: TrainDatabaseRecord["stations"] = [];
  let prevDist = -1;
  for (let i = 0; i < rawStations.length; i++) {
    const s = rawStations[i];
    const name = String(s?.name || "").trim();
    const code = String(s?.code || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 6);
    const lat = Number(s?.lat);
    const lng = Number(s?.lng);
    if (!name || !code) continue;
    // Strict South Asia / Indian Railways geospatial envelope guard
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 6 || lat > 38 || lng < 67 || lng > 98) {
      continue;
    }

    const rawDist = Number(s?.distanceKm);
    const dist = Number.isFinite(rawDist) && rawDist >= 0 ? Math.round(rawDist) : Math.max(0, prevDist + 120);
    const monoDist = dist >= prevDist ? dist : prevDist + 50;
    prevDist = monoDist;

    const arr = normalizeHmString(s?.scheduledArr || s?.scheduledDep, i === 0 ? "06:00" : "12:00");
    const dep = normalizeHmString(s?.scheduledDep || s?.scheduledArr, arr);
    const haltMin = Number.isFinite(Number(s?.haltMin)) ? Math.max(0, Math.min(60, Math.round(Number(s.haltMin)))) : i === 0 || i === rawStations.length - 1 ? 0 : 2;
    const platform = String(s?.platform || "1").trim() || "1";

    validStations.push({
      code,
      name,
      distanceKm: monoDist,
      scheduledArr: arr,
      scheduledDep: dep,
      platform,
      haltMin,
      lat: Number(lat.toFixed(4)),
      lng: Number(lng.toFixed(4)),
    });
  }

  if (validStations.length < 2) return null;

  const rawType = String(parsed.trainType || "Superfast");
  const normalizedType: TrainDatabaseRecord["trainType"] =
    rawType.includes("Vande")
      ? "Vande Bharat"
      : rawType.includes("Rajdhani")
      ? "Rajdhani"
      : rawType.includes("Shatabdi")
      ? "Shatabdi"
      : rawType.includes("Duronto")
      ? "Duronto"
      : rawType.includes("Superfast")
      ? "Superfast"
      : "Mail/Express";

  const first = validStations[0];
  const last = validStations[validStations.length - 1];
  const rawTotalDist = Number(parsed.totalDistanceKm);
  const totalDistanceKm =
    Number.isFinite(rawTotalDist) && rawTotalDist >= last.distanceKm
      ? Math.round(rawTotalDist)
      : Math.max(10, last.distanceKm);

  const delayRaw = parsed.reportedDelayMinutes;
  const reportedDelayMinutes =
    delayRaw !== null && delayRaw !== undefined && Number.isFinite(Number(delayRaw))
      ? Math.max(0, Math.round(Number(delayRaw)))
      : null;

  return {
    record: {
      trainNumber,
      trainName,
      trainType: normalizedType,
      source: {
        code: String(parsed.source?.code || first.code).toUpperCase().slice(0, 6),
        name: String(parsed.source?.name || first.name),
      },
      destination: {
        code: String(parsed.destination?.code || last.code).toUpperCase().slice(0, 6),
        name: String(parsed.destination?.name || last.name),
      },
      totalDistanceKm,
      stations: validStations,
    },
    runningSummary: typeof parsed.currentStatusSummary === "string" ? parsed.currentStatusSummary.trim() : undefined,
    reportedDelayMinutes,
    reportedStation: typeof parsed.reportedStation === "string" ? parsed.reportedStation.trim() : undefined,
  };
}

/**
 * Builds a complete TrainJourneyData structure from any validated TrainDatabaseRecord & IST time.
 */
export function buildJourneyFromRecord(
  record: TrainDatabaseRecord,
  referenceDate: Date = new Date(),
  attribution = "Indian Railways Published Timetable Estimate (No Live NTES GPS Connected)"
): TrainJourneyData {
  const timeline = computeTrainTimeline(record.stations);
  const startMin = timeline[0].depOffset;
  const endMin = timeline[timeline.length - 1].arrOffset;
  const durationMin = Math.max(1, endMin - startMin);

  const istNowMin = getIstMinutesOfDay(referenceDate);
  // Check both today's run and yesterday's overnight run
  let elapsedMin = istNowMin - startMin;
  if (elapsedMin < 0 && istNowMin + 1440 <= endMin) {
    elapsedMin = istNowMin + 1440 - startMin;
  }

  let runningState: TrainRunningStatus = "SCHEDULED_TIMETABLE";
  let currentStationIndex = 0;
  let segProgress = 0;
  let progressRatio = 0;

  if (elapsedMin < 0) {
    currentStationIndex = 0;
    segProgress = 0;
    progressRatio = 0;
    runningState = "SCHEDULED_TIMETABLE";
  } else if (elapsedMin >= durationMin) {
    currentStationIndex = record.stations.length - 1;
    segProgress = 0;
    progressRatio = 1;
    runningState = "ARRIVED";
  } else {
    const absRunMin = startMin + elapsedMin;
    progressRatio = elapsedMin / durationMin;

    for (let i = 0; i < timeline.length - 1; i++) {
      const curDep = timeline[i].depOffset;
      const nextArr = timeline[i + 1].arrOffset;
      if (absRunMin >= timeline[i].arrOffset && absRunMin <= curDep) {
        currentStationIndex = i;
        segProgress = 0;
        break;
      }
      if (absRunMin >= curDep && absRunMin <= nextArr) {
        currentStationIndex = i;
        segProgress = Math.max(0, Math.min(1, (absRunMin - curDep) / Math.max(1, nextArr - curDep)));
        break;
      }
    }
  }

  const stationsCount = record.stations.length;
  const prevStation = record.stations[Math.max(0, currentStationIndex)];
  const nextStationObj = record.stations[Math.min(stationsCount - 1, currentStationIndex + 1)];

  const curLat = prevStation.lat + (nextStationObj.lat - prevStation.lat) * segProgress;
  const curLng = prevStation.lng + (nextStationObj.lng - prevStation.lng) * segProgress;

  const stations: TrainStation[] = record.stations.map((s, idx) => {
    let status: TrainStation["status"] = "UPCOMING";
    if (runningState === "ARRIVED" || idx < currentStationIndex) status = "PASSED";
    else if (idx === currentStationIndex) status = "CURRENT";
    else if (idx === currentStationIndex + 1) status = "NEXT";

    return {
      code: s.code,
      name: s.name,
      distanceKm: s.distanceKm,
      scheduledArrival: s.scheduledArr,
      scheduledDeparture: s.scheduledDep,
      actualArrival: null,
      actualDeparture: null,
      delayArrivalMinutes: null,
      delayDepartureMinutes: null,
      platform: s.platform,
      haltMinutes: s.haltMin,
      status,
      coordinates: { lat: s.lat, lng: s.lng },
    };
  });

  const nextStationStation = stations[Math.min(stationsCount - 1, currentStationIndex + 1)];
  const interpolatedDist =
    prevStation.distanceKm + (nextStationObj.distanceKm - prevStation.distanceKm) * segProgress;
  const remainingDist =
    runningState === "ARRIVED"
      ? 0
      : Math.max(1, Math.round(nextStationStation.distanceKm - interpolatedDist));

  const avgSpeedKmh = Math.round((record.totalDistanceKm / durationMin) * 60);
  const speedKmh = runningState === "ARRIVED" || elapsedMin < 0 ? 0 : Math.min(145, Math.max(55, avgSpeedKmh));

  const etaTime = nextStationObj.scheduledArr;
  const statusDesc =
    elapsedMin < 0
      ? `Scheduled departure ${record.stations[0].scheduledDep} IST from ${record.source.name} (Timetable Estimate)`
      : runningState === "ARRIVED"
      ? `Scheduled run complete at ${record.destination.name} (${record.stations[stationsCount - 1].scheduledArr} IST, Timetable Estimate)`
      : `Timetable corridor estimate between ${prevStation.name} and ${nextStationObj.name}`;

  return {
    trainNumber: record.trainNumber,
    trainName: record.trainName,
    trainType: record.trainType,
    journeyDate: new Date(referenceDate.getTime() + 330 * 60_000).toISOString().split("T")[0],
    sourceStation: record.source,
    destinationStation: record.destination,
    totalDistanceKm: record.totalDistanceKm,
    currentStation: { code: prevStation.code, name: prevStation.name },
    nextStation: {
      code: nextStationStation.code,
      name: nextStationStation.name,
      eta: etaTime,
      distanceKm: remainingDist,
    },
    status: runningState,
    currentDelayMinutes: null,
    liveTrackingAvailable: false,
    speedKmh,
    progressPercentage: Math.round(progressRatio * 100),
    currentLocation: {
      lat: parseFloat(curLat.toFixed(4)),
      lng: parseFloat(curLng.toFixed(4)),
      headingDeg: 145,
      description: statusDesc,
    },
    stations,
    lastUpdated: referenceDate.toISOString(),
    dataFreshness: "CALCULATED_ESTIMATE",
    providerAttribution: attribution,
    officialPortals: buildOfficialRailPortals(record.trainNumber),
  };
}

/**
 * Calculates current running position, next station, and ETA from exact IST time
 * and the train's published Indian Railways timetable (honestly labeled as CALCULATED_ESTIMATE).
 * Returns null if the requested train number is not present in the quick corridor directory.
 */
export function getLiveTrainJourney(trainQuery: string, referenceDate: Date = new Date()): TrainJourneyData | null {
  const rawQuery = String(trainQuery || "").trim();
  const digitsMatch = rawQuery.match(/\b(\d{5})\b/);
  const cleanNum = digitsMatch ? digitsMatch[1] : rawQuery.replace(/\D/g, "").slice(0, 5);
  let record: TrainDatabaseRecord | undefined = cleanNum ? PREMIER_TRAINS_CORRIDOR[cleanNum] : undefined;

  if (!record && rawQuery) {
    const qLower = rawQuery.toLowerCase();
    record = Object.values(PREMIER_TRAINS_CORRIDOR).find(
      (t) =>
        t.trainName.toLowerCase().includes(qLower) ||
        t.source.name.toLowerCase().includes(qLower) ||
        t.source.code.toLowerCase() === qLower ||
        t.destination.name.toLowerCase().includes(qLower) ||
        t.destination.code.toLowerCase() === qLower ||
        t.stations.some((s) => s.code.toLowerCase() === qLower)
    );
  }

  if (!record) {
    return null;
  }

  return buildJourneyFromRecord(record, referenceDate);
}

export function getIndianRailwaysPartnerConfig(env: NodeJS.ProcessEnv = process.env) {
  const keyEval = evaluateEnvVariable("INDIAN_RAILWAYS_API_KEY", "api_key_generic", { env, minLength: 8 });
  const hostEval = evaluateEnvVariable("INDIAN_RAILWAYS_API_HOST", "host_name", { env, isSecret: false });
  const liveEval = evaluateEnvVariable("INDIAN_RAILWAYS_LIVE_URL", "https_url", { env, isSecret: false });
  const pnrEval = evaluateEnvVariable("INDIAN_RAILWAYS_PNR_URL", "https_url", { env, isSecret: false });

  const apiKey = keyEval.configured ? String(env.INDIAN_RAILWAYS_API_KEY || "").trim() : "";
  const apiHost = hostEval.configured ? String(env.INDIAN_RAILWAYS_API_HOST || "").trim() : "";
  const liveUrlChecked = liveEval.configured ? validateHttpsUrl(env.INDIAN_RAILWAYS_LIVE_URL, "INDIAN_RAILWAYS_LIVE_URL") : null;
  const pnrUrlChecked = pnrEval.configured ? validateHttpsUrl(env.INDIAN_RAILWAYS_PNR_URL, "INDIAN_RAILWAYS_PNR_URL") : null;
  const liveUrl = liveUrlChecked?.status === "VALID" ? liveUrlChecked.url || null : null;
  const pnrUrl = pnrUrlChecked?.status === "VALID" ? pnrUrlChecked.url || null : null;

  const hostConflict = hostEval.status === "INVALID_CONFIGURATION";

  const livePlaceholderVars = [keyEval, hostEval, liveEval]
    .filter((v) => v.status === "PLACEHOLDER_VALUE")
    .map((v) => v.name);
  const liveInvalidVars = [keyEval, hostEval, liveEval]
    .filter((v) => v.status === "INVALID_CONFIGURATION")
    .map((v) => v.name);
  const liveMissingVars = [keyEval, liveEval]
    .filter((v) => v.status === "CONFIGURATION_REQUIRED")
    .map((v) => v.name);

  const pnrPlaceholderVars = [keyEval, hostEval, pnrEval]
    .filter((v) => v.status === "PLACEHOLDER_VALUE")
    .map((v) => v.name);
  const pnrInvalidVars = [keyEval, hostEval, pnrEval]
    .filter((v) => v.status === "INVALID_CONFIGURATION")
    .map((v) => v.name);
  const pnrMissingVars = [keyEval, pnrEval]
    .filter((v) => v.status === "CONFIGURATION_REQUIRED")
    .map((v) => v.name);

  const liveStatus =
    liveInvalidVars.length > 0 || hostConflict
      ? "INVALID_CONFIGURATION"
      : livePlaceholderVars.length > 0
      ? "PLACEHOLDER_VALUE"
      : keyEval.configured && Boolean(liveUrl)
      ? "CONFIGURED"
      : "CONFIGURATION_REQUIRED";

  const pnrStatus =
    pnrInvalidVars.length > 0 || hostConflict
      ? "INVALID_CONFIGURATION"
      : pnrPlaceholderVars.length > 0
      ? "PLACEHOLDER_VALUE"
      : keyEval.configured && Boolean(pnrUrl)
      ? "CONFIGURED"
      : "CONFIGURATION_REQUIRED";

  const allPlaceholderVars = Array.from(new Set([...livePlaceholderVars, ...pnrPlaceholderVars]));
  const allInvalidVars = Array.from(new Set([...liveInvalidVars, ...pnrInvalidVars]));
  const overallStatus =
    allInvalidVars.length > 0 || hostConflict
      ? "INVALID_CONFIGURATION"
      : allPlaceholderVars.length > 0
      ? "PLACEHOLDER_VALUE"
      : liveStatus === "CONFIGURED" || pnrStatus === "CONFIGURED"
      ? "CONFIGURED"
      : "CONFIGURATION_REQUIRED";

  return {
    hasKey: keyEval.configured,
    apiKey,
    apiHost,
    liveUrl,
    pnrUrl,
    liveConfigured: liveStatus === "CONFIGURED",
    pnrConfigured: pnrStatus === "CONFIGURED",
    liveStatus,
    pnrStatus,
    overallStatus,
    livePlaceholderVars,
    liveInvalidVars,
    liveMissingVars,
    pnrPlaceholderVars,
    pnrInvalidVars,
    pnrMissingVars,
    placeholderVars: allPlaceholderVars,
    invalidVars: allInvalidVars,
  };
}

function buildPartnerHeaders(apiKey: string, apiHost?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "SARVAGYA-AI-RailAdapter/1.0",
  };
  if (apiHost) {
    headers["X-RapidAPI-Key"] = apiKey;
    headers["X-RapidAPI-Host"] = apiHost;
  } else {
    headers["Authorization"] = `Bearer ${apiKey}`;
    headers["X-API-Key"] = apiKey;
  }
  return headers;
}

/**
 * Queries authorized Indian Railways partner NTES endpoint when configured, OR enriches
 * both quick-corridor trains and arbitrary 5-digit train numbers via live Google Search
 * & World Wide Web (NTES, IRCTC, RailYatri, ConfirmTkt, ixigo) grounding.
 */
export async function getAuthoritativeTrainJourney(
  trainQuery: string,
  referenceDate: Date = new Date(),
  options?: {
    webLookupFn?: TrainWebGroundingCallback;
    geocodeStationFn?: StationGeocodeCallback;
  }
): Promise<TrainJourneyData | null> {
  const baseJourney = getLiveTrainJourney(trainQuery, referenceDate);
  const cfg = getIndianRailwaysPartnerConfig();

  const applyWebEnrichment = async (
    initialJourney: TrainJourneyData | null
  ): Promise<TrainJourneyData | null> => {
    if (!options?.webLookupFn) return initialJourney;
    try {
      const webPayload = await options.webLookupFn(trainQuery, initialJourney);
      if (!webPayload) return initialJourney;

      let resolved = initialJourney;
      let parsedFromWeb: ReturnType<typeof parseGroundedTrainRecord> = null;
      let parsedFlexible: FlexibleParsedTrainResult | null = null;
      if (!resolved && webPayload.structuredJsonText) {
        parsedFromWeb = parseGroundedTrainRecord(webPayload.structuredJsonText, trainQuery);
        if (parsedFromWeb) {
          resolved = buildJourneyFromRecord(
            parsedFromWeb.record,
            referenceDate,
            "Google Search Grounding + NTES / RailYatri / ConfirmTkt Web Schedule"
          );
        } else {
          parsedFlexible = parseGroundedTrainRecordFlexible(webPayload.structuredJsonText, trainQuery);
          if (parsedFlexible) {
            const finalizedRecord = await finalizeTrainRecordWithGeocoding(
              parsedFlexible,
              options?.geocodeStationFn
            );
            if (finalizedRecord) {
              resolved = buildJourneyFromRecord(
                finalizedRecord,
                referenceDate,
                "Google Search Grounding + Wikipedia / OpenStreetMap Station Geocoding"
              );
            }
          }
        }
      }
      if (!resolved) return null;

      const summary = (
        webPayload.runningSummary ||
        parsedFromWeb?.runningSummary ||
        parsedFlexible?.runningSummary ||
        ""
      ).trim();
      const sources = Array.isArray(webPayload.sources) ? webPayload.sources : [];
      const headlines = Array.isArray(webPayload.headlines) ? webPayload.headlines : [];
      const delay =
        webPayload.reportedDelayMinutes !== undefined && webPayload.reportedDelayMinutes !== null
          ? webPayload.reportedDelayMinutes
          : parsedFromWeb?.reportedDelayMinutes ??
            parsedFlexible?.reportedDelayMinutes ??
            resolved.currentDelayMinutes;
      const reportedStation =
        (
          webPayload.reportedStation ||
          parsedFromWeb?.reportedStation ||
          parsedFlexible?.reportedStation ||
          ""
        ).trim() || undefined;

      const hasWebVerification = sources.length > 0 || summary.length > 0;
      const updatedStatus: TrainRunningStatus =
        delay !== null && Number.isFinite(delay)
          ? delay > 5
            ? "DELAYED"
            : "ON_TIME"
          : resolved.status;

      return {
        ...resolved,
        status: updatedStatus,
        currentDelayMinutes: delay,
        reportedStation,
        webRunningSummary: summary || undefined,
        webSources: sources.length > 0 ? sources : resolved.webSources,
        webHeadlines: headlines.length > 0 ? headlines : resolved.webHeadlines,
        webGroundedAt: new Date().toISOString(),
        officialPortals: buildOfficialRailPortals(resolved.trainNumber),
        dataFreshness: hasWebVerification ? "LIVE_GROUNDED" : resolved.dataFreshness,
        providerAttribution: hasWebVerification
          ? "Live Google Search + NTES / IRCTC / RailYatri / ConfirmTkt Web Grounding"
          : resolved.providerAttribution,
        currentLocation: {
          ...resolved.currentLocation,
          description: reportedStation
            ? `Web-grounded status near ${reportedStation}${delay !== null ? ` (${delay > 0 ? `+${delay}m` : "On Time"})` : ""} • NTES/Rail Portal Grounded`
            : resolved.currentLocation.description,
        },
      };
    } catch {
      return initialJourney;
    }
  };

  if (!cfg.liveConfigured || !cfg.liveUrl) {
    return await applyWebEnrichment(baseJourney);
  }

  const digitsMatch = String(trainQuery || "").match(/\b(\d{5})\b/);
  const trainNumber = baseJourney?.trainNumber || (digitsMatch ? digitsMatch[1] : String(trainQuery).trim());
  if (!trainNumber) return await applyWebEnrichment(baseJourney);

  try {
    const endpoint = new URL(cfg.liveUrl);
    endpoint.searchParams.set("trainNo", trainNumber);
    endpoint.searchParams.set("trainNumber", trainNumber);

    const payload: any = await globalConnectivityEngine.executeWithResilience(
      {
        providerId: "indian_railways_live_api",
        name: "Indian Railways Live NTES & PNR Partner API",
        category: "world_data_provider",
        timeoutMs: 7000,
        maxRetries: 1,
        dedupeKey: `rail-live:${trainNumber}`,
      },
      async (signal) => {
        const res = await fetch(endpoint.toString(), {
          signal,
          headers: buildPartnerHeaders(cfg.apiKey, cfg.apiHost),
        });
        if (!res.ok) {
          const err: any = new Error(`Partner Railway API HTTP ${res.status}`);
          err.status = res.status;
          throw err;
        }
        return res.json();
      }
    );

    const dataNode = payload?.data || payload?.body || payload;
    if (!dataNode || (payload?.status === false && !dataNode?.train_number)) {
      return await applyWebEnrichment(baseJourney);
    }

    const delayVal = Number(
      dataNode?.delay ?? dataNode?.delayMinutes ?? dataNode?.late_mins ?? dataNode?.current_delay
    );
    const currentDelayMinutes = Number.isFinite(delayVal) ? delayVal : baseJourney?.currentDelayMinutes ?? null;
    const currentStationName =
      String(dataNode?.current_station_name || dataNode?.currentStation?.name || "").trim();
    const currentStationCode =
      String(dataNode?.current_station_code || dataNode?.currentStation?.code || "").trim();
    const nextStationName =
      String(dataNode?.next_station_name || dataNode?.nextStation?.name || "").trim();
    const nextStationCode =
      String(dataNode?.next_station_code || dataNode?.nextStation?.code || "").trim();

    if (!baseJourney) {
      return await applyWebEnrichment(null);
    }

    const updatedStatus: TrainRunningStatus =
      currentDelayMinutes !== null
        ? currentDelayMinutes > 5
          ? "DELAYED"
          : "ON_TIME"
        : baseJourney.status;

    return {
      ...baseJourney,
      status: updatedStatus,
      currentDelayMinutes,
      liveTrackingAvailable: true,
      currentStation: currentStationName
        ? { code: currentStationCode || baseJourney.currentStation?.code || "", name: currentStationName }
        : baseJourney.currentStation,
      nextStation:
        nextStationName && baseJourney.nextStation
          ? {
              ...baseJourney.nextStation,
              code: nextStationCode || baseJourney.nextStation.code,
              name: nextStationName,
            }
          : baseJourney.nextStation,
      currentLocation: {
        ...baseJourney.currentLocation,
        description: currentStationName
          ? `Live Partner NTES report: ${currentStationName}${currentDelayMinutes !== null ? ` (${currentDelayMinutes > 0 ? `+${currentDelayMinutes}m` : "On Time"})` : ""}`
          : baseJourney.currentLocation.description,
      },
      officialPortals: buildOfficialRailPortals(baseJourney.trainNumber),
      lastUpdated: new Date().toISOString(),
      dataFreshness: "LIVE_CONFIRMED",
      providerAttribution: `Authorized Indian Railways Partner API (${new URL(cfg.liveUrl).hostname})`,
    };
  } catch {
    return await applyWebEnrichment(baseJourney);
  }
}

/**
 * Checks a 10-digit Indian Railways PNR strictly against an authorized partner PNR endpoint.
 * Never fabricates PNR statuses when INDIAN_RAILWAYS_API_KEY / INDIAN_RAILWAYS_PNR_URL are unset.
 */
export async function checkPartnerPnrStatus(rawPnr: string): Promise<PnrStatusResult> {
  const cleanPnr = String(rawPnr || "").replace(/\D/g, "");
  const checkedAt = new Date().toISOString();

  if (!/^\d{10}$/.test(cleanPnr)) {
    return {
      success: false,
      configured: false,
      pnr: cleanPnr || String(rawPnr || "").trim(),
      status: "INVALID_PNR",
      dataFreshness: "UNAVAILABLE",
      livePnrAvailable: false,
      providerAttribution: "Indian Railways PNR Validator",
      officialPortals: buildOfficialRailPortals(undefined, cleanPnr),
      error: "A valid 10-digit numeric PNR number is required.",
      checkedAt,
    };
  }

  const cfg = getIndianRailwaysPartnerConfig();
  if (!cfg.pnrConfigured || !cfg.pnrUrl) {
    const status =
      cfg.pnrStatus === "INVALID_CONFIGURATION"
        ? "INVALID_CONFIGURATION"
        : cfg.pnrStatus === "PLACEHOLDER_VALUE"
        ? "PLACEHOLDER_VALUE"
        : "CONFIGURATION_REQUIRED";
    const missing = cfg.pnrMissingVars.length > 0 ? cfg.pnrMissingVars : ["INDIAN_RAILWAYS_API_KEY", "INDIAN_RAILWAYS_PNR_URL"];
    const errMsg =
      status === "PLACEHOLDER_VALUE"
        ? `Placeholder values detected in: ${cfg.pnrPlaceholderVars.join(", ")}. Replace placeholder credentials with real partner API values, or verify directly on Official Indian Railways / IRCTC portals below.`
        : status === "INVALID_CONFIGURATION"
        ? `Invalid configuration in: ${cfg.pnrInvalidVars.join(", ")}. Ensure HTTPS endpoint URLs and valid hostnames.`
        : "Authorized IRCTC/CRIS Partner PNR API credentials are not configured on the server; SARVAGYA AI never fabricates passenger bookings. Use the direct Official Indian Railways, IRCTC, RailYatri, or ConfirmTkt PNR verification links below.";
    return {
      success: false,
      configured: false,
      pnr: cleanPnr,
      status,
      dataFreshness: status,
      livePnrAvailable: false,
      providerAttribution:
        status === "PLACEHOLDER_VALUE"
          ? "IRCTC / CRIS Official Partner Gateway (Placeholder Values Rejected)"
          : status === "INVALID_CONFIGURATION"
          ? "IRCTC / CRIS Official Partner Gateway (Invalid Configuration)"
          : "IRCTC / CRIS Official Partner Gateway (Official Portals Linked)",
      requiredCredentials: missing,
      placeholderVars: cfg.pnrPlaceholderVars,
      invalidVars: cfg.pnrInvalidVars,
      officialPortals: buildOfficialRailPortals(undefined, cleanPnr),
      error: errMsg,
      checkedAt,
    };
  }

  try {
    const endpoint = new URL(cfg.pnrUrl);
    endpoint.searchParams.set("pnrNumber", cleanPnr);
    endpoint.searchParams.set("pnr", cleanPnr);

    const payload: any = await globalConnectivityEngine.executeWithResilience(
      {
        providerId: "indian_railways_live_api",
        name: "Indian Railways Live NTES & PNR Partner API",
        category: "world_data_provider",
        timeoutMs: 8000,
        maxRetries: 1,
        dedupeKey: `rail-pnr:${cleanPnr}`,
      },
      async (signal) => {
        const res = await fetch(endpoint.toString(), {
          signal,
          headers: buildPartnerHeaders(cfg.apiKey, cfg.apiHost),
        });
        if (!res.ok) {
          const err: any = new Error(`Partner PNR API HTTP ${res.status}`);
          err.status = res.status;
          throw err;
        }
        return res.json();
      }
    );

    const dataNode = payload?.data || payload?.body || payload;
    const rawPassengers = Array.isArray(dataNode?.passengerList)
      ? dataNode.passengerList
      : Array.isArray(dataNode?.passengers)
      ? dataNode.passengers
      : [];

    const passengers = rawPassengers.map((p: any, idx: number) => ({
      passengerIndex: Number(p?.passengerSerialNumber ?? idx + 1),
      bookingStatus: String(p?.bookingStatus || p?.booking_status || "UNKNOWN"),
      currentStatus: String(p?.currentStatus || p?.current_status || "UNKNOWN"),
      coach: p?.coach || p?.bookingCoachId || undefined,
      berth: p?.berth || p?.bookingBerthNo ? String(p?.berth || p?.bookingBerthNo) : undefined,
    }));

    return {
      success: true,
      configured: true,
      pnr: cleanPnr,
      status: "LIVE_CONFIRMED",
      dataFreshness: "LIVE_CONFIRMED",
      livePnrAvailable: true,
      trainNumber: String(dataNode?.trainNumber || dataNode?.trainNo || ""),
      trainName: String(dataNode?.trainName || ""),
      journeyDate: String(dataNode?.dateOfJourney || dataNode?.doj || ""),
      boardingStation: String(dataNode?.boardingPoint || dataNode?.sourceStation || ""),
      destinationStation: String(dataNode?.destinationStation || dataNode?.reservationUpto || ""),
      travelClass: String(dataNode?.journeyClass || dataNode?.class || ""),
      chartStatus: String(dataNode?.chartStatus || (dataNode?.chartPrepared ? "Chart Prepared" : "Chart Not Prepared")),
      passengers,
      officialPortals: buildOfficialRailPortals(String(dataNode?.trainNumber || ""), cleanPnr),
      providerAttribution: `Authorized Indian Railways Partner API (${new URL(cfg.pnrUrl).hostname})`,
      checkedAt: new Date().toISOString(),
    };
  } catch (err: any) {
    return {
      success: false,
      configured: true,
      pnr: cleanPnr,
      status: "ERROR",
      dataFreshness: "UNAVAILABLE",
      livePnrAvailable: false,
      officialPortals: buildOfficialRailPortals(undefined, cleanPnr),
      providerAttribution: `Authorized Indian Railways Partner API (${new URL(cfg.pnrUrl).hostname})`,
      error: err?.message || "Authorized PNR endpoint request failed.",
      checkedAt: new Date().toISOString(),
    };
  }
}

