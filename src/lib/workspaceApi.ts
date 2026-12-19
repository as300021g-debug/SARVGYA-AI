/**
 * Pure Google Workspace REST API helpers & MIME encoders.
 * All workspace API calls execute directly from the browser using the user's
 * in-memory OAuth Bearer token (`accessToken`), with zero server-side secret storage.
 */

export interface GmailMessageSummary {
  id: string;
  threadId?: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  unread?: boolean;
  starred?: boolean;
  bodyText?: string;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  startIso?: string;
  location: string;
  htmlLink?: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  done: boolean;
  due?: string;
}

export interface GoogleContactItem {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface GoogleClassroomCourse {
  id: string;
  name: string;
  section: string;
  room: string;
  alternateLink?: string;
}

export interface GoogleChatSpace {
  name: string;
  displayName: string;
  type?: string;
}

export interface GoogleChatMessage {
  id: string;
  sender: string;
  text: string;
  time: string;
}

/**
 * Encodes UTF-8 string into RFC 4648 URL-safe Base64 for Gmail API `raw` payload.
 */
export function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Decodes RFC 4648 URL-safe Base64 Gmail MIME body parts cleanly into UTF-8.
 */
export function decodeBase64Url(input: string): string {
  if (!input) return "";
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

function extractGmailPartByMime(payload: any, targetMime: "text/plain" | "text/html"): string {
  if (!payload) return "";
  const mime = String(payload.mimeType || "").toLowerCase();
  if (mime === targetMime && payload.body?.data) {
    return decodeBase64Url(String(payload.body.data));
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const found = extractGmailPartByMime(part, targetMime);
      if (found) return found;
    }
  }
  return "";
}

/**
 * Extracts readable plain text from a Gmail API message payload tree.
 */
export function extractGmailPlainText(payload: any): string {
  if (!payload) return "";
  const plain = extractGmailPartByMime(payload, "text/plain");
  if (plain) return plain;

  const html = extractGmailPartByMime(payload, "text/html");
  if (html) {
    return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }

  if (payload.body?.data) {
    const raw = decodeBase64Url(String(payload.body.data));
    return raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }
  return "";
}

/**
 * Builds an RFC 2822 email message and returns its base64url encoded string.
 */
export function buildRawEmailPayload(params: {
  to: string;
  subject: string;
  body: string;
}): string {
  const cleanTo = params.to.replace(/[\r\n]/g, "").trim();
  const cleanSubject = params.subject.replace(/[\r\n]/g, "").trim();
  const mime = [
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject}`,
    "Content-Type: text/plain; charset=utf-8",
    "MIME-Version: 1.0",
    "",
    params.body,
  ].join("\r\n");
  return encodeBase64Url(mime);
}

/**
 * Translates Google API HTTP error responses into clear, user-actionable messages.
 */
export async function parseGoogleApiError(res: Response, serviceName: string): Promise<string> {
  let detail = `HTTP ${res.status}`;
  try {
    const json = await res.json();
    detail = json?.error?.message || json?.error_description || detail;
  } catch {
    // keep status fallback
  }

  if (res.status === 401) {
    return `${serviceName}: OAuth session expired or unauthorized. Click "Authorize Live Google Workspace" to refresh your Bearer token.`;
  }
  if (res.status === 403) {
    return `${serviceName}: Permission/scope denied or API not enabled (${detail}).`;
  }
  return `${serviceName} error: ${detail}`;
}

async function googleFetch<T>(
  url: string,
  token: string,
  serviceName: string,
  init: RequestInit = {}
): Promise<T> {
  if (!token) {
    throw new Error(`${serviceName} requires an active Google Workspace OAuth token. Sign in with Google first.`);
  }
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    throw new Error(await parseGoogleApiError(res, serviceName));
  }
  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : (undefined as T);
}

// -----------------------------------------------------------------------------
// 1. GMAIL
// -----------------------------------------------------------------------------
export async function listGmailMessages(
  token: string,
  maxResults = 10,
  searchQuery = ""
): Promise<GmailMessageSummary[]> {
  const qParam = searchQuery.trim() ? `&q=${encodeURIComponent(searchQuery.trim())}` : "";
  const listData = await googleFetch<{ messages?: Array<{ id: string; threadId?: string }> }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}${qParam}`,
    token,
    "Gmail"
  );
  const items = listData?.messages || [];
  const details = await Promise.all(
    items.map(async (m): Promise<GmailMessageSummary | null> => {
      try {
        const msg = await googleFetch<any>(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
            m.id
          )}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
          token,
          "Gmail"
        );
        const headers: Array<{ name: string; value: string }> = msg?.payload?.headers || [];
        const getHeader = (name: string) =>
          headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || "";
        const labels: string[] = Array.isArray(msg?.labelIds) ? msg.labelIds : [];
        return {
          id: String(msg.id || m.id),
          threadId: msg.threadId ? String(msg.threadId) : m.threadId,
          subject: getHeader("Subject") || "(No Subject)",
          from: getHeader("From") || "Unknown Sender",
          date: getHeader("Date") || "",
          snippet: String(msg.snippet || ""),
          unread: labels.includes("UNREAD"),
          starred: labels.includes("STARRED"),
        };
      } catch {
        return null;
      }
    })
  );
  return details.filter((d): d is GmailMessageSummary => d !== null);
}

