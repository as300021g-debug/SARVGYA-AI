// ============================================================================
// SARVAGYA AI — REAL TELEMETRY & LIVE WEB RETRIEVAL (LEAF SERVICE)
// Pure leaf module providing real-time financial market, weather, news RSS,
// Wikipedia full extracts, DuckDuckGo Instant Answer, and Hacker News retrieval.
// Zero mock data. Zero circular dependencies.
// ============================================================================

export interface LiveSource {
  title: string;
  uri: string;
}

const ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&([a-zA-Z]+);/g, (m, name) => ENTITY_MAP[name.toLowerCase()] ?? m)
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    });
}

/**
 * Clean HTML strings and decode named + numeric HTML entities cleanly.
 */
export function stripHtml(html: string): string {
  const unwrapped = String(html || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/?[a-zA-Z][^>]*>/g, " ")
    .replace(/<\/?[a-zA-Z][^>]*$/g, " ");

  const decoded = decodeHtmlEntities(unwrapped)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/?[a-zA-Z][^>]*>/g, " ")
    .replace(/<\/?[a-zA-Z][^>]*$/g, " ");

  return decodeHtmlEntities(decoded)
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_WORDS = new Set([
  "what", "when", "where", "which", "who", "whom", "whose", "why", "how",
  "is", "are", "was", "were", "the", "a", "an", "and", "or", "in", "on", "at",
  "for", "of", "to", "from", "with", "about", "right", "now", "currently",
  "today", "todays", "please", "tell", "me", "give", "can", "you", "latest", "top",
  "headline", "headlines", "news", "date", "day", "time", "current", "breaking",
  "update", "updates", "article", "articles", "year", "month", "week", "yesterday",
  "recent", "summary", "briefing", "worldwide", "main", "major", "biggest",
]);

/**
 * Decomposes compound natural-language questions into crisp web/wiki search sub-queries.
 */
export function extractSearchSubQueries(rawQuery: string): string[] {
  const firstBlock = String(rawQuery || "")
    .split(/\n(?:Organize|Include:?|Return|Cite|Only report|Format:|Rules:|Provide a clear|Candidate Responses:|Original (?:User )?Prompt:)/i)[0]
    .replace(/\s+/g, " ")
    .replace(/^\[(?:DEEP\s+REASONING[^\]]*|VOICE-CONVERSATIONAL[^\]]*|STEP-BY-STEP[^\]]*)\]\s*/i, "")
    .replace(
      /^(?:generate|create|write|perform|provide|give me|conduct)\s+.*?\b(?:daily\s+executive\s+briefing|deep\s+research\s+report|analysis|summary|overview|report)\b.*?(?:updates?\s+on:|stock\s+ticker|report\s+on:|on:|of:)\s*/i,
      ""
    )
    .replace(/^(?:Analyze\s+(?:biological\/chemical\/scientific\s+)?subject:|Original\s+(?:User\s+)?Prompt:|User\s+Request:)\s*/i, "")
    .replace(/\b(please tell me|can you tell me|right now|at the moment|as of today|latest news & updates on)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!firstBlock) return [];

  // Split multi-question prompts (e.g. "Who won X and who is Y?")
  const parts = firstBlock
    .split(/\?\s+|\s+\band\s+(?=(?:who|what|when|where|which|how)\b)/i)
    .map((p) => p.replace(/[?!]+$/g, "").trim())
    .filter((p) => p.length >= 3);

  const unique: string[] = [];
  for (const part of parts.slice(0, 3)) {
    const keywords = part
      .replace(/['"`]/g, "")
      .trim()
      .slice(0, 120);
    if (keywords && !unique.includes(keywords)) {
      unique.push(keywords);
    }
  }
  return unique.length > 0 ? unique : [firstBlock.slice(0, 120)];
}

export function extractSignificantTerms(query: string): string[] {
  return String(query || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

export function parseRssItems(xml: string, limit = 5, fallbackUrl = "https://news.google.com"): {
  headlines: string[];
  sources: LiveSource[];
} {
  const rssMatches = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)];
  const atomMatches = rssMatches.length === 0 ? [...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)] : [];
  const items = (rssMatches.length > 0 ? rssMatches : atomMatches).slice(0, limit);
  const headlines: string[] = [];
  const sources: LiveSource[] = [];

  for (const item of items) {
    const itemContent = item[1];
    const titleMatch = itemContent.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = itemContent.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const atomLinkHref = itemContent.match(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\/?>/i);
    const pubDateMatch = itemContent.match(/<(?:pubDate|published|updated)\b[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated)>/i);
    const descMatch = itemContent.match(/<(?:description|summary|content)\b[^>]*>([\s\S]*?)<\/(?:description|summary|content)>/i);

    if (titleMatch) {
      const rawTitle = stripHtml(titleMatch[1]);
      if (!rawTitle) continue;
      const dateStr = pubDateMatch ? ` [${stripHtml(pubDateMatch[1])}]` : "";
      const snippetRaw = descMatch ? stripHtml(descMatch[1]) : "";
      const snippet =
        snippetRaw && snippetRaw.length > 15 && !rawTitle.includes(snippetRaw.slice(0, 20))
          ? ` — ${snippetRaw.slice(0, 180)}`
          : "";
      headlines.push(`${rawTitle}${dateStr}${snippet}`);

      const rawLink = linkMatch ? stripHtml(linkMatch[1]) : atomLinkHref ? atomLinkHref[1].trim() : fallbackUrl;
      sources.push({
        title: rawTitle,
        uri: /^https?:\/\//i.test(rawLink) ? rawLink : fallbackUrl,
      });
    }
  }

  return { headlines, sources };
}

/**
 * Fetch live news headlines directly from Google News RSS search in real-time
 */
