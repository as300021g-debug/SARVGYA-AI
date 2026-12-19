import test from "node:test";
import assert from "node:assert/strict";
import { computeVentureEconomics, formatCurrencyCompact, haversineKm } from "./ventureMath";

test("computeVentureEconomics computes MRR, ARR, LTV:CAC, and Payback Months", () => {
  const res = computeVentureEconomics({
    monthlyCustomers: 250,
    arpuUsd: 400,
    cacUsd: 1200,
    monthlyChurnPct: 2.5,
  });

  assert.equal(res.mrr, 100_000);
  assert.equal(res.arr, 1_200_000);
  assert.equal(res.ltv, 16_000);
  assert.equal(res.ltvCacRatio, 13.33);
  assert.equal(res.paybackMonths, 3.0);
  assert.ok(res.annualRetentionPct > 70 && res.annualRetentionPct < 75);
});

test("computeVentureEconomics clamps invalid/zero inputs safely", () => {
  const res = computeVentureEconomics({
    monthlyCustomers: -10,
    arpuUsd: 0,
    cacUsd: 500,
    monthlyChurnPct: 0,
  });
  assert.equal(res.mrr, 0);
  assert.equal(res.arr, 0);
  assert.equal(res.paybackMonths, 0);
});

test("formatCurrencyCompact formats millions and thousands cleanly", () => {
  assert.equal(formatCurrencyCompact(2_450_000), "$2.45M");
  assert.equal(formatCurrencyCompact(84_200), "$84.2K");
  assert.equal(formatCurrencyCompact(420), "$420");
});

test("haversineKm measures real geospatial distance accurately", () => {
  const same = haversineKm(28.6139, 77.209, 28.6139, 77.209);
  assert.equal(same, 0);

  // New Delhi to Agra (~180 km geodesic)
  const delToAgr = haversineKm(28.6139, 77.209, 27.1767, 78.0081);
  assert.ok(delToAgr > 165 && delToAgr < 195);
});