export async function getGmailMessageDetail(token: string, messageId: string): Promise<GmailMessageSummary> {
  const msg = await googleFetch<any>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
    token,
    "Gmail Read"
  );
  const headers: Array<{ name: string; value: string }> = msg?.payload?.headers || [];
  const getHeader = (name: string) =>
    headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || "";
  const labels: string[] = Array.isArray(msg?.labelIds) ? msg.labelIds : [];
  return {
    id: String(msg.id || messageId),
    threadId: msg.threadId ? String(msg.threadId) : undefined,
    subject: getHeader("Subject") || "(No Subject)",
    from: getHeader("From") || "Unknown Sender",
    date: getHeader("Date") || "",
    snippet: String(msg.snippet || ""),
    unread: labels.includes("UNREAD"),
    starred: labels.includes("STARRED"),
    bodyText: extractGmailPlainText(msg.payload) || String(msg.snippet || ""),
  };
}

export async function modifyGmailLabels(
  token: string,
  messageId: string,
  params: { addLabelIds?: string[]; removeLabelIds?: string[] }
): Promise<void> {
  await googleFetch<any>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
    token,
    "Gmail Labels",
    {
      method: "POST",
      body: JSON.stringify({
        addLabelIds: params.addLabelIds || [],
        removeLabelIds: params.removeLabelIds || [],
      }),
    }
  );
}

export async function trashGmailMessage(token: string, messageId: string): Promise<void> {
  await googleFetch<any>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/trash`,
    token,
    "Gmail Trash",
    { method: "POST" }
  );
}

export async function sendGmailMessage(
  token: string,
  params: { to: string; subject: string; body: string }
): Promise<{ id: string; threadId?: string }> {
  const raw = buildRawEmailPayload(params);
  return googleFetch<{ id: string; threadId?: string }>(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    token,
    "Gmail Send",
    {
      method: "POST",
      body: JSON.stringify({ raw }),
    }
  );
}

// -----------------------------------------------------------------------------
// 2. GOOGLE DRIVE & PICKER SEARCH
// -----------------------------------------------------------------------------
export async function listDriveFiles(
  token: string,
  searchTerm = ""
): Promise<DriveFileItem[]> {
  const qParts = ["trashed = false"];
  if (searchTerm.trim()) {
    const safe = searchTerm.trim().replace(/'/g, "\\'");
    qParts.push(`name contains '${safe}'`);
  }
  const q = encodeURIComponent(qParts.join(" and "));
  const fields = encodeURIComponent("files(id,name,mimeType,size,modifiedTime,webViewLink)");
  const data = await googleFetch<{ files?: DriveFileItem[] }>(
    `https://www.googleapis.com/drive/v3/files?pageSize=20&orderBy=modifiedTime%20desc&q=${q}&fields=${fields}`,
    token,
    "Google Drive"
  );
  return data?.files || [];
}

