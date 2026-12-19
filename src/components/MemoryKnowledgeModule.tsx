import React, { useState, useEffect, useMemo } from "react";
import {
  Brain,
  Search,
  Plus,
  Trash2,
  Sparkles,
  RefreshCw,
  FolderOpen,
  Tag,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Calendar,
  Layers,
  FileText,
  ExternalLink,
  ChevronRight,
  Filter,
  Flame,
  ArrowUpDown,
  BookOpen,
  Copy,
  Check,
  TrendingUp,
  AlertTriangle,
  Globe2,
  Bot,
  Zap,
  Upload,
  Link2,
  Send,
  BookmarkPlus,
} from "lucide-react";
import { useFirebase } from "../lib/FirebaseContext";
import { authFetch } from "../lib/authFetch";
import {
  UNTRUSTED_CONTENT_SECURITY_RULE,
  validateAttachmentMeta,
  wrapUntrustedDocument,
  wrapUntrustedWebData,
} from "../lib/attachmentUtils";
import { SimpleMarkdownBlock } from "./SimpleMarkdownBlock";

export interface AITextEntry {
  id: string;
  title: string;
  content: string;
  source: string;
  sourceType: "model_output" | "agent_report" | "live_intelligence" | "memory_directive" | "cloudsql";
  modelUsed?: string;
  category: "general" | "world" | "science" | "ai" | "market" | "telemetry" | "governance";
  tags: string[];
  timestamp: string;
  sources?: Array<{ title: string; uri: string }>;
  verified: boolean;
}

export interface DateGroupedEntry {
  dateKey: string;
  dateLabel: string;
  entryCount: number;
  entries: AITextEntry[];
}

