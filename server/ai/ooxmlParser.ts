import { inflateRawSync } from "node:zlib";

export type OoxmlKind = "docx" | "xlsx" | "pptx";

export const OOXML_MAX_ZIP_ENTRIES = 200;
export const OOXML_MAX_DECODED_BYTES = 10 * 1024 * 1024; // 10 MB

export const OOXML_MIME_BY_KIND: Record<OoxmlKind, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

const OOXML_KIND_BY_MIME: Record<string, OoxmlKind> = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};

export function detectOoxmlKind(fileName?: string, mimeType?: string): OoxmlKind | null {
  const mime = String(mimeType || "").trim().toLowerCase().split(";")[0];
  if (mime && OOXML_KIND_BY_MIME[mime]) {
    return OOXML_KIND_BY_MIME[mime];
  }
  const lower = String(fileName || "").trim().toLowerCase();
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".xlsx")) return "xlsx";
  if (lower.endsWith(".pptx")) return "pptx";
  return null;
}

export function canonicalOoxmlMimeType(kind: OoxmlKind): string {
  return OOXML_MIME_BY_KIND[kind];
}

interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function findEocdOffset(buf: Buffer): number {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      return i;
    }
  }
  return -1;
}

function parseZipDirectory(buf: Buffer): ZipEntry[] {
  if (!Buffer.isBuffer(buf) || buf.length < 22) {
    throw new Error("Invalid or truncated OOXML ZIP buffer.");
  }
  const eocdOffset = findEocdOffset(buf);
  if (eocdOffset < 0) {
    throw new Error("OOXML archive missing ZIP End of Central Directory record.");
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  if (totalEntries > OOXML_MAX_ZIP_ENTRIES) {
    throw new Error(
      `OOXML archive contains ${totalEntries} entries (max allowed: ${OOXML_MAX_ZIP_ENTRIES}).`
    );
  }

  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (cdOffset + cdSize > buf.length) {
    throw new Error("OOXML ZIP central directory exceeds archive bounds.");
  }

  const entries: ZipEntry[] = [];
  let cursor = cdOffset;
  const cdEnd = cdOffset + cdSize;
  while (cursor + 46 <= cdEnd && entries.length < totalEntries) {
    const sig = buf.readUInt32LE(cursor);
    if (sig !== 0x02014b50) {
      throw new Error("Corrupt ZIP central directory signature.");
    }
    const compressionMethod = buf.readUInt16LE(cursor + 10);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > buf.length) {
      throw new Error("Truncated ZIP entry filename.");
    }
    const name = buf.subarray(nameStart, nameEnd).toString("utf8");
    cursor = nameEnd + extraLen + commentLen;

    if (!name.includes("..") && !name.startsWith("/")) {
      entries.push({
        name,
        compressionMethod,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      });
    }
  }

  if (entries.length > OOXML_MAX_ZIP_ENTRIES) {
    throw new Error(`OOXML archive exceeds ${OOXML_MAX_ZIP_ENTRIES} entries.`);
  }
  return entries;
}

function readZipEntryBuffer(buf: Buffer, entry: ZipEntry, remainingCap: number): Buffer {
  if (entry.localHeaderOffset + 30 > buf.length) {
    throw new Error(`Invalid local header offset for ${entry.name}`);
  }
  if (buf.readUInt32LE(entry.localHeaderOffset) !== 0x04034b50) {
    throw new Error(`Invalid local header signature for ${entry.name}`);
  }
  if (entry.uncompressedSize > remainingCap) {
    throw new Error(`OOXML archive decoded output exceeds ${OOXML_MAX_DECODED_BYTES} bytes limit.`);
  }
  const nameLen = buf.readUInt16LE(entry.localHeaderOffset + 26);
  const extraLen = buf.readUInt16LE(entry.localHeaderOffset + 28);
  const dataStart = entry.localHeaderOffset + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buf.length) {
    throw new Error(`Truncated compressed payload for ${entry.name}`);
  }
  const raw = buf.subarray(dataStart, dataEnd);

  if (entry.compressionMethod === 0) {
    if (raw.length > remainingCap) {
      throw new Error(`OOXML decoded size exceeds ${OOXML_MAX_DECODED_BYTES} bytes limit.`);
    }
    return raw;
  }
  if (entry.compressionMethod === 8) {
    return inflateRawSync(raw, { maxOutputLength: remainingCap });
  }
  throw new Error(`Unsupported ZIP compression method (${entry.compressionMethod}) in ${entry.name}`);
}

export function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
    })
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function stripXmlTags(xml: string): string {
  return decodeXmlEntities(xml.replace(/<[^>]+>/g, " "));
}