export async function createDriveFile(
  token: string,
  params: { name: string; mimeType?: string }
): Promise<DriveFileItem> {
  return googleFetch<DriveFileItem>(
    "https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,webViewLink,modifiedTime",
    token,
    "Google Drive Create",
    {
      method: "POST",
      body: JSON.stringify({
        name: params.name.trim(),
        mimeType: params.mimeType || "application/vnd.google-apps.document",
      }),
    }
  );
}

export async function uploadTextFileToDrive(
  token: string,
  params: { name: string; content: string; mimeType?: string }
): Promise<DriveFileItem> {
  if (!token) {
    throw new Error("Google Drive Upload requires an active Google Workspace OAuth token.");
  }
  const boundary = `sarvagya_boundary_${Date.now()}`;
  const mime = params.mimeType || "text/plain";
  const metadata = JSON.stringify({ name: params.name.trim() || "sarvagya-note.txt", mimeType: mime });
  const multipartBody =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: ${mime}; charset=UTF-8\r\n\r\n${params.content}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,modifiedTime",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );
  if (!res.ok) {
    throw new Error(await parseGoogleApiError(res, "Google Drive Upload"));
  }
  return (await res.json()) as DriveFileItem;
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  await googleFetch<void>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    token,
    "Google Drive Delete",
    { method: "DELETE" }
  );
}


// -----------------------------------------------------------------------------
// 3. GOOGLE SHEETS
// -----------------------------------------------------------------------------
export async function createSpreadsheet(
  token: string,
  title: string,
  rows: string[][]
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const created = await googleFetch<{ spreadsheetId: string; spreadsheetUrl: string }>(
    "https://sheets.googleapis.com/v4/spreadsheets",
    token,
    "Google Sheets Create",
    {
      method: "POST",
      body: JSON.stringify({
        properties: { title: title.trim() || "SARVAGYA AI Sheet" },
      }),
    }
  );
  if (rows.length > 0) {
    await googleFetch<any>(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        created.spreadsheetId
      )}/values/Sheet1!A1:append?valueInputOption=USER_ENTERED`,
      token,
      "Google Sheets Write",
      {
        method: "POST",
        body: JSON.stringify({ values: rows }),
      }
    );
  }
  return created;
}

export async function appendSpreadsheetRow(
  token: string,
  spreadsheetId: string,
  values: string[]
): Promise<void> {
  await googleFetch<any>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/Sheet1!A1:append?valueInputOption=USER_ENTERED`,
    token,
    "Google Sheets Append",
    {
      method: "POST",
      body: JSON.stringify({ values: [values] }),
    }
  );
}

export async function readSpreadsheet(
  token: string,
  spreadsheetId: string,
  range = "Sheet1!A1:H25"
): Promise<string[][]> {
  const data = await googleFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    token,
    "Google Sheets Read"
  );
  return data?.values || [];
}

// -----------------------------------------------------------------------------
// 4. GOOGLE DOCS
// -----------------------------------------------------------------------------
export function extractGoogleDocPlainText(docJson: any): string {
  const body = docJson?.body?.content;
  if (!Array.isArray(body)) return "";
  const chunks: string[] = [];
  for (const el of body) {
    const p = el?.paragraph?.elements;
    if (Array.isArray(p)) {
      for (const pe of p) {
        if (pe?.textRun?.content) chunks.push(String(pe.textRun.content));
      }
    }
  }
  return chunks.join("").trim();
}

