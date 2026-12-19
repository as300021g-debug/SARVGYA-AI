export type WebSearchCategory = "all" | "news" | "docs" | "education" | "academic";

export type VerificationStatus = "verified" | "uncertain";

export interface NormalizedWebSource {
  id: string;
  title: string;
  url: string;
  domain: string;
  snippet: string;
  publishedAt?: string;
  verificationStatus: VerificationStatus;
  sourceType: "news" | "encyclopedia" | "tech_community" | "academic" | "web" | "finance";
}

export function extractDomain(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "web-source";
  }
}

const TRUSTED_ACADEMIC_OR_DOC_DOMAINS = [
  "arxiv.org",
  "wikipedia.org",
  "en.wikipedia.org",
  "pubmed.ncbi.nlm.nih.gov",
  "nature.com",
  "science.org",
  "ieee.org",
  "acm.org",
  "developer.mozilla.org",
  "ai.google.dev",
  "cloud.google.com",
  "developers.google.com",
  "react.dev",
  "nodejs.org",
  "python.org",
  "nasa.gov",
  "nih.gov",
  "mit.edu",
  "stanford.edu",
  "reuters.com",
  "apnews.com",
  "bbc.com",
  "bbc.co.uk",
  "finance.yahoo.com",
  "news.google.com",
  "github.com",
  "stackoverflow.com",
  "w3.org",
];

export function classifySourceVerification(input: {
  domain: string;
  snippet?: string;
  publishedAt?: string;
  corroboratedCount?: number;
}): VerificationStatus {
  const domain = (input.domain || "").toLowerCase();
  const isTrusted = TRUSTED_ACADEMIC_OR_DOC_DOMAINS.some(
    (trusted) => domain === trusted || domain.endsWith(`.${trusted}`)
  );
  const hasRichContent = Boolean(input.snippet && input.snippet.trim().length >= 30);
  const corroborated = (input.corroboratedCount ?? 1) >= 2;

  if (isTrusted && (hasRichContent || Boolean(input.publishedAt))) {
    return "verified";
  }
  if (corroborated && hasRichContent) {
    return "verified";
  }
  return "uncertain";
}

function decodeBasicEntities(str: string): string {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/?[a-zA-Z][^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/?[a-zA-Z][^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseRssRichItems(
  xml: string,
  limit = 6
): Array<{
  title: string;
  url: string;
  domain: string;
  snippet: string;
  publishedAt?: string;
}> {
  const matches = [...String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, limit);
  const out: Array<{
    title: string;
    url: string;
    domain: string;
    snippet: string;
    publishedAt?: string;
  }> = [];

  for (const m of matches) {
    const body = m[1];
    const titleRaw = body.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || "";
    const linkRaw = body.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || "";
    const pubRaw = body.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || "";
    const descRaw = body.match(/<description>([\s\S]*?)<\/description>/i)?.[1] || "";
    const sourceTagRaw = body.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] || "";

    const title = decodeBasicEntities(titleRaw);
    const url = decodeBasicEntities(linkRaw);
    const publishedAt = pubRaw ? decodeBasicEntities(pubRaw) : undefined;
    const rawSnippet = decodeBasicEntities(descRaw);
    const publisher = decodeBasicEntities(sourceTagRaw);

    if (!title || !/^https?:\/\//i.test(url)) continue;

    const snippet =
      rawSnippet && rawSnippet.length > 20 && rawSnippet !== title
        ? rawSnippet.slice(0, 280)
        : publisher
        ? `Published by ${publisher}`
        : `Live web report: ${title}`;

    out.push({
      title,
      url,
      domain: publisher ? `${publisher} (${extractDomain(url)})` : extractDomain(url),
      snippet,
      publishedAt,
    });
  }
  return out;
}

export function buildRelatedQuestions(
  query: string,
  category: WebSearchCategory,
  sourceTitles: string[]
): string[] {
  const clean = query.trim().replace(/[?!.]+$/g, "");
  if (!clean) return [];

  const questions: string[] = [];
  if (category === "news") {
    questions.push(`What are the latest verified developments on ${clean}?`);
    questions.push(`Who are the key organizations or policymakers affected by ${clean}?`);
    questions.push(`What contradictions or unconfirmed claims exist around ${clean}?`);
  } else if (category === "docs") {
    questions.push(`What are the official API limits and authentication requirements for ${clean}?`);
    questions.push(`Show a production TypeScript or Python example for ${clean}`);
    questions.push(`What changed in the latest version or deprecation notice of ${clean}?`);
  } else if (category === "academic" || category === "education") {
    questions.push(`Summarize the core methodology and empirical evidence behind ${clean}`);
    questions.push(`Explain ${clean} step by step for a university student`);
    questions.push(`What open research questions remain unsolved in ${clean}?`);
  } else {
    questions.push(`Compare multiple perspectives and primary sources on ${clean}`);
    questions.push(`What verified statistics or timelines exist for ${clean}?`);
    questions.push(`What practical steps or tools apply to ${clean} today?`);
  }

  if (sourceTitles.length > 0 && sourceTitles[0]) {
    const shortTitle = sourceTitles[0].slice(0, 55);
    questions.push(`Deep-dive: What key evidence appears in "${shortTitle}"?`);
  }

  return questions.slice(0, 4);
}

export function buildFollowUpPrompt(params: {
  query: string;
  question: string;
  summary: string;
  sources: NormalizedWebSource[];
}): string {
  const sourceBlock = params.sources
    .slice(0, 8)
    .map(
      (s, i) =>
        `[${i + 1}] ${s.title} (${s.domain}${s.publishedAt ? `, ${s.publishedAt}` : ""}) — ${s.url}\nSnippet: ${s.snippet}`
    )
    .join("\n\n");

  return [
    `Original Web Search Query: "${params.query}"`,
    `Previous Grounded Summary:\n${params.summary.slice(0, 1800)}`,
    sourceBlock ? `Retrieved Web Sources:\n${sourceBlock}` : "",
    `User Follow-Up Question: "${params.question}"`,
    `Instructions: Answer clearly and accurately using the retrieved sources above and live web context. Explicitly note when information comes from a single source or remains uncertain. Do not invent facts or URLs.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
