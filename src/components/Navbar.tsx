import React, { useState } from "react";
import {
  Sparkles,
  Bot,
  Globe,
  Layers,
  Palette,
  FlaskConical,
  GraduationCap,
  TrendingUp,
  Tag,
  Briefcase,
  MapPin,
  Cpu,
  Activity,
  Headphones,
  Zap,
  Terminal,
  Rocket,
  Brain,
  Compass,
  FileText,
  Gamepad2,
  Eye,
  Code,
  Languages,
  Radio,
  StickyNote,
  LogIn,
  LogOut,
  LayoutDashboard,
  ShieldCheck,
  Sun,
  Moon,
  Bell,
  Youtube,
  Cloud,
  Braces,
  Wand2,
  Mic,
  Search,
  Laptop,
  Clock,
  ChevronLeft,
  ChevronRight,
  Pin,
} from "lucide-react";
import { ActiveTab, UserProfile } from "../types";
import { useFirebase } from "../lib/FirebaseContext";
import { formatNavbarDateTime, ThemePreference } from "../lib/themeUtils";

const PINNED_TABS_STORAGE_KEY = "sarvagya_pinned_tabs_v1";

type NavCategory = "all" | "core" | "google" | "data" | "system";

interface NavbarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  profile: UserProfile;
  workerTicks: number;
  isSoundscapeActive: boolean;
  toggleSoundscape: () => void;
  onOpenCommandCenter?: () => void;
  onOpenModelDrawer?: () => void;
  onOpenNotifications?: () => void;
  onOpenWritingTools?: () => void;
  onToggleSiriAura?: () => void;
  isSiriAuraActive?: boolean;
  unreadNotificationCount?: number;
  selectedModel?: string;
  theme?: "dark" | "light";
  themePreference?: ThemePreference;
  onToggleTheme?: () => void;
}

