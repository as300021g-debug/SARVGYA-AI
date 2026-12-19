// ============================================================================
// SARVAGYA AI — SSRF-SAFE WEB EXTRACTOR, LIVE MARKETS & GOOGLE ECOSYSTEM BRIDGE
// (`src/server/ecosystemBridge.ts`)
// ============================================================================

import { URL } from "url";
import dns from "dns/promises";
import net from "net";
import { GoogleGenAI } from "@google/genai";

// 1. SSRF Protection: Reject localhost, loopback, link-local, and RFC1918 private IPs
function isPrivateIP(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 0) return true;
  } else if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (
      normalized === "::1" ||
      normalized.startsWith("fe80:") ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd")
    ) {
      return true;
    }
  }
  return false;
}

export class SsrfBlockedError extends Error {
  public readonly statusCode = 403;
  public readonly code = "SSRF_BLOCKED";
  constructor(message: string) {
    super(message);
    this.name = "SsrfBlockedError";
  }
}

export class InvalidUrlError extends Error {
  public readonly statusCode = 400;
  public readonly code = "INVALID_URL";
  constructor(message: string) {
    super(message);
    this.name = "InvalidUrlError";
  }
}

export class UpstreamFetchError extends Error {
  public readonly statusCode = 502;
  public readonly code = "UPSTREAM_FETCH_ERROR";
  constructor(message: string) {
    super(message);
    this.name = "UpstreamFetchError";
  }
}

export function classifyUrlFetchError(err: unknown): { status: number; message: string; code: string } {
  if (err instanceof SsrfBlockedError) {
    return { status: 403, message: err.message, code: err.code };
  }
  if (err instanceof InvalidUrlError) {
    return { status: 400, message: err.message, code: err.code };
  }
  if (err instanceof UpstreamFetchError) {
    return { status: 502, message: err.message, code: err.code };
  }
  const msg = err instanceof Error ? err.message : String(err || "Failed to fetch URL.");
  const lower = msg.toLowerCase();
  if (lower.includes("ssrf") || lower.includes("loopback") || lower.includes("private")) {
    return { status: 403, message: msg, code: "SSRF_BLOCKED" };
  }
  if (lower.includes("invalid url") || lower.includes("http/https") || lower.includes("protocol")) {
    return { status: 400, message: msg, code: "INVALID_URL" };
  }
  return { status: 502, message: msg, code: "UPSTREAM_FETCH_ERROR" };
}

export async function validatePublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new InvalidUrlError("Invalid URL syntax. Provide a complete HTTP/HTTPS URL.");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new InvalidUrlError("Only HTTP/HTTPS protocols are permitted.");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    isPrivateIP(host.replace(/^\[|\]$/g, ""))
  ) {
    throw new SsrfBlockedError(
      "Access to private, loopback, or internal network addresses is strictly blocked (SSRF Protection)."
    );
  }

  let addresses: Array<{ address: string; family: number }> = [];
  try {
    addresses = await dns.lookup(parsed.hostname, { all: true });
  } catch (dnsErr: any) {
    throw new UpstreamFetchError(
      `DNS lookup failed for "${parsed.hostname}": ${dnsErr?.message || "host unreachable"}`
    );
  }

  for (const addr of addresses) {
    if (isPrivateIP(addr.address)) {
      throw new SsrfBlockedError(
        "Access to private, loopback, or internal network addresses is strictly blocked (SSRF Protection)."
      );
    }
  }
  return parsed;
}

