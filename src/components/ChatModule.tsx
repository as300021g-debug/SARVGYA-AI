import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Sparkles,
  ArrowDown,
  Globe,
  Settings,
  Menu,
  ChevronRight,
  Zap,
  Brain,
  Code2,
  BookOpen,
  Calendar,
  Lightbulb,
  Download,
  EyeOff,
  FolderKanban,
  SlidersHorizontal,
} from "lucide-react";
import {
  AccessibilitySettings,
  ChatAttachment,
  ChatMessage,
  ActiveTab,
  ConversationSession,
  ArtifactItem,
  UserProfile,
  ModelParameters,
} from "../types";
import { Sidebar } from "./chat/Sidebar";
import { ModelSelector, ModelMode, MODEL_OPTIONS } from "./chat/ModelSelector";
import { MessageItem } from "./chat/MessageItem";
import { ChatInput } from "./chat/ChatInput";
import { ArtifactPanel } from "./chat/ArtifactPanel";
import { VoiceWaveform } from "./chat/VoiceWaveform";
import { SettingsModal } from "./chat/SettingsModal";
import { authFetch } from "../lib/authFetch";
import { ExploreGPTsModal } from "./chat/ExploreGPTsModal";
import { AstraWorkspace, AstraEngineMode } from "./chat/AstraWorkspace";
import { ProjectsDrawer } from "./chat/ProjectsDrawer";
import { MemoryVaultModal } from "./chat/MemoryVaultModal";
import { useFirebase } from "../lib/FirebaseContext";
import { formatChatNoteTitle } from "../lib/keepUtils";
import { AI_SPECIALIZED_MODES, getAIModeById } from "../data/aiModes";
import {
  ResponseStyleId,
  RESPONSE_STYLE_OPTIONS,
  buildContinuePrompt,
  parseChatErrorPayload,
  persistableConversations,
} from "../lib/chatUtils";
import {
  buildProjectSystemContext,
  ClaudeProject,
  ReasoningEffortLevel,
  SpeedTierLevel,
} from "../lib/omniverseUtils";
import { AccentColorId, ThemePreference } from "../lib/themeUtils";
import { sanitizeLegacyModelId } from "../lib/honestyRegistry";

interface ChatModuleProps {
  onNavigateTab: (tab: ActiveTab) => void;
  initialAstraMode?: boolean;
  modelParams?: ModelParameters;
  onUpdateModelParams?: (updates: Partial<ModelParameters>) => void;
  userProfile?: UserProfile;
  themePreference?: ThemePreference;
  resolvedTheme?: "dark" | "light";
  onSelectThemePreference?: (t: ThemePreference) => void;
  accentColor?: AccentColorId;
  onSelectAccentColor?: (a: AccentColorId) => void;
  pendingPrompt?: string | null;
  onClearPendingPrompt?: () => void;
  pendingChatId?: string | null;
  onClearPendingChatId?: () => void;
  accessibility?: AccessibilitySettings;
  onUpdateAccessibility?: (updates: Partial<AccessibilitySettings>) => void;
}

const STORAGE_CHATS_KEY = "sarvagya_chat_sessions_v3";
const STORAGE_ACTIVE_CHAT_KEY = "sarvagya_active_chat_id_v3";
const STORAGE_PROJECTS_KEY = "sarvagya_claude_projects_v1";
const STORAGE_ACTIVE_PROJECT_KEY = "sarvagya_active_project_id_v1";