export async function fetchGoogleNewsRss(query: string): Promise<{ headlines: string[]; sources: LiveSource[] }> {
  try {
    const encoded = encodeURIComponent(query);
    const url = `https://news.google.com/rss/search?q=${encoded}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      signal: AbortSignal.timeout(1800),
    });
    if (!res.ok) return { headlines: [], sources: [] };
    const xml = await res.text();
    return parseRssItems(xml, 5, "https://news.google.com");
  } catch {
    return { headlines: [], sources: [] };
  }
}

/**
 * Fetch live Google News topic headlines (WORLD, TECHNOLOGY, BUSINESS, SCIENCE, SPORTS)
 */
export async function fetchGoogleNewsTopicFeed(
  topic: "WORLD" | "TECHNOLOGY" | "BUSINESS" | "SCIENCE" | "SPORTS" | "TOP"
): Promise<{ headlines: string[]; sources: LiveSource[] }> {
  try {
    const url =
      topic === "TOP"
        ? "https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en"
        : `https://news.google.com/rss/headlines/section/topic/${topic}?hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      signal: AbortSignal.timeout(1800),
    });
    if (!res.ok) return { headlines: [], sources: [] };
    const xml = await res.text();
    return parseRssItems(xml, 6, "https://news.google.com");
  } catch {
    return { headlines: [], sources: [] };
  }
}

/**
 * Fetch verified live publisher RSS/Atom feeds by category/topic (BBC, TechCrunch, The Verge, NPR, NASA, NYT)
 */
export async function fetchLiveCategoryNewsRss(
  categoryOrTopic: string = "technology",
  country: string = "global"
): Promise<{ headlines: string[]; sources: LiveSource[] }> {
  const cat = String(categoryOrTopic || "technology").toLowerCase();
  const ctry = String(country || "global").toLowerCase();

  const feedList: Array<{ url: string; fallback: string; publisher: string }> = [];

  if (/\b(tech|technology|ai|software|cyber|startup|compute)\b/i.test(cat)) {
    feedList.push(
      { url: "https://feeds.bbci.co.uk/news/technology/rss.xml", fallback: "https://www.bbc.com/news/technology", publisher: "BBC Technology" },
      { url: "https://techcrunch.com/feed/", fallback: "https://techcrunch.com", publisher: "TechCrunch" },
      { url: "https://www.theverge.com/rss/index.xml", fallback: "https://www.theverge.com", publisher: "The Verge" }
    );
  } else if (/\b(biz|business|finance|market|stock|econ)\b/i.test(cat)) {
    feedList.push(
      { url: "https://feeds.bbci.co.uk/news/business/rss.xml", fallback: "https://www.bbc.com/news/business", publisher: "BBC Business" },
      { url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114", fallback: "https://www.cnbc.com", publisher: "CNBC" }
    );
  } else if (/\b(science|space|nasa|physics|health|climate)\b/i.test(cat)) {
    feedList.push(
      { url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", fallback: "https://www.bbc.com/news/science_and_environment", publisher: "BBC Science" },
      { url: "https://www.nasa.gov/news-release/feed/", fallback: "https://www.nasa.gov", publisher: "NASA" }
    );
  } else if (/\b(sport|sports|cricket|football|f1|tennis)\b/i.test(cat)) {
    feedList.push(
      { url: "https://feeds.bbci.co.uk/sport/rss.xml", fallback: "https://www.bbc.com/sport", publisher: "BBC Sport" },
      { url: "https://www.espn.com/espn/rss/news", fallback: "https://www.espn.com", publisher: "ESPN" }
    );
  } else if (/\b(entertain|culture|arts|film|music)\b/i.test(cat)) {
    feedList.push(
      { url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml", fallback: "https://www.bbc.com/news/entertainment_and_arts", publisher: "BBC Entertainment" }
    );
  } else {
    feedList.push(
      { url: "https://feeds.bbci.co.uk/news/world/rss.xml", fallback: "https://www.bbc.com/news/world", publisher: "BBC World" },
      { url: "https://feeds.npr.org/1001/rss.xml", fallback: "https://www.npr.org", publisher: "NPR News" },
      { url: "https://rss.nytimes.com/services/xml/rss/nyt/World.xml", fallback: "https://www.nytimes.com", publisher: "NYT World" }
    );
  }

  if (/\b(india|in)\b/i.test(ctry) || /\bindia\b/i.test(cat)) {
    feedList.push({
      url: "https://timesofindia.indiatimes.com/rssfeedstopstories.cms",
      fallback: "https://timesofindia.indiatimes.com",
      publisher: "Times of India",
    });
  }

  const settled = await Promise.allSettled(
    feedList.map(async (f) => {
      const res = await fetch(f.url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
        },
        signal: AbortSignal.timeout(2800),
      });
      if (!res.ok) return { headlines: [] as string[], sources: [] as LiveSource[] };
      const xml = await res.text();
      const parsed = parseRssItems(xml, 5, f.fallback);
      return {
        headlines: parsed.headlines.map((h) => `[${f.publisher}] ${h}`),
        sources: parsed.sources.map((s) => ({
          title: s.title.includes(f.publisher) ? s.title : `${s.title} (${f.publisher})`,
          uri: s.uri,
        })),
      };
    })
  );

  const headlines: string[] = [];
  const sources: LiveSource[] = [];
  const seenUris = new Set<string>();

  for (const r of settled) {
    if (r.status !== "fulfilled") continue;
    for (let i = 0; i < r.value.headlines.length; i++) {
      const h = r.value.headlines[i];
      const s = r.value.sources[i];
      if (h && !headlines.includes(h)) headlines.push(h);
      if (s?.uri && !seenUris.has(s.uri)) {
        seenUris.add(s.uri);
        sources.push(s);
      }
    }
  }

  return { headlines: headlines.slice(0, 12), sources: sources.slice(0, 12) };
}

/**
 * Fetch live Bing News RSS search results
 */
export async function fetchBingNewsRss(query: string): Promise<{ headlines: string[]; sources: LiveSource[] }> {
  try {
    const encoded = encodeURIComponent(query);
    const url = `https://www.bing.com/news/search?q=${encoded}&format=rss`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      signal: AbortSignal.timeout(2800),
    });
    if (!res.ok) return { headlines: [], sources: [] };
    const xml = await res.text();
    return parseRssItems(xml, 5, "https://www.bing.com/news");
  } catch {
    return { headlines: [], sources: [] };
  }
}