export async function readGoogleDocText(
  token: string,
  documentId: string
): Promise<{ documentId: string; title: string; content: string; url: string }> {
  const cleanId = documentId.trim();
  const data = await googleFetch<any>(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(cleanId)}`,
    token,
    "Google Docs Read"
  );
  return {
    documentId: String(data.documentId || cleanId),
    title: String(data.title || "Untitled Document"),
    content: extractGoogleDocPlainText(data),
    url: `https://docs.google.com/document/d/${encodeURIComponent(cleanId)}/edit`,
  };
}

export async function createOrUpdateGoogleDoc(
  token: string,
  params: { documentId?: string | null; title: string; content: string }
): Promise<{ documentId: string; title: string; url: string }> {
  let docId = params.documentId || "";
  if (!docId) {
    const created = await googleFetch<{ documentId: string; title: string }>(
      "https://docs.googleapis.com/v1/documents",
      token,
      "Google Docs Create",
      {
        method: "POST",
        body: JSON.stringify({ title: params.title.trim() || "SARVAGYA Executive Document" }),
      }
    );
    docId = created.documentId;
  }

  if (params.content.trim()) {
    await googleFetch<any>(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`,
      token,
      "Google Docs Update",
      {
        method: "POST",
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: params.content,
              },
            },
          ],
        }),
      }
    );
  }

  return {
    documentId: docId,
    title: params.title,
    url: `https://docs.google.com/document/d/${docId}/edit`,
  };
}

// -----------------------------------------------------------------------------
// 5. GOOGLE CALENDAR
// -----------------------------------------------------------------------------
export async function listCalendarEvents(token: string): Promise<CalendarEventItem[]> {
  const timeMin = encodeURIComponent(new Date(Date.now() - 24 * 3600 * 1000).toISOString());
  const data = await googleFetch<{ items?: any[] }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${timeMin}&maxResults=15&singleEvents=true&orderBy=startTime`,
    token,
    "Google Calendar"
  );
  return (data?.items || []).map((item) => ({
    id: item.id,
    summary: item.summary || "(Untitled Event)",
    start: item.start?.dateTime
      ? new Date(item.start.dateTime).toLocaleString()
      : item.start?.date || "Scheduled",
    startIso: item.start?.dateTime || item.start?.date || "",
    location: item.location || item.hangoutLink || "Primary Calendar",
    htmlLink: item.htmlLink,
  }));
}

export async function createCalendarEvent(
  token: string,
  params: { summary: string; startIso: string; endIso: string; location?: string }
): Promise<CalendarEventItem> {
  const created = await googleFetch<any>(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    token,
    "Google Calendar Create",
    {
      method: "POST",
      body: JSON.stringify({
        summary: params.summary.trim(),
        location: params.location || "Google Meet",
        start: { dateTime: params.startIso },
        end: { dateTime: params.endIso },
      }),
    }
  );
  return {
    id: created.id,
    summary: created.summary || params.summary,
    start: created.start?.dateTime ? new Date(created.start.dateTime).toLocaleString() : params.startIso,
    startIso: created.start?.dateTime || params.startIso,
    location: created.location || "Google Calendar",
    htmlLink: created.htmlLink,
  };
}

export async function deleteCalendarEvent(token: string, eventId: string): Promise<void> {
  await googleFetch<void>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    token,
    "Google Calendar Delete",
    { method: "DELETE" }
  );
}

// -----------------------------------------------------------------------------
// 6. GOOGLE SLIDES
// -----------------------------------------------------------------------------
export async function createPresentationDeck(
  token: string,
  title: string
): Promise<{ presentationId: string; title: string; url: string }> {
  const created = await googleFetch<{ presentationId: string; title: string }>(
    "https://slides.googleapis.com/v1/presentations",
    token,
    "Google Slides",
    {
      method: "POST",
      body: JSON.stringify({ title: title.trim() || "SARVAGYA Presentation" }),
    }
  );
  return {
    presentationId: created.presentationId,
    title: created.title,
    url: `https://docs.google.com/presentation/d/${created.presentationId}/edit`,
  };
}