function extractDocxXml(xml: string): string {
  const withBreaks = xml
    .replace(/<w:tab\b[^>]*\/>/g, "\t")
    .replace(/<w:br\b[^>]*\/>/g, "\n")
    .replace(/<\/w:tc>/g, "\t")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<\/w:tr>/g, "\n");
  return decodeXmlEntities(withBreaks.replace(/<[^>]+>/g, ""))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractXlsxSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = siRegex.exec(xml)) !== null) {
    const inner = match[1];
    const tParts: string[] = [];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      tParts.push(decodeXmlEntities(tMatch[1]));
    }
    strings.push(tParts.length > 0 ? tParts.join("") : stripXmlTags(inner).trim());
  }
  return strings;
}

function extractXlsxWorksheet(xml: string, sharedStrings: string[]): string {
  const rows: string[] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const cells: string[] = [];
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
      const attrs = cellMatch[1];
      const body = cellMatch[2];
      const typeMatch = /\bt=["']([^"']+)["']/.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : "";

      if (cellType === "inlineStr") {
        const inlineText = stripXmlTags(body).replace(/\s+/g, " ").trim();
        if (inlineText) cells.push(inlineText);
        continue;
      }

      const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
      if (!vMatch) continue;
      const rawVal = decodeXmlEntities(vMatch[1].trim());
      if (cellType === "s") {
        const idx = Number.parseInt(rawVal, 10);
        const resolved = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : rawVal;
        cells.push(resolved);
      } else {
        cells.push(rawVal);
      }
    }
    if (cells.length > 0) {
      rows.push(cells.join(" | "));
    }
  }
  return rows.join("\n");
}

function extractPptxSlideXml(xml: string): string {
  const withBreaks = xml
    .replace(/<a:br\b[^>]*\/>/g, "\n")
    .replace(/<\/a:p>/g, "\n");
  return decodeXmlEntities(withBreaks.replace(/<[^>]+>/g, ""))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function naturalPartNumber(name: string): number {
  const m = /(\d+)\.xml$/i.exec(name);
  return m ? Number.parseInt(m[1], 10) : 0;
}

export function extractOoxmlTextFromBuffer(
  buffer: Buffer,
  fileName?: string,
  mimeType?: string
): { kind: OoxmlKind; text: string; entryCount: number } {
  const entries = parseZipDirectory(buffer);
  const entryMap = new Map(entries.map((e) => [e.name, e]));

  let kind = detectOoxmlKind(fileName, mimeType);
  if (!kind) {
    if (entryMap.has("word/document.xml")) kind = "docx";
    else if (entryMap.has("xl/workbook.xml") || entries.some((e) => e.name.startsWith("xl/worksheets/"))) kind = "xlsx";
    else if (entryMap.has("ppt/presentation.xml") || entries.some((e) => e.name.startsWith("ppt/slides/"))) kind = "pptx";
  }
  if (!kind) {
    throw new Error("Archive is a valid ZIP but does not contain recognizable DOCX, XLSX, or PPTX XML structure.");
  }

  let remainingBytes = OOXML_MAX_DECODED_BYTES;
  const readXml = (entry: ZipEntry): string => {
    const out = readZipEntryBuffer(buffer, entry, remainingBytes);
    remainingBytes -= out.length;
    return out.toString("utf8");
  };

  if (kind === "docx") {
    const targets = entries.filter(
      (e) =>
        e.name === "word/document.xml" ||
        /^word\/(header|footer)\d*\.xml$/.test(e.name) ||
        e.name === "word/footnotes.xml"
    );
    targets.sort((a, b) => (a.name === "word/document.xml" ? -1 : b.name === "word/document.xml" ? 1 : a.name.localeCompare(b.name)));
    const chunks = targets
      .map((entry) => extractDocxXml(readXml(entry)))
      .filter(Boolean);
    return {
      kind,
      text: chunks.join("\n\n").trim(),
      entryCount: entries.length,
    };
  }

  if (kind === "xlsx") {
    const ssEntry = entryMap.get("xl/sharedStrings.xml");
    const sharedStrings = ssEntry ? extractXlsxSharedStrings(readXml(ssEntry)) : [];
    const sheets = entries
      .filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name))
      .sort((a, b) => naturalPartNumber(a.name) - naturalPartNumber(b.name));

    const parts: string[] = [];
    for (const sheet of sheets) {
      const sheetNum = naturalPartNumber(sheet.name) || parts.length + 1;
      const body = extractXlsxWorksheet(readXml(sheet), sharedStrings);
      if (body.trim()) {
        parts.push(`--- Sheet ${sheetNum} ---\n${body}`);
      }
    }
    return {
      kind,
      text: parts.join("\n\n").trim(),
      entryCount: entries.length,
    };
  }

  // pptx
  const slides = entries
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
    .sort((a, b) => naturalPartNumber(a.name) - naturalPartNumber(b.name));
  const slideParts: string[] = [];
  for (const slide of slides) {
    const slideNum = naturalPartNumber(slide.name) || slideParts.length + 1;
    const body = extractPptxSlideXml(readXml(slide));
    if (body) {
      slideParts.push(`--- Slide ${slideNum} ---\n${body}`);
    }
  }
  return {
    kind,
    text: slideParts.join("\n\n").trim(),
    entryCount: entries.length,
  };
}
