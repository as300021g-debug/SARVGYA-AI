export interface ApiUsageEntry {
  id: string;
  endpoint: string;
  model: string;
  latencyMs: number;
  estimatedTokens: number;
  success: boolean;
  timestamp: string;
}

export interface ApiUsageSummary {
  totalRequests: number;
  successCount: number;
  avgLatencyMs: number;
  totalEstimatedTokens: number;
  modelCounts: Record<string, number>;
  recentEntries: ApiUsageEntry[];
}

const USAGE_TELEMETRY_KEY = "sarvagya_api_usage_log_v1";
const MAX_ENTRIES = 60;

export function getApiUsageEntries(): ApiUsageEntry[] {
  try {
    const raw = localStorage.getItem(USAGE_TELEMETRY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordApiUsage(input: {
  endpoint: string;
  model: string;
  latencyMs: number;
  inputChars?: number;
  outputChars?: number;
  success?: boolean;
}): void {
  const estimatedTokens = Math.max(
    1,
    Math.round(((input.inputChars ?? 0) + (input.outputChars ?? 0)) / 4)
  );
  const entry: ApiUsageEntry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    endpoint: input.endpoint,
    model: input.model || "gemini-flash-lite-latest",
    latencyMs: Math.max(1, Math.round(input.latencyMs || 0)),
    estimatedTokens,
    success: input.success !== false,
    timestamp: new Date().toISOString(),
  };

  try {
    const existing = getApiUsageEntries();
    const updated = [entry, ...existing].slice(0, MAX_ENTRIES);
    localStorage.setItem(USAGE_TELEMETRY_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent("sarvagya:usage-updated"));
  } catch {}
}

export function getApiUsageSummary(): ApiUsageSummary {
  const entries = getApiUsageEntries();
  if (entries.length === 0) {
    return {
      totalRequests: 0,
      successCount: 0,
      avgLatencyMs: 0,
      totalEstimatedTokens: 0,
      modelCounts: {},
      recentEntries: [],
    };
  }

  let latencySum = 0;
  let tokenSum = 0;
  let successCount = 0;
  const modelCounts: Record<string, number> = {};

  for (const e of entries) {
    latencySum += e.latencyMs || 0;
    tokenSum += e.estimatedTokens || 0;
    if (e.success) successCount++;
    modelCounts[e.model] = (modelCounts[e.model] || 0) + 1;
  }

  return {
    totalRequests: entries.length,
    successCount,
    avgLatencyMs: Math.round(latencySum / entries.length),
    totalEstimatedTokens: tokenSum,
    modelCounts,
    recentEntries: entries.slice(0, 12),
  };
}

export function clearApiUsageTelemetry(): void {
  try {
    localStorage.removeItem(USAGE_TELEMETRY_KEY);
    window.dispatchEvent(new CustomEvent("sarvagya:usage-updated"));
  } catch {}
}