// -----------------------------------------------------------------------------
// 7. GOOGLE TASKS
// -----------------------------------------------------------------------------
export async function listGoogleTasks(token: string): Promise<GoogleTaskItem[]> {
  const data = await googleFetch<{ items?: any[] }>(
    "https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?maxResults=25&showCompleted=true",
    token,
    "Google Tasks"
  );
  return (data?.items || []).map((t) => ({
    id: t.id,
    title: t.title || "(Untitled Task)",
    done: t.status === "completed",
    due: t.due,
  }));
}

export async function createGoogleTask(token: string, title: string): Promise<GoogleTaskItem> {
  const created = await googleFetch<any>(
    "https://tasks.googleapis.com/tasks/v1/lists/@default/tasks",
    token,
    "Google Tasks Create",
    {
      method: "POST",
      body: JSON.stringify({ title: title.trim() }),
    }
  );
  return {
    id: created.id,
    title: created.title || title,
    done: created.status === "completed",
  };
}

export async function toggleGoogleTask(
  token: string,
  taskId: string,
  done: boolean
): Promise<GoogleTaskItem> {
  const updated = await googleFetch<any>(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/${encodeURIComponent(taskId)}`,
    token,
    "Google Tasks Update",
    {
      method: "PATCH",
      body: JSON.stringify({ status: done ? "completed" : "needsAction" }),
    }
  );
  return {
    id: updated.id,
    title: updated.title,
    done: updated.status === "completed",
  };
}

export async function deleteGoogleTask(token: string, taskId: string): Promise<void> {
  await googleFetch<void>(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/${encodeURIComponent(taskId)}`,
    token,
    "Google Tasks Delete",
    { method: "DELETE" }
  );
}

// -----------------------------------------------------------------------------
// 8. GOOGLE CHAT
// -----------------------------------------------------------------------------
export async function listChatSpaces(token: string): Promise<GoogleChatSpace[]> {
  const data = await googleFetch<{ spaces?: any[] }>(
    "https://chat.googleapis.com/v1/spaces?pageSize=10",
    token,
    "Google Chat"
  );
  return (data?.spaces || []).map((s) => ({
    name: s.name,
    displayName: s.displayName || s.name,
    type: s.spaceType || s.type,
  }));
}

export async function listChatMessages(
  token: string,
  spaceName: string
): Promise<GoogleChatMessage[]> {
  const data = await googleFetch<{ messages?: any[] }>(
    `https://chat.googleapis.com/v1/${spaceName}/messages?pageSize=15`,
    token,
    "Google Chat Messages"
  );
  return (data?.messages || []).map((m) => ({
    id: m.name || String(Date.now()),
    sender: m.sender?.displayName || m.sender?.name || "Member",
    text: m.text || "",
    time: m.createTime ? new Date(m.createTime).toLocaleTimeString() : "",
  }));
}

export async function sendChatMessage(
  token: string,
  spaceName: string,
  text: string
): Promise<GoogleChatMessage> {
  const created = await googleFetch<any>(
    `https://chat.googleapis.com/v1/${spaceName}/messages`,
    token,
    "Google Chat Send",
    {
      method: "POST",
      body: JSON.stringify({ text: text.trim() }),
    }
  );
  return {
    id: created.name || `cm-${Date.now()}`,
    sender: created.sender?.displayName || "You",
    text: created.text || text,
    time: created.createTime ? new Date(created.createTime).toLocaleTimeString() : new Date().toLocaleTimeString(),
  };
}

