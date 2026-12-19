// ============================================================================
// SARVAGYA AI — Pure SVG Layer Parsing & Interactive Manipulation Helpers
// Enables toggling visibility, reordering <g> layers, editing <text> nodes,
// and recoloring layer fills/strokes cleanly without external DOM globals.
// ============================================================================

export interface SvgLayerSummary {
  id: string;
  label: string;
  index: number;
  visible: boolean;
  primaryColor: string;
  elementCount: number;
}

export interface SvgTextNodeSummary {
  index: number;
  id: string;
  text: string;
  fill: string;
}

export interface ParsedSvgLayerBlock {
  fullMatch: string;
  openTag: string;
  innerXml: string;
  id: string;
  label: string;
  visible: boolean;
  primaryColor: string;
}

function decodeXmlEntities(text: string): string {
  return String(text || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function encodeXmlEntities(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function findMatchingGroupEnd(svg: string, startAfterOpenTag: number): number {
  let depth = 1;
  let cursor = startAfterOpenTag;
  const tagRegex = /<\/?g(?:\s[^>]*)?>/gi;
  tagRegex.lastIndex = startAfterOpenTag;

  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(svg)) !== null) {
    const token = m[0];
    if (/^<\/g/i.test(token)) {
      depth -= 1;
      if (depth === 0) {
        return m.index + token.length;
      }
    } else if (!/\/>$/.test(token)) {
      depth += 1;
    }
    cursor = tagRegex.lastIndex;
  }
  void cursor;
  return -1;
}

function getAttr(tag: string, attrName: string): string | null {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
  const match = tag.match(regex);
  if (!match) return null;
  const raw = match[1] ?? match[2] ?? null;
  return raw !== null ? decodeXmlEntities(raw) : null;
}

function setOrRemoveAttr(tag: string, attrName: string, value: string | null): string {
  const regex = new RegExp(`\\s*\\b${attrName}\\s*=\\s*(?:"[^"]*"|'[^']*')`, "gi");
  const cleaned = tag.replace(regex, "");
  if (value === null) return cleaned;
  return cleaned.replace(/>$/, ` ${attrName}="${encodeXmlEntities(value)}">`);
}

function extractFirstColor(snippet: string): string {
  const hexOrRgb = snippet.match(/\b(?:fill|stroke|stop-color)\s*=\s*"([^"]+)"/i);
  if (hexOrRgb && hexOrRgb[1] && !hexOrRgb[1].startsWith("url(") && hexOrRgb[1] !== "none") {
    return hexOrRgb[1];
  }
  const hsl = snippet.match(/hsl\([^)]+\)|#[0-9a-fA-F]{3,8}/i);
  return hsl ? hsl[0] : "#38bdf8";
}

/**
 * Finds top-level <g> layers inside the root <svg>...</svg> document.
 * If an SVG has no <g> wrappers yet, wraps drawable primitives into grouped layers automatically.
 */
export function ensureLayeredSvg(rawSvg: string): string {
  const svg = String(rawSvg || "").trim();
  if (!/<svg[\s\S]*<\/svg>/i.test(svg)) return svg;
  if (/<g\b[^>]*>/i.test(svg)) {
    // Ensure every top-level <g> has an id
    let counter = 1;
    return replaceTopLevelGroups(svg, (groups) =>
      groups.map((g) => {
        if (g.id && !g.id.startsWith("unnamed-")) return g;
        const nextId = `layer-${counter++}`;
        return {
          ...g,
          id: nextId,
          openTag: setOrRemoveAttr(g.openTag, "id", nextId),
        };
      })
    );
  }

  // Wrap non-<defs> drawable elements inside a single layer-1 <g>
  const closeIdx = svg.lastIndexOf("</svg>");
  const defsMatch = svg.match(/<defs[\s\S]*?<\/defs>/i);
  const openMatch = svg.match(/<svg\b[^>]*>/i);
  if (!openMatch || closeIdx === -1) return svg;

  const headerEnd = (openMatch.index ?? 0) + openMatch[0].length;
  const defsEnd = defsMatch ? (defsMatch.index ?? 0) + defsMatch[0].length : headerEnd;
  const prefix = svg.slice(0, defsEnd);
  const body = svg.slice(defsEnd, closeIdx).trim();
  if (!body) return svg;

  return `${prefix}\n  <g id="layer-1" data-layer-name="Artwork Layer">\n    ${body}\n  </g>\n</svg>`;
}