export async function fetchUrlSafely(rawUrl: string): Promise<{
  title: string;
  textContent: string;
  finalUrl: string;
  retrievedAt: string;
  sourceTimestamp: string | null;
}> {
  let currentUrl = (await validatePublicHttpUrl(rawUrl)).toString();
  let res: globalThis.Response | null = null;
  const maxRedirects = 5;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      res = await fetch(currentUrl, {
        signal: controller.signal,
        redirect: "manual",
        headers: { "User-Agent": "SARVAGYA-AI-Research-Bot/2.5" },
      });
    } catch (netErr: any) {
      clearTimeout(timer);
      throw new UpstreamFetchError(`Upstream fetch failed: ${netErr?.message || "network timeout"}`);
    }
    clearTimeout(timer);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) {
        throw new UpstreamFetchError(`Remote server returned HTTP ${res.status} redirect without Location header`);
      }
      if (hop === maxRedirects) {
        throw new UpstreamFetchError(`Exceeded maximum safe redirect hops (${maxRedirects})`);
      }
      const nextUrl = new URL(location, currentUrl).toString();
      const validatedNext = await validatePublicHttpUrl(nextUrl);
      currentUrl = validatedNext.toString();
      continue;
    }
    break;
  }

  if (!res) {
    throw new UpstreamFetchError("No upstream response received.");
  }
  if (!res.ok) throw new UpstreamFetchError(`Remote server returned HTTP ${res.status}`);

  const contentLength = Number(res.headers.get("content-length") || 0);
  if (contentLength > 5_000_000) {
    throw new UpstreamFetchError(`Remote payload exceeds 5MB safety cap (${contentLength} bytes)`);
  }

  const html = (await res.text()).slice(0, 250000); // Cap payload at 250KB
  const parsedFinal = new URL(res.url || currentUrl);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : parsedFinal.hostname;
  const textContent = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 12000);

  return {
    title,
    textContent,
    finalUrl: res.url || currentUrl,
    retrievedAt: new Date().toISOString(),
    sourceTimestamp: res.headers.get("last-modified") || res.headers.get("date") || null,
  };
}

// 2. Live Stock & Crypto Market OHLCV Telemetry Fetcher
export async function fetchLiveMarketTelemetry(symbol: string, ai: GoogleGenAI, model: string = "gemini-flash-lite-latest") {
  const cleanSymbol = symbol.trim().toUpperCase();

  // Attempt live Yahoo Finance public chart API for real OHLCV candles
  const chartUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanSymbol)}?interval=15m&range=5d`;
  let candles: Array<{ time: string; open: number; high: number; low: number; close: number; volume: number }> = [];
  let latestPrice: number | null = null;
  let currency = "USD";

  try {
    const res = await fetch(chartUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (res.ok) {
      const data: any = await res.json();
      const result = data.chart?.result?.[0];
      if (result) {
        currency = result.meta?.currency || "USD";
        latestPrice = result.meta?.regularMarketPrice ?? null;
        const timestamps: number[] = result.timestamp || [];
        const quote = result.indicators?.quote?.[0] || {};
        candles = timestamps
          .map((ts, idx) => ({
            time: new Date(ts * 1000).toISOString().slice(5, 16).replace("T", " "),
            open: Number((quote.open?.[idx] ?? 0).toFixed(2)),
            high: Number((quote.high?.[idx] ?? 0).toFixed(2)),
            low: Number((quote.low?.[idx] ?? 0).toFixed(2)),
            close: Number((quote.close?.[idx] ?? 0).toFixed(2)),
            volume: Number(quote.volume?.[idx] ?? 0),
          }))
          .filter((c) => c.close > 0)
          .slice(-40);
      }
    }
  } catch {
    // Proceed to Gemini Search Grounding for real-time fundamentals
  }

  // Grounded Google Finance & Analyst Synthesis
  const groundedResp = await ai.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Retrieve the current real-time stock/asset price, day range, 52-week range, market cap, P/E ratio, and latest breaking financial news for ticker "${cleanSymbol}" via Google Finance and live financial feeds.`,
          },
        ]
      },
    ],
    config: { tools: [{ googleSearch: {} }], temperature: 0.2 },
  });

  const chunks = groundedResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sources = chunks
    .map((c: any) => (c.web ? { title: c.web.title, uri: c.web.uri } : null))
    .filter(Boolean);

  return {
    symbol: cleanSymbol,
    currency,
    latestPrice,
    dataOrigin: candles.length > 0 ? "LIVE_EXCHANGE_OHLCV_FEED" : "GROUNDED_GOOGLE_FINANCE_SEARCH",
    candles,
    analystSummary: groundedResp.text || "",
    sources,
    timestamp: new Date().toISOString(),
  };
}

