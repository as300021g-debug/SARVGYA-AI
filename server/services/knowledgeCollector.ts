// ============================================================================
// SARVAGYA AI — LIVE WORLDWIDE NEWS & RAG KNOWLEDGE COLLECTOR
// Polling real RSS/Atom feeds (Google News, BBC, NASA, arXiv AI)
// SHA-256 fingerprint deduplication, dirty-flag persistence to data/knowledge_store.json
// Zero mocks, 100% live public feeds
// ============================================================================

import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import { stripHtml } from "./telemetryFetcher.js";

function decodeRssLink(raw: string): string {
  const decoded = String(raw || "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .trim();
  if (!decoded) return "";
  try {
    const parsed = new URL(decoded);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

export interface KnowledgeArticle {
  id: string; // SHA-256 hash
  title: string;
  link: string;
  source: string;
  publishedAt: string;
  summary: string;
  category: "general" | "world" | "science" | "ai" | "market";
  ingestedAt: string;
}

export interface KnowledgeStoreStatus {
  totalArticles: number;
  sourcesBreakdown: Record<string, number>;
  lastPolledAt: string;
  isPolling: boolean;
  activeFeedsCount: number;
  storageSizeBytes: number;
}

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_FILE = path.join(DATA_DIR, "knowledge_store.json");

const RSS_FEEDS: Array<{ url: string; source: string; category: KnowledgeArticle["category"] }> = [
  {
    url: "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en",
    source: "Google News",
    category: "general",
  },
  {
    url: "https://feeds.bbci.co.uk/news/world/rss.xml",
    source: "BBC World",
    category: "world",
  },
  {
    url: "https://feeds.bbci.co.uk/news/technology/rss.xml",
    source: "BBC Technology",
    category: "ai",
  },
  {
    url: "https://feeds.bbci.co.uk/news/business/rss.xml",
    source: "BBC Business",
    category: "market",
  },
  {
    url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml",
    source: "BBC Science",
    category: "science",
  },
  {
    url: "https://feeds.npr.org/1001/rss.xml",
    source: "NPR News",
    category: "world",
  },
  {
    url: "https://techcrunch.com/feed/",
    source: "TechCrunch",
    category: "ai",
  },
  {
    url: "https://www.nasa.gov/news-release/feed/",
    source: "NASA Space Telemetry",
    category: "science",
  },
  {
    url: "https://rss.arxiv.org/rss/cs.AI",
    source: "arXiv AI Research",
    category: "ai",
  },
  {
    url: "https://www.aljazeera.com/xml/rss/all.xml",
    source: "Al Jazeera World",
    category: "world",
  },
  {
    url: "https://www.thehindu.com/news/national/feeder/default.rss",
    source: "The Hindu National",
    category: "general",
  },
  {
    url: "https://feeds.feedburner.com/ndtvnews-top-stories",
    source: "NDTV Top Stories",
    category: "general",
  },
  {
    url: "https://www.esa.int/rssfeed/TopNews",
    source: "ESA Space News",
    category: "science",
  },
  {
    url: "https://tools.cdc.gov/api/v2/resources/media/403372.rss",
    source: "CDC Health Alerts",
    category: "science",
  },
  {
    url: "https://www.espncricinfo.com/rss/content/story/feeds/0.xml",
    source: "ESPN Cricinfo",
    category: "general",
  },
];

export class KnowledgeCollectorService {
  private static instance: KnowledgeCollectorService | null = null;
  private articles: Map<string, KnowledgeArticle> = new Map();
  private isDirty = false;
  private isPolling = false;
  private lastPolledAt = new Date().toISOString();
  private pollIntervalMs = 90000; // 90 seconds
  private timer: NodeJS.Timeout | null = null;

  private constructor() {
    this.ensureDataDir();
    this.loadFromDisk();
    const inNodeTest = Boolean(process.env.NODE_TEST_CONTEXT) || process.env.DISABLE_BACKGROUND_POLLING === "true";
    if (!inNodeTest) {
      // Initial poll
      this.pollAllFeeds().catch((err) => console.warn("[KnowledgeCollector] Initial poll note:", err?.message));
      // Start continuous interval (unreffed so background interval never blocks clean shutdown)
      this.timer = setInterval(() => {
        this.pollAllFeeds().catch((err) => console.warn("[KnowledgeCollector] Interval poll note:", err?.message));
      }, this.pollIntervalMs);
      this.timer.unref?.();
    }
  }

  public static getInstance(): KnowledgeCollectorService {
    if (!KnowledgeCollectorService.instance) {
      KnowledgeCollectorService.instance = new KnowledgeCollectorService();
    }
    return KnowledgeCollectorService.instance;
  }

  private ensureDataDir() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
    } catch (err) {
      console.warn("[KnowledgeCollector] Error creating data directory:", err);
    }
  }

  private loadFromDisk() {
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, "utf-8");
        const list: KnowledgeArticle[] = JSON.parse(raw);
        if (Array.isArray(list)) {
          for (const item of list) {
            if (item && item.id) {
              this.articles.set(item.id, {
                ...item,
                title: stripHtml(item.title || ""),
                link: decodeRssLink(item.link || ""),
                summary: stripHtml(item.summary || "").slice(0, 300).trim(),
              });
            }
          }
        }
      }
    } catch (err) {
      console.warn("[KnowledgeCollector] Error loading knowledge store from disk:", err);
    }
  }

  private saveToDisk() {
    if (!this.isDirty) return;
    try {
      this.ensureDataDir();
      const list = Array.from(this.articles.values())
        .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
        .slice(0, 500); // Retain top 500 latest verified articles
      this.articles = new Map(list.map((item) => [item.id, item]));
      const tmpFile = `${STORE_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(list, null, 2), "utf-8");
      fs.renameSync(tmpFile, STORE_FILE);
      this.isDirty = false;
    } catch (err) {
      console.warn("[KnowledgeCollector] Error saving knowledge store to disk:", err);
    }
  }

  private parseRssXml(xml: string, source: string, category: KnowledgeArticle["category"]): KnowledgeArticle[] {
    const results: KnowledgeArticle[] = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    let match: RegExpExecArray | null;

    while ((match = itemRegex.exec(xml)) !== null) {
      const itemContent = match[1];

      // Extract title
      const titleMatch = /<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i.exec(itemContent);
      const title = titleMatch ? stripHtml(titleMatch[1]) : "";

      // Extract link (decode XML/HTML entities like &amp; in query params)
      const linkMatch = /<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i.exec(itemContent);
      const link = linkMatch ? decodeRssLink(linkMatch[1].trim()) : "";

      // Extract pubDate safely (avoid RangeError on malformed RSS timestamps)
      const pubDateMatch = /<pubDate>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/pubDate>/i.exec(itemContent);
      const rawPubDate = pubDateMatch ? pubDateMatch[1].trim() : "";
      const parsedPubMs = rawPubDate ? Date.parse(rawPubDate) : NaN;
      const publishedAt = Number.isFinite(parsedPubMs) ? new Date(parsedPubMs).toISOString() : new Date().toISOString();

      // Extract description
      const descMatch = /<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i.exec(itemContent);
      const summary = descMatch
        ? stripHtml(descMatch[1]).slice(0, 300).trim()
        : "";

      if (title && (link || title.length > 10)) {
        // SHA-256 fingerprint deduplication
        const hash = crypto.createHash("sha256").update(`${title}-${link}`).digest("hex");
        results.push({
          id: hash,
          title,
          link,
          source,
          publishedAt,
          summary,
          category,
          ingestedAt: new Date().toISOString(),
        });
      }
    }

    return results;
  }

  public async pollAllFeeds(): Promise<void> {
    if (this.isPolling) return;
    this.isPolling = true;

    try {
      await Promise.allSettled(
        RSS_FEEDS.map(async (feed) => {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 6000);
          timeout.unref?.();
          try {
            const res = await fetch(feed.url, {
              signal: controller.signal,
              headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                Accept: "application/rss+xml, application/xml, text/xml, */*",
              },
            });

            if (res.ok) {
              const xml = await res.text();
              const parsed = this.parseRssXml(xml, feed.source, feed.category);
              for (const item of parsed) {
                if (!this.articles.has(item.id)) {
                  this.articles.set(item.id, item);
                  this.isDirty = true;
                }
              }
            } else {
              console.warn(`[KnowledgeCollector] ${feed.source} returned HTTP ${res.status}`);
            }
          } catch (err: any) {
            console.warn(`[KnowledgeCollector] ${feed.source} unreachable:`, err?.message || "timeout");
          } finally {
            clearTimeout(timeout);
          }
        })
      );

      this.lastPolledAt = new Date().toISOString();
      if (this.isDirty) {
        this.saveToDisk();
      }
    } finally {
      this.isPolling = false;
    }
  }

  public getStatus(): KnowledgeStoreStatus {
    const breakdown: Record<string, number> = {};
    for (const art of this.articles.values()) {
      breakdown[art.source] = (breakdown[art.source] || 0) + 1;
    }

    let storageSizeBytes = 0;
    try {
      if (fs.existsSync(STORE_FILE)) {
        storageSizeBytes = fs.statSync(STORE_FILE).size;
      }
    } catch {}

    return {
      totalArticles: this.articles.size,
      sourcesBreakdown: breakdown,
      lastPolledAt: this.lastPolledAt,
      isPolling: this.isPolling,
      activeFeedsCount: RSS_FEEDS.length,
      storageSizeBytes,
    };
  }

  public getLatest(limit = 25, category?: string): KnowledgeArticle[] {
    let list = Array.from(this.articles.values());
    if (category && category !== "all") {
      list = list.filter((a) => a.category === category);
    }
    return list
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, Math.min(limit, 100));
  }

  /**
   * Automatic RAG context retrieval for matching user queries
   */
  public findRelevantContext(query: string, limit = 5): string {
    const qWords = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    if (qWords.length === 0) return "";

    const scored: Array<{ article: KnowledgeArticle; score: number }> = [];

    for (const article of this.articles.values()) {
      const text = `${article.title} ${article.summary} ${article.source}`.toLowerCase();
      let score = 0;
      for (const w of qWords) {
        if (text.includes(w)) score++;
      }
      if (score > 0) {
        scored.push({ article, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, limit).map((s) => s.article);

    if (top.length === 0) return "";

    return `\n=== REAL-TIME RAG KNOWLEDGE STORE CONTEXT (Live Ingested) ===\n` +
      top
        .map(
          (a, i) =>
            `[Record ${i + 1}] Source: ${a.source} (${a.publishedAt.split("T")[0]})\nTitle: ${a.title}\nLink: ${a.link}\nSummary: ${a.summary}`
        )
        .join("\n\n") +
      `\n============================================================\n`;
  }
}

export const knowledgeCollector = KnowledgeCollectorService.getInstance();