// -----------------------------------------------------------------------------
// 9. GOOGLE FORMS
// -----------------------------------------------------------------------------
export async function createGoogleForm(
  token: string,
  title: string,
  questions: string[]
): Promise<{ formId: string; responderUri: string }> {
  const created = await googleFetch<{ formId: string; responderUri?: string }>(
    "https://forms.googleapis.com/v1/forms",
    token,
    "Google Forms Create",
    {
      method: "POST",
      body: JSON.stringify({
        info: {
          title: title.trim() || "SARVAGYA Feedback Form",
          documentTitle: title.trim() || "SARVAGYA Feedback Form",
        },
      }),
    }
  );

  if (questions.length > 0) {
    await googleFetch<any>(
      `https://forms.googleapis.com/v1/forms/${encodeURIComponent(created.formId)}:batchUpdate`,
      token,
      "Google Forms Questions",
      {
        method: "POST",
        body: JSON.stringify({
          requests: questions.map((q, idx) => ({
            createItem: {
              item: {
                title: q,
                questionItem: {
                  question: {
                    required: false,
                    textQuestion: { paragraph: true },
                  },
                },
              },
              location: { index: idx },
            },
          })),
        }),
      }
    );
  }

  return {
    formId: created.formId,
    responderUri: created.responderUri || `https://docs.google.com/forms/d/${created.formId}/viewform`,
  };
}

// -----------------------------------------------------------------------------
// 10. GOOGLE MEET
// -----------------------------------------------------------------------------
export async function createMeetSpace(
  token: string
): Promise<{ meetingUri: string; meetingCode?: string; name: string }> {
  const space = await googleFetch<any>(
    "https://meet.googleapis.com/v2/spaces",
    token,
    "Google Meet",
    {
      method: "POST",
      body: JSON.stringify({}),
    }
  );
  return {
    name: space.name || "",
    meetingUri: space.meetingUri,
    meetingCode: space.meetingCode,
  };
}

// -----------------------------------------------------------------------------
// 11. GOOGLE CONTACTS (PEOPLE API)
// -----------------------------------------------------------------------------
export async function listGoogleContacts(token: string): Promise<GoogleContactItem[]> {
  const data = await googleFetch<{ connections?: any[] }>(
    "https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,organizations&pageSize=20",
    token,
    "Google Contacts"
  );
  return (data?.connections || []).map((person, idx) => ({
    id: person.resourceName || `contact-${idx}`,
    name: person.names?.[0]?.displayName || "Unnamed Contact",
    email: person.emailAddresses?.[0]?.value || "No email",
    role: person.organizations?.[0]?.title || person.organizations?.[0]?.name || "Contact",
  }));
}

export async function createGoogleContact(
  token: string,
  params: { name: string; email: string; role?: string }
): Promise<GoogleContactItem> {
  const created = await googleFetch<any>(
    "https://people.googleapis.com/v1/people:createContact",
    token,
    "Google Contacts Create",
    {
      method: "POST",
      body: JSON.stringify({
        names: [{ givenName: params.name.trim() }],
        emailAddresses: [{ value: params.email.trim() }],
        organizations: params.role ? [{ title: params.role.trim() }] : undefined,
      }),
    }
  );
  return {
    id: created.resourceName || `contact-${Date.now()}`,
    name: created.names?.[0]?.displayName || params.name,
    email: created.emailAddresses?.[0]?.value || params.email,
    role: params.role || "Contact",
  };
}

// -----------------------------------------------------------------------------
// 12. GOOGLE CLASSROOM
// -----------------------------------------------------------------------------
export async function listClassroomCourses(token: string): Promise<GoogleClassroomCourse[]> {
  const data = await googleFetch<{ courses?: any[] }>(
    "https://classroom.googleapis.com/v1/courses?pageSize=15",
    token,
    "Google Classroom"
  );
  return (data?.courses || []).map((c) => ({
    id: c.id,
    name: c.name || "Untitled Course",
    section: c.section || "Active",
    room: c.room || "Online",
    alternateLink: c.alternateLink,
  }));
}
