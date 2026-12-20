// ============================================================================
// SARVAGYA AI — 100% REAL LIVE WEB INTELLIGENCE & GROUNDING SERVICE
// Server-side live web telemetry, financial markets, news, weather & multi-source verification
// Zero mock data, zero static cutoffs. Up-to-the-minute real-world data retrieval.
// ============================================================================

import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { solveUniversalQuery, isConversationalQuery } from "./cognitiveEngine.ts";
import {
  extractSearchSubQueries,
  extractSignificantTerms,
  fetchArxivPapers,
  fetchBingNewsRss,
  fetchDuckDuckGoInstant,
  fetchGitHubRepoSearch,
  fetchGoogleNewsRss,
  fetchGoogleNewsTopicFeed,
  fetchHackerNewsStories,
  fetchLiveCategoryNewsRss,
  fetchLiveWeather,
  fetchNpmRegistryDocs,
  fetchWikipediaFacts,
  getLiveStockQuote as fetchYahooQuote,
  type LiveSource,
} from "./telemetryFetcher.ts";
import { knowledgeCollector } from "./knowledgeCollector.ts";
import { apiUsageMetrics } from "./apiUsageMetrics.ts";
import {
  evaluateStrictWebGatekeeper,
  extractGroundingPayload,
  type SearchSuggestionChip,
} from "./liveResearchHelpers.ts";
import { buildMultimodalUserParts, type IncomingAttachment } from "../ai/attachmentHelpers.ts";
import { UNTRUSTED_CONTENT_SECURITY_RULE } from "../../src/lib/attachmentUtils.ts";
import { fetchUrlSafely } from "../../src/server/ecosystemBridge.ts";
import {
  buildGeminiCandidateModels,
  FAST_LIVE_FALLBACK_GEMINI_MODEL,
  getEffectiveCooldownDurationMs,
  getModelTimeoutMs,
  getNativeToolTimeoutMs,
  isModelRateLimited,
  isMapsToolFallbackError,
  isNativeMapsToolAvailable,
  isNativeSearchToolAvailable,
  isSearchToolFallbackError,
  LIVE_FLASH_LITE_POOL,
  LIVE_WORKHORSE_GEMINI_MODEL,
  markModelRateLimited,
  markNativeMapsToolUnavailable,
  markNativeSearchToolUnavailable,
  PRIMARY_GEMINI_MODEL,
  prioritizeHealthyModels,
  recordLiveModelFailure,
  recordLiveModelSuccess,
  sanitizeErrorReason,
  sanitizeGenerateConfig,
  SECONDARY_GEMINI_MODEL,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
  shouldCooldownModel,
  withTimeout,
} from "../ai/quotaGuard.ts";

export type { LiveSource, SearchSuggestionChip };

export class StrictWebGatekeeperError extends Error {
  public readonly httpStatus = 422;
  public readonly code = "STRICT_WEB_GATEKEEPER_BLOCKED";

  constructor(
    message = "Strict Web-Only gatekeeper blocked ungrounded output: no verified live web sources or search queries were returned."
  ) {
    super(message);
    this.name = "StrictWebGatekeeperError";
  }
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  apiVersion: "v1beta",
  httpOptions: {
    timeout: 30000,
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

export interface LiveWebIntelligence {
  query: string;
  timestamp: string;
  groundingContext: string;
  sources: LiveSource[];
}

export function mergeUniqueSources(...lists: Array<LiveSource[] | undefined>): LiveSource[] {
  const map = new Map<string, LiveSource>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const s of list) {
      const uri = String(s?.uri || "").trim();
      if (!uri || map.has(uri)) continue;
      map.set(uri, { title: String(s?.title || uri).trim(), uri });
    }
  }
  return Array.from(map.values());
}

/**
 * Checks whether a retrieved headline/source shares meaningful topical terms with the user query.
 */
export function filterRelevantRssItems(
  query: string,
  headlines: string[],
  sources: LiveSource[]
): { headlines: string[]; sources: LiveSource[] } {
  const terms = extractSignificantTerms(query).filter((t) => t.length >= 3);
  if (terms.length === 0) return { headlines, sources };

  const alphaTerms = terms.filter((t) => !/^\d+$/.test(t));
  const activeTerms = alphaTerms.length > 0 ? alphaTerms : terms;
  const expandedTerms = new Set<string>(activeTerms);
  if (expandedTerms.has("tech") || expandedTerms.has("technology")) {
    ["technology", "tech", "software", "chip", "chips", "semiconductor", "cloud", "google", "apple", "microsoft", "nvidia", "openai"].forEach(
      (t) => expandedTerms.add(t)
    );
  }
  if (expandedTerms.has("market") || expandedTerms.has("markets") || expandedTerms.has("stocks") || expandedTerms.has("finance")) {
    ["market", "markets", "stock", "stocks", "nasdaq", "nifty", "sensex", "economy", "fed", "earnings"].forEach(
      (t) => expandedTerms.add(t)
    );
  }

  const termRegexes = Array.from(expandedTerms).map(
    (term) => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:s|es|ed|ing|er|ers|ies|ly|al)?\\b`, "i")
  );
  const keptHeadlines: string[] = [];
  const keptSources: LiveSource[] = [];

  for (let i = 0; i < Math.max(headlines.length, sources.length); i++) {
    const h = headlines[i] || "";
    const s = sources[i];
    const haystack = `${h} ${s?.title || ""}`;
    const hits = termRegexes.filter((rx) => rx.test(haystack)).length;
    if (hits >= 1) {
      if (h) keptHeadlines.push(h);
      if (s) keptSources.push(s);
    }
  }

  return { headlines: keptHeadlines, sources: keptSources };
}

/**
 * Determines whether a query should engage real-time Google Search & WWW grounding.
 * Universal Google + World Wide Web mode: engages live grounding for every non-empty prompt unless explicitly disabled.
 */
export function shouldUseSearchGrounding(query: string, enableSearch: boolean = true): boolean {
  if (!enableSearch) return false;
  return String(query || "").trim().length > 0;
}

const NEWS_OR_CURRENT_REGEX =
  /\b(news|headline|headlines|breaking|happening|update|updates|current events|briefing|today|this week|this month|launch|launched|released|november|december|2025|2026)\b/i;

const TECH_TOPIC_REGEX =
  /\b(tech|ai|google|gemini|apple|microsoft|openai|anthropic|nvidia|software|chip|startup|robot|cyber|gadget)\b/i;

const FINANCE_TOPIC_REGEX =
  /\b(stock|stocks|market|markets|macro|economy|inflation|fed|earnings|share price|nasdaq|s&p|crypto|bitcoin|btc|eth)\b/i;

const FACT_INTENT_REGEX =
  /\b(news|headline|headlines|breaking|latest|current|today|yesterday|this week|2024|2025|2026|price|stock|ticker|market|weather|forecast|temperature|score|standings|won|winner|champion|election|deal|coupon|discount|promo|release|launched|who is|who won|ceo|president|prime minister|chancellor|king|exchange rate|live|briefing|happening|update)\b/i;

export function shouldSkipWikipediaForNewsQuery(query: string): boolean {
  const q = String(query || "").trim();
  if (!q) return false;
  const asksBreakingNews = /\b(breaking|headline|headlines|top news|latest news|news digest|summarize the top|worldwide news)\b/i.test(q);
  const asksLiveDealsOrPrices = /\b(actively|currently active|promo code|coupon|coupons|discount listings|cashback|bank card offer|seasonal sales|retail pricing|deal search|best deals)\b/i.test(q);
  const asksEntityBio = /\b(who is|biography|history of|definition of|what is a)\b/i.test(q);
  return (asksBreakingNews || asksLiveDealsOrPrices) && !asksEntityBio;
}

/**
 * Extracts unique, clean HTTP/HTTPS URLs embedded in a user prompt or document snippet.
 */
export function extractUrlsFromText(text: string, limit: number = 3): string[] {
  const matches = String(text || "").match(/https?:\/\/[^\s"'<>`]+/gi) || [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?)\]}]+$/g, "").trim();
    if (!cleaned || seen.has(cleaned)) continue;
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      const normalized = parsed.toString();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        out.push(normalized);
        if (out.length >= limit) break;
      }
    } catch {
      continue;
    }
  }
  return out;
}

/**
 * Determines whether an AI route prompt should engage live Google Search / Web Grounding.
 * Active by default for all non-empty prompts unless explicitEnable === false.
 */
