import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { User } from "firebase/auth";
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  updateDoc,
  onSnapshot,
  query,
  orderBy,
} from "firebase/firestore";
import {
  db,
  initAuth,
  googleSignIn,
  GoogleSignInOptions,
  logout,
  revokeWorkspaceToken,
  testFirestoreConnection,
  handleFirestoreError,
  OperationType,
} from "./firebase";
import { recordActivityEvent } from "./activityLog";
import { AIPlugin, KeepNote } from "../types";
import { WishlistDealItem } from "./dashboardUtils";
import {
  RawKeepNoteInput,
  sanitizeKeepNotePayload,
  sanitizeKeepNoteUpdate,
} from "./keepUtils";
import {
  SanitizedPersonalMemory,
  sanitizeChatMessagePayload,
  sanitizePersonalMemoryPayload,
} from "./firestoreUtils";

const LOCAL_NOTES_STORAGE_KEY = "sarvagya_keep_notes_local";
const LOCAL_MEMORIES_STORAGE_KEY = "sarvagya_personal_memories_local";
const LOCAL_WISHLIST_STORAGE_KEY = "sarvagya_buyhatke_wishlist_v1";
const LOCAL_PLUGINS_STORAGE_KEY = "sarvagya_plugins_v1";

export type NotesSyncStatus = "synced" | "syncing" | "local";

