import React, { useState, useMemo } from "react";
import {
  StickyNote,
  Plus,
  Pin,
  Trash2,
  Palette,
  CheckSquare,
  Square,
  Search,
  Sparkles,
  Cloud,
  CloudCheck,
  RefreshCw,
  Copy,
  Check,
  LogIn,
  LogOut,
  Tag,
  Layers,
  Globe,
  ExternalLink,
  AlertCircle,
  Edit3,
  X,
} from "lucide-react";
import { useFirebase } from "../lib/FirebaseContext";
import { KeepNote, ActiveTab } from "../types";
import { KEEP_COLOR_PALETTE, normalizeKeepColor, getKeepColorStyle } from "../lib/keepUtils";

// Official Google Keep Color Palette
export const KEEP_COLORS = KEEP_COLOR_PALETTE;

export const ALPHABET_ECOSYSTEM = [
  {
    category: "1. Search, Discovery & Reference",
    items: [
      { name: "Google Search", desc: "Core web search engine including Images, Videos, Shopping & Google News", url: "https://www.google.com" },
      { name: "Google Lens", desc: "Visual AI search identifying objects, text, formulas & landmarks via camera/screen", url: "https://lens.google" },
      { name: "Google Scholar", desc: "Search engine for academic literature and peer-reviewed journals", url: "https://scholar.google.com" },
      { name: "Google Books & Patents", desc: "Large-scale digital book archive and worldwide patent search database", url: "https://books.google.com" },
      { name: "Google Dataset Search", desc: "Specialized search engine discovering public research data repositories", url: "https://datasetsearch.research.google.com" },
      { name: "Google Finance", desc: "Real-time stock markets, equities, earnings & macroeconomic intelligence", url: "https://www.google.com/finance" },
      { name: "Google Arts & Culture", desc: "High-resolution artworks and cultural artifacts from global museums", url: "https://artsandculture.google.com" },
      { name: "Google Alerts & Trends", desc: "Web monitoring notification tools and real-time search popularity analytics", url: "https://trends.google.com" },
    ],
  },
  {
    category: "2. Artificial Intelligence & Research",
    items: [
      { name: "Gemini (Live, Canvas & Code Assist)", desc: "Google's flagship generative AI assistant, Gemini Live, Canvas & Code Assist", url: "https://gemini.google.com" },
      { name: "Google DeepMind", desc: "Primary AI research division (DeepMind + Google Brain) building Gemini & AlphaFold", url: "https://deepmind.google" },
      { name: "NotebookLM (Gemini Notebook)", desc: "Personalized AI-powered research assistant and source-grounded document notebook", url: "https://notebooklm.google" },
      { name: "Google Labs & Flow", desc: "Experimental platform for early-stage AI features including Flow for AI filmmaking", url: "https://labs.google" },
      { name: "Kaggle", desc: "World's largest data science and machine learning competition platform", url: "https://www.kaggle.com" },
    ],
  },
  {
    category: "3. Productivity, Workspace & Communication",
    items: [
      { name: "Google Keep", desc: "Note-taking, checklists, labels & real-time cross-device sync", url: "https://keep.google.com" },
      { name: "Gmail & Google Calendar", desc: "Core email and scheduling applications for personal & enterprise accounts", url: "https://mail.google.com" },
      { name: "Google Drive", desc: "Cloud file storage and synchronization tightly integrated with Workspace", url: "https://drive.google.com" },
      { name: "Docs, Sheets & Slides", desc: "Collaborative word processor, spreadsheet editor & presentation studio", url: "https://docs.google.com" },
      { name: "Forms, Drawings, Sites & Google Vids", desc: "Surveys, vector diagramming, web publishing & AI video creation", url: "https://workspace.google.com" },
      { name: "Google Meet, Chat & Voice", desc: "Video conferencing, team messaging & VoIP telecommunications", url: "https://meet.google.com" },
      { name: "Classroom, Photomath, Socratic, Blogger & Fonts", desc: "Education suites, step-by-step math solvers, publishing & open typography", url: "https://classroom.google.com" },
      { name: "Contacts, Photos, Translate, Gboard & Authenticator", desc: "Essential cloud utilities for contacts, media backups, 2FA & translation", url: "https://translate.google.com" },
    ],
  },
  {
    category: "4. Media, Video & Entertainment",
    items: [
      { name: "YouTube", desc: "Global video-sharing platform powering creators and live broadcasts", url: "https://www.youtube.com" },
      { name: "YouTube Music, TV, Kids & Shorts", desc: "Streaming audio, live cloud TV, family-safe viewing & short-form video", url: "https://music.youtube.com" },
      { name: "Google Play & Google TV", desc: "Digital storefront for Android apps, games, Play Books, movies & shows", url: "https://play.google.com" },
    ],
  },
  {
    category: "5. Maps, Navigation & Travel",
    items: [
      { name: "Google Maps & Google Earth", desc: "Global mapping, satellite imagery, 3D terrain, Street View & local discovery", url: "https://maps.google.com" },
      { name: "Waze", desc: "Community-driven GPS navigation providing real-time traffic & hazard alerts", url: "https://www.waze.com" },
      { name: "Google Travel & Flights", desc: "Search and itinerary-planning tools for airfare, hotels & vacation routes", url: "https://www.google.com/travel/flights" },
    ],
  },
  {
    category: "6. Operating Systems, Browsers & Platforms",
    items: [
      { name: "Android (Auto, TV & Wear OS)", desc: "Mobile OS extending across vehicles, televisions and smartwatches", url: "https://www.android.com" },
      { name: "Google Chrome & Chromium", desc: "Flagship web browser and open-source V8/Blink browser engine", url: "https://www.google.com/chrome" },
      { name: "ChromeOS & Fuchsia", desc: "Cloud-first OS for Chromebooks and modular capability OS for smart hardware", url: "https://chromeos.google" },
      { name: "Google Pay & Google Wallet", desc: "Digital wallet, passes & contactless NFC payment platforms", url: "https://wallet.google" },
      { name: "Google Fi Wireless & Google Fiber", desc: "Mobile virtual network cellular service and multi-gigabit fiber broadband", url: "https://fi.google.com" },
    ],
  },
  {
    category: "7. Hardware & Consumer Devices",
    items: [
      { name: "Google Pixel", desc: "First-party Pixel smartphones, Pixel Watch, Pixel Tablet & Pixel Buds", url: "https://store.google.com" },
      { name: "Google Nest", desc: "Smart home speakers, Hub displays, thermostats, cameras, doorbells & Wi-Fi", url: "https://home.google.com" },
      { name: "Fitbit", desc: "Wearable fitness trackers, smartwatches & health insights platform", url: "https://www.fitbit.com" },
      { name: "Chromecast & Titan Security", desc: "Media casting hardware and Titan M2 hardware root-of-trust chips", url: "https://support.google.com/chromecast" },
    ],
  },
  {
    category: "8. Advertising, Marketing & Analytics",
    items: [
      { name: "Google Ads & Local Service Ads", desc: "Pay-per-click search, display, YouTube & local lead-generation ads", url: "https://ads.google.com" },
      { name: "Google AdSense & AdMob", desc: "Monetization networks for website publishers and mobile app developers", url: "https://adsense.google.com" },
      { name: "Google Marketing Platform & Ad Manager", desc: "Enterprise ad-buying, attribution & publisher ad-serving suites", url: "https://marketingplatform.google.com" },
      { name: "Google Analytics, Tag Manager & Search Console", desc: "Traffic telemetry, container tag management & Search indexing tools", url: "https://analytics.google.com" },
      { name: "Google Business Profile & Pointy", desc: "Online business listings and live brick-and-mortar retail inventory sync", url: "https://www.google.com/business" },
    ],
  },
  {
    category: "9. Cloud, Developer Tools & Cybersecurity",
    items: [
      { name: "Google Cloud Platform (GCP)", desc: "Compute Engine, Cloud Storage, Cloud Run, Cloud SQL & Kubernetes Engine", url: "https://cloud.google.com" },
      { name: "BigQuery, Looker, Alooma & AppSheet", desc: "Petabyte-scale BI analytics, data pipelines & no-code app creation", url: "https://cloud.google.com/bigquery" },
      { name: "Go, Dart, Flutter, Firebase, TensorFlow, Angular & Bazel", desc: "Premier programming languages, mobile/web frameworks, ML & build systems", url: "https://firebase.google.com" },
      { name: "Mandiant, Wiz, VirusTotal, reCAPTCHA & Safe Browsing", desc: "Threat intelligence, cloud security posture, malware inspection & anti-abuse", url: "https://www.virustotal.com" },
    ],
  },
  {
    category: "10. Alphabet Subsidiaries & Other Bets",
    items: [
      { name: "Waymo", desc: "Autonomous driving technology and commercial robotaxi ride-hailing service", url: "https://waymo.com" },
      { name: "Wing", desc: "Autonomous commercial drone delivery network", url: "https://wing.com" },
      { name: "Verily & Calico", desc: "Precision healthcare life sciences, clinical research & longevity biotech", url: "https://verily.com" },
      { name: "Isomorphic Labs", desc: "AI-driven drug discovery subsidiary spun out of Google DeepMind", url: "https://isomorphiclabs.com" },
      { name: "X (The Moonshot Factory) & Tidal", desc: "Alphabet's long-horizon research lab and ocean sustainability AI platform", url: "https://x.company" },
      { name: "GV & CapitalG", desc: "Alphabet's venture capital and late-stage growth equity investment funds", url: "https://www.gv.com" },
    ],
  },
];

