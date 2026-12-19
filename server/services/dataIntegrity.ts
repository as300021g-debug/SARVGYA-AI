// ============================================================================
// SARVAGYA AI — DATA INTEGRITY, FRESHNESS CLASSIFICATION & PROVENANCE MODULE
// Ensures every API response carries honest provenance, timestamps, age, and
// zero fabricated fallback values.
// ============================================================================

export type DataFreshnessClassification =
  | "LIVE_OBSERVATION"
  | "LIVE_PROVIDER_RESPONSE"
  | "DELAYED_PROVIDER_DATA"
  | "PROPAGATED_ESTIMATE"
  | "CALCULATED_ESTIMATE"
  | "CACHED_REAL_DATA"
  | "STALE_DATA"
  | "OFFLINE"
  | "UNAVAILABLE"
  | "SIMULATION_TEST_ONLY";

export type EnvelopeStatus = "ok" | "degraded" | "unavailable" | "error";

export interface StandardizedTelemetryEnvelope<T = unknown> {
  source: string;
  sourceUrl: string | null;
  sourceTimestamp: string | null;
  retrievedAt: string;
  lastSuccessfulUpdate: string | null;
  status: EnvelopeStatus;
  dataAgeMs: number | null;
  freshness: DataFreshnessClassification;
  error: string | null;
  transformationMethod: string | null;
  data?: T;
}

export function finiteOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function computeAgeMs(
  sourceTimestamp: string | number | null | undefined,
  nowMs: number = Date.now()
): number | null {
  if (sourceTimestamp === null || sourceTimestamp === undefined || sourceTimestamp === "") {
    return null;
  }
  const parsed =
    typeof sourceTimestamp === "number"
      ? sourceTimestamp
      : Date.parse(String(sourceTimestamp));
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, nowMs - parsed);
}

export function toIsoOrNull(ts: string | number | null | undefined): string | null {
  if (ts === null || ts === undefined || ts === "") return null;
  const date = typeof ts === "number" ? new Date(ts) : new Date(String(ts));
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export interface BuildEnvelopeParams<T> {
  source: string;
  sourceUrl?: string | null;
  sourceTimestamp?: string | number | null;
  retrievedAt?: string;
  lastSuccessfulUpdate?: string | number | null;
  status: EnvelopeStatus;
  freshness: DataFreshnessClassification;
  error?: string | null;
  transformationMethod?: string | null;
  data?: T;
}

export function buildTelemetryEnvelope<T = unknown>(
  params: BuildEnvelopeParams<T>
): StandardizedTelemetryEnvelope<T> {
  const retrievedAt = params.retrievedAt || new Date().toISOString();
  const retrievedMs = Date.parse(retrievedAt) || Date.now();
  const sourceIso = toIsoOrNull(params.sourceTimestamp);
  const lastOkIso =
    toIsoOrNull(params.lastSuccessfulUpdate) ??
    (params.status === "ok" ? sourceIso || retrievedAt : null);

  return {
    source: params.source,
    sourceUrl: params.sourceUrl ?? null,
    sourceTimestamp: sourceIso,
    retrievedAt,
    lastSuccessfulUpdate: lastOkIso,
    status: params.status,
    dataAgeMs: computeAgeMs(sourceIso, retrievedMs),
    freshness: params.freshness,
    error: params.error ?? null,
    transformationMethod: params.transformationMethod ?? null,
    ...(params.data !== undefined ? { data: params.data } : {}),
  };
}

export function isStaleTimestamp(
  sourceTimestamp: string | number | null | undefined,
  maxAgeMs: number,
  nowMs: number = Date.now()
): boolean {
  const age = computeAgeMs(sourceTimestamp, nowMs);
  if (age === null) return false;
  return age > maxAgeMs;
}
