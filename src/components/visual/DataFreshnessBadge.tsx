import React from "react";
import { RefreshCw, AlertCircle, Radio, KeyRound, Clock } from "lucide-react";
import {
  DataFreshnessStatus,
  formatFreshnessTimestamp,
  getFreshnessBadgeClasses,
  getFreshnessActionLabel,
} from "../../lib/freshnessUtils";

export interface DataFreshnessBadgeProps {
  status: DataFreshnessStatus;
  source: string;
  lastRetrievedAt: string | number | null;
  error?: string | null;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  compact?: boolean;
  surface?: "auto" | "dark";
  className?: string;
}

export const DataFreshnessBadge: React.FC<DataFreshnessBadgeProps> = ({
  status,
  source,
  lastRetrievedAt,
  error,
  onRefresh,
  isRefreshing = false,
  compact = false,
  surface = "auto",
  className = "",
}) => {
  const formattedTime = formatFreshnessTimestamp(lastRetrievedAt);
  const badgeClasses = getFreshnessBadgeClasses(status, surface);
  const isDarkSurface = surface === "dark";

  return (
    <div
      className={`flex flex-wrap items-center gap-2 text-[11px] font-mono ${className}`}
      data-freshness-status={status}
    >
      <span
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-bold tracking-wide ${badgeClasses}`}
        title={`Data Source: ${source} | Last Retrieval: ${formattedTime}`}
      >
        {status === "CONFIGURATION_REQUIRED" || status === "PLACEHOLDER_VALUE" ? (
          <KeyRound className="w-3 h-3" />
        ) : status === "INVALID_CONFIGURATION" ? (
          <AlertCircle className="w-3 h-3" />
        ) : status === "CALCULATED_ESTIMATE" ? (
          <Clock className="w-3 h-3" />
        ) : (
          <Radio className={`w-3 h-3 ${status === "LIVE" ? "animate-pulse" : ""}`} />
        )}
        <span>{status}</span>
      </span>

      <span
        className={`${isDarkSurface ? "text-slate-300" : "text-slate-600 dark:text-slate-400"} truncate max-w-[240px] sm:max-w-[460px] lg:max-w-none`}
        title={source}
      >
        Source: <strong className={`${isDarkSurface ? "text-slate-100" : "text-slate-800 dark:text-slate-200"} font-medium`}>{source}</strong>
      </span>

      {!compact && (
        <span className={`${isDarkSurface ? "text-slate-400" : "text-slate-500 dark:text-slate-400"} tabular-nums`}>
          Retrieved: {formattedTime}
        </span>
      )}

      {error && (
        <span className={`inline-flex items-center gap-1 ${isDarkSurface ? "text-rose-300" : "text-rose-600 dark:text-rose-300"} font-sans`}>
          <AlertCircle className="w-3 h-3 shrink-0" />
          <span className="truncate max-w-[280px]" title={error}>{error}</span>
        </span>
      )}

      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          aria-label={`Refresh ${source}`}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border disabled:opacity-50 transition ${
            isDarkSurface
              ? "border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200"
              : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
          }`}
        >
          <RefreshCw className={`w-3 h-3 ${isRefreshing ? "animate-spin" : ""}`} />
          <span>{getFreshnessActionLabel(status, isRefreshing)}</span>
        </button>
      )}
    </div>
  );
};