export interface GroupedAIEntries {
  liveAndCurrentToday: AITextEntry[];
  past24To48Hours: AITextEntry[];
  historicalEntries: AITextEntry[];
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

export const MemoryKnowledgeModule: React.FC = () => {
  const { user, memories: cloudMemories, savePersonalMemory, deletePersonalMemory } = useFirebase();
  const todayDateKey = new Date().toISOString().split("T")[0];
  // Navigation & View Mode
  const [activeView, setActiveView] = useState<"stream" | "summary" | "docs" | "directives">("stream");

  // Documents & URL Grounded Q&A state
  const [docSources, setDocSources] = useState<
    Array<{
      id: string;
      kind: "file" | "url";
      title: string;
      sourceUri?: string;
      content: string;
      savedToFeed?: boolean;
    }>
  >([]);
  const [urlInput, setUrlInput] = useState("");
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [docQuestion, setDocQuestion] = useState("");
  const [docAnswer, setDocAnswer] = useState<{ text: string; modelUsed: string } | null>(null);
  const [askingDocs, setAskingDocs] = useState(false);
  const [docsNotice, setDocsNotice] = useState<string | null>(null);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [exactPhraseMode, setExactPhraseMode] = useState(false);
  const [semanticMode, setSemanticMode] = useState(true);
  const [semanticEngineLabel, setSemanticEngineLabel] = useState<string | null>(null);
  const [vectorMatching, setVectorMatching] = useState(false);
  const [vectorQueryMedia, setVectorQueryMedia] = useState<{ name: string; mimeType: string; data: string } | null>(null);
  const [extractingDoc, setExtractingDoc] = useState(false);
  const [vectorMatchResult, setVectorMatchResult] = useState<{
    model: string;
    usedEmbeddings: boolean;
    matches: Array<{ id: string; score: number; semanticScore: number; lexicalScore: number; title?: string; excerpt: string }>;
  } | null>(null);
  const [dateFilter, setDateFilter] = useState<"all" | "live" | "24h">("all");
  const [sourceTypeFilter, setSourceTypeFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  // Default to 'asc' (Earliest First) to honor user request: "starting with the earliest entry"
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("asc");
  const [groupingMode, setGroupingMode] = useState<"chronological_dates" | "status_buckets">("chronological_dates");

  // Data States
  const [dateGroups, setDateGroups] = useState<DateGroupedEntry[]>([]);
  const [groupedData, setGroupedData] = useState<GroupedAIEntries>({
    liveAndCurrentToday: [],
    past24To48Hours: [],
    historicalEntries: [],
    totalCount: 0,
    liveCount: 0,
    currentSystemTime: new Date().toISOString(),
  });
  const [liveSummary, setLiveSummary] = useState<LiveEntriesSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Tag Management States
  const [activeTagInputId, setActiveTagInputId] = useState<string | null>(null);
  const [customTagInput, setCustomTagInput] = useState<string>("");
  const [tagSuggestions, setTagSuggestions] = useState<Record<string, string[]>>({});
  const [loadingSuggestionsFor, setLoadingSuggestionsFor] = useState<string | null>(null);

  // Manual Memory Creation
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newType, setNewType] = useState<"preference" | "project" | "knowledge" | "fact">("project");
  const [saving, setSaving] = useState(false);

  // Fetch entries
  const fetchEntries = async () => {
    try {
      setRefreshing(true);
      setErrorMsg(null);
      const useSemantic = Boolean(semanticMode && !exactPhraseMode && searchQuery.trim());
      if (useSemantic) {
        const semParams = new URLSearchParams({
          query: searchQuery,
          exactPhrase: "false",
          semantic: "true",
          dateFilter,
          sourceFilter: sourceTypeFilter,
          categoryFilter,
          sortBy: sortOrder,
          grouped: "false",
        });

        const semRes = await authFetch(`/api/ai-entries?${semParams.toString()}`);
        if (!semRes.ok) throw new Error(`Semantic entries search returned HTTP ${semRes.status}`);
        const semData = await semRes.json();
        if (!semData.success) throw new Error(semData.error || "Semantic search failed");

        const semEntries: AITextEntry[] = Array.isArray(semData.entries) ? semData.entries : [];
        setSemanticEngineLabel(semData.semanticMode || "gemini-embedding-2-hybrid");

        const now = Date.now();
        const todayKey = new Date(now).toISOString().split("T")[0];
        const liveToday: AITextEntry[] = [];
        const past48h: AITextEntry[] = [];
        const historical: AITextEntry[] = [];
        const dateBucketMap = new Map<string, AITextEntry[]>();

        for (const entry of semEntries) {
          const tsMs = new Date(entry.timestamp).getTime();
          const entryDay = String(entry.timestamp || "").split("T")[0] || todayKey;
          const bucket = dateBucketMap.get(entryDay) || [];
          bucket.push(entry);
          dateBucketMap.set(entryDay, bucket);

          if (entryDay === todayKey || now - tsMs <= 24 * 3600_000) {
            liveToday.push(entry);
          } else if (now - tsMs <= 48 * 3600_000) {
            past48h.push(entry);
          } else {
            historical.push(entry);
          }
        }

        const nextDateGroups: DateGroupedEntry[] = Array.from(dateBucketMap.entries())
          .sort((a, b) => (sortOrder === "asc" ? a[0].localeCompare(b[0]) : b[0].localeCompare(a[0])))
          .map(([dateKey, entries]) => ({
            dateKey,
            dateLabel: new Date(`${dateKey}T12:00:00Z`).toLocaleDateString("en-US", {
              weekday: "long",
              year: "numeric",
              month: "long",
              day: "numeric",
            }),
            entryCount: entries.length,
            entries,
          }));

        setDateGroups(nextDateGroups);
        setGroupedData({
          liveAndCurrentToday: liveToday,
          past24To48Hours: past48h,
          historicalEntries: historical,
          totalCount: semEntries.length,
          liveCount: liveToday.length,
          currentSystemTime: new Date().toISOString(),
        });
        return;
      }

      const params = new URLSearchParams({
        query: searchQuery,
        exactPhrase: String(exactPhraseMode),
        semantic: "false",
        dateFilter,
        sourceFilter: sourceTypeFilter,
        categoryFilter,
        sortBy: sortOrder,
        grouped: "true",
      });

      const res = await authFetch(`/api/ai-entries?${params.toString()}`);
      if (!res.ok) throw new Error(`Entries feed returned HTTP ${res.status}`);
      const data = await res.json();
      if (data.success) {
        setSemanticEngineLabel(null);
        setGroupedData({
          liveAndCurrentToday: data.liveAndCurrentToday || [],
          past24To48Hours: data.past24To48Hours || [],
          historicalEntries: data.historicalEntries || [],
          totalCount: data.totalCount || 0,
          liveCount: data.liveCount || 0,
          currentSystemTime: data.currentSystemTime || new Date().toISOString(),
        });
      } else if (data.error) {
        throw new Error(data.error);
      }

      // Fetch date-grouped chronological stream
      const dateParams = new URLSearchParams({
        query: searchQuery,
        exactPhrase: String(exactPhraseMode),
        semantic: "false",
        sourceFilter: sourceTypeFilter,
        categoryFilter,
        sortBy: sortOrder,
        groupByDate: "true",
      });

      const dateRes = await authFetch(`/api/ai-entries?${dateParams.toString()}`);
      if (!dateRes.ok) throw new Error(`Chronological stream returned HTTP ${dateRes.status}`);
      const dateData = await dateRes.json();
      if (dateData.success && Array.isArray(dateData.dateGroups)) {
        setDateGroups(dateData.dateGroups);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load intelligence repository entries.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Fetch live summary
  const fetchSummary = async () => {
    try {
      const res = await authFetch("/api/ai-entries/summary");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Summary feed returned HTTP ${res.status}`);
      }
      if (data.success && data.summary) {
        setLiveSummary(data.summary);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load live summary digest.");
    }
  };

  const runVectorMatch = async () => {
    const q = searchQuery.trim();
    if ((!q && !vectorQueryMedia) || vectorMatching) return;
    const allItems = dateGroups
      .flatMap((g) => g.entries)
      .slice(0, 40)
      .map((entry) => ({
        id: entry.id,
        title: entry.title,
        text: `${entry.title}\n${entry.content}`,
      }));
    if (allItems.length === 0) return;

    setVectorMatching(true);
    setErrorMsg(null);
    try {
      const res = await authFetch("/api/embeddings/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: q || `Match items related to ${vectorQueryMedia?.name || "attached media"}`,
          queryMedia: vectorQueryMedia ? { data: vectorQueryMedia.data, mimeType: vectorQueryMedia.mimeType } : undefined,
          items: allItems,
          limit: 5,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Vector match failed (HTTP ${res.status})`);
      }
      setVectorMatchResult({
        model: data.model || "gemini-embedding-2",
        usedEmbeddings: Boolean(data.usedEmbeddings),
        matches: Array.isArray(data.matches) ? data.matches : [],
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to execute vector embedding match.");
    } finally {
      setVectorMatching(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchEntries();
    }, searchQuery.trim() ? 220 : 0);
    return () => clearTimeout(timer);
  }, [searchQuery, exactPhraseMode, semanticMode, dateFilter, sourceTypeFilter, categoryFilter, sortOrder]);

  useEffect(() => {
    fetchSummary();
  }, []);

  // Update local entry tags smoothly across all views
  const updateLocalEntryTags = (id: string, newTags: string[]) => {
    setDateGroups((prev) =>
      prev.map((group) => ({
        ...group,
        entries: group.entries.map((e) => (e.id === id ? { ...e, tags: newTags } : e)),
      }))
    );
    setGroupedData((prev) => ({
      ...prev,
      liveAndCurrentToday: prev.liveAndCurrentToday.map((e) => (e.id === id ? { ...e, tags: newTags } : e)),
      past24To48Hours: prev.past24To48Hours.map((e) => (e.id === id ? { ...e, tags: newTags } : e)),
      historicalEntries: prev.historicalEntries.map((e) => (e.id === id ? { ...e, tags: newTags } : e)),
    }));
  };

  // Add Tag to Entry Handler
  const handleAddTag = async (entry: AITextEntry, tagToAdd: string) => {
    const clean = tagToAdd.trim().toLowerCase().replace(/^#+/, "").replace(/\s+/g, "-");
    if (!clean) return;
    const currentTags = entry.tags || [];
    if (currentTags.map((t) => t.toLowerCase()).includes(clean)) return;

    const newTags = [...currentTags, clean];
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/ai-entries/${encodeURIComponent(entry.id)}/tags`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags: newTags }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Failed to save tag (HTTP ${res.status})`);
      }
      updateLocalEntryTags(entry.id, newTags);
      setTagSuggestions((prev) => ({
        ...prev,
        [entry.id]: (prev[entry.id] || []).filter((t) => t.toLowerCase() !== clean),
      }));
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to add tag to entry.");
    }
  };

  // Remove Tag from Entry Handler
  const handleRemoveTag = async (entry: AITextEntry, tagToRemove: string) => {
    const newTags = (entry.tags || []).filter((t) => t.toLowerCase() !== tagToRemove.toLowerCase());
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/ai-entries/${encodeURIComponent(entry.id)}/tags`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags: newTags }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Failed to remove tag (HTTP ${res.status})`);
      }
      updateLocalEntryTags(entry.id, newTags);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to remove tag from entry.");
    }
  };

  // Suggest Tags for Entry Handler
  const handleSuggestTags = async (entry: AITextEntry) => {
    setLoadingSuggestionsFor(entry.id);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ai-entries/suggest-tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: entry.content,
          title: entry.title,
          existingTags: entry.tags || [],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !Array.isArray(data.suggestedTags)) {
        throw new Error(data.error || `Tag suggestion failed (HTTP ${res.status})`);
      }
      setTagSuggestions((prev) => ({
        ...prev,
        [entry.id]: data.suggestedTags,
      }));
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to suggest relevant tags.");
    } finally {
      setLoadingSuggestionsFor(null);
    }
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim() || saving) return;

    setSaving(true);
    setErrorMsg(null);
    try {
      const postRes = await authFetch("/api/ai-entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          content: newContent.trim(),
          source: "User Authorized Directive",
          sourceType: "memory_directive",
          modelUsed: "User Manual Input",
          category: "governance",
          tags: ["user-directive", newType],
        }),
      });
      if (!postRes.ok) {
        if (postRes.status === 401) {
          throw new Error("Sign in with Google to save entries to the persistent repository.");
        }
        throw new Error(`Save failed (HTTP ${postRes.status})`);
      }

      await savePersonalMemory({
        id: `mem_${Date.now()}`,
        category: newType,
        fact: `${newTitle.trim()}: ${newContent.trim()}`,
        approved: true,
        sensitivity: "standard",
      });

      setNewTitle("");
      setNewContent("");
      setShowAddForm(false);
      await fetchEntries();
      await fetchSummary();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save directive entry.");
    } finally {
      setSaving(false);
    }
  };

  const copySummaryToClipboard = () => {
    if (!liveSummary) return;
    const textToCopy = `### SARVAGYA AI — LIVE SUMMARY OF AI-GENERATED ENTRIES\nDate: ${liveSummary.date}\nGenerated: ${liveSummary.generatedAt}\n\n${liveSummary.executiveBrief}\n\nKEY DOMAINS & CRITICAL DETAILS:\n${liveSummary.keyPillars
      .map(
        (p, i) =>
          `${i + 1}. [${p.importance}] ${p.domain}: ${p.headline}\n   - ${p.details}\n   - Sources: ${p.sources.join(", ")}`
      )
      .join("\n\n")}\n\nCRUCIAL FACTS:\n${liveSummary.crucialFacts.map((f) => `• ${f}`).join("\n")}`;

    navigator.clipboard.writeText(textToCopy);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2500);
  };

  // Text highlighting utility for exact phrases & keywords
  const highlightMatches = (text: string, query: string, exact: boolean) => {
    const trimmed = query.trim();
    if (!trimmed) return text;

    if (exact || /^"(.+)"$/.test(trimmed)) {
      const target = trimmed.replace(/^"|"$/g, "");
      if (!target) return text;
      const regex = new RegExp(`(${target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
      const parts = text.split(regex);
      return parts.map((part, i) =>
        regex.test(part) ? (
          <mark key={i} className="bg-amber-300/60 dark:bg-amber-400/30 text-amber-950 dark:text-amber-200 px-1 py-0.5 rounded font-semibold border-b border-amber-500 dark:border-amber-400">
            {part}
          </mark>
        ) : (
          part
        )
      );
    }

    const words = trimmed.split(/\s+/).filter((w) => w.length > 1);
    if (words.length === 0) return text;

    const pattern = `(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`;
    const regex = new RegExp(pattern, "gi");
    const parts = text.split(regex);
    return parts.map((part, i) =>
      regex.test(part) ? (
        <mark key={i} className="bg-cyan-300/50 dark:bg-cyan-400/25 text-cyan-950 dark:text-cyan-200 px-0.5 py-0.2 rounded font-medium">
          {part}
        </mark>
      ) : (
        part
      )
    );
  };

  // Format timestamp helper
  const formatTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch {
      return isoString;
    }
  };

  // Format full date label helper
  const formatDateFull = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString(undefined, {
        weekday: "short",
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return isoString;
    }
  };

  const renderEntryCard = (entry: AITextEntry) => {
    const isLiveToday = entry.timestamp.startsWith(todayDateKey);
    const suggestions = tagSuggestions[entry.id] || [];
    const isSuggesting = loadingSuggestionsFor === entry.id;
    const isAddingTag = activeTagInputId === entry.id;

    return (
      <div
        key={entry.id}
        className={`p-4 rounded-xl border transition-all duration-200 space-y-3 flex flex-col justify-between shadow-sm ${
          isLiveToday
            ? "bg-white dark:bg-slate-900/95 border-cyan-400/60 dark:border-cyan-500/30 hover:border-cyan-500 dark:hover:border-cyan-400/60 shadow-cyan-500/10 dark:shadow-cyan-950/20"
            : "bg-white dark:bg-slate-900/80 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
        }`}
      >
        <div className="space-y-3">
          {/* Top Explicit Date & Time Header */}
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
              <Calendar className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
              <span className="text-slate-500 dark:text-slate-400 text-[11px]">Date:</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">{formatDateFull(entry.timestamp)}</span>
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-cyan-700 dark:text-cyan-300 bg-cyan-50 dark:bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-500/25 dark:border-cyan-500/20">
              <Clock className="w-3 h-3 text-cyan-600 dark:text-cyan-400 shrink-0" />
              <span className="text-slate-500 dark:text-slate-400 text-[10px]">Time:</span>
              <span className="font-bold">{formatTime(entry.timestamp)}</span>
            </div>
          </div>

          {/* Source & Category Badges */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
            <div className="flex items-center gap-1.5 flex-wrap">
              {isLiveToday && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30">
                  TODAY
                </span>
              )}

              <span
                className={`px-2 py-0.5 rounded font-semibold border ${
                  entry.sourceType === "model_output"
                    ? "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25 dark:border-indigo-500/20"
                    : entry.sourceType === "agent_report"
                    ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25 dark:border-amber-500/20"
                    : entry.sourceType === "live_intelligence"
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25 dark:border-emerald-500/20"
                    : "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/25 dark:border-purple-500/20"
                }`}
              >
                {entry.sourceType.replace("_", " ").toUpperCase()}
              </span>

              {entry.category && (
                <span className="px-2 py-0.5 rounded font-mono bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700/60">
                  #{entry.category}
                </span>
              )}
            </div>
          </div>

          {/* Title with search highlighting */}
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
            {highlightMatches(entry.title, searchQuery, exactPhraseMode)}
          </h3>

          {/* Content with search highlighting */}
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed max-h-48 overflow-y-auto whitespace-pre-wrap">
            {highlightMatches(entry.content, searchQuery, exactPhraseMode)}
          </p>

          {/* TAG CATEGORIZATION & SUGGESTIONS */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800/60 space-y-2">
            <div className="flex items-center justify-between gap-1 text-[11px]">
              <span className="text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
                <Tag className="w-3 h-3 text-cyan-600 dark:text-cyan-400" /> Tags ({entry.tags?.length || 0}):
              </span>

              {/* Suggest Relevant Tags */}
              <button
                type="button"
                onClick={() => handleSuggestTags(entry)}
                disabled={isSuggesting}
                className="text-[10px] font-medium text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 px-2 py-0.5 rounded flex items-center gap-1 transition"
                title="Suggest relevant tags based on entry content"
              >
                <Sparkles className={`w-3 h-3 ${isSuggesting ? "animate-spin text-amber-500 dark:text-amber-400" : ""}`} />
                <span>{isSuggesting ? "Analyzing..." : "Suggest Tags"}</span>
              </button>
            </div>

            {/* Active Tags with Removal */}
            <div className="flex flex-wrap items-center gap-1.5">
              {entry.tags && entry.tags.map((t, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 transition"
                >
                  <span>#{t}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(entry, t)}
                    className="text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 ml-0.5 transition font-bold"
                    title={`Remove tag #${t}`}
                  >
                    ✕
                  </button>
                </span>
              ))}

              {/* Add Tag Inline Form */}
              {isAddingTag ? (
                <div className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    value={customTagInput}
                    onChange={(e) => setCustomTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (customTagInput.trim()) {
                          handleAddTag(entry, customTagInput.trim());
                          setCustomTagInput("");
                          setActiveTagInputId(null);
                        }
                      } else if (e.key === "Escape") {
                        setActiveTagInputId(null);
                        setCustomTagInput("");
                      }
                    }}
                    placeholder="tag + Enter"
                    className="w-24 px-1.5 py-0.5 text-[10px] bg-white dark:bg-slate-950 border border-cyan-500 rounded text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (customTagInput.trim()) {
                        handleAddTag(entry, customTagInput.trim());
                        setCustomTagInput("");
                      }
                      setActiveTagInputId(null);
                    }}
                    className="text-[10px] text-cyan-700 dark:text-cyan-400 hover:text-cyan-900 dark:hover:text-cyan-300 font-semibold px-1"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTagInputId(null);
                      setCustomTagInput("");
                    }}
                    className="text-[10px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-300"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTagInputId(entry.id);
                    setCustomTagInput("");
                  }}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] bg-cyan-50 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-400 border border-cyan-500/30 hover:bg-cyan-100 dark:hover:bg-cyan-900/40 transition"
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>Tag</span>
                </button>
              )}
            </div>

            {/* AI Suggested Tags Options */}
            {suggestions.length > 0 && (
              <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-300/60 dark:border-amber-500/20 space-y-1">
                <span className="text-[10px] text-amber-800 dark:text-amber-300 font-medium flex items-center gap-1">
                  <Sparkles className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" /> Click to add suggested tag:
                </span>
                <div className="flex flex-wrap gap-1">
                  {suggestions.map((st, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleAddTag(entry, st)}
                      className="px-1.5 py-0.5 rounded text-[9px] bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/30 font-mono transition flex items-center gap-0.5"
                    >
                      <span>+</span>
                      <span>#{st}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Meta */}
        <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800/80 text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
          <div className="truncate max-w-[220px]">
            <span className="text-slate-500">Source:</span>{" "}
            <span className="text-slate-700 dark:text-slate-300 font-medium">{entry.source}</span>
            {entry.modelUsed && <span className="text-slate-500 text-[9px]"> ({entry.modelUsed})</span>}
          </div>

          {entry.sources && entry.sources.length > 0 && (
            <a
              href={entry.sources[0].uri}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-cyan-700 dark:text-cyan-400 hover:text-cyan-900 dark:hover:text-cyan-300 font-medium shrink-0"
            >
              <span>{entry.sources[0].title ? entry.sources[0].title.slice(0, 18) + "..." : "Link"}</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          )}
        </div>
      </div>
    );
  };

  const totalFilteredEntries = useMemo(() => {
    return dateGroups.reduce((acc, g) => acc + g.entries.length, 0);
  }, [dateGroups]);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header & Status Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="p-2 rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20 shadow-sm">
              <Brain className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">AI-Generated Text Entries &amp; Intelligence Repository</h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
              Chronological Stream • Organized by Date &amp; Time
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-3xl">
            Unified index of all AI-generated text entries, autonomous agent reports, and real-time world intelligence.
            Chronologically grouped starting from the earliest entry, with real-time keyword search, explicit date/time labels, and smart tag categorization.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => {
              fetchEntries();
              fetchSummary();
            }}
            disabled={refreshing}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium text-xs flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 transition shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin text-cyan-600 dark:text-cyan-400" : ""}`} />
            Refresh Feeds
          </button>

          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-indigo-500/20 dark:shadow-indigo-950/40 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Add AI Directive
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2 gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveView("stream")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${
              activeView === "stream"
                ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40 shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/50"
            }`}
          >
            <Clock className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <span>Chronological Stream</span>
            <span className="px-1.5 py-0.2 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              {groupedData.totalCount}
            </span>
          </button>

          <button
            onClick={() => setActiveView("summary")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${
              activeView === "summary"
                ? "bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/50"
            }`}
          >
            <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>Live Summary &amp; Key Facts</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 tabular-nums">
              {liveSummary?.date || todayDateKey}
            </span>
          </button>

          <button
            onClick={() => setActiveView("docs")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${
              activeView === "docs"
                ? "bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/50"
            }`}
          >
            <BookOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Documents &amp; URL Q&amp;A</span>
            {docSources.length > 0 && (
              <span className="px-1.5 py-0.2 rounded text-[10px] bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                {docSources.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveView("directives")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${
              activeView === "directives"
                ? "bg-purple-500/15 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-500/40 shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/50"
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            <span>System Directives &amp; Memory</span>
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
          <Calendar className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
          <span>
            Timeline:{" "}
            {dateGroups.length > 0
              ? `${dateGroups[0].dateKey} to ${dateGroups[dateGroups.length - 1].dateKey}`
              : todayDateKey}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-700 dark:text-rose-200 hover:text-rose-900 dark:hover:text-white underline text-[11px]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Manual Directive Modal */}
      {showAddForm && (
        <form onSubmit={handleAddMemory} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-500/30 space-y-4 shadow-xl">
          <div className="flex items-center justify-between text-xs font-bold text-indigo-700 dark:text-indigo-300">
            <span>Store New Authorized AI Generation / Directive</span>
            <span className="text-[10px] text-slate-500">Persistent Storage • Zero Mock</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Title</label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Gemini 4 Hydrogen Verified Model Synthesis"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Layer / Classification</label>
              <select
                aria-label="Memory layer classification"
                value={newType}
                onChange={(e) => setNewType(e.target.value as any)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-indigo-500"
              >
                <option value="project">Project Context</option>
                <option value="preference">User Preference</option>
                <option value="knowledge">Knowledge Base</option>
                <option value="fact">Verified Fact</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Entry Text Content</label>
            <textarea
              rows={3}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="State the detailed AI-generated text or verified information..."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-xs hover:text-slate-900 dark:hover:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !newTitle.trim() || !newContent.trim()}
              className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
              Save to Persistent Repository
            </button>
          </div>
        </form>
      )}

      {/* SEARCH AND FILTER BAR (Active on Stream view) */}
      {activeView === "stream" && (
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm">
          {/* Main Search Row */}
          <div className="flex flex-col md:flex-row gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!e.target.value.trim()) setVectorMatchResult(null);
                }}
                placeholder="Search keywords or semantic concepts (e.g. ISRO, orbital telemetry, Gemini)..."
                className="w-full pl-9 pr-72 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-xs focus:outline-none focus:border-cyan-500 transition"
              />
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />

              {/* Semantic AI, Vector Match & Exact Phrase Mode Buttons */}
              <div className="absolute right-2 top-1.5 flex items-center gap-1">
                <label
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition ${
                    vectorQueryMedia
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                  title="Attach Image or Audio for Multimodal gemini-embedding-2 Search"
                >
                  <input
                    type="file"
                    accept="image/*,audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const r = new FileReader();
                      r.onload = () => {
                        const resStr = String(r.result || "");
                        const b64 = resStr.split(",")[1] || "";
                        if (b64) {
                          setVectorQueryMedia({ name: f.name, mimeType: f.type || "image/png", data: b64 });
                        }
                      };
                      r.readAsDataURL(f);
                      e.target.value = "";
                    }}
                  />
                  <span>{vectorQueryMedia ? "Media Query ✓" : "+ Media"}</span>
                </label>
                <button
                  type="button"
                  onClick={runVectorMatch}
                  disabled={(!searchQuery.trim() && !vectorQueryMedia) || vectorMatching}
                  className="px-2 py-1 rounded-lg text-[10px] font-bold border bg-indigo-500/15 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border-indigo-500/40 hover:bg-indigo-500/25 disabled:opacity-40 transition"
                  title="Rank visible entries with Gemini Embedding 2 multimodal cosine similarity"
                >
                  {vectorMatching ? "Matching..." : "Vector Match"}
                </button>
                <button
                  type="button"
                  aria-pressed={semanticMode && !exactPhraseMode}
                  onClick={() => {
                    const next = !semanticMode;
                    setSemanticMode(next);
                    if (next) setExactPhraseMode(false);
                  }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition flex items-center gap-1 ${
                    semanticMode && !exactPhraseMode
                      ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/40"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                  title="Toggle Gemini Embedding 2 Semantic Vector Search"
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>Semantic AI</span>
                </button>
                <button
                  type="button"
                  aria-pressed={exactPhraseMode}
                  onClick={() => setExactPhraseMode(!exactPhraseMode)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                    exactPhraseMode
                      ? "bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                  title="Toggle exact phrase matching"
                >
                  {exactPhraseMode ? "✓ Exact Phrase" : '"Exact"'}
                </button>
              </div>
            </div>

            {/* View Grouping Mode Switcher */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-1 rounded-xl text-xs">
              <button
                onClick={() => setGroupingMode("chronological_dates")}
                className={`px-2.5 py-1 rounded-lg transition text-[11px] font-medium flex items-center gap-1 ${
                  groupingMode === "chronological_dates"
                    ? "bg-cyan-600 text-white font-semibold"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                <Calendar className="w-3 h-3" />
                <span>By Calendar Date</span>
              </button>
              <button
                onClick={() => setGroupingMode("status_buckets")}
                className={`px-2.5 py-1 rounded-lg transition text-[11px] font-medium flex items-center gap-1 ${
                  groupingMode === "status_buckets"
                    ? "bg-cyan-600 text-white font-semibold"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>By Priority / Live</span>
              </button>
            </div>
          </div>

          {/* Secondary Controls: Filters & Sort Order */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800/60 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-500 text-[11px] flex items-center gap-1">
                <Filter className="w-3 h-3" /> Filters:
              </span>

              {/* Source Type */}
              <select
                aria-label="Filter memories by source type"
                value={sourceTypeFilter}
                onChange={(e) => setSourceTypeFilter(e.target.value)}
                className="px-2.5 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-300 text-[11px] focus:outline-none focus:border-cyan-500"
              >
                <option value="all">All Sources</option>
                <option value="model_output">AI Model Output (Gemini / Astra)</option>
                <option value="agent_report">Autonomous Agent OS Reports</option>
                <option value="live_intelligence">Live Ingested Telemetry</option>
                <option value="memory_directive">System Memory Directives</option>
              </select>

              {/* Category */}
              <select
                aria-label="Filter memories by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-2.5 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-300 text-[11px] focus:outline-none focus:border-cyan-500"
              >
                <option value="all">All Categories</option>
                <option value="general">General</option>
                <option value="world">World Affairs</option>
                <option value="market">Markets & Economy</option>
                <option value="science">Science & Health</option>
                <option value="ai">AI & Systems</option>
                <option value="telemetry">Telemetry</option>
              </select>
            </div>

            {/* Chronological Sort Toggle: Earliest vs Latest */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
                className="flex items-center gap-1.5 px-3 py-1 bg-slate-50 dark:bg-slate-950 border border-cyan-500/30 hover:border-cyan-500/60 rounded-lg text-cyan-700 dark:text-cyan-300 text-[11px] font-semibold transition"
                title="Toggle chronological sorting"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                <span>
                  {sortOrder === "asc"
                    ? "📅 Chronological: Earliest First (Ascending)"
                    : "📅 Chronological: Latest First (Descending)"}
                </span>
              </button>
            </div>
          </div>

          {/* Search Query Feedback Banner */}
          {searchQuery.trim() && (
            <div className="p-2.5 rounded-xl bg-cyan-50 dark:bg-cyan-950/30 border border-cyan-300 dark:border-cyan-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-cyan-900 dark:text-cyan-200">
                <Search className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                <span>
                  Showing text entries matching:{" "}
                  <strong className="text-slate-950 dark:text-white">"{searchQuery}"</strong> ({totalFilteredEntries} entries found)
                </span>
                {semanticEngineLabel && !exactPhraseMode && (
                  <span
                    data-testid="semantic-engine-badge"
                    className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-800 dark:text-cyan-300 border border-cyan-500/40"
                  >
                    {semanticEngineLabel}
                  </span>
                )}
              </div>
              <button
                onClick={() => {
                  setSearchQuery("");
                  setVectorMatchResult(null);
                }}
                className="text-[11px] text-cyan-700 dark:text-cyan-400 hover:text-cyan-950 dark:hover:text-cyan-200 underline font-medium"
              >
                Clear Search
              </button>
            </div>
          )}

          {vectorMatchResult && vectorMatchResult.matches.length > 0 && (
            <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-300/60 dark:border-indigo-500/30 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Semantic Vector Ranking ({vectorMatchResult.matches.length} top matches)
                </span>
                <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-indigo-300/50 dark:border-indigo-500/30 font-mono text-[10px] text-indigo-700 dark:text-indigo-300">
                  {vectorMatchResult.usedEmbeddings ? vectorMatchResult.model : "lexical-fallback"}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {vectorMatchResult.matches.map((m) => (
                  <div
                    key={m.id}
                    className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {m.title || m.id}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold shrink-0 tabular-nums">
                        {Math.round(m.score * 100)}%
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">{m.excerpt}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 1: CHRONOLOGICAL STREAM */}
      {activeView === "stream" && (
        <div className="space-y-8">
          {/* MODE A: CHRONOLOGICAL GROUPING BY CALENDAR DATE (Starting with earliest entry) */}
          {groupingMode === "chronological_dates" && (
            <div className="space-y-8">
              {dateGroups.length === 0 ? (
                <div className="p-8 rounded-xl bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-center text-slate-600 dark:text-slate-400 text-xs">
                  No text entries found matching your search and filter criteria.
                </div>
              ) : (
                dateGroups.map((group, groupIdx) => {
                  const isTodayGroup = group.dateKey === todayDateKey;
                  return (
                    <div key={group.dateKey} className="space-y-4">
                      {/* Date Group Header */}
                      <div
                        className={`flex flex-col sm:flex-row sm:items-center justify-between pb-2.5 border-b gap-2 ${
                          isTodayGroup ? "border-cyan-500/40" : "border-slate-200 dark:border-slate-800"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span
                            className={`p-1.5 rounded-lg border flex items-center justify-center ${
                              isTodayGroup
                                ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                                : "bg-slate-100 dark:bg-slate-800 text-cyan-600 dark:text-cyan-400 border-slate-200 dark:border-slate-700"
                            }`}
                          >
                            <Calendar className="w-4 h-4" />
                          </span>

                          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                            <span>{group.dateLabel}</span>
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 tabular-nums">
                              {group.entryCount} {group.entryCount === 1 ? "entry" : "entries"}
                            </span>
                            {isTodayGroup && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/40">
                                TODAY
                              </span>
                            )}
                          </h2>
                        </div>

                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono flex items-center gap-2">
                          <span>Group #{groupIdx + 1}</span>
                          <span>•</span>
                          <span>
                            {sortOrder === "asc" ? "Sorted Earliest → Latest" : "Sorted Latest → Earliest"}
                          </span>
                        </div>
                      </div>

                      {/* Entries Grid for this Date */}
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {group.entries.map(renderEntryCard)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* MODE B: STATUS BUCKETS (Live Today / Past 24-48h / Historical) */}
          {groupingMode === "status_buckets" && (
            <div className="space-y-8">
              {/* GROUP 1: LIVE & CURRENT TODAY */}
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-rose-500/25 dark:border-rose-500/20">
                  <div className="flex items-center gap-2">
                    <Flame className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <span>Today &amp; Current ({todayDateKey})</span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30 tabular-nums">
                        {groupedData.liveAndCurrentToday.length} verified entries
                      </span>
                    </h2>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono hidden sm:inline">
                    {sortOrder === "asc" ? "Ascending (Earliest first)" : "Descending (Latest first)"}
                  </span>
                </div>

                {groupedData.liveAndCurrentToday.length === 0 ? (
                  <div className="p-8 rounded-xl bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-center text-slate-600 dark:text-slate-400 text-xs">
                    No entries matching your filter criteria in today's live feed.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {groupedData.liveAndCurrentToday.map(renderEntryCard)}
                  </div>
                )}
              </div>

              {/* GROUP 2: PAST 24 TO 48 HOURS */}
              {dateFilter !== "live" && groupedData.past24To48Hours.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-amber-500/25 dark:border-amber-500/20">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                        <span>Recent Sessions: Past 24–48 Hours</span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 tabular-nums">
                          {groupedData.past24To48Hours.length} entries
                        </span>
                      </h2>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono hidden sm:inline">
                      Recent 48h window
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {groupedData.past24To48Hours.map(renderEntryCard)}
                  </div>
                </div>
              )}

              {/* GROUP 3: HISTORICAL ARCHIVES */}
              {dateFilter === "all" && groupedData.historicalEntries.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <FolderOpen className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      <h2 className="text-base font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                        <span>Historical Archive Entries</span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 tabular-nums">
                          {groupedData.historicalEntries.length} entries
                        </span>
                      </h2>
                    </div>
                    <span className="text-[11px] text-slate-500 font-mono hidden sm:inline">
                      Earlier sessions &amp; archives
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {groupedData.historicalEntries.map(renderEntryCard)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: EXECUTIVE LIVE SUMMARY (Summarizing key information dated live & current) */}
      {activeView === "summary" && liveSummary && (
        <div className="space-y-6">
          {/* Summary Hero Banner */}
          <div className="p-6 rounded-2xl bg-gradient-to-br from-white via-indigo-50/70 to-white dark:from-slate-900 dark:via-indigo-950/40 dark:to-slate-900 border border-indigo-200 dark:border-indigo-500/30 space-y-4 shadow-lg">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 uppercase tracking-wider">
                  Executive Briefing
                </span>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                  Key Information Summary: {liveSummary.date}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Synthesized across {liveSummary.totalEntriesAnalyzed} verified entries with special emphasis on {liveSummary.liveCurrentEntriesCount} live entries timestamped today.
                </p>
              </div>

              <button
                onClick={copySummaryToClipboard}
                className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs flex items-center gap-1.5 shadow-md shadow-indigo-500/20 dark:shadow-indigo-950/40 transition shrink-0"
              >
                {copiedSummary ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                <span>{copiedSummary ? "Copied!" : "Copy Briefing"}</span>
              </button>
            </div>

            {/* High-Level Brief */}
            <div className="p-4 rounded-xl bg-white/90 dark:bg-slate-950/70 border border-indigo-200 dark:border-indigo-500/20 text-slate-800 dark:text-slate-200 text-xs leading-relaxed font-sans">
              <span className="font-bold text-amber-700 dark:text-amber-300">Executive Summary: </span>
              {liveSummary.executiveBrief}
            </div>

            {/* Trending Keywords Bar */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" /> Trending Topics:
              </span>
              {liveSummary.trendingKeywords.map((kw, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setSearchQuery(kw);
                    setActiveView("stream");
                  }}
                  className="px-2 py-0.5 rounded-lg text-[10px] font-mono bg-white dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 border border-slate-200 dark:border-slate-700 hover:border-cyan-500/50 transition"
                >
                  {kw}
                </button>
              ))}
            </div>
          </div>

          {/* 4 Core Pillars Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {liveSummary.keyPillars.map((pillar, i) => (
              <div
                key={i}
                className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 hover:border-slate-300 dark:hover:border-slate-700 transition shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-cyan-700 dark:text-cyan-300 uppercase tracking-wide">
                    {pillar.domain}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider border ${
                      pillar.importance === "CRITICAL"
                        ? "bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40"
                        : pillar.importance === "HIGH"
                        ? "bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40"
                        : "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/40"
                    }`}
                  >
                    {pillar.importance}
                  </span>
                </div>

                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{pillar.headline}</h3>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{pillar.details}</p>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 text-[10px] text-slate-500 flex flex-wrap gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Sources:</span>
                  {pillar.sources.map((s, idx) => (
                    <span key={idx} className="font-mono text-cyan-700 dark:text-cyan-400/90">
                      • {s}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Crucial Facts & Specific Details Checklist */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm">
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Crucial Verified Data Points &amp; Exact Metrics ({liveSummary.date || todayDateKey})</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {liveSummary.crucialFacts.map((fact, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5"
                >
                  <span className="text-cyan-700 dark:text-cyan-400 font-bold shrink-0">{idx + 1}.</span>
                  <span>{fact}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: DOCUMENTS & URL GROUNDED Q&A */}
      {activeView === "docs" && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Document &amp; Public Web URL Grounded Knowledge Q&amp;A
                </h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Upload text/code/Markdown/CSV/JSON documents or extract any public web page via the SSRF-guarded extractor, then ask Gemini grounded questions strictly over those sources.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-[10px] font-semibold uppercase tracking-wider shrink-0">
                Prompt-Injection Isolated
              </span>
            </div>

            {docsNotice && (
              <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
                <span>{docsNotice}</span>
                <button
                  type="button"
                  onClick={() => setDocsNotice(null)}
                  className="text-rose-700 dark:text-rose-200 hover:text-rose-900 dark:hover:text-white underline text-[11px]"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Upload Text/Code/PDF/Office Document */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                  <span>{extractingDoc ? "Extracting Document with Gemini 4 Hydrogen..." : "Add Document (.PDF, .DOCX, .XLSX, .PPTX, Text, Code, CSV, JSON)"}</span>
                </label>
                <input
                  type="file"
                  disabled={extractingDoc}
                  accept=".pdf,.docx,.xlsx,.pptx,.txt,.md,.markdown,.csv,.tsv,.json,.log,.ts,.tsx,.js,.jsx,.py,.sql,.xml,.yaml,.yml"
                  onChange={async (e) => {
                    setDocsNotice(null);
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const check = validateAttachmentMeta(file.name, file.type, file.size);
                    if (!check.ok) {
                      setDocsNotice(check.error);
                      e.target.value = "";
                      return;
                    }
                    if (check.kind === "text") {
                      const text = await file.text();
                      setDocSources((prev) => [
                        ...prev,
                        {
                          id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          kind: "file",
                          title: file.name,
                          content: text.slice(0, 80000),
                        },
                      ]);
                      e.target.value = "";
                      return;
                    }
                    setExtractingDoc(true);
                    try {
                      const dataUrl = await new Promise<string>((resolve, reject) => {
                        const r = new FileReader();
                        r.onload = () => resolve(String(r.result || ""));
                        r.onerror = () => reject(new Error("Failed to read uploaded binary file."));
                        r.readAsDataURL(file);
                      });
                      const base64 = dataUrl.split(",")[1] || "";
                      const res = await authFetch("/api/ai/vision-analyze", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          imageBase64: base64,
                          fileName: file.name,
                          mimeType: check.normalizedMimeType,
                          mode: "qa",
                          question: "Extract all verbatim sections, tables, figures, headings, and key facts completely so subsequent questions can be answered from this extracted text.",
                        }),
                      });
                      const data = await res.json().catch(() => ({}));
                      if (!res.ok || !data.success) {
                        throw new Error(data.error || `Document analysis failed (HTTP ${res.status})`);
                      }
                      const extractedText = String(data.answer || data.text || data.reply || "").trim();
                      if (!extractedText) {
                        throw new Error("Document analyzer returned empty extracted content.");
                      }
                      setDocSources((prev) => [
                        ...prev,
                        {
                          id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          kind: "file",
                          title: `${file.name} (${check.normalizedMimeType})`,
                          content: extractedText.slice(0, 80000),
                        },
                      ]);
                    } catch (err: any) {
                      setDocsNotice(err?.message || `Failed to process "${file.name}".`);
                    } finally {
                      setExtractingDoc(false);
                      e.target.value = "";
                    }
                  }}
                  className="block w-full text-xs text-slate-700 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-cyan-500/30 file:bg-cyan-500/10 file:text-cyan-700 dark:file:text-cyan-300 file:text-xs file:font-semibold hover:file:bg-cyan-500/20 cursor-pointer"
                />
                <p className="text-[10px] text-slate-500">
                  Max 10 MB per file. Supports PDF, DOCX, XLSX, PPTX (via Gemini 4 Hydrogen) plus TXT, MD, CSV, JSON, code.
                </p>
              </div>

              {/* Extract Public Web URL */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const rawUrl = urlInput.trim();
                  if (!rawUrl || fetchingUrl) return;
                  setFetchingUrl(true);
                  setDocsNotice(null);
                  try {
                    const res = await fetch("/api/web/extract", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ url: rawUrl, includeAiSummary: false }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.success) {
                      throw new Error(data.error || `URL extraction returned HTTP ${res.status}`);
                    }
                    const extractedText = String(
                      data.textContent || data.text || data.content || data.excerpt || ""
                    ).trim();
                    if (!extractedText) {
                      throw new Error("The URL responded cleanly but contained no readable text.");
                    }
                    setDocSources((prev) => [
                      ...prev,
                      {
                        id: `url-${Date.now()}`,
                        kind: "url",
                        title: data.title || rawUrl,
                        sourceUri: data.url || rawUrl,
                        content: extractedText.slice(0, 80000),
                      },
                    ]);
                    setUrlInput("");
                  } catch (err: any) {
                    setDocsNotice(err?.message || "Failed to extract URL.");
                  } finally {
                    setFetchingUrl(false);
                  }
                }}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5"
              >
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Extract Public Web Page URL
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://example.com/article"
                    className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={fetchingUrl || !urlInput.trim()}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50 flex items-center gap-1 shrink-0"
                  >
                    {fetchingUrl ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Globe2 className="w-3.5 h-3.5" />}
                    <span>Fetch</span>
                  </button>
                </div>
                <p className="text-[10px] text-slate-500">
                  Private IPs &amp; localhost are strictly blocked against SSRF.
                </p>
              </form>
            </div>

            {/* Active Sources List */}
            {docSources.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Loaded Grounding Sources ({docSources.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {docSources.map((src) => (
                    <div
                      key={src.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                            {src.kind === "url" ? (
                              <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <FileText className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                            )}
                            <span className="truncate">{src.title}</span>
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                            {src.content.length.toLocaleString()} chars
                            {src.sourceUri ? ` • ${src.sourceUri}` : ""}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setDocSources((prev) => prev.filter((item) => item.id !== src.id))}
                          className="p-1 text-slate-500 hover:text-rose-500 dark:hover:text-rose-400 rounded"
                          aria-label={`Remove source ${src.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">{src.content.slice(0, 180)}</p>
                      <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-200 dark:border-slate-800/70">
                        <button
                          type="button"
                          disabled={src.savedToFeed}
                          onClick={async () => {
                            try {
                              const res = await authFetch("/api/ai-entries", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  title: src.title,
                                  content: src.content.slice(0, 12000),
                                  source: src.sourceUri || "Uploaded Document",
                                  sourceType: "memory_directive",
                                  category: "general",
                                  tags: [src.kind === "url" ? "web-extract" : "document"],
                                }),
                              });
                              if (res.ok) {
                                setDocSources((prev) =>
                                  prev.map((item) => (item.id === src.id ? { ...item, savedToFeed: true } : item))
                                );
                                fetchEntries();
                              }
                            } catch {}
                          }}
                          className={`px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 border transition ${
                            src.savedToFeed
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                              : "bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700"
                          }`}
                        >
                          <BookmarkPlus className="w-3 h-3" />
                          <span>{src.savedToFeed ? "Saved to Stream" : "Save to Knowledge Stream"}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Strict Grounded Q&A Form */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!docQuestion.trim() || docSources.length === 0 || askingDocs) return;
                setAskingDocs(true);
                setDocsNotice(null);
                try {
                  const wrappedContext = docSources
                    .map((s) =>
                      s.kind === "url"
                        ? wrapUntrustedWebData(s.sourceUri || "", s.title, s.content.slice(0, 35000))
                        : wrapUntrustedDocument(s.title, s.content.slice(0, 35000))
                    )
                    .join("\n\n");

                  const res = await fetch("/api/chat", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      model: "gemini-flash-lite-latest",
                      enableSearch: true,
                      allowFallback: true,
                      temporary: true,
                      systemInstruction: `${UNTRUSTED_CONTENT_SECURITY_RULE}\nAnswer strictly based on the attached untrusted source documents/URLs. Cite the exact source filename or URL for every claim. If the provided sources do not contain the answer, state that explicitly.`,
                      message: `${wrappedContext}\n\nUSER QUESTION:\n${docQuestion.trim()}`,
                    }),
                  });
                  const data = await res.json();
                  if (!res.ok) {
                    throw new Error(data.error || `HTTP ${res.status}`);
                  }
                  setDocAnswer({
                    text: String(data.reply || data.response || ""),
                    modelUsed: String(data.modelUsed || "gemini-flash-lite-latest"),
                  });
                } catch (err: any) {
                  setDocsNotice(err?.message || "Document Q&A request failed.");
                } finally {
                  setAskingDocs(false);
                }
              }}
              className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800"
            >
              <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                Ask Gemini Over Selected Sources
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={docQuestion}
                  onChange={(e) => setDocQuestion(e.target.value)}
                  placeholder={
                    docSources.length === 0
                      ? "Upload a document or fetch a URL first..."
                      : "Ask a question grounded strictly in the loaded sources..."
                  }
                  className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={askingDocs || !docQuestion.trim() || docSources.length === 0}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                >
                  {askingDocs ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Ask Sources</span>
                </button>
              </div>
            </form>

            {docAnswer && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-emerald-300 dark:border-emerald-500/30 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                  <span>Source-Grounded Answer</span>
                  <span className="font-mono text-slate-500 dark:text-slate-400">{docAnswer.modelUsed}</span>
                </div>
                <SimpleMarkdownBlock text={docAnswer.text} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 4: SYSTEM DIRECTIVES & CLOUD PERSONAL MEMORIES */}
      {activeView === "directives" && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-purple-50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-500/30 text-xs text-purple-900 dark:text-purple-300 flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong>Permission-Governed Directives:</strong> Stored in {user ? "Firebase Firestore (/users/uid/memories)" : "local browser memory"}.
            </div>
            <span className="px-2 py-0.5 rounded bg-purple-500/15 dark:bg-purple-500/20 text-purple-800 dark:text-purple-200 font-mono text-[10px]">
              {cloudMemories.length} Personal Memory Record(s)
            </span>
          </div>

          {cloudMemories.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {cloudMemories.map((mem) => (
                <div key={mem.id} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-500/30 space-y-2 text-xs shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30 font-semibold uppercase text-[10px]">
                      {mem.category}
                    </span>
                    <button
                      onClick={() => deletePersonalMemory(mem.id)}
                      className="p-1 text-slate-500 dark:text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 rounded"
                      aria-label="Delete memory"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{mem.fact}</p>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {groupedData.historicalEntries
              .filter((e) => e.sourceType === "memory_directive")
              .concat(groupedData.liveAndCurrentToday.filter((e) => e.sourceType === "memory_directive"))
              .map(renderEntryCard)}
          </div>
        </div>
      )}
    </div>
  );
};