/**
 * Fetch Hacker News stories via Algolia real-time JSON API (fast for tech/AI/startup queries)
 */
export async function fetchHackerNewsStories(query: string): Promise<{ snippets: string[]; sources: LiveSource[] }> {
  try {
    const cleanTerms = extractSignificantTerms(query).slice(0, 5).join(" ") || query;
    const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(cleanTerms)}&tags=story&hitsPerPage=4`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return { snippets: [], sources: [] };
    const data: any = await res.json();
    const hits = Array.isArray(data?.hits) ? data.hits : [];
    const snippets: string[] = [];
    const sources: LiveSource[] = [];
    for (const h of hits) {
      const title = stripHtml(String(h.title || ""));
      const uri = String(h.url || (h.objectID ? `https://news.ycombinator.com/item?id=${h.objectID}` : ""));
      const dateStr = h.created_at ? ` (${String(h.created_at).split("T")[0]})` : "";
      if (title && uri) {
        snippets.push(`Tech/HN: ${title}${dateStr} [${uri}]`);
        sources.push({ title, uri });
      }
    }
    return { snippets, sources };
  } catch {
    return { snippets: [], sources: [] };
  }
}

/**
 * Fetch DuckDuckGo Instant Answer JSON (clean encyclopedic entity lookup)
 */
export async function fetchDuckDuckGoInstant(query: string): Promise<{ snippets: string[]; sources: LiveSource[] }> {
  try {
    const terms = extractSignificantTerms(query).slice(0, 6).join(" ") || query;
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(terms)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetch(url, {
      headers: { "User-Agent": "SarvagyaAI/2.0" },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return { snippets: [], sources: [] };
    const data: any = await res.json();
    const snippets: string[] = [];
    const sources: LiveSource[] = [];
    const abstractText = stripHtml(String(data?.AbstractText || ""));
    if (abstractText) {
      const heading = stripHtml(String(data?.Heading || terms));
      const uri = String(data?.AbstractURL || "");
      snippets.push(`${heading}: ${abstractText}`);
      if (uri) {
        sources.push({ title: `${heading} - ${data?.AbstractSource || "Reference"}`, uri });
      }
    }
    return { snippets, sources };
  } catch {
    return { snippets: [], sources: [] };
  }
}

/**
 * Combined fast live web snippets using Google News RSS + Bing News RSS + DDG Instant Answer
 */
export async function fetchWebSnippets(query: string): Promise<{ snippets: string[]; sources: LiveSource[] }> {
  try {
    const [bingRes, ddgRes] = await Promise.all([
      fetchBingNewsRss(query),
      fetchDuckDuckGoInstant(query),
    ]);
    return {
      snippets: [...ddgRes.snippets, ...bingRes.headlines],
      sources: [...ddgRes.sources, ...bingRes.sources],
    };
  } catch {
    return { snippets: [], sources: [] };
  }
}

/**
 * Fetch live Wikipedia full lead extracts via `generator=search` + `prop=extracts|info`
 * with strict relevance filtering so unrelated pages are never injected.
 */
const WIKI_META_NOISE = new Set([
  "conduct", "comprehensive", "citation", "backed", "structured", "findings",
  "primary", "evidence", "quantitative", "context", "questions", "detailed",
  "exhaustive", "analyze", "analysis", "biological", "chemical", "scientific",
  "subject", "category", "overview", "summary", "report", "research", "verify",
  "verified", "provide", "explain", "compare", "include", "structured",
]);

export async function fetchWikipediaFacts(query: string): Promise<{ facts: string[]; sources: LiveSource[] }> {
  try {
    const rawTerms = extractSignificantTerms(query);
    const filteredTerms = rawTerms.filter((t) => !WIKI_META_NOISE.has(t));
    const terms = filteredTerms.length > 0 ? filteredTerms : rawTerms;
    const searchQuery = (terms.length >= 2 ? terms.slice(0, 7).join(" ") : terms[0] || query).trim();
    if (!searchQuery) return { facts: [], sources: [] };

    const encoded = encodeURIComponent(searchQuery);
    const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encoded}&gsrlimit=4&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exchars=1400&redirects=1&format=json`;
    const res = await fetch(url, {
      headers: { "User-Agent": "SarvagyaAI/2.0 (https://sarvagya.ai)" },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { facts: [], sources: [] };

    const data: any = await res.json();
    const pages = Object.values(data?.query?.pages || {}) as any[];
    if (pages.length === 0) return { facts: [], sources: [] };

    // Sort by generator index & score relevance
    pages.sort((a, b) => (a.index ?? 99) - (b.index ?? 99));

    const facts: string[] = [];
    const sources: LiveSource[] = [];

    for (const page of pages) {
      const title = String(page.title || "").trim();
      const extract = stripHtml(String(page.extract || ""));
      if (!title || !extract || extract.length < 40) continue;

      const titleLower = title.toLowerCase();
      const haystack = `${titleLower} ${extract.toLowerCase()}`;
      const matchCount = terms.filter((t) => haystack.includes(t)).length;
      const titleMatches = terms.filter((t) => titleLower.includes(t)).length;
      const requiredMatches = terms.length >= 3 ? 2 : 1;
      if (matchCount < requiredMatches) continue;
      if (terms.length >= 3 && titleMatches === 0 && matchCount < Math.ceil(terms.length * 0.5)) continue;

      const pageUrl =
        String(page.fullurl || "") ||
        `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
      facts.push(`Wikipedia [${title}]: ${extract.slice(0, 1200)}`);
      sources.push({ title: `${title} - Wikipedia`, uri: pageUrl });
      if (facts.length >= 2) break;
    }

    return { facts, sources };
  } catch {
    return { facts: [], sources: [] };
  }
}

