import React, { useState, useEffect, useCallback } from "react";
import {
  Briefcase,
  FileSpreadsheet,
  Mail,
  Calendar,
  FileText,
  Presentation,
  CheckSquare,
  Bookmark,
  Video,
  Users,
  ClipboardList,
  MessageSquare,
  Copy,
  Plus,
  Trash2,
  Send,
  ExternalLink,
  ShieldAlert,
  Database,
  RefreshCw,
  LogOut,
  FolderOpen,
  GraduationCap,
  KeyRound,
  AlertCircle,
  Check,
  Search,
  Star,
  Sparkles,
  Upload,
  FolderPlus,
  MailOpen,
  Zap,
} from "lucide-react";
import { User } from "firebase/auth";
import { useFirebase } from "../lib/FirebaseContext";
import { KEEP_COLOR_PALETTE, getKeepColorStyle, normalizeKeepColor } from "../lib/keepUtils";
import {
  CalendarEventItem,
  DriveFileItem,
  GmailMessageSummary,
  GoogleChatMessage,
  GoogleChatSpace,
  GoogleClassroomCourse,
  GoogleContactItem,
  GoogleTaskItem,
  appendSpreadsheetRow,
  createCalendarEvent,
  createDriveFile,
  createGoogleContact,
  createGoogleForm,
  createGoogleTask,
  createMeetSpace,
  createOrUpdateGoogleDoc,
  createPresentationDeck,
  createSpreadsheet,
  deleteCalendarEvent,
  deleteDriveFile,
  deleteGoogleTask,
  getGmailMessageDetail,
  listCalendarEvents,
  listChatMessages,
  listChatSpaces,
  listClassroomCourses,
  listDriveFiles,
  listGmailMessages,
  listGoogleContacts,
  listGoogleTasks,
  modifyGmailLabels,
  readGoogleDocText,
  readSpreadsheet,
  sendChatMessage,
  sendGmailMessage,
  toggleGoogleTask,
  trashGmailMessage,
  uploadTextFileToDrive,
} from "../lib/workspaceApi";

type WorkspaceAppId =
  | "gmail"
  | "drive"
  | "sheets"
  | "docs"
  | "calendar"
  | "slides"
  | "tasks"
  | "chat"
  | "forms"
  | "keep"
  | "meet"
  | "contacts"
  | "classroom"
  | "picker"
  | "workflows"
  | "cloudsql";

