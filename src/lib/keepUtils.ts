import { KeepNote } from "../types";

export const MAX_NOTE_TITLE_LEN = 256;
export const MAX_NOTE_CONTENT_LEN = 10000;
export const MAX_NOTE_LABELS_LEN = 256;
export const MAX_NOTE_COLOR_LEN = 32;
export const MAX_CHECKLIST_ITEMS = 100;
export const MAX_CHECKLIST_ITEM_LEN = 500;

export interface KeepColorSpec {
  id: string;
  bg: string;
  border: string;
  swatch: string;
  name: string;
}

export const KEEP_COLOR_PALETTE: KeepColorSpec[] = [
  { id: "default", bg: "bg-white dark:bg-slate-900", border: "border-slate-200 dark:border-slate-800", swatch: "bg-slate-300 dark:bg-slate-700", name: "Default" },
  { id: "coral", bg: "bg-rose-50 dark:bg-rose-950/60", border: "border-rose-200 dark:border-rose-700/60", swatch: "bg-rose-500", name: "Coral" },
  { id: "peach", bg: "bg-amber-50 dark:bg-amber-950/60", border: "border-amber-200 dark:border-amber-700/60", swatch: "bg-amber-500", name: "Peach" },
  { id: "sand", bg: "bg-yellow-50 dark:bg-yellow-950/60", border: "border-yellow-200 dark:border-yellow-700/60", swatch: "bg-yellow-500", name: "Sand" },
  { id: "mint", bg: "bg-emerald-50 dark:bg-emerald-950/60", border: "border-emerald-200 dark:border-emerald-700/60", swatch: "bg-emerald-500", name: "Mint" },
  { id: "sage", bg: "bg-teal-50 dark:bg-teal-950/60", border: "border-teal-200 dark:border-teal-700/60", swatch: "bg-teal-500", name: "Sage" },
  { id: "fog", bg: "bg-sky-50 dark:bg-sky-950/60", border: "border-sky-200 dark:border-sky-700/60", swatch: "bg-sky-500", name: "Fog" },
  { id: "storm", bg: "bg-blue-50 dark:bg-blue-950/60", border: "border-blue-200 dark:border-blue-700/60", swatch: "bg-blue-500", name: "Storm" },
  { id: "dusk", bg: "bg-indigo-50 dark:bg-indigo-950/60", border: "border-indigo-200 dark:border-indigo-700/60", swatch: "bg-indigo-500", name: "Dusk" },
  { id: "blossom", bg: "bg-purple-50 dark:bg-purple-950/60", border: "border-purple-200 dark:border-purple-700/60", swatch: "bg-purple-500", name: "Blossom" },
  { id: "clay", bg: "bg-stone-100 dark:bg-stone-900", border: "border-stone-300 dark:border-stone-700", swatch: "bg-stone-500", name: "Clay" },
];

const KEEP_COLOR_ALIASES: Record<string, string> = {
  yellow: "sand",
  amber: "peach",
  orange: "peach",
  teal: "sage",
  green: "mint",
  emerald: "mint",
  blue: "fog",
  sky: "fog",
  indigo: "dusk",
  purple: "blossom",
  lavender: "blossom",
  pink: "blossom",
  red: "coral",
  rose: "coral",
  gray: "clay",
  grey: "clay",
  brown: "clay",
};

const VALID_KEEP_COLOR_IDS = new Set(KEEP_COLOR_PALETTE.map((c) => c.id));

/**
 * Normalizes legacy/alias note colors (e.g. yellow, teal, blue, lavender, purple, red)
 * onto canonical Google Keep color IDs so colors render & filter identically across modules.
 */
export function normalizeKeepColor(color?: string): string {
  const normalized = (color || "default").trim().toLowerCase().slice(0, MAX_NOTE_COLOR_LEN);
  if (!normalized) return "default";
  if (VALID_KEEP_COLOR_IDS.has(normalized)) return normalized;
  return KEEP_COLOR_ALIASES[normalized] || "default";
}