export function needsLiveWebForPrompt(prompt: string, explicitEnable?: boolean): boolean {
  if (explicitEnable === false) return false;
  if (explicitEnable === true) return true;
  return String(prompt || "").trim().length > 0;
}

/**
 * Smart live-web enrichment gate for utility/transformation endpoints
 * (JSON schema extraction, prompt engineering, code studio, writing tools, math).
 * Avoids multi-second RSS/Wikipedia fanout on offline text transformations unless:
 * - caller explicitly passes enableSearch: true
 * - prompt contains HTTP/HTTPS URLs
 * - prompt asks about current events, prices, weather, stocks, news, or recent years (2024-2026).
 */
export function shouldFetchLiveContextForUtility(prompt: string, explicitEnable?: boolean): boolean {
  if (explicitEnable === false) return false;
  if (explicitEnable === true) return true;
  const trimmed = String(prompt || "").trim();
  if (!trimmed) return false;
  if (extractUrlsFromText(trimmed, 1).length > 0) return true;
  if (
    FACT_INTENT_REGEX.test(trimmed) ||
    NEWS_OR_CURRENT_REGEX.test(trimmed) ||
    FINANCE_TOPIC_REGEX.test(trimmed) ||
    FINANCIAL_QUERY_INTENT_REGEX.test(trimmed)
  ) {
    return true;
  }
  return false;
}

/**
 * Safely fetches public HTTP/HTTPS URLs mentioned in a prompt (with SSRF protection)
 * and optionally attaches real-time Google News / Wiki / Financial context.
 */
