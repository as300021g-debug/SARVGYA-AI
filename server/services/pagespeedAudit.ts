export interface PageSpeedScores {
  performance: number | null;
  accessibility: number | null;
  bestPractices: number | null;
  seo: number | null;
}

export interface PageSpeedMetrics {
  firstContentfulPaint: string;
  largestContentfulPaint: string;
  cumulativeLayoutShift: string;
  totalBlockingTime: string;
  speedIndex: string;
}

export interface PageSpeedAuditResult {
  success: true;
  probeSource: "google-pagespeed-insights-v5" | "live-http-dom-probe";
  note?: string;
  url: string;
  strategy: "mobile" | "desktop";
  fetchTime: string;
  scores: PageSpeedScores;
  metrics: PageSpeedMetrics;
}

export function auditHtmlTelemetry(params: {
  url: string;
  html: string;
  headers: Record<string, string>;
  ttfbMs: number;
  totalMs: number;
  byteLength: number;
  strategy: "mobile" | "desktop";
}): Omit<PageSpeedAuditResult, "success" | "probeSource" | "note"> {
  const { url, html, headers, ttfbMs, totalMs, byteLength, strategy } = params;
  const lower = html.toLowerCase();

  const hasTitle = /<title>[^<]{2,}<\/title>/i.test(html);
  const hasMetaDesc =
    /<meta[^>]+name=["']description["'][^>]+content=["'][^"']{5,}["']/i.test(html) ||
    /<meta[^>]+content=["'][^"']{5,}["'][^>]+name=["']description["']/i.test(html);
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(html);
  const hasLang = /<html[^>]+lang=["'][a-z-]{2,}["']/i.test(html);
  const hasH1 = /<h1[\s>]/i.test(html);
  const isHttps = url.startsWith("https://");
  const hasCompression = /gzip|br|deflate|zstd/i.test(headers["content-encoding"] || "");
  const hasSecHeaders = Boolean(
    headers["strict-transport-security"] ||
      headers["content-security-policy"] ||
      headers["x-frame-options"] ||
      headers["x-content-type-options"]
  );

  const imgTags = html.match(/<img\b[^>]*>/gi) || [];
  const imgsWithAlt = imgTags.filter((tag) => /\balt\s*=\s*["'][^"']*["']/i.test(tag)).length;
  const imgAltRatio = imgTags.length === 0 ? 1 : imgsWithAlt / imgTags.length;

  const scriptCount = (lower.match(/<script\b/g) || []).length;
  const externalCssCount = (lower.match(/<link[^>]+rel=["']stylesheet["']/gi) || []).length;

  // Performance derived transparently from measured TTFB, total HTML download latency, and asset density
  const budgetFactor = strategy === "mobile" ? 1.15 : 0.9;
  const effectiveLoadMs = Math.max(50, Math.round(totalMs * budgetFactor));
  let perfScore = 98;
  if (effectiveLoadMs > 2500) perfScore -= 35;
  else if (effectiveLoadMs > 1200) perfScore -= 20;
  else if (effectiveLoadMs > 600) perfScore -= 10;
  else if (effectiveLoadMs > 300) perfScore -= 4;
  if (byteLength > 350_000) perfScore -= 12;
  else if (byteLength > 150_000) perfScore -= 5;
  if (scriptCount > 15) perfScore -= 10;
  else if (scriptCount > 6) perfScore -= 4;
  if (!hasCompression && byteLength > 10_000) perfScore -= 6;
  perfScore = Math.max(15, Math.min(100, perfScore));

  let a11yScore = 70;
  if (hasLang) a11yScore += 10;
  if (hasViewport) a11yScore += 8;
  if (hasTitle) a11yScore += 4;
  a11yScore += Math.round(imgAltRatio * 8);
  a11yScore = Math.max(20, Math.min(100, a11yScore));

  let bpScore = 65;
  if (isHttps) bpScore += 18;
  if (hasSecHeaders) bpScore += 10;
  if (hasCompression) bpScore += 5;
  if (externalCssCount <= 6) bpScore += 2;
  bpScore = Math.max(25, Math.min(100, bpScore));

  let seoScore = 60;
  if (hasTitle) seoScore += 14;
  if (hasMetaDesc) seoScore += 12;
  if (hasViewport) seoScore += 6;
  if (hasH1) seoScore += 5;
  if (hasLang) seoScore += 3;
  seoScore = Math.max(20, Math.min(100, seoScore));

  const fmtSec = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
  const estFcpMs = Math.max(80, Math.round(ttfbMs + totalMs * 0.35 + externalCssCount * 25));
  const estLcpMs = Math.max(estFcpMs + 60, Math.round(totalMs * budgetFactor + (byteLength / 1024) * 1.4));
  const estTbtMs = Math.max(0, Math.round(scriptCount * 14));
  const estSiMs = Math.round((estFcpMs + estLcpMs) / 2);

  return {
    url,
    strategy,
    fetchTime: new Date().toISOString(),
    scores: {
      performance: perfScore,
      accessibility: a11yScore,
      bestPractices: bpScore,
      seo: seoScore,
    },
    metrics: {
      firstContentfulPaint: `${fmtSec(estFcpMs)} (TTFB ${Math.round(ttfbMs)} ms)`,
      largestContentfulPaint: `${fmtSec(estLcpMs)} (${(byteLength / 1024).toFixed(1)} KB HTML)`,
      cumulativeLayoutShift: imgTags.length > 0 && imgAltRatio < 1 ? "0.02 (est.)" : "0.00 (est.)",
      totalBlockingTime: `${estTbtMs} ms (${scriptCount} scripts)`,
      speedIndex: fmtSec(estSiMs),
    },
  };
}