export function getKeepColorStyle(color?: string): KeepColorSpec {
  const canonical = normalizeKeepColor(color);
  return KEEP_COLOR_PALETTE.find((c) => c.id === canonical) || KEEP_COLOR_PALETTE[0];
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface RawKeepNoteInput {
  id?: string;
  title?: string;
  content?: string;
  color?: string;
  pinned?: boolean;
  labels?: string;
  checklist?: ChecklistItem[];
  authorId: string;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Normalizes and validates a KeepNote payload for Firestore persistence.
 * Strictly strips undefined properties (which cause Firestore setDoc/updateDoc errors)
 * and enforces documented field length & array size bounds from firebase-blueprint.json.
 */
export function sanitizeKeepNotePayload(input: RawKeepNoteInput): KeepNote {
  const nowIso = new Date().toISOString();
  const safeId = (input.id || `note-${Date.now()}`)
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .slice(0, 128);

  const rawTitle = (input.title || "").trim();
  const safeTitle = (rawTitle || "Untitled Note").slice(0, MAX_NOTE_TITLE_LEN);
  const safeContent = (input.content || "").trim().slice(0, MAX_NOTE_CONTENT_LEN);
  const safeColor = normalizeKeepColor(input.color);
  const safeLabels = (input.labels || "").trim().slice(0, MAX_NOTE_LABELS_LEN);
  const safeAuthorId = (input.authorId || "local_user").trim().slice(0, 128);

  const sanitized: KeepNote = {
    id: safeId,
    title: safeTitle,
    content: safeContent,
    color: safeColor,
    pinned: Boolean(input.pinned),
    labels: safeLabels,
    authorId: safeAuthorId,
    createdAt: input.createdAt || nowIso,
    updatedAt: input.updatedAt || nowIso,
  };

  if (Array.isArray(input.checklist) && input.checklist.length > 0) {
    sanitized.checklist = input.checklist
      .slice(0, MAX_CHECKLIST_ITEMS)
      .filter((item) => item && typeof item.text === "string" && item.text.trim().length > 0)
      .map((item, idx) => ({
        id: (item.id || `item-${Date.now()}-${idx}`).replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 64),
        text: item.text.trim().slice(0, MAX_CHECKLIST_ITEM_LEN),
        done: Boolean(item.done),
      }));
  }

  return sanitized;
}

/**
 * Produces an immutable-safe partial update object for Firestore updateDoc.
 * Never includes authorId, createdAt, id, or undefined keys.
 */
export function sanitizeKeepNoteUpdate(updates: Partial<RawKeepNoteInput>): Record<string, unknown> {
  const clean: Record<string, unknown> = {
    updatedAt: new Date().toISOString(),
  };

  if (updates.title !== undefined) {
    clean.title = (updates.title.trim() || "Untitled Note").slice(0, MAX_NOTE_TITLE_LEN);
  }
  if (updates.content !== undefined) {
    clean.content = updates.content.trim().slice(0, MAX_NOTE_CONTENT_LEN);
  }
  if (updates.color !== undefined) {
    clean.color = normalizeKeepColor(updates.color);
  }
  if (updates.pinned !== undefined) {
    clean.pinned = Boolean(updates.pinned);
  }
  if (updates.labels !== undefined) {
    clean.labels = updates.labels.trim().slice(0, MAX_NOTE_LABELS_LEN);
  }
  if (Array.isArray(updates.checklist)) {
    clean.checklist = updates.checklist
      .slice(0, MAX_CHECKLIST_ITEMS)
      .filter((item) => item && typeof item.text === "string" && item.text.trim().length > 0)
      .map((item, idx) => ({
        id: (item.id || `item-${Date.now()}-${idx}`).replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 64),
        text: item.text.trim().slice(0, MAX_CHECKLIST_ITEM_LEN),
        done: Boolean(item.done),
      }));
  }

  return clean;
}

/**
 * Builds a concise Google Keep note title from a chat response.
 */
export function formatChatNoteTitle(content: string, modelUsed?: string): string {
  const firstLine = content
    .split("\n")
    .map((line) => line.replace(/^[#>*\-\s`]+/, "").trim())
    .find((line) => line.length > 0);

  if (!firstLine) {
    return modelUsed ? `AI Note (${modelUsed})` : "Saved AI Insight";
  }

  const clean = firstLine.replace(/\*\*/g, "").trim();
  return clean.length > 64 ? `${clean.slice(0, 61)}...` : clean;
}
