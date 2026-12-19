export type DataFreshnessStatus =
  | "LIVE"
  | "LIVE_GROUNDED"
  | "DELAYED"
  | "CACHED"
  | "STALE"
  | "CONNECTING"
  | "DISCONNECTED"
  | "ERROR"
  | "CALCULATED_ESTIMATE"
  | "CONFIGURATION_REQUIRED"
  | "PLACEHOLDER_VALUE"
  | "INVALID_CONFIGURATION";

export interface DataFreshnessMeta {
  status: DataFreshnessStatus;
  source: string;
  lastRetrievedAt: string | number | null;
  error?: string | null;
}

export interface DeriveFreshnessOptions {
  isLoading?: boolean;
  hasError?: boolean;
  isLive?: boolean;
  isLiveGrounded?: boolean;
  isCached?: boolean;
  isEstimated?: boolean;
  isCalculatedEstimate?: boolean;
  isConfigurationRequired?: boolean;
  isPlaceholderValue?: boolean;
  isInvalidConfiguration?: boolean;
  lastRetrievedAt?: string | number | null;
  nowMs?: number;
  delayedThresholdMs?: number;
  staleThresholdMs?: number;
}

const DEFAULT_DELAYED_MS = 2 * 60 * 1000; // 2 minutes
const DEFAULT_STALE_MS = 10 * 60 * 1000; // 10 minutes

export function deriveFreshnessStatus(opts: DeriveFreshnessOptions): DataFreshnessStatus {
  const {
    isLoading = false,
    hasError = false,
    isLive = false,
    isLiveGrounded = false,
    isCached = false,
    isEstimated = false,
    isCalculatedEstimate = false,
    isConfigurationRequired = false,
    isPlaceholderValue = false,
    isInvalidConfiguration = false,
    lastRetrievedAt = null,
    nowMs = Date.now(),
    delayedThresholdMs = DEFAULT_DELAYED_MS,
    staleThresholdMs = DEFAULT_STALE_MS,
  } = opts;

  if (isLoading && !lastRetrievedAt) {
    return "CONNECTING";
  }

  if (isInvalidConfiguration) {
    return "INVALID_CONFIGURATION";
  }

  if (isPlaceholderValue) {
    return "PLACEHOLDER_VALUE";
  }

  if (isConfigurationRequired) {
    return "CONFIGURATION_REQUIRED";
  }

  if (hasError) {
    return "ERROR";
  }

  if (lastRetrievedAt === null || lastRetrievedAt === undefined || lastRetrievedAt === "") {
    return "DISCONNECTED";
  }

  const tsMs =
    typeof lastRetrievedAt === "number"
      ? lastRetrievedAt
      : Date.parse(String(lastRetrievedAt));

  if (Number.isNaN(tsMs)) {
    return isCached
      ? "CACHED"
      : isLiveGrounded
      ? "LIVE_GROUNDED"
      : isCalculatedEstimate
      ? "CALCULATED_ESTIMATE"
      : isEstimated
      ? "DELAYED"
      : isLive
      ? "LIVE"
      : "DISCONNECTED";
  }

  const ageMs = Math.max(0, nowMs - tsMs);

  if (ageMs >= staleThresholdMs) {
    return "STALE";
  }

  if (isCached) {
    return "CACHED";
  }

  if (isLiveGrounded) {
    return "LIVE_GROUNDED";
  }

  if (isCalculatedEstimate) {
    return "CALCULATED_ESTIMATE";
  }

  if (isEstimated || !isLive || ageMs >= delayedThresholdMs) {
    return "DELAYED";
  }

  return "LIVE";
}

export function formatFreshnessTimestamp(ts: string | number | null | undefined): string {
  if (ts === null || ts === undefined || ts === "") {
    return "Never retrieved";
  }
  const date = typeof ts === "number" ? new Date(ts) : new Date(String(ts));
  if (Number.isNaN(date.getTime())) {
    return String(ts);
  }
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function getFreshnessBadgeClasses(
  status: DataFreshnessStatus,
  surface: "auto" | "dark" = "auto"
): string {
  const isDark = surface === "dark";
  switch (status) {
    case "LIVE":
      return isDark
        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
        : "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/40";
    case "LIVE_GROUNDED":
      return isDark
        ? "bg-teal-500/15 text-teal-300 border-teal-500/40"
        : "bg-teal-500/15 text-teal-800 dark:text-teal-300 border-teal-500/40";
    case "DELAYED":
      return isDark
        ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
        : "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40";
    case "CONFIGURATION_REQUIRED":
    case "PLACEHOLDER_VALUE":
      return isDark
        ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
        : "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40";
    case "INVALID_CONFIGURATION":
      return isDark
        ? "bg-rose-500/15 text-rose-300 border-rose-500/40"
        : "bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/40";
    case "CALCULATED_ESTIMATE":
      return isDark
        ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/40"
        : "bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 border-indigo-500/40";
    case "CACHED":
      return isDark
        ? "bg-sky-500/15 text-sky-300 border-sky-500/40"
        : "bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/40";
    case "STALE":
      return isDark
        ? "bg-orange-500/15 text-orange-300 border-orange-500/40"
        : "bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/40";
    case "CONNECTING":
      return isDark
        ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/40"
        : "bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border-cyan-500/40";
    case "ERROR":
      return isDark
        ? "bg-rose-500/15 text-rose-300 border-rose-500/40"
        : "bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/40";
    case "DISCONNECTED":
    default:
      return isDark
        ? "bg-slate-800 text-slate-300 border-slate-700"
        : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700";
  }
}

export function getFreshnessActionLabel(
  status: DataFreshnessStatus,
  isRefreshing: boolean = false
): string {
  if (isRefreshing) {
    return "Refreshing...";
  }
  if (status === "ERROR" || status === "DISCONNECTED") {
    return "Retry";
  }
  return "Refresh";
}
