import React, { useEffect, useState } from "react";
import {
  Plus,
  Search,
  MessageSquare,
  Pin,
  Trash2,
  Edit2,
  Sparkles,
  Compass,
  FolderKanban,
  Image as ImageIcon,
  Settings,
  ChevronLeft,
  ChevronRight,
  Bot,
  Layers,
  Check,
  X,
  Zap,
  Archive,
  ArchiveRestore,
  Folder,
  FolderPlus,
  Star,
  EyeOff,
} from "lucide-react";
import { ConversationSession, ActiveTab, UserProfile } from "../../types";
import { extractFolders, filterConversations } from "../../lib/chatUtils";

interface SidebarProps {
  conversations: ConversationSession[];
  activeChatId: string | null;
  onSelectChat: (id: string) => void;
  onNewChat: () => void;
  onNewTemporaryChat?: () => void;
  onDeleteChat: (id: string) => void;
  onRenameChat: (id: string, newTitle: string) => void;
  onTogglePinChat: (id: string) => void;
  onToggleStarChat?: (id: string) => void;
  onSetChatFolder?: (id: string, folder: string | undefined) => void;
  onToggleArchiveChat?: (id: string) => void;
  onOpenSettings: () => void;
  onOpenExploreGPTs: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
  activeTab: ActiveTab;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  userProfile?: UserProfile;
  onSelectAstraMode?: () => void;
  onSelectStandardChat?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  activeChatId,
  onSelectChat,
  onNewChat,
  onNewTemporaryChat,
  onDeleteChat,
  onRenameChat,
  onTogglePinChat,
  onToggleStarChat,
  onSetChatFolder,
  onToggleArchiveChat,
  onOpenSettings,
  onOpenExploreGPTs,
  onNavigateTab,
  activeTab,
  isCollapsed,
  onToggleCollapse,
  userProfile,
  onSelectAstraMode,
  onSelectStandardChat,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFolder, setSelectedFolder] = useState<string>("ALL");
  const [showArchived, setShowArchived] = useState(false);
  const [starredOnly, setStarredOnly] = useState(false);
  const [folderMenuChatId, setFolderMenuChatId] = useState<string | null>(null);
  const [newFolderInput, setNewFolderInput] = useState("");
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");

  useEffect(() => {
    if (!folderMenuChatId) return;
    const closeMenu = () => setFolderMenuChatId(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu();
    };
    document.addEventListener("mousedown", closeMenu);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [folderMenuChatId]);

  const handleStartRename = (chat: ConversationSession, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingChatId(chat.id);
    setEditTitle(chat.title);
  };

  const handleSaveRename = (id: string, e: React.MouseEvent | React.FormEvent) => {
    e.stopPropagation();
    if (editTitle.trim()) {
      onRenameChat(id, editTitle.trim());
    }
    setEditingChatId(null);
  };

  // Group conversations chronologically: Today, Yesterday, Previous 7 Days, Older
  const now = Date.now();
  const ONE_DAY = 24 * 60 * 60 * 1000;

  const folders = extractFolders(conversations);
  const archivedCount = conversations.filter((c) => c.archived).length;
  const starredCount = conversations.filter((c) => c.starred && !c.archived).length;
  const filteredConversations = filterConversations(conversations, {
    query: searchQuery,
    folder: selectedFolder,
    showArchived,
    starredOnly,
  });

  const pinnedChats = filteredConversations.filter((c) => c.pinned);
  const unpinnedChats = filteredConversations.filter((c) => !c.pinned);

  const todayChats = unpinnedChats.filter((c) => now - c.updatedAt < ONE_DAY);
  const yesterdayChats = unpinnedChats.filter(
    (c) => now - c.updatedAt >= ONE_DAY && now - c.updatedAt < 2 * ONE_DAY
  );
  const pastWeekChats = unpinnedChats.filter(
    (c) => now - c.updatedAt >= 2 * ONE_DAY && now - c.updatedAt < 7 * ONE_DAY
  );
  const olderChats = unpinnedChats.filter((c) => now - c.updatedAt >= 7 * ONE_DAY);

  const renderChatGroup = (title: string, list: ConversationSession[]) => {
    if (list.length === 0) return null;

    return (
      <div className="mb-4">
        <div className="px-3 mb-1 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
          {title}
        </div>
        <div className="space-y-0.5">
          {list.map((chat) => {
            const isActive = chat.id === activeChatId;
            const isEditingThis = editingChatId === chat.id;

            return (
              <div
                key={chat.id}
                className={`group relative flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                  isActive
                    ? "bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900/60"
                }`}
              >
                {isEditingThis ? (
                  <div
                    className="flex items-center gap-1 w-full"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="text"
                      aria-label="Edit conversation title"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveRename(chat.id, e);
                        if (e.key === "Escape") setEditingChatId(null);
                      }}
                      autoFocus
                      className="w-full bg-white dark:bg-slate-950 text-slate-900 dark:text-white px-2 py-1 rounded text-xs border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      aria-label="Save chat title"
                      onClick={(e) => handleSaveRename(chat.id, e)}
                      className="p-1 text-emerald-600 dark:text-emerald-400 hover:text-emerald-500 dark:hover:text-emerald-300"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Cancel rename"
                      onClick={() => setEditingChatId(null)}
                      className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-300"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectChat(chat.id);
                        closeOnMobile();
                      }}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer focus:outline-none"
                    >
                      {chat.temporary ? (
                        <EyeOff className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                      ) : (
                        <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400 dark:text-slate-500"}`} />
                      )}
                      <div className="min-w-0 flex-1">
                        <span className="truncate block">{chat.title}</span>
                        {chat.temporary && (
                          <span className="inline-flex items-center gap-1 text-[9px] text-amber-700 dark:text-amber-300/90 font-mono">
                            Temporary · Not Saved
                          </span>
                        )}
                        {chat.folder && (
                          <span className="inline-flex items-center gap-1 text-[9px] text-cyan-700 dark:text-cyan-300/90 font-mono">
                            <Folder className="w-2.5 h-2.5" />
                            {chat.folder}
                          </span>
                        )}
                      </div>
                    </button>

                    {/* Action buttons: inline on mobile, floating hover/focus toolbar on desktop so full title stays readable */}
                    <div
                      className={`flex items-center gap-0.5 transition shrink-0 ml-1 md:absolute md:right-1.5 md:top-1/2 md:-translate-y-1/2 md:px-1 md:py-0.5 md:rounded-lg md:bg-white/95 dark:md:bg-slate-900/95 md:border md:border-slate-200/90 dark:md:border-slate-700/90 md:shadow-md md:z-10 ${
                        folderMenuChatId === chat.id
                          ? "opacity-100 md:opacity-100 md:pointer-events-auto"
                          : "opacity-85 md:opacity-0 md:pointer-events-none md:group-hover:opacity-100 md:group-hover:pointer-events-auto md:focus-within:opacity-100 md:focus-within:pointer-events-auto"
                      }`}
                    >
                      {onToggleStarChat && !chat.temporary && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleStarChat(chat.id);
                          }}
                          className={`p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 transition ${
                            chat.starred ? "text-amber-500 dark:text-amber-400" : "text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-300"
                          }`}
                          title={chat.starred ? "Remove favorite" : "Favorite chat"}
                          aria-label={chat.starred ? "Remove favorite" : "Favorite chat"}
                        >
                          <Star className={`w-3 h-3 ${chat.starred ? "fill-amber-500 dark:fill-amber-400" : ""}`} />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePinChat(chat.id);
                        }}
                        className={`p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition ${
                          chat.pinned ? "text-amber-500 dark:text-amber-400" : ""
                        }`}
                        title={chat.pinned ? "Unpin chat" : "Pin chat"}
                        aria-label={chat.pinned ? "Unpin chat" : "Pin chat"}
                      >
                        <Pin className="w-3 h-3" />
                      </button>

                      {onSetChatFolder && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFolderMenuChatId(folderMenuChatId === chat.id ? null : chat.id);
                            setNewFolderInput(chat.folder || "");
                          }}
                          className={`p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 transition ${
                            chat.folder ? "text-cyan-600 dark:text-cyan-400" : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                          }`}
                          title="Assign folder"
                          aria-label="Assign folder"
                        >
                          <FolderPlus className="w-3 h-3" />
                        </button>
                      )}

                      {onToggleArchiveChat && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleArchiveChat(chat.id);
                          }}
                          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-300 transition"
                          title={chat.archived ? "Unarchive chat" : "Archive chat"}
                          aria-label={chat.archived ? "Unarchive chat" : "Archive chat"}
                        >
                          {chat.archived ? (
                            <ArchiveRestore className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                          ) : (
                            <Archive className="w-3 h-3" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => handleStartRename(chat, e)}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition"
                        title="Rename chat"
                        aria-label="Rename chat"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteChat(chat.id);
                        }}
                        className="p-1 rounded hover:bg-rose-500/20 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition"
                        title="Delete chat"
                        aria-label="Delete chat"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>

                    {folderMenuChatId === chat.id && onSetChatFolder && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        className="absolute right-1 top-full mt-1 z-40 w-52 p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl space-y-1.5"
                      >
                        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                          Assign Folder
                        </div>
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={newFolderInput}
                            onChange={(e) => setNewFolderInput(e.target.value)}
                            placeholder="Folder name..."
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                onSetChatFolder(chat.id, newFolderInput.trim() || undefined);
                                setFolderMenuChatId(null);
                              }
                            }}
                            className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              onSetChatFolder(chat.id, newFolderInput.trim() || undefined);
                              setFolderMenuChatId(null);
                            }}
                            className="px-2 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-bold"
                          >
                            Save
                          </button>
                        </div>
                        {chat.folder && (
                          <button
                            type="button"
                            onClick={() => {
                              onSetChatFolder(chat.id, undefined);
                              setFolderMenuChatId(null);
                            }}
                            className="w-full text-left px-2 py-1 rounded text-[10px] text-rose-600 dark:text-rose-300 hover:bg-rose-500/10"
                          >
                            Remove from folder
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const closeOnMobile = () => {
    if (typeof window !== "undefined" && window.innerWidth < 768 && !isCollapsed) {
      onToggleCollapse();
    }
  };

  // Collapsed Sidebar View (64px on tablet/desktop; hidden on mobile so chat uses 100% width)
  if (isCollapsed) {
    return (
      <aside className="hidden md:flex w-16 h-full border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex-col items-center py-3 justify-between z-20 shrink-0">
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 transition"
            title="Expand Sidebar"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onNewChat}
            className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/30 transition"
            title="New Chat (Ctrl+K)"
          >
            <Plus className="w-5 h-5" />
          </button>

          <div className="w-8 h-[1px] bg-slate-200 dark:bg-slate-800 my-1" />

          <button
            type="button"
            onClick={() => {
              if (onSelectAstraMode) onSelectAstraMode();
              else onNavigateTab("astra");
            }}
            className={`p-2 rounded-xl transition ${
              activeTab === "astra"
                ? "bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/30"
                : "text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-300 hover:bg-slate-100 dark:hover:bg-slate-900"
            }`}
            title="Astra Advanced Mode"
          >
            <Sparkles className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onOpenExploreGPTs}
            className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 transition"
            title="Explore GPTs"
          >
            <Compass className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab("creative")}
            className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 transition"
            title="Images Gallery"
          >
            <ImageIcon className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab("agent-workbench")}
            className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 transition"
            title="Specialist Agent Hub"
          >
            <Bot className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 transition"
            title="Settings"
          >
            <Settings className="w-5 h-5" />
          </button>

          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-600 to-violet-500 text-white flex items-center justify-center font-bold text-xs shadow-sm">
            {userProfile?.name?.charAt(0) || "U"}
          </div>
        </div>
      </aside>
    );
  }

  // Expanded Sidebar View (slide-over drawer on mobile, static 288px column on md+)
  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 md:hidden"
        onClick={onToggleCollapse}
      />
      <aside className="fixed inset-y-0 left-0 z-50 w-72 h-full border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-950 flex flex-col justify-between md:static md:z-20 shrink-0 transition-all select-none shadow-2xl md:shadow-none">
      {/* Top Header: Logo & Collapse Trigger */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800/80">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-amber-500 via-orange-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-600/20">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <span className="font-extrabold text-sm text-slate-900 dark:text-slate-100 tracking-tight block">
                SARVAGYA
              </span>
              <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-mono tracking-wider block -mt-0.5">
                SUPER AI PLATFORM
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 transition"
            title="Collapse Sidebar (Ctrl+B)"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>

        {/* New Chat & Private Chat Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              closeOnMobile();
            }}
            className="flex-1 flex items-center justify-between px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700/60 text-slate-800 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition shadow-sm text-xs font-semibold group"
          >
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-indigo-500 dark:text-indigo-400 group-hover:rotate-90 transition-transform duration-200" />
              <span>New chat</span>
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-sans tracking-tight px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800/80 shrink-0 whitespace-nowrap">
              Shift+O
            </span>
          </button>

          {onNewTemporaryChat && (
            <button
              type="button"
              onClick={() => {
                onNewTemporaryChat();
                closeOnMobile();
              }}
              className="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/50 border border-slate-300 dark:border-slate-700/60 hover:border-amber-500/40 text-amber-600 dark:text-amber-300 transition shadow-sm flex items-center justify-center"
              title="New Private Temporary Chat (Not Saved)"
              aria-label="New Private Temporary Chat"
            >
              <EyeOff className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Search Chats Input */}
        <div className="relative mt-2">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search titles & messages..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-slate-400 dark:focus:border-slate-700"
          />
        </div>

        {/* Folder, Starred & Archive Filters */}
        <div className="flex items-center gap-1 mt-2 overflow-x-auto pb-0.5 text-[10px]">
          <button
            type="button"
            onClick={() => {
              setSelectedFolder("ALL");
              setStarredOnly(false);
              setShowArchived(false);
            }}
            className={`px-2 py-0.5 rounded-md font-semibold whitespace-nowrap transition ${
              selectedFolder === "ALL" && !starredOnly && !showArchived
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-800"
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => {
              setStarredOnly((v) => !v);
              setShowArchived(false);
            }}
            className={`px-2 py-0.5 rounded-md font-semibold whitespace-nowrap flex items-center gap-1 transition ${
              starredOnly
                ? "bg-amber-600 text-white"
                : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-800"
            }`}
          >
            <Star className={`w-2.5 h-2.5 ${starredOnly ? "fill-white" : "text-amber-500 dark:text-amber-400"}`} />
            <span>Starred ({starredCount})</span>
          </button>
          {folders.map((folderName) => (
            <button
              key={folderName}
              type="button"
              onClick={() => setSelectedFolder(folderName)}
              className={`px-2 py-0.5 rounded-md font-semibold whitespace-nowrap flex items-center gap-1 transition ${
                selectedFolder === folderName
                  ? "bg-cyan-600 text-white"
                  : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-800"
              }`}
            >
              <Folder className="w-2.5 h-2.5" />
              <span>{folderName}</span>
            </button>
          ))}
          {folders.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedFolder("UNFILED")}
              className={`px-2 py-0.5 rounded-md font-semibold whitespace-nowrap transition ${
                selectedFolder === "UNFILED"
                  ? "bg-slate-700 text-white"
                  : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-800"
              }`}
            >
              Unfiled
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowArchived((v) => !v);
              setStarredOnly(false);
            }}
            className={`ml-auto px-2 py-0.5 rounded-md font-semibold whitespace-nowrap flex items-center gap-1 transition ${
              showArchived
                ? "bg-amber-600 text-white"
                : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-800"
            }`}
          >
            <Archive className="w-2.5 h-2.5" />
            <span>Archived ({archivedCount})</span>
          </button>
        </div>
      </div>

      {/* Main Navigation & Chat History */}
      <div className="flex-1 overflow-y-auto p-2 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-800">
        {/* Quick Modes Section */}
        <div className="space-y-0.5 mb-3 pb-3 border-b border-slate-200 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => {
              if (onSelectStandardChat) onSelectStandardChat();
              else onNavigateTab("chat");
              closeOnMobile();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${
              activeTab === "chat"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900/60"
            }`}
          >
            <Zap className="w-4 h-4" />
            <span>Standard Chat</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onSelectAstraMode) onSelectAstraMode();
              else onNavigateTab("astra");
              closeOnMobile();
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
              activeTab === "astra"
                ? "bg-gradient-to-r from-amber-600 to-yellow-600 text-white shadow-md shadow-amber-600/30"
                : "text-amber-700 dark:text-amber-300 hover:text-amber-800 dark:hover:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/30"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-amber-500 dark:text-amber-400" />
              <span>Astra Advanced Mode</span>
            </div>
            <span className="text-[9px] uppercase tracking-wider font-mono px-1.5 py-0.5 rounded bg-amber-500/15 dark:bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 dark:border-amber-400/30">
              Pro
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenExploreGPTs();
              closeOnMobile();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900/60 transition"
          >
            <Compass className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>Explore GPTs</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onNavigateTab("creative");
              closeOnMobile();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900/60 transition"
          >
            <ImageIcon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>Images &amp; Creative Studio</span>
          </button>
        </div>

        {/* Chat History Groups */}
        {renderChatGroup("Pinned", pinnedChats)}
        {renderChatGroup("Today", todayChats)}
        {renderChatGroup("Yesterday", yesterdayChats)}
        {renderChatGroup("Previous 7 Days", pastWeekChats)}
        {renderChatGroup("Older", olderChats)}

        {filteredConversations.length === 0 && (
          <div className="p-4 text-center text-xs text-slate-500">
            {showArchived
              ? "No archived conversations match this filter."
              : "No conversations match this filter."}
          </div>
        )}
      </div>

      {/* Footer: User Profile & Settings */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950/80 space-y-1">
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-900 transition"
        >
          <Settings className="w-4 h-4" />
          <span>Settings &amp; Preferences</span>
        </button>

        <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-indigo-600 to-violet-500 text-white flex items-center justify-center font-bold text-xs shrink-0">
              {userProfile?.name?.charAt(0) || "U"}
            </div>
            <div className="truncate">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-200 block truncate">
                {userProfile?.name || "Commander"}
              </span>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono block">
                Active Workspace
              </span>
            </div>
          </div>

          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 font-mono">
            2026
          </span>
        </div>
      </div>
      </aside>
    </>
  );
};