/**
 * Fetch live biomedical literature records from NCBI PubMed E-Utilities API.
 */
export async function fetchPubMedSummary(query: string): Promise<{
  articles: Array<{ pmid: string; title: string; journal: string; pubDate: string; url: string }>;
  sources: LiveSource[];
}> {
  try {
    const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(query)}&retmax=4&sort=relevance&retmode=json`;
    const searchRes = await fetch(searchUrl, { signal: AbortSignal.timeout(3000) });
    if (!searchRes.ok) return { articles: [], sources: [] };
    const searchData: any = await searchRes.json();
    const idList: string[] = Array.isArray(searchData?.esearchresult?.idlist)
      ? searchData.esearchresult.idlist.slice(0, 4)
      : [];
    if (idList.length === 0) return { articles: [], sources: [] };

    const sumUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${idList.join(",")}&retmode=json`;
    const sumRes = await fetch(sumUrl, { signal: AbortSignal.timeout(3000) });
    if (!sumRes.ok) return { articles: [], sources: [] };
    const sumData: any = await sumRes.json();

    const articles: Array<{ pmid: string; title: string; journal: string; pubDate: string; url: string }> = [];
    const sources: LiveSource[] = [];
    for (const pmid of idList) {
      const rec = sumData?.result?.[pmid];
      if (!rec?.title) continue;
      const cleanTitle = stripHtml(String(rec.title));
      const url = `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
      articles.push({
        pmid,
        title: cleanTitle,
        journal: String(rec.fulljournalname || rec.source || "PubMed"),
        pubDate: String(rec.pubdate || ""),
        url,
      });
      sources.push({ title: `${cleanTitle} (PubMed ${pmid})`, uri: url });
    }
    return { articles, sources };
  } catch {
    return { articles: [], sources: [] };
  }
}

const REALISTIC_BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
};

export interface LiveEquityQuote {
  symbol: string;
  price: number;
  prevClose: number;
  changePercent: number;
  dayHigh: number | null;
  dayLow: number | null;
  currency: string;
  exchangeName: string;
  marketState: string | null;
  exchangeDataDelayedBy: number;
  freshness: "LIVE_PROVIDER_DATA" | "DELAYED_PROVIDER_DATA";
  timestamp: string;
  isLive: boolean;
  provider?: string;
}

export function resolveAlternateMarketSymbols(ticker: string): {
  base: string;
  yahoo: string;
  cnbc: string;
  googleCandidates: string[];
  nasdaqEligible: boolean;
  defaultCurrency: string;
} {
  const sym = ticker.toUpperCase().trim();
  if (sym.endsWith(".NS")) {
    const base = sym.slice(0, -3);
    return {
      base,
      yahoo: sym,
      cnbc: `${base}-IN`,
      googleCandidates: [`${base}:NSE`, `${base}:BOM`],
      nasdaqEligible: false,
      defaultCurrency: "INR",
    };
  }
  if (sym.endsWith(".BO")) {
    const base = sym.slice(0, -3);
    return {
      base,
      yahoo: sym,
      cnbc: `${base}-IN`,
      googleCandidates: [`${base}:BOM`, `${base}:NSE`],
      nasdaqEligible: false,
      defaultCurrency: "INR",
    };
  }
  if (sym.endsWith(".L")) {
    const base = sym.slice(0, -2);
    return {
      base,
      yahoo: sym,
      cnbc: `${base}-GB`,
      googleCandidates: [`${base}:LON`],
      nasdaqEligible: false,
      defaultCurrency: "GBP",
    };
  }
  if (sym.endsWith("-USD") || sym.endsWith("-INR")) {
    const [base, quoteCur] = sym.split("-");
    return {
      base,
      yahoo: sym,
      cnbc: `${base}.CM=`,
      googleCandidates: [`${base}-${quoteCur}`],
      nasdaqEligible: false,
      defaultCurrency: quoteCur || "USD",
    };
  }
  const hasDotOrSpecial = /[.^=/-]/.test(sym);
  return {
    base: sym,
    yahoo: sym,
    cnbc: sym,
    googleCandidates: hasDotOrSpecial ? [] : [`${sym}:NASDAQ`, `${sym}:NYSE`, `${sym}:NSE`],
    nasdaqEligible: !hasDotOrSpecial,
    defaultCurrency: "USD",
  };
}

export function parseCnbcQuoteJson(data: any, fallbackSymbol: string): LiveEquityQuote | null {
  const rawList = data?.FormattedQuoteResult?.FormattedQuote;
  const item = Array.isArray(rawList) ? rawList[0] : rawList;
  if (!item) return null;

  const parseNum = (val: unknown): number => {
    if (typeof val === "number") return val;
    const cleaned = String(val ?? "").replace(/[^0-9.-]/g, "");
    return cleaned ? Number.parseFloat(cleaned) : NaN;
  };

  const price = parseNum(item.last);
  if (!Number.isFinite(price) || price <= 0) return null;

  const prevCloseRaw = parseNum(item.previous_day_closing);
  const changeRaw = parseNum(item.change);
  const prevClose =
    Number.isFinite(prevCloseRaw) && prevCloseRaw > 0
      ? prevCloseRaw
      : Number.isFinite(changeRaw)
      ? Math.max(0.01, price - changeRaw)
      : price;
  const pctRaw = parseNum(item.change_pct);
  const changePercent = Number.isFinite(pctRaw)
    ? pctRaw
    : prevClose > 0
    ? ((price - prevClose) / prevClose) * 100
    : 0;
  const highRaw = parseNum(item.high);
  const lowRaw = parseNum(item.low);
  const currencyMap: Record<string, string> = { "$": "USD", "₹": "INR", "€": "EUR", "£": "GBP", "¥": "JPY" };
  const rawCur = String(item.currencyCode || item.currency || "").trim();
  const currency = currencyMap[rawCur] || (rawCur.length === 3 ? rawCur.toUpperCase() : "USD");

  return {
    symbol: fallbackSymbol.toUpperCase(),
    price: parseFloat(price.toFixed(2)),
    prevClose: parseFloat(prevClose.toFixed(2)),
    changePercent: parseFloat(changePercent.toFixed(2)),
    dayHigh: Number.isFinite(highRaw) && highRaw > 0 ? parseFloat(highRaw.toFixed(2)) : null,
    dayLow: Number.isFinite(lowRaw) && lowRaw > 0 ? parseFloat(lowRaw.toFixed(2)) : null,
    currency,
    exchangeName: String(item.exchange || item.provider || "CNBC Global Markets"),
    marketState: item.curmktstatus ? String(item.curmktstatus) : null,
    exchangeDataDelayedBy: 0,
    freshness: "LIVE_PROVIDER_DATA",
    timestamp: new Date().toISOString(),
    isLive: true,
    provider: "CNBC Live Quote",
  };
}

export function parseNasdaqQuoteJson(data: any, fallbackSymbol: string): LiveEquityQuote | null {
  const node = data?.data;
  const primary = node?.primaryData;
  if (!primary) return null;

  const parseNum = (val: unknown): number => {
    const cleaned = String(val ?? "").replace(/[^0-9.-]/g, "");
    return cleaned ? Number.parseFloat(cleaned) : NaN;
  };
  const price = parseNum(primary.lastSalePrice);
  if (!Number.isFinite(price) || price <= 0) return null;

  const netChange = parseNum(primary.netChange);
  const prevClose = Number.isFinite(netChange) ? Math.max(0.01, price - netChange) : price;
  const pct = parseNum(primary.percentageChange);
  const changePercent = Number.isFinite(pct)
    ? pct
    : prevClose > 0
    ? ((price - prevClose) / prevClose) * 100
    : 0;

  return {
    symbol: String(node?.symbol || fallbackSymbol).toUpperCase(),
    price: parseFloat(price.toFixed(2)),
    prevClose: parseFloat(prevClose.toFixed(2)),
    changePercent: parseFloat(changePercent.toFixed(2)),
    dayHigh: null,
    dayLow: null,
    currency: "USD",
    exchangeName: String(node?.exchange || "NASDAQ"),
    marketState: node?.marketStatus ? String(node.marketStatus) : null,
    exchangeDataDelayedBy: 0,
    freshness: "LIVE_PROVIDER_DATA",
    timestamp: new Date().toISOString(),
    isLive: true,
    provider: "Nasdaq Market Feed",
  };
}

export function parseGoogleFinanceHtml(
  html: string,
  requestedSymbol: string,
  defaultCurrency = "USD",
  exchangeLabel = "Global Exchange"
): LiveEquityQuote | null {
  const priceMatch = html.match(/data-last-price="([0-9]+(?:\.[0-9]+)?)"/i);
  if (!priceMatch) return null;
  const price = Number.parseFloat(priceMatch[1]);
  if (!Number.isFinite(price) || price <= 0) return null;

  const prevMatch = html.match(/data-previous-close="([0-9]+(?:\.[0-9]+)?)"/i);
  const prevClose = prevMatch ? Number.parseFloat(prevMatch[1]) : price;
  const curMatch = html.match(/data-currency-code="([A-Z]{3})"/i);
  const exchMatch = html.match(/data-exchange="([A-Z0-9]+)"/i);
  const changePercent = prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : 0;

  return {
    symbol: requestedSymbol.toUpperCase(),
    price: parseFloat(price.toFixed(2)),
    prevClose: parseFloat(prevClose.toFixed(2)),
    changePercent: parseFloat(changePercent.toFixed(2)),
    dayHigh: null,
    dayLow: null,
    currency: curMatch ? curMatch[1].toUpperCase() : defaultCurrency,
    exchangeName: exchMatch ? exchMatch[1] : exchangeLabel,
    marketState: null,
    exchangeDataDelayedBy: 0,
    freshness: "LIVE_PROVIDER_DATA",
    timestamp: new Date().toISOString(),
    isLive: true,
    provider: "Google Finance",
  };
}

/**
 * Fetch live stock market / crypto quote across Yahoo (query2 -> query1), CNBC, Nasdaq & Google Finance.
 */
export async function getLiveStockQuote(ticker: string): Promise<LiveEquityQuote | null> {
  const symbol = ticker.toUpperCase().trim();
  if (!symbol) return null;
  const resolved = resolveAlternateMarketSymbols(symbol);

  // 1. Yahoo Finance query2 then query1 with standard browser User-Agent
  for (const host of ["query2.finance.yahoo.com", "query1.finance.yahoo.com"]) {
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`;
      const res = await fetch(url, {
        headers: { ...REALISTIC_BROWSER_HEADERS, Referer: "https://finance.yahoo.com/" },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const meta = data.chart?.result?.[0]?.meta;
      if (meta && Number.isFinite(Number(meta.regularMarketPrice))) {
        const price = Number(meta.regularMarketPrice);
        const prevClose = Number.isFinite(Number(meta.chartPreviousClose))
          ? Number(meta.chartPreviousClose)
          : price;
        const change = prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : 0;
        const rawHigh = Number(meta.regularMarketDayHigh);
        const rawLow = Number(meta.regularMarketDayLow);
        const delayedBy = Number(meta.exchangeDataDelayedBy ?? 0);
        return {
          symbol: meta.symbol || symbol,
          price: parseFloat(price.toFixed(2)),
          prevClose: parseFloat(prevClose.toFixed(2)),
          changePercent: parseFloat(change.toFixed(2)),
          dayHigh: Number.isFinite(rawHigh) && rawHigh > 0 ? parseFloat(rawHigh.toFixed(2)) : null,
          dayLow: Number.isFinite(rawLow) && rawLow > 0 ? parseFloat(rawLow.toFixed(2)) : null,
          currency: meta.currency || resolved.defaultCurrency,
          exchangeName: meta.exchangeName || "Global Exchange",
          marketState: meta.marketState ? String(meta.marketState) : null,
          exchangeDataDelayedBy: Number.isFinite(delayedBy) ? delayedBy : 0,
          freshness: delayedBy > 0 ? "DELAYED_PROVIDER_DATA" : "LIVE_PROVIDER_DATA",
          timestamp: new Date().toISOString(),
          isLive: true,
          provider: host,
        };
      }
    } catch {}
  }

  // 2. Live Fallbacks: CNBC + Nasdaq + Google Finance
  const fallbackAttempts: Array<Promise<LiveEquityQuote | null>> = [
    fetch(
      `https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${encodeURIComponent(resolved.cnbc)}&requestMethod=itv&noCache=${Date.now()}&partnerId=2&fund=1&exthrs=1&output=json`,
      { headers: REALISTIC_BROWSER_HEADERS, signal: AbortSignal.timeout(5000) }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => parseCnbcQuoteJson(d, symbol))
      .catch(() => null),
  ];

  if (resolved.nasdaqEligible) {
    fallbackAttempts.push(
      fetch(`https://api.nasdaq.com/api/quote/${encodeURIComponent(resolved.base)}/info?assetclass=stocks`, {
        headers: { ...REALISTIC_BROWSER_HEADERS, Origin: "https://www.nasdaq.com", Referer: "https://www.nasdaq.com/" },
        signal: AbortSignal.timeout(5000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => parseNasdaqQuoteJson(d, symbol))
        .catch(() => null)
    );
  }

  for (const gSym of resolved.googleCandidates.slice(0, 2)) {
    fallbackAttempts.push(
      fetch(`https://www.google.com/finance/quote/${encodeURIComponent(gSym)}`, {
        headers: { ...REALISTIC_BROWSER_HEADERS, Accept: "text/html,application/xhtml+xml" },
        signal: AbortSignal.timeout(5000),
      })
        .then((r) => (r.ok ? r.text() : ""))
        .then((html) =>
          html
            ? parseGoogleFinanceHtml(
                html,
                symbol,
                resolved.defaultCurrency,
                gSym.split(":")[1] || "Global Exchange"
              )
            : null
        )
        .catch(() => null)
    );
  }

  const settled = await Promise.all(fallbackAttempts);
  for (const quote of settled) {
    if (quote && Number.isFinite(quote.price) && quote.price > 0) {
      return quote;
    }
  }
  return null;
}

export interface GeocodedPlaceResult {
  lat: number;
  lon: number;
  label: string;
  provider: string;
}

const KNOWN_GLOBAL_CITIES: Record<string, { lat: number; lon: number; label: string }> = {
  "new delhi": { lat: 28.6139, lon: 77.209, label: "New Delhi, India" },
  delhi: { lat: 28.6139, lon: 77.209, label: "New Delhi, India" },
  mumbai: { lat: 19.076, lon: 72.8777, label: "Mumbai, India" },
  bangalore: { lat: 12.9716, lon: 77.5946, label: "Bengaluru, India" },
  bengaluru: { lat: 12.9716, lon: 77.5946, label: "Bengaluru, India" },
  "new york": { lat: 40.7128, lon: -74.006, label: "New York, USA" },
  london: { lat: 51.5074, lon: -0.1278, label: "London, UK" },
  tokyo: { lat: 35.6762, lon: 139.6503, label: "Tokyo, Japan" },
  "san francisco": { lat: 37.7749, lon: -122.4194, label: "San Francisco, USA" },
  paris: { lat: 48.8566, lon: 2.3522, label: "Paris, France" },
  sydney: { lat: -33.8688, lon: 151.2093, label: "Sydney, Australia" },
  singapore: { lat: 1.3521, lon: 103.8198, label: "Singapore" },
  dubai: { lat: 25.2048, lon: 55.2708, label: "Dubai, UAE" },
};

/**
 * Multi-provider universal geocoder combining exact coordinates, Open-Meteo,
 * Photon OpenStreetMap (handles landmarks, stations, airports), and Wikipedia GeoSearch.
 */
export async function geocodeLocationUniversal(
  rawQuery: string,
  options?: { regionBiasIndia?: boolean }
): Promise<GeocodedPlaceResult | null> {
  const input = String(rawQuery || "").trim();
  if (!input) return null;

  const coordMatch = input.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lon = Number(coordMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      return { lat, lon, label: input, provider: "explicit-coordinates" };
    }
  }

  const lower = input.toLowerCase();
  if (KNOWN_GLOBAL_CITIES[lower]) {
    return { ...KNOWN_GLOBAL_CITIES[lower], provider: "known-city-alias" };
  }

  const cleanCityTerm = input.split(",")[0].trim() || input;
  const openMeteoPromise = fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanCityTerm)}&count=3&language=en&format=json`,
    { headers: REALISTIC_BROWSER_HEADERS, signal: AbortSignal.timeout(6500) }
  )
    .then((r) => (r.ok ? r.json() : null))
    .then((d: any): GeocodedPlaceResult | null => {
      const results = Array.isArray(d?.results) ? d.results : [];
      const hit =
        (options?.regionBiasIndia
          ? results.find((x: any) => String(x?.country_code || "").toUpperCase() === "IN")
          : null) || results[0];
      if (hit && Number.isFinite(Number(hit.latitude)) && Number.isFinite(Number(hit.longitude))) {
        return {
          lat: Number(hit.latitude),
          lon: Number(hit.longitude),
          label: [hit.name, hit.admin1, hit.country].filter(Boolean).join(", "),
          provider: "open-meteo-geocoding",
        };
      }
      return null;
    })
    .catch(() => null);

  const photonQuery = options?.regionBiasIndia && !/\bindia\b/i.test(input) ? `${input} India` : input;
  const photonPromise = fetch(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(photonQuery)}&limit=5&lang=en`,
    { headers: REALISTIC_BROWSER_HEADERS, signal: AbortSignal.timeout(6500) }
  )
    .then((r) => (r.ok ? r.json() : null))
    .then((d: any): GeocodedPlaceResult | null => {
      const features = Array.isArray(d?.features) ? d.features : [];
      const picked =
        (options?.regionBiasIndia
          ? features.find((f: any) => {
              const cc = String(f?.properties?.countrycode || "").toUpperCase();
              const coords = f?.geometry?.coordinates;
              return (
                (cc === "IN" || String(f?.properties?.country || "").toLowerCase() === "india") &&
                Array.isArray(coords) &&
                coords[1] >= 6 &&
                coords[1] <= 38 &&
                coords[0] >= 67 &&
                coords[0] <= 98
              );
            })
          : null) || features[0];
      const coords = picked?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2 && Number.isFinite(Number(coords[0])) && Number.isFinite(Number(coords[1]))) {
        const p = picked.properties || {};
        const label = [p.name, p.city || p.state, p.country].filter(Boolean).join(", ") || input;
        return {
          lat: Number(coords[1]),
          lon: Number(coords[0]),
          label,
          provider: "photon-osm",
        };
      }
      return null;
    })
    .catch(() => null);

  const wikiGeoPromise = fetch(
    `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(input)}&gsrlimit=3&prop=coordinates&format=json&origin=*`,
    { headers: REALISTIC_BROWSER_HEADERS, signal: AbortSignal.timeout(6500) }
  )
    .then((r) => (r.ok ? r.json() : null))
    .then((d: any): GeocodedPlaceResult | null => {
      const pages = Object.values(d?.query?.pages || {}) as any[];
      for (const page of pages) {
        const c = Array.isArray(page?.coordinates) ? page.coordinates[0] : null;
        if (c && Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lon))) {
          return {
            lat: Number(c.lat),
            lon: Number(c.lon),
            label: String(page.title || input),
            provider: "wikipedia-geosearch",
          };
        }
      }
      return null;
    })
    .catch(() => null);

  const [omHit, photonHit, wikiHit] = await Promise.all([openMeteoPromise, photonPromise, wikiGeoPromise]);
  return photonHit && input.split(/\s+/).length >= 3
    ? photonHit
    : omHit || photonHit || wikiHit || null;
}

