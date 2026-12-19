// ============================================================================
// SARVAGYA AI — Pure Chat Utility Functions (Folders, Archiving, Styles)
// Decoupled pure logic tested via node:test
// ============================================================================

import type { ConversationSession } from "../types";

export type ResponseStyleId =
  | "balanced"
  | "short"
  | "detailed"
  | "professional"
  | "creative"
  | "simple"
  | "step_by_step";

export interface ResponseStyleOption {
  id: ResponseStyleId;
  label: string;
  directive: string;
}

export const RESPONSE_STYLE_OPTIONS: ResponseStyleOption[] = [
  {
    id: "balanced",
    label: "Balanced",
    directive: "Provide a clear, well-structured, balanced response with concise explanations and practical details.",
  },
  {
    id: "short",
    label: "Short & Direct",
    directive: "Keep the response concise, crisp, and straight to the point without unnecessary filler.",
  },
  {
    id: "detailed",
    label: "Detailed Deep-Dive",
    directive: "Provide an exhaustive, deeply technical, comprehensive breakdown covering edge cases, trade-offs, and examples.",
  },
  {
    id: "professional",
    label: "Professional",
    directive: "Use formal executive and engineering prose suitable for stakeholder reports or production documentation.",
  },
  {
    id: "creative",
    label: "Creative",
    directive: "Use vivid, engaging, original framing and lateral-thinking examples while keeping all facts accurate.",
  },
  {
    id: "simple",
    label: "Simple / ELI5",
    directive: "Explain in plain, jargon-free language with intuitive everyday analogies.",
  },
  {
    id: "step_by_step",
    label: "Step-by-Step",
    directive: "Organize the entire response as numbered, sequential, verifiable action steps.",
  },
];

export function buildResponseStyleDirective(style?: string): string {
  const found = RESPONSE_STYLE_OPTIONS.find((opt) => opt.id === style);
  return found ? `[RESPONSE STYLE: ${found.label}] ${found.directive}` : "";
}

export function extractFolders(conversations: ConversationSession[]): string[] {
  const set = new Set<string>();
  for (const c of conversations) {
    const f = c.folder?.trim();
    if (f) set.add(f);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function persistableConversations(
  conversations: ConversationSession[]
): ConversationSession[] {
  return conversations.filter((c) => !c.temporary);
}

export function filterConversations(
  conversations: ConversationSession[],
  opts: {
    query?: string;
    folder?: string; // "ALL" | "UNFILED" | specific folder name
    showArchived?: boolean;
    starredOnly?: boolean;
  }
): ConversationSession[] {
  const q = (opts.query || "").trim().toLowerCase();
  const folder = opts.folder || "ALL";
  const showArchived = Boolean(opts.showArchived);
  const starredOnly = Boolean(opts.starredOnly);

  return conversations.filter((c) => {
    const isArchived = Boolean(c.archived);
    if (showArchived ? !isArchived : isArchived) {
      return false;
    }

    if (starredOnly && !c.starred) {
      return false;
    }

    if (folder === "UNFILED" && c.folder?.trim()) {
      return false;
    }
    if (folder !== "ALL" && folder !== "UNFILED" && (c.folder?.trim() || "") !== folder) {
      return false;
    }

    if (q) {
      const titleMatch = c.title.toLowerCase().includes(q);
      const msgMatch = c.messages?.some((m) => m.content.toLowerCase().includes(q));
      if (!titleMatch && !msgMatch) return false;
    }

    return true;
  });
}

export function buildContinuePrompt(lastAssistantText: string): string {
  const snippet = (lastAssistantText || "").trim().slice(-240);
  if (!snippet) {
    return "Please continue your previous answer cleanly from where it stopped.";
  }
  return `Continue your previous response seamlessly right from where it ended without repeating earlier sections. Last portion was:\n"...${snippet}"`;
}

export type MarkdownBlock =
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "math_block"; content: string }
  | { type: "lines"; lines: string[] };

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableDividerLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("-")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell));
}