function parseTopLevelGroupsWithOffsets(svg: string): {
  blocks: Array<ParsedSvgLayerBlock & { start: number; end: number }>;
  firstStart: number;
  lastEnd: number;
} {
  const rootOpen = svg.match(/<svg\b[^>]*>/i);
  if (!rootOpen) {
    return { blocks: [], firstStart: -1, lastEnd: -1 };
  }
  const searchFrom = (rootOpen.index ?? 0) + rootOpen[0].length;
  const blocks: Array<ParsedSvgLayerBlock & { start: number; end: number }> = [];

  let pos = searchFrom;
  let layerIdx = 0;

  while (pos < svg.length) {
    const nextOpenIdx = svg.indexOf("<g", pos);
    if (nextOpenIdx === -1) break;
    const afterChar = svg[nextOpenIdx + 2];
    if (afterChar !== ">" && afterChar !== " " && afterChar !== "\n" && afterChar !== "\t" && afterChar !== "/") {
      pos = nextOpenIdx + 2;
      continue;
    }

    // Skip if inside <defs>
    const beforeSlice = svg.slice(0, nextOpenIdx);
    const lastDefsOpen = beforeSlice.lastIndexOf("<defs");
    const lastDefsClose = beforeSlice.lastIndexOf("</defs");
    if (lastDefsOpen > lastDefsClose) {
      const defsCloseIdx = svg.indexOf("</defs>", nextOpenIdx);
      pos = defsCloseIdx !== -1 ? defsCloseIdx + 7 : nextOpenIdx + 2;
      continue;
    }

    const openEnd = svg.indexOf(">", nextOpenIdx);
    if (openEnd === -1) break;
    const openTag = svg.slice(nextOpenIdx, openEnd + 1);
    const isSelfClosing = /\/>$/.test(openTag);
    const groupEnd = isSelfClosing ? openEnd + 1 : findMatchingGroupEnd(svg, openEnd + 1);
    if (groupEnd === -1) break;

    const fullMatch = svg.slice(nextOpenIdx, groupEnd);
    const innerXml = isSelfClosing ? "" : svg.slice(openEnd + 1, groupEnd - 4);
    layerIdx += 1;
    const rawId = getAttr(openTag, "id");
    const id = rawId || `unnamed-${layerIdx}`;
    const rawLabel = getAttr(openTag, "data-layer-name") || getAttr(openTag, "aria-label") || rawId || `Layer ${layerIdx}`;
    const displayAttr = getAttr(openTag, "display");
    const hiddenAttr = getAttr(openTag, "data-hidden");
    const visible = displayAttr !== "none" && hiddenAttr !== "true";
    const primaryColor = extractFirstColor(`${openTag} ${innerXml}`);

    blocks.push({
      start: nextOpenIdx,
      end: groupEnd,
      fullMatch,
      openTag,
      innerXml,
      id,
      label: rawLabel,
      visible,
      primaryColor,
    });

    pos = groupEnd;
  }

  return {
    blocks,
    firstStart: blocks[0]?.start ?? -1,
    lastEnd: blocks[blocks.length - 1]?.end ?? -1,
  };
}

function replaceTopLevelGroups(
  svg: string,
  transform: (groups: ParsedSvgLayerBlock[]) => ParsedSvgLayerBlock[]
): string {
  const { blocks } = parseTopLevelGroupsWithOffsets(svg);
  if (blocks.length === 0) return svg;

  const updated = transform(blocks);
  // Preserve inter-group gaps cleanly while rebuilding group segments
  let out = "";
  let cursor = 0;
  for (let i = 0; i < blocks.length; i++) {
    out += svg.slice(cursor, blocks[i].start);
    const nextBlock = updated[i];
    if (nextBlock) {
      out += nextBlock.innerXml !== undefined && !/\/>$/.test(nextBlock.openTag)
        ? `${nextBlock.openTag}${nextBlock.innerXml}</g>`
        : nextBlock.openTag;
    }
    cursor = blocks[i].end;
  }
  out += svg.slice(cursor);
  return out;
}

