// ============================================================================
// SARVAGYA AI — UNIFIED AI-GENERATED TEXT ENTRIES & INTELLIGENCE REPOSITORY
// Organizes AI-generated text entries chronologically grouped around live/current time
// Supports exact-phrase search, keyword matching, temporal filtering, and live summaries
// ============================================================================

import * as fs from "fs";
import * as path from "path";
import { knowledgeCollector } from "./knowledgeCollector.js";
import { getMemoryManagerForUser, memoryManager, type MemoryManager } from "../ai/memory/MemoryManager.js";
import { embedTexts, rankBySemanticScore } from "./semanticMemory.js";
import { sanitizeUidForStorage } from "./systemStateStore.js";
import { stripHtml } from "./telemetryFetcher.js";

export interface AITextEntry {
  id: string;
  title: string;
  content: string;
  source: string;
  sourceType: "model_output" | "agent_report" | "live_intelligence" | "memory_directive" | "cloudsql";
  modelUsed?: string;
  category: "general" | "world" | "science" | "ai" | "market" | "telemetry" | "governance";
  tags: string[];
  timestamp: string; // ISO 8601 string
  sources?: Array<{ title: string; uri: string }>;
  verified: boolean;
}

export interface GroupedAIEntries {
  liveAndCurrentToday: AITextEntry[]; // Today (live UTC date / last 24h)
  past24To48Hours: AITextEntry[];     // 24h–48h window
  historicalEntries: AITextEntry[];   // Older than 48h
  totalCount: number;
  liveCount: number;
  currentSystemTime: string;
}

export interface LiveEntriesSummary {
  date: string;
  generatedAt: string;
  totalEntriesAnalyzed: number;
  liveCurrentEntriesCount: number;
  executiveBrief: string;
  keyPillars: Array<{
    domain: string;
    headline: string;
    details: string;
    sources: string[];
    importance: "CRITICAL" | "HIGH" | "ELEVATED";
  }>;
  crucialFacts: string[];
  trendingKeywords: string[];
}

const DATA_DIR = path.join(process.cwd(), "data");
const GENERATED_ENTRIES_FILE = path.join(DATA_DIR, "ai_generated_entries.json");
const AGENT_JOBS_FILE = path.join(DATA_DIR, "agent_jobs.json");

export interface AIEntriesManagerOptions {
  entriesFile?: string;
  agentJobsFile?: string;
  memoryMgr?: MemoryManager;
  includePrivateSources?: boolean;
  readOnlyPublic?: boolean;
}

export class AIEntriesManager {
  private static instance: AIEntriesManager | null = null;
  private runtimeEntries: Map<string, AITextEntry> = new Map();
  private readonly entriesFile: string;
  private readonly agentJobsFile: string;
  private readonly memoryMgr: MemoryManager;
  private readonly includePrivateSources: boolean;
  private readonly readOnlyPublic: boolean;

  constructor(options: AIEntriesManagerOptions = {}) {
    this.entriesFile = options.entriesFile || GENERATED_ENTRIES_FILE;
    this.agentJobsFile = options.agentJobsFile || AGENT_JOBS_FILE;
    this.memoryMgr = options.memoryMgr || memoryManager;
    this.includePrivateSources = options.includePrivateSources !== false;
    this.readOnlyPublic = Boolean(options.readOnlyPublic);
    this.ensureDataDir();
    if (!this.readOnlyPublic) {
      this.loadRuntimeEntries();
    }
  }

  public static getInstance(): AIEntriesManager {
    if (!AIEntriesManager.instance) {
      AIEntriesManager.instance = new AIEntriesManager();
    }
    return AIEntriesManager.instance;
  }

  private ensureDataDir(): void {
    try {
      const dir = path.dirname(this.entriesFile);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    } catch (e) {
      console.warn("[AIEntriesManager] Failed to ensure data dir:", e);
    }
  }

  private loadRuntimeEntries(): void {
    try {
      if (fs.existsSync(this.entriesFile)) {
        const raw = fs.readFileSync(this.entriesFile, "utf-8");
        const list: AITextEntry[] = JSON.parse(raw);
        if (Array.isArray(list)) {
          for (const item of list) {
            if (item && item.id) {
              this.runtimeEntries.set(item.id, item);
            }
          }
        }
      }
    } catch (e) {
      console.warn("[AIEntriesManager] Error loading generated entries:", e);
    }
  }