export function parseMarkdownBlocks(text: string): MarkdownBlock[] {
  const rawLines = String(text || "").split(/\r?\n/);
  const blocks: MarkdownBlock[] = [];
  let pendingLines: string[] = [];

  const flushLines = () => {
    if (pendingLines.length > 0) {
      blocks.push({ type: "lines", lines: pendingLines });
      pendingLines = [];
    }
  };

  let i = 0;
  while (i < rawLines.length) {
    const line = rawLines[i];
    const trimmed = line.trim();

    // Multi-line or single-line $$ display math
    if (trimmed.startsWith("$$")) {
      if (trimmed.length > 4 && trimmed.endsWith("$$")) {
        flushLines();
        blocks.push({ type: "math_block", content: trimmed.slice(2, -2).trim() });
        i += 1;
        continue;
      }
      let endIdx = -1;
      for (let j = i + 1; j < rawLines.length; j++) {
        if (rawLines[j].trim().endsWith("$$")) {
          endIdx = j;
          break;
        }
      }
      if (endIdx !== -1) {
        flushLines();
        const inner = [
          trimmed.slice(2),
          ...rawLines.slice(i + 1, endIdx),
          rawLines[endIdx].trim().slice(0, -2),
        ]
          .join("\n")
          .trim();
        blocks.push({ type: "math_block", content: inner });
        i = endIdx + 1;
        continue;
      }
    }

    // GitHub-Flavored Markdown table (header line with | + divider line |---|)
    if (
      line.includes("|") &&
      i + 1 < rawLines.length &&
      isTableDividerLine(rawLines[i + 1])
    ) {
      const headers = splitTableRow(line);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < rawLines.length && rawLines[j].includes("|") && rawLines[j].trim() !== "") {
        const parsedRow = splitTableRow(rawLines[j]);
        const normalized = headers.map((_, colIdx) => parsedRow[colIdx] ?? "");
        rows.push(normalized);
        j += 1;
      }
      flushLines();
      blocks.push({ type: "table", headers, rows });
      i = j;
      continue;
    }

    pendingLines.push(line);
    i += 1;
  }

  flushLines();
  return blocks;
}

export interface ParsedChatErrorMeta {
  message: string;
  requiresApiKey: boolean;
  canFallback: boolean;
  unavailable: boolean;
  isError: boolean;
  requestedModel?: string;
  modelUsed?: string;
  provider?: string;
  envVarRequired?: string;
}

export function parseChatErrorPayload(
  payload: Record<string, any> | null | undefined,
  opts: { httpStatus?: number; fallbackModel?: string; defaultMessage?: string } = {}
): ParsedChatErrorMeta {
  const data = payload && typeof payload === "object" ? payload : {};
  const requiresApiKey = Boolean(opts.httpStatus === 424 || data.requiresApiKey);
  const canFallback = Boolean(
    data.canFallback !== undefined
      ? data.canFallback
      : requiresApiKey || data.unavailable || opts.httpStatus === 503 || opts.httpStatus === 422
  );
  const unavailable = Boolean(data.unavailable || opts.httpStatus === 503);
  const message =
    typeof data.error === "string" && data.error.trim()
      ? data.error.trim()
      : opts.defaultMessage ||
        (requiresApiKey
          ? `API key required for ${data.requestedModel || opts.fallbackModel || "this external model"}. Enable Gemini Persona Fallback to answer via Gemini.`
          : "Request could not complete due to an upstream model or network error.");

  return {
    message,
    requiresApiKey,
    canFallback,
    unavailable,
    isError: !requiresApiKey,
    requestedModel: typeof data.requestedModel === "string" ? data.requestedModel : opts.fallbackModel,
    modelUsed: typeof data.modelUsed === "string" ? data.modelUsed : undefined,
    provider: typeof data.provider === "string" ? data.provider : undefined,
    envVarRequired: typeof data.envVarRequired === "string" ? data.envVarRequired : undefined,
  };
}

