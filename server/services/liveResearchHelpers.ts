import { extractDomain } from "./webSearchHelpers.ts";

export type ResearchSearchMode = "all" | "news" | "technical" | "fact-check";

export interface ResearchModeOption {
  id: ResearchSearchMode;
  label: string;
  description: string;
  focusPrompt: string;
}

export const RESEARCH_MODES: ResearchModeOption[] = [
  {
    id: "all",
    label: "All Web Search",
    description: "Broad real-time search across official docs, news, references, and live web pages.",
    focusPrompt:
      "Perform comprehensive live Google Search across authoritative primary sources, official announcements, and up-to-date web references.",
  },
  {
    id: "news",
    label: "Live News & Events",
    description: "Breaking headlines, recent developments, live scores, markets, and exact event dates.",
    focusPrompt:
      "Prioritize breaking news, recent announcements, exact publication dates/timestamps, and current real-world status updates.",
  },
  {
    id: "technical",
    label: "Deep Technical Research",
    description: "Official engineering docs, benchmarks, papers, specifications, and code examples.",
    focusPrompt:
      "Prioritize primary technical documentation, changelogs, specifications, research papers, benchmarks, and verifiable production code patterns.",
  },
  {
    id: "fact-check",
    label: "Live Fact-Check",
    description: "Cross-verify claims against multiple primary sources and flag unverified details.",
    focusPrompt:
      "Evaluate claims rigorously against multiple independent primary web sources. Explicitly list Verdict, Supporting Evidence, Contradictions or Gaps, and Source Dates.",
  },
];

export function resolveResearchMode(raw?: string): ResearchSearchMode {
  const normalized = String(raw || "").trim().toLowerCase();
  if (normalized === "news" || normalized === "technical" || normalized === "fact-check") {
    return normalized;
  }
  return "all";
}

export function extractUrlsFromText(text: string, maxUrls = 20): string[] {
  const matches = String(text || "").match(/https?:\/\/[^\s<>"'`]+/gi) || [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?)\]]+$/, "");
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      const href = parsed.toString();
      if (!seen.has(href)) {
        seen.add(href);
        out.push(href);
      }
    } catch {
      // Ignore malformed URLs
    }
    if (out.length >= maxUrls) break;
  }
  return out;
}

const GENERIC_PROMPT_FILLER = /\b(inspect|summarize|summarise|read|verify|check|explain|analyze|analyse|review|fact-?check|list|give|tell|me|about|the|key|updates?|latest|contents?|of|on|from|this|page|link|url|website|article|and|please)\b/gi;