interface FirebaseContextValue {
  user: User | null;
  accessToken: string | null;
  isAuthLoading: boolean;
  authError: string | null;
  notes: KeepNote[];
  notesSyncStatus: NotesSyncStatus;
  notesError: string | null;
  memories: SanitizedPersonalMemory[];
  wishlist: WishlistDealItem[];
  cloudPlugins: AIPlugin[] | null;
  signIn: (options?: GoogleSignInOptions) => Promise<{ user: User; accessToken: string | null } | null>;
  signOut: () => Promise<void>;
  disconnectWorkspaceAccess: () => Promise<boolean>;
  clearAuthError: () => void;
  dismissNotesError: () => void;
  saveNoteToKeep: (input: Omit<RawKeepNoteInput, "authorId">) => Promise<KeepNote>;
  updateKeepNote: (noteId: string, updates: Partial<RawKeepNoteInput>) => Promise<void>;
  deleteKeepNote: (noteId: string) => Promise<void>;
  savePersonalMemory: (input: {
    id?: string;
    category?: string;
    fact: string;
    approved?: boolean;
    sensitivity?: string;
  }) => Promise<SanitizedPersonalMemory>;
  deletePersonalMemory: (memoryId: string) => Promise<void>;
  saveWishlistItem: (item: WishlistDealItem) => Promise<void>;
  removeWishlistItem: (id: string) => Promise<void>;
  saveCloudPlugins: (plugins: AIPlugin[]) => Promise<void>;
  syncChatMessage: (input: {
    id?: string;
    role: "user" | "model";
    content: string;
    timestamp?: string;
  }) => Promise<void>;
  syncActionTask: (task: {
    id: string;
    command: string;
    intentSummary?: string;
    domain?: string;
    status: string;
    steps?: any[];
    finalReport?: string;
    createdAt: string;
    updatedAt: string;
  }) => Promise<void>;
  syncActionApproval: (approval: {
    id: string;
    taskId?: string;
    actionType: string;
    title: string;
    toolName: string;
    argsHash: string;
    status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
    createdAt: string;
    decidedAt?: string;
  }) => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function loadLocalNotes(): KeepNote[] {
  try {
    const saved = localStorage.getItem(LOCAL_NOTES_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLocalMemories(): SanitizedPersonalMemory[] {
  try {
    const saved = localStorage.getItem(LOCAL_MEMORIES_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLocalWishlist(): WishlistDealItem[] {
  try {
    const saved = localStorage.getItem(LOCAL_WISHLIST_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessTokenState] = useState<string | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [notes, setNotes] = useState<KeepNote[]>(() => loadLocalNotes());
  const [notesSyncStatus, setNotesSyncStatus] = useState<NotesSyncStatus>("local");
  const [notesError, setNotesError] = useState<string | null>(null);
  const [memories, setMemories] = useState<SanitizedPersonalMemory[]>(() => loadLocalMemories());
  const [wishlist, setWishlist] = useState<WishlistDealItem[]>(() => loadLocalWishlist());
  const [cloudPlugins, setCloudPlugins] = useState<AIPlugin[] | null>(null);

  const logAndSurfaceFirestoreIssue = useCallback(
    (operationType: OperationType, path: string, err: unknown) => {
      try {
        handleFirestoreError(err, operationType, path);
      } catch (loggedErr: any) {
        const raw = err instanceof Error ? err.message : loggedErr?.message || "Firestore sync paused";
        setNotesSyncStatus("local");
        setNotesError(`Cloud sync paused during ${operationType}: ${raw}. Changes are saved locally.`);
      }
    },
    []
  );

  const probedUidRef = useRef<string | null>(null);

  // Run unified auth state listener on app boot & probe Firestore only after auth resolves
  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAccessTokenState(token);
        setIsAuthLoading(false);
        setAuthError(null);
        if (authedUser?.uid && probedUidRef.current !== authedUser.uid) {
          probedUidRef.current = authedUser.uid;
          void testFirestoreConnection();
        }
      },
      () => {
        probedUidRef.current = null;
        setUser(null);
        setAccessTokenState(null);
        setIsAuthLoading(false);
        setNotesSyncStatus("local");
      }
    );

    return () => unsubscribe();
  }, []);

  // Subscribe to Firestore notes & personal memories collections when authenticated
  useEffect(() => {
    if (!user) {
      setNotesSyncStatus("local");
      return;
    }

    setNotesSyncStatus("syncing");
    const notesPath = `users/${user.uid}/notes`;
    const notesCol = collection(db, notesPath);
    const notesQuery = query(notesCol, orderBy("createdAt", "desc"));

    const unsubNotes = onSnapshot(
      notesQuery,
      (snapshot) => {
        const remoteNotes: KeepNote[] = [];
        snapshot.forEach((d) => {
          remoteNotes.push({ id: d.id, ...d.data() } as KeepNote);
        });
        setNotes(remoteNotes);
        setNotesSyncStatus("synced");
        setNotesError(null);
        try {
          localStorage.setItem(LOCAL_NOTES_STORAGE_KEY, JSON.stringify(remoteNotes));
        } catch {}
      },
      (error) => {
        logAndSurfaceFirestoreIssue(OperationType.LIST, notesPath, error);
      }
    );

    const memoriesPath = `users/${user.uid}/memories`;
    const memoriesCol = collection(db, memoriesPath);
    const unsubMemories = onSnapshot(
      memoriesCol,
      (snapshot) => {
        const remoteMemories: SanitizedPersonalMemory[] = [];
        snapshot.forEach((d) => {
          remoteMemories.push({ id: d.id, ...(d.data() as Omit<SanitizedPersonalMemory, "id">) });
        });
        setMemories(remoteMemories);
        try {
          localStorage.setItem(LOCAL_MEMORIES_STORAGE_KEY, JSON.stringify(remoteMemories));
        } catch {}
      },
      (error) => {
        logAndSurfaceFirestoreIssue(OperationType.LIST, memoriesPath, error);
      }
    );

    const backupPath = `users/${user.uid}`;
    const backupRef = doc(db, "users", user.uid);
    const unsubBackup = onSnapshot(
      backupRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Record<string, any>;
        if (Array.isArray(data.wishlist)) {
          setWishlist(data.wishlist as WishlistDealItem[]);
          try {
            localStorage.setItem(LOCAL_WISHLIST_STORAGE_KEY, JSON.stringify(data.wishlist));
          } catch {}
        }
        if (Array.isArray(data.plugins)) {
          setCloudPlugins(data.plugins as AIPlugin[]);
          try {
            localStorage.setItem(LOCAL_PLUGINS_STORAGE_KEY, JSON.stringify(data.plugins));
          } catch {}
        }
      },
      (error) => {
        logAndSurfaceFirestoreIssue(OperationType.GET, backupPath, error);
      }
    );

    return () => {
      unsubNotes();
      unsubMemories();
      unsubBackup();
    };
  }, [user, logAndSurfaceFirestoreIssue]);

  // Persist locally when signed out
  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LOCAL_NOTES_STORAGE_KEY, JSON.stringify(notes));
      } catch {}
    }
  }, [notes, user]);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LOCAL_MEMORIES_STORAGE_KEY, JSON.stringify(memories));
      } catch {}
    }
  }, [memories, user]);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LOCAL_WISHLIST_STORAGE_KEY, JSON.stringify(wishlist));
      } catch {}
    }
  }, [wishlist, user]);

  const signIn = useCallback(async (options?: GoogleSignInOptions) => {
    setIsAuthLoading(true);
    setAuthError(null);
    try {
      const res = await googleSignIn({
        includeWorkspaceScopes: options?.includeWorkspaceScopes === true,
      });
      if (res) {
        setUser(res.user);
        setAccessTokenState(res.accessToken);
        recordActivityEvent(
          "auth",
          "Google OAuth Signed In",
          `Authenticated ${res.user.email || res.user.uid}${res.accessToken ? " with Workspace OAuth token" : ""}`
        );
      }
      return res;
    } catch (err: any) {
      const msg = err?.message || "Google Sign-In could not complete.";
      setAuthError(msg);
      return null;
    } finally {
      setIsAuthLoading(false);
    }
  }, []);

  const disconnectWorkspaceAccess = useCallback(async () => {
    const revokedRemotely = await revokeWorkspaceToken();
    setAccessTokenState(null);
    recordActivityEvent(
      "security",
      "Workspace OAuth Disconnected",
      revokedRemotely
        ? "Google OAuth 2.0 access token revoked with oauth2.googleapis.com and cleared from memory."
        : "In-memory Workspace OAuth access token cleared locally."
    );
    return revokedRemotely;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logout();
      setUser(null);
      setAccessTokenState(null);
      setAuthError(null);
      setNotesError(null);
      setNotesSyncStatus("local");
      recordActivityEvent("auth", "Signed Out", "Firebase session closed and in-memory tokens cleared.");
    } catch (err: any) {
      setAuthError(err?.message || "Sign-out failed");
    }
  }, []);

  const saveNoteToKeep = useCallback(
    async (input: Omit<RawKeepNoteInput, "authorId">): Promise<KeepNote> => {
      const authorId = user ? user.uid : "local_user";
      const cleanNote = sanitizeKeepNotePayload({
        ...input,
        authorId,
      });

      setNotes((prev) => [cleanNote, ...prev.filter((n) => n.id !== cleanNote.id)]);

      if (user) {
        const docPath = `users/${user.uid}/notes/${cleanNote.id}`;
        try {
          setNotesSyncStatus("syncing");
          await setDoc(doc(db, "users", user.uid, "notes", cleanNote.id), cleanNote);
          setNotesSyncStatus("synced");
          setNotesError(null);
        } catch (err) {
          logAndSurfaceFirestoreIssue(OperationType.CREATE, docPath, err);
        }
      }

      return cleanNote;
    },
    [user, logAndSurfaceFirestoreIssue]
  );

  const updateKeepNote = useCallback(
    async (noteId: string, updates: Partial<RawKeepNoteInput>) => {
      const cleanUpdates = sanitizeKeepNoteUpdate(updates);

      setNotes((prev) =>
        prev.map((n) => (n.id === noteId ? { ...n, ...(cleanUpdates as Partial<KeepNote>) } : n))
      );

      if (user) {
        const docPath = `users/${user.uid}/notes/${noteId}`;
        try {
          setNotesSyncStatus("syncing");
          await updateDoc(doc(db, "users", user.uid, "notes", noteId), cleanUpdates);
          setNotesSyncStatus("synced");
          setNotesError(null);
        } catch (err) {
          logAndSurfaceFirestoreIssue(OperationType.UPDATE, docPath, err);
        }
      }
    },
    [user, logAndSurfaceFirestoreIssue]
  );

  const deleteKeepNote = useCallback(
    async (noteId: string) => {
      setNotes((prev) => prev.filter((n) => n.id !== noteId));

      if (user) {
        const docPath = `users/${user.uid}/notes/${noteId}`;
        try {
          await deleteDoc(doc(db, "users", user.uid, "notes", noteId));
          setNotesError(null);
        } catch (err) {
          logAndSurfaceFirestoreIssue(OperationType.DELETE, docPath, err);
        }
      }
    },
    [user, logAndSurfaceFirestoreIssue]
  );

  const savePersonalMemory = useCallback(
    async (input: {
      id?: string;
      category?: string;
      fact: string;
      approved?: boolean;
      sensitivity?: string;
    }): Promise<SanitizedPersonalMemory> => {
      const cleanMemory = sanitizePersonalMemoryPayload(input);
      setMemories((prev) => [cleanMemory, ...prev.filter((m) => m.id !== cleanMemory.id)]);

      if (user) {
        const docPath = `users/${user.uid}/memories/${cleanMemory.id}`;
        try {
          await setDoc(doc(db, "users", user.uid, "memories", cleanMemory.id), cleanMemory);
        } catch (err) {
          logAndSurfaceFirestoreIssue(OperationType.CREATE, docPath, err);
        }
      }

      return cleanMemory;
    },
    [user, logAndSurfaceFirestoreIssue]
  );

  const deletePersonalMemory = useCallback(
    async (memoryId: string) => {
      setMemories((prev) => prev.filter((m) => m.id !== memoryId));

      if (user) {
        const docPath = `users/${user.uid}/memories/${memoryId}`;
        try {
          await deleteDoc(doc(db, "users", user.uid, "memories", memoryId));
        } catch (err) {
          logAndSurfaceFirestoreIssue(OperationType.DELETE, docPath, err);
        }
      }
    },
    [user, logAndSurfaceFirestoreIssue]
  );

  const syncUserBackupDoc = useCallback(
    async (overrides: { wishlist?: WishlistDealItem[]; plugins?: AIPlugin[] }) => {
      if (!user) return;
      const docPath = `users/${user.uid}`;
      const nextPlugins = (overrides.plugins ?? cloudPlugins ?? []).slice(0, 50);
      const nextWishlist = (overrides.wishlist ?? wishlist ?? []).slice(0, 50);
      const payload = {
        userId: user.uid,
        userProfile: {
          name: user.displayName || "Sarvagya Commander",
          theme: "dark",
          created: user.metadata?.creationTime || new Date().toISOString(),
        },
        memories: memories.slice(0, 100).map((m) => String(m.fact || "").slice(0, 500)),
        plugins: nextPlugins,
        wishlist: nextWishlist,
        updatedAt: new Date().toISOString(),
      };
      try {
        await setDoc(doc(db, "users", user.uid), payload, { merge: true });
      } catch (err) {
        logAndSurfaceFirestoreIssue(OperationType.WRITE, docPath, err);
      }
    },
    [user, cloudPlugins, wishlist, memories, logAndSurfaceFirestoreIssue]
  );

  const saveWishlistItem = useCallback(
    async (item: WishlistDealItem) => {
      const next = [item, ...wishlist.filter((w) => w.id !== item.id)].slice(0, 20);
      setWishlist(next);
      try {
        localStorage.setItem(LOCAL_WISHLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      await syncUserBackupDoc({ wishlist: next });
    },
    [wishlist, syncUserBackupDoc]
  );

  const removeWishlistItem = useCallback(
    async (id: string) => {
      const next = wishlist.filter((w) => w.id !== id);
      setWishlist(next);
      try {
        localStorage.setItem(LOCAL_WISHLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      await syncUserBackupDoc({ wishlist: next });
    },
    [wishlist, syncUserBackupDoc]
  );

  const saveCloudPlugins = useCallback(
    async (nextPlugins: AIPlugin[]) => {
      const trimmed = nextPlugins.slice(0, 50);
      setCloudPlugins(trimmed);
      try {
        localStorage.setItem(LOCAL_PLUGINS_STORAGE_KEY, JSON.stringify(trimmed));
      } catch {}
      await syncUserBackupDoc({ plugins: trimmed });
    },
    [syncUserBackupDoc]
  );

  const syncChatMessage = useCallback(
    async (input: {
      id?: string;
      role: "user" | "model";
      content: string;
      timestamp?: string;
    }) => {
      if (!user || !input.content.trim()) return;
      const cleanMsg = sanitizeChatMessagePayload(input);
      const docPath = `users/${user.uid}/chats/${cleanMsg.id}`;
      try {
        await setDoc(doc(db, "users", user.uid, "chats", cleanMsg.id), cleanMsg);
      } catch (err) {
        logAndSurfaceFirestoreIssue(OperationType.CREATE, docPath, err);
      }
    },
    [user, logAndSurfaceFirestoreIssue]
  );

  const syncActionTask = useCallback(
    async (task: {
      id: string;
      command: string;
      intentSummary?: string;
      domain?: string;
      status: string;
      steps?: any[];
      finalReport?: string;
      createdAt: string;
      updatedAt: string;
    }) => {
      if (!user || !task.id) return;
      const safeId = task.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
      const docPath = `users/${user.uid}/ac_tasks/${safeId}`;
      const payload = {
        id: safeId,
        ownerId: user.uid,
        command: String(task.command).slice(0, 4000),
        intentSummary: String(task.intentSummary || "").slice(0, 2000),
        domain: String(task.domain || "general").slice(0, 64),
        status: String(task.status).slice(0, 48),
        stepsJson: JSON.stringify(task.steps || []).slice(0, 50000),
        finalReport: String(task.finalReport || "").slice(0, 20000),
        createdAt: task.createdAt.slice(0, 64),
        updatedAt: task.updatedAt.slice(0, 64),
      };
      try {
        await setDoc(doc(db, "users", user.uid, "ac_tasks", safeId), payload, { merge: true });
      } catch (err) {
        logAndSurfaceFirestoreIssue(OperationType.WRITE, docPath, err);
      }
    },
    [user, logAndSurfaceFirestoreIssue]
  );

  const syncActionApproval = useCallback(
    async (approval: {
      id: string;
      taskId?: string;
      actionType: string;
      title: string;
      toolName: string;
      argsHash: string;
      status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
      createdAt: string;
      decidedAt?: string;
    }) => {
      if (!user || !approval.id) return;
      const safeId = approval.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
      const docPath = `users/${user.uid}/ac_approvals/${safeId}`;
      const payload: Record<string, any> = {
        id: safeId,
        ownerId: user.uid,
        actionType: String(approval.actionType).slice(0, 64),
        title: String(approval.title).slice(0, 256),
        toolName: String(approval.toolName).slice(0, 128),
        argsHash: String(approval.argsHash).slice(0, 128),
        status: approval.status,
        createdAt: approval.createdAt.slice(0, 64),
      };
      if (approval.taskId) payload.taskId = String(approval.taskId).slice(0, 128);
      if (approval.decidedAt) payload.decidedAt = String(approval.decidedAt).slice(0, 64);
      try {
        await setDoc(doc(db, "users", user.uid, "ac_approvals", safeId), payload, { merge: true });
      } catch (err) {
        logAndSurfaceFirestoreIssue(OperationType.WRITE, docPath, err);
      }
    },
    [user, logAndSurfaceFirestoreIssue]
  );

  return (
    <FirebaseContext.Provider
      value={{
        user,
        accessToken,
        isAuthLoading,
        authError,
        notes,
        notesSyncStatus,
        notesError,
        memories,
        wishlist,
        cloudPlugins,
        signIn,
        signOut,
        disconnectWorkspaceAccess,
        clearAuthError: () => setAuthError(null),
        dismissNotesError: () => setNotesError(null),
        saveNoteToKeep,
        updateKeepNote,
        deleteKeepNote,
        savePersonalMemory,
        deletePersonalMemory,
        saveWishlistItem,
        removeWishlistItem,
        saveCloudPlugins,
        syncChatMessage,
        syncActionTask,
        syncActionApproval,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error("useFirebase must be used inside a FirebaseProvider");
  }
  return ctx;
}
