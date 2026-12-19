// ============================================================================
// SARVAGYA AI — LIVE API USAGE & QUOTA METRICS TRACKER
// Tracks real server-side requests, successes, errors, 429 rate-limit hits,
// average latency, last success timestamp, and last error per Google/AI service.
// Zero simulated values — only records actual executed server requests.
// ============================================================================

export interface ServiceUsageSnapshot {
  serviceId: string;
  requests: number;
  successes: number;
  errors: number;
  rateLimits: number;
  avgLatencyMs: number | null;
  lastLatencyMs: number | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
}

interface InternalMetricCounter {
  requests: number;
  successes: number;
  errors: number;
  rateLimits: number;
  totalLatencyMs: number;
  lastLatencyMs: number | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
}

class ApiUsageMetricsTracker {
  private readonly counters = new Map<string, InternalMetricCounter>();

  private ensureCounter(serviceId: string): InternalMetricCounter {
    const id = String(serviceId || "unknown").trim();
    let entry = this.counters.get(id);
    if (!entry) {
      entry = {
        requests: 0,
        successes: 0,
        errors: 0,
        rateLimits: 0,
        totalLatencyMs: 0,
        lastLatencyMs: null,
        lastSuccessAt: null,
        lastErrorAt: null,
        lastError: null,
      };
      this.counters.set(id, entry);
    }
    return entry;
  }

  public recordCall(params: {
    serviceId: string;
    ok: boolean;
    latencyMs?: number | null;
    statusCode?: number;
    error?: string | null;
  }): void {
    const entry = this.ensureCounter(params.serviceId);
    const nowIso = new Date().toISOString();
    entry.requests += 1;

    if (typeof params.latencyMs === "number" && Number.isFinite(params.latencyMs) && params.latencyMs >= 0) {
      const cleanLatency = Math.round(params.latencyMs);
      entry.totalLatencyMs += cleanLatency;
      entry.lastLatencyMs = cleanLatency;
    }

    if (params.ok) {
      entry.successes += 1;
      entry.lastSuccessAt = nowIso;
    } else {
      entry.errors += 1;
      entry.lastErrorAt = nowIso;
      const errText = String(params.error || "").trim();
      entry.lastError = errText ? errText.slice(0, 240) : "Request failed";
      if (
        params.statusCode === 429 ||
        /\b429\b|resource_exhausted|rate limit|quota/i.test(errText)
      ) {
        entry.rateLimits += 1;
      }
    }
  }

  public getServiceMetrics(serviceId: string): ServiceUsageSnapshot {
    const entry = this.counters.get(serviceId);
    if (!entry) {
      return {
        serviceId,
        requests: 0,
        successes: 0,
        errors: 0,
        rateLimits: 0,
        avgLatencyMs: null,
        lastLatencyMs: null,
        lastSuccessAt: null,
        lastErrorAt: null,
        lastError: null,
      };
    }

    return {
      serviceId,
      requests: entry.requests,
      successes: entry.successes,
      errors: entry.errors,
      rateLimits: entry.rateLimits,
      avgLatencyMs: entry.requests > 0 ? Math.round(entry.totalLatencyMs / entry.requests) : null,
      lastLatencyMs: entry.lastLatencyMs,
      lastSuccessAt: entry.lastSuccessAt,
      lastErrorAt: entry.lastErrorAt,
      lastError: entry.lastError,
    };
  }

  public getAllMetrics(): Record<string, ServiceUsageSnapshot> {
    const out: Record<string, ServiceUsageSnapshot> = {};
    for (const key of this.counters.keys()) {
      out[key] = this.getServiceMetrics(key);
    }
    return out;
  }

  public getSummary() {
    let totalRequests = 0;
    let totalSuccesses = 0;
    let totalErrors = 0;
    let totalRateLimits = 0;
    let weightedLatencySum = 0;
    let latencyCount = 0;
    let lastActivityAt: string | null = null;

    for (const entry of this.counters.values()) {
      totalRequests += entry.requests;
      totalSuccesses += entry.successes;
      totalErrors += entry.errors;
      totalRateLimits += entry.rateLimits;
      if (entry.requests > 0) {
        weightedLatencySum += entry.totalLatencyMs;
        latencyCount += entry.requests;
      }
      if (entry.lastSuccessAt && (!lastActivityAt || entry.lastSuccessAt > lastActivityAt)) {
        lastActivityAt = entry.lastSuccessAt;
      }
      if (entry.lastErrorAt && (!lastActivityAt || entry.lastErrorAt > lastActivityAt)) {
        lastActivityAt = entry.lastErrorAt;
      }
    }

    return {
      totalRequests,
      totalSuccesses,
      totalErrors,
      totalRateLimits,
      avgLatencyMs: latencyCount > 0 ? Math.round(weightedLatencySum / latencyCount) : null,
      lastActivityAt,
      trackedServices: this.counters.size,
    };
  }

  public reset(): void {
    this.counters.clear();
  }
}

export const apiUsageMetrics = new ApiUsageMetricsTracker();
export { ApiUsageMetricsTracker };