/**
 * Extract a requested city/location from a natural-language weather query.
 */
export function extractWeatherLocationQuery(query: string): string | null {
  const clean = query.replace(/[?!.]+$/g, "").trim();
  if (!clean) return null;

  let candidate: string | null = null;
  const prepMatch = clean.match(
    /\b(?:weather|temperature|forecast|rain|climate|humidity|degrees)\b(?:\s+\w+){0,2}?\s+(?:in|at|for|of|near|around)\s+([A-Za-z][A-Za-z\s,.-]{1,50})/i
  );
  if (prepMatch?.[1]) {
    candidate = prepMatch[1];
  } else {
    const prefixMatch = clean.match(
      /^([A-Za-z][A-Za-z\s,.-]{1,40}?)\s+(?:weather|temperature|forecast|climate)\b/i
    );
    if (prefixMatch?.[1]) {
      candidate = prefixMatch[1];
    }
  }

  if (!candidate) return null;

  candidate = candidate
    .split(",")[0]
    .replace(/\b(today|tomorrow|tonight|now|right now|currently|this week|live|report|conditions|please|celsius|fahrenheit)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (
    !candidate ||
    candidate.length < 2 ||
    /^(here|there|my|the|a|an|local|outside|today|now|current)$/i.test(candidate)
  ) {
    return null;
  }

  return candidate;
}

/**
 * Fetch live weather data if weather query detected (Open-Meteo + MET Norway / wttr.in fallback)
 */
export async function fetchLiveWeather(query: string): Promise<{ weatherText?: string; source?: LiveSource }> {
  if (!/\b(weather|temperature|forecast|rain|climate|humidity|degrees)\b/i.test(query)) {
    return {};
  }

  let matchedCity: { lat: number; lon: number; name: string } | null = null;
  const qLower = query.toLowerCase();
  for (const [key, val] of Object.entries(KNOWN_GLOBAL_CITIES)) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(qLower)) {
      matchedCity = { lat: val.lat, lon: val.lon, name: val.label };
      break;
    }
  }

  if (!matchedCity) {
    const cityCandidate = extractWeatherLocationQuery(query);
    if (!cityCandidate) return {};
    const resolved = await geocodeLocationUniversal(cityCandidate);
    if (!resolved) return {};
    matchedCity = { lat: resolved.lat, lon: resolved.lon, name: resolved.label };
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${matchedCity.lat}&longitude=${matchedCity.lon}&current_weather=true`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (res.ok) {
      const data = await res.json();
      const cw = data.current_weather;
      if (cw) {
        return {
          weatherText: `LIVE METEOROLOGICAL TELEMETRY [${matchedCity.name}]: Temperature = ${cw.temperature}°C, Windspeed = ${cw.windspeed} km/h, Wind Direction = ${cw.winddirection}°, Time = ${cw.time}. (Data sourced in real-time from Open-Meteo).`,
          source: {
            title: `Real-Time Weather for ${matchedCity.name} - Open-Meteo`,
            uri: `https://open-meteo.com/en/docs#latitude=${matchedCity.lat}&longitude=${matchedCity.lon}`,
          },
        };
      }
    }
  } catch {}

  // Live fallback: MET Norway Locationforecast 2.0
  try {
    const metUrl = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${matchedCity.lat.toFixed(4)}&lon=${matchedCity.lon.toFixed(4)}`;
    const metRes = await fetch(metUrl, {
      headers: { "User-Agent": "SarvagyaAI/1.0 (https://sarvagya.ai)" },
      signal: AbortSignal.timeout(7000),
    });
    if (metRes.ok) {
      const metJson: any = await metRes.json();
      const ts = metJson?.properties?.timeseries?.[0];
      const details = ts?.data?.instant?.details;
      if (details && Number.isFinite(Number(details.air_temperature))) {
        const tempC = Number(details.air_temperature);
        const windKmh = Number.isFinite(Number(details.wind_speed))
          ? Number((Number(details.wind_speed) * 3.6).toFixed(1))
          : 0;
        const humidity = Number.isFinite(Number(details.relative_humidity))
          ? Number(details.relative_humidity)
          : null;
        return {
          weatherText: `LIVE METEOROLOGICAL TELEMETRY [${matchedCity.name}]: Temperature = ${tempC}°C${humidity !== null ? `, Humidity = ${humidity}%` : ""}, Windspeed = ${windKmh} km/h, Time = ${ts.time}. (Data sourced in real-time from MET Norway).`,
          source: {
            title: `Real-Time Weather for ${matchedCity.name} - MET Norway`,
            uri: `https://www.yr.no/en/forecast/daily-table/${matchedCity.lat.toFixed(4)},${matchedCity.lon.toFixed(4)}`,
          },
        };
      }
    }
  } catch {}

  return {};
}