const ALPHABET_TAB_LINKS: Record<string, { tab: ActiveTab; label: string }> = {
  "Google Search": { tab: "chat", label: "Live Search Chat" },
  "Google Lens": { tab: "vision-lab", label: "Vision Lab" },
  "Google Scholar": { tab: "student", label: "Student & Scholar Hub" },
  "Google Books & Patents": { tab: "memory", label: "Knowledge Center" },
  "Google Dataset Search": { tab: "labs", label: "Data & Interactive Labs" },
  "Google Finance": { tab: "stocks", label: "Stocks & Quant" },
  "Google Alerts & Trends": { tab: "memory", label: "Live Intelligence Stream" },
  "Gemini (Live, Canvas & Code Assist)": { tab: "live-agent", label: "Gemini Live & Chat" },
  "Google DeepMind": { tab: "science", label: "AlphaFold & Science" },
  "NotebookLM (Gemini Notebook)": { tab: "vision-lab", label: "Document Intelligence" },
  "Google Labs & Flow": { tab: "creative", label: "Creative Studio" },
  "Kaggle": { tab: "software-studio", label: "Coding Lab" },
  "Google Keep": { tab: "keep", label: "Keep Workspace" },
  "Gmail & Google Calendar": { tab: "workspace", label: "Google Workspace" },
  "Google Drive": { tab: "workspace", label: "Google Drive Sync" },
  "Docs, Sheets & Slides": { tab: "workspace", label: "Docs & Sheets" },
  "Forms, Drawings, Sites & Google Vids": { tab: "creative", label: "Creative & Workspace" },
  "Google Meet, Chat & Voice": { tab: "omni-core", label: "Communication Hub" },
  "Classroom, Photomath, Socratic, Blogger & Fonts": { tab: "student", label: "Student Hub" },
  "Contacts, Photos, Translate, Gboard & Authenticator": { tab: "speech-translate", label: "Speech & Translate" },
  "YouTube": { tab: "creative", label: "Media & Video Studio" },
  "YouTube Music, TV, Kids & Shorts": { tab: "creative", label: "Audio & Video Studio" },
  "Google Maps & Google Earth": { tab: "maps", label: "Maps Explorer" },
  "Waze": { tab: "maps", label: "Maps & Transit" },
  "Google Travel & Flights": { tab: "space", label: "Transit & Flights" },
  "Google Nest": { tab: "omni-core", label: "Automation Webhooks" },
  "Go, Dart, Flutter, Firebase, TensorFlow, Angular & Bazel": { tab: "software-studio", label: "Full-Stack Studio" },
  "Mandiant, Wiz, VirusTotal, reCAPTCHA & Safe Browsing": { tab: "security", label: "Security Hub" },
  "Isomorphic Labs": { tab: "science", label: "Bioscience Lab" },
};