  private saveRuntimeEntries(): void {
    if (this.readOnlyPublic) return;
    try {
      this.ensureDataDir();
      const list = Array.from(this.runtimeEntries.values()).sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
      const tmpPath = `${this.entriesFile}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(list, null, 2), "utf-8");
      fs.renameSync(tmpPath, this.entriesFile);
    } catch (e) {
      console.warn("[AIEntriesManager] Error saving generated entries:", e);
    }
  }

  private seedInitialLiveGenerations(): void {
    // Intentionally empty: never fabricate pre-seeded AI output entries.
  }

  /**
   * Register a newly generated AI text entry (e.g. from chat response or agent task)
   */
  public recordAIEntry(entry: Omit<AITextEntry, "id" | "timestamp" | "verified"> & { id?: string; timestamp?: string }): AITextEntry {
    const id = entry.id || `gen-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const timestamp = entry.timestamp || new Date().toISOString();
    const fullEntry: AITextEntry = {
      ...entry,
      id,
      timestamp,
      verified: true,
    };
    this.runtimeEntries.set(id, fullEntry);
    this.saveRuntimeEntries();
    return fullEntry;
  }

  /**
   * Pull all unified entries across:
   * 1. Runtime generated entries
   * 2. Live Knowledge Collector RSS feed articles (converted to text entries)
   * 3. Autonomous agent jobs
   * 4. Memory center records
   */
  public getAllEntries(): AITextEntry[] {
    const combined: AITextEntry[] = Array.from(this.runtimeEntries.values());

    // 1. Ingest KnowledgeCollector live articles
    try {
      const articles = knowledgeCollector.getLatest(100);
      for (const art of articles) {
        if (!combined.some((e) => e.id === art.id)) {
          const cleanTitle = stripHtml(art.title || "");
          const cleanSummary = art.summary ? stripHtml(art.summary) : "";
          combined.push({
            id: art.id,
            title: cleanTitle || art.title,
            content: cleanSummary || cleanTitle || art.title,
            source: art.source,
            sourceType: "live_intelligence",
            modelUsed: "Live RSS Ingestion",
            category: art.category,
            tags: [art.category, art.source.toLowerCase().replace(/\s+/g, "-")],
            timestamp: art.publishedAt || art.ingestedAt,
            sources: [{ title: art.source, uri: art.link }],
            verified: true,
          });
        }
      }
    } catch (e) {
      // Continue
    }

    // 2. Ingest Agent Jobs & Memory Manager items only for scoped private instances
    if (this.includePrivateSources) {
      try {
        if (fs.existsSync(this.agentJobsFile)) {
          const raw = fs.readFileSync(this.agentJobsFile, "utf-8");
          const jobs = JSON.parse(raw);
          if (Array.isArray(jobs)) {
            for (const job of jobs) {
              if (Array.isArray(job.steps)) {
                for (const step of job.steps) {
                  if (step.output) {
                    const stepId = step.stepId || `agent-step-${job.jobId}`;
                    if (!combined.some((e) => e.id === stepId)) {
                      combined.push({
                        id: stepId,
                        title: `[Agent OS] ${step.title}`,
                        content: step.output,
                        source: `SARVAGYA Autonomous Agent (${step.tool})`,
                        sourceType: "agent_report",
                        modelUsed: "Autonomous Agent Loop",
                        category: "telemetry",
                        tags: ["agent-os", step.tool, job.goal],
                        timestamp: step.updatedAt || new Date().toISOString(),
                        sources: step.sources || [],
                        verified: step.status === "COMPLETED",
                      });
                    }
                  }
                }
              }
            }
          }
        }
      } catch (e) {
        // Continue
      }

      // 3. Ingest Memory Manager items
      try {
        const memories = this.memoryMgr.getAll();
        for (const mem of memories) {
          const memId = `mem-${mem.id}`;
          if (!combined.some((e) => e.id === memId || e.id === mem.id)) {
            combined.push({
              id: memId,
              title: `[Directive] ${mem.title}`,
              content: mem.content,
              source: mem.source || "System Memory",
              sourceType: "memory_directive",
              modelUsed: "SARVAGYA Architecture Directive",
              category: "governance",
              tags: mem.tags || [],
              timestamp: mem.createdAt,
              sources: [],
              verified: mem.approved,
            });
          }
        }
      } catch (e) {
        // Continue
      }
    }

    // Sort strictly chronological descending by default
    return combined.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  /**
   * Search functionality supporting:
   * - Exact phrase search (e.g. "Sean Duffy" or exact match mode)
   * - Multi-keyword search
   * - Date & Category & Source filtering
   */
  public searchEntries(options: {
    query?: string;
    exactPhrase?: boolean;
    dateFilter?: "live" | "today" | "24h" | "all";
    sourceFilter?: string;
    categoryFilter?: string;
    sortBy?: "desc" | "asc";
  }): AITextEntry[] {
    const {
      query = "",
      exactPhrase = false,
      dateFilter = "all",
      sourceFilter = "all",
      categoryFilter = "all",
      sortBy = "desc",
    } = options;

    let entries = this.getAllEntries();

    // 1. Filter by Date & Time scope dynamically against live system clock
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const dayAgo = now.getTime() - 24 * 60 * 60 * 1000;

    if (dateFilter === "live" || dateFilter === "today") {
      entries = entries.filter((e) => {
        const entryTime = new Date(e.timestamp).getTime();
        const entryDate = e.timestamp.slice(0, 10);
        return entryDate === todayStr || (!Number.isNaN(entryTime) && entryTime >= dayAgo);
      });
    } else if (dateFilter === "24h") {
      entries = entries.filter((e) => {
        const t = new Date(e.timestamp).getTime();
        return !Number.isNaN(t) && t >= dayAgo;
      });
    }

    // 2. Filter by Source
    if (sourceFilter && sourceFilter !== "all") {
      entries = entries.filter((e) => e.sourceType === sourceFilter);
    }

    // 3. Filter by Category
    if (categoryFilter && categoryFilter !== "all") {
      entries = entries.filter((e) => e.category === categoryFilter);
    }

    // 4. Search Filter (Exact Phrase vs Keywords)
    const trimmedQuery = query.trim();
    if (trimmedQuery) {
      // Check if user wrapped query in quotes: "some exact phrase"
      const quotedMatch = /^"(.+)"$/.exec(trimmedQuery);
      const isExplicitExact = exactPhrase || !!quotedMatch;
      const targetPhrase = (quotedMatch ? quotedMatch[1] : trimmedQuery).toLowerCase();

      if (isExplicitExact) {
        // Strict substring match across title, content, or source
        entries = entries.filter((e) => {
          const title = e.title.toLowerCase();
          const content = e.content.toLowerCase();
          const source = e.source.toLowerCase();
          return title.includes(targetPhrase) || content.includes(targetPhrase) || source.includes(targetPhrase);
        });
      } else {
        // Keyword tokens (all keywords must match or score calculated)
        const words = targetPhrase.split(/\s+/).filter((w) => w.length > 1);
        if (words.length > 0) {
          const scored = entries.map((entry) => {
            const fullText = `${entry.title} ${entry.content} ${entry.source} ${entry.tags.join(" ")}`.toLowerCase();
            let score = 0;
            let matchedAll = true;
            for (const w of words) {
              if (fullText.includes(w)) {
                score += entry.title.toLowerCase().includes(w) ? 3 : 1;
              } else {
                matchedAll = false;
              }
            }
            return { entry, score, matchedAll };
          });

          // Prioritize items that match all words, then by score
          entries = scored
            .filter((item) => item.score > 0)
            .sort((a, b) => (b.matchedAll === a.matchedAll ? b.score - a.score : b.matchedAll ? 1 : -1))
            .map((item) => item.entry);
        }
      }
    }

    // 5. Final Chronological Ordering
    if (sortBy === "asc") {
      entries.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    } else {
      entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    }

    return entries;
  }

  public async searchEntriesSemantic(options: {
    query: string;
    dateFilter?: "live" | "today" | "24h" | "all";
    sourceFilter?: string;
    categoryFilter?: string;
  }): Promise<{ entries: AITextEntry[]; mode: "gemini-embedding-2-hybrid" | "lexical-hybrid" }> {
    const trimmed = (options.query || "").trim();
    const baseEntries = this.searchEntries({
      query: "",
      dateFilter: options.dateFilter,
      sourceFilter: options.sourceFilter,
      categoryFilter: options.categoryFilter,
      sortBy: "desc",
    });

    if (!trimmed || baseEntries.length === 0) {
      return { entries: baseEntries, mode: "lexical-hybrid" };
    }

    const candidates = baseEntries.slice(0, 40);
    const texts = [
      trimmed,
      ...candidates.map((e) => `${e.title}\n${e.content.slice(0, 600)} ${e.tags.join(" ")}`),
    ];
    const vectors = await embedTexts(texts);
    let queryVec: number[] | null = null;
    let itemVecMap: Map<string, number[]> | null = null;
    let mode: "gemini-embedding-2-hybrid" | "lexical-hybrid" = "lexical-hybrid";

    if (vectors && vectors.length === texts.length) {
      queryVec = vectors[0];
      itemVecMap = new Map<string, number[]>();
      candidates.forEach((entry, idx) => {
        itemVecMap!.set(entry.id, vectors[idx + 1]);
      });
      mode = "gemini-embedding-2-hybrid";
    }

    const ranked = rankBySemanticScore(
      trimmed,
      candidates.map((e) => ({
        id: e.id,
        text: `${e.title} ${e.content} ${e.source} ${e.tags.join(" ")}`,
      })),
      queryVec,
      itemVecMap
    );

    const byId = new Map(candidates.map((e) => [e.id, e]));
    const ordered = ranked
      .filter((r) => (mode === "gemini-embedding-2-hybrid" ? r.score > 0.25 : r.lexicalScore > 0))
      .map((r) => byId.get(r.id)!)
      .filter(Boolean);

    return { entries: ordered, mode };
  }

  /**
   * Group entries into chronological buckets specifically centered around live/current date & time
   */
  public getGroupedEntries(options?: {
    query?: string;
    exactPhrase?: boolean;
    sourceFilter?: string;
    categoryFilter?: string;
  }): GroupedAIEntries {
    const filtered = this.searchEntries({
      ...options,
      dateFilter: "all",
      sortBy: "desc",
    });
    return computeGroupedAIEntries(filtered, new Date());
  }

  /**
   * Generate concise Executive Summary of key information synthesized dynamically from live entries
   */
  public generateLiveSummary(): LiveEntriesSummary {
    const entries = this.getAllEntries();
    return synthesizeLiveSummary(entries, new Date());
  }

  /**
   * Update or overwrite tags for a given entry by ID
   */
  public updateEntryTags(id: string, tags: string[]): AITextEntry | null {
    const cleanTags = Array.from(
      new Set(
        tags
          .map((t) => t.trim().toLowerCase().replace(/^#+/, "").replace(/\s+/g, "-"))
          .filter((t) => t.length > 0 && t.length <= 40)
      )
    );

    let entry = this.runtimeEntries.get(id);
    if (!entry) {
      const all = this.getAllEntries();
      const found = all.find((e) => e.id === id);
      if (found) {
        entry = { ...found, tags: cleanTags };
        this.runtimeEntries.set(id, entry);
      }
    } else {
      entry.tags = cleanTags;
      this.runtimeEntries.set(id, entry);
    }

    if (entry) {
      this.saveRuntimeEntries();
      return entry;
    }
    return null;
  }

  /**
   * Intelligent tag suggester: analyzes entry text content and title
   * to automatically suggest relevant domain, entity, and topic tags.
   */
  public suggestTags(content: string, title: string = "", existingTags: string[] = []): string[] {
    const combinedText = `${title} ${content}`.toLowerCase();
    const suggestions = new Set<string>();
    const existingSet = new Set(existingTags.map((t) => t.toLowerCase().replace(/^#+/, "")));

    // Domain heuristic dictionaries
    const domainRules: Array<{ pattern: RegExp; tags: string[] }> = [
      { pattern: /sensex|nifty|stock|equity|crude|crore|investor|shares|market|bse|nse/i, tags: ["market", "finance", "equities"] },
      { pattern: /aviation|aircraft|flight|crash|mar-a-lago|sean duffy|airfare|ryanair|faa/i, tags: ["aviation", "safety", "transportation"] },
      { pattern: /gemini|argon|astra|gpt|model|llm|deepmind|openai|claude|neural|ai/i, tags: ["frontier-ai", "gemini", "autonomous-systems"] },
      { pattern: /isro|satellite|orbit|space|telemetry|launch|radar|transit|ntes/i, tags: ["isro", "space-telemetry", "satellite"] },
      { pattern: /clinical|dermatology|healthcare|health|doctor|medicine|care/i, tags: ["healthcare", "clinical-policy", "medicine"] },
      { pattern: /court|supreme|judicial|litigation|policy|governance|compliance|law/i, tags: ["governance", "legal-policy", "public-affairs"] },
      { pattern: /cloudsql|postgresql|database|firestore|storage|auth|schema/i, tags: ["cloud-sql", "database", "infrastructure"] },
      { pattern: /stopwatch|clock|calendar|schedule|alarm|timer/i, tags: ["chrono-watch", "scheduling", "productivity"] },
      { pattern: /smart\s*home|alexa|thermostat|lighting|routine/i, tags: ["smart-home", "iot", "alexa-routines"] },
    ];

    for (const rule of domainRules) {
      if (rule.pattern.test(combinedText)) {
        for (const t of rule.tags) {
          if (!existingSet.has(t)) suggestions.add(t);
        }
      }
    }

    // Extract significant capitalized named entities or phrases from original title & content
    const rawCombined = `${title}. ${content}`;
    const entityMatches = rawCombined.match(/\b[A-Z][a-zA-Z0-9'-]+(?:\s+[A-Z][a-zA-Z0-9'-]+)*\b/g) || [];
    const stopWords = new Set(["The", "This", "That", "These", "Those", "And", "With", "From", "For", "Into", "Under", "After", "Before", "SARVAGYA", "AI"]);

    for (const entity of entityMatches) {
      const clean = entity.trim();
      if (clean.length > 3 && !stopWords.has(clean)) {
        const slug = clean.toLowerCase().replace(/\s+/g, "-");
        if (!existingSet.has(slug) && slug.length <= 25) {
          suggestions.add(slug);
        }
      }
    }

    return Array.from(suggestions).slice(0, 8);
  }

  /**
   * Group entries chronologically by calendar date with clear date and time labeling.
   * Can be ordered starting with the earliest entry (ascending) or latest entry (descending).
   */
  public getChronologicalDateGroups(options: {
    query?: string;
    exactPhrase?: boolean;
    sourceFilter?: string;
    categoryFilter?: string;
    sortBy?: "asc" | "desc";
  }): Array<{
    dateKey: string;
    dateLabel: string;
    entryCount: number;
    entries: AITextEntry[];
  }> {
    const { sortBy = "asc" } = options;
    const entries = this.searchEntries({
      ...options,
      dateFilter: "all",
      sortBy,
    });

    // Group by Date string (YYYY-MM-DD)
    const map = new Map<string, AITextEntry[]>();
    for (const entry of entries) {
      const key = entry.timestamp ? entry.timestamp.slice(0, 10) : "undated";
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(entry);
    }

    // Sort date keys
    const sortedKeys = Array.from(map.keys()).sort((a, b) => {
      if (a === "undated") return 1;
      if (b === "undated") return -1;
      return sortBy === "asc"
        ? new Date(a).getTime() - new Date(b).getTime()
        : new Date(b).getTime() - new Date(a).getTime();
    });

    return sortedKeys.map((dateKey) => {
      const dateEntries = map.get(dateKey) || [];
      // Ensure time ordering within each date matches sortBy
      dateEntries.sort((a, b) => {
        const tA = new Date(a.timestamp).getTime();
        const tB = new Date(b.timestamp).getTime();
        return sortBy === "asc" ? tA - tB : tB - tA;
      });

      let dateLabel = dateKey;
      try {
        const d = new Date(dateKey + "T12:00:00Z");
        dateLabel = d.toLocaleDateString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        });
      } catch {
        dateLabel = dateKey;
      }

      return {
        dateKey,
        dateLabel,
        entryCount: dateEntries.length,
        entries: dateEntries,
      };
    });
  }
}

export function computeGroupedAIEntries(
  entries: AITextEntry[],
  now: Date = new Date()
): GroupedAIEntries {
  const nowMs = now.getTime();
  const todayUtc = now.toISOString().slice(0, 10);
  const h24Ms = nowMs - 24 * 60 * 60 * 1000;
  const h48Ms = nowMs - 48 * 60 * 60 * 1000;

  const liveAndCurrentToday: AITextEntry[] = [];
  const past24To48Hours: AITextEntry[] = [];
  const historicalEntries: AITextEntry[] = [];

  for (const entry of entries) {
    const tsMs = new Date(entry.timestamp).getTime();
    const entryDay = entry.timestamp ? entry.timestamp.slice(0, 10) : "";

    if (entryDay === todayUtc || (!Number.isNaN(tsMs) && tsMs >= h24Ms)) {
      liveAndCurrentToday.push(entry);
    } else if (!Number.isNaN(tsMs) && tsMs >= h48Ms) {
      past24To48Hours.push(entry);
    } else {
      historicalEntries.push(entry);
    }
  }

  const byTimeDesc = (a: AITextEntry, b: AITextEntry) =>
    new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();

  liveAndCurrentToday.sort(byTimeDesc);
  past24To48Hours.sort(byTimeDesc);
  historicalEntries.sort(byTimeDesc);

  return {
    liveAndCurrentToday,
    past24To48Hours,
    historicalEntries,
    totalCount: entries.length,
    liveCount: liveAndCurrentToday.length,
    currentSystemTime: now.toISOString(),
  };
}

export function synthesizeLiveSummary(
  entries: AITextEntry[],
  now: Date = new Date()
): LiveEntriesSummary {
  const grouped = computeGroupedAIEntries(entries, now);
  const liveEntries =
    grouped.liveAndCurrentToday.length > 0 ? grouped.liveAndCurrentToday : entries.slice(0, 8);

  const formattedDate = now.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

  const domainLabels: Record<AITextEntry["category"], string> = {
    market: "Financial Markets & Macro",
    ai: "Frontier AI & Orchestration",
    science: "Bioscience & STEM Research",
    world: "Global Affairs & Dispatches",
    telemetry: "Autonomous Telemetry & OS",
    governance: "Memory & Governance",
    general: "Live Multimodal Intelligence",
  };

  const pillars: LiveEntriesSummary["keyPillars"] = [];
  const seenCategories = new Set<string>();

  for (const entry of liveEntries) {
    if (pillars.length >= 4) break;
    if (seenCategories.has(entry.category) && liveEntries.length >= 4) continue;
    seenCategories.add(entry.category);

    const sourceNames = Array.from(
      new Set([
        entry.source,
        ...(entry.sources || []).map((s) => s.title).filter(Boolean),
      ])
    ).slice(0, 3);

    pillars.push({
      domain: domainLabels[entry.category] || "Live Intelligence",
      headline: entry.title,
      details: entry.content.length > 260 ? `${entry.content.slice(0, 257)}...` : entry.content,
      sources: sourceNames.length > 0 ? sourceNames : ["SARVAGYA Live Core"],
      importance:
        entry.category === "world" || entry.category === "market"
          ? "CRITICAL"
          : entry.category === "ai" || entry.category === "telemetry"
          ? "HIGH"
          : "ELEVATED",
    });
  }

  const crucialFacts = liveEntries.slice(0, 5).map((e) => {
    const timeLabel = e.timestamp ? e.timestamp.replace("T", " ").slice(0, 19) + " UTC" : "Live";
    return `[${timeLabel}] ${e.title} (${e.source})`;
  });

  if (crucialFacts.length === 0) {
    crucialFacts.push(`System clock synchronized: ${now.toISOString()} with zero stagnant entries.`);
  }

  const tagCounts = new Map<string, number>();
  for (const e of liveEntries) {
    for (const tag of e.tags || []) {
      const clean = tag.trim();
      if (clean.length > 1) {
        tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
      }
    }
  }
  const trendingKeywords = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k]) => k);

  if (trendingKeywords.length === 0) {
    trendingKeywords.push("Live Grounding", "Agent OS", formattedDate);
  }

  const topHeadlines = liveEntries
    .slice(0, 3)
    .map((e) => e.title)
    .join("; ");

  const executiveBrief =
    liveEntries.length > 0
      ? `Live intelligence synthesis for ${formattedDate} analyzed ${grouped.totalCount} total entries (${grouped.liveCount} active in the current 24h UTC window). Primary streams cover: ${topHeadlines}.`
      : `SARVAGYA AI repository active for ${formattedDate}. Generate queries or refresh feeds to stream live grounded entries.`;

  return {
    date: `${formattedDate} (Live & Current)`,
    generatedAt: now.toISOString(),
    totalEntriesAnalyzed: grouped.totalCount,
    liveCurrentEntriesCount: grouped.liveCount,
    executiveBrief,
    keyPillars: pillars,
    crucialFacts,
    trendingKeywords,
  };
}

export const aiEntriesManager = AIEntriesManager.getInstance();

const publicEntriesManager = new AIEntriesManager({
  includePrivateSources: false,
  readOnlyPublic: true,
});

const userEntriesManagerCache = new Map<string, AIEntriesManager>();

export function getAiEntriesManagerForUser(uid?: string): AIEntriesManager {
  if (!uid) return publicEntriesManager;
  const safeUid = sanitizeUidForStorage(uid);
  let mgr = userEntriesManagerCache.get(safeUid);
  if (!mgr) {
    const userDir = path.join(DATA_DIR, "users", safeUid);
    mgr = new AIEntriesManager({
      entriesFile: path.join(userDir, "ai_generated_entries.json"),
      agentJobsFile: path.join(userDir, "agent_jobs.json"),
      memoryMgr: getMemoryManagerForUser(uid),
      includePrivateSources: true,
    });
    userEntriesManagerCache.set(safeUid, mgr);
  }
  return mgr;
}