/**
 * Fetch live package documentation & versions from the official npm Registry Search API.
 */
export async function fetchNpmRegistryDocs(query: string): Promise<{ snippets: string[]; sources: LiveSource[] }> {
  try {
    const terms = extractSignificantTerms(query).slice(0, 5).join(" ") || query.trim();
    if (!terms) return { snippets: [], sources: [] };
    const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(terms)}&size=3`;
    const res = await fetch(url, {
      headers: { "User-Agent": "SarvagyaAI/2.0" },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return { snippets: [], sources: [] };
    const data: any = await res.json();
    const objects = Array.isArray(data?.objects) ? data.objects : [];
    const snippets: string[] = [];
    const sources: LiveSource[] = [];
    for (const item of objects) {
      const pkg = item?.package;
      if (!pkg?.name) continue;
      const version = pkg.version ? `@${pkg.version}` : "";
      const desc = stripHtml(String(pkg.description || "")).slice(0, 160);
      const uri = String(pkg.links?.npm || pkg.links?.homepage || `https://www.npmjs.com/package/${encodeURIComponent(pkg.name)}`);
      snippets.push(`npm [${pkg.name}${version}]: ${desc || "Live npm package metadata"} (${uri})`);
      sources.push({ title: `${pkg.name}${version} - npm Registry`, uri });
    }
    return { snippets, sources };
  } catch {
    return { snippets: [], sources: [] };
  }
}