interface GoogleKeepModuleProps {
  onNavigateTab?: (tab: ActiveTab) => void;
  onAskGemini?: (prompt: string) => void;
}

export const GoogleKeepModule: React.FC<GoogleKeepModuleProps> = ({
  onNavigateTab,
  onAskGemini,
}) => {
  const {
    user: currentUser,
    isAuthLoading,
    authError,
    notes,
    notesSyncStatus: syncStatus,
    notesError,
    signIn,
    signOut,
    clearAuthError,
    dismissNotesError,
    saveNoteToKeep,
    updateKeepNote,
    deleteKeepNote,
  } = useFirebase();

  const firestoreError = authError || notesError;

  // Composer State
  const [isExpanded, setIsExpanded] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [selectedColor, setSelectedColor] = useState("default");
  const [isPinned, setIsPinned] = useState(false);
  const [labels, setLabels] = useState("");
  const [isChecklistMode, setIsChecklistMode] = useState(false);
  const [checklistItems, setChecklistItems] = useState<Array<{ id: string; text: string; done: boolean }>>([]);
  const [newChecklistText, setNewChecklistText] = useState("");

  // Edit Note Modal State
  const [editingNote, setEditingNote] = useState<KeepNote | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editLabels, setEditLabels] = useState("");
  const [editColor, setEditColor] = useState("default");
  const [editChecklist, setEditChecklist] = useState<Array<{ id: string; text: string; done: boolean }>>([]);
  const [newEditChecklistText, setNewEditChecklistText] = useState("");
  const [openColorMenuId, setOpenColorMenuId] = useState<string | null>(null);

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState("");
  const [colorFilter, setColorFilter] = useState<string>("all");
  const [labelFilter, setLabelFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<"notes" | "alphabet_directory">("notes");
  const [directorySearch, setDirectorySearch] = useState("");

  // AI Assistant Modal
  const [aiNoteTarget, setAiNoteTarget] = useState<KeepNote | null>(null);
  const [aiProcessing, setAiProcessing] = useState(false);
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [aiSources, setAiSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [noteAssistResult, setNoteAssistResult] = useState<{
    executiveSummary: string;
    actionItems: string[];
    spellingFixes: Array<{ from: string; to: string }>;
    coverTag: string;
    formattedMarkdown: string;
    modelUsed?: string;
  } | null>(null);
  const [noteAssistApplied, setNoteAssistApplied] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const uniqueLabels = useMemo(() => {
    const labelSet = new Set<string>();
    for (const n of notes) {
      if (n.labels) {
        n.labels
          .split(",")
          .map((l) => l.trim())
          .filter(Boolean)
          .forEach((l) => labelSet.add(l));
      }
    }
    return Array.from(labelSet).slice(0, 12);
  }, [notes]);

  const handleSignIn = async () => {
    await signIn();
  };

  const handleSignOut = async () => {
    await signOut();
  };

  const handleAddNote = async () => {
    if (!title.trim() && !content.trim() && checklistItems.length === 0) {
      setIsExpanded(false);
      return;
    }

    const notePayload = {
      title: title.trim() || "Untitled Note",
      content: content.trim(),
      color: selectedColor,
      pinned: isPinned,
      labels: labels.trim(),
      ...(isChecklistMode && checklistItems.length > 0 ? { checklist: checklistItems } : {}),
    };

    setTitle("");
    setContent("");
    setSelectedColor("default");
    setIsPinned(false);
    setLabels("");
    setIsChecklistMode(false);
    setChecklistItems([]);
    setIsExpanded(false);

    await saveNoteToKeep(notePayload);
  };

  const handleOpenEdit = (note: KeepNote) => {
    setEditingNote(note);
    setEditTitle(note.title);
    setEditContent(note.content || "");
    setEditLabels(note.labels || "");
    setEditColor(normalizeKeepColor(note.color));
    setEditChecklist(Array.isArray(note.checklist) ? note.checklist : []);
    setNewEditChecklistText("");
  };

  const handleSaveEdit = async () => {
    if (!editingNote) return;
    const targetId = editingNote.id;
    const updatedFields = {
      title: editTitle.trim() || "Untitled Note",
      content: editContent.trim(),
      labels: editLabels.trim(),
      color: editColor,
      ...(editChecklist.length > 0 ? { checklist: editChecklist } : {}),
    };
    setEditingNote(null);
    await updateKeepNote(targetId, updatedFields);
  };

  const handleChangeNoteColor = async (note: KeepNote, colorId: string) => {
    setOpenColorMenuId(null);
    await updateKeepNote(note.id, { color: colorId });
  };

  const handleTogglePin = async (note: KeepNote) => {
    await updateKeepNote(note.id, { pinned: !note.pinned });
  };

  const handleDeleteNote = async (noteId: string) => {
    setConfirmDeleteId(null);
    await deleteKeepNote(noteId);
  };

  const handleToggleChecklistItem = async (note: KeepNote, itemId: string) => {
    if (!note.checklist) return;
    const updatedChecklist = note.checklist.map((item) =>
      item.id === itemId ? { ...item, done: !item.done } : item
    );
    await updateKeepNote(note.id, { checklist: updatedChecklist });
  };

  const handleRunAiAssistant = async (action: "summarize" | "checklist" | "expand" | "translate") => {
    if (!aiNoteTarget) return;
    setAiProcessing(true);
    setAiResult(null);
    setAiSources([]);
    setNoteAssistResult(null);
    setNoteAssistApplied(false);

    let prompt = "";
    const noteText = `${aiNoteTarget.title}\n${aiNoteTarget.content || ""}`;

    if (action === "summarize") {
      prompt = `Summarize the following note into clear, bulleted executive highlights:\n\n${noteText}`;
    } else if (action === "checklist") {
      prompt = `Convert the following note into an actionable step-by-step checklist:\n\n${noteText}`;
    } else if (action === "expand") {
      prompt = `Elaborate and brainstorm comprehensive next steps, research angles, and implementation details for this note:\n\n${noteText}`;
    } else if (action === "translate") {
      prompt = `Translate this note into Hindi and Spanish with natural fluency:\n\n${noteText}`;
    }

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          model: "gemini-4-hydrogen",
          highThinking: false,
          enableSearch: true,
          allowFallback: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `HTTP ${res.status}: Failed to process note`);
      }
      if (data.reply) {
        setAiResult(data.reply);
        setAiSources(Array.isArray(data.sources) ? data.sources : []);
      } else {
        setAiResult("No AI response was returned. Please try again.");
      }
    } catch (err: any) {
      console.error("AI Assistant error:", err);
      setAiResult(err?.message || "Unable to process note with AI right now. Please verify your connection.");
    } finally {
      setAiProcessing(false);
    }
  };

  const handleRunNoteAssist = async () => {
    if (!aiNoteTarget) return;
    setAiProcessing(true);
    setAiResult(null);
    setAiSources([]);
    setNoteAssistResult(null);
    setNoteAssistApplied(false);

    const combinedBody = [
      aiNoteTarget.content || "",
      ...(aiNoteTarget.checklist || []).map((it) => `${it.done ? "[x]" : "[ ]"} ${it.text}`),
    ]
      .filter(Boolean)
      .join("\n");

    try {
      const res = await fetch("/api/ai/note-assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: aiNoteTarget.title,
          content: combinedBody || aiNoteTarget.title,
          enableSearch: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `HTTP ${res.status}: Note Assist failed`);
      }
      setAiSources(Array.isArray(data.sources) ? data.sources : []);
      setNoteAssistResult({
        executiveSummary: data.executiveSummary || "",
        actionItems: Array.isArray(data.actionItems) ? data.actionItems : [],
        spellingFixes: Array.isArray(data.spellingFixes) ? data.spellingFixes : [],
        coverTag: data.coverTag || "General",
        formattedMarkdown: data.formattedMarkdown || combinedBody,
        modelUsed: data.modelUsed,
      });
    } catch (err: any) {
      setAiResult(err?.message || "Note Assist failed. Please retry.");
    } finally {
      setAiProcessing(false);
    }
  };

  const handleApplyNoteAssist = async () => {
    if (!aiNoteTarget || !noteAssistResult) return;
    const existingChecklist = Array.isArray(aiNoteTarget.checklist) ? aiNoteTarget.checklist : [];
    const newChecklistItems = noteAssistResult.actionItems
      .filter((txt) => !existingChecklist.some((ex) => ex.text.toLowerCase() === txt.toLowerCase()))
      .map((txt, idx) => ({
        id: `assist-${Date.now()}-${idx}`,
        text: txt,
        done: false,
      }));
    const mergedChecklist = [...existingChecklist, ...newChecklistItems];
    const existingLabels = (aiNoteTarget.labels || "")
      .split(",")
      .map((l) => l.trim())
      .filter(Boolean);
    if (noteAssistResult.coverTag && !existingLabels.some((l) => l.toLowerCase() === noteAssistResult.coverTag.toLowerCase())) {
      existingLabels.push(noteAssistResult.coverTag);
    }

    const updatedFields = {
      content: `${noteAssistResult.executiveSummary ? `Summary: ${noteAssistResult.executiveSummary}\n\n` : ""}${noteAssistResult.formattedMarkdown}`.trim(),
      labels: existingLabels.join(", "),
      ...(mergedChecklist.length > 0 ? { checklist: mergedChecklist } : {}),
    };

    await updateKeepNote(aiNoteTarget.id, updatedFields);
    setAiNoteTarget({ ...aiNoteTarget, ...updatedFields });
    setNoteAssistApplied(true);
  };

  const filteredNotes = notes.filter((n) => {
    if (colorFilter !== "all" && normalizeKeepColor(n.color) !== colorFilter) return false;
    if (labelFilter !== "all") {
      const noteLabels = (n.labels || "")
        .split(",")
        .map((l) => l.trim().toLowerCase());
      if (!noteLabels.includes(labelFilter.toLowerCase())) return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      n.title.toLowerCase().includes(q) ||
      (n.content && n.content.toLowerCase().includes(q)) ||
      (n.labels && n.labels.toLowerCase().includes(q)) ||
      (n.checklist && n.checklist.some((item) => item.text.toLowerCase().includes(q)))
    );
  });

  const pinnedNotes = filteredNotes.filter((n) => n.pinned);
  const otherNotes = filteredNotes.filter((n) => !n.pinned);

  const totalAlphabetItems = ALPHABET_ECOSYSTEM.reduce((acc, cat) => acc + cat.items.length, 0);

  return (
    <div className="p-4 sm:p-6 w-full max-w-7xl mx-auto space-y-6 min-w-0">
      {/* Inline Dismissible Sync / Auth Error Banner */}
      {firestoreError && (
        <div className="flex items-start justify-between gap-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 text-xs">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>{firestoreError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              clearAuthError();
              dismissNotesError();
            }}
            className="text-amber-700 dark:text-amber-300 hover:text-slate-900 dark:hover:text-white shrink-0"
            aria-label="Dismiss sync warning"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 shadow-sm">
            <StickyNote className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
                <span>Google Keep Notes</span>
                <span className="text-xs px-2 py-0.5 rounded-md bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 font-mono">
                  Firebase Firestore Synced
                </span>
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                Made in India • Aryan Sharma
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Integrated Google Keep note-taking suite with real-time Firebase Firestore database persistence, Gemini AI smart transformations, and the complete 10-sector Google &amp; Alphabet ecosystem.
            </p>
          </div>
        </div>

        {/* Auth & Sync Status Cluster */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs shadow-sm">
            {syncStatus === "synced" ? (
              <>
                <CloudCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="text-slate-700 dark:text-slate-300 font-mono">Synced to Firebase</span>
              </>
            ) : syncStatus === "syncing" ? (
              <>
                <RefreshCw className="w-4 h-4 text-cyan-600 dark:text-cyan-400 animate-spin" />
                <span className="text-slate-700 dark:text-slate-300 font-mono">Syncing...</span>
              </>
            ) : (
              <>
                <Cloud className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span className="text-slate-700 dark:text-slate-300 font-mono">Offline Local Cache</span>
              </>
            )}
          </div>

          {currentUser ? (
            <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200 dark:border-slate-800">
              {currentUser.photoURL ? (
                <img
                  src={currentUser.photoURL}
                  alt={currentUser.displayName || "User"}
                  className="w-7 h-7 rounded-full border border-amber-500/40"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-xs font-bold text-amber-700 dark:text-amber-300">
                  {currentUser.displayName ? currentUser.displayName[0] : "U"}
                </div>
              )}
              <div className="hidden sm:flex flex-col text-left text-xs">
                <span className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[120px]">
                  {currentUser.displayName || "Authenticated"}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[120px]">
                  {currentUser.email}
                </span>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                title="Sign out"
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={isAuthLoading}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-600 hover:brightness-110 text-slate-950 font-bold text-xs shadow-md transition"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in with Google</span>
            </button>
          )}
        </div>
      </div>

      {/* Navigation Switcher: Google Keep Notes vs Alphabet Ecosystem */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab("notes")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold transition ${
            activeTab === "notes"
              ? "bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 shadow-sm"
              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200"
          }`}
        >
          <StickyNote className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <span>My Keep Notes ({notes.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("alphabet_directory")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold transition ${
            activeTab === "alphabet_directory"
              ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40 shadow-sm"
              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200"
          }`}
        >
          <Globe className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
          <span>Alphabet &amp; Google Ecosystem Directory ({ALPHABET_ECOSYSTEM.length} Sectors • {totalAlphabetItems})</span>
        </button>
      </div>

      {activeTab === "notes" ? (
        <div className="space-y-6">
          {/* Note Composer */}
          <div className="max-w-2xl mx-auto">
            <div
              className={`rounded-2xl border transition-all duration-200 shadow-lg overflow-hidden ${
                KEEP_COLORS.find((c) => c.id === selectedColor)?.bg || "bg-white dark:bg-slate-900"
              } ${KEEP_COLORS.find((c) => c.id === selectedColor)?.border || "border-slate-200 dark:border-slate-800"}`}
            >
              {isExpanded ? (
                <div className="p-4 space-y-3">
                  {/* Title & Pin */}
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Title"
                      className="w-full bg-transparent text-sm font-bold text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setIsPinned(!isPinned)}
                      className={`p-1.5 rounded-lg transition ${
                        isPinned ? "text-amber-600 dark:text-amber-400 bg-amber-500/20" : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                      }`}
                      title={isPinned ? "Unpin note" : "Pin note"}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Body or Checklist */}
                  {isChecklistMode ? (
                    <div className="space-y-2">
                      <div className="space-y-1.5">
                        {checklistItems.map((item, idx) => (
                          <div key={item.id} className="flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setChecklistItems((prev) =>
                                  prev.map((it) => (it.id === item.id ? { ...it, done: !it.done } : it))
                                );
                              }}
                              className="text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400"
                            >
                              {item.done ? <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Square className="w-4 h-4" />}
                            </button>
                            <span className={item.done ? "line-through text-slate-400 dark:text-slate-500" : "text-slate-800 dark:text-slate-200"}>
                              {item.text}
                            </span>
                            <button
                              type="button"
                              onClick={() => setChecklistItems((prev) => prev.filter((_, i) => i !== idx))}
                              className="ml-auto text-slate-400 dark:text-slate-500 hover:text-rose-500 dark:hover:text-rose-400"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <Plus className="w-3.5 h-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={newChecklistText}
                          onChange={(e) => setNewChecklistText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && newChecklistText.trim()) {
                              e.preventDefault();
                              setChecklistItems((prev) => [
                                ...prev,
                                { id: `item-${Date.now()}`, text: newChecklistText.trim(), done: false },
                              ]);
                              setNewChecklistText("");
                            }
                          }}
                          placeholder="List item (Press Enter to add)..."
                          className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <textarea
                      rows={3}
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      placeholder="Take a note..."
                      className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none resize-none leading-relaxed"
                    />
                  )}

                  {/* Labels input */}
                  <div className="flex items-center gap-2 pt-1 border-t border-slate-200 dark:border-slate-800/60">
                    <Tag className="w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={labels}
                      onChange={(e) => setLabels(e.target.value)}
                      placeholder="Add labels (e.g. Work, Ideas, Project Astra)..."
                      className="w-full bg-transparent text-[11px] text-slate-700 dark:text-slate-300 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
                    />
                  </div>

                  {/* Toolbar & Color Selector */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800/80">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="flex items-center gap-1">
                        {KEEP_COLORS.map((col) => (
                          <button
                            key={col.id}
                            type="button"
                            onClick={() => setSelectedColor(col.id)}
                            className={`w-4 h-4 rounded-full border ${col.border} ${col.bg} transition ${
                              selectedColor === col.id ? "scale-125 ring-2 ring-amber-500 dark:ring-white/50" : "hover:scale-110"
                            }`}
                            title={col.name}
                          />
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setIsChecklistMode(!isChecklistMode)}
                        className={`p-1.5 rounded-lg text-xs transition ${
                          isChecklistMode ? "bg-amber-500/20 text-amber-700 dark:text-amber-300" : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                        }`}
                        title="Toggle Checklist"
                      >
                        <CheckSquare className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsExpanded(false)}
                        className="px-3 py-1 rounded-lg text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleAddNote}
                        className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition"
                      >
                        Save Note
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => setIsExpanded(true)}
                  className="p-3.5 flex items-center justify-between cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/40 transition"
                >
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Take a note...</span>
                  <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsChecklistMode(true);
                        setIsExpanded(true);
                      }}
                      className="p-1 rounded-lg hover:text-slate-900 dark:hover:text-slate-200"
                      title="New list"
                    >
                      <CheckSquare className="w-4 h-4" />
                    </button>
                    <Plus className="w-4 h-4" />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Search & Color/Label Filter Bar */}
          <div className="max-w-3xl mx-auto space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search notes, labels, or checklists..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 shadow-sm"
                />
              </div>

              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto scrollbar-none shadow-sm">
                <button
                  type="button"
                  onClick={() => setColorFilter("all")}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap transition ${
                    colorFilter === "all" ? "bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  All Colors
                </button>
                {KEEP_COLORS.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => setColorFilter(colorFilter === col.id ? "all" : col.id)}
                    className={`w-4 h-4 rounded-full border shrink-0 ${col.border} ${col.bg} transition ${
                      colorFilter === col.id ? "ring-2 ring-amber-500 dark:ring-amber-400 scale-110" : "hover:scale-110"
                    }`}
                    title={`Filter by ${col.name}`}
                  />
                ))}
              </div>
            </div>

            {uniqueLabels.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-500 font-medium mr-1">Labels:</span>
                <button
                  type="button"
                  onClick={() => setLabelFilter("all")}
                  className={`px-2 py-0.5 rounded-md border whitespace-nowrap transition ${
                    labelFilter === "all"
                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                      : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  All
                </button>
                {uniqueLabels.map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setLabelFilter(labelFilter === lbl ? "all" : lbl)}
                    className={`px-2 py-0.5 rounded-md border font-mono whitespace-nowrap transition ${
                      labelFilter === lbl
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                  >
                    #{lbl}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Pinned Notes Section */}
          {pinnedNotes.length > 0 && (
            <div className="space-y-3">
              <span className="text-[11px] font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
                <Pin className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                Pinned Notes ({pinnedNotes.length})
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {pinnedNotes.map((note) => renderNoteCard(note))}
              </div>
            </div>
          )}

          {/* Other Notes Section */}
          <div className="space-y-3">
            {pinnedNotes.length > 0 && otherNotes.length > 0 && (
              <span className="text-[11px] font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
                Other Notes ({otherNotes.length})
              </span>
            )}
            {otherNotes.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {otherNotes.map((note) => renderNoteCard(note))}
              </div>
            ) : pinnedNotes.length === 0 ? (
              <div className="text-center py-12 p-6 rounded-2xl bg-white/80 dark:bg-slate-900/40 border border-dashed border-slate-300 dark:border-slate-800 space-y-2">
                <StickyNote className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
                <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">No notes found</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Create your first note above. All notes are instantly saved locally and synchronized with Firebase Firestore when signed in.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        /* Alphabet & Google Ecosystem Directory View */
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-sm">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Globe className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <span>Complete Alphabet Inc. &amp; Google LLC Portfolio (All 10 Sectors)</span>
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Comprehensive directory spanning Search, DeepMind AI, Workspace, YouTube/Play, Maps/Waze, Android/ChromeOS/Fi, Pixel/Nest/Fitbit, Ads/Analytics, GCP/Security &amp; Alphabet Other Bets.
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={directorySearch}
                onChange={(e) => setDirectorySearch(e.target.value)}
                placeholder="Search Google apps & subsidiaries..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="space-y-6">
            {ALPHABET_ECOSYSTEM.map((cat, idx) => {
              const matchedItems = cat.items.filter((item) => {
                if (!directorySearch.trim()) return true;
                const q = directorySearch.toLowerCase();
                return item.name.toLowerCase().includes(q) || item.desc.toLowerCase().includes(q);
              });

              if (matchedItems.length === 0) return null;

              return (
                <div key={idx} className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-400 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-600 dark:bg-cyan-400" />
                    <span>{cat.category}</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {matchedItems.map((item, i) => {
                      const internalTarget = ALPHABET_TAB_LINKS[item.name];
                      return (
                        <div
                          key={i}
                          className="p-3.5 rounded-xl bg-white dark:bg-slate-900/80 hover:bg-slate-50 dark:hover:bg-slate-800/90 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/40 text-left transition group shadow-sm flex flex-col justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-slate-900 dark:text-slate-200 group-hover:text-cyan-700 dark:group-hover:text-cyan-300 transition">
                                {item.name}
                              </span>
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noreferrer"
                                title={`Visit ${item.name}`}
                                className="text-slate-400 dark:text-slate-500 hover:text-cyan-600 dark:hover:text-cyan-400 transition shrink-0"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-snug">
                              {item.desc}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800/70">
                            {internalTarget && onNavigateTab && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (internalTarget.tab === "keep") {
                                    setActiveTab("notes");
                                  } else {
                                    onNavigateTab(internalTarget.tab);
                                  }
                                }}
                                className="px-2 py-1 rounded-lg bg-cyan-500/10 dark:bg-cyan-500/15 hover:bg-cyan-500/20 dark:hover:bg-cyan-500/25 border border-cyan-500/30 text-[10px] font-bold text-cyan-700 dark:text-cyan-300 transition"
                              >
                                Open in SARVAGYA
                              </button>
                            )}
                            {onAskGemini && (
                              <button
                                type="button"
                                onClick={() =>
                                  onAskGemini(
                                    `Explain how ${item.name} (${item.desc}) works in the Google / Alphabet ecosystem and how I can leverage it effectively right now.`
                                  )
                                }
                                className="px-2 py-1 rounded-lg bg-amber-500/10 dark:bg-amber-500/15 hover:bg-amber-500/20 dark:hover:bg-amber-500/25 border border-amber-500/30 text-[10px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1 transition"
                              >
                                <Sparkles className="w-2.5 h-2.5" />
                                <span>Ask Gemini</span>
                              </button>
                            )}
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
                              className="ml-auto text-[10px] font-mono text-slate-500 dark:text-slate-400 hover:text-cyan-700 dark:hover:text-cyan-300 flex items-center gap-1"
                            >
                              <span>Official</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Edit Note Modal */}
      {editingNote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Edit Note</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingNote(null)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Note title"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
              />
              <textarea
                rows={5}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                placeholder="Note content..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-amber-500 leading-relaxed resize-none"
              />
              <input
                type="text"
                value={editLabels}
                onChange={(e) => setEditLabels(e.target.value)}
                placeholder="Labels (comma separated)"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:border-amber-500"
              />

              {/* Edit Checklist Items */}
              <div className="space-y-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  <span>Checklist Items ({editChecklist.length})</span>
                </div>
                {editChecklist.map((item, idx) => (
                  <div key={item.id} className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setEditChecklist((prev) =>
                          prev.map((it) => (it.id === item.id ? { ...it, done: !it.done } : it))
                        )
                      }
                      className="text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400"
                    >
                      {item.done ? <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Square className="w-4 h-4" />}
                    </button>
                    <span className={`flex-1 ${item.done ? "line-through text-slate-400 dark:text-slate-500" : "text-slate-800 dark:text-slate-200"}`}>
                      {item.text}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditChecklist((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 dark:text-slate-500 hover:text-rose-500 dark:hover:text-rose-400"
                      title="Remove checklist item"
                    >
                      ×
                    </button>
                  </div>
                ))}
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={newEditChecklistText}
                    onChange={(e) => setNewEditChecklistText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newEditChecklistText.trim()) {
                        e.preventDefault();
                        setEditChecklist((prev) => [
                          ...prev,
                          { id: `item-${Date.now()}`, text: newEditChecklistText.trim(), done: false },
                        ]);
                        setNewEditChecklistText("");
                      }
                    }}
                    placeholder="Add checklist item (Enter)..."
                    className="flex-1 bg-transparent text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newEditChecklistText.trim()) return;
                      setEditChecklist((prev) => [
                        ...prev,
                        { id: `item-${Date.now()}`, text: newEditChecklistText.trim(), done: false },
                      ]);
                      setNewEditChecklistText("");
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs text-slate-800 dark:text-slate-200"
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5 pt-1">
                {KEEP_COLORS.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => setEditColor(col.id)}
                    className={`w-5 h-5 rounded-full border ${col.border} ${col.bg} transition ${
                      editColor === col.id ? "scale-125 ring-2 ring-amber-500 dark:ring-white/60" : "hover:scale-110"
                    }`}
                    title={col.name}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingNote(null)}
                className="px-3 py-1.5 rounded-xl text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Note Assistant Modal */}
      {aiNoteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setAiNoteTarget(null);
              setAiResult(null);
              setNoteAssistResult(null);
              setNoteAssistApplied(false);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setAiNoteTarget(null);
              setAiResult(null);
              setNoteAssistResult(null);
              setNoteAssistApplied(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Gemini AI Note Intelligence"
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Gemini AI Note Intelligence: &ldquo;{aiNoteTarget.title}&rdquo;
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close AI Note Intelligence"
                onClick={() => {
                  setAiNoteTarget(null);
                  setAiResult(null);
                  setNoteAssistResult(null);
                  setNoteAssistApplied(false);
                }}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-lg font-bold px-1.5 py-0.5 rounded"
              >
                ×
              </button>
            </div>

            <button
              type="button"
              onClick={handleRunNoteAssist}
              disabled={aiProcessing}
              className="w-full p-2.5 rounded-xl bg-sky-500/10 dark:bg-sky-500/15 hover:bg-sky-500/20 dark:hover:bg-sky-500/25 border border-sky-500/40 text-sky-700 dark:text-sky-200 font-semibold text-xs flex items-center justify-center gap-2 transition"
            >
              <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>Galaxy Note Assist (Auto-Format, Summary &amp; Checklist)</span>
            </button>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleRunAiAssistant("summarize")}
                disabled={aiProcessing}
                className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-amber-500/15 dark:hover:bg-amber-500/20 border border-slate-200 dark:border-slate-700 hover:border-amber-500/40 text-slate-800 dark:text-slate-200 text-left transition flex items-center gap-2"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Summarize Key Points</span>
              </button>

              <button
                type="button"
                onClick={() => handleRunAiAssistant("checklist")}
                disabled={aiProcessing}
                className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-emerald-500/15 dark:hover:bg-emerald-500/20 border border-slate-200 dark:border-slate-700 hover:border-emerald-500/40 text-slate-800 dark:text-slate-200 text-left transition flex items-center gap-2"
              >
                <CheckSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Extract Checklist Items</span>
              </button>

              <button
                type="button"
                onClick={() => handleRunAiAssistant("expand")}
                disabled={aiProcessing}
                className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-cyan-500/15 dark:hover:bg-cyan-500/20 border border-slate-200 dark:border-slate-700 hover:border-cyan-500/40 text-slate-800 dark:text-slate-200 text-left transition flex items-center gap-2"
              >
                <Layers className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                <span>Brainstorm Next Steps</span>
              </button>

              <button
                type="button"
                onClick={() => handleRunAiAssistant("translate")}
                disabled={aiProcessing}
                className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-purple-500/15 dark:hover:bg-purple-500/20 border border-slate-200 dark:border-slate-700 hover:border-purple-500/40 text-slate-800 dark:text-slate-200 text-left transition flex items-center gap-2"
              >
                <Globe className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                <span>Translate (Hindi/Spanish)</span>
              </button>
            </div>

            {aiProcessing ? (
              <div className="p-6 text-center space-y-2">
                <RefreshCw className="w-5 h-5 text-amber-600 dark:text-amber-400 animate-spin mx-auto" />
                <p className="text-xs text-slate-600 dark:text-slate-400">Synthesizing note with Gemini AI...</p>
              </div>
            ) : noteAssistResult ? (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/90 border border-sky-300 dark:border-sky-500/30 space-y-3 text-xs max-h-80 overflow-y-auto">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sky-700 dark:text-sky-300">
                    Note Assist · {noteAssistResult.coverTag}
                  </span>
                  <button
                    type="button"
                    onClick={handleApplyNoteAssist}
                    disabled={noteAssistApplied}
                    className={`px-3 py-1.5 rounded-lg font-bold text-xs transition ${
                      noteAssistApplied
                        ? "bg-emerald-500/15 dark:bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40"
                        : "bg-sky-500 hover:bg-sky-400 text-slate-950"
                    }`}
                  >
                    {noteAssistApplied ? "Applied to Note" : "Apply to Note & Checklist"}
                  </button>
                </div>
                {noteAssistResult.executiveSummary && (
                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{noteAssistResult.executiveSummary}</p>
                )}
                {noteAssistResult.actionItems.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Extracted Checklist Items:</span>
                    <ul className="space-y-1">
                      {noteAssistResult.actionItems.map((it, idx) => (
                        <li key={idx} className="text-slate-700 dark:text-slate-300 flex items-start gap-1.5">
                          <CheckSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span>{it}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {noteAssistResult.spellingFixes.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">Spelling &amp; Clarity Fixes:</span>
                    <ul className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                      {noteAssistResult.spellingFixes.map((fix, idx) => (
                        <li key={idx}>
                          <span className="line-through text-rose-600 dark:text-rose-400">{fix.from}</span> &rarr;{" "}
                          <span className="text-emerald-700 dark:text-emerald-300">{fix.to}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <pre className="text-[11px] text-slate-800 dark:text-slate-300 whitespace-pre-wrap font-sans bg-white dark:bg-slate-900 p-2.5 rounded border border-slate-200 dark:border-slate-800">
                  {noteAssistResult.formattedMarkdown}
                </pre>
                {aiSources.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sky-700 dark:text-sky-300">Verified Sources:</span>
                    {aiSources.map((s, idx) => (
                      <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1">
                        {s.title} <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ) : aiResult ? (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                  <span className="font-semibold text-amber-700 dark:text-amber-300">AI Generated Output:</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(aiResult);
                      setCopiedId("ai_res");
                      setTimeout(() => setCopiedId(null), 2000);
                    }}
                    className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    {copiedId === "ai_res" ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === "ai_res" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <div className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                  {aiResult}
                </div>
                {aiSources.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-amber-700 dark:text-amber-300">Verified Sources:</span>
                    {aiSources.map((s, idx) => (
                      <a key={idx} href={s.uri} target="_blank" rel="noreferrer" className="text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1">
                        {s.title} <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );

  function renderNoteCard(note: KeepNote) {
    const colObj = getKeepColorStyle(note.color);

    return (
      <div
        key={note.id}
        className={`p-4 rounded-2xl border transition-all duration-200 hover:shadow-xl group flex flex-col justify-between relative shadow-sm ${colObj.bg} ${colObj.border}`}
      >
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">{note.title}</h4>
            <button
              type="button"
              onClick={() => handleTogglePin(note)}
              className={`p-1 rounded-md transition ${
                note.pinned ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-slate-500 opacity-0 group-hover:opacity-100 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
              title={note.pinned ? "Unpin note" : "Pin note"}
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
          </div>

          {note.content && (
            <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed line-clamp-6">
              {note.content}
            </p>
          )}

          {note.checklist && note.checklist.length > 0 && (
            <div className="space-y-1 pt-1">
              {note.checklist.slice(0, 5).map((item) => (
                <div key={item.id} className="flex items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => handleToggleChecklistItem(note, item.id)}
                    className="text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400"
                  >
                    {item.done ? <CheckSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Square className="w-3.5 h-3.5" />}
                  </button>
                  <span className={item.done ? "line-through text-slate-400 dark:text-slate-500 text-[11px]" : "text-slate-800 dark:text-slate-200 text-[11px]"}>
                    {item.text}
                  </span>
                </div>
              ))}
              {note.checklist.length > 5 && (
                <span className="text-[10px] text-slate-500 dark:text-slate-400">+{note.checklist.length - 5} more items</span>
              )}
            </div>
          )}

          {note.labels && (
            <div className="pt-1 flex flex-wrap gap-1">
              {note.labels
                .split(",")
                .map((lbl) => lbl.trim())
                .filter(Boolean)
                .map((lbl, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700/60 text-[10px] font-mono text-slate-700 dark:text-slate-300"
                  >
                    #{lbl}
                  </span>
                ))}
            </div>
          )}
        </div>

        {/* Action footer */}
        <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-200 dark:border-slate-800/60 text-slate-500 dark:text-slate-400 opacity-90 group-hover:opacity-100 transition">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`Transform ${note.title || "note"} with Gemini AI and Note Assist`}
              onClick={() => {
                setAiNoteTarget(note);
                setAiResult(null);
                setNoteAssistResult(null);
                setNoteAssistApplied(false);
              }}
              className="p-1 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800/80 hover:text-amber-600 dark:hover:text-amber-300 transition"
              title="Transform with Gemini AI & Note Assist"
            >
              <Sparkles className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => handleOpenEdit(note)}
              className="p-1 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800/80 hover:text-cyan-700 dark:hover:text-cyan-300 transition"
              title="Edit note"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenColorMenuId(openColorMenuId === note.id ? null : note.id)}
                className="p-1 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-200 transition"
                title="Change color"
              >
                <Palette className="w-3.5 h-3.5" />
              </button>
              {openColorMenuId === note.id && (
                <div className="absolute bottom-7 left-0 z-20 p-1.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 shadow-xl flex items-center gap-1">
                  {KEEP_COLORS.map((col) => (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => handleChangeNoteColor(note, col.id)}
                      className={`w-4 h-4 rounded-full border ${col.border} ${col.bg} ${
                        normalizeKeepColor(note.color) === col.id ? "ring-2 ring-amber-500 dark:ring-white" : ""
                      }`}
                      title={col.name}
                    />
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(`${note.title}\n\n${note.content || ""}`);
                setCopiedId(note.id);
                setTimeout(() => setCopiedId(null), 2000);
              }}
              className="p-1 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-200 transition"
              title="Copy note"
            >
              {copiedId === note.id ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>

          {confirmDeleteId === note.id ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleDeleteNote(note.id)}
                className="px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold transition"
                aria-label={`Confirm delete ${note.title}`}
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-1.5 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[10px] transition"
                aria-label="Cancel delete"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteId(note.id)}
              className="p-1 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800/80 hover:text-rose-600 dark:hover:text-rose-400 transition"
              title="Delete note"
              aria-label={`Delete ${note.title}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }
};