interface NavItem {
  id: ActiveTab;
  label: string;
  icon: React.ReactNode;
  category: Exclude<NavCategory, "all">;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  profile,
  isSoundscapeActive,
  toggleSoundscape,
  onOpenCommandCenter,
  onOpenModelDrawer,
  onOpenNotifications,
  onOpenWritingTools,
  onToggleSiriAura,
  isSiriAuraActive = false,
  unreadNotificationCount = 0,
  selectedModel = "gemini-4-hydrogen",
  theme = "dark",
  themePreference = "dark",
  onToggleTheme,
}) => {
  const { user, isAuthLoading, signIn, signOut } = useFirebase();
  const [selectedGroup, setSelectedGroup] = useState<NavCategory>("all");
  const [pinnedTabs, setPinnedTabs] = useState<ActiveTab[]>(() => {
    try {
      const raw = localStorage.getItem(PINNED_TABS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((t): t is ActiveTab => typeof t === "string") as ActiveTab[];
      }
    } catch {}
    return [];
  });
  const [nowLabel, setNowLabel] = useState<string>(() => formatNavbarDateTime());
  const navRef = React.useRef<HTMLElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  const updateScrollAffordances = React.useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  React.useEffect(() => {
    try {
      localStorage.setItem(PINNED_TABS_STORAGE_KEY, JSON.stringify(pinnedTabs));
    } catch {}
  }, [pinnedTabs]);

  React.useEffect(() => {
    const id = setTimeout(() => {
      const el = navRef.current;
      if (!el) return;
      const activeBtn = el.querySelector<HTMLButtonElement>('[aria-current="page"]');
      if (activeBtn) {
        const navRect = el.getBoundingClientRect();
        const btnRect = activeBtn.getBoundingClientRect();
        const desiredLeft =
          el.scrollLeft + (btnRect.left - navRect.left) - (el.clientWidth - btnRect.width) / 2;
        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
        const clamped = Math.max(0, Math.min(maxScroll, desiredLeft));
        el.scrollTo({ left: clamped, behavior: "auto" });
      }
      updateScrollAffordances();
    }, 30);
    const settleId = setTimeout(updateScrollAffordances, 180);
    return () => {
      clearTimeout(id);
      clearTimeout(settleId);
    };
  }, [activeTab, selectedGroup, pinnedTabs.length, updateScrollAffordances]);

  React.useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    updateScrollAffordances();
    el.addEventListener("scroll", updateScrollAffordances, { passive: true });
    window.addEventListener("resize", updateScrollAffordances);
    return () => {
      el.removeEventListener("scroll", updateScrollAffordances);
      window.removeEventListener("resize", updateScrollAffordances);
    };
  }, [updateScrollAffordances]);

  const togglePinActiveTab = () => {
    if (activeTab === "dashboard") return;
    setPinnedTabs((prev) =>
      prev.includes(activeTab) ? prev.filter((t) => t !== activeTab) : [activeTab, ...prev].slice(0, 8)
    );
  };

  React.useEffect(() => {
    const id = setInterval(() => {
      setNowLabel(formatNavbarDateTime());
    }, 30000);
    return () => clearInterval(id);
  }, []);

  const navItems: NavItem[] = [
    // Home & Core AI Workspaces
    { id: "dashboard", label: "Home Dashboard", icon: <LayoutDashboard className="w-3.5 h-3.5 text-cyan-500" />, category: "core" },
    { id: "web-search", label: "Global Web Search", icon: <Search className="w-3.5 h-3.5 text-cyan-500" />, category: "core" },
    { id: "chat", label: "Standard Chat", icon: <Bot className="w-3.5 h-3.5" />, category: "core" },
    { id: "action-center", label: "Action Center", icon: <Zap className="w-3.5 h-3.5 text-cyan-500" />, category: "core" },
    { id: "astra", label: "Astra Mode", icon: <Sparkles className="w-3.5 h-3.5 text-amber-500" />, category: "core" },
    { id: "omni-core", label: "Omni Core", icon: <Radio className="w-3.5 h-3.5 text-emerald-500" />, category: "core" },
    { id: "matrix", label: "Model Matrix", icon: <Layers className="w-3.5 h-3.5" />, category: "core" },
    { id: "agent-workbench", label: "Agent Workbench", icon: <Sparkles className="w-3.5 h-3.5" />, category: "core" },
    { id: "software-studio", label: "Software Studio", icon: <Code className="w-3.5 h-3.5" />, category: "core" },
    { id: "structured-studio", label: "JSON & Prompt Studio", icon: <Braces className="w-3.5 h-3.5 text-cyan-500" />, category: "core" },
    { id: "vision-lab", label: "Vision Lab", icon: <Eye className="w-3.5 h-3.5" />, category: "core" },
    { id: "live-agent", label: "Voice Agent", icon: <Headphones className="w-3.5 h-3.5" />, category: "core" },
    { id: "creative", label: "Creative Studio", icon: <Palette className="w-3.5 h-3.5" />, category: "core" },
    { id: "speech-translate", label: "Translator", icon: <Languages className="w-3.5 h-3.5" />, category: "core" },

    // Google Ecosystem & Productivity
    { id: "ecosystem", label: "Google Ecosystem", icon: <Globe className="w-3.5 h-3.5 text-cyan-500" />, category: "google" },
    { id: "workspace", label: "Google Workspace", icon: <Briefcase className="w-3.5 h-3.5" />, category: "google" },
    { id: "keep", label: "Google Keep Notes", icon: <StickyNote className="w-3.5 h-3.5 text-amber-500" />, category: "google" },
    { id: "media-hub", label: "YouTube & Photos", icon: <Youtube className="w-3.5 h-3.5 text-rose-500" />, category: "google" },
    { id: "maps", label: "Maps Explorer", icon: <MapPin className="w-3.5 h-3.5" />, category: "google" },
    { id: "cloud-dev", label: "Cloud & Dev", icon: <Cloud className="w-3.5 h-3.5 text-emerald-500" />, category: "google" },
    { id: "universal", label: "Universal Hub", icon: <Globe className="w-3.5 h-3.5" />, category: "google" },

    // Science, Finance & Transit
    { id: "science", label: "Bioscience Lab", icon: <FlaskConical className="w-3.5 h-3.5" />, category: "data" },
    { id: "space", label: "Space & Transit", icon: <Rocket className="w-3.5 h-3.5" />, category: "data" },
    { id: "stocks", label: "Stocks & Quant", icon: <TrendingUp className="w-3.5 h-3.5" />, category: "data" },
    { id: "buyhatke", label: "BuyHatke Deals", icon: <Tag className="w-3.5 h-3.5" />, category: "data" },
    { id: "business", label: "Job & Business", icon: <FileText className="w-3.5 h-3.5" />, category: "data" },
    { id: "student", label: "Student Hub", icon: <GraduationCap className="w-3.5 h-3.5" />, category: "data" },
    { id: "labs", label: "Interactive Labs", icon: <Compass className="w-3.5 h-3.5" />, category: "data" },

    // System, Memory & Tools
    { id: "memory", label: "AI Memory", icon: <Brain className="w-3.5 h-3.5" />, category: "system" },
    { id: "mcp", label: "MCP & Automation", icon: <Gamepad2 className="w-3.5 h-3.5" />, category: "system" },
    { id: "plugins", label: "AI Plugins", icon: <Cpu className="w-3.5 h-3.5" />, category: "system" },
    { id: "evolution", label: "System HUD", icon: <Activity className="w-3.5 h-3.5" />, category: "system" },
    { id: "security", label: "Security & Privacy", icon: <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />, category: "system" },
  ];

  const categories: Array<{ id: NavCategory; label: string }> = [
    { id: "all", label: "All" },
    { id: "core", label: "Core AI" },
    { id: "google", label: "Google & Keep" },
    { id: "data", label: "Science & Market" },
    { id: "system", label: "Security & Sys" },
  ];

  const filteredItems =
    selectedGroup === "all"
      ? navItems
      : navItems.filter((item) => item.category === selectedGroup || item.id === activeTab);

  const pinnedSet = new Set(pinnedTabs);
  const visibleItems = [
    ...filteredItems.filter((item) => item.id === "dashboard"),
    ...filteredItems.filter((item) => item.id !== "dashboard" && pinnedSet.has(item.id)),
    ...filteredItems.filter((item) => item.id !== "dashboard" && !pinnedSet.has(item.id)),
  ];
  const isActivePinned = pinnedSet.has(activeTab);

  return (
    <header className="sticky top-0 z-50 backdrop-blur-xl bg-white/90 dark:bg-slate-950/90 border-b border-slate-200 dark:border-slate-800/80 shrink-0">
      {/* Studio Top Bar */}
      <div className="px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2 text-xs border-b border-slate-200 dark:border-slate-900 bg-slate-50/80 dark:bg-slate-900/40">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab("dashboard")}
            className="flex items-center gap-1.5 sm:gap-2 font-bold tracking-tight text-cyan-600 dark:text-cyan-400 shrink-0 hover:opacity-90 transition"
          >
            <span className="p-1 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-cyan-600 dark:text-cyan-300">
              <Zap className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs sm:text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              SARVAGYA <span className="text-cyan-600 dark:text-cyan-400">AI</span>
            </span>
          </button>

          {/* Workspace Group Filter */}
          <div className="hidden lg:flex items-center gap-1 pl-2 border-l border-slate-200 dark:border-slate-800 shrink-0">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedGroup(cat.id)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition ${
                  selectedGroup === cat.id
                    ? "bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/40 border border-transparent"
                }`}
              >
                {cat.label}
              </button>
            ))}
            {activeTab !== "dashboard" && (
              <button
                type="button"
                onClick={togglePinActiveTab}
                aria-pressed={isActivePinned}
                title={isActivePinned ? "Unpin current workspace tab" : "Pin current workspace tab to front"}
                className={`ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 border transition ${
                  isActivePinned
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border-transparent hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <Pin className="w-3 h-3" />
                <span>{isActivePinned ? "Pinned" : "Pin Tab"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Right Action Controls */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {activeTab !== "dashboard" && (
            <button
              type="button"
              onClick={togglePinActiveTab}
              aria-pressed={isActivePinned}
              aria-label={isActivePinned ? "Unpin current workspace tab" : "Pin current workspace tab"}
              title={isActivePinned ? "Unpin current workspace tab" : "Pin current workspace tab to front"}
              className={`lg:hidden flex items-center justify-center p-1.5 rounded-md border text-xs font-medium shrink-0 transition ${
                isActivePinned
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                  : "bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700/80"
              }`}
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
          )}
          <span
            data-testid="navbar-datetime"
            className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap"
            title="Live localized system date and time"
          >
            <Clock className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
            <span>{nowLabel}</span>
          </span>

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={`Theme mode: ${themePreference}. Click to cycle`}
              title={`Theme: ${themePreference} (click to cycle Dark / Light / System)`}
              className="flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700/80 text-xs font-medium whitespace-nowrap shrink-0 transition"
            >
              {themePreference === "system" ? (
                <Laptop className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              ) : theme === "dark" ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-indigo-600" />
              )}
              <span className="hidden 2xl:inline text-[11px] capitalize">{themePreference}</span>
            </button>
          )}

          {onOpenCommandCenter && (
            <button
              type="button"
              onClick={onOpenCommandCenter}
              className="flex items-center gap-1.5 px-1.5 sm:px-2 py-1 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-cyan-700 dark:text-cyan-300 border border-slate-200 dark:border-slate-700/80 text-xs font-medium whitespace-nowrap shrink-0 transition"
              title="Open Command Center (Cmd+K)"
            >
              <Terminal className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span className="hidden 2xl:inline">Command</span>
              <kbd className="hidden md:inline px-1 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400">
                ⌘K
              </kbd>
            </button>
          )}

          {onOpenModelDrawer && (
            <button
              type="button"
              onClick={onOpenModelDrawer}
              className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700/80 text-xs font-medium whitespace-nowrap shrink-0 transition"
              title="Model & Inference Parameters"
            >
              <Cpu className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span className="hidden md:inline font-mono text-[11px] max-w-[185px] truncate">{selectedModel}</span>
            </button>
          )}

          {onOpenWritingTools && (
            <button
              type="button"
              onClick={onOpenWritingTools}
              aria-label="Writing Tools"
              title="Apple Intelligence Writing Tools"
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-indigo-600 dark:text-indigo-300 border border-slate-200 dark:border-slate-700/80 text-xs font-medium whitespace-nowrap shrink-0 transition"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">Writing Tools</span>
            </button>
          )}

          {onToggleSiriAura && (
            <button
              type="button"
              onClick={onToggleSiriAura}
              aria-label="Toggle Siri Voice Aura"
              title="Activate Voice & Siri Glowing Aura"
              className={`flex items-center gap-1 px-2 py-1 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 transition ${
                isSiriAuraActive
                  ? "bg-gradient-to-r from-cyan-500/20 via-fuchsia-500/20 to-amber-500/20 border-fuchsia-400 text-fuchsia-600 dark:text-fuchsia-300"
                  : "bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700/80"
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">{isSiriAuraActive ? "Listening" : "Voice"}</span>
            </button>
          )}

          {onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Open Notifications"
              title="Notification Center"
              className="relative flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700/80 text-xs font-medium whitespace-nowrap shrink-0 transition"
            >
              <Bell className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              {unreadNotificationCount > 0 && (
                <span className="font-mono tabular-nums text-[10px] font-bold px-1 rounded bg-rose-500 text-white">
                  {unreadNotificationCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={toggleSoundscape}
            className={`hidden md:flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition ${
              isSoundscapeActive
                ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40"
                : "bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700/80"
            }`}
            title="Toggle Web Audio Binaural Focus Frequency"
          >
            <Headphones className="w-3.5 h-3.5" />
            <span className="hidden xl:inline text-[11px]">{profile.brainwaveProfile}</span>
          </button>

          {/* Unified Google Account Control */}
          {user ? (
            <div className="flex items-center gap-1.5 pl-1.5 border-l border-slate-200 dark:border-slate-800 shrink-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || "Account"}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full border border-cyan-500/40"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-[11px] font-bold text-cyan-700 dark:text-cyan-300">
                  {(user.displayName || user.email || "U")[0].toUpperCase()}
                </div>
              )}
              <span className="hidden md:inline text-xs font-medium text-slate-800 dark:text-slate-200 truncate max-w-[110px]">
                {user.displayName || user.email}
              </span>
              <button
                type="button"
                onClick={signOut}
                title="Sign out of Google Workspace & Firebase"
                className="p-1 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-rose-500 border border-slate-200 dark:border-slate-800 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signIn()}
              disabled={isAuthLoading}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-xs font-semibold whitespace-nowrap shrink-0 transition"
              title="Sign in with Google for Cloud Sync"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isAuthLoading ? "Signing in..." : "Sign in"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Module Navigation Bar */}
      <div className="relative flex items-center">
        {canScrollLeft && (
          <>
            <button
              type="button"
              onClick={() => navRef.current?.scrollBy({ left: -260, behavior: "smooth" })}
              aria-label="Scroll navigation tabs left"
              title="Previous workspace tabs"
              className="relative z-10 px-2 py-1.5 text-slate-500 dark:text-slate-400 hover:text-cyan-600 dark:hover:text-cyan-400 border-r border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-slate-950/95 shrink-0 transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-8 top-0 bottom-0 w-7 bg-gradient-to-r from-white dark:from-slate-950 to-transparent z-[5]"
            />
          </>
        )}
        <nav
          ref={navRef}
          aria-label="Workspace modules"
          className="flex-1 min-w-0 px-3 sm:px-4 py-1.5 overflow-x-auto scrollbar-none flex items-center gap-1"
        >
          {visibleItems.map((item) => {
            const isActive = activeTab === item.id;
            const isPinned = pinnedSet.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
                  isActive
                    ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60 border border-transparent"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {isPinned && (
                  <Pin className="w-2.5 h-2.5 text-amber-500 shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </nav>
        {canScrollRight && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-8 top-0 bottom-0 w-7 bg-gradient-to-l from-white dark:from-slate-950 to-transparent z-[5]"
            />
            <button
              type="button"
              onClick={() => navRef.current?.scrollBy({ left: 260, behavior: "smooth" })}
              aria-label="Scroll navigation tabs right"
              title="More workspace tabs"
              className="relative z-10 px-2 py-1.5 text-slate-500 dark:text-slate-400 hover:text-cyan-600 dark:hover:text-cyan-400 border-l border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-slate-950/95 shrink-0 transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>
    </header>
  );
};