/**
 * Fetch live open-source repositories & stars from GitHub Public Search API.
 */
export async function fetchGitHubRepoSearch(query: string): Promise<{ snippets: string[]; sources: LiveSource[] }> {
  try {
    const terms = extractSignificantTerms(query).slice(0, 5).join(" ") || query.trim();
    if (!terms) return { snippets: [], sources: [] };
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(terms)}&sort=stars&order=desc&per_page=3`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "SarvagyaAI/2.0",
        Accept: "application/vnd.github+json",
      },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return { snippets: [], sources: [] };
    const data: any = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    const snippets: string[] = [];
    const sources: LiveSource[] = [];
    for (const repo of items) {
      const fullName = String(repo?.full_name || "").trim();
      const htmlUrl = String(repo?.html_url || "").trim();
      if (!fullName || !htmlUrl) continue;
      const stars = typeof repo.stargazers_count === "number" ? `★${repo.stargazers_count}` : "";
      const lang = repo.language ? ` [${repo.language}]` : "";
      const desc = stripHtml(String(repo.description || "")).slice(0, 150);
      snippets.push(`GitHub [${fullName}${lang} ${stars}]: ${desc || "Repository reference"} (${htmlUrl})`);
      sources.push({ title: `${fullName} - GitHub`, uri: htmlUrl });
    }
    return { snippets, sources };
  } catch {
    return { snippets: [], sources: [] };
  }
}

/**
 * Fetch live preprints & research papers from arXiv Atom API.
 */
export async function fetchArxivPapers(query: string): Promise<{ snippets: string[]; sources: LiveSource[] }> {
  try {
    const terms = extractSignificantTerms(query).slice(0, 5).join("+") || query.trim();
    if (!terms) return { snippets: [], sources: [] };
    const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(terms)}&start=0&max_results=3`;
    const res = await fetch(url, {
      headers: { "User-Agent": "SarvagyaAI/2.0" },
      signal: AbortSignal.timeout(2800),
    });
    if (!res.ok) return { snippets: [], sources: [] };
    const xml = await res.text();
    const parsed = parseRssItems(xml, 3, "https://arxiv.org");
    return {
      snippets: parsed.headlines.map((h) => `arXiv: ${h}`),
      sources: parsed.sources.map((s) => ({
        title: s.title.includes("arXiv") ? s.title : `${s.title} - arXiv`,
        uri: s.uri,
      })),
    };
  } catch {
    return { snippets: [], sources: [] };
  }
}

