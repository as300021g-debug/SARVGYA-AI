export type TravelMode = "driving" | "cycling" | "walking";

export interface RouteStepSummary {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
}

export interface ParsedRouteMetrics {
  distanceKm: number;
  distanceMiles: number;
  durationSeconds: number;
  durationFormatted: string;
  steps: RouteStepSummary[];
}

export function calculateHaversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Mean Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

export function kmToMiles(km: number): number {
  return Number((km * 0.621371).toFixed(2));
}

export function formatDurationSeconds(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0 || parts.length === 0) parts.push(`${mins}m`);
  return parts.join(" ");
}

export function buildGoogleMapsDirectionsUrl(
  origin: string,
  destination: string,
  mode: TravelMode
): string {
  const gmMode = mode === "cycling" ? "bicycling" : mode === "walking" ? "walking" : "driving";
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=${gmMode}&utm_campaign=gmp_mcp_codeassist_v1_aistudio`;
}

export function estimateFallbackDurationSeconds(distanceKm: number, mode: TravelMode): number {
  const avgSpeedKmh = mode === "walking" ? 4.8 : mode === "cycling" ? 16 : 55;
  return Math.round((Math.max(0, distanceKm) / avgSpeedKmh) * 3600);
}

export function parseOsrmRouteResponse(json: any): ParsedRouteMetrics | null {
  const route = json?.routes?.[0];
  if (!route || typeof route.distance !== "number" || typeof route.duration !== "number") {
    return null;
  }
  const distanceKm = Number((route.distance / 1000).toFixed(2));
  const durationSeconds = Math.round(route.duration);
  const steps: RouteStepSummary[] = [];

  const legs = Array.isArray(route.legs) ? route.legs : [];
  for (const leg of legs) {
    const legSteps = Array.isArray(leg.steps) ? leg.steps : [];
    for (const s of legSteps) {
      const maneuverType = s?.maneuver?.type ? String(s.maneuver.type).replace(/_/g, " ") : "continue";
      const modifier = s?.maneuver?.modifier ? ` ${s.maneuver.modifier}` : "";
      const roadName = s?.name ? ` onto ${s.name}` : "";
      const instruction = `${maneuverType}${modifier}${roadName}`.replace(/^\w/, (c) => c.toUpperCase());
      steps.push({
        instruction,
        distanceMeters: Math.round(Number(s.distance || 0)),
        durationSeconds: Math.round(Number(s.duration || 0)),
      });
    }
  }

  return {
    distanceKm,
    distanceMiles: kmToMiles(distanceKm),
    durationSeconds,
    durationFormatted: formatDurationSeconds(durationSeconds),
    steps: steps.slice(0, 25),
  };
}

export function parseGoogleRoutesApiResponse(json: any): ParsedRouteMetrics | null {
  const route = json?.routes?.[0];
  if (!route || typeof route.distanceMeters !== "number") {
    return null;
  }
  const distanceKm = Number((route.distanceMeters / 1000).toFixed(2));
  const durationStr = String(route.duration || "0s");
  const durationSeconds = Math.round(Number.parseFloat(durationStr.replace(/s$/i, "")) || 0);
  const steps: RouteStepSummary[] = [];

  const legs = Array.isArray(route.legs) ? route.legs : [];
  for (const leg of legs) {
    for (const s of Array.isArray(leg.steps) ? leg.steps : []) {
      const instruction =
        s?.navigationInstruction?.instructions || "Continue along route";
      const stepDur = Math.round(
        Number.parseFloat(String(s?.staticDuration || "0s").replace(/s$/i, "")) || 0
      );
      steps.push({
        instruction,
        distanceMeters: Math.round(Number(s?.distanceMeters || 0)),
        durationSeconds: stepDur,
      });
    }
  }

  return {
    distanceKm,
    distanceMiles: kmToMiles(distanceKm),
    durationSeconds,
    durationFormatted: formatDurationSeconds(durationSeconds),
    steps: steps.slice(0, 25),
  };
}
