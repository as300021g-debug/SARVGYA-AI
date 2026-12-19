import type { ChartDataPoint } from "../components/visual/types";

export interface ParsedDataset {
  headers: string[];
  rows: Array<Record<string, string | number | null>>;
  format: "csv" | "json";
  error?: string;
}

export interface ColumnStatSummary {
  column: string;
  type: "numeric" | "categorical";
  nonNullCount: number;
  uniqueCount: number;
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  stdDev?: number;
  topCategory?: string;
}

function coerceCell(raw: string): string | number | null {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed.toLowerCase() === "null" || trimmed.toLowerCase() === "nan") {
    return null;
  }
  const normalizedNum = trimmed.replace(/,/g, "");
  if (/^-?\d+(\.\d+)?$/.test(normalizedNum)) {
    const num = Number(normalizedNum);
    if (Number.isFinite(num)) return num;
  }
  return trimmed;
}

function splitCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        currentRow.push(currentField);
        currentField = "";
      } else if (ch === "\r" && next === "\n") {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = "";
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

export function parseCsvOrJsonDataset(rawText: string): ParsedDataset {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) {
    return { headers: [], rows: [], format: "csv", error: "Dataset input is empty." };
  }

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.data)
        ? parsed.data
        : Array.isArray(parsed?.rows)
        ? parsed.rows
        : null;

      if (!arr || arr.length === 0) {
        return {
          headers: [],
          rows: [],
          format: "json",
          error: "JSON must be a non-empty array of row objects.",
        };
      }

      const headerSet = new Set<string>();
      for (const item of arr) {
        if (item && typeof item === "object" && !Array.isArray(item)) {
          Object.keys(item).forEach((k) => headerSet.add(k));
        }
      }
      const headers = Array.from(headerSet);
      const rows = arr
        .filter((item: any) => item && typeof item === "object" && !Array.isArray(item))
        .map((item: any) => {
          const row: Record<string, string | number | null> = {};
          for (const h of headers) {
            const val = item[h];
            if (val === undefined || val === null || val === "") {
              row[h] = null;
            } else if (typeof val === "number" && Number.isFinite(val)) {
              row[h] = val;
            } else {
              row[h] = String(val);
            }
          }
          return row;
        });

      return { headers, rows, format: "json" };
    } catch (err: any) {
      return {
        headers: [],
        rows: [],
        format: "json",
        error: `Invalid JSON dataset: ${err?.message || "parse error"}`,
      };
    }
  }

  const grid = splitCsvLines(trimmed);
  if (grid.length < 2) {
    return {
      headers: [],
      rows: [],
      format: "csv",
      error: "CSV must include a header row and at least one data row.",
    };
  }

  const headers = grid[0].map((h, idx) => h.trim() || `Column_${idx + 1}`);
  const rows = grid.slice(1).map((cells) => {
    const obj: Record<string, string | number | null> = {};
    headers.forEach((h, i) => {
      obj[h] = coerceCell(cells[i] ?? "");
    });
    return obj;
  });

  return { headers, rows, format: "csv" };
}

export function computeDatasetColumnStats(
  headers: string[],
  rows: Array<Record<string, string | number | null>>
): ColumnStatSummary[] {
  return headers.map((col) => {
    const values = rows.map((r) => r[col]).filter((v) => v !== null && v !== undefined && v !== "");
    const numericVals = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const uniqueSet = new Set(values.map((v) => String(v)));

    if (values.length > 0 && numericVals.length === values.length) {
      const sorted = [...numericVals].sort((a, b) => a - b);
      const count = sorted.length;
      const sum = sorted.reduce((acc, v) => acc + v, 0);
      const mean = sum / count;
      const mid = Math.floor(count / 2);
      const median = count % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
      const variance = sorted.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / count;
      const stdDev = Math.sqrt(variance);

      return {
        column: col,
        type: "numeric",
        nonNullCount: count,
        uniqueCount: uniqueSet.size,
        min: Number(sorted[0].toFixed(4)),
        max: Number(sorted[count - 1].toFixed(4)),
        mean: Number(mean.toFixed(4)),
        median: Number(median.toFixed(4)),
        stdDev: Number(stdDev.toFixed(4)),
      };
    }

    const freq = new Map<string, number>();
    for (const v of values) {
      const key = String(v);
      freq.set(key, (freq.get(key) || 0) + 1);
    }
    let topCategory: string | undefined;
    let topCount = 0;
    for (const [k, c] of freq.entries()) {
      if (c > topCount) {
        topCount = c;
        topCategory = `${k} (${c})`;
      }
    }

    return {
      column: col,
      type: "categorical",
      nonNullCount: values.length,
      uniqueCount: uniqueSet.size,
      topCategory,
    };
  });
}

export function buildChartSeriesFromDataset(params: {
  rows: Array<Record<string, string | number | null>>;
  labelCol: string;
  valueCol: string;
  maxPoints?: number;
}): ChartDataPoint[] {
  const limit = params.maxPoints ?? 16;
  const points: ChartDataPoint[] = [];

  for (let i = 0; i < params.rows.length && points.length < limit; i++) {
    const row = params.rows[i];
    const rawVal = row[params.valueCol];
    const numVal = typeof rawVal === "number" ? rawVal : Number(rawVal);
    if (!Number.isFinite(numVal)) continue;

    const rawLabel = row[params.labelCol];
    const label = rawLabel !== null && rawLabel !== undefined && String(rawLabel).trim() !== ""
      ? String(rawLabel).trim()
      : `Row ${i + 1}`;

    points.push({
      label,
      value: Number(numVal.toFixed(2)),
    });
  }

  return points;
}

export const ANALYTICS_SAMPLE_DATASETS: Array<{
  id: string;
  title: string;
  description: string;
  rawText: string;
}> = [
  {
    id: "cloud-benchmarks",
    title: "Sample: Regional Latency & Throughput CSV (Illustrative)",
    description: "Illustrative latency and throughput CSV for instant parsing verification.",
    rawText: [
      "Region,MedianLatencyMs,ThroughputRPS,ErrorRatePct",
      "us-east1,28,1420,0.08",
      "us-west1,34,1190,0.11",
      "europe-west1,41,1050,0.09",
      "asia-south1,31,1340,0.07",
      "asia-southeast1,29,1380,0.06",
      "southamerica-east1,58,740,0.18",
    ].join("\n"),
  },
  {
    id: "quarterly-ops",
    title: "Sample: Quarterly Revenue & Cost JSON (Illustrative)",
    description: "Illustrative quarterly metrics in JSON object array format.",
    rawText: JSON.stringify(
      [
        { Quarter: "Q1 2026", RevenueUSD: 145000, OperatingCostUSD: 98000, ActiveUsers: 4120 },
        { Quarter: "Q2 2026", RevenueUSD: 182000, OperatingCostUSD: 112000, ActiveUsers: 5390 },
        { Quarter: "Q3 2026", RevenueUSD: 219000, OperatingCostUSD: 129000, ActiveUsers: 6810 },
        { Quarter: "Q4 2026", RevenueUSD: 264000, OperatingCostUSD: 148000, ActiveUsers: 8450 },
      ],
      null,
      2
    ),
  },
];