// 3. Complete Google LLC & Alphabet Inc. 10-Sector Ecosystem Hub Dispatcher
export const GOOGLE_ECOSYSTEM_APPS = [
  // 1. Search, Discovery & Reference
  { id: "search", name: "Google Search", category: "Search & Reference", url: "https://www.google.com" },
  { id: "lens", name: "Google Lens", category: "Search & Reference", url: "https://lens.google" },
  { id: "scholar", name: "Google Scholar", category: "Search & Reference", url: "https://scholar.google.com" },
  { id: "books", name: "Google Books", category: "Search & Reference", url: "https://books.google.com" },
  { id: "patents", name: "Google Patents", category: "Search & Reference", url: "https://patents.google.com" },
  { id: "dataset-search", name: "Google Dataset Search", category: "Search & Reference", url: "https://datasetsearch.research.google.com" },
  { id: "finance", name: "Google Finance", category: "Search & Reference", url: "https://www.google.com/finance" },
  { id: "news", name: "Google News", category: "Search & Reference", url: "https://news.google.com" },
  { id: "arts-culture", name: "Google Arts & Culture", category: "Search & Reference", url: "https://artsandculture.google.com" },
  { id: "trends", name: "Google Trends & Alerts", category: "Search & Reference", url: "https://trends.google.com" },

  // 2. Artificial Intelligence & Research
  { id: "gemini", name: "Google Gemini (Live, Canvas & Code Assist)", category: "AI & Research", url: "https://gemini.google.com" },
  { id: "deepmind", name: "Google DeepMind", category: "AI & Research", url: "https://deepmind.google" },
  { id: "notebooklm", name: "NotebookLM (Gemini Notebook)", category: "AI & Research", url: "https://notebooklm.google" },
  { id: "labs", name: "Google Labs & Flow", category: "AI & Research", url: "https://labs.google" },
  { id: "kaggle", name: "Kaggle", category: "AI & Research", url: "https://www.kaggle.com" },
  { id: "aistudio", name: "Google AI Studio", category: "AI & Research", url: "https://aistudio.google.com" },

  // 3. Productivity, Workspace & Communication
  { id: "keep", name: "Google Keep", category: "Productivity & Workspace", url: "https://keep.google.com" },
  { id: "gmail", name: "Gmail", category: "Productivity & Workspace", url: "https://mail.google.com" },
  { id: "calendar", name: "Google Calendar", category: "Productivity & Workspace", url: "https://calendar.google.com" },
  { id: "drive", name: "Google Drive", category: "Productivity & Workspace", url: "https://drive.google.com" },
  { id: "docs", name: "Google Docs", category: "Productivity & Workspace", url: "https://docs.google.com" },
  { id: "sheets", name: "Google Sheets", category: "Productivity & Workspace", url: "https://sheets.google.com" },
  { id: "slides", name: "Google Slides", category: "Productivity & Workspace", url: "https://slides.google.com" },
  { id: "forms", name: "Google Forms", category: "Productivity & Workspace", url: "https://docs.google.com/forms" },
  { id: "vids", name: "Google Vids, Drawings & Sites", category: "Productivity & Workspace", url: "https://workspace.google.com" },
  { id: "meet", name: "Google Meet, Chat & Voice", category: "Productivity & Workspace", url: "https://meet.google.com" },
  { id: "classroom", name: "Classroom, Photomath, Socratic, Blogger & Fonts", category: "Productivity & Workspace", url: "https://classroom.google.com" },
  { id: "translate", name: "Contacts, Photos, Translate, Gboard & Authenticator", category: "Productivity & Workspace", url: "https://translate.google.com" },

  // 4. Media, Video & Entertainment
  { id: "youtube", name: "YouTube (Music, TV, Kids & Shorts)", category: "Media & Entertainment", url: "https://www.youtube.com" },
  { id: "play", name: "Google Play & Google TV", category: "Media & Entertainment", url: "https://play.google.com" },

  // 5. Maps, Navigation & Travel
  { id: "maps", name: "Google Maps & Google Earth", category: "Maps & Travel", url: "https://maps.google.com" },
  { id: "waze", name: "Waze", category: "Maps & Travel", url: "https://www.waze.com" },
  { id: "flights", name: "Google Travel & Flights", category: "Maps & Travel", url: "https://www.google.com/travel/flights" },

  // 6. Operating Systems, Browsers & Platforms
  { id: "android", name: "Android (Auto, TV & Wear OS)", category: "OS & Platforms", url: "https://www.android.com" },
  { id: "chrome", name: "Google Chrome & Chromium", category: "OS & Platforms", url: "https://www.google.com/chrome" },
  { id: "chromeos", name: "ChromeOS & Fuchsia", category: "OS & Platforms", url: "https://chromeos.google" },
  { id: "wallet", name: "Google Pay & Wallet", category: "OS & Platforms", url: "https://wallet.google" },
  { id: "fi", name: "Google Fi Wireless & Google Fiber", category: "OS & Platforms", url: "https://fi.google.com" },

  // 7. Hardware & Consumer Devices
  { id: "pixel", name: "Google Pixel (Phones, Watch, Tablet & Buds)", category: "Hardware & Devices", url: "https://store.google.com" },
  { id: "nest", name: "Google Nest Smart Home", category: "Hardware & Devices", url: "https://home.google.com" },
  { id: "fitbit", name: "Fitbit", category: "Hardware & Devices", url: "https://www.fitbit.com" },
  { id: "chromecast", name: "Chromecast & Titan Security", category: "Hardware & Devices", url: "https://support.google.com/chromecast" },

  // 8. Advertising, Marketing & Analytics
  { id: "ads", name: "Google Ads & Local Service Ads", category: "Advertising & Analytics", url: "https://ads.google.com" },
  { id: "adsense", name: "Google AdSense & AdMob", category: "Advertising & Analytics", url: "https://adsense.google.com" },
  { id: "gmp", name: "Google Marketing Platform & Ad Manager", category: "Advertising & Analytics", url: "https://marketingplatform.google.com" },
  { id: "analytics", name: "Google Analytics, Tag Manager & Search Console", category: "Advertising & Analytics", url: "https://analytics.google.com" },
  { id: "business-profile", name: "Google Business Profile & Pointy", category: "Advertising & Analytics", url: "https://www.google.com/business" },

  // 9. Cloud, Developer Tools & Cybersecurity
  { id: "cloud", name: "Google Cloud Platform (GCP)", category: "Cloud & Cybersecurity", url: "https://cloud.google.com" },
  { id: "bigquery", name: "BigQuery, Looker, Alooma & AppSheet", category: "Cloud & Cybersecurity", url: "https://cloud.google.com/bigquery" },
  { id: "firebase", name: "Go, Dart, Flutter, Firebase, TensorFlow, Angular & Bazel", category: "Cloud & Cybersecurity", url: "https://firebase.google.com" },
  { id: "security", name: "Mandiant, Wiz, VirusTotal, reCAPTCHA & Safe Browsing", category: "Cloud & Cybersecurity", url: "https://www.virustotal.com" },

  // 10. Alphabet Subsidiaries & Other Bets
  { id: "waymo", name: "Waymo", category: "Alphabet Other Bets", url: "https://waymo.com" },
  { id: "wing", name: "Wing", category: "Alphabet Other Bets", url: "https://wing.com" },
  { id: "verily", name: "Verily & Calico", category: "Alphabet Other Bets", url: "https://verily.com" },
  { id: "isomorphic", name: "Isomorphic Labs", category: "Alphabet Other Bets", url: "https://isomorphiclabs.com" },
  { id: "moonshot-x", name: "X (The Moonshot Factory) & Tidal", category: "Alphabet Other Bets", url: "https://x.company" },
  { id: "gv-capitalg", name: "GV & CapitalG", category: "Alphabet Other Bets", url: "https://www.gv.com" },
];

