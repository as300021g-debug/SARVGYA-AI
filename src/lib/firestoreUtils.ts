/**
 * Pure sanitization & validation helpers matching firestore.rules and firebase-blueprint.json.
 * No undefined fields are ever emitted so Firestore setDoc/updateDoc succeeds reliably.
 */

export interface SanitizedPersonalMemory {
  id: string;
  category: string;
  fact: string;
  approved: boolean;
  sensitivity?: string;
  dateAdded?: string;
}

export interface SanitizedChatMessage {
  id: string;
  role: "user" | "model";
  content: string;
  timestamp: string;
}

export function sanitizeFirestoreId(rawId: string | undefined, prefix: string): string {
  const cleaned = (rawId || "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 120);
  return cleaned || `${prefix}_${Date.now()}`;
}

export function sanitizePersonalMemoryPayload(input: {
  id?: string;
  category?: string;
  fact: string;
  approved?: boolean;
  sensitivity?: string;
  dateAdded?: string;
}): SanitizedPersonalMemory {
  const payload: SanitizedPersonalMemory = {
    id: sanitizeFirestoreId(input.id, "mem"),
    category: (input.category || "governance").trim().slice(0, 64) || "governance",
    fact: (input.fact || "").trim().slice(0, 4000),
    approved: input.approved !== undefined ? Boolean(input.approved) : true,
  };

  if (input.sensitivity && input.sensitivity.trim()) {
    payload.sensitivity = input.sensitivity.trim().slice(0, 32);
  }
  payload.dateAdded = (input.dateAdded || new Date().toISOString()).slice(0, 64);

  return payload;
}

export function sanitizeChatMessagePayload(input: {
  id?: string;
  role: "user" | "model";
  content: string;
  timestamp?: string;
}): SanitizedChatMessage {
  return {
    id: sanitizeFirestoreId(input.id, "msg"),
    role: input.role === "user" ? "user" : "model",
    content: (input.content || "").slice(0, 50000),
    timestamp: (input.timestamp || new Date().toISOString()).slice(0, 64),
  };
}