export const WorkspaceModule: React.FC = () => {
  const [selectedApp, setSelectedApp] = useState<WorkspaceAppId>("gmail");

  const {
    user,
    accessToken: token,
    isAuthLoading: authLoading,
    authError,
    signIn: workspaceSignIn,
    signOut: workspaceSignOut,
    clearAuthError,
    notes,
    notesSyncStatus,
    saveNoteToKeep,
    deleteKeepNote,
  } = useFirebase();

  // Destructive Confirmation Dialog State
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    actionLabel: string;
    isDestructive: boolean;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: "",
    description: "",
    actionLabel: "Confirm",
    isDestructive: false,
    onConfirm: () => {},
  });

  // Live feedback states
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [loadingApp, setLoadingApp] = useState<boolean>(false);

  // Gmail
  const [emailTo, setEmailTo] = useState("");
  const [emailSubject, setEmailSubject] = useState("Briefing: SARVAGYA AI Architecture & Ecosystem");
  const [emailBody, setEmailBody] = useState(
    "Hello Team,\n\nSharing the latest updates from the SARVAGYA AI Workspace & Data platform.\n\nBest regards,"
  );
  const [emailStatus, setEmailStatus] = useState<string | null>(null);
  const [inboxMessages, setInboxMessages] = useState<GmailMessageSummary[]>([]);
  const [gmailSearchQuery, setGmailSearchQuery] = useState("");
  const [selectedEmail, setSelectedEmail] = useState<GmailMessageSummary | null>(null);
  const [loadingEmailBody, setLoadingEmailBody] = useState(false);
  const [aiDraftingEmail, setAiDraftingEmail] = useState(false);

  // Sheets
  const [sheetTitle, setSheetTitle] = useState("SARVAGYA Analytics Matrix");
  const [activeSpreadsheetId, setActiveSpreadsheetId] = useState<string>("");
  const [activeSpreadsheetUrl, setActiveSpreadsheetUrl] = useState<string>("");
  const [sheetRows, setSheetRows] = useState<string[][]>([
    ["Service", "Region", "Engine", "Status"],
    ["Google Workspace", "Client OAuth Bearer", "REST APIs", "Ready"],
    ["Cloud SQL Adapter", "asia-southeast1", "PostgreSQL / Local Fallback", "Configured via SQL_HOST"],
    ["Firebase Firestore", "asia-southeast1", "Realtime Sync", "Configured"],
  ]);
  const [sheetNewCell, setSheetNewCell] = useState("");
  const [sheetStatus, setSheetStatus] = useState<string | null>(null);

  // Drive & Picker
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [newFileName, setNewFileName] = useState("");
  const [driveUploadText, setDriveUploadText] = useState("");
  const [driveSearchFilter, setDriveSearchFilter] = useState("");
  const [driveStatus, setDriveStatus] = useState<string | null>(null);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickedFile, setPickedFile] = useState<DriveFileItem | null>(null);

  // Calendar
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [calendarFilter, setCalendarFilter] = useState<"all" | "today" | "week">("all");
  const [eventTitle, setEventTitle] = useState("");
  const [eventDateTime, setEventDateTime] = useState(() => {
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    tomorrow.setMinutes(0, 0, 0);
    return tomorrow.toISOString().slice(0, 16);
  });
  const [calendarStatus, setCalendarStatus] = useState<string | null>(null);

  // Docs
  const [docId, setDocId] = useState<string>("");
  const [docUrl, setDocUrl] = useState<string>("");
  const [docTitle, setDocTitle] = useState("SARVAGYA Executive Brief");
  const [docContent, setDocContent] = useState(
    "SARVAGYA AI Executive Summary\n\n- Client-side OAuth integration across Google Workspace\n- Cloud SQL PostgreSQL persistence\n- Firebase Firestore synced notes & memories"
  );
  const [docStatus, setDocStatus] = useState<string | null>(null);
  const [docAiDrafting, setDocAiDrafting] = useState(false);

  // AI Cross-App Workflows
  const [workflowPrompt, setWorkflowPrompt] = useState("");
  const [workflowResult, setWorkflowResult] = useState<string | null>(null);
  const [workflowLoading, setWorkflowLoading] = useState(false);

  // Slides
  const [slideTitle, setSlideTitle] = useState("SARVAGYA AI Architecture Overview");
  const [createdDeck, setCreatedDeck] = useState<{ presentationId: string; title: string; url: string } | null>(null);
  const [slideStatus, setSlideStatus] = useState<string | null>(null);

  // Tasks
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [newTaskInput, setNewTaskInput] = useState("");
  const [tasksStatus, setTasksStatus] = useState<string | null>(null);

  // Chat
  const [chatSpaces, setChatSpaces] = useState<GoogleChatSpace[]>([]);
  const [selectedSpaceName, setSelectedSpaceName] = useState<string>("");
  const [chatMessageInput, setChatMessageInput] = useState("");
  const [chatMessages, setChatMessages] = useState<GoogleChatMessage[]>([]);
  const [chatStatus, setChatStatus] = useState<string | null>(null);

  // Forms
  const [formTitle, setFormTitle] = useState("SARVAGYA Enterprise Feedback Survey");
  const [formQuestionsText, setFormQuestionsText] = useState(
    "How useful is the unified Workspace integration?\nWhich workflow should we prioritize next?"
  );
  const [createdForm, setCreatedForm] = useState<{ formId: string; responderUri: string } | null>(null);
  const [formStatus, setFormStatus] = useState<string | null>(null);

  // Unified Keep composer states (reads/writes FirebaseContext)
  const [noteTitle, setNoteTitle] = useState("");
  const [noteText, setNoteText] = useState("");
  const [noteColor, setNoteColor] = useState("sand");
  const [noteSearchQuery, setNoteSearchQuery] = useState("");

  // Meet
  const [meetSpace, setMeetSpace] = useState<{ meetingUri: string; meetingCode?: string; name: string } | null>(null);
  const [meetStatus, setMeetStatus] = useState<string | null>(null);

  // Contacts
  const [contacts, setContacts] = useState<GoogleContactItem[]>([]);
  const [newContactName, setNewContactName] = useState("");
  const [newContactEmail, setNewContactEmail] = useState("");
  const [contactsStatus, setContactsStatus] = useState<string | null>(null);

  // Classroom
  const [courses, setCourses] = useState<GoogleClassroomCourse[]>([]);
  const [classroomStatus, setClassroomStatus] = useState<string | null>(null);

  // Cloud SQL Database
  const [cloudSqlUser, setCloudSqlUser] = useState<any>(null);
  const [cloudSqlStatusInfo, setCloudSqlStatusInfo] = useState<any>(null);
  const [cloudSqlEntries, setCloudSqlEntries] = useState<Array<{ id: number; content: string; date: string }>>([]);
  const [newEntryText, setNewEntryText] = useState("");
  const [sqlLoading, setSqlLoading] = useState(false);
  const [sqlError, setSqlError] = useState<string | null>(null);

  const loadCloudSqlStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/cloudsql/status");
      if (!res.ok) {
        throw new Error(`Status check failed (HTTP ${res.status})`);
      }
      setCloudSqlStatusInfo(await res.json());
    } catch (e: any) {
      setSqlError(e?.message || "Unable to verify database status.");
    }
  }, []);

  const getFirebaseAuthHeaders = useCallback(async (extra: Record<string, string> = {}) => {
    const headers: Record<string, string> = { ...extra };
    if (user) {
      try {
        const idToken = await user.getIdToken();
        if (idToken) {
          headers["Authorization"] = `Bearer ${idToken}`;
        }
      } catch {}
    }
    return headers;
  }, [user]);

  const loadCloudSqlEntries = useCallback(async (userDbId: number, activeUser?: User | null) => {
    try {
      const headers: Record<string, string> = {};
      const tokenUser = activeUser ?? user;
      if (tokenUser) {
        try {
          const idToken = await tokenUser.getIdToken();
          if (idToken) headers["Authorization"] = `Bearer ${idToken}`;
        } catch {}
      }
      const res = await fetch(`/api/cloudsql/entries?userId=${userDbId}`, { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Failed to load database entries (HTTP ${res.status})`);
      }
      setSqlError(null);
      if (data.entries) {
        setCloudSqlEntries(data.entries);
      }
    } catch (e: any) {
      setSqlError(e?.message || "Failed to load database entries.");
    }
  }, [user]);

  const syncUserWithCloudSql = useCallback(
    async (u: User) => {
      try {
        setSqlLoading(true);
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        try {
          const idToken = await u.getIdToken();
          if (idToken) headers["Authorization"] = `Bearer ${idToken}`;
        } catch {}
        if (!u.email) {
          throw new Error("Signed-in Firebase account has no email address available to sync.");
        }
        const res = await fetch("/api/cloudsql/sync-user", {
          method: "POST",
          headers,
          body: JSON.stringify({
            uid: u.uid,
            email: u.email,
            displayName: u.displayName || "",
            photoUrl: u.photoURL || "",
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.error) {
          throw new Error(data.error || `User sync failed (HTTP ${res.status})`);
        }
        setSqlError(null);
        if (data.user) {
          setCloudSqlUser(data.user);
          await loadCloudSqlEntries(data.user.id, u);
        }
      } catch (e: any) {
        setSqlError(e?.message || "Database user sync failed.");
      } finally {
        setSqlLoading(false);
      }
    },
    [loadCloudSqlEntries]
  );

  useEffect(() => {
    loadCloudSqlStatus();
    if (user) {
      syncUserWithCloudSql(user);
    } else {
      setCloudSqlUser(null);
      setCloudSqlEntries([]);
    }
  }, [user, loadCloudSqlStatus, syncUserWithCloudSql]);

  // Live Google Workspace Loader when switching tabs with an active token
  const refreshActiveWorkspaceApp = useCallback(
    async (appId: WorkspaceAppId = selectedApp) => {
      if (!token) return;
      setWorkspaceError(null);
      setLoadingApp(true);
      try {
        if (appId === "gmail") {
          setInboxMessages(await listGmailMessages(token, 10, gmailSearchQuery));
        } else if (appId === "drive" || appId === "picker") {
          setDriveFiles(await listDriveFiles(token, appId === "picker" ? pickerSearch : driveSearchFilter));
        } else if (appId === "calendar") {
          setCalendarEvents(await listCalendarEvents(token));
        } else if (appId === "tasks") {
          setTasks(await listGoogleTasks(token));
        } else if (appId === "contacts") {
          setContacts(await listGoogleContacts(token));
        } else if (appId === "classroom") {
          setCourses(await listClassroomCourses(token));
        } else if (appId === "chat") {
          const spaces = await listChatSpaces(token);
          setChatSpaces(spaces);
          const firstSpace = selectedSpaceName || spaces[0]?.name || "";
          if (firstSpace) {
            setSelectedSpaceName(firstSpace);
            setChatMessages(await listChatMessages(token, firstSpace));
          }
        }
      } catch (err: any) {
        setWorkspaceError(err?.message || "Google Workspace API request failed.");
      } finally {
        setLoadingApp(false);
      }
    },
    [token, selectedApp, pickerSearch, driveSearchFilter, gmailSearchQuery, selectedSpaceName]
  );

  useEffect(() => {
    if (
      token &&
      ["gmail", "drive", "picker", "calendar", "tasks", "contacts", "classroom", "chat"].includes(selectedApp)
    ) {
      refreshActiveWorkspaceApp(selectedApp);
    }
  }, [token, selectedApp, refreshActiveWorkspaceApp]);

  const confirmAction = (
    title: string,
    description: string,
    actionLabel: string,
    isDestructive: boolean,
    onConfirm: () => void
  ) => {
    setConfirmModal({
      isOpen: true,
      title,
      description,
      actionLabel,
      isDestructive,
      onConfirm: () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        onConfirm();
      },
    });
  };

  // Require Workspace token check helper
  const requireToken = (actionLabel: string): string | null => {
    if (!token) {
      setWorkspaceError(`Authorize Google Workspace first (click "Sign in with Google" above) to ${actionLabel}.`);
      return null;
    }
    return token;
  };

  // --- GMAIL ---
  const handleSendEmail = () => {
    const activeToken = requireToken("send a real email via Gmail");
    if (!activeToken) return;
    if (!emailTo.trim()) {
      setWorkspaceError("Please enter a recipient email address.");
      return;
    }

    confirmAction(
      "Send Real Email via Gmail",
      `Send an actual email from your Google account to "${emailTo.trim()}" with subject "${emailSubject}"?`,
      "Send Email",
      false,
      async () => {
        setWorkspaceError(null);
        setEmailStatus("Sending via Gmail API...");
        try {
          const sent = await sendGmailMessage(activeToken, {
            to: emailTo.trim(),
            subject: emailSubject,
            body: emailBody,
          });
          setEmailStatus(`Email dispatched cleanly via Gmail API (Message ID: ${sent.id}).`);
          setEmailTo("");
          refreshActiveWorkspaceApp("gmail");
        } catch (err: any) {
          setEmailStatus(null);
          setWorkspaceError(err?.message || "Failed to dispatch Gmail message.");
        }
      }
    );
  };

  const handleOpenEmailDetail = async (msg: GmailMessageSummary) => {
    const activeToken = requireToken("read full Gmail message");
    if (!activeToken) return;
    setSelectedEmail(msg);
    setLoadingEmailBody(true);
    try {
      const full = await getGmailMessageDetail(activeToken, msg.id);
      setSelectedEmail(full);
    } catch (err: any) {
      setWorkspaceError(err?.message || "Failed to load full Gmail message.");
    } finally {
      setLoadingEmailBody(false);
    }
  };

  const handleToggleEmailLabel = async (msg: GmailMessageSummary, label: "STARRED" | "UNREAD") => {
    const activeToken = requireToken("update Gmail message labels");
    if (!activeToken) return;
    try {
      const currentlyHas = label === "STARRED" ? Boolean(msg.starred) : Boolean(msg.unread);
      await modifyGmailLabels(activeToken, msg.id, {
        addLabelIds: currentlyHas ? [] : [label],
        removeLabelIds: currentlyHas ? [label] : [],
      });
      setInboxMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                starred: label === "STARRED" ? !currentlyHas : m.starred,
                unread: label === "UNREAD" ? !currentlyHas : m.unread,
              }
            : m
        )
      );
      if (selectedEmail?.id === msg.id) {
        setSelectedEmail((prev) =>
          prev
            ? {
                ...prev,
                starred: label === "STARRED" ? !currentlyHas : prev.starred,
                unread: label === "UNREAD" ? !currentlyHas : prev.unread,
              }
            : prev
        );
      }
    } catch (err: any) {
      setWorkspaceError(err?.message || "Failed to update Gmail label.");
    }
  };

  const handleTrashEmail = (msg: GmailMessageSummary) => {
    const activeToken = requireToken("move email to Gmail Trash");
    if (!activeToken) return;
    confirmAction(
      "Move Email to Gmail Trash",
      `Move "${msg.subject}" from ${msg.from} to Gmail Trash?`,
      "Move to Trash",
      true,
      async () => {
        try {
          await trashGmailMessage(activeToken, msg.id);
          setInboxMessages((prev) => prev.filter((m) => m.id !== msg.id));
          if (selectedEmail?.id === msg.id) setSelectedEmail(null);
          setEmailStatus(`Moved "${msg.subject}" to Gmail Trash.`);
        } catch (err: any) {
          setWorkspaceError(err?.message || "Failed to trash Gmail message.");
        }
      }
    );
  };

  const handleAiDraftEmailReply = async (msg: GmailMessageSummary) => {
    setAiDraftingEmail(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aiMode: "writing",
          enableSearch: true,
          allowFallback: true,
          message: `Draft a crisp, polite, professional email reply to the following email:\nFrom: ${msg.from}\nSubject: ${msg.subject}\nContent: ${msg.bodyText || msg.snippet}`,
        }),
      });
      const data = await res.json();
      if (data?.reply) {
        const senderEmailMatch = msg.from.match(/<([^>]+)>/);
        setEmailTo(senderEmailMatch ? senderEmailMatch[1] : msg.from);
        setEmailSubject(msg.subject.startsWith("Re:") ? msg.subject : `Re: ${msg.subject}`);
        setEmailBody(data.reply);
        setEmailStatus("AI drafted reply into Composer. Review carefully before sending.");
      }
    } catch (err: any) {
      setWorkspaceError(err?.message || "AI reply draft failed.");
    } finally {
      setAiDraftingEmail(false);
    }
  };

  // --- DRIVE ---
  const handleCreateDriveFile = (mimeType = "application/vnd.google-apps.document") => {
    const activeToken = requireToken("create a Google Drive item");
    if (!activeToken || !newFileName.trim()) return;
    const targetName = newFileName.trim();
    const isFolder = mimeType === "application/vnd.google-apps.folder";
    confirmAction(
      isFolder ? "Create Folder in Google Drive" : "Create File in Google Drive",
      `Create real ${isFolder ? "folder" : "document"} "${targetName}" in your Google Drive?`,
      isFolder ? "Create Folder" : "Create File",
      false,
      async () => {
        setWorkspaceError(null);
        setDriveStatus(`Creating ${isFolder ? "folder" : "file"} in Google Drive...`);
        try {
          const created = await createDriveFile(activeToken, { name: targetName, mimeType });
          setDriveFiles((prev) => [created, ...prev]);
          setNewFileName("");
          setDriveStatus(`Created "${created.name}" in Google Drive (ID: ${created.id}).`);
        } catch (err: any) {
          setDriveStatus(null);
          setWorkspaceError(err?.message || "Drive create failed.");
        }
      }
    );
  };

  const handleUploadDriveNote = () => {
    const activeToken = requireToken("upload text file to Google Drive");
    if (!activeToken || !newFileName.trim() || !driveUploadText.trim()) return;
    const targetName = newFileName.trim().endsWith(".md") || newFileName.trim().endsWith(".txt")
      ? newFileName.trim()
      : `${newFileName.trim()}.md`;
    confirmAction(
      "Upload Markdown/Text File to Drive",
      `Upload "${targetName}" (${driveUploadText.length} chars) to your Google Drive?`,
      "Upload File",
      false,
      async () => {
        setWorkspaceError(null);
        setDriveStatus("Uploading to Google Drive...");
        try {
          const created = await uploadTextFileToDrive(activeToken, {
            name: targetName,
            content: driveUploadText,
          });
          setDriveFiles((prev) => [created, ...prev]);
          setNewFileName("");
          setDriveUploadText("");
          setDriveStatus(`Uploaded "${created.name}" to Google Drive.`);
        } catch (err: any) {
          setDriveStatus(null);
          setWorkspaceError(err?.message || "Drive upload failed.");
        }
      }
    );
  };

  const handleDeleteDriveFile = (id: string, name: string) => {
    const activeToken = requireToken("delete a Google Drive file");
    if (!activeToken) return;
    confirmAction(
      "Delete File from Google Drive",
      `Permanently delete "${name}" from your Google Drive? This action cannot be undone.`,
      "Delete Permanently",
      true,
      async () => {
        setWorkspaceError(null);
        try {
          await deleteDriveFile(activeToken, id);
          setDriveFiles((prev) => prev.filter((f) => f.id !== id));
          setDriveStatus(`Deleted "${name}" from Google Drive.`);
        } catch (err: any) {
          setWorkspaceError(err?.message || "Drive delete failed.");
        }
      }
    );
  };

  // --- SHEETS ---
  const handleCreateSpreadsheet = () => {
    const activeToken = requireToken("create a live Google Sheet");
    if (!activeToken) return;
    confirmAction(
      "Create Live Google Spreadsheet",
      `Create a new Google Sheet titled "${sheetTitle}" in your Google Drive and populate these telemetry rows?`,
      "Create Spreadsheet",
      false,
      async () => {
        setWorkspaceError(null);
        setSheetStatus("Creating Google Sheet...");
        try {
          const created = await createSpreadsheet(activeToken, sheetTitle, sheetRows);
          setActiveSpreadsheetId(created.spreadsheetId);
          setActiveSpreadsheetUrl(created.spreadsheetUrl);
          setSheetStatus(`Live Google Sheet created (${created.spreadsheetId}).`);
        } catch (err: any) {
          setSheetStatus(null);
          setWorkspaceError(err?.message || "Sheets create failed.");
        }
      }
    );
  };

  const handleAppendSheetRow = () => {
    const activeToken = requireToken("append to Google Sheets");
    if (!activeToken) return;
    if (!activeSpreadsheetId.trim()) {
      setWorkspaceError("Create or enter a Google Spreadsheet ID first before appending rows.");
      return;
    }
    const rowValues = [
      sheetNewCell.trim() || "Live Entry",
      "asia-southeast1",
      "SARVAGYA Live",
      new Date().toLocaleTimeString(),
    ];
    confirmAction(
      "Append Row to Google Sheet",
      `Append row [${rowValues.join(", ")}] to Google Spreadsheet ${activeSpreadsheetId}?`,
      "Append Row",
      false,
      async () => {
        setWorkspaceError(null);
        try {
          await appendSpreadsheetRow(activeToken, activeSpreadsheetId.trim(), rowValues);
          const refreshed = await readSpreadsheet(activeToken, activeSpreadsheetId.trim());
          if (refreshed.length > 0) setSheetRows(refreshed);
          else setSheetRows((prev) => [...prev, rowValues]);
          setSheetNewCell("");
          setSheetStatus("Row appended cleanly via Google Sheets API v4.");
        } catch (err: any) {
          setWorkspaceError(err?.message || "Failed to append row.");
        }
      }
    );
  };

  // --- DOCS ---
  const handleLoadExistingDoc = async () => {
    const activeToken = requireToken("read an existing Google Doc");
    if (!activeToken || !docId.trim()) return;
    setWorkspaceError(null);
    setDocStatus("Loading Google Doc...");
    try {
      const loaded = await readGoogleDocText(activeToken, docId.trim());
      setDocTitle(loaded.title);
      setDocContent(loaded.content);
      setDocUrl(loaded.url);
      setDocStatus(`Loaded Google Doc "${loaded.title}" (${loaded.content.length} chars).`);
    } catch (err: any) {
      setDocStatus(null);
      setWorkspaceError(err?.message || "Failed to load Google Doc.");
    }
  };

  const handleAiDraftDoc = async () => {
    setDocAiDrafting(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aiMode: "writing",
          enableSearch: true,
          allowFallback: true,
          message: `Write a clean, structured document body for title: "${docTitle || "Executive Brief"}". Include Executive Summary, Key Objectives, Action Plan, and Risks.`,
        }),
      });
      const data = await res.json();
      if (data?.reply) {
        setDocContent(data.reply);
        setDocStatus("AI generated structured draft ready to create/append in Google Docs.");
      }
    } catch (err: any) {
      setWorkspaceError(err?.message || "AI Doc drafting failed.");
    } finally {
      setDocAiDrafting(false);
    }
  };

  const handleSaveDoc = () => {
    const activeToken = requireToken("create or update a Google Doc");
    if (!activeToken) return;
    confirmAction(
      docId ? "Append to Google Document" : "Create Google Document",
      docId
        ? `Insert the editor text into Google Doc (${docId})?`
        : `Create a new Google Doc titled "${docTitle}" and write this content?`,
      docId ? "Update Doc" : "Create Doc",
      false,
      async () => {
        setWorkspaceError(null);
        setDocStatus("Syncing with Google Docs API v1...");
        try {
          const res = await createOrUpdateGoogleDoc(activeToken, {
            documentId: docId || null,
            title: docTitle,
            content: docContent,
          });
          setDocId(res.documentId);
          setDocUrl(res.url);
          setDocStatus(`Synced with Google Docs (ID: ${res.documentId}).`);
        } catch (err: any) {
          setDocStatus(null);
          setWorkspaceError(err?.message || "Google Docs sync failed.");
        }
      }
    );
  };

  // --- CALENDAR ---
  const handleCreateCalendarEvent = () => {
    const activeToken = requireToken("create a Google Calendar event");
    if (!activeToken || !eventTitle.trim()) return;
    const startDt = eventDateTime ? new Date(eventDateTime) : new Date(Date.now() + 3600 * 1000);
    const endDt = new Date(startDt.getTime() + 45 * 60 * 1000);
    confirmAction(
      "Create Google Calendar Event",
      `Add "${eventTitle.trim()}" on ${startDt.toLocaleString()} to your primary Google Calendar?`,
      "Add Event",
      false,
      async () => {
        setWorkspaceError(null);
        try {
          const created = await createCalendarEvent(activeToken, {
            summary: eventTitle.trim(),
            startIso: startDt.toISOString(),
            endIso: endDt.toISOString(),
          });
          setCalendarEvents((prev) => [created, ...prev]);
          setEventTitle("");
          setCalendarStatus(`Added "${created.summary}" to your Google Calendar.`);
        } catch (err: any) {
          setWorkspaceError(err?.message || "Calendar event creation failed.");
        }
      }
    );
  };

  const handleDeleteCalendarEvent = (evt: CalendarEventItem) => {
    const activeToken = requireToken("delete a Google Calendar event");
    if (!activeToken) return;
    confirmAction(
      "Delete Google Calendar Event",
      `Delete "${evt.summary}" from your primary Google Calendar?`,
      "Delete Event",
      true,
      async () => {
        try {
          await deleteCalendarEvent(activeToken, evt.id);
          setCalendarEvents((prev) => prev.filter((e) => e.id !== evt.id));
          setCalendarStatus(`Deleted "${evt.summary}" from Calendar.`);
        } catch (err: any) {
          setWorkspaceError(err?.message || "Failed to delete calendar event.");
        }
      }
    );
  };

  // --- SLIDES ---
  const handleCreateSlidesDeck = () => {
    const activeToken = requireToken("create a Google Slides presentation");
    if (!activeToken || !slideTitle.trim()) return;
    confirmAction(
      "Create Google Slides Presentation",
      `Create live Google Slides deck "${slideTitle.trim()}"?`,
      "Create Deck",
      false,
      async () => {
        setWorkspaceError(null);
        setSlideStatus("Creating Google Slides deck...");
        try {
          const deck = await createPresentationDeck(activeToken, slideTitle);
          setCreatedDeck(deck);
          setSlideStatus(`Created Google Slides presentation (ID: ${deck.presentationId}).`);
        } catch (err: any) {
          setSlideStatus(null);
          setWorkspaceError(err?.message || "Slides creation failed.");
        }
      }
    );
  };

  // --- TASKS ---
  const handleCreateTask = async () => {
    const activeToken = requireToken("create a Google Task");
    if (!activeToken || !newTaskInput.trim()) return;
    setWorkspaceError(null);
    try {
      const created = await createGoogleTask(activeToken, newTaskInput.trim());
      setTasks((prev) => [created, ...prev]);
      setNewTaskInput("");
      setTasksStatus(`Task "${created.title}" synced to Google Tasks.`);
    } catch (err: any) {
      setWorkspaceError(err?.message || "Google Task creation failed.");
    }
  };

  const handleToggleTask = async (t: GoogleTaskItem) => {
    const activeToken = requireToken("update a Google Task");
    if (!activeToken) return;
    setWorkspaceError(null);
    try {
      const updated = await toggleGoogleTask(activeToken, t.id, !t.done);
      setTasks((prev) => prev.map((item) => (item.id === t.id ? updated : item)));
    } catch (err: any) {
      setWorkspaceError(err?.message || "Google Task update failed.");
    }
  };

  const handleDeleteTask = (t: GoogleTaskItem) => {
    const activeToken = requireToken("delete a Google Task");
    if (!activeToken) return;
    confirmAction(
      "Delete Google Task",
      `Remove task "${t.title}" from your Google Tasks?`,
      "Delete Task",
      true,
      async () => {
        try {
          await deleteGoogleTask(activeToken, t.id);
          setTasks((prev) => prev.filter((item) => item.id !== t.id));
          setTasksStatus(`Deleted task "${t.title}".`);
        } catch (err: any) {
          setWorkspaceError(err?.message || "Google Task deletion failed.");
        }
      }
    );
  };

  // --- AI CROSS-APP WORKFLOWS ---
  const handleRunWorkspaceWorkflow = async (presetType?: "triage" | "plan" | "brief") => {
    let promptText = workflowPrompt.trim();
    if (presetType === "triage") {
      if (!token) {
        setWorkspaceError("Authorize Google Workspace first so Gemini can summarize your real Gmail messages.");
        return;
      }
      const msgs = inboxMessages.length > 0 ? inboxMessages : await listGmailMessages(token, 8);
      if (inboxMessages.length === 0) setInboxMessages(msgs);
      const summaryInput = msgs
        .map((m, i) => `${i + 1}. From: ${m.from} | Subject: ${m.subject} | Snippet: ${m.snippet}`)
        .join("\n");
      promptText = `Triage these real Gmail messages by urgency, list concrete action items, and suggest brief responses:\n\n${summaryInput || "No messages found in inbox."}`;
    } else if (presetType === "plan") {
      promptText = `Convert this objective into (1) 5 concrete Google Tasks items and (2) 2 focused Calendar deep-work time blocks:\n${workflowPrompt.trim() || "Ship quarterly Google Workspace AI integration"}`;
    } else if (presetType === "brief") {
      promptText = `Draft a structured executive memo & 5-slide outline on:\n${workflowPrompt.trim() || "SARVAGYA Universal Google Ecosystem Hub"}`;
    }
    if (!promptText) return;

    setWorkflowLoading(true);
    setWorkflowResult(null);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aiMode: "productivity",
          enableSearch: true,
          allowFallback: true,
          message: promptText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setWorkflowResult(data.reply || "No workflow output generated.");
    } catch (err: any) {
      setWorkspaceError(err?.message || "Workspace AI workflow failed.");
    } finally {
      setWorkflowLoading(false);
    }
  };

  // --- CHAT ---
  const handleSendChatMessage = () => {
    const activeToken = requireToken("send a Google Chat message");
    if (!activeToken || !chatMessageInput.trim() || !selectedSpaceName) return;
    const msgText = chatMessageInput.trim();
    confirmAction(
      "Post Message to Google Chat",
      `Send message to Google Chat space "${selectedSpaceName}"?`,
      "Post Message",
      false,
      async () => {
        setWorkspaceError(null);
        try {
          const posted = await sendChatMessage(activeToken, selectedSpaceName, msgText);
          setChatMessages((prev) => [...prev, posted]);
          setChatMessageInput("");
          setChatStatus("Message posted to Google Chat.");
        } catch (err: any) {
          setWorkspaceError(err?.message || "Google Chat send failed.");
        }
      }
    );
  };

  // --- FORMS ---
  const handleCreateForm = () => {
    const activeToken = requireToken("create a Google Form");
    if (!activeToken || !formTitle.trim()) return;
    const questions = formQuestionsText
      .split("\n")
      .map((q) => q.trim())
      .filter(Boolean);
    confirmAction(
      "Create Live Google Form",
      `Create Google Form "${formTitle.trim()}" with ${questions.length} question(s)?`,
      "Create Form",
      false,
      async () => {
        setWorkspaceError(null);
        setFormStatus("Creating Google Form...");
        try {
          const created = await createGoogleForm(activeToken, formTitle, questions);
          setCreatedForm(created);
          setFormStatus(`Google Form created (ID: ${created.formId}).`);
        } catch (err: any) {
          setFormStatus(null);
          setWorkspaceError(err?.message || "Google Form creation failed.");
        }
      }
    );
  };

  // --- KEEP (Unified with FirebaseContext) ---
  const handleCreateKeepNote = async () => {
    if (!noteTitle.trim() && !noteText.trim()) return;
    await saveNoteToKeep({
      title: noteTitle.trim() || "Untitled Note",
      content: noteText.trim(),
      color: normalizeKeepColor(noteColor),
      pinned: true,
      labels: "Workspace",
    });
    setNoteTitle("");
    setNoteText("");
  };

  const handleDeleteKeepNote = (id: string, title: string) => {
    confirmAction(
      "Delete Google Keep Note",
      `Delete "${title}" from synced Keep Notes? This action cannot be undone.`,
      "Delete Note",
      true,
      () => {
        deleteKeepNote(id);
      }
    );
  };

  // --- MEET ---
  const handleCreateMeet = () => {
    const activeToken = requireToken("create a live Google Meet space");
    if (!activeToken) return;
    confirmAction(
      "Create Live Google Meet Space",
      "Provision a real Google Meet conferencing room via meet.googleapis.com/v2?",
      "Create Meeting Space",
      false,
      async () => {
        setWorkspaceError(null);
        setMeetStatus("Provisioning Google Meet space...");
        try {
          const created = await createMeetSpace(activeToken);
          setMeetSpace(created);
          setMeetStatus(`Meeting space active: ${created.meetingUri}`);
        } catch (err: any) {
          setMeetStatus(null);
          setWorkspaceError(err?.message || "Google Meet creation failed.");
        }
      }
    );
  };

  // --- CONTACTS ---
  const handleCreateContact = () => {
    const activeToken = requireToken("add a Google Contact");
    if (!activeToken || !newContactName.trim() || !newContactEmail.trim()) return;
    confirmAction(
      "Create Google Contact",
      `Add ${newContactName.trim()} (${newContactEmail.trim()}) to Google Contacts?`,
      "Save Contact",
      false,
      async () => {
        setWorkspaceError(null);
        try {
          const created = await createGoogleContact(activeToken, {
            name: newContactName.trim(),
            email: newContactEmail.trim(),
          });
          setContacts((prev) => [created, ...prev]);
          setNewContactName("");
          setNewContactEmail("");
          setContactsStatus(`Saved ${created.name} to Google Contacts.`);
        } catch (err: any) {
          setWorkspaceError(err?.message || "Failed to save contact.");
        }
      }
    );
  };

  // --- CLOUD SQL ---
  const handleCreateSqlEntry = async () => {
    if (!cloudSqlUser || !newEntryText.trim()) return;
    try {
      setSqlError(null);
      const headers = await getFirebaseAuthHeaders({ "Content-Type": "application/json" });
      const res = await fetch("/api/cloudsql/entries", {
        method: "POST",
        headers,
        body: JSON.stringify({
          userId: cloudSqlUser.id,
          content: newEntryText.trim(),
          date: new Date().toISOString().split("T")[0],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Insert failed (HTTP ${res.status})`);
      }
      if (data.entry) {
        setCloudSqlEntries((prev) => [data.entry, ...prev]);
        setNewEntryText("");
      }
    } catch (e: any) {
      setSqlError(e?.message || "Failed to insert record.");
    }
  };

  const handleDeleteSqlEntry = (entryId: number) => {
    if (!cloudSqlUser) return;
    confirmAction(
      "Delete Relational Entry",
      `Delete entry #${entryId} from the relational store?`,
      "Delete Row",
      true,
      async () => {
        try {
          setSqlError(null);
          const headers = await getFirebaseAuthHeaders();
          const res = await fetch(`/api/cloudsql/entries/${entryId}?userId=${cloudSqlUser.id}`, {
            method: "DELETE",
            headers,
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || data.error) {
            throw new Error(data.error || `Delete failed (HTTP ${res.status})`);
          }
          setCloudSqlEntries((prev) => prev.filter((e) => e.id !== entryId));
        } catch (e: any) {
          setSqlError(e?.message || "Failed to delete entry.");
        }
      }
    );
  };

  const appsList: Array<{ id: WorkspaceAppId; label: string; icon: React.ReactNode; badge?: string }> = [
    { id: "gmail", label: "Gmail", icon: <Mail className="w-4 h-4 text-rose-600 dark:text-rose-400" /> },
    { id: "drive", label: "Drive", icon: <Briefcase className="w-4 h-4 text-amber-600 dark:text-yellow-400" /> },
    { id: "sheets", label: "Sheets", icon: <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> },
    { id: "docs", label: "Docs", icon: <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" /> },
    { id: "calendar", label: "Calendar", icon: <Calendar className="w-4 h-4 text-amber-600 dark:text-amber-400" /> },
    { id: "slides", label: "Slides", icon: <Presentation className="w-4 h-4 text-orange-600 dark:text-orange-400" /> },
    { id: "tasks", label: "Tasks", icon: <CheckSquare className="w-4 h-4 text-cyan-600 dark:text-cyan-400" /> },
    { id: "chat", label: "Chat", icon: <MessageSquare className="w-4 h-4 text-teal-600 dark:text-teal-400" /> },
    { id: "forms", label: "Forms", icon: <ClipboardList className="w-4 h-4 text-purple-600 dark:text-purple-400" /> },
    { id: "keep", label: "Keep", icon: <Bookmark className="w-4 h-4 text-amber-600 dark:text-amber-300" /> },
    { id: "meet", label: "Meet", icon: <Video className="w-4 h-4 text-emerald-600 dark:text-emerald-300" /> },
    { id: "contacts", label: "Contacts", icon: <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" /> },
    { id: "classroom", label: "Classroom", icon: <GraduationCap className="w-4 h-4 text-green-600 dark:text-green-400" /> },
    { id: "picker", label: "Drive Search", icon: <FolderOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" /> },
    { id: "workflows", label: "AI Workflows", icon: <Zap className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />, badge: "AI" },
    { id: "cloudsql", label: "Cloud SQL & DB", icon: <Database className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-400" />, badge: "Postgres" },
  ];

  const needsTokenBanner =
    !token && selectedApp !== "keep" && selectedApp !== "cloudsql" && selectedApp !== "workflows";

  return (
    <div className="p-3 sm:p-6 w-full max-w-7xl mx-auto space-y-5 min-w-0 text-slate-900 dark:text-slate-100">
      {/* Header & Authentication Strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg dark:shadow-xl min-w-0">
        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-600 via-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-cyan-500/20 dark:shadow-cyan-950/40 shrink-0">
            <Briefcase className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
              <span>Google Workspace &amp; Cloud SQL Hub</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 whitespace-nowrap">
                🇮🇳 Made in India • Aryan Sharma
              </span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-md border whitespace-nowrap ${
                  token
                    ? "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/30"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700"
                }`}
              >
                {token ? "OAuth Token Active" : "Sign-In Required for Live APIs"}
              </span>
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 break-words mt-0.5">
              Client-Side OAuth Bearer APIs • Cloud SQL PostgreSQL • Firebase Firestore
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {user ? (
            <div className="flex items-center gap-2.5 bg-slate-50 dark:bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
              {user.photoURL ? (
                <img src={user.photoURL} alt="Account avatar" className="w-7 h-7 rounded-full border border-cyan-500 dark:border-cyan-400" />
              ) : (
                <div className="w-7 h-7 rounded-full bg-cyan-600 dark:bg-cyan-700 flex items-center justify-center text-xs font-bold text-white">
                  {user.email?.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="text-left text-xs">
                <p className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[140px]">
                  {user.displayName || user.email}
                </p>
                <p className={`text-[10px] ${token ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-300"}`}>
                  {token ? "Live Token Ready" : "Token Needed"}
                </p>
              </div>
              {!token && (
                <button
                  onClick={() => void workspaceSignIn({ includeWorkspaceScopes: true })}
                  disabled={authLoading}
                  className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold flex items-center gap-1"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Authorize</span>
                </button>
              )}
              <button
                onClick={() => workspaceSignOut()}
                className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => void workspaceSignIn({ includeWorkspaceScopes: true })}
              disabled={authLoading}
              className="px-4 py-2 bg-white hover:bg-slate-50 dark:hover:bg-slate-100 text-slate-900 border border-slate-300 dark:border-transparent rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-all shadow-sm dark:shadow-md"
            >
              <KeyRound className="w-4 h-4 text-blue-600" />
              <span>{authLoading ? "Authenticating..." : "Sign in with Google Workspace"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Auth / Workspace Error Notice */}
      {(authError || workspaceError) && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-500/40 flex items-start justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <span className="break-words">{workspaceError || authError}</span>
          </div>
          <button
            onClick={() => {
              setWorkspaceError(null);
              clearAuthError();
            }}
            className="text-rose-700 dark:text-rose-300 hover:text-rose-950 dark:hover:text-white text-[11px] font-semibold shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Horizontal App Navigation Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none border-b border-slate-200 dark:border-slate-800">
        {appsList.map((app) => {
          const isActive = selectedApp === app.id;
          return (
            <button
              key={app.id}
              onClick={() => {
                setWorkspaceError(null);
                setSelectedApp(app.id);
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 transition-all ${
                isActive
                  ? "bg-cyan-50 dark:bg-slate-800 text-cyan-700 dark:text-cyan-400 border border-cyan-400 dark:border-cyan-500/50 shadow-sm dark:shadow-md dark:shadow-cyan-950/30"
                  : "bg-white dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-800"
              }`}
            >
              {app.icon}
              <span>{app.label}</span>
              {app.badge && (
                <span className="text-[9px] px-1 rounded bg-fuchsia-100 dark:bg-fuchsia-500/20 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-300 dark:border-fuchsia-500/30">
                  {app.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Live OAuth Token Requirement Notice */}
      {needsTokenBanner && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/25 border border-amber-300 dark:border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200 min-w-0">
            <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Authorize Google Workspace for Live API Sync</p>
              <p className="text-[11px] text-amber-800/90 dark:text-amber-200/80 mt-0.5">
                OAuth Bearer tokens are kept strictly in memory (never stored in browser storage). Click Authorize to connect this panel to your real Google account.
              </p>
            </div>
          </div>
          <button
            onClick={() => void workspaceSignIn({ includeWorkspaceScopes: true })}
            disabled={authLoading}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0"
          >
            Authorize Google Workspace
          </button>
        </div>
      )}

      {/* Main Workspace Panel */}
      <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-lg dark:shadow-xl min-w-0">
        {/* 1. GMAIL */}
        {selectedApp === "gmail" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-sm">
                <Mail className="w-4 h-4 shrink-0" />
                <span>Gmail API Composer &amp; Inbox</span>
              </div>
              <button
                onClick={() => refreshActiveWorkspaceApp("gmail")}
                disabled={!token || loadingApp}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-transparent flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${loadingApp ? "animate-spin" : ""}`} />
                <span>Refresh Inbox</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
              <div className="space-y-3 min-w-0">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Recipient Email (To):</label>
                  <input
                    type="email"
                    value={emailTo}
                    onChange={(e) => setEmailTo(e.target.value)}
                    placeholder="recipient@domain.com"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Subject:</label>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Message Body:</label>
                  <textarea
                    rows={6}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500 leading-relaxed font-mono"
                  />
                </div>
                <button
                  onClick={handleSendEmail}
                  className="px-4 py-2 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition-all"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send via Gmail API</span>
                </button>
                {emailStatus && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 p-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800/40">
                    {emailStatus}
                  </p>
                )}
              </div>

              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 rounded-xl p-4 space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Inbox ({inboxMessages.length})
                  </p>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={gmailSearchQuery}
                      onChange={(e) => setGmailSearchQuery(e.target.value)}
                      placeholder="Search Gmail..."
                      className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg text-[11px] text-slate-900 dark:text-slate-200 w-32 sm:w-44 focus:outline-none focus:border-rose-500"
                    />
                    <button
                      type="button"
                      onClick={() => refreshActiveWorkspaceApp("gmail")}
                      disabled={!token || loadingApp}
                      className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-40"
                      aria-label="Search Gmail inbox"
                    >
                      <Search className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {inboxMessages.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    {token ? "No messages loaded or inbox empty." : "Authorize Google Workspace to load your Gmail messages."}
                  </p>
                ) : (
                  <div className="space-y-2 text-xs max-h-72 overflow-y-auto">
                    {inboxMessages.map((msg) => (
                      <div
                        key={msg.id}
                        onClick={() => handleOpenEmailDetail(msg)}
                        className={`p-2.5 rounded-lg border cursor-pointer space-y-1 transition ${
                          selectedEmail?.id === msg.id
                            ? "bg-white dark:bg-slate-900 border-rose-500/60 shadow-sm"
                            : "bg-white/80 dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className={`truncate ${msg.unread ? "font-bold text-slate-950 dark:text-white" : "font-semibold text-slate-800 dark:text-slate-200"}`}>
                            {msg.subject}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleEmailLabel(msg, "STARRED");
                              }}
                              aria-label="Toggle star"
                              className="p-1 text-slate-500 dark:text-slate-400 hover:text-amber-500 dark:hover:text-amber-400"
                            >
                              <Star className={`w-3.5 h-3.5 ${msg.starred ? "fill-amber-400 text-amber-500 dark:text-amber-400" : ""}`} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleEmailLabel(msg, "UNREAD");
                              }}
                              aria-label="Toggle read/unread"
                              className="p-1 text-slate-500 dark:text-slate-400 hover:text-cyan-600 dark:hover:text-cyan-400"
                            >
                              <MailOpen className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTrashEmail(msg);
                              }}
                              aria-label="Move email to trash"
                              className="p-1 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] text-rose-600 dark:text-rose-300 truncate">{msg.from}</p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">{msg.snippet}</p>
                      </div>
                    ))}
                  </div>
                )}

                {selectedEmail && (
                  <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-slate-100 truncate">{selectedEmail.subject}</span>
                      <button
                        type="button"
                        onClick={() => handleAiDraftEmailReply(selectedEmail)}
                        disabled={aiDraftingEmail}
                        className="px-2.5 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 disabled:opacity-50"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>{aiDraftingEmail ? "Drafting..." : "AI Draft Reply"}</span>
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">From: {selectedEmail.from}</div>
                    <div className="p-2.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-40 overflow-y-auto leading-relaxed">
                      {loadingEmailBody ? "Loading message body..." : selectedEmail.bodyText || selectedEmail.snippet}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 2. DRIVE */}
        {selectedApp === "drive" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-amber-600 dark:text-yellow-400 font-bold text-sm">
                <Briefcase className="w-4 h-4 shrink-0" />
                <span>Google Drive Files</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={driveSearchFilter}
                  onChange={(e) => setDriveSearchFilter(e.target.value)}
                  placeholder="Filter Drive..."
                  className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-200 w-36"
                />
                <button
                  onClick={() => refreshActiveWorkspaceApp("drive")}
                  disabled={!token || loadingApp}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-transparent flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingApp ? "animate-spin" : ""}`} />
                  <span>Reload Drive</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="New file or folder name..."
                className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-yellow-500"
              />
              <button
                type="button"
                onClick={() => handleCreateDriveFile("application/vnd.google-apps.document")}
                className="px-3.5 py-2 bg-yellow-500 hover:bg-yellow-400 dark:bg-yellow-600 dark:hover:bg-yellow-500 text-slate-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Doc</span>
              </button>
              <button
                type="button"
                onClick={() => handleCreateDriveFile("application/vnd.google-apps.folder")}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-amber-700 dark:text-yellow-300 border border-slate-300 dark:border-transparent font-semibold rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>New Folder</span>
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Upload Markdown / Plaintext File to Drive (uses name above):
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <textarea
                  rows={2}
                  value={driveUploadText}
                  onChange={(e) => setDriveUploadText(e.target.value)}
                  placeholder="Paste Markdown or plain text to upload as a Drive file..."
                  className="flex-1 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-yellow-500"
                />
                <button
                  type="button"
                  onClick={handleUploadDriveNote}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-emerald-700 dark:text-emerald-300 border border-slate-300 dark:border-transparent font-semibold rounded-lg text-xs flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Note</span>
                </button>
              </div>
            </div>

            {driveStatus && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 p-2 rounded-lg border border-emerald-300 dark:border-emerald-800/40">
                {driveStatus}
              </p>
            )}

            <div className="space-y-2">
              {driveFiles.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  {token ? "No files returned from Google Drive." : "Sign in and authorize Google Workspace to browse your Google Drive."}
                </p>
              ) : (
                driveFiles.map((file) => (
                  <div
                    key={file.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText className="w-4 h-4 text-amber-600 dark:text-yellow-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{file.name}</p>
                        <p className="text-[10px] text-slate-500 truncate">{file.mimeType}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {file.webViewLink && (
                        <a
                          href={file.webViewLink}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-cyan-600 dark:hover:text-cyan-300 rounded-lg"
                          aria-label={`Open ${file.name}`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        onClick={() => handleDeleteDriveFile(file.id, file.name)}
                        className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg"
                        aria-label={`Delete ${file.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 3. SHEETS */}
        {selectedApp === "sheets" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-sm">
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span>Google Sheets API v4</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleCreateSpreadsheet}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white dark:text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5"
                >
                  <Plus className="w-3 h-3" />
                  <span>Create Live Sheet</span>
                </button>
                {activeSpreadsheetUrl && (
                  <a
                    href={activeSpreadsheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-emerald-700 dark:text-emerald-300 border border-slate-200 dark:border-transparent rounded-lg text-xs flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open Sheet</span>
                  </a>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={sheetTitle}
                onChange={(e) => setSheetTitle(e.target.value)}
                placeholder="Spreadsheet title..."
                className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
              />
              <input
                type="text"
                value={activeSpreadsheetId}
                onChange={(e) => setActiveSpreadsheetId(e.target.value)}
                placeholder="Target Spreadsheet ID (auto-filled on create)"
                className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={sheetNewCell}
                  onChange={(e) => setSheetNewCell(e.target.value)}
                  placeholder="New row label..."
                  className="flex-1 min-w-0 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                />
                <button
                  onClick={handleAppendSheetRow}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-emerald-700 dark:text-emerald-300 border border-slate-300 dark:border-transparent font-semibold rounded-xl text-xs whitespace-nowrap"
                >
                  Append
                </button>
              </div>
            </div>

            {sheetStatus && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 p-2 rounded-lg border border-emerald-300 dark:border-emerald-800/40">
                {sheetStatus}
              </p>
            )}

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    {sheetRows[0]?.map((col, idx) => (
                      <th key={idx} className="px-4 py-2.5 font-bold">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
                  {sheetRows.slice(1).map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-4 py-2 text-slate-700 dark:text-slate-300">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. DOCS */}
        {selectedApp === "docs" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-bold text-sm">
                <FileText className="w-4 h-4 shrink-0" />
                <span>Google Docs Studio</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {docUrl && (
                  <a
                    href={docUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-blue-700 dark:text-blue-300 border border-slate-200 dark:border-transparent rounded-lg text-xs flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open in Docs</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleAiDraftDoc}
                  disabled={docAiDrafting}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-cyan-700 dark:text-cyan-300 border border-slate-200 dark:border-transparent rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{docAiDrafting ? "Drafting..." : "AI Draft Brief"}</span>
                </button>
                <button
                  onClick={handleSaveDoc}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
                >
                  <Check className="w-3 h-3" />
                  <span>{docId ? "Append to Google Doc" : "Create Google Doc"}</span>
                </button>
              </div>
            </div>

            {docStatus && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 p-2 rounded-lg border border-emerald-300 dark:border-emerald-800/40">
                {docStatus}
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={docId}
                onChange={(e) => setDocId(e.target.value)}
                placeholder="Optional: Existing Google Doc ID to read or append..."
                className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-900 dark:text-slate-200 focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={handleLoadExistingDoc}
                disabled={!token || !docId.trim()}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-blue-700 dark:text-blue-300 border border-slate-300 dark:border-transparent font-semibold rounded-xl text-xs"
              >
                Load Doc Content
              </button>
            </div>

            <input
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
            />
            <textarea
              rows={9}
              value={docContent}
              onChange={(e) => setDocContent(e.target.value)}
              className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-200 font-mono leading-relaxed focus:outline-none focus:border-blue-500"
            />
          </div>
        )}

        {/* 5. CALENDAR */}
        {selectedApp === "calendar" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-sm">
                <Calendar className="w-4 h-4 shrink-0" />
                <span>Google Calendar Events</span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Filter Calendar events"
                  value={calendarFilter}
                  onChange={(e) => setCalendarFilter(e.target.value as "all" | "today" | "week")}
                  className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200"
                >
                  <option value="all">All Upcoming</option>
                  <option value="today">Today</option>
                  <option value="week">Next 7 Days</option>
                </select>
                <button
                  onClick={() => refreshActiveWorkspaceApp("calendar")}
                  disabled={!token || loadingApp}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-transparent flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingApp ? "animate-spin" : ""}`} />
                  <span>Sync Calendar</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Event Title..."
                className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
              />
              <input
                type="datetime-local"
                value={eventDateTime}
                onChange={(e) => setEventDateTime(e.target.value)}
                className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
              />
              <button
                onClick={handleCreateCalendarEvent}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 dark:bg-amber-600 dark:hover:bg-amber-500 text-slate-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Calendar Event</span>
              </button>
            </div>

            {calendarStatus && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 p-2 rounded-lg border border-emerald-300 dark:border-emerald-800/40">
                {calendarStatus}
              </p>
            )}

            <div className="space-y-2">
              {(() => {
                const nowMs = Date.now();
                const todayStr = new Date().toISOString().slice(0, 10);
                const visibleEvents = calendarEvents.filter((evt) => {
                  if (calendarFilter === "all") return true;
                  const iso = evt.startIso || "";
                  if (calendarFilter === "today") return iso.startsWith(todayStr);
                  const ts = iso ? Date.parse(iso) : NaN;
                  return Number.isFinite(ts) && ts >= nowMs - 3600000 && ts <= nowMs + 7 * 86400000;
                });

                if (visibleEvents.length === 0) {
                  return (
                    <p className="text-xs text-slate-500 py-6 text-center">
                      {token ? "No events match the selected filter." : "Authorize Google Workspace to load your primary calendar."}
                    </p>
                  );
                }

                return visibleEvents.map((evt) => (
                  <div
                    key={evt.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Calendar className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 dark:text-slate-200 truncate">{evt.summary}</p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                          {evt.start} • <span className="text-cyan-700 dark:text-cyan-400">{evt.location}</span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {evt.htmlLink && (
                        <a
                          href={evt.htmlLink}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-300"
                          aria-label={`Open ${evt.summary}`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteCalendarEvent(evt)}
                        aria-label={`Delete ${evt.summary}`}
                        className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>
        )}

        {/* 6. SLIDES */}
        {selectedApp === "slides" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-orange-600 dark:text-orange-400 font-bold text-sm">
                <Presentation className="w-4 h-4 shrink-0" />
                <span>Google Slides API v1</span>
              </div>
              {createdDeck && (
                <a
                  href={createdDeck.url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-orange-700 dark:text-orange-300 border border-slate-200 dark:border-transparent rounded-lg text-xs flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open Deck</span>
                </a>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={slideTitle}
                onChange={(e) => setSlideTitle(e.target.value)}
                placeholder="Presentation title..."
                className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-orange-500"
              />
              <button
                onClick={handleCreateSlidesDeck}
                className="px-4 py-2 bg-orange-500 hover:bg-orange-400 dark:bg-orange-600 dark:hover:bg-orange-500 text-slate-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Presentation</span>
              </button>
            </div>

            {slideStatus && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 p-2 rounded-lg border border-emerald-300 dark:border-emerald-800/40">
                {slideStatus}
              </p>
            )}
          </div>
        )}

        {/* 7. TASKS */}
        {selectedApp === "tasks" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-cyan-600 dark:text-cyan-400 font-bold text-sm">
                <CheckSquare className="w-4 h-4 shrink-0" />
                <span>Google Tasks API v1</span>
              </div>
              <button
                onClick={() => refreshActiveWorkspaceApp("tasks")}
                disabled={!token || loadingApp}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-transparent flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${loadingApp ? "animate-spin" : ""}`} />
                <span>Sync Tasks</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                value={newTaskInput}
                onChange={(e) => setNewTaskInput(e.target.value)}
                placeholder="Add task to Google Tasks..."
                className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
              />
              <button
                onClick={handleCreateTask}
                className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 dark:bg-cyan-600 dark:hover:bg-cyan-500 text-slate-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Task</span>
              </button>
            </div>

            {tasksStatus && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 p-2 rounded-lg border border-emerald-300 dark:border-emerald-800/40">
                {tasksStatus}
              </p>
            )}

            <div className="space-y-2">
              {tasks.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  {token ? "No Google Tasks yet." : "Authorize Google Workspace to load your Google Tasks."}
                </p>
              ) : (
                tasks.map((t) => (
                  <div
                    key={t.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                      t.done
                        ? "bg-slate-50/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800/60 opacity-60 line-through text-slate-500"
                        : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleTask(t)}
                      className="flex items-center gap-2.5 flex-1 text-left min-w-0"
                    >
                      <input
                        type="checkbox"
                        checked={t.done}
                        readOnly
                        className="rounded text-cyan-500 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 pointer-events-none"
                      />
                      <span className="text-xs truncate">{t.title}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTask(t)}
                      aria-label={`Delete task ${t.title}`}
                      className="p-1 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 8. CHAT */}
        {selectedApp === "chat" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-teal-600 dark:text-teal-400 font-bold text-sm">
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>Google Chat Spaces API</span>
              </div>
              {chatSpaces.length > 0 && (
                <select
                  aria-label="Select Google Chat space"
                  value={selectedSpaceName}
                  onChange={async (e) => {
                    const space = e.target.value;
                    setSelectedSpaceName(space);
                    if (token && space) {
                      setChatMessages(await listChatMessages(token, space));
                    }
                  }}
                  className="px-3 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg text-xs text-slate-800 dark:text-slate-200"
                >
                  {chatSpaces.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.displayName}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2 max-h-56 overflow-y-auto">
              {chatMessages.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  {token ? "No spaces or messages accessible in this Google Chat account." : "Authorize Google Workspace to load Google Chat spaces."}
                </p>
              ) : (
                chatMessages.map((msg) => (
                  <div key={msg.id} className="text-xs border-b border-slate-200 dark:border-slate-900 pb-1.5">
                    <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                      <span className="font-bold text-teal-700 dark:text-teal-300">{msg.sender}</span>
                      <span>{msg.time}</span>
                    </div>
                    <p className="text-slate-800 dark:text-slate-200 mt-0.5">{msg.text}</p>
                  </div>
                ))
              )}
            </div>

            {chatStatus && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 p-2 rounded-lg border border-emerald-300 dark:border-emerald-800/40">
                {chatStatus}
              </p>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                value={chatMessageInput}
                onChange={(e) => setChatMessageInput(e.target.value)}
                placeholder="Post message to Google Chat space..."
                className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
              />
              <button
                onClick={handleSendChatMessage}
                disabled={!selectedSpaceName}
                className="px-4 py-2 bg-teal-500 hover:bg-teal-400 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-40 text-slate-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Post</span>
              </button>
            </div>
          </div>
        )}

        {/* 9. FORMS */}
        {selectedApp === "forms" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-purple-600 dark:text-purple-400 font-bold text-sm">
                <ClipboardList className="w-4 h-4 shrink-0" />
                <span>Google Forms API v1</span>
              </div>
              {createdForm && (
                <a
                  href={createdForm.responderUri}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-purple-700 dark:text-purple-300 border border-slate-200 dark:border-transparent rounded-lg text-xs flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open Live Form</span>
                </a>
              )}
            </div>

            <input
              type="text"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="Form Title..."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-500"
            />
            <div>
              <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Questions (one per line):</label>
              <textarea
                rows={4}
                value={formQuestionsText}
                onChange={(e) => setFormQuestionsText(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-500"
              />
            </div>
            <button
              onClick={handleCreateForm}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Google Form</span>
            </button>

            {formStatus && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 p-2 rounded-lg border border-emerald-300 dark:border-emerald-800/40">
                {formStatus}
              </p>
            )}
          </div>
        )}

        {/* 10. KEEP (Unified via FirebaseContext) */}
        {selectedApp === "keep" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-300 font-bold text-sm">
                <Bookmark className="w-4 h-4 shrink-0" />
                <span>Google Keep Synced Notes ({notes.length})</span>
              </div>
              <span className="text-[11px] px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-amber-700 dark:text-amber-300 border border-slate-300 dark:border-slate-700 font-mono">
                {notesSyncStatus === "synced"
                  ? "Firestore Cloud Synced"
                  : notesSyncStatus === "syncing"
                  ? "Syncing..."
                  : "Saved Locally"}
              </span>
            </div>

            <div className="bg-amber-50/50 dark:bg-slate-950/90 border border-amber-300 dark:border-amber-500/30 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-700 dark:text-amber-300">Quick Note Composer</span>
                <div className="flex items-center gap-1.5">
                  {KEEP_COLOR_PALETTE.filter((c) =>
                    ["sand", "sage", "fog", "blossom", "coral"].includes(c.id)
                  ).map((col) => (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => setNoteColor(col.id)}
                      className={`w-4 h-4 rounded-full border ${col.border} ${col.swatch} transition ${
                        normalizeKeepColor(noteColor) === col.id ? "ring-2 ring-amber-500 dark:ring-white scale-110" : "opacity-65 hover:opacity-100"
                      }`}
                      title={col.name}
                      aria-label={`Note color ${col.name}`}
                    />
                  ))}
                </div>
              </div>
              <input
                type="text"
                placeholder="Title..."
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg p-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
              />
              <textarea
                placeholder="Take a note..."
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                rows={2}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg p-2.5 text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
              />
              <div className="flex justify-end">
                <button
                  onClick={handleCreateKeepNote}
                  disabled={!noteTitle.trim() && !noteText.trim()}
                  className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>Save &amp; Pin Note</span>
                </button>
              </div>
            </div>

            <input
              type="text"
              placeholder="Search synced Keep notes..."
              value={noteSearchQuery}
              onChange={(e) => setNoteSearchQuery(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-800 dark:text-slate-300 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {notes
                .filter(
                  (n) =>
                    !noteSearchQuery.trim() ||
                    n.title.toLowerCase().includes(noteSearchQuery.toLowerCase()) ||
                    (n.content || "").toLowerCase().includes(noteSearchQuery.toLowerCase())
                )
                .map((note) => {
                  const colStyle = getKeepColorStyle(note.color);
                  return (
                  <div
                    key={note.id}
                    className={`p-4 rounded-xl border space-y-2 text-xs ${colStyle.bg} ${colStyle.border}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100 min-w-0">
                        <Bookmark className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span className="truncate">{note.title}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => navigator.clipboard.writeText(`${note.title}\n\n${note.content}`)}
                          className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded"
                          aria-label="Copy note"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteKeepNote(note.id, note.title)}
                          className="p-1 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded"
                          aria-label="Delete note"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 text-[11px] leading-relaxed whitespace-pre-wrap line-clamp-4">
                      {note.content}
                    </p>
                  </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* 11. MEET */}
        {selectedApp === "meet" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-bold text-sm">
                <Video className="w-4 h-4 shrink-0" />
                <span>Google Meet API v2</span>
              </div>
              <span className="text-xs text-slate-600 dark:text-slate-400 font-mono">meet.googleapis.com/v2/spaces</span>
            </div>

            <div className="p-5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-center space-y-3">
              <p className="text-xs text-slate-700 dark:text-slate-300">
                Create an official Google Meet conferencing room using your Workspace OAuth credentials:
              </p>
              {meetSpace && (
                <p className="text-xs sm:text-sm font-mono text-cyan-700 dark:text-cyan-300 bg-white dark:bg-slate-900 py-2 px-4 rounded-lg inline-block border border-slate-300 dark:border-slate-800 break-all">
                  {meetSpace.meetingUri}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={handleCreateMeet}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white dark:text-slate-950 font-bold rounded-xl text-xs flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Live Meeting Space</span>
                </button>
                {meetSpace?.meetingUri && (
                  <a
                    href={meetSpace.meetingUri}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-transparent font-semibold rounded-xl text-xs flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Join Meeting</span>
                  </a>
                )}
              </div>
              {meetStatus && <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-2">{meetStatus}</p>}
            </div>
          </div>
        )}

        {/* 12. CONTACTS */}
        {selectedApp === "contacts" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-sm">
                <Users className="w-4 h-4 shrink-0" />
                <span>Google Contacts Directory ({contacts.length})</span>
              </div>
              <button
                onClick={() => refreshActiveWorkspaceApp("contacts")}
                disabled={!token || loadingApp}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-transparent flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${loadingApp ? "animate-spin" : ""}`} />
                <span>Reload</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={newContactName}
                onChange={(e) => setNewContactName(e.target.value)}
                placeholder="Contact Name..."
                className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100"
              />
              <input
                type="email"
                value={newContactEmail}
                onChange={(e) => setNewContactEmail(e.target.value)}
                placeholder="Contact Email..."
                className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                onClick={handleCreateContact}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Contact</span>
              </button>
            </div>

            {contactsStatus && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 p-2 rounded-lg border border-emerald-300 dark:border-emerald-800/40">
                {contactsStatus}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {contacts.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center col-span-full">
                  {token ? "No contacts retrieved." : "Authorize Google Workspace to load Google Contacts."}
                </p>
              ) : (
                contacts.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900/60 border border-indigo-300 dark:border-indigo-500/40 flex items-center justify-center font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                        {c.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 dark:text-slate-200 truncate">{c.name}</p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">{c.email}</p>
                      </div>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 shrink-0">
                      {c.role}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 13. CLASSROOM */}
        {selectedApp === "classroom" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-green-600 dark:text-green-400 font-bold text-sm">
                <GraduationCap className="w-4 h-4 shrink-0" />
                <span>Google Classroom Courses ({courses.length})</span>
              </div>
              <button
                onClick={() => refreshActiveWorkspaceApp("classroom")}
                disabled={!token || loadingApp}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-transparent flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${loadingApp ? "animate-spin" : ""}`} />
                <span>Reload</span>
              </button>
            </div>

            {classroomStatus && <p className="text-xs text-emerald-700 dark:text-emerald-400">{classroomStatus}</p>}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {courses.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center col-span-full">
                  {token ? "No active Google Classroom courses in this account." : "Authorize Google Workspace to load Google Classroom courses."}
                </p>
              ) : (
                courses.map((crs) => (
                  <div key={crs.id} className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2 text-xs">
                    <p className="font-bold text-green-700 dark:text-green-300 text-sm">{crs.name}</p>
                    <p className="text-slate-600 dark:text-slate-400 text-[11px]">
                      {crs.section} • {crs.room}
                    </p>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-900 text-[10px] text-slate-500 flex justify-between">
                      <span>Course ID: {crs.id}</span>
                      {crs.alternateLink && (
                        <a href={crs.alternateLink} target="_blank" rel="noreferrer" className="text-emerald-600 dark:text-emerald-400 hover:underline">
                          Open Course
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 14. DRIVE SEARCH & PICKER */}
        {selectedApp === "picker" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400 font-bold text-sm">
                <FolderOpen className="w-4 h-4 shrink-0" />
                <span>Google Drive File Search &amp; Selector</span>
              </div>
              <span className="text-xs text-slate-600 dark:text-slate-400 font-mono">drive.googleapis.com/v3/files</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search file name in your Google Drive..."
                className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
              />
              <button
                onClick={() => refreshActiveWorkspaceApp("picker")}
                disabled={!token || loadingApp}
                className="px-4 py-2 bg-sky-500 hover:bg-sky-400 dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-40 text-slate-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search Drive</span>
              </button>
            </div>

            {driveFiles.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {driveFiles.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPickedFile(f)}
                    className={`p-3 rounded-xl border text-left text-xs transition ${
                      pickedFile?.id === f.id
                        ? "bg-sky-50 dark:bg-sky-950/30 border-sky-400 dark:border-sky-500/60 text-sky-800 dark:text-sky-200"
                        : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    <p className="font-semibold truncate">{f.name}</p>
                    <p className="text-[10px] text-slate-500 truncate">{f.mimeType}</p>
                  </button>
                ))}
              </div>
            )}

            {pickedFile && (
              <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-sky-300 dark:border-sky-500/30 rounded-xl text-xs space-y-1">
                <p className="font-bold text-sky-700 dark:text-sky-300">Selected File:</p>
                <p className="text-slate-800 dark:text-slate-200">{pickedFile.name}</p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {pickedFile.mimeType} • ID: {pickedFile.id}
                </p>
              </div>
            )}
          </div>
        )}

        {/* 14B. AI WORKSPACE WORKFLOWS */}
        {selectedApp === "workflows" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-cyan-600 dark:text-cyan-400 font-bold text-sm">
                <Zap className="w-4 h-4 shrink-0" />
                <span>AI Cross-App Workspace Workflows</span>
              </div>
              <span className="text-[11px] text-slate-600 dark:text-slate-400">
                Explicit OAuth &amp; Confirmation Gated
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => handleRunWorkspaceWorkflow("triage")}
                disabled={workflowLoading}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 text-left space-y-1 transition"
              >
                <div className="font-bold text-rose-600 dark:text-rose-300 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5" />
                  <span>Inbox AI Triage</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Reads your live Gmail inbox (requires OAuth) &amp; ranks priority actions.
                </p>
              </button>
              <button
                type="button"
                onClick={() => handleRunWorkspaceWorkflow("plan")}
                disabled={workflowLoading}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 text-left space-y-1 transition"
              >
                <div className="font-bold text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Prompt → Tasks &amp; Calendar</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Turns your goal below into Google Tasks items &amp; deep-work blocks.
                </p>
              </button>
              <button
                type="button"
                onClick={() => handleRunWorkspaceWorkflow("brief")}
                disabled={workflowLoading}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 text-left space-y-1 transition"
              >
                <div className="font-bold text-blue-600 dark:text-blue-300 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Prompt → Doc &amp; Slides Plan</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Drafts a crisp memo plus slide-by-slide presentation outline.
                </p>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={workflowPrompt}
                onChange={(e) => setWorkflowPrompt(e.target.value)}
                placeholder="Describe a cross-app Workspace workflow goal..."
                className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="button"
                onClick={() => handleRunWorkspaceWorkflow()}
                disabled={workflowLoading || !workflowPrompt.trim()}
                className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 dark:bg-cyan-600 dark:hover:bg-cyan-500 disabled:opacity-40 text-slate-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                {workflowLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>Run Workflow</span>
              </button>
            </div>

            {workflowResult && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-cyan-700 dark:text-cyan-300">Workflow Output</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDocContent(workflowResult);
                        setSelectedApp("docs");
                      }}
                      className="px-2.5 py-1 rounded bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-blue-700 dark:text-blue-300 border border-slate-300 dark:border-transparent text-[11px] font-medium"
                    >
                      Send to Docs Editor
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEmailBody(workflowResult);
                        setSelectedApp("gmail");
                      }}
                      className="px-2.5 py-1 rounded bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-rose-700 dark:text-rose-300 border border-slate-300 dark:border-transparent text-[11px] font-medium"
                    >
                      Send to Gmail Composer
                    </button>
                  </div>
                </div>
                <div className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-72 overflow-y-auto">
                  {workflowResult}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 15. CLOUD SQL & FIRESTORE */}
        {selectedApp === "cloudsql" && (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-fuchsia-600 dark:text-fuchsia-400 font-bold text-sm">
                <Database className="w-4 h-4 shrink-0" />
                <span>Firebase Firestore &amp; Persistent Store</span>
              </div>
              <span className="text-xs px-2 py-0.5 rounded font-bold border bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/30">
                {cloudSqlStatusInfo?.operational
                  ? `PostgreSQL Live: ${cloudSqlStatusInfo.instanceName}`
                  : "Firestore & Local Persistent Store Active"}
              </span>
            </div>

            {sqlError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-300 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{sqlError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSqlError(null)}
                  className="text-[11px] underline text-rose-700 dark:text-rose-200"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-600 dark:text-slate-400 text-[10px]">Primary Cloud Store</p>
                <p className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">Cloud Firestore</p>
                <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                  Firebase Realtime Sync
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-600 dark:text-slate-400 text-[10px]">Environment</p>
                <p className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">{cloudSqlStatusInfo?.region || "us-central1"}</p>
                <p className="text-[10px] text-cyan-600 dark:text-cyan-400">{cloudSqlStatusInfo?.project || "gen-lang-client-0638132824"}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-600 dark:text-slate-400 text-[10px]">Persistence Mode</p>
                <p className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {cloudSqlStatusInfo?.operational ? "Drizzle ORM Pool" : "Atomic Persistent Store"}
                </p>
                <p className="text-[10px] text-fuchsia-600 dark:text-fuchsia-400">
                  User-Scoped Storage Active
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Insert Record into {cloudSqlStatusInfo?.operational ? "Cloud SQL PostgreSQL" : "Persistent Relational Store"}:
              </label>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  value={newEntryText}
                  onChange={(e) => setNewEntryText(e.target.value)}
                  placeholder={cloudSqlUser ? "Enter record content..." : "Sign in above to write records..."}
                  disabled={!cloudSqlUser}
                  className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-fuchsia-500 disabled:opacity-50"
                />
                <button
                  onClick={handleCreateSqlEntry}
                  disabled={!cloudSqlUser || !newEntryText.trim()}
                  className="px-4 py-2 bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Insert Row</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Stored Rows ({cloudSqlEntries.length}) {sqlLoading ? "• Syncing..." : ""}
                </p>
                {cloudSqlUser && (
                  <button
                    onClick={() => loadCloudSqlEntries(cloudSqlUser.id)}
                    className="text-[11px] text-fuchsia-600 dark:text-fuchsia-300 hover:underline flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" /> Refresh
                  </button>
                )}
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {cloudSqlEntries.map((ent) => (
                  <div
                    key={ent.id}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-slate-800 dark:text-slate-200 break-words min-w-0 flex-1">{ent.content}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] text-slate-500 font-mono">{ent.date}</span>
                      <button
                        onClick={() => handleDeleteSqlEntry(ent.id)}
                        className="p-1 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                        aria-label={`Delete PostgreSQL row ${ent.id}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {cloudSqlEntries.length === 0 && (
                  <p className="text-xs text-slate-500 italic p-3 text-center">
                    No entries in Cloud SQL yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mandatory Action Confirmation Modal */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 dark:bg-black/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  confirmModal.isDestructive ? "bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400" : "bg-cyan-100 dark:bg-cyan-500/20 text-cyan-600 dark:text-cyan-400"
                }`}
              >
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{confirmModal.title}</h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">Explicit User Authorization Required</p>
              </div>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800/80">
              {confirmModal.description}
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={confirmModal.onConfirm}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold shadow-md ${
                  confirmModal.isDestructive ? "bg-rose-600 hover:bg-rose-500" : "bg-cyan-600 hover:bg-cyan-500"
                }`}
              >
                {confirmModal.actionLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
