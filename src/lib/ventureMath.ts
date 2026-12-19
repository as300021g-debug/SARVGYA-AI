export interface VentureEconomicsInput {
  monthlyCustomers: number;
  arpuUsd: number;
  cacUsd: number;
  monthlyChurnPct: number;
}

export interface VentureEconomicsResult {
  mrr: number;
  arr: number;
  ltv: number;
  ltvCacRatio: number;
  paybackMonths: number;
  annualRetentionPct: number;
}

export function computeVentureEconomics(input: VentureEconomicsInput): VentureEconomicsResult {
  const customers = Math.max(0, Number.isFinite(input.monthlyCustomers) ? input.monthlyCustomers : 0);
  const arpu = Math.max(0, Number.isFinite(input.arpuUsd) ? input.arpuUsd : 0);
  const cac = Math.max(0, Number.isFinite(input.cacUsd) ? input.cacUsd : 0);
  const churn = Math.max(0.1, Math.min(99, Number.isFinite(input.monthlyChurnPct) ? input.monthlyChurnPct : 0.1));

  const churnRate = churn / 100;
  const mrr = Math.round(customers * arpu);
  const arr = mrr * 12;
  const ltv = Math.round(arpu / churnRate);
  const ltvCacRatio = cac > 0 ? parseFloat((ltv / cac).toFixed(2)) : 0;
  const paybackMonths = arpu > 0 ? parseFloat((cac / arpu).toFixed(1)) : 0;
  const annualRetentionPct = parseFloat((Math.pow(1 - churnRate, 12) * 100).toFixed(1));

  return {
    mrr,
    arr,
    ltv,
    ltvCacRatio,
    paybackMonths,
    annualRetentionPct,
  };
}

export function formatCurrencyCompact(usd: number): string {
  if (!Number.isFinite(usd)) return "$0";
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(2)}M`;
  if (usd >= 1_000) return `$${(usd / 1_000).toFixed(1)}K`;
  return `$${Math.round(usd).toLocaleString("en-US")}`;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