export const ChatModule: React.FC<ChatModuleProps> = ({
  onNavigateTab,
  initialAstraMode = false,
  modelParams: externalModelParams,
  onUpdateModelParams,
  userProfile: externalUserProfile,
  themePreference: externalThemePreference,
  resolvedTheme: externalResolvedTheme,
  onSelectThemePreference,
  accentColor = "cyan",
  onSelectAccentColor,
  pendingPrompt,
  onClearPendingPrompt,
  pendingChatId,
  onClearPendingChatId,
  accessibility,
  onUpdateAccessibility,
}) => {
  const { user: firebaseUser, saveNoteToKeep, syncChatMessage } = useFirebase();
  const [isAstraModeView, setIsAstraModeView] = useState<boolean>(initialAstraMode);
  const [keepToast, setKeepToast] = useState<{ title: string } | null>(null);

  useEffect(() => {
    setIsAstraModeView(initialAstraMode);
  }, [initialAstraMode]);

  const handleSaveMessageToKeep = useCallback(
    async (msg: ChatMessage) => {
      if (!msg.content.trim()) return;
      const saved = await saveNoteToKeep({
        title: formatChatNoteTitle(msg.content, msg.modelUsed),
        content: msg.content,
        color: "fog",
        labels: msg.modelUsed ? `AI Chat, ${msg.modelUsed}` : "AI Chat",
        pinned: false,
      });
      setKeepToast({ title: saved.title });
      setTimeout(() => {
        setKeepToast((prev) => (prev?.title === saved.title ? null : prev));
      }, 4500);
    },
    [saveNoteToKeep]
  );
  // 1. Multi-Conversation State
  const [conversations, setConversations] = useState<ConversationSession[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CHATS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((c: any) => ({
            ...c,
            model: sanitizeLegacyModelId(c?.model),
          }));
        }
      }
    } catch {}
    // Default initial conversation
    const initialId = `chat-${Date.now()}`;
    return [
      {
        id: initialId,
        title: "Welcome to SARVAGYA AI",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: [
          {
            id: "msg-welcome",
            role: "model",
            content: `Hello! I am **SARVAGYA AI**, your unified personal intelligence platform.

How can I assist you with your project, software, or inquiry today?`,
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            modelUsed: "gemini-4-hydrogen",
          },
        ],
        model: "gemini-4-hydrogen",
        mode: "gemini_4_hydrogen",
        pinned: true,
      },
    ];
  });

  const [activeChatId, setActiveChatId] = useState<string>(() => {
    const savedId = localStorage.getItem(STORAGE_ACTIVE_CHAT_KEY);
    if (savedId && conversations.some((c) => c.id === savedId)) {
      return savedId;
    }
    return conversations[0]?.id ?? `chat-${Date.now()}`;
  });

  // Current Active Conversation
  const activeChat = conversations.find((c) => c.id === activeChatId) || conversations[0];
  const messages = activeChat?.messages || [];

  // Keep activeChatId synchronized with an existing conversation
  useEffect(() => {
    if (conversations.length > 0 && !conversations.some((c) => c.id === activeChatId)) {
      setActiveChatId(conversations[0].id);
    }
  }, [conversations, activeChatId]);

  // Persist non-temporary conversations to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CHATS_KEY, JSON.stringify(persistableConversations(conversations)));
    } catch {}
  }, [conversations]);

  useEffect(() => {
    try {
      if (activeChat && !activeChat.temporary) {
        localStorage.setItem(STORAGE_ACTIVE_CHAT_KEY, activeChatId);
      }
    } catch {}
  }, [activeChatId, activeChat]);

  // Switch active conversation when routed from Universal Search (Cmd+K)
  useEffect(() => {
    if (pendingChatId && conversations.some((c) => c.id === pendingChatId)) {
      setActiveChatId(pendingChatId);
      setSelectedArtifact(null);
      onClearPendingChatId?.();
    }
  }, [pendingChatId, conversations, onClearPendingChatId]);

  // 2. Chat Input & Model States
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [selectedMode, setSelectedMode] = useState<ModelMode>("auto");
  const [selectedAIMode, setSelectedAIMode] = useState<string>("general");
  const [responseStyle, setResponseStyle] = useState<ResponseStyleId>("balanced");
  const [selectedModel, setSelectedModel] = useState<string>("gemini-4-hydrogen");
  const [chatMode, setChatMode] = useState<"quick" | "deep" | "live_verified">("live_verified");
  const [enableSearch, setEnableSearch] = useState<boolean>(true);
  const [strictWebOnly, setStrictWebOnly] = useState<boolean>(false);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);

  // 3. UI Layout & Modals
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 1024 : false
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isExploreGPTsOpen, setIsExploreGPTsOpen] = useState<boolean>(false);
  const [isProjectsOpen, setIsProjectsOpen] = useState<boolean>(false);
  const [isMemoryVaultOpen, setIsMemoryVaultOpen] = useState<boolean>(false);
  const [activePersona, setActivePersona] = useState<
    "gemini" | "chatgpt" | "claude" | "apple_siri" | "galaxy_ai" | "alexa"
  >("gemini");
  const [projects, setProjects] = useState<ClaudeProject[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PROJECTS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_ACTIVE_PROJECT_KEY);
    } catch {
      return null;
    }
  });
  const [selectedArtifact, setSelectedArtifact] = useState<ArtifactItem | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(projects));
    } catch {}
  }, [projects]);

  useEffect(() => {
    try {
      if (activeProjectId) localStorage.setItem(STORAGE_ACTIVE_PROJECT_KEY, activeProjectId);
      else localStorage.removeItem(STORAGE_ACTIVE_PROJECT_KEY);
    } catch {}
  }, [activeProjectId]);

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;

  // 4. Voice Assistant, Neural TTS & Astra Engine State
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [astraEngine, setAstraEngine] = useState<AstraEngineMode>("gemini_deep");
  const [openaiConfigured, setOpenaiConfigured] = useState<boolean>(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState<boolean>(false);
  const mobileToolsRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const sentAttachmentsRef = useRef<Record<string, ChatAttachment[]>>({});

  useEffect(() => {
    fetch("/api/models/providers")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const isOpenaiOk = Boolean(data?.providers?.astra?.isConfigured);
        setOpenaiConfigured(isOpenaiOk);
        if (isOpenaiOk) {
          setAstraEngine("openai_astra");
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!mobileToolsOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (mobileToolsRef.current && !mobileToolsRef.current.contains(e.target as Node)) {
        setMobileToolsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileToolsOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [mobileToolsOpen]);

  // 5. User Profile & Settings
  const [localThemePref, setLocalThemePref] = useState<ThemePreference>("dark");
  const effectiveThemePref: ThemePreference = externalThemePreference ?? localThemePref;
  const effectiveResolvedTheme: "dark" | "light" =
    externalResolvedTheme ?? (effectiveThemePref === "light" ? "light" : "dark");
  const handleSelectThemePref = (nextPref: ThemePreference) => {
    if (onSelectThemePreference) {
      onSelectThemePreference(nextPref);
    } else {
      setLocalThemePref(nextPref);
    }
  };
  const [fontStyle, setFontStyle] = useState<"sans" | "serif">("sans");
  const [backupStatus, setBackupStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [internalModelParams, setInternalModelParams] = useState<ModelParameters>(() => {
    const saved = localStorage.getItem("sarvagya_model_params");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          maxOutputTokens: 8192,
          ...parsed,
          model: sanitizeLegacyModelId(parsed?.model),
        };
      } catch {}
    }
    return {
      model: "gemini-4-hydrogen",
      temperature: 0.7,
      topP: 0.95,
      maxOutputTokens: 8192,
      thinkingBudget: 2048,
      systemInstruction: "You are SARVAGYA AI, a unified multimodal intelligence assistant.",
      deepThinkingEnabled: true,
      searchGroundingEnabled: true,
      activePersona: "MENTOR",
    };
  });

  const modelParams = externalModelParams ?? internalModelParams;
  const updateModelParams = useCallback(
    (updates: Partial<ModelParameters>) => {
      if (onUpdateModelParams) {
        onUpdateModelParams(updates);
      } else {
        setInternalModelParams((p) => {
          const next = { ...p, ...updates };
          try {
            localStorage.setItem("sarvagya_model_params", JSON.stringify(next));
          } catch {}
          return next;
        });
      }
      if (updates.searchGroundingEnabled !== undefined) {
        setEnableSearch(updates.searchGroundingEnabled);
      }
      if (updates.model) {
        setSelectedModel(updates.model);
      }
    },
    [onUpdateModelParams]
  );

  useEffect(() => {
    if (externalModelParams?.searchGroundingEnabled !== undefined) {
      setEnableSearch(externalModelParams.searchGroundingEnabled);
    }
  }, [externalModelParams?.searchGroundingEnabled]);

  useEffect(() => {
    if (externalModelParams?.model && externalModelParams.model !== "auto") {
      setSelectedModel(externalModelParams.model);
    }
  }, [externalModelParams?.model]);

  const [localUserProfile, setLocalUserProfile] = useState<UserProfile>({
    name: "Sarvagya Commander",
    avatar: "⚡",
    theme: "dark",
    goal: "Grounded Multi-Model Intelligence & Automation",
    interests: "Engineering, Mathematics, AI, Science",
    created: new Date().toISOString(),
    learningStyle: "Interactive Multi-Model",
    pacing: "Adaptive",
    allowGoogleSearch: true,
    allowOfficeFeed: false,
    allowSelfUpdates: true,
    communicationStyle: "Analytical & Concise",
    interactionCount: 0,
    brainwaveProfile: "Beta",
    soundscapeEnabled: false,
    soundscapeVolume: 0.35,
    pinnedApps: ["workspace", "stocks", "creative"],
  });

  useEffect(() => {
    if (externalUserProfile || !firebaseUser) return;
    authFetch("/api/user/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.name) {
          setLocalUserProfile((prev) => ({ ...prev, ...data }));
        }
      })
      .catch(() => {});
  }, [externalUserProfile, firebaseUser]);

  const userProfile = externalUserProfile ?? localUserProfile;

  // Handle Scroll to Bottom Detection
  const handleScroll = () => {
    if (!scrollContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 150;
    setShowScrollBottom(!isAtBottom);
  };

  const scrollToBottom = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isStreaming]);

  // Collapse sidebar automatically when viewport shrinks below desktop breakpoint
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 1024) {
        setIsSidebarCollapsed(true);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const handleNewChatRef = useRef<() => void>(() => {});

  // Keyboard Shortcuts (Cmd+Shift+O for New Chat, Cmd+B for Sidebar; Cmd+K reserved for Universal Command Center)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        handleNewChatRef.current();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setIsSidebarCollapsed((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Web Speech API Voice Recognition
  useEffect(() => {
    if (!("webkitSpeechRecognition" in window) && !("SpeechRecognition" in window)) {
      return;
    }

    const SpeechRecognitionClass = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const recognition = new SpeechRecognitionClass();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onresult = (event: any) => {
      let finalTranscript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        }
      }
      if (finalTranscript) {
        setInput((prev) => (prev ? `${prev} ${finalTranscript}` : finalTranscript));
        setIsListening(false);
      }
    };

    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
  }, []);

  const toggleVoiceListen = () => {
    if (!recognitionRef.current) {
      console.warn("Web Speech API is not supported in this browser environment.");
      return;
    }
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      try {
        recognitionRef.current.start();
        setIsListening(true);
      } catch {
        setIsListening(false);
      }
    }
  };

  // Neural Text-To-Speech (/api/tts with Web Speech fallback)
  const handleStopTTS = useCallback(() => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.pause();
        ttsAudioRef.current.src = "";
      } catch {}
      ttsAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setSpeakingMessageId(null);
  }, []);

  useEffect(() => {
    return () => {
      handleStopTTS();
    };
  }, [handleStopTTS]);

  const handlePlayTTS = useCallback(
    async (text: string, msgId?: string) => {
      const cleanText = text.replace(/[`*#_]/g, "").trim().slice(0, 1200);
      if (!cleanText) return;

      handleStopTTS();
      setIsSpeaking(true);
      setSpeakingMessageId(msgId || null);

      const fallbackBrowserSpeech = () => {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          try {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(cleanText);
            utterance.rate = 1.05;
            utterance.pitch = 1.0;
            utterance.onend = () => {
              setIsSpeaking(false);
              setSpeakingMessageId(null);
            };
            utterance.onerror = () => {
              setIsSpeaking(false);
              setSpeakingMessageId(null);
            };
            window.speechSynthesis.speak(utterance);
            return;
          } catch {}
        }
        setIsSpeaking(false);
        setSpeakingMessageId(null);
      };

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      try {
        const res = await authFetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ text: cleanText, voice: "Kore" }),
        });
        if (!res.ok) {
          fallbackBrowserSpeech();
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!data?.audioBase64 || controller.signal.aborted) {
          if (!controller.signal.aborted) fallbackBrowserSpeech();
          return;
        }
        const mime = data.mimeType || "audio/wav";
        const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
        ttsAudioRef.current = audio;
        audio.onended = () => {
          ttsAudioRef.current = null;
          setIsSpeaking(false);
          setSpeakingMessageId(null);
        };
        audio.onerror = () => {
          ttsAudioRef.current = null;
          fallbackBrowserSpeech();
        };
        await audio.play();
      } catch (err: any) {
        if (err?.name === "AbortError") {
          return;
        }
        fallbackBrowserSpeech();
      } finally {
        if (ttsAbortRef.current === controller) {
          ttsAbortRef.current = null;
        }
      }
    },
    [handleStopTTS]
  );

  // Conversation Management Handlers
  const handleNewChat = (isTemporary = false) => {
    handleStopTTS();
    const newId = `${isTemporary ? "priv" : "chat"}-${Date.now()}`;
    const newSession: ConversationSession = {
      id: newId,
      title: isTemporary ? "Private Temporary Chat" : "New Conversation",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
      model: selectedModel,
      mode: selectedMode,
      temporary: isTemporary || undefined,
    };
    setConversations((prev) => [newSession, ...prev]);
    setActiveChatId(newId);
    setInput("");
    setAttachments([]);
    setSelectedArtifact(null);
  };
  handleNewChatRef.current = () => handleNewChat(false);

  const handleDeleteChat = (id: string) => {
    handleStopTTS();
    if (activeChatId === id && abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
    const filtered = conversations.filter((c) => c.id !== id);
    if (filtered.length === 0) {
      const freshId = `chat-${Date.now()}`;
      const freshSession: ConversationSession = {
        id: freshId,
        title: "New Conversation",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: [],
        model: "gemini-4-hydrogen",
        mode: "gemini_4_hydrogen",
      };
      setConversations([freshSession]);
      setActiveChatId(freshId);
      setSelectedArtifact(null);
      return;
    }

    setConversations(filtered);
    if (activeChatId === id) {
      setActiveChatId(filtered[0].id);
      setSelectedArtifact(null);
    }
  };

  const handleRenameChat = (id: string, newTitle: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title: newTitle, updatedAt: Date.now() } : c))
    );
  };

  const handleTogglePinChat = (id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c))
    );
  };

  const handleToggleStarChat = (id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, starred: !c.starred } : c))
    );
  };

  const handleSetChatFolder = (id: string, folder: string | undefined) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, folder, updatedAt: Date.now() } : c))
    );
  };

  const handleToggleArchiveChat = (id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, archived: !c.archived, updatedAt: Date.now() } : c))
    );
  };

  const handleClearAllChats = () => {
    handleStopTTS();
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
    sentAttachmentsRef.current = {};
    const freshId = `chat-${Date.now()}`;
    const freshSession: ConversationSession = {
      id: freshId,
      title: "New Conversation",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
      model: "gemini-4-hydrogen",
      mode: "gemini_4_hydrogen",
    };
    setConversations([freshSession]);
    setActiveChatId(freshId);
    localStorage.removeItem(STORAGE_CHATS_KEY);
  };

  const handleExportActiveChat = (format: "md" | "json") => {
    if (!activeChat) return;
    let content = "";
    let mime = "text/markdown";
    let ext = "md";
    if (format === "json") {
      content = JSON.stringify(activeChat, null, 2);
      mime = "application/json";
      ext = "json";
    } else {
      const header = `# ${activeChat.title}\nExported: ${new Date().toISOString()} · Mode: ${getAIModeById(selectedAIMode).label}\n\n---\n\n`;
      const body = activeChat.messages
        .map((m) => `### ${m.role === "user" ? "User" : `SARVAGYA (${m.modelUsed || "Gemini"})`} — ${m.timestamp}\n\n${m.content}\n`)
        .join("\n---\n\n");
      content = header + body;
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(activeChat.title || "conversation").toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40)}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Stop Streaming Generation
  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
  };

  // Send Message & Stream Response
  const handleSendMessage = async (
    overrideText?: string,
    overrideAttachments?: any[],
    overrideDepth?: "rapid" | "deep" | "master",
    allowFallbackOverride?: boolean,
    baseMessagesOverride?: ChatMessage[],
    overrideEffort?: ReasoningEffortLevel,
    overrideSpeedTier?: SpeedTierLevel
  ) => {
    const rawText = (overrideText !== undefined ? overrideText : input).trim();
    const activeAtts = overrideAttachments !== undefined ? overrideAttachments : attachments;

    if (!rawText && activeAtts.length === 0) return;
    if (isStreaming) return;

    const targetChatId = activeChat?.id || activeChatId;
    const isTemporaryChat = Boolean(activeChat?.temporary);
    const baseMessages = baseMessagesOverride ?? messages;
    const userText = rawText;
    const nowTimeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    // Build user message
    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      role: "user",
      content: userText || (activeAtts.length > 0 ? `[Attached ${activeAtts.length} File(s)]` : ""),
      timestamp: nowTimeStr,
      attachments:
        activeAtts.length > 0
          ? activeAtts.map((a) => ({ name: a.name, mimeType: a.mimeType, kind: a.kind }))
          : undefined,
    };
    if (activeAtts.length > 0) {
      sentAttachmentsRef.current[userMsg.id] = activeAtts;
    }

    const activeModeForRequest = isAstraModeView
      ? astraEngine === "openai_astra"
        ? "astra"
        : "auto"
      : selectedMode;
    const activeModelForRequest = isAstraModeView
      ? astraEngine === "openai_astra"
        ? "gpt-4o"
        : "auto"
      : selectedMode === "auto"
      ? chatMode === "quick"
        ? "gemini-3.5-flash-lite"
        : "auto"
      : sanitizeLegacyModelId(selectedModel);
    const isGeminiOrAutoRequest =
      activeModelForRequest === "auto" || activeModelForRequest.toLowerCase().startsWith("gemini");
    const effectiveAllowFallback =
      allowFallbackOverride !== undefined
        ? allowFallbackOverride
        : isGeminiOrAutoRequest
        ? true
        : Boolean(modelParams.allowPersonaFallback);

    // Placeholder model message
    const aiMsgId = `msg-${Date.now() + 1}`;
    const initialAiMsg: ChatMessage = {
      id: aiMsgId,
      role: "model",
      content: "",
      timestamp: nowTimeStr,
      modelUsed: activeModelForRequest === "auto" ? selectedModel : activeModelForRequest,
    };

    // Auto-title conversation on first message
    const isFirstUserMessage =
      baseMessages.length === 0 || (baseMessages.length === 1 && baseMessages[0].role === "model");
    const newChatTitle = isFirstUserMessage
      ? (isTemporaryChat ? "Private: " : "") + (userText.slice(0, 32).trim() || "New Discussion")
      : activeChat?.title || "New Discussion";

    // Update conversation state with user + empty AI message
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id === targetChatId) {
          return {
            ...c,
            title: newChatTitle,
            updatedAt: Date.now(),
            messages: [...baseMessages, userMsg, initialAiMsg],
          };
        }
        return c;
      })
    );

    setInput("");
    setAttachments([]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let accumulatedContent = "";
    let finalModel = activeModelForRequest === "auto" ? selectedModel : activeModelForRequest;
    let finalSources: Array<{ title: string; uri: string }> = [];
    let finalWebSearchQueries: string[] = [];
    let finalSearchSuggestions: Array<{ label: string; url: string }> = [];
    let fallbackUsedMeta = false;
    let emulatedViaGeminiMeta = false;
    let isQuotaFallbackMeta = false;
    let isErrorMeta = false;
    let requestedModelMeta: string | undefined = activeModelForRequest;
    let actualProviderMeta: string | undefined = undefined;
    let requiresApiKeyMeta = false;
    let canFallbackMeta = false;
    let structuredErrorHandled = false;

    const projectContext = buildProjectSystemContext(activeProject);
    const mergedSystemInstruction = [modelParams.systemInstruction, projectContext]
      .filter(Boolean)
      .join("\n\n");

    const applyParsedError = (
      payload: Record<string, any> | null | undefined,
      httpStatus?: number,
      defaultMessage?: string
    ) => {
      const meta = parseChatErrorPayload(payload, {
        httpStatus,
        fallbackModel: activeModelForRequest,
        defaultMessage,
      });
      requiresApiKeyMeta = meta.requiresApiKey;
      canFallbackMeta = meta.canFallback;
      isErrorMeta = meta.isError;
      if (meta.requestedModel) requestedModelMeta = meta.requestedModel;
      if (meta.modelUsed) finalModel = meta.modelUsed;
      if (meta.provider) actualProviderMeta = meta.provider;
      accumulatedContent = meta.message;
      structuredErrorHandled = true;
    };

    try {
      const res = await authFetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          message: userText,
          messages: [...baseMessages, userMsg],
          model: activeModelForRequest,
          mode: activeModeForRequest,
          chatMode,
          assistant: activePersona,
          aiMode: selectedAIMode,
          responseStyle,
          allowFallback: effectiveAllowFallback,
          temporary: isTemporaryChat,
          enableSearch,
          strictWebOnly,
          temperature: modelParams.temperature,
          topP: modelParams.topP,
          maxOutputTokens: modelParams.maxOutputTokens,
          systemInstruction: mergedSystemInstruction,
          depthMode: overrideDepth || (chatMode === "deep" || selectedMode === "thinking" ? "deep" : "standard"),
          reasoningEffort: overrideEffort,
          speedTier: overrideSpeedTier,
          attachments: activeAtts,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        applyParsedError(errJson, res.status, `HTTP ${res.status}: Failed to reach chat service`);
      } else if (!res.body) {
        throw new Error(`HTTP ${res.status}: Empty stream body from chat service`);
      } else {
        const reader = res.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";

        const processSseFrame = (frame: string) => {
          const frameLines = frame.split(/\r?\n/);
          for (const rawLine of frameLines) {
            if (!rawLine.startsWith("data:")) continue;
            const payloadStr = rawLine.slice(5).trim();
            if (!payloadStr || payloadStr === "[DONE]") continue;
            let parsed: any = null;
            try {
              parsed = JSON.parse(payloadStr);
            } catch {
              continue;
            }
            if (parsed.error) {
              applyParsedError(
                parsed,
                parsed.code === "STRICT_WEB_GATEKEEPER_BLOCKED" ? 422 : parsed.requiresApiKey ? 424 : 503
              );
              return;
            }
            if (parsed.chunk) {
              accumulatedContent += parsed.chunk;
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === targetChatId
                    ? {
                        ...c,
                        messages: c.messages.map((m) =>
                          m.id === aiMsgId ? { ...m, content: accumulatedContent } : m
                        ),
                      }
                    : c
                )
              );
            }
            if (parsed.reply && !accumulatedContent.trim()) {
              accumulatedContent = parsed.reply;
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === targetChatId
                    ? {
                        ...c,
                        messages: c.messages.map((m) =>
                          m.id === aiMsgId ? { ...m, content: accumulatedContent } : m
                        ),
                      }
                    : c
                )
              );
            }
            if (parsed.modelUsed) finalModel = parsed.modelUsed;
            if (parsed.requestedModel) requestedModelMeta = parsed.requestedModel;
            if (parsed.provider) actualProviderMeta = parsed.provider;
            if (parsed.fallbackUsed !== undefined) fallbackUsedMeta = Boolean(parsed.fallbackUsed);
            if (parsed.emulatedViaGemini !== undefined) emulatedViaGeminiMeta = Boolean(parsed.emulatedViaGemini);
            if (parsed.isQuotaFallback !== undefined) isQuotaFallbackMeta = Boolean(parsed.isQuotaFallback);
            if (parsed.sources && Array.isArray(parsed.sources)) finalSources = parsed.sources;
            if (parsed.webSearchQueries && Array.isArray(parsed.webSearchQueries)) {
              finalWebSearchQueries = parsed.webSearchQueries;
            }
            if (parsed.searchSuggestions && Array.isArray(parsed.searchSuggestions)) {
              finalSearchSuggestions = parsed.searchSuggestions;
            }
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            buffer += decoder.decode();
            if (buffer.trim()) {
              processSseFrame(buffer);
              buffer = "";
            }
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() || "";

          for (const frame of frames) {
            if (frame.trim()) {
              processSseFrame(frame);
            }
          }
          if (structuredErrorHandled) break;
        }

        // If stream ended empty without a structured error, call non-streaming fallback
        if (!structuredErrorHandled && !accumulatedContent.trim()) {
          const fallbackRes = await authFetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              message: userText,
              messages: [...baseMessages, userMsg],
              model: activeModelForRequest,
              mode: activeModeForRequest,
              chatMode,
              assistant: activePersona,
              aiMode: selectedAIMode,
              responseStyle,
              allowFallback: effectiveAllowFallback,
              temporary: isTemporaryChat,
              enableSearch,
              strictWebOnly,
              temperature: modelParams.temperature,
              topP: modelParams.topP,
              maxOutputTokens: modelParams.maxOutputTokens,
              systemInstruction: mergedSystemInstruction,
              depthMode: overrideDepth || (chatMode === "deep" || selectedMode === "thinking" ? "deep" : "standard"),
              reasoningEffort: overrideEffort,
              speedTier: overrideSpeedTier,
              attachments: activeAtts,
            }),
          });
          if (!fallbackRes.ok) {
            const errJson = await fallbackRes.json().catch(() => ({}));
            applyParsedError(errJson, fallbackRes.status, `HTTP ${fallbackRes.status}`);
          } else {
            const fallbackJson = await fallbackRes.json();
            if (fallbackJson.error) {
              applyParsedError(fallbackJson, fallbackJson.requiresApiKey ? 424 : 503);
            } else {
              accumulatedContent =
                fallbackJson.reply ||
                fallbackJson.response ||
                "No answer was returned by the server. Please try again.";
              if (fallbackJson.modelUsed) finalModel = fallbackJson.modelUsed;
              if (fallbackJson.requestedModel) requestedModelMeta = fallbackJson.requestedModel;
              if (fallbackJson.provider) actualProviderMeta = fallbackJson.provider;
              if (fallbackJson.fallbackUsed !== undefined) fallbackUsedMeta = Boolean(fallbackJson.fallbackUsed);
              if (fallbackJson.emulatedViaGemini !== undefined) emulatedViaGeminiMeta = Boolean(fallbackJson.emulatedViaGemini);
              if (fallbackJson.isQuotaFallback !== undefined) isQuotaFallbackMeta = Boolean(fallbackJson.isQuotaFallback);
              if (fallbackJson.sources) finalSources = fallbackJson.sources;
              if (Array.isArray(fallbackJson.webSearchQueries)) finalWebSearchQueries = fallbackJson.webSearchQueries;
              if (Array.isArray(fallbackJson.searchSuggestions)) finalSearchSuggestions = fallbackJson.searchSuggestions;
            }
          }
        }
      }
    } catch (err: any) {
      if (err.name === "AbortError") {
        accumulatedContent += " [Generation stopped by user]";
      } else {
        isErrorMeta = true;
        accumulatedContent = `Unable to generate a response (${err?.message || "Connection error"}). Please check your connection and try again.`;
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;

      // Finalize message content & telemetry
      const finalText =
        accumulatedContent.trim() || "No answer could be generated right now. Please try again.";
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetChatId
            ? {
                ...c,
                updatedAt: Date.now(),
                messages: c.messages.map((m) =>
                  m.id === aiMsgId
                    ? {
                        ...m,
                        content: finalText,
                        modelUsed: finalModel,
                        requestedModel: requestedModelMeta,
                        actualProvider: actualProviderMeta,
                        fallbackUsed: fallbackUsedMeta,
                        emulatedViaGemini: emulatedViaGeminiMeta,
                        isQuotaFallback: isQuotaFallbackMeta,
                        isError: isErrorMeta,
                        requiresApiKey: requiresApiKeyMeta,
                        canFallback: canFallbackMeta,
                        sources: finalSources,
                        webSearchQueries: finalWebSearchQueries,
                        searchSuggestions: finalSearchSuggestions,
                        strictWebOnly,
                      }
                    : m
                ),
              }
            : c
        )
      );

      if (!isTemporaryChat) {
        syncChatMessage({
          id: userMsg.id,
          role: "user",
          content: userMsg.content,
          timestamp: new Date().toISOString(),
        }).catch(() => {});

        syncChatMessage({
          id: aiMsgId,
          role: "model",
          content: finalText,
          timestamp: new Date().toISOString(),
        }).catch(() => {});
      }
    }
  };

  // Edit User Message & Resend from that point
  const handleEditUserMessage = (msgId: string, newContent: string) => {
    const targetIdx = messages.findIndex((m) => m.id === msgId);
    if (targetIdx === -1) return;
    const sliced = messages.slice(0, targetIdx);
    const cachedAtts = sentAttachmentsRef.current[msgId];
    handleSendMessage(newContent, cachedAtts, undefined, undefined, sliced);
  };

  // Auto-dispatch pending prompt routed from external modules (e.g. Alphabet Directory -> Ask Gemini)
  const consumedPendingPromptRef = useRef<string | null>(null);
  useEffect(() => {
    const trimmed = pendingPrompt?.trim();
    if (!trimmed || isStreaming) return;
    if (consumedPendingPromptRef.current === trimmed) return;
    consumedPendingPromptRef.current = trimmed;
    onClearPendingPrompt?.();
    handleSendMessage(trimmed);
  }, [pendingPrompt, isStreaming]);

  // Regenerate Response
  const handleRegenerate = () => {
    if (messages.length < 2) return;
    let lastUserIdx = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx === -1) return;
    const lastUserMsg = messages[lastUserIdx];
    const sliced = messages.slice(0, lastUserIdx);
    const cachedAtts = sentAttachmentsRef.current[lastUserMsg.id];
    handleSendMessage(lastUserMsg.content, cachedAtts, undefined, undefined, sliced);
  };

  // Continue Last Response
  const handleContinueLastResponse = () => {
    if (isStreaming) return;
    const lastModelMsg = [...messages].reverse().find((m) => m.role === "model");
    if (!lastModelMsg) return;
    handleSendMessage(buildContinuePrompt(lastModelMsg.content));
  };

  // Retry Failed/424 Message Using Explicit Gemini Fallback
  const handleRetryWithFallback = (msgId: string) => {
    const idx = messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;
    let userIdx = -1;
    for (let i = idx - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        userIdx = i;
        break;
      }
    }
    if (userIdx === -1) return;
    const precedingUserMsg = messages[userIdx];
    const sliced = messages.slice(0, userIdx);
    const cachedAtts = sentAttachmentsRef.current[precedingUserMsg.id];
    handleSendMessage(precedingUserMsg.content, cachedAtts, undefined, true, sliced);
  };

  // Greeting Time of Day
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  };

  return (
    <div
      className={`flex flex-1 h-full w-full min-h-0 overflow-hidden [@media(max-height:560px)]:h-auto [@media(max-height:560px)]:overflow-visible relative ${
        effectiveResolvedTheme === "dark" ? "dark bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"
      } ${fontStyle === "serif" ? "font-serif" : "font-sans"}`}
    >
      {/* 1. Left Sidebar */}
      <Sidebar
        conversations={conversations}
        activeChatId={activeChatId}
        onSelectChat={(id) => {
          handleStopTTS();
          setActiveChatId(id);
          setSelectedArtifact(null);
          const targetSession = conversations.find((c) => c.id === id);
          if (targetSession?.mode && MODEL_OPTIONS.some((o) => o.id === targetSession.mode)) {
            setSelectedMode(targetSession.mode as ModelMode);
          }
          if (targetSession?.model) {
            setSelectedModel(sanitizeLegacyModelId(targetSession.model));
          }
        }}
        onNewChat={() => handleNewChat(false)}
        onNewTemporaryChat={() => handleNewChat(true)}
        onDeleteChat={handleDeleteChat}
        onRenameChat={handleRenameChat}
        onTogglePinChat={handleTogglePinChat}
        onToggleStarChat={handleToggleStarChat}
        onSetChatFolder={handleSetChatFolder}
        onToggleArchiveChat={handleToggleArchiveChat}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenExploreGPTs={() => setIsExploreGPTsOpen(true)}
        onNavigateTab={onNavigateTab}
        activeTab={isAstraModeView ? "astra" : "chat"}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        userProfile={userProfile}
        onSelectAstraMode={() => setIsAstraModeView(true)}
        onSelectStandardChat={() => setIsAstraModeView(false)}
      />

      {/* 2. Main Center Workspace: Standard Chat OR Astra Workspace */}
      {isAstraModeView ? (
        <div className="flex-1 flex flex-col h-full min-w-0 min-h-0 overflow-hidden [@media(max-height:560px)]:h-auto [@media(max-height:560px)]:overflow-visible relative">
          <AstraWorkspace
            messages={messages}
            isStreaming={isStreaming}
            input={input}
            setInput={setInput}
            onSendMessage={(text, atts, depth, effort, speed) =>
              handleSendMessage(text, atts, depth, undefined, undefined, effort, speed)
            }
            onStopGeneration={handleStopGeneration}
            onOpenArtifact={(art) => setSelectedArtifact(art)}
            onRegenerate={handleRegenerate}
            onContinue={handleContinueLastResponse}
            onRetryWithFallback={handleRetryWithFallback}
            onEditMessage={handleEditUserMessage}
            onPlayTTS={handlePlayTTS}
            onStopTTS={handleStopTTS}
            isPlayingTTS={isSpeaking}
            speakingMessageId={speakingMessageId}
            isListening={isListening}
            onToggleVoice={toggleVoiceListen}
            enableSearch={enableSearch}
            onToggleSearch={() => setEnableSearch((s) => !s)}
            onToggleSidebar={() => setIsSidebarCollapsed((prev) => !prev)}
            onSaveToKeep={handleSaveMessageToKeep}
            astraEngine={astraEngine}
            onChangeAstraEngine={setAstraEngine}
            openaiConfigured={openaiConfigured}
            onCanvasReplace={(msgId, updatedContent) => {
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === activeChat?.id
                    ? {
                        ...c,
                        messages: c.messages.map((msg) =>
                          msg.id === msgId ? { ...msg, content: updatedContent } : msg
                        ),
                      }
                    : c
                )
              );
            }}
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col h-full min-w-0 min-h-0 overflow-hidden [@media(max-height:560px)]:h-auto [@media(max-height:560px)]:overflow-visible relative">
          {/* Top Navigation Bar */}
          <header className="relative min-h-11 py-1 px-2.5 sm:px-3.5 border-b border-slate-200 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/80 backdrop-blur-xl flex items-center justify-between gap-2 z-20 shrink-0">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
              {isSidebarCollapsed && (
                <button
                  type="button"
                  onClick={() => setIsSidebarCollapsed(false)}
                  aria-label="Open conversation sidebar"
                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition shrink-0"
                  title="Expand Sidebar"
                >
                  <Menu className="w-5 h-5" />
                </button>
              )}

              {/* Model Selector Dropdown */}
              <ModelSelector
                selectedMode={selectedMode}
                onChangeMode={(mode, actualModel) => {
                  setSelectedMode(mode);
                  setSelectedModel(actualModel);
                }}
                isDark={effectiveResolvedTheme === "dark"}
                allowFallback={Boolean(modelParams.allowPersonaFallback)}
                onToggleAllowFallback={(next) => updateModelParams({ allowPersonaFallback: next })}
              />

              {/* Chat Execution Mode Switcher: Quick / Deep Reasoning / Live Verified */}
              <div
                role="group"
                aria-label="Chat Execution Mode"
                className="hidden xl:flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700/80 shrink-0"
              >
                {(
                  [
                    { id: "quick", label: "Quick" },
                    { id: "deep", label: "Deep" },
                    { id: "live_verified", label: "Live Verified" },
                  ] as const
                ).map((cm) => (
                  <button
                    key={cm.id}
                    type="button"
                    onClick={() => {
                      setChatMode(cm.id);
                      if (cm.id === "live_verified") {
                        setEnableSearch(true);
                        setSelectedMode("auto");
                        setSelectedModel("gemini-4-hydrogen");
                      } else if (cm.id === "deep") {
                        setSelectedMode("auto");
                        setSelectedModel("gemini-4-hydrogen");
                      } else if (cm.id === "quick") {
                        setSelectedMode("auto");
                        setSelectedModel("gemini-3.5-flash-lite");
                      }
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition ${
                      chatMode === cm.id
                        ? "bg-cyan-600 text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                    }`}
                  >
                    {cm.label}
                  </button>
                ))}
              </div>

              {/* 25 Specialized AI Modes Selector */}
              <select
                aria-label="Specialized AI Mode"
                value={selectedAIMode}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedAIMode(nextId);
                  const def = getAIModeById(nextId);
                  setEnableSearch(def.defaultEnableSearch);
                }}
                className="hidden 2xl:block px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700/80 text-xs font-medium text-slate-800 dark:text-slate-200 w-[148px] shrink-0 truncate focus:outline-none focus:border-cyan-500"
                title={getAIModeById(selectedAIMode).shortDesc}
              >
                {AI_SPECIALIZED_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.group})
                  </option>
                ))}
              </select>

              {/* Response Style Control */}
              <select
                aria-label="Response Style"
                value={responseStyle}
                onChange={(e) => setResponseStyle(e.target.value as ResponseStyleId)}
                className="hidden 2xl:block px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700/80 text-xs font-medium text-cyan-700 dark:text-cyan-300 w-[132px] shrink-0 truncate focus:outline-none focus:border-cyan-500"
                title="Adjust AI output length and tone"
              >
                {RESPONSE_STYLE_OPTIONS.map((st) => (
                  <option key={st.id} value={st.id}>
                    Style: {st.label}
                  </option>
                ))}
              </select>

              <span className="text-xs text-slate-500 hidden 2xl:inline truncate max-w-[140px]">
                {activeChat?.title}
              </span>
            </div>

            {/* Right Header Utilities: Persona, Projects, Memory, Private, Export & Voice */}
            <div className="flex items-center gap-1.5 shrink-0">
              <select
                aria-label="Unified Persona Switcher"
                value={activePersona}
                onChange={(e) => {
                  const p = e.target.value as any;
                  setActivePersona(p);
                  if (p === "chatgpt") {
                    setIsAstraModeView(true);
                  }
                }}
                className="hidden 2xl:block px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-900 text-xs font-medium text-indigo-700 dark:text-indigo-300 focus:outline-none focus:border-indigo-500"
                title="Switch active architecture persona"
              >
                <option value="gemini">Gemini Multimodal</option>
                <option value="chatgpt">OpenAI Astra (GPT-4o / Persona)</option>
                <option value="claude">Claude Artifacts</option>
                <option value="apple_siri">Apple Siri Intent</option>
                <option value="galaxy_ai">Galaxy AI Suite</option>
                <option value="alexa">Alexa Smart Hub</option>
              </select>

              <button
                type="button"
                onClick={() => setIsProjectsOpen(true)}
                title="Claude Projects & Knowledge Base"
                className={`hidden 2xl:flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium whitespace-nowrap transition ${
                  activeProject
                    ? "border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-200"
                    : "border-slate-300 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-300"
                }`}
              >
                <FolderKanban className="w-3.5 h-3.5" />
                <span>{activeProject ? activeProject.name.slice(0, 12) : "Projects"}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsMemoryVaultOpen(true)}
                title="Inspect & Manage Memory Vault"
                className="hidden 2xl:flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:text-cyan-700 dark:hover:text-cyan-300 text-[11px] font-medium whitespace-nowrap transition"
              >
                <Brain className="w-3.5 h-3.5" />
                <span>Memory</span>
              </button>
              <button
                type="button"
                onClick={() => handleNewChat(true)}
                title="Start Temporary Private Chat (Not Saved)"
                className={`hidden 2xl:flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium whitespace-nowrap transition ${
                  activeChat?.temporary
                    ? "border-amber-500/60 bg-amber-500/20 text-amber-800 dark:text-amber-200"
                    : "border-slate-300 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-300"
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>Private</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportActiveChat("md")}
                title="Export conversation as Markdown"
                className="hidden 2xl:flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white text-[11px] font-medium whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>.MD</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportActiveChat("json")}
                title="Export conversation as JSON"
                className="hidden 2xl:flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white text-[11px] font-medium whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>.JSON</span>
              </button>

              {/* Responsive Overflow Tools Menu (< 2xl viewports) */}
              <div className="md:relative 2xl:hidden" ref={mobileToolsRef}>
                <button
                  type="button"
                  onClick={() => setMobileToolsOpen((o) => !o)}
                  aria-label="Chat workspace tools"
                  aria-expanded={mobileToolsOpen}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] font-medium"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Tools</span>
                </button>
                {mobileToolsOpen && (
                  <div className="absolute inset-x-2.5 sm:left-auto sm:right-3 md:right-0 top-full mt-1.5 sm:w-80 md:w-72 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-3 z-50 space-y-3 text-xs">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Execution Mode
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: "quick", label: "Quick" },
                            { id: "deep", label: "Deep" },
                            { id: "live_verified", label: "Live Verified" },
                          ] as const
                        ).map((cm) => (
                          <button
                            key={cm.id}
                            type="button"
                            onClick={() => {
                              setChatMode(cm.id);
                              if (cm.id === "live_verified") {
                                setEnableSearch(true);
                                setSelectedMode("auto");
                                setSelectedModel("gemini-4-hydrogen");
                              } else if (cm.id === "deep") {
                                setSelectedMode("auto");
                                setSelectedModel("gemini-4-hydrogen");
                              } else {
                                setSelectedMode("auto");
                                setSelectedModel("gemini-3.5-flash-lite");
                              }
                            }}
                            className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition ${
                              chatMode === cm.id
                                ? "bg-cyan-600 text-white"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {cm.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Specialized AI Mode
                      </label>
                      <select
                        aria-label="AI mode"
                        value={selectedAIMode}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setSelectedAIMode(nextId);
                          setEnableSearch(getAIModeById(nextId).defaultEnableSearch);
                        }}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                      >
                        {AI_SPECIALIZED_MODES.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} ({m.group})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Response Style
                      </label>
                      <select
                        aria-label="Response style"
                        value={responseStyle}
                        onChange={(e) => setResponseStyle(e.target.value as ResponseStyleId)}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                      >
                        {RESPONSE_STYLE_OPTIONS.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Persona Architecture
                      </label>
                      <select
                        aria-label="Active persona"
                        value={activePersona}
                        onChange={(e) => {
                          const p = e.target.value as any;
                          setActivePersona(p);
                          if (p === "chatgpt") {
                            setIsAstraModeView(true);
                            setMobileToolsOpen(false);
                          }
                        }}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                      >
                        <option value="gemini">Gemini Multimodal</option>
                        <option value="chatgpt">OpenAI Astra (GPT-4o / Persona)</option>
                        <option value="claude">Claude Artifacts</option>
                        <option value="apple_siri">Apple Siri Intent</option>
                        <option value="galaxy_ai">Galaxy AI Suite</option>
                        <option value="alexa">Alexa Smart Hub</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setIsProjectsOpen(true);
                          setMobileToolsOpen(false);
                        }}
                        className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-medium"
                      >
                        Projects
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsMemoryVaultOpen(true);
                          setMobileToolsOpen(false);
                        }}
                        className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-medium"
                      >
                        Memory Vault
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleNewChat(true);
                          setMobileToolsOpen(false);
                        }}
                        className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-medium"
                      >
                        Private Chat
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleExportActiveChat("md");
                          setMobileToolsOpen(false);
                        }}
                        className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-medium"
                      >
                        Export .MD
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Live Audio / Voice Assistant Waveform */}
              <VoiceWaveform
                isListening={isListening}
                isSpeaking={isSpeaking}
                onToggleListen={toggleVoiceListen}
                onStopSpeaking={handleStopTTS}
              />

              {/* Jump to Astra Mode Button */}
              <button
                type="button"
                onClick={() => setIsAstraModeView(true)}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-amber-500 to-yellow-600 text-slate-950 shadow-sm hover:brightness-110 transition whitespace-nowrap"
                title="Switch to Astra Advanced Mode"
              >
                <Sparkles className="w-3.5 h-3.5 fill-current" />
                <span className="hidden sm:inline">Astra Mode</span>
              </button>
            </div>
          </header>

          {activeChat?.temporary && (
            <div className="px-4 py-1.5 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-300 dark:border-amber-500/30 text-[11px] text-amber-900 dark:text-amber-200 flex items-center justify-center gap-2 shrink-0">
              <EyeOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                Temporary Private Chat Active — Not saved to local history, Firestore, or Memory Center.
              </span>
            </div>
          )}

        {/* Chat Stream Scroll Container */}
        <div
          ref={scrollContainerRef}
          data-testid="chat-scroll-container"
          onScroll={handleScroll}
          className="flex-1 min-h-0 [@media(max-height:560px)]:min-h-[300px] [@media(max-height:560px)]:max-h-[72dvh] overflow-y-auto px-3 sm:px-6 py-3 sm:py-4 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-800"
        >
          <div className="max-w-4xl mx-auto w-full min-h-full flex flex-col justify-between">
            {/* Empty State / Welcome Screen */}
            {messages.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center my-auto px-4 py-10">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 via-orange-500 to-indigo-600 p-[1px] shadow-xl shadow-indigo-500/20 mb-4">
                  <div className="w-full h-full bg-white dark:bg-slate-950 rounded-[15px] flex items-center justify-center">
                    <Sparkles className="w-6 h-6 text-amber-500 dark:text-amber-400" />
                  </div>
                </div>

                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mb-2">
                  {getGreeting()}, {userProfile.name}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md leading-relaxed mb-8">
                  Where would you like to direct your intelligence today?
                </p>

                {/* 4 Quick Suggestion Chips */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-xl w-full text-left">
                  <button
                    type="button"
                    onClick={() => handleSendMessage("Write a clean, modular Python function to reverse a string with tests.")}
                    className="flex items-start gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition text-slate-700 dark:text-slate-300 shadow-sm group"
                  >
                    <div className="p-2 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 group-hover:scale-105 transition-transform">
                      <Code2 className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-semibold text-xs text-slate-900 dark:text-slate-100 block mb-0.5">Write code</span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400 block">Python, React, TypeScript or algorithms</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSendMessage("Explain how quantum superposition and qubits differ from classical computing.")}
                    className="flex items-start gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition text-slate-700 dark:text-slate-300 shadow-sm group"
                  >
                    <div className="p-2 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 group-hover:scale-105 transition-transform">
                      <Brain className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-semibold text-xs text-slate-900 dark:text-slate-100 block mb-0.5">Learn &amp; explain</span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400 block">Quantum mechanics, physics, and deep concepts</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSendMessage("Plan a structured daily routine to master modern system architecture in 30 days.")}
                    className="flex items-start gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition text-slate-700 dark:text-slate-300 shadow-sm group"
                  >
                    <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 group-hover:scale-105 transition-transform">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-semibold text-xs text-slate-900 dark:text-slate-100 block mb-0.5">Plan my day</span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400 block">Productivity, routines, and milestone roadmaps</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSendMessage("Brainstorm 5 innovative startup ideas combining AI agents with local edge devices.")}
                    className="flex items-start gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/50 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition text-slate-700 dark:text-slate-300 shadow-sm group"
                  >
                    <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 group-hover:scale-105 transition-transform">
                      <Lightbulb className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-semibold text-xs text-slate-900 dark:text-slate-100 block mb-0.5">Brainstorm ideas</span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400 block">Startup concepts, product strategies, and essays</span>
                    </div>
                  </button>
                </div>
              </div>
            ) : (
              /* Message List */
              <div className="space-y-3">
                {messages.map((m, idx) => (
                  <MessageItem
                    key={m.id}
                    message={m}
                    isStreaming={isStreaming && idx === messages.length - 1}
                    onRegenerate={handleRegenerate}
                    onContinue={
                      !isStreaming && idx === messages.length - 1 && m.role === "model"
                        ? handleContinueLastResponse
                        : undefined
                    }
                    onRetryWithFallback={
                      m.requiresApiKey || m.canFallback ? () => handleRetryWithFallback(m.id) : undefined
                    }
                    onEditMessage={(newText) => handleEditUserMessage(m.id, newText)}
                    onOpenArtifact={(art) => setSelectedArtifact(art)}
                    onPlayTTS={(txt) => handlePlayTTS(txt, m.id)}
                    onStopTTS={handleStopTTS}
                    isPlayingTTS={Boolean(isSpeaking && (!speakingMessageId || speakingMessageId === m.id))}
                    onSaveToKeep={handleSaveMessageToKeep}
                    onCanvasReplace={(msgId, updatedContent) => {
                      setConversations((prev) =>
                        prev.map((c) =>
                          c.id === activeChat?.id
                            ? {
                                ...c,
                                messages: c.messages.map((msg) =>
                                  msg.id === msgId ? { ...msg, content: updatedContent } : msg
                                ),
                              }
                            : c
                        )
                      );
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Scroll To Bottom Floating Button */}
        {showScrollBottom && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="absolute bottom-24 right-8 p-2 rounded-full bg-white/95 dark:bg-slate-800/90 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 shadow-xl transition-all z-20"
            title="Scroll to latest message"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
        )}

        {/* 3. Floating Bottom Message Composer */}
        <ChatInput
          input={input}
          setInput={setInput}
          onSend={() => handleSendMessage()}
          onStop={handleStopGeneration}
          isStreaming={isStreaming}
          attachments={attachments}
          onAddAttachment={(att) => setAttachments((prev) => [...prev, att])}
          onRemoveAttachment={(i) => setAttachments((prev) => prev.filter((_, idx) => idx !== i))}
          enableSearch={enableSearch}
          onToggleSearch={() => {
            const next = !enableSearch;
            setEnableSearch(next);
            if (!next) setStrictWebOnly(false);
          }}
          strictWebOnly={strictWebOnly}
          onToggleStrictWebOnly={() => {
            const next = !strictWebOnly;
            setStrictWebOnly(next);
            if (next) setEnableSearch(true);
          }}
          isListening={isListening}
          onToggleVoice={toggleVoiceListen}
          activeModelName={selectedModel.split(" ")[0]}
          placeholder={`Message ${selectedModel.split(" ")[0]}...`}
        />

        {keepToast && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-amber-300 dark:border-amber-500/40 text-xs text-slate-900 dark:text-slate-100 shadow-2xl backdrop-blur-md">
            <span className="text-amber-700 dark:text-amber-300 font-semibold truncate max-w-[220px]">
              Saved &ldquo;{keepToast.title}&rdquo; {firebaseUser ? "to Firebase Keep" : "locally"}
            </span>
            <button
              type="button"
              onClick={() => {
                setKeepToast(null);
                onNavigateTab("keep");
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] whitespace-nowrap transition"
            >
              Open Keep
            </button>
          </div>
        )}
      </div>
      )}

      {/* 4. Right Side Interactive Artifacts Panel */}
      {selectedArtifact && (
        <ArtifactPanel
          artifact={selectedArtifact}
          onClose={() => setSelectedArtifact(null)}
          onUpdateArtifact={(updated) => setSelectedArtifact(updated)}
          isDark={effectiveResolvedTheme === "dark"}
        />
      )}

      {/* Claude Projects & Knowledge Base */}
      <ProjectsDrawer
        isOpen={isProjectsOpen}
        onClose={() => setIsProjectsOpen(false)}
        projects={projects}
        activeProjectId={activeProjectId}
        onSelectProject={(id) => setActiveProjectId(id)}
        onCreateProject={(proj) => setProjects((prev) => [proj, ...prev])}
        onUpdateProject={(proj) =>
          setProjects((prev) => prev.map((p) => (p.id === proj.id ? proj : p)))
        }
        onDeleteProject={(id) => {
          setProjects((prev) => prev.filter((p) => p.id !== id));
          if (activeProjectId === id) setActiveProjectId(null);
        }}
      />

      {/* Quick Memory Vault Modal */}
      <MemoryVaultModal
        isOpen={isMemoryVaultOpen}
        onClose={() => setIsMemoryVaultOpen(false)}
        lastModelReply={[...messages].reverse().find((m) => m.role === "model")?.content}
      />

      {/* 5. Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        modelParams={modelParams}
        onUpdateParams={updateModelParams}
        onClearAllChats={handleClearAllChats}
        onExportBackup={() => {
          const blob = new Blob([JSON.stringify(conversations, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `sarvagya_chat_history_${Date.now()}.json`;
          a.click();
          URL.revokeObjectURL(url);
        }}
        onImportBackup={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setBackupStatus(null);
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const parsed = JSON.parse(reader.result as string);
              if (!Array.isArray(parsed)) {
                setBackupStatus({
                  type: "error",
                  message: "Invalid chat backup format: expected an array of conversations.",
                });
                return;
              }
              setConversations(parsed);
              if (parsed.length > 0) setActiveChatId(parsed[0].id);
              setBackupStatus({
                type: "success",
                message: `Restored ${parsed.length} conversation(s) from backup.`,
              });
            } catch {
              setBackupStatus({
                type: "error",
                message: "Could not parse backup file. Select a valid .json export.",
              });
            }
          };
          reader.readAsText(file);
        }}
        backupStatus={backupStatus}
        theme={effectiveThemePref}
        onToggleTheme={handleSelectThemePref}
        accentColor={accentColor}
        onSelectAccentColor={onSelectAccentColor}
        fontStyle={fontStyle}
        onToggleFont={(f) => setFontStyle(f)}
        accessibility={accessibility}
        onUpdateAccessibility={onUpdateAccessibility}
      />

      {/* 6. Explore GPTs Modal */}
      <ExploreGPTsModal
        isOpen={isExploreGPTsOpen}
        onClose={() => setIsExploreGPTsOpen(false)}
        onSelectPersona={(starter) => {
          handleSendMessage(starter);
        }}
      />
    </div>
  );
};
