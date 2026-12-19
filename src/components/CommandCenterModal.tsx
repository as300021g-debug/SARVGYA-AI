import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Terminal,
  Search,
  Sparkles,
  ArrowRight,
  Play,
  CheckCircle2,
  AlertCircle,
  X,
  Code2,
  RefreshCw,
  Globe,
  MessageSquare,
  StickyNote,
  Brain,
  ExternalLink,
  BookOpen,
  HardDrive,
} from "lucide-react";
import { ActiveTab, ConversationSession } from "../types";
import { GOOGLE_ECOSYSTEM_REGISTRY } from "../data/googleEcosystemRegistry";
import { useFirebase } from "../lib/FirebaseContext";
import { authFetch } from "../lib/authFetch";
import { listDriveFiles, type DriveFileItem } from "../lib/workspaceApi";

interface CommandCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateTab: (tab: ActiveTab, payload?: string, chatId?: string) => void;
}

interface DispatchResult {
  targetTab: ActiveTab;
  actionTitle: string;
  description: string;
  requiresApproval: boolean;
  approvalSummary: string;
  autoFillPayload: string;
}

interface MemorySearchItem {
  id: string;
  title: string;
  content: string;
  category?: string;
}

export const CommandCenterModal: React.FC<CommandCenterModalProps> = ({
  isOpen,
  onClose,
  onNavigateTab,
}) => {
  const { notes, accessToken } = useFirebase();
  const [query, setQuery] = useState("");
  const [dispatchResult, setDispatchResult] = useState<DispatchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [codeMode, setCodeMode] = useState(false);
  const [codeSnippet, setCodeSnippet] = useState(
    "def fibonacci(n):\n    a, b = 0, 1\n    for _ in range(n):\n        yield a\n        a, b = b, a + b\n\nprint(list(fibonacci(10)))"
  );
  const [codeOutput, setCodeOutput] = useState<string | null>(null);
  const [executingCode, setExecutingCode] = useState(false);
  const [savedChats, setSavedChats] = useState<ConversationSession[]>([]);
  const [aiMemories, setAiMemories] = useState<MemorySearchItem[]>([]);
  const [savedResearch, setSavedResearch] = useState<Array<{ id: string; title: string; mode?: string }>>([]);
  const [studentCards, setStudentCards] = useState<Array<{ id: string; front: string; subject?: string }>>([]);
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveSearching, setDriveSearching] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      try {
        const raw = localStorage.getItem("sarvagya_chat_sessions_v3");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setSavedChats(parsed);
        }
      } catch {}
      try {
        const resRaw = localStorage.getItem("sarvagya_live_web_research_sessions_v2");
        if (resRaw) {
          const parsed = JSON.parse(resRaw);
          if (Array.isArray(parsed)) setSavedResearch(parsed);
        }
      } catch {}
      try {
        const cardsRaw = localStorage.getItem("sarvagya_student_flashcards_v1");
        if (cardsRaw) {
          const parsed = JSON.parse(cardsRaw);
          if (Array.isArray(parsed)) setStudentCards(parsed);
        }
      } catch {}
      authFetch("/api/ai-entries")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.entries)) {
            setAiMemories(d.entries.slice(0, 40));
          }
        })
        .catch(() => {});
    } else {
      setQuery("");
      setDispatchResult(null);
      setCodeMode(false);
      setCodeOutput(null);
      setDriveFiles([]);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  // Live debounced Google Drive search when user has authorized OAuth token
  useEffect(() => {
    const q = query.trim();
    if (!isOpen || !accessToken || q.length < 2) {
      setDriveFiles([]);
      setDriveSearching(false);
      return;
    }
    let cancelled = false;
    setDriveSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const files = await listDriveFiles(accessToken, q);
        if (!cancelled) setDriveFiles(Array.isArray(files) ? files.slice(0, 4) : []);
      } catch {
        if (!cancelled) setDriveFiles([]);
      } finally {
        if (!cancelled) setDriveSearching(false);
      }
    }, 320);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, accessToken, query]);

  // Multi-source instant search across Google Ecosystem, Saved Chats, Keep Notes, Research, Student Hub, Memories & Drive
  const searchMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;

    const services = GOOGLE_ECOSYSTEM_REGISTRY.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q)
    ).slice(0, 5);

    const chats = savedChats
      .filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.messages?.some((m) => m.content.toLowerCase().includes(q))
      )
      .slice(0, 4);

    const keepNotes = notes
      .filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          (n.content || "").toLowerCase().includes(q)
      )
      .slice(0, 4);

    const memories = aiMemories
      .filter(
        (m) =>
          (m.title || "").toLowerCase().includes(q) ||
          (m.content || "").toLowerCase().includes(q)
      )
      .slice(0, 3);

    const research = savedResearch
      .filter((r) => (r.title || "").toLowerCase().includes(q))
      .slice(0, 3);

    const studyItems = studentCards
      .filter(
        (c) =>
          (c.front || "").toLowerCase().includes(q) ||
          (c.subject || "").toLowerCase().includes(q)
      )
      .slice(0, 3);

    return { services, chats, keepNotes, memories, research, studyItems };
  }, [query, savedChats, notes, aiMemories, savedResearch, studentCards]);

  const handleDispatch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!query.trim() || loading) return;

    setLoading(true);
    setDispatchResult(null);

    try {
      const res = await fetch("/api/command/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: query.trim() }),
      });
      const data = await res.json();
      if (data.dispatch) {
        setDispatchResult(data.dispatch);
      }
    } catch (err) {
      console.error("Dispatch fault:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleExecuteCode = async () => {
    if (!codeSnippet.trim() || executingCode) return;
    setExecutingCode(true);
    setCodeOutput(null);

    try {
      const res = await authFetch("/api/code/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: codeSnippet, language: "python" }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setCodeOutput("Authentication required: Sign in with Google to execute server-side Python code.");
      } else if (data.success) {
        setCodeOutput(data.output || data.text || "Execution finished with 0 errors.");
      } else {
        setCodeOutput(`Execution Error: ${data.error || `HTTP ${res.status}`}`);
      }
    } catch (err: any) {
      setCodeOutput(`Execution Network Fault: ${err.message}`);
    } finally {
      setExecutingCode(false);
    }
  };

  const executeAction = () => {
    if (!dispatchResult) return;
    onNavigateTab(dispatchResult.targetTab, dispatchResult.autoFillPayload);
    onClose();
  };

  const quickPresets = [
    { label: "Global Web Search: Search live news, docs & arXiv papers", tab: "web-search" as ActiveTab },
    { label: `Google Ecosystem: Browse ${GOOGLE_ECOSYSTEM_REGISTRY.length} Google & Alphabet apps`, tab: "ecosystem" as ActiveTab },
    { label: "Google Workspace: Open Gmail, Drive, Docs, Sheets & Calendar", tab: "workspace" as ActiveTab },
    { label: "YouTube & Photos: Research videos & inspect photos with Vision", tab: "media-hub" as ActiveTab },
    { label: "Cloud & PageSpeed: Audit site speed & inspect Firebase status", tab: "cloud-dev" as ActiveTab },
    { label: "Vision Lab: Detect 2D bounding boxes & OCR to JSON", tab: "vision-lab" as ActiveTab },
    { label: "Software Studio: Engineer full-stack web apps & Python tools", tab: "software-studio" as ActiveTab },
    { label: "JSON & Prompt Studio: Extract schema JSON & optimize prompts", tab: "structured-studio" as ActiveTab },
    { label: "Google Keep: Open synced notes & checklists", tab: "keep" as ActiveTab },
    { label: "Security & Privacy: Inspect API keys, scopes & backup data", tab: "security" as ActiveTab },
  ];

  if (!isOpen) return null;

  const hasAnyMatches =
    (searchMatches &&
      (searchMatches.services.length > 0 ||
        searchMatches.chats.length > 0 ||
        searchMatches.keepNotes.length > 0 ||
        searchMatches.memories.length > 0 ||
        searchMatches.research.length > 0 ||
        searchMatches.studyItems.length > 0)) ||
    driveFiles.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-14 sm:pt-20 px-4 bg-black/70 backdrop-blur-md transition-all"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header / Mode Switcher */}
        <div className="p-3 bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs shrink-0">
          <div className="flex items-center gap-2 text-cyan-600 dark:text-cyan-400 font-semibold min-w-0">
            <span className="p-1 rounded bg-cyan-500/10 border border-cyan-500/20 shrink-0">
              <Terminal className="w-4 h-4" />
            </span>
            <span className="truncate">SARVAGYA Universal Search &amp; Command Router</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCodeMode(!codeMode)}
              className={`px-2.5 py-1 rounded text-[11px] font-medium border transition ${
                codeMode
                  ? "bg-indigo-600/20 dark:bg-indigo-600/30 text-indigo-700 dark:text-indigo-300 border-indigo-500/40"
                  : "bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Code2 className="w-3.5 h-3.5 inline mr-1" />
              {codeMode ? "Command Search" : "Code Runner"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close command center"
              className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Developer Real Code Runner View */}
        {codeMode ? (
          <div className="p-4 space-y-3 overflow-y-auto">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span className="font-mono text-indigo-600 dark:text-indigo-300">Live Python 3 Compute Engine</span>
              <span className="text-[10px] text-slate-500">Server-Side Host Sandbox</span>
            </div>

            <textarea
              rows={6}
              value={codeSnippet}
              onChange={(e) => setCodeSnippet(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-emerald-700 dark:text-emerald-300 border border-slate-300 dark:border-slate-800 rounded-xl focus:outline-none focus:border-indigo-500"
            />

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={handleExecuteCode}
                disabled={executingCode}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-indigo-600 hover:from-emerald-500 hover:to-indigo-500 text-white font-medium text-xs flex items-center gap-2 disabled:opacity-50"
              >
                {executingCode ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Running...
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    Run Python 3 Code
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setCodeMode(false)}
                className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              >
                Back to Universal Search
              </button>
            </div>

            {codeOutput && (
              <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap max-h-48 overflow-y-auto">
                <div className="text-[10px] uppercase text-slate-500 mb-1">Standard Output:</div>
                {codeOutput}
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 space-y-4 overflow-y-auto">
            <form onSubmit={handleDispatch} className="relative">
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Google apps, Keep notes, chats, memories—or ask Gemini to route a task..."
                className="w-full pl-10 pr-28 py-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-cyan-500 shadow-inner"
              />
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />

              <button
                type="submit"
                disabled={loading || !query.trim()}
                className="absolute right-2 top-2 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium text-xs flex items-center gap-1.5 disabled:opacity-50"
              >
                {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Plan &amp; Route
              </button>
            </form>

            {/* Instant Multi-Source Results */}
            {query.trim() && !dispatchResult && (
              <div className="space-y-3">
                {searchMatches && searchMatches.services.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400" />
                      <span>Google &amp; Alphabet Ecosystem</span>
                    </div>
                    <div className="space-y-1">
                      {searchMatches.services.map((svc) => (
                        <div
                          key={svc.id}
                          onClick={() => {
                            onNavigateTab(svc.internalTab || "ecosystem");
                            onClose();
                          }}
                          className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/40 cursor-pointer flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{svc.name}</span>
                            <span className="text-slate-500 dark:text-slate-400 ml-2 text-[11px]">{svc.category}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <a
                              href={svc.officialUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="p-1 text-slate-500 dark:text-slate-400 hover:text-cyan-600 dark:hover:text-cyan-400"
                              aria-label={`Open ${svc.name}`}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {searchMatches && searchMatches.chats.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                      <span>Conversations</span>
                    </div>
                    <div className="space-y-1">
                      {searchMatches.chats.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            onNavigateTab("chat", undefined, c.id);
                            onClose();
                          }}
                          className="w-full text-left p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between"
                        >
                          <span className="text-slate-800 dark:text-slate-200 font-medium truncate">{c.title}</span>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0 ml-2">
                            {c.messages?.length || 0} msgs
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {searchMatches && searchMatches.keepNotes.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <StickyNote className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                      <span>Google Keep Notes</span>
                    </div>
                    <div className="space-y-1">
                      {searchMatches.keepNotes.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            onNavigateTab("keep");
                            onClose();
                          }}
                          className="w-full text-left p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between"
                        >
                          <span className="text-slate-800 dark:text-slate-200 font-medium truncate">{n.title || "Untitled Note"}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {searchMatches && searchMatches.memories.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Brain className="w-3.5 h-3.5 text-purple-500 dark:text-purple-400" />
                      <span>AI Memory Records</span>
                    </div>
                    <div className="space-y-1">
                      {searchMatches.memories.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            onNavigateTab("memory");
                            onClose();
                          }}
                          className="w-full text-left p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between"
                        >
                          <span className="text-slate-800 dark:text-slate-200 font-medium truncate">{m.title}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {searchMatches && searchMatches.research.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                      <span>Saved Web Research</span>
                    </div>
                    <div className="space-y-1">
                      {searchMatches.research.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            onNavigateTab("web-search", r.title);
                            onClose();
                          }}
                          className="w-full text-left p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between"
                        >
                          <span className="text-slate-800 dark:text-slate-200 font-medium truncate">{r.title}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {searchMatches && searchMatches.studyItems.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                      <span>Student Study Deck</span>
                    </div>
                    <div className="space-y-1">
                      {searchMatches.studyItems.map((card) => (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => {
                            onNavigateTab("student");
                            onClose();
                          }}
                          className="w-full text-left p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between"
                        >
                          <span className="text-slate-800 dark:text-slate-200 font-medium truncate">{card.front}</span>
                          <span className="text-[10px] font-mono text-slate-500 ml-2 shrink-0">{card.subject || "Study"}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {(driveFiles.length > 0 || driveSearching) && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
                      <span>Authorized Google Drive {driveSearching ? "(Searching...)" : ""}</span>
                    </div>
                    <div className="space-y-1">
                      {driveFiles.map((f) => (
                        <div
                          key={f.id}
                          onClick={() => {
                            onNavigateTab("workspace");
                            onClose();
                          }}
                          className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between cursor-pointer"
                        >
                          <span className="text-slate-800 dark:text-slate-200 font-medium truncate">{f.name}</span>
                          {f.webViewLink && (
                            <a
                              href={f.webViewLink}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="p-1 text-slate-500 hover:text-cyan-500 shrink-0"
                              aria-label={`Open ${f.name}`}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                  {!hasAnyMatches && (
                    <span className="text-slate-500">No local keyword match—search the live web or ask Gemini directly.</span>
                  )}
                  <div className="ml-auto flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onNavigateTab("web-search", query.trim());
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500/15 dark:bg-cyan-600/20 hover:bg-cyan-500/25 dark:hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-700 dark:text-cyan-200 font-medium flex items-center gap-1.5"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Search Public Web</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigateTab("chat", query.trim());
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-cyan-700 dark:text-cyan-300 border border-slate-300 dark:border-transparent font-medium flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Ask Gemini: &ldquo;{query.trim().slice(0, 24)}&rdquo;</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Quick Action Presets (when query empty) */}
            {!query.trim() && !dispatchResult && (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Quick Destinations
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {quickPresets.map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        onNavigateTab(preset.tab);
                        onClose();
                      }}
                      className="text-left p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition flex items-center justify-between group"
                    >
                      <span className="truncate">{preset.label}</span>
                      <ArrowRight className="w-3 h-3 text-slate-400 dark:text-slate-500 group-hover:text-cyan-600 dark:group-hover:text-cyan-400 transition shrink-0 ml-1" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Dispatch Result Card */}
            {dispatchResult && (
              <div className="p-4 rounded-xl bg-gradient-to-br from-cyan-500/10 to-indigo-500/10 dark:from-cyan-950/30 dark:to-indigo-950/30 border border-cyan-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-cyan-700 dark:text-cyan-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
                    Target Module: {dispatchResult.targetTab.toUpperCase()}
                  </span>
                  <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-800 dark:text-cyan-200 border border-cyan-500/40">
                    {dispatchResult.actionTitle}
                  </span>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{dispatchResult.description}</p>

                {dispatchResult.requiresApproval && (
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                    <span>{dispatchResult.approvalSummary || "Requires user confirmation before applying changes."}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDispatchResult(null)}
                    className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs"
                  >
                    Adjust
                  </button>
                  <button
                    type="button"
                    onClick={executeAction}
                    className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md"
                  >
                    Execute in {dispatchResult.targetTab.toUpperCase()}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer shortcuts hint */}
        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800/80 text-[11px] text-slate-500 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <span><kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 font-mono text-[10px]">Esc</kbd> Close</span>
            <span><kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 font-mono text-[10px]">Enter</kbd> AI Plan &amp; Route</span>
          </div>
          <span className="text-[10px] text-slate-500">Ecosystem · Chats · Keep · Research · Study · Drive</span>
        </div>
      </div>
    </div>
  );
};
