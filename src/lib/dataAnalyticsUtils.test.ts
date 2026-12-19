import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseCsvOrJsonDataset,
  computeDatasetColumnStats,
  buildChartSeriesFromDataset,
  ANALYTICS_SAMPLE_DATASETS,
} from "./dataAnalyticsUtils.ts";

describe("dataAnalyticsUtils", () => {
  it("keeps illustrative quarterly sample dataset aligned with 2026 quarters", () => {
    const quarterly = ANALYTICS_SAMPLE_DATASETS.find((d) => d.id === "quarterly-ops");
    assert.ok(quarterly);
    const parsed = parseCsvOrJsonDataset(quarterly.rawText);
    assert.equal(parsed.rows.length, 4);
    assert.equal(parsed.rows.every((r) => String(r.Quarter).endsWith("2026")), true);
  });

  it("parses CSV with quoted fields and commas accurately", () => {
    const csv = `City,Revenue,Notes\n"New Delhi, India",1200,"Primary ""hub"" zone"\nBengaluru,1800,South hub`;
    const parsed = parseCsvOrJsonDataset(csv);
    assert.equal(parsed.format, "csv");
    assert.deepEqual(parsed.headers, ["City", "Revenue", "Notes"]);
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0].City, "New Delhi, India");
    assert.equal(parsed.rows[0].Revenue, 1200);
    assert.equal(parsed.rows[0].Notes, 'Primary "hub" zone');
  });

  it("parses JSON arrays and computes descriptive statistics accurately", () => {
    const json = JSON.stringify([
      { item: "A", score: 10 },
      { item: "B", score: 20 },
      { item: "C", score: 30 },
      { item: "D", score: 40 },
    ]);
    const parsed = parseCsvOrJsonDataset(json);
    assert.equal(parsed.format, "json");
    const stats = computeDatasetColumnStats(parsed.headers, parsed.rows);
    const scoreStat = stats.find((s) => s.column === "score");
    assert.equal(scoreStat?.type, "numeric");
    assert.equal(scoreStat?.min, 10);
    assert.equal(scoreStat?.max, 40);
    assert.equal(scoreStat?.mean, 25);
    assert.equal(scoreStat?.median, 25);
    assert.ok(scoreStat && Math.abs((scoreStat.stdDev ?? 0) - 11.1803) < 0.01);

    const series = buildChartSeriesFromDataset({
      rows: parsed.rows,
      labelCol: "item",
      valueCol: "score",
    });
    assert.equal(series.length, 4);
    assert.deepEqual(series[0], { label: "A", value: 10 });
  });
});
