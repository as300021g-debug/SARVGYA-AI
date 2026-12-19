// ============================================================================
// SARVAGYA AI — Server Attachment Sanitization & Prompt-Injection Isolation
// Separates multimodal binary parts from decoded text/code/CSV/JSON documents
// and wraps all text attachments in untrusted delimiters.
// ============================================================================

import {
  isOoxmlDocumentFile,
  isSupportedBinaryMime,
  isTextDocumentFile,
  MAX_TEXT_ATTACHMENT_CHARS,
  UNTRUSTED_CONTENT_SECURITY_RULE,
  wrapUntrustedDocument,
} from "../../src/lib/attachmentUtils.ts";
import { extractOoxmlTextFromBuffer } from "./ooxmlParser.ts";

export interface IncomingAttachment {
  name?: string;
  mimeType?: string;
  data?: string;
  kind?: "text" | "binary";
  textContent?: string;
}

export interface PartitionedAttachments {
  binaryParts: Array<{ inlineData: { data: string; mimeType: string } }>;
  wrappedDocumentTexts: string[];
  hasUntrustedDocuments: boolean;
}

export function partitionAttachmentsForGemini(
  attachments?: IncomingAttachment[] | null
): PartitionedAttachments {
  const binaryParts: Array<{ inlineData: { data: string; mimeType: string } }> = [];
  const wrappedDocumentTexts: string[] = [];

  if (!Array.isArray(attachments) || attachments.length === 0) {
    return { binaryParts, wrappedDocumentTexts, hasUntrustedDocuments: false };
  }

  for (const att of attachments.slice(0, 12)) {
    if (!att || typeof att !== "object") continue;

    const name = typeof att.name === "string" ? att.name.trim() : "document";
    const mimeType = typeof att.mimeType === "string" ? att.mimeType.trim() : "";
    const ooxmlMime = isOoxmlDocumentFile(name, mimeType);

    if (ooxmlMime && !att.textContent && typeof att.data === "string" && att.data.trim()) {
      const cleanB64 = att.data.replace(/^data:[^;]+;base64,/, "").trim();
      try {
        const buf = Buffer.from(cleanB64, "base64");
        const parsed = extractOoxmlTextFromBuffer(buf, name, ooxmlMime);
        const extracted = parsed.text.trim()
          ? parsed.text
          : `[OOXML ${parsed.kind.toUpperCase()} document contained no readable text nodes]`;
        wrappedDocumentTexts.push(
          wrapUntrustedDocument(name || "document", extracted.slice(0, MAX_TEXT_ATTACHMENT_CHARS))
        );
      } catch (err: any) {
        wrappedDocumentTexts.push(
          wrapUntrustedDocument(
            name || "document",
            `[Failed to parse OOXML document: ${err?.message || "corrupt archive"}]`
          )
        );
      }
      continue;
    }

    const isText =
      att.kind === "text" ||
      typeof att.textContent === "string" ||
      isTextDocumentFile(name, mimeType);

    if (isText) {
      let decoded = typeof att.textContent === "string" ? att.textContent : "";
      if (!decoded && typeof att.data === "string" && att.data.trim()) {
        const cleanB64 = att.data.replace(/^data:[^;]+;base64,/, "").trim();
        try {
          decoded = Buffer.from(cleanB64, "base64").toString("utf-8");
        } catch {
          decoded = "";
        }
      }
      if (decoded.trim()) {
        wrappedDocumentTexts.push(
          wrapUntrustedDocument(name || "document", decoded.slice(0, MAX_TEXT_ATTACHMENT_CHARS))
        );
      }
      continue;
    }

    if (typeof att.data === "string" && att.data.trim() && isSupportedBinaryMime(mimeType)) {
      const cleanData = att.data.replace(/^data:[^;]+;base64,/, "").trim();
      if (cleanData) {
        binaryParts.push({
          inlineData: {
            data: cleanData,
            mimeType,
          },
        });
      }
    }
  }

  return {
    binaryParts,
    wrappedDocumentTexts,
    hasUntrustedDocuments: wrappedDocumentTexts.length > 0,
  };
}

export function buildMultimodalUserParts(
  promptText: string,
  attachments?: IncomingAttachment[] | null
): {
  parts: any[];
  combinedPromptText: string;
  systemSecuritySuffix: string;
  hasUntrustedDocuments: boolean;
} {
  const { binaryParts, wrappedDocumentTexts, hasUntrustedDocuments } =
    partitionAttachmentsForGemini(attachments);

  const trimmedPrompt = String(promptText || "").trim();
  const combinedPromptText = hasUntrustedDocuments
    ? `${wrappedDocumentTexts.join("\n\n")}\n\n${trimmedPrompt || "Analyze the attached document(s) above."}`
    : trimmedPrompt;

  const parts: any[] = [...binaryParts];
  if (combinedPromptText) {
    parts.push({ text: combinedPromptText });
  }

  return {
    parts,
    combinedPromptText,
    systemSecuritySuffix: hasUntrustedDocuments ? `\n\n${UNTRUSTED_CONTENT_SECURITY_RULE}` : "",
    hasUntrustedDocuments,
  };
}