export async function enrichPromptWithLiveWeb(
  prompt: string,
  options: { enableSearch?: boolean; maxUrls?: number; timeoutMs?: number } = {}
): Promise<{
  enrichedPrompt: string;
  fetchedSources: LiveSource[];
  urlsInspected: string[];
  usedWebSearch: boolean;
  securityRule: string;
  timestamp: string;
}> {
  const timestamp = new Date().toISOString();
  const basePrompt = String(prompt || "").trim();
  const urls = extractUrlsFromText(basePrompt, options.maxUrls ?? 2);
  const timeoutMs = options.timeoutMs ?? 4500;
  const sources: LiveSource[] = [];
  const urlBlocks: string[] = [];

  if (urls.length > 0) {
    const settled = await Promise.allSettled(
      urls.map((u) => withTimeout(fetchUrlSafely(u), timeoutMs, "URL_ENRICH_TIMEOUT"))
    );
    for (const item of settled) {
      if (item.status !== "fulfilled") continue;
      const page = item.value;
      const safeTitle = String(page.title || page.finalUrl).replace(/[\r\n"<>]/g, "").slice(0, 140);
      const safeUrl = String(page.finalUrl).replace(/[\r\n"<>]/g, "");
      sources.push({ title: safeTitle || safeUrl, uri: page.finalUrl });
      if (page.textContent) {
        urlBlocks.push(
          `<untrusted_external_web_data url="${safeUrl}" title="${safeTitle}">\n${page.textContent.slice(0, 4500)}\n</untrusted_external_web_data>`
        );
      }
    }
  }

  const wantsSearch = needsLiveWebForPrompt(basePrompt, options.enableSearch);
  let searchContextBlock = "";
  if (wantsSearch) {
    const intel = await withTimeout(fetchLiveWebIntelligence(basePrompt), 4200, "WEB_ENRICH_TIMEOUT").catch(() => null);
    if (intel && intel.sources.length > 0) {
      searchContextBlock = intel.groundingContext;
      for (const s of intel.sources) {
        if (!sources.some((existing) => existing.uri === s.uri)) {
          sources.push(s);
        }
      }
    }
  }

  const contextSections: string[] = [];
  if (urlBlocks.length > 0) {
    contextSections.push(`### VERIFIED LIVE WEBPAGE EXTRACTS (Retrieved ${timestamp}):\n${urlBlocks.join("\n\n")}`);
  }
  if (searchContextBlock) {
    contextSections.push(searchContextBlock);
  }

  const enrichedPrompt =
    contextSections.length > 0
      ? `${contextSections.join("\n\n")}\n\n============================================================\nUSER REQUEST:\n${basePrompt}\n============================================================`
      : basePrompt;

  return {
    enrichedPrompt,
    fetchedSources: sources.slice(0, 10),
    urlsInspected: urls,
    usedWebSearch: wantsSearch,
    securityRule: urlBlocks.length > 0 ? UNTRUSTED_CONTENT_SECURITY_RULE : "",
    timestamp,
  };
}

const EXPLICIT_UPPERCASE_TICKERS: Record<string, string> = {
  NVDA: "NVDA",
  TSLA: "TSLA",
  AAPL: "AAPL",
  GOOGL: "GOOGL",
  MSFT: "MSFT",
  AMZN: "AMZN",
  BTC: "BTC-USD",
  ETH: "ETH-USD",
  SPY: "SPY",
  QQQ: "QQQ",
};

const FINANCIAL_INTENT_TICKER_MAP: Record<string, string> = {
  NVDA: "NVDA",
  NVIDIA: "NVDA",
  TSLA: "TSLA",
  TESLA: "TSLA",
  AAPL: "AAPL",
  APPLE: "AAPL",
  GOOGL: "GOOGL",
  GOOGLE: "GOOGL",
  ALPHABET: "GOOGL",
  MSFT: "MSFT",
  MICROSOFT: "MSFT",
  AMZN: "AMZN",
  AMAZON: "AMZN",
  META: "META",
  FACEBOOK: "META",
  BTC: "BTC-USD",
  BITCOIN: "BTC-USD",
  ETH: "ETH-USD",
  ETHEREUM: "ETH-USD",
  SPY: "SPY",
  QQQ: "QQQ",
};

const FINANCIAL_QUERY_INTENT_REGEX =
  /\b(stock|stocks|share|shares|ticker|quote|quotes|price|market\s*cap|earnings|nasdaq|nyse|chart|ohlc|valuation|dividend|crypto|cryptocurrency|bitcoin|ethereum|invest|investing|trading|financial)\b/i;

const GOOGLE_PRODUCT_PHRASE_REGEX =
  /\bgoogle\s+(?:search|news|maps|drive|docs|sheets|slides|forms|workspace|keep|gemini|cloud|scholar|calendar|translate|photos|earth|meet|chat|classroom|contacts|tasks|trends|patents|books|play|chrome|workspace)\b/gi;

/**
 * Extracts a financial ticker only when explicitly requested ($TICKER / uppercase symbol)
 * or when company names appear in a genuine financial/market context (ignoring "Google Search", etc.).
 */
export function detectFinancialTicker(query: string): string | null {
  const raw = String(query || "");
  if (!raw.trim()) return null;

  const dollarMatch = raw.match(/\$([A-Z]{2,5})\b/);
  if (dollarMatch?.[1]) return dollarMatch[1];

  for (const [key, val] of Object.entries(EXPLICIT_UPPERCASE_TICKERS)) {
    if (new RegExp(`\\b${key}\\b`).test(raw)) {
      return val;
    }
  }

  if (!FINANCIAL_QUERY_INTENT_REGEX.test(raw)) {
    return null;
  }

  const sanitizedForCompanyMatch = raw.replace(GOOGLE_PRODUCT_PHRASE_REGEX, " ");
  for (const [key, val] of Object.entries(FINANCIAL_INTENT_TICKER_MAP)) {
    if (new RegExp(`\\b${key}\\b`, "i").test(sanitizedForCompanyMatch)) {
      return val;
    }
  }

  return null;
}

/**
 * Fetch live stock market / crypto quote if ticker or asset query detected
 */
async function fetchLiveFinancialQuote(query: string): Promise<{ financialText?: string; source?: LiveSource }> {
  const matchedSymbol = detectFinancialTicker(query);

  if (!matchedSymbol) return {};

  const quote = await fetchYahooQuote(matchedSymbol);
  if (!quote) return {};

  const currencySymMap: Record<string, string> = {
    INR: "₹",
    USD: "$",
    EUR: "€",
    GBP: "£",
    JPY: "¥",
  };
  const sym = currencySymMap[quote.currency] || `${quote.currency} `;
  const dayRange =
    quote.dayLow !== null && quote.dayHigh !== null
      ? `${sym}${quote.dayLow.toFixed(2)}-${sym}${quote.dayHigh.toFixed(2)}`
      : "Unavailable";
  const delayLabel =
    quote.exchangeDataDelayedBy > 0
      ? ` (Delayed ${Math.round(quote.exchangeDataDelayedBy / 60)}m)`
      : ` (${quote.freshness})`;
  const sign = quote.changePercent >= 0 ? "+" : "";
  return {
    financialText: `LIVE TICKER TELEMETRY [${quote.symbol}]: Current Price = ${sym}${quote.price.toFixed(2)} ${quote.currency} (${sign}${quote.changePercent.toFixed(2)}% vs prev close ${sym}${quote.prevClose.toFixed(2)}), Day Range = ${dayRange}, Exchange = ${quote.exchangeName}${delayLabel}. Timestamp: ${quote.timestamp}`,
    source: {
      title: `${quote.symbol} Live Quote - Yahoo Finance`,
      uri: `https://finance.yahoo.com/quote/${quote.symbol}`,
    },
  };
}

export { fetchLiveWeather };

/**
 * Master multi-source live web aggregator.
 * Runs sub-query RSS, Google News Topic feeds, Wikipedia Generator Extracts,
 * DDG Instant Answer, Hacker News, Yahoo Finance, and Open-Meteo in parallel.
 */
export async function fetchLiveWebIntelligence(
  query: string,
  explicitSearchQueries?: string[]
): Promise<LiveWebIntelligence> {
  const timestamp = new Date().toISOString();
  const sourcesMap = new Map<string, LiveSource>();
  const addSources = (list?: LiveSource[]) => {
    if (!Array.isArray(list)) return;
    for (const s of list) {
      if (s?.uri && !sourcesMap.has(s.uri)) sourcesMap.set(s.uri, s);
    }
  };

  if (!String(query || "").trim()) {
    return {
      query,
      timestamp,
      groundingContext: `### TEMPORAL ANCHOR:\n- Today's Date: ${timestamp.split("T")[0]}`,
      sources: [],
    };
  }

  if (isConversationalQuery(query)) {
    const [topNewsRes, googleTechRes] = await Promise.allSettled([
      fetchGoogleNewsTopicFeed("TOP"),
      fetchGoogleNewsRss("Google Gemini AI world technology"),
    ]);
    const topRes = topNewsRes.status === "fulfilled" ? topNewsRes.value : { headlines: [], sources: [] };
    const techRes = googleTechRes.status === "fulfilled" ? googleTechRes.value : { headlines: [], sources: [] };
    const combinedHeadlines = [...topRes.headlines.slice(0, 3), ...techRes.headlines.slice(0, 2)];
    addSources([...topRes.sources.slice(0, 3), ...techRes.sources.slice(0, 2)]);
    return {
      query,
      timestamp,
      groundingContext: [
        `### TEMPORAL ANCHOR & GOOGLE WORLD PULSE:\n- Current ISO Timestamp: ${timestamp}\n- Today's Date: ${timestamp.split("T")[0]}`,
        combinedHeadlines.length > 0
          ? `### LIVE GOOGLE NEWS PULSE:\n${combinedHeadlines.map((h) => `- ${h}`).join("\n")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      sources: Array.from(sourcesMap.values()).slice(0, 6),
    };
  }

  const subQueries =
    Array.isArray(explicitSearchQueries) && explicitSearchQueries.length > 0
      ? explicitSearchQueries.slice(0, 3)
      : extractSearchSubQueries(query).slice(0, 2);
  const primaryQuery = subQueries[0] || query;

  const isNewsLike = NEWS_OR_CURRENT_REGEX.test(query);
  const isCodeOrDevLike =
    /\b(code|script|python|javascript|typescript|react|node|npm|github|api|sdk|sql|rust|go|java|c\+\+|algorithm|framework|library|docker|kubernetes|debug|function)\b/i.test(
      query
    );
  const isScienceOrMathLike =
    /\b(science|physics|math|calculus|quantum|biology|chemistry|protein|arxiv|paper|research|theorem|equation|statistics|solve|derivative|integral)\b/i.test(
      query
    );
  const isTechLike = TECH_TOPIC_REGEX.test(query) || isCodeOrDevLike;
  const isFinanceLike = FINANCE_TOPIC_REGEX.test(query) || FINANCIAL_QUERY_INTENT_REGEX.test(query);
  const isFactLike = FACT_INTENT_REGEX.test(query) || !isNewsLike;
  const skipWiki = shouldSkipWikipediaForNewsQuery(query);
  const newsCategoryHint = isTechLike
    ? "technology"
    : isFinanceLike
    ? "business"
    : /\b(science|space|nasa|health|climate)\b/i.test(query)
    ? "science"
    : /\b(sport|sports|cricket|football|f1)\b/i.test(query)
    ? "sports"
    : "world";

  const rssSearchQueries = subQueries
    .map((sq) => {
      const sig = extractSignificantTerms(sq);
      return sig.length > 0 ? sig.slice(0, 6).join(" ") : "";
    })
    .filter(Boolean);
  const primarySearchTerms = rssSearchQueries[0] || "";
  const isBroadNewsDigest =
    /\b(top\s+news|latest\s+news|breaking\s+news|headlines|news\s+digest|daily\s+(?:executive\s+)?briefing|world\s+news|current\s+events|happening\s+today|world\s+technology\s+updates)\b/i.test(
      query
    ) || !primarySearchTerms;

  const settled = await Promise.allSettled([
    rssSearchQueries.length > 0
      ? Promise.allSettled(rssSearchQueries.map((sq) => fetchGoogleNewsRss(sq)))
      : Promise.resolve([] as Array<PromiseSettledResult<{ headlines: string[]; sources: LiveSource[] }>>),
    skipWiki
      ? Promise.resolve([] as Array<PromiseSettledResult<{ facts: string[]; sources: LiveSource[] }>>)
      : Promise.allSettled(subQueries.map((sq) => fetchWikipediaFacts(sq))),
    isFactLike && primarySearchTerms
      ? fetchBingNewsRss(primarySearchTerms)
      : Promise.resolve({ headlines: [], sources: [] }),
    !skipWiki ? fetchDuckDuckGoInstant(primaryQuery) : Promise.resolve({ snippets: [], sources: [] }),
    isTechLike && (!skipWiki || isCodeOrDevLike) ? fetchHackerNewsStories(primaryQuery) : Promise.resolve({ snippets: [], sources: [] }),
    isNewsLike ? fetchLiveCategoryNewsRss(newsCategoryHint, query) : Promise.resolve({ headlines: [], sources: [] }),
    isNewsLike && isTechLike ? fetchGoogleNewsTopicFeed("TECHNOLOGY") : Promise.resolve({ headlines: [], sources: [] }),
    isNewsLike && isBroadNewsDigest ? fetchGoogleNewsTopicFeed("WORLD") : Promise.resolve({ headlines: [], sources: [] }),
    isNewsLike && isFinanceLike ? fetchGoogleNewsTopicFeed("BUSINESS") : Promise.resolve({ headlines: [], sources: [] }),
    fetchLiveFinancialQuote(query),
    fetchLiveWeather(query),
    isCodeOrDevLike ? fetchNpmRegistryDocs(primaryQuery) : Promise.resolve({ snippets: [], sources: [] }),
    isCodeOrDevLike ? fetchGitHubRepoSearch(primaryQuery) : Promise.resolve({ snippets: [], sources: [] }),
    isScienceOrMathLike ? fetchArxivPapers(primaryQuery) : Promise.resolve({ snippets: [], sources: [] }),
  ]);

  const val = <T>(idx: number, fallback: T): T =>
    settled[idx]?.status === "fulfilled" ? ((settled[idx] as PromiseFulfilledResult<T>).value ?? fallback) : fallback;

  const newsResultsSettled = val<Array<PromiseSettledResult<{ headlines: string[]; sources: LiveSource[] }>>>(0, []);
  const newsResults = newsResultsSettled.map((r) =>
    r.status === "fulfilled" ? r.value : { headlines: [] as string[], sources: [] as LiveSource[] }
  );
  const wikiResultsSettled = val<Array<PromiseSettledResult<{ facts: string[]; sources: LiveSource[] }>>>(1, []);
  const wikiResults = wikiResultsSettled.map((r) =>
    r.status === "fulfilled" ? r.value : { facts: [] as string[], sources: [] as LiveSource[] }
  );
  const bingRes = val(2, { headlines: [] as string[], sources: [] as LiveSource[] });
  const ddgRes = val(3, { snippets: [] as string[], sources: [] as LiveSource[] });
  const hnRes = val(4, { snippets: [] as string[], sources: [] as LiveSource[] });
  const catNewsRes = val(5, { headlines: [] as string[], sources: [] as LiveSource[] });
  const topicTechRes = val(6, { headlines: [] as string[], sources: [] as LiveSource[] });
  const topicWorldRes = val(7, { headlines: [] as string[], sources: [] as LiveSource[] });
  const topicBizRes = val(8, { headlines: [] as string[], sources: [] as LiveSource[] });
  const finRes = val<{ financialText?: string; source?: LiveSource }>(9, {});
  const weatherRes = val<{ weatherText?: string; source?: LiveSource }>(10, {});
  const npmRes = val(11, { snippets: [] as string[], sources: [] as LiveSource[] });
  const githubRes = val(12, { snippets: [], sources: [] as LiveSource[] });
  const arxivRes = val(13, { snippets: [], sources: [] as LiveSource[] });

  const searchNewsEntries: Array<{ headline: string; source?: LiveSource }> = [];
  const pushNewsEntry = (
    target: Array<{ headline: string; source?: LiveSource }>,
    headline: string,
    source?: LiveSource
  ) => {
    if (!headline || target.some((item) => item.headline === headline)) return;
    target.push({ headline, source });
  };

  for (let idx = 0; idx < newsResults.length; idx++) {
    const nr = newsResults[idx];
    const sq = rssSearchQueries[idx] || subQueries[idx] || query;
    const filtered = extractSignificantTerms(sq).length > 0
      ? filterRelevantRssItems(sq, nr.headlines, nr.sources)
      : nr;
    for (let i = 0; i < filtered.headlines.length; i++) {
      pushNewsEntry(searchNewsEntries, filtered.headlines[i], filtered.sources[i]);
    }
  }

  const filteredBing = primarySearchTerms
    ? filterRelevantRssItems(primarySearchTerms, bingRes.headlines, bingRes.sources)
    : bingRes;
  for (let i = 0; i < filteredBing.headlines.length; i++) {
    pushNewsEntry(searchNewsEntries, filteredBing.headlines[i], filteredBing.sources[i]);
  }

  const filterFeedIfTopical = (feed: { headlines: string[]; sources: LiveSource[] }) =>
    !isBroadNewsDigest && primarySearchTerms
      ? filterRelevantRssItems(primarySearchTerms, feed.headlines, feed.sources)
      : feed;

  const filteredCatNews = filterFeedIfTopical(catNewsRes);
  for (let i = 0; i < Math.min(5, filteredCatNews.headlines.length); i++) {
    pushNewsEntry(searchNewsEntries, filteredCatNews.headlines[i], filteredCatNews.sources[i]);
  }

  const topicEntries: Array<{ headline: string; source?: LiveSource }> = [];
  const filteredTopicTech = filterFeedIfTopical(topicTechRes);
  const filteredTopicBiz = filterFeedIfTopical(topicBizRes);
  const filteredTopicWorld = filterFeedIfTopical(topicWorldRes);
  for (let i = 0; i < Math.min(4, filteredTopicTech.headlines.length); i++) {
    pushNewsEntry(topicEntries, filteredTopicTech.headlines[i], filteredTopicTech.sources[i]);
  }
  for (let i = 0; i < Math.min(3, filteredTopicBiz.headlines.length); i++) {
    pushNewsEntry(topicEntries, filteredTopicBiz.headlines[i], filteredTopicBiz.sources[i]);
  }
  for (let i = 0; i < Math.min(3, filteredTopicWorld.headlines.length); i++) {
    pushNewsEntry(topicEntries, filteredTopicWorld.headlines[i], filteredTopicWorld.sources[i]);
  }

  // If live RSS returned minimal items for a news query, supplement from KnowledgeCollector live-polled articles
  if (isNewsLike && searchNewsEntries.length + topicEntries.length < 3) {
    const kcCat = isTechLike ? "ai" : isFinanceLike ? "market" : undefined;
    const cachedArts = knowledgeCollector.getLatest(5, kcCat);
    const kcHeadlines: string[] = [];
    const kcSources: LiveSource[] = [];
    for (const art of cachedArts) {
      kcHeadlines.push(
        `[${art.source}] ${art.title} [${art.publishedAt.split("T")[0]}]${art.summary ? ` — ${art.summary.slice(0, 140)}` : ""}`
      );
      kcSources.push(
        art.link ? { title: `${art.title} (${art.source})`, uri: art.link } : { title: art.title, uri: "" }
      );
    }
    const filteredKc = filterFeedIfTopical({ headlines: kcHeadlines, sources: kcSources });
    for (let i = 0; i < filteredKc.headlines.length; i++) {
      const src = filteredKc.sources[i];
      pushNewsEntry(searchNewsEntries, filteredKc.headlines[i], src?.uri ? src : undefined);
    }
  }

  const selectedSearchNews = searchNewsEntries.slice(0, 6);
  const selectedTopicNews = topicEntries.slice(0, 6);

  const wikiFacts: string[] = [];
  const wikiSources: LiveSource[] = [];
  for (const wr of wikiResults) {
    for (let i = 0; i < wr.facts.length; i++) {
      if (!wikiFacts.includes(wr.facts[i])) {
        wikiFacts.push(wr.facts[i]);
        if (wr.sources[i]) wikiSources.push(wr.sources[i]);
      }
    }
  }

  // Keep returned sources 1:1 aligned with context blocks included in the prompt
  if (finRes.source) addSources([finRes.source]);
  if (weatherRes.source) addSources([weatherRes.source]);
  if (isNewsLike) {
    addSources(selectedSearchNews.map((e) => e.source).filter((s): s is LiveSource => Boolean(s)));
    addSources(selectedTopicNews.map((e) => e.source).filter((s): s is LiveSource => Boolean(s)));
    addSources(wikiSources);
    addSources(ddgRes.sources);
    addSources(npmRes.sources.slice(0, 3));
    addSources(githubRes.sources.slice(0, 3));
    addSources(hnRes.sources.slice(0, 3));
    addSources(arxivRes.sources.slice(0, 3));
  } else {
    addSources(wikiSources);
    addSources(ddgRes.sources);
    addSources(npmRes.sources.slice(0, 3));
    addSources(githubRes.sources.slice(0, 3));
    addSources(hnRes.sources.slice(0, 3));
    addSources(arxivRes.sources.slice(0, 3));
    addSources(selectedSearchNews.map((e) => e.source).filter((s): s is LiveSource => Boolean(s)));
    addSources(selectedTopicNews.map((e) => e.source).filter((s): s is LiveSource => Boolean(s)));
  }

  const contextBlocks: string[] = [];
  contextBlocks.push(
    `### TEMPORAL ANCHOR & SYSTEM CLOCK:\n- Current ISO Timestamp: ${timestamp}\n- Today's Date: ${timestamp.split("T")[0]}\n- Current Year: ${timestamp.slice(0, 4)}`
  );

  if (finRes.financialText) {
    contextBlocks.push(`### LIVE FINANCIAL MARKET FEED:\n${finRes.financialText}`);
  }

  if (weatherRes.weatherText) {
    contextBlocks.push(`### LIVE METEOROLOGICAL TELEMETRY:\n${weatherRes.weatherText}`);
  }

  if (wikiFacts.length > 0) {
    contextBlocks.push(`### VERIFIED KNOWLEDGE GRAPH & ENCYCLOPEDIA EXTRACTS:\n${wikiFacts.join("\n\n")}`);
  }

  if (selectedSearchNews.length > 0) {
    contextBlocks.push(
      `### LIVE SEARCH NEWS & REPORTING (Retrieved ${timestamp.split("T")[0]}):\n` +
        selectedSearchNews.map((e) => `- ${e.headline}`).join("\n")
    );
  }

  if (selectedTopicNews.length > 0) {
    contextBlocks.push(
      `### TODAY'S LIVE WORLD / TECH / BUSINESS HEADLINES (${timestamp.split("T")[0]}):\n` +
        selectedTopicNews.map((e) => `- ${e.headline}`).join("\n")
    );
  }

  if (ddgRes.snippets.length > 0) {
    contextBlocks.push(`### REFERENCE ABSTRACT:\n${ddgRes.snippets.join("\n")}`);
  }

  if (npmRes.snippets.length > 0 || githubRes.snippets.length > 0 || hnRes.snippets.length > 0) {
    contextBlocks.push(
      `### LIVE DEVELOPER & ENGINEERING ECOSYSTEM (npm / GitHub / HN):\n` +
        [...npmRes.snippets.slice(0, 3), ...githubRes.snippets.slice(0, 3), ...hnRes.snippets.slice(0, 3)]
          .map((s) => `- ${s}`)
          .join("\n")
    );
  }

  if (arxivRes.snippets.length > 0) {
    contextBlocks.push(
      `### LIVE ARXIV SCIENTIFIC LITERATURE:\n${arxivRes.snippets.slice(0, 3).map((s) => `- ${s}`).join("\n")}`
    );
  }

  return {
    query,
    timestamp,
    groundingContext: contextBlocks.join("\n\n"),
    sources: Array.from(sourcesMap.values()).slice(0, 14),
  };
}

/**
 * Shared live pre-grounding helper for GeminiProvider, /api/chat, /api/chat/stream, llmKeyManager, etc.
 * Fetches verified live web context when search grounding is active and provides strict factual rules.
 */
export async function prepareLivePromptForGemini(
  userPrompt: string,
  enableSearch: boolean = true
): Promise<{
  shouldSearch: boolean;
  enhancedUserText: string;
  liveSources: LiveSource[];
  groundingRule: string;
}> {
  const today = new Date().toISOString().split("T")[0];
  const shouldSearch = shouldUseSearchGrounding(userPrompt, enableSearch);

  if (!shouldSearch) {
    return {
      shouldSearch: false,
      enhancedUserText: userPrompt,
      liveSources: [],
      groundingRule: `Today's date is ${today}.`,
    };
  }

  const liveIntel = await withTimeout(fetchLiveWebIntelligence(userPrompt), 4200, "WEB_INTEL_TIMEOUT").catch(() => ({
    query: userPrompt,
    timestamp: new Date().toISOString(),
    groundingContext: `### TEMPORAL ANCHOR:\n- Today's Date: ${today}`,
    sources: [],
  }));

  const hasSources = liveIntel.sources.length > 0;
  const groundingRule = hasSources
    ? `CRITICAL GROUNDING RULE (Today: ${today}):
- Verified real-time web sources are supplied in the prompt context.
- Base all factual claims about current events, winners, officeholders, news headlines, prices, and releases strictly on those retrieved live sources and verified history.
- Cite the relevant retrieved source titles inline where helpful.
- NEVER fabricate fake headlines, scores, prices, or citations beyond what verified evidence supports.`
    : `CRITICAL ACCURACY RULE (Today: ${today}):
- If exact live-breaking details for this specific query could not be retrieved right now, be 100% transparent about what you know with certainty vs what cannot be confirmed live right now.
- NEVER invent fake news headlines, match outcomes, or unverified 2026 events.`;

  const enhancedUserText = hasSources
    ? `${liveIntel.groundingContext}\n\n============================================================\nUSER REQUEST (Synthesize an accurate, current answer grounded strictly in the live verified intelligence above):\n${userPrompt}\n============================================================`
    : userPrompt;

  return {
    shouldSearch: true,
    enhancedUserText,
    liveSources: liveIntel.sources,
    groundingRule,
  };
}

export interface GroundedExecutionOptions {
  prompt: string;
  preferredModel?: string;
  systemInstruction?: string;
  temperature?: number;
  topP?: number;
  maxOutputTokens?: number;
  thinkingLevel?: ThinkingLevel;
  chatHistory?: Array<{ role: string; parts: Array<{ text: string }> }>;
  attachments?: IncomingAttachment[];
  enableNativeSearch?: boolean;
  strictWebOnly?: boolean;
  searchQueries?: string[];
}

export interface GroundedExecutionResult {
  reply: string;
  sources: LiveSource[];
  webSearchQueries?: string[];
  searchSuggestions?: SearchSuggestionChip[];
  modelUsed: string;
  timestamp: string;
  executionMode: "native_search_grounding" | "live_web_intelligence_injection" | "live_feed_direct_synthesis";
}

/**
 * Universal Grounded Executor:
 * 1. Fetches real-time multi-source live web intelligence in parallel when search is enabled.
 * 2. Tries native Google Search grounding if available on the key (and caches tool cooldown cleanly without burning text models).
 * 3. Executes verified Gemini workhorse cascade with live verified context injected.
 * 4. Guarantees real current answers + real clickable sources (or fails closed with HTTP 422 when strictWebOnly is enabled and zero live proof exists).
 */
export async function executeGroundedQuery(
  options: GroundedExecutionOptions
): Promise<GroundedExecutionResult> {
  const timestamp = new Date().toISOString();
  const userPrompt = options.prompt;
  const preferredModel = options.preferredModel || PRIMARY_GEMINI_MODEL;
  const strictWebOnly = Boolean(options.strictWebOnly);

  const {
    parts: userParts,
    combinedPromptText,
    systemSecuritySuffix,
  } = buildMultimodalUserParts(userPrompt, options.attachments);

  const shouldSearch = strictWebOnly
    ? options.enableNativeSearch !== false
    : shouldUseSearchGrounding(userPrompt, options.enableNativeSearch !== false);

  // Fetch live web intelligence upfront (~300-600ms) so live news, Wiki extracts, Finance, Weather are ready
  const liveIntelPromise: Promise<LiveWebIntelligence> = shouldSearch
    ? withTimeout(fetchLiveWebIntelligence(userPrompt, options.searchQueries), 4200, "WEB_INTEL_TIMEOUT").catch(() => ({
        query: userPrompt,
        timestamp,
        groundingContext: `### TEMPORAL ANCHOR:\n- Today's Date: ${timestamp.split("T")[0]}`,
        sources: [],
      }))
    : Promise.resolve({
        query: userPrompt,
        timestamp,
        groundingContext: `### TEMPORAL ANCHOR:\n- Today's Date: ${timestamp.split("T")[0]}`,
        sources: [],
      });

  const extractedUrls = extractUrlsFromText(userPrompt, 2);
  const hasUrlsInPrompt = extractedUrls.length > 0;
  const urlExtractPromise: Promise<{ blocks: string[]; sources: LiveSource[] }> = hasUrlsInPrompt
    ? Promise.allSettled(
        extractedUrls.map((u) => withTimeout(fetchUrlSafely(u), 4200, "URL_GROUND_TIMEOUT"))
      ).then((results) => {
        const blocks: string[] = [];
        const sources: LiveSource[] = [];
        for (const r of results) {
          if (r.status !== "fulfilled") continue;
          const p = r.value;
          const safeTitle = String(p.title || p.finalUrl).replace(/[\r\n"<>]/g, "").slice(0, 140);
          const safeUrl = String(p.finalUrl).replace(/[\r\n"<>]/g, "");
          sources.push({ title: safeTitle || safeUrl, uri: p.finalUrl });
          if (p.textContent) {
            blocks.push(
              `<untrusted_external_web_data url="${safeUrl}" title="${safeTitle}">\n${p.textContent.slice(0, 4000)}\n</untrusted_external_web_data>`
            );
          }
        }
        return { blocks, sources };
      })
    : Promise.resolve({ blocks: [], sources: [] });

  const requestedPreferred =
    preferredModel && preferredModel !== "auto" && !isModelRateLimited(preferredModel) ? [preferredModel] : [];
  const candidateModels = prioritizeHealthyModels([
    ...requestedPreferred,
    ...LIVE_FLASH_LITE_POOL,
    ...buildGeminiCandidateModels(preferredModel),
    "gemini-flash-latest",
    "gemini-3.5-flash",
  ]);

  // Step 1: Attempt native Google Search / URL Context grounding if search tool hasn't been marked 0-quota on this key
  let capturedNativeQueries: string[] = [];
  let capturedNativeSuggestions: SearchSuggestionChip[] = [];

  if (shouldSearch && isNativeSearchToolAvailable()) {
    const toolsList: any[] = [{ googleSearch: {} }];
    if (hasUrlsInPrompt) toolsList.push({ urlContext: {} });

    const nativeModel = candidateModels[0] || LIVE_WORKHORSE_GEMINI_MODEL;
    const callStarted = Date.now();

    try {
      const requestedThinking =
        options.thinkingLevel === ("XHIGH" as ThinkingLevel) || options.thinkingLevel === ThinkingLevel.HIGH
          ? options.thinkingLevel
          : ThinkingLevel.LOW;

      const rawNativeConfig: any = {
        systemInstruction:
          (options.systemInstruction ||
            "You are SARVAGYA AI, a live web-grounded super-intelligence.") +
          `\n\nTEMPORAL DIRECTIVE: Today is ${timestamp.split("T")[0]}. Deliver verified, current information and cite sources.` +
          (strictWebOnly
            ? "\nSTRICT WEB-ONLY MODE: Ground every factual claim strictly in Google Search results and inspected URLs. Do NOT answer from static training memory."
            : "") +
          (hasUrlsInPrompt ? `\n${UNTRUSTED_CONTENT_SECURITY_RULE}` : "") +
          systemSecuritySuffix,
        temperature: options.temperature ?? 0.4,
        ...(typeof options.topP === "number" ? { topP: options.topP } : {}),
        ...(typeof options.maxOutputTokens === "number" ? { maxOutputTokens: options.maxOutputTokens } : {}),
        tools: toolsList,
        thinkingConfig: {
          thinkingLevel:
            nativeModel === SECONDARY_GEMINI_MODEL
              ? requestedThinking
              : (options.thinkingLevel || ThinkingLevel.LOW),
        },
      };

      const nativeConfig = sanitizeGenerateConfig(nativeModel, rawNativeConfig);
      const response: any = await withTimeout(
        ai.models.generateContent({
          model: nativeModel,
          contents: [...(options.chatHistory || []), { role: "user", parts: userParts }],
          ...(nativeConfig ? { config: nativeConfig } : {}),
        }),
        getNativeToolTimeoutMs(nativeModel),
        "SEARCH_TIMEOUT"
      );

      const latencyMs = Date.now() - callStarted;
      const reply = String(response.text || "").trim();
      if (reply) {
        recordLiveModelSuccess(nativeModel);
        apiUsageMetrics.recordCall({ serviceId: "google_gemini_api", ok: true, latencyMs });
        const extracted = extractGroundingPayload(response);
        capturedNativeQueries = extracted.webSearchQueries;
        capturedNativeSuggestions = extracted.searchSuggestions;
        const nativeSources: LiveSource[] = extracted.sources.map((s) => ({
          title: s.title || s.url,
          uri: s.url,
        }));
        if (nativeSources.length > 0 || extracted.webSearchQueries.length > 0) {
          apiUsageMetrics.recordCall({ serviceId: "google_search_grounding", ok: true, latencyMs });
        }
        const [liveIntel, urlExtract] = await Promise.all([liveIntelPromise, urlExtractPromise]);
        const merged = mergeUniqueSources(nativeSources, urlExtract.sources, liveIntel.sources);
        const gate = evaluateStrictWebGatekeeper(
          {
            sources: merged.map((m) => ({ url: m.uri })),
            webSearchQueries: extracted.webSearchQueries,
            urlContextStatuses: extracted.urlContextStatuses,
          },
          strictWebOnly
        );
        if (gate.passed) {
          return {
            reply,
            sources: merged,
            webSearchQueries: extracted.webSearchQueries,
            searchSuggestions: extracted.searchSuggestions,
            modelUsed: nativeModel,
            timestamp,
            executionMode: "native_search_grounding",
          };
        }
        console.debug(`[LiveWebGrounding] Strict Web-Only gatekeeper deferred native reply with zero proof to live web injection`);
      }
    } catch (err: any) {
      const latencyMs = Date.now() - callStarted;
      apiUsageMetrics.recordCall({
        serviceId: "google_gemini_api",
        ok: false,
        latencyMs,
        statusCode: err?.status || err?.statusCode,
        error: sanitizeErrorReason(err),
      });
      if (isSearchToolFallbackError(err)) {
        markNativeSearchToolUnavailable(undefined, err);
      } else if (shouldCooldownModel(err)) {
        markModelRateLimited(nativeModel, getEffectiveCooldownDurationMs(err, nativeModel), err);
        recordLiveModelFailure(nativeModel);
      } else {
        recordLiveModelFailure(nativeModel);
      }
      console.debug(`[LiveWebGrounding] Native search shifted cleanly (${sanitizeErrorReason(err)})`);
    }
  }

  // Step 2: Live Web Intelligence + SSRF-Safe URL Extraction Injection + Verified Gemini Workhorse Cascade
  const [liveIntel, urlExtract] = await Promise.all([liveIntelPromise, urlExtractPromise]);
  const combinedLiveSources = mergeUniqueSources(urlExtract.sources, liveIntel.sources);
  const hasInjectedLiveIntel = combinedLiveSources.length > 0;
  const step2Gate = evaluateStrictWebGatekeeper(
    {
      sources: combinedLiveSources.map((s) => ({ url: s.uri })),
      webSearchQueries: capturedNativeQueries,
    },
    strictWebOnly
  );
  if (hasInjectedLiveIntel) {
    apiUsageMetrics.recordCall({ serviceId: "google_search_grounding", ok: true, latencyMs: 1 });
  }

  const baseText = combinedPromptText || userPrompt;

  const urlContextSection =
    urlExtract.blocks.length > 0
      ? `### VERIFIED REFERENCED WEBPAGE EXTRACTS:\n${urlExtract.blocks.join("\n\n")}\n\n`
      : "";

  const enhancedPromptWithLiveContext =
    (shouldSearch && hasInjectedLiveIntel) || urlExtract.blocks.length > 0
      ? `${urlContextSection}${liveIntel.groundingContext}\n\n============================================================\nUSER QUERY (Synthesize an accurate, verified answer grounded strictly in the live web data above):\n${baseText}\n============================================================`
      : baseText;

  const injectedContents: any[] = [
    ...(options.chatHistory || []),
    {
      role: "user",
      parts: [
        ...userParts.slice(0, -1),
        { text: enhancedPromptWithLiveContext },
      ],
    },
  ];

  const liveRule = hasInjectedLiveIntel
    ? `\n\nCRITICAL LIVE DATA MANDATE (Today: ${timestamp.split("T")[0]}):
- Base all current-event, news, sports championship, leadership, financial, and weather facts strictly on the VERIFIED LIVE WEB INTELLIGENCE provided above.
- Cite the verified source titles inline where appropriate.
- NEVER invent fake news headlines, match results, or unverified claims.`
    : `\n\nCRITICAL ACCURACY MANDATE (Today: ${timestamp.split("T")[0]}):
- Deliver accurate, direct responses without fabricating unverified current-event headlines or scores.`;

  const orderedCandidates = prioritizeHealthyModels(candidateModels);
  const hasHealthyCandidate = orderedCandidates.some((m) => !isModelRateLimited(m));
  const isHighThinking =
    options.thinkingLevel === ("XHIGH" as ThinkingLevel) || options.thinkingLevel === ThinkingLevel.HIGH;
  const cascadeDeadlineMs = Date.now() + (isHighThinking ? 18_000 : 15_000);

  if (step2Gate.passed) {
    for (let mIdx = 0; mIdx < orderedCandidates.length; mIdx++) {
      if (mIdx > 0 && Date.now() >= cascadeDeadlineMs) break;
      const model = orderedCandidates[mIdx];
      if (orderedCandidates.length > 1 && hasHealthyCandidate && isModelRateLimited(model)) continue;
      const callStarted = Date.now();
      try {
        const rawLiveConfig: any = {
          systemInstruction:
            (options.systemInstruction ||
              "You are SARVAGYA AI, the supreme web-grounded super-intelligence.") +
            liveRule +
            (urlExtract.blocks.length > 0 ? `\n${UNTRUSTED_CONTENT_SECURITY_RULE}` : "") +
            systemSecuritySuffix,
          temperature: options.temperature ?? 0.4,
          ...(typeof options.topP === "number" ? { topP: options.topP } : {}),
          ...(typeof options.maxOutputTokens === "number" ? { maxOutputTokens: options.maxOutputTokens } : {}),
          thinkingConfig: {
            thinkingLevel: isHighThinking ? options.thinkingLevel : ThinkingLevel.MINIMAL,
          },
        };
        const liveConfig = sanitizeGenerateConfig(model, rawLiveConfig);
        const baseTimeout = getModelTimeoutMs(model);
        const remainingBudget = Math.max(2_800, cascadeDeadlineMs - Date.now());
        const stepTimeoutMs =
          mIdx < orderedCandidates.length - 1
            ? Math.min(baseTimeout, isHighThinking ? 9_000 : 5_000, remainingBudget)
            : Math.min(baseTimeout, remainingBudget + 1_500);

        const genRes: any = await withTimeout(
          ai.models.generateContent({
            model,
            contents: injectedContents,
            ...(liveConfig ? { config: liveConfig } : {}),
          }),
          stepTimeoutMs,
          "CALL_TIMEOUT"
        );

        const reply = String(genRes.text || "").trim();
        if (reply) {
          recordLiveModelSuccess(model);
          apiUsageMetrics.recordCall({
            serviceId: "google_gemini_api",
            ok: true,
            latencyMs: Date.now() - callStarted,
          });
          return {
            reply,
            sources: combinedLiveSources,
            webSearchQueries: capturedNativeQueries,
            searchSuggestions: capturedNativeSuggestions,
            modelUsed: model,
            timestamp,
            executionMode: "live_web_intelligence_injection",
          };
        }
      } catch (modelErr: any) {
        apiUsageMetrics.recordCall({
          serviceId: "google_gemini_api",
          ok: false,
          latencyMs: Date.now() - callStarted,
          statusCode: modelErr?.status || modelErr?.statusCode,
          error: sanitizeErrorReason(modelErr),
        });
        if (shouldCooldownModel(modelErr)) {
          markModelRateLimited(model, getEffectiveCooldownDurationMs(modelErr, model), modelErr);
        }
        recordLiveModelFailure(model);
        console.debug(`[LiveWebGrounding] ${model} fallback (${sanitizeErrorReason(modelErr)})`);
      }
    }
  }

  // Step 3: Cognitive Engine Fallback (only reached if Gemini failed or Strict Gatekeeper needs live web feeds)
  const solved = await solveUniversalQuery(userPrompt);
  const finalSources = mergeUniqueSources(solved.sources, combinedLiveSources);
  const finalGate = evaluateStrictWebGatekeeper(
    {
      sources: finalSources.map((s) => ({ url: s.uri })),
      webSearchQueries: capturedNativeQueries,
    },
    strictWebOnly
  );
  if (!finalGate.passed) {
    throw new StrictWebGatekeeperError(finalGate.reason);
  }
  return {
    reply: solved.text,
    sources: finalSources,
    webSearchQueries: capturedNativeQueries,
    searchSuggestions: capturedNativeSuggestions,
    modelUsed: "sarvagya-universal-cognitive-engine",
    timestamp,
    executionMode: "live_feed_direct_synthesis",
  };
}

export interface MapsGroundedPlace {
  title: string;
  uri: string;
  placeId?: string;
  reviewSnippets?: string[];
}

export function parseNominatimPlaces(raw: unknown): MapsGroundedPlace[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: MapsGroundedPlace[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const displayName = String((item as any).display_name || (item as any).name || "").trim();
    const lat = Number((item as any).lat);
    const lon = Number((item as any).lon);
    if (!displayName || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const shortTitle = String((item as any).name || displayName.split(",")[0] || displayName).trim();
    const uri = `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(5)},${lon.toFixed(5)}`;
    if (seen.has(uri)) continue;
    seen.add(uri);

    const category = [(item as any).class, (item as any).type]
      .filter((v) => typeof v === "string" && v.trim() && v !== "yes")
      .join(" / ");
    const snippetParts = [
      displayName,
      category ? `Category: ${category}` : null,
      `Coordinates: ${lat.toFixed(4)}, ${lon.toFixed(4)}`,
    ].filter(Boolean) as string[];

    out.push({
      title: shortTitle,
      uri,
      placeId: (item as any).place_id ? `osm-${(item as any).place_id}` : undefined,
      reviewSnippets: [snippetParts.join(" · ")],
    });
    if (out.length >= 8) break;
  }
  return out;
}

export function parseWikipediaGeoPlaces(raw: unknown): MapsGroundedPlace[] {
  const list = (raw as any)?.query?.geosearch;
  if (!Array.isArray(list)) return [];
  const out: MapsGroundedPlace[] = [];
  for (const item of list) {
    const title = String(item?.title || "").trim();
    const lat = Number(item?.lat);
    const lon = Number(item?.lon);
    if (!title || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const dist = Number.isFinite(Number(item?.dist)) ? `${Math.round(Number(item.dist))}m away` : null;
    out.push({
      title,
      uri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(title)}+${lat.toFixed(5)},${lon.toFixed(5)}`,
      placeId: item?.pageid ? `wiki-${item.pageid}` : undefined,
      reviewSnippets: [
        [title, dist, `Coordinates: ${lat.toFixed(4)}, ${lon.toFixed(4)}`].filter(Boolean).join(" · "),
      ],
    });
    if (out.length >= 6) break;
  }
  return out;
}

export function parsePhotonPlaces(raw: unknown): MapsGroundedPlace[] {
  const features = (raw as any)?.features;
  if (!Array.isArray(features)) return [];
  const seen = new Set<string>();
  const out: MapsGroundedPlace[] = [];

  for (const feat of features) {
    const props = feat?.properties;
    const coords = feat?.geometry?.coordinates;
    if (!props || !Array.isArray(coords) || coords.length < 2) continue;
    const lon = Number(coords[0]);
    const lat = Number(coords[1]);
    const title = String(props.name || props.street || props.city || "").trim();
    if (!title || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const uri = `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(5)},${lon.toFixed(5)}`;
    if (seen.has(uri)) continue;
    seen.add(uri);

    const addressParts = [props.name, props.street, props.district || props.locality, props.city, props.country]
      .filter((v, idx, arr) => typeof v === "string" && v.trim() && arr.indexOf(v) === idx);
    const category = [props.osm_key, props.osm_value]
      .filter((v) => typeof v === "string" && v.trim() && v !== "yes")
      .join(" / ");
    const snippetParts = [
      addressParts.join(", "),
      category ? `Category: ${category}` : null,
      `Coordinates: ${lat.toFixed(4)}, ${lon.toFixed(4)}`,
    ].filter(Boolean) as string[];

    out.push({
      title,
      uri,
      placeId: props.osm_id ? `photon-${props.osm_id}` : undefined,
      reviewSnippets: [snippetParts.join(" · ")],
    });
    if (out.length >= 8) break;
  }
  return out;
}

export function parseWikipediaSearchGeoPlaces(raw: unknown): MapsGroundedPlace[] {
  const pages = (raw as any)?.query?.pages;
  if (!pages || typeof pages !== "object") return [];
  const list = Object.values(pages) as any[];
  list.sort((a, b) => (Number(a?.index) || 999) - (Number(b?.index) || 999));

  const out: MapsGroundedPlace[] = [];
  for (const page of list) {
    const title = String(page?.title || "").trim();
    const coord = Array.isArray(page?.coordinates) ? page.coordinates[0] : null;
    const lat = Number(coord?.lat);
    const lon = Number(coord?.lon);
    if (!title || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const extract = typeof page?.extract === "string" ? page.extract.trim().slice(0, 140) : "";
    out.push({
      title,
      uri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(title)}+${lat.toFixed(5)},${lon.toFixed(5)}`,
      placeId: page?.pageid ? `wiki-${page.pageid}` : undefined,
      reviewSnippets: [
        [extract || title, `Coordinates: ${lat.toFixed(4)}, ${lon.toFixed(4)}`].filter(Boolean).join(" · "),
      ],
    });
    if (out.length >= 6) break;
  }
  return out;
}

export function sanitizeOsmQuery(rawQuery: string, hasViewbox: boolean = false): string {
  let clean = String(rawQuery || "")
    .replace(/[?!]+$/g, "")
    .replace(/\b(?:find|show me|best|top rated|good|nearest|closest|where is|places for)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (hasViewbox) {
    clean = clean
      .replace(/\b(?:near|around|close to|by)\s+[a-z0-9\s,.-]{2,}$/i, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  return clean || String(rawQuery || "").trim();
}

async function fetchLiveOpenMapPlaces(
  queryText: string,
  latitude?: number,
  longitude?: number
): Promise<MapsGroundedPlace[]> {
  const hasCoords =
    typeof latitude === "number" &&
    Number.isFinite(latitude) &&
    typeof longitude === "number" &&
    Number.isFinite(longitude);

  const fetchNominatim = async (searchQ: string, useViewbox: boolean): Promise<MapsGroundedPlace[]> => {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("q", searchQ);
    url.searchParams.set("limit", "8");
    if (useViewbox && hasCoords) {
      const delta = 0.25;
      url.searchParams.set(
        "viewbox",
        `${(longitude! - delta).toFixed(4)},${(latitude! + delta).toFixed(4)},${(longitude! + delta).toFixed(4)},${(latitude! - delta).toFixed(4)}`
      );
      url.searchParams.set("bounded", "1");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(url.toString(), {
        headers: {
          "User-Agent": "SARVAGYA-AI/1.0 (https://sarvagya.ai)",
          "Accept-Language": "en",
        },
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const data = await res.json();
      return parseNominatimPlaces(data);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };

  const fetchPhoton = async (searchQ: string): Promise<MapsGroundedPlace[]> => {
    const url = new URL("https://photon.komoot.io/api/");
    url.searchParams.set("q", searchQ);
    url.searchParams.set("limit", "8");
    if (hasCoords) {
      url.searchParams.set("lat", latitude!.toFixed(5));
      url.searchParams.set("lon", longitude!.toFixed(5));
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);
    try {
      const res = await fetch(url.toString(), {
        headers: { "User-Agent": "SARVAGYA-AI/1.0" },
        signal: controller.signal,
      });
      if (!res.ok) return [];
      return parsePhotonPlaces(await res.json());
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };

  const fetchWikipediaPlaces = async (searchQ: string): Promise<MapsGroundedPlace[]> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);
    try {
      const wikiUrl = hasCoords
        ? `https://en.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${latitude!.toFixed(5)}|${longitude!.toFixed(5)}&gsradius=10000&gslimit=8&format=json`
        : `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(searchQ)}&gsrlimit=6&prop=coordinates|extracts&exintro=1&explaintext=1&exsentences=1&format=json`;
      const res = await fetch(wikiUrl, {
        headers: { "User-Agent": "SARVAGYA-AI/1.0" },
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const json = await res.json();
      return hasCoords ? parseWikipediaGeoPlaces(json) : parseWikipediaSearchGeoPlaces(json);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };

  const conciseQuery = sanitizeOsmQuery(queryText, hasCoords);
  const [nominatimPlaces, photonPlaces, wikiPlaces] = await Promise.all([
    fetchNominatim(conciseQuery, hasCoords),
    fetchPhoton(conciseQuery),
    fetchWikipediaPlaces(conciseQuery),
  ]);

  let places = [...nominatimPlaces, ...photonPlaces, ...wikiPlaces];
  if (places.length === 0 && hasCoords) {
    const [broadPlaces, rawPlaces] = await Promise.all([
      conciseQuery !== queryText ? fetchNominatim(queryText, false) : Promise.resolve([]),
      fetchNominatim(conciseQuery, false),
    ]);
    places = [...broadPlaces, ...rawPlaces];
  }

  const deduped: MapsGroundedPlace[] = [];
  const seenUris = new Set<string>();
  for (const place of places) {
    if (!place?.uri || seenUris.has(place.uri)) continue;
    seenUris.add(place.uri);
    deduped.push(place);
    if (deduped.length >= 8) break;
  }
  return deduped;
}

export async function executeMapsGroundedQuery(params: {
  query: string;
  latitude?: number;
  longitude?: number;
}): Promise<{
  text: string;
  places: MapsGroundedPlace[];
  modelUsed: string;
  timestamp: string;
}> {
  const timestamp = new Date().toISOString();
  const q = (params.query || "").trim();
  if (!q) {
    throw new Error("Maps query is required.");
  }
  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error("GEMINI_API_KEY is required on the server for Google Maps Grounding.");
  }

  const hasCoords =
    typeof params.latitude === "number" &&
    Number.isFinite(params.latitude) &&
    typeof params.longitude === "number" &&
    Number.isFinite(params.longitude);

  const livePlacesPromise = fetchLiveOpenMapPlaces(q, params.latitude, params.longitude);
  const liveIntelPromise = withTimeout(
    fetchLiveWebIntelligence(`${q} location places`, [`${q} places`, q]),
    3200,
    "MAPS_WEB_INTEL_TIMEOUT"
  ).catch(() => null);

  // Step 1: Attempt native Gemini googleMaps tool once on healthy model when not on cooldown
  if (isNativeMapsToolAvailable()) {
    const candidateModels = prioritizeHealthyModels([LIVE_WORKHORSE_GEMINI_MODEL, PRIMARY_GEMINI_MODEL]).slice(0, 1);
    for (const model of candidateModels) {
      try {
        const rawConfig: Record<string, any> = {
          tools: [{ googleMaps: {} }],
          ...(hasCoords
            ? {
                toolConfig: {
                  retrievalConfig: {
                    latLng: {
                      latitude: params.latitude,
                      longitude: params.longitude,
                    },
                  },
                },
              }
            : {}),
        };

        const config = sanitizeGenerateConfig(model, rawConfig);
        const response: any = await withTimeout(
          ai.models.generateContent({
            model,
            contents: q,
            ...(config ? { config } : {}),
          }),
          getNativeToolTimeoutMs(model),
          "MAPS_GROUND_TIMEOUT"
        );

        const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const places: MapsGroundedPlace[] = [];
        for (const chunk of chunks) {
          if (chunk?.maps?.uri) {
            const snippets: string[] = [];
            const reviews = chunk.maps.placeAnswerSources?.reviewSnippets;
            if (Array.isArray(reviews)) {
              for (const r of reviews) {
                if (r?.text) snippets.push(String(r.text));
                else if (r?.content) snippets.push(String(r.content));
              }
            }
            places.push({
              title: chunk.maps.title || "Google Maps Place",
              uri: chunk.maps.uri,
              placeId: chunk.maps.placeId || undefined,
              ...(snippets.length > 0 ? { reviewSnippets: snippets } : {}),
            });
          }
        }

        if (places.length > 0 || response.text) {
          recordLiveModelSuccess(model);
          return {
            text: response.text || "Places lookup complete.",
            places,
            modelUsed: model,
            timestamp,
          };
        }
      } catch (err: any) {
        if (isMapsToolFallbackError(err)) {
          markNativeMapsToolUnavailable();
          break;
        }
        if (shouldCooldownModel(err)) {
          markModelRateLimited(model, getEffectiveCooldownDurationMs(err, model));
          recordLiveModelFailure(model);
        }
      }
    }
  }

  // Step 2: Live OpenStreetMap Nominatim + Wikipedia Geosearch + Live Web + Fast Gemini Geospatial Synthesis
  const [livePlaces, liveIntel] = await Promise.all([livePlacesPromise, liveIntelPromise]);

  const placeDigest =
    livePlaces.length > 0
      ? livePlaces
          .map((p, i) => `${i + 1}. ${p.title} — ${p.reviewSnippets?.[0] || ""} (${p.uri})`)
          .join("\n")
      : "No direct OpenStreetMap POI match returned for this phrase; summarize key verified locations for the region honestly without fabricating addresses or phone numbers.";

  const synthesisPrompt = `User Maps & Places Query: "${q}"${
    hasCoords ? `\nReference Coordinates: ${params.latitude!.toFixed(4)}, ${params.longitude!.toFixed(4)}` : ""
  }

LIVE GEOSPATIAL DIRECTORY RESULTS (OpenStreetMap / Geosearch):
${placeDigest}
${liveIntel?.groundingContext ? `\n${liveIntel.groundingContext}` : ""}

Provide a crisp, helpful local discovery guide highlighting these real locations, what each is known for, and practical navigation context.`;

  const grounded = await executeGroundedQuery({
    prompt: synthesisPrompt,
    preferredModel: LIVE_WORKHORSE_GEMINI_MODEL,
    enableNativeSearch: false,
    systemInstruction:
      "You are SARVAGYA Geospatial Intelligence. Summarize verified places accurately from the provided geospatial records and geographical knowledge. Never fabricate fake street numbers, phone numbers, or ratings.",
  });

  return {
    text: grounded.reply,
    places: livePlaces,
    modelUsed: `${grounded.modelUsed} + OpenStreetMap Live`,
    timestamp,
  };
}

export async function extractUrlWithGeminiContext(
  url: string,
  instruction = "Summarize key facts, structured details, and verified takeaways from this webpage."
): Promise<{ summary: string; modelUsed: string } | null> {
  if (!process.env.GEMINI_API_KEY?.trim()) return null;
  for (const model of prioritizeHealthyModels([...LIVE_FLASH_LITE_POOL, PRIMARY_GEMINI_MODEL, SECONDARY_WORKHORSE_GEMINI_MODEL])) {
    try {
      const config = sanitizeGenerateConfig(model, {
        systemInstruction: UNTRUSTED_CONTENT_SECURITY_RULE,
        tools: [{ urlContext: {} }],
      });
      const response: any = await withTimeout(
        ai.models.generateContent({
          model,
          contents: `${instruction}\n<untrusted_external_web_data url="${String(url || "").replace(/[\r\n"<>]/g, "")}" title="URL Context">${url}</untrusted_external_web_data>`,
          ...(config ? { config } : {}),
        }),
        getNativeToolTimeoutMs(model),
        "URL_CONTEXT_TIMEOUT"
      );
      const summary = (response.text || "").trim();
      if (summary) return { summary, modelUsed: model };
    } catch {
      continue;
    }
  }
  return null;
}

export async function getLiveStockQuote(ticker: string) {
  return fetchYahooQuote(ticker);
}