export function extractSvgLayers(rawSvg: string): SvgLayerSummary[] {
  const { blocks } = parseTopLevelGroupsWithOffsets(String(rawSvg || ""));
  return blocks.map((b, index) => {
    const childMatches = b.innerXml.match(/<(?:path|circle|rect|ellipse|polygon|polyline|line|text|use)\b/gi);
    return {
      id: b.id,
      label: b.label,
      index,
      visible: b.visible,
      primaryColor: b.primaryColor,
      elementCount: childMatches ? childMatches.length : 0,
    };
  });
}

export function toggleSvgLayerVisibility(rawSvg: string, layerId: string): string {
  return replaceTopLevelGroups(ensureLayeredSvg(rawSvg), (groups) =>
    groups.map((g) => {
      if (g.id !== layerId) return g;
      const nextVisible = !g.visible;
      let nextOpen = setOrRemoveAttr(g.openTag, "display", nextVisible ? null : "none");
      nextOpen = setOrRemoveAttr(nextOpen, "data-hidden", nextVisible ? null : "true");
      return { ...g, visible: nextVisible, openTag: nextOpen };
    })
  );
}

export function moveSvgLayer(rawSvg: string, layerId: string, direction: "up" | "down"): string {
  const normalized = ensureLayeredSvg(rawSvg);
  const { blocks } = parseTopLevelGroupsWithOffsets(normalized);
  const idx = blocks.findIndex((b) => b.id === layerId);
  if (idx === -1) return normalized;

  const swapIdx = direction === "up" ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= blocks.length) return normalized;

  const reordered = [...blocks];
  const temp = reordered[idx];
  reordered[idx] = reordered[swapIdx];
  reordered[swapIdx] = temp;

  return replaceTopLevelGroups(normalized, () => reordered);
}

export function recolorSvgLayer(rawSvg: string, layerId: string, newHexColor: string): string {
  const cleanColor = /^#[0-9a-fA-F]{3,8}$|^hsl\([^)]+\)$/i.test(newHexColor.trim())
    ? newHexColor.trim()
    : null;
  if (!cleanColor) return rawSvg;

  return replaceTopLevelGroups(ensureLayeredSvg(rawSvg), (groups) =>
    groups.map((g) => {
      if (g.id !== layerId) return g;
      // Replace non-url fill attributes inside the layer shapes cleanly
      const updatedInner = g.innerXml.replace(
        /(\b(?:fill|stroke)\s*=\s*")([^"]+)(")/gi,
        (full, prefix, val, suffix) => {
          const lower = String(val).trim().toLowerCase();
          if (lower === "none" || lower.startsWith("url(")) return full;
          return `${prefix}${cleanColor}${suffix}`;
        }
      );
      // If no fill attribute existed on openTag or inner shapes, set fill on <g>
      if (updatedInner === g.innerXml) {
        const nextOpen = setOrRemoveAttr(g.openTag, "fill", cleanColor);
        return { ...g, openTag: nextOpen };
      }
      return { ...g, innerXml: updatedInner };
    })
  );
}

export function extractSvgTextNodes(rawSvg: string): SvgTextNodeSummary[] {
  const svg = String(rawSvg || "");
  const matches = Array.from(svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi));
  return matches.map((m, index) => {
    const attrs = m[1] || "";
    const id = getAttr(`<text${attrs}>`, "id") || `text-${index + 1}`;
    const fill = getAttr(`<text${attrs}>`, "fill") || "#f8fafc";
    const plain = decodeXmlEntities(m[2].replace(/<[^>]+>/g, "").trim());
    return { index, id, text: plain, fill };
  });
}

export function updateSvgTextNode(rawSvg: string, textIndex: number, nextValue: string): string {
  const svg = String(rawSvg || "");
  let current = 0;
  return svg.replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi, (full, attrs, inner) => {
    if (current === textIndex) {
      current += 1;
      void inner;
      return `<text${attrs}>${encodeXmlEntities(nextValue)}</text>`;
    }
    current += 1;
    return full;
  });
}