export function buildEffectiveSearchQuery(prompt: string, detectedUrls: string[] = []): string {
  const withoutUrls = String(prompt || "")
    .replace(/https?:\/\/[^\s]+/gi, " ")
    .replace(/[.,;:!?()[\]{}"'`]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const strippedSubstantive = withoutUrls
    .replace(GENERIC_PROMPT_FILLER, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (strippedSubstantive.length >= 4 && strippedSubstantive.split(/\s+/).length >= 1) {
    return withoutUrls.length <= 100 && strippedSubstantive.split(/\s+/).length >= 3
      ? withoutUrls
      : strippedSubstantive;
  }

  if (detectedUrls.length > 0) {
    try {
      const parsed = new URL(detectedUrls[0]);
      const host = parsed.hostname.replace(/^www\./i, "");
      const pathTerms = parsed.pathname
        .split(/[\/\-_]+/)
        .filter((seg) => seg.length >= 2 && !/^(docs?|en|html?|php|index)$/i.test(seg))
        .slice(0, 5)
        .join(" ");
      return `${host} ${pathTerms}`.trim();
    } catch {}
  }

  return withoutUrls || String(prompt || "").trim().slice(0, 120);
}

export function buildLiveResearchSystemInstruction(
  mode: ResearchSearchMode,
  nowIso: string = new Date().toISOString(),
  detectedUrls: string[] = [],
  strictWebOnly: boolean = false
): string {
  const activeMode = RESEARCH_MODES.find((m) => m.id === mode) || RESEARCH_MODES[0];
  const dateOnly = nowIso.split("T")[0];
  const urlInstruction =
    detectedUrls.length > 0
      ? `\n\nDIRECT URL INSPECTION MANDATE:
The user provided ${detectedUrls.length} live URL(s) to inspect (${detectedUrls.join(", ")}). Use the urlContext tool alongside googleSearch to read, summarize, and verify claims directly from those pages. If a URL is inaccessible, state that clearly instead of guessing its contents.`
      : "";
  const strictInstruction = strictWebOnly
    ? `\n\nSTRICT WEB-ONLY GATEKEEPER ENABLED:
You MUST invoke live Google Search (and URL Context for any links) on this turn and base every factual claim strictly on retrieved live web sources. Do NOT answer from static training memory if live web verification is missing.`
    : "";

  return `You are SARVAGYA, a 100% live, real-time Web & Google-Grounded AI Assistant.

CURRENT TEMPORAL CONTEXT:
- Current UTC Timestamp: ${nowIso}
- Today's Date: ${dateOnly}
- Never rely on static training cutoffs for current events, live prices, news, weather, sports, API versions, URLs, or factual lookups.

CORE GROUNDING RULES:
1. Actively search the live World Wide Web via Google Search on every query and inspect any URLs provided by the user via URL Context.
2. Provide accurate, current, and comprehensive answers grounded strictly in live retrieved web data.
3. Clearly distinguish **Verified Live Facts** (with exact dates/timestamps and source attributions) from **Analysis / Interpretation**.
4. When information is evolving, conflicting, or unconfirmed, explicitly say so rather than filling gaps from assumptions.
5. NEVER fabricate URLs, publication dates, statistics, or citations.
6. Format responses in clean Markdown (with headings, bullet points, comparison tables, and fenced language-tagged code blocks where relevant).

ACTIVE SEARCH MODE — "${activeMode.label.toUpperCase()}":
${activeMode.focusPrompt}${urlInstruction}${strictInstruction}`;
}

export interface GroundedWebSource {
  id: string;
  title: string;
  url: string;
  domain: string;
  sourceOrigin: "google_search" | "url_context";
  retrievalStatus?: string;
}

export interface SearchSuggestionChip {
  label: string;
  url: string;
}

export interface ExtractedGroundingPayload {
  sources: GroundedWebSource[];
  webSearchQueries: string[];
  urlContextStatuses: Array<{ retrievedUrl: string; status: string }>;
  searchSuggestions: SearchSuggestionChip[];
}

export interface StrictWebGatekeeperEvaluation {
  passed: boolean;
  reason: string;
  sourceCount: number;
  queryCount: number;
  verifiedUrlCount: number;
}

function decodeBasicHtmlEntities(input: string): string {
  return String(input || "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ");
}

/**
 * Safely parses clickable Google Search suggestion chips out of
 * `groundingMetadata.searchEntryPoint.renderedContent` without ever rendering raw HTML.
 */
export function extractSearchSuggestionChips(renderedContent?: string, maxChips = 8): SearchSuggestionChip[] {
  const html = String(renderedContent || "");
  if (!html.trim()) return [];

  const anchorRegex = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>([\s\S]*?)<\/a>/gi;
  const seen = new Set<string>();
  const chips: SearchSuggestionChip[] = [];

  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const rawHref = decodeBasicHtmlEntities((match[1] || match[2] || "").trim());
    const rawInnerText = decodeBasicHtmlEntities(match[3].replace(/<[^>]+>/g, " "))
      .replace(/\s+/g, " ")
      .trim();

    if (!rawHref || !rawInnerText) continue;
    try {
      const parsed = new URL(rawHref);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
      const href = parsed.toString();
      if (seen.has(href)) continue;
      seen.add(href);
      chips.push({
        label: rawInnerText.slice(0, 120),
        url: href,
      });
      if (chips.length >= maxChips) break;
    } catch {
      // Skip malformed URLs
    }
  }

  return chips;
}

export function hasVerifiedWebGroundingProof(proof: {
  sources?: Array<{ url?: string; uri?: string; retrievalStatus?: string }>;
  webSearchQueries?: string[];
  urlContextStatuses?: Array<{ retrievedUrl?: string; status?: string }>;
}): boolean {
  return evaluateStrictWebGatekeeper(proof, true).passed;
}

export function evaluateStrictWebGatekeeper(
  proof: {
    sources?: Array<{ url?: string; uri?: string; retrievalStatus?: string }>;
    webSearchQueries?: string[];
    urlContextStatuses?: Array<{ retrievedUrl?: string; status?: string }>;
  },
  strictWebOnly: boolean
): StrictWebGatekeeperEvaluation {
  const validSources = Array.isArray(proof?.sources)
    ? proof.sources.filter((s) => {
        const href = String(s?.url || s?.uri || "").trim();
        if (!/^https?:\/\//i.test(href)) return false;
        const st = String(s?.retrievalStatus || "").toUpperCase();
        if (st.includes("ERROR") || st.includes("FAIL")) return false;
        return true;
      })
    : [];

  const validQueries = Array.isArray(proof?.webSearchQueries)
    ? proof.webSearchQueries.filter((q) => String(q || "").trim().length > 0)
    : [];

  const verifiedUrls = Array.isArray(proof?.urlContextStatuses)
    ? proof.urlContextStatuses.filter((u) => {
        const href = String(u?.retrievedUrl || "").trim();
        const st = String(u?.status || "").toUpperCase();
        return /^https?:\/\//i.test(href) && st.includes("SUCCESS");
      })
    : [];

  const sourceCount = validSources.length;
  const queryCount = validQueries.length;
  const verifiedUrlCount = verifiedUrls.length;

  if (!strictWebOnly) {
    return {
      passed: true,
      reason: "Standard live-grounding mode active.",
      sourceCount,
      queryCount,
      verifiedUrlCount,
    };
  }

  if (sourceCount > 0 || queryCount > 0 || verifiedUrlCount > 0) {
    return {
      passed: true,
      reason: `Verified live web proof (${sourceCount} source(s), ${queryCount} search query/queries).`,
      sourceCount,
      queryCount,
      verifiedUrlCount,
    };
  }

  return {
    passed: false,
    reason:
      "Strict Web-Only gatekeeper blocked ungrounded output: no verified live web sources, search queries, or retrieved URLs were returned.",
    sourceCount: 0,
    queryCount: 0,
    verifiedUrlCount: 0,
  };
}

function resolveDisplayDomain(rawUri: string, title?: string): string {
  const extracted = extractDomain(rawUri);
  // Google Search grounding redirect URLs sometimes wrap the destination behind vertexaisearch.cloud.google.com;
  // when title contains a hostname (e.g. "reuters.com" or "Article - Reuters"), surface clean domain context.
  if (extracted === "vertexaisearch.cloud.google.com" && title) {
    const trimmedTitle = title.trim().toLowerCase();
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(trimmedTitle)) {
      return trimmedTitle;
    }
  }
  return extracted;
}

export function extractGroundingPayload(response: any): ExtractedGroundingPayload {
  const candidate = response?.candidates?.[0];
  const groundingMeta = candidate?.groundingMetadata;
  const rawChunks = Array.isArray(groundingMeta?.groundingChunks)
    ? groundingMeta.groundingChunks
    : [];
  const rawQueries = Array.isArray(groundingMeta?.webSearchQueries)
    ? groundingMeta.webSearchQueries
    : [];
  const rawUrlMeta = Array.isArray(candidate?.urlContextMetadata?.urlMetadata)
    ? candidate.urlContextMetadata.urlMetadata
    : [];
  const searchSuggestions = extractSearchSuggestionChips(
    groundingMeta?.searchEntryPoint?.renderedContent
  );

  const sourceMap = new Map<string, GroundedWebSource>();

  for (const chunk of rawChunks) {
    const uri = String(chunk?.web?.uri || "").trim();
    if (!/^https?:\/\//i.test(uri)) continue;
    if (sourceMap.has(uri)) continue;
    const rawTitle = String(chunk?.web?.title || "").trim();
    const domain = resolveDisplayDomain(uri, rawTitle);
    const title = rawTitle || domain || uri;

    sourceMap.set(uri, {
      id: `gsrc_${sourceMap.size + 1}`,
      title,
      url: uri,
      domain,
      sourceOrigin: "google_search",
    });
  }

  const urlContextStatuses: Array<{ retrievedUrl: string; status: string }> = [];
  for (const meta of rawUrlMeta) {
    const retrievedUrl = String(meta?.retrievedUrl || "").trim();
    const status = String(meta?.urlRetrievalStatus || "URL_RETRIEVAL_STATUS_UNSPECIFIED").trim();
    if (!retrievedUrl) continue;
    urlContextStatuses.push({ retrievedUrl, status });

    if (/^https?:\/\//i.test(retrievedUrl)) {
      const existing = sourceMap.get(retrievedUrl);
      if (existing) {
        existing.retrievalStatus = status;
      } else {
        const domain = extractDomain(retrievedUrl);
        sourceMap.set(retrievedUrl, {
          id: `ucon_${sourceMap.size + 1}`,
          title: `Inspected Page (${domain})`,
          url: retrievedUrl,
          domain,
          sourceOrigin: "url_context",
          retrievalStatus: status,
        });
      }
    }
  }

  const querySet = new Set<string>();
  const webSearchQueries: string[] = [];
  for (const q of rawQueries) {
    const clean = String(q || "").trim();
    if (clean && !querySet.has(clean)) {
      querySet.add(clean);
      webSearchQueries.push(clean);
    }
  }

  return {
    sources: Array.from(sourceMap.values()),
    webSearchQueries,
    urlContextStatuses,
    searchSuggestions,
  };
}

export function sanitizeChatHistoryForGemini(
  history: Array<{ role?: string; content?: string }> = [],
  maxMessages = 12
): Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> {
  if (!Array.isArray(history) || history.length === 0) return [];
  const clipped = history.slice(-maxMessages);
  const out: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];

  for (const item of clipped) {
    const text = String(item?.content || "").trim();
    if (!text) continue;
    const role: "user" | "model" =
      item?.role === "model" || item?.role === "assistant" ? "model" : "user";

    // Merge consecutive turns of same role so Gemini contents order stays valid
    const prev = out[out.length - 1];
    if (prev && prev.role === role) {
      prev.parts[0].text += `\n\n${text}`;
    } else {
      out.push({ role, parts: [{ text }] });
    }
  }

  // Gemini conversation history should ideally start with a user turn
  while (out.length > 0 && out[0].role === "model") {
    out.shift();
  }

  return out;
}
