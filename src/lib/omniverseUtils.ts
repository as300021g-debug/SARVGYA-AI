// ============================================================================
// SARVAGYA AI — OMNIVERSE PURE UTILITIES (`src/lib/omniverseUtils.ts`)
// Decoupled, deterministic logic for Artifact Versions, Sandbox HTML,
// Spreadsheet Formula Engine, Galaxy Interpreter SRT/TXT, and Wake-Word Parser.
// ============================================================================

export interface ArtifactVersion {
  id: string;
  versionNumber: number;
  label: string;
  code: string;
  language: string;
  createdAt: string;
}

export interface SpreadsheetCell {
  raw: string;
}

export interface InterpreterTurn {
  id: string;
  speaker: "A" | "B";
  sourceLang: string;
  targetLang: string;
  originalText: string;
  translatedText: string;
  timestampMs: number;
}

export interface ProjectAttachmentDoc {
  id: string;
  name: string;
  content: string;
}

export interface ClaudeProject {
  id: string;
  name: string;
  description: string;
  systemInstruction: string;
  documents: ProjectAttachmentDoc[];
  updatedAt: string;
}

export type ReasoningEffortLevel = "low" | "medium" | "high" | "xhigh" | "max";
export type SpeedTierLevel = "standard" | "fast" | "ultrafast";

/* ------------------------- Artifact Version Stack ------------------------- */

export function pushArtifactVersion(
  existing: ArtifactVersion[],
  code: string,
  language: string,
  label?: string
): ArtifactVersion[] {
  const trimmed = code ?? "";
  const latest = existing[existing.length - 1];
  if (latest && latest.code === trimmed && latest.language === language) {
    return existing;
  }
  const nextNumber = existing.length > 0 ? existing[existing.length - 1].versionNumber + 1 : 1;
  const entry: ArtifactVersion = {
    id: `art-v${nextNumber}-${Date.now()}`,
    versionNumber: nextNumber,
    label: label?.trim() || `v${nextNumber}`,
    code: trimmed,
    language: (language || "html").toLowerCase(),
    createdAt: new Date().toISOString(),
  };
  return [...existing.slice(-19), entry];
}

/* ------------------------- Artifact Sandbox Builder ------------------------ */

function escapeScriptClose(source: string): string {
  return source.replace(/<\/script/gi, "<\\/script");
}

function normalizeReactComponentSource(rawCode: string): string {
  let code = rawCode.trim();
  // Strip CSS/asset imports or relative ESM imports that cannot resolve inside standalone sandbox
  code = code.replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, "");
  code = code.replace(/^\s*import\s+[\s\S]*?\s+from\s+['"]react['"];?\s*$/gm, "");
  code = code.replace(/^\s*import\s+[\s\S]*?\s+from\s+['"]react-dom(?:\/client)?['"];?\s*$/gm, "");

  let defaultExportName: string | null = null;
  code = code.replace(/export\s+default\s+function\s+([A-Za-z0-9_]+)/, (_m, name) => {
    defaultExportName = name;
    return `function ${name}`;
  });
  code = code.replace(/export\s+default\s+class\s+([A-Za-z0-9_]+)/, (_m, name) => {
    defaultExportName = name;
    return `class ${name}`;
  });
  code = code.replace(/export\s+default\s+([A-Za-z0-9_]+)\s*;?/, (_m, name) => {
    defaultExportName = name;
    return "";
  });
  code = code.replace(/export\s+(const|let|function|class)\s+/g, "$1 ");

  const candidateExpr = defaultExportName || "typeof App !== 'undefined' ? App : (typeof Component !== 'undefined' ? Component : null)";
  return `${code}
const __TargetComponent = ${candidateExpr};
if (__TargetComponent) {
  const rootEl = document.getElementById('root');
  ReactDOM.createRoot(rootEl).render(React.createElement(__TargetComponent));
} else {
  throw new Error('Define a React component named App or export default a component to render.');
}`;
}

export function buildArtifactSandboxHtml(code: string, language: string): string {
  const lang = (language || "html").toLowerCase();
  const errorBridgeScript = `
<script>
(function() {
  function report(msg, stack) {
    try {
      window.parent.postMessage({
        source: 'sarvagya-artifact',
        type: 'runtime_error',
        message: String(msg || 'Runtime error'),
        stack: String(stack || '')
      }, '*');
    } catch (e) {}
  }
  window.addEventListener('error', function(ev) {
    report(ev.message || 'Uncaught script error', ev.error && ev.error.stack ? ev.error.stack : (ev.filename + ':' + ev.lineno));
  });
  window.addEventListener('unhandledrejection', function(ev) {
    var reason = ev.reason;
    report(reason && reason.message ? reason.message : String(reason), reason && reason.stack ? reason.stack : '');
  });
})();
</script>`;

  if (lang === "svg" || (lang === "xml" && code.trim().startsWith("<svg"))) {
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; padding: 16px; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0f172a; color: #e2e8f0; font-family: system-ui, sans-serif; box-sizing: border-box; }
  svg { max-width: 100%; height: auto; }
</style>
${errorBridgeScript}
</head>
<body>${code}</body>
</html>`;
  }

  if (lang === "mermaid") {
    const safeMermaid = code.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 24px; background: #ffffff; color: #0f172a; font-family: system-ui, sans-serif; display: flex; justify-content: center; }
</style>
${errorBridgeScript}
<script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"><\/script>
</head>
<body>
<div class="mermaid">${safeMermaid}</div>
<script>
  try {
    mermaid.initialize({ startOnLoad: true, theme: 'default' });
  } catch (err) {
    window.parent.postMessage({ source: 'sarvagya-artifact', type: 'runtime_error', message: err.message || String(err) }, '*');
  }
<\/script>
</body>
</html>`;
  }

  if (lang === "jsx" || lang === "tsx" || lang === "react" || lang === "javascript" || lang === "js") {
    const wrapped = escapeScriptClose(normalizeReactComponentSource(code));
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 16px; font-family: system-ui, -apple-system, sans-serif; background: #ffffff; color: #0f172a; }
</style>
${errorBridgeScript}
<script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"><\/script>
<script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"><\/script>
<script src="https://unpkg.com/@babel/standalone/babel.min.js"><\/script>
</head>
<body>
<div id="root"></div>
<script type="text/babel" data-presets="react,typescript">
const { useState, useEffect, useMemo, useRef, useCallback } = React;
${wrapped}
<\/script>
</body>
</html>`;
  }

  // Standard HTML / full document
  const trimmed = code.trim();
  if (/<html[\s>]/i.test(trimmed) || /<!doctype\s+html/i.test(trimmed)) {
    if (/<head[\s>]/i.test(trimmed)) {
      return trimmed.replace(/<head([^>]*)>/i, `<head$1>${errorBridgeScript}`);
    }
    return `${errorBridgeScript}\n${trimmed}`;
  }

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 16px; font-family: system-ui, -apple-system, sans-serif; background: #ffffff; color: #0f172a; }
</style>
${errorBridgeScript}
</head>
<body>${code}</body>
</html>`;
}

/* --------------------- Spreadsheet Formula Evaluator ---------------------- */

export function columnLettersToIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export function indexToColumnLetters(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = ref.trim().toUpperCase().match(/^([A-Z]{1,3})(\d{1,4})$/);
  if (!m) return null;
  const col = columnLettersToIndex(m[1]);
  const row = parseInt(m[2], 10) - 1;
  if (row < 0 || col < 0) return null;
  return { row, col };
}

function expandCellRange(startRef: string, endRef: string): Array<{ row: number; col: number }> {
  const a = parseCellRef(startRef);
  const b = parseCellRef(endRef);
  if (!a || !b) return [];
  const minR = Math.min(a.row, b.row);
  const maxR = Math.max(a.row, b.row);
  const minC = Math.min(a.col, b.col);
  const maxC = Math.max(a.col, b.col);
  const coords: Array<{ row: number; col: number }> = [];
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      coords.push({ row: r, col: c });
    }
  }
  return coords;
}

// Recursive-descent math expression evaluator (safe: zero eval/Function)
function evaluateArithmeticExpression(expr: string): number {
  let pos = 0;
  const s = expr.replace(/\s+/g, "");

  function parseExpression(): number {
    let val = parseTerm();
    while (pos < s.length && (s[pos] === "+" || s[pos] === "-")) {
      const op = s[pos++];
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parseFactor();
    while (pos < s.length && (s[pos] === "*" || s[pos] === "/")) {
      const op = s[pos++];
      const rhs = parseFactor();
      if (op === "/") {
        if (rhs === 0) throw new Error("DIV_ZERO");
        val = val / rhs;
      } else {
        val = val * rhs;
      }
    }
    return val;
  }

  function parseFactor(): number {
    if (s[pos] === "+") {
      pos++;
      return parseFactor();
    }
    if (s[pos] === "-") {
      pos++;
      return -parseFactor();
    }
    if (s[pos] === "(") {
      pos++;
      const inner = parseExpression();
      if (s[pos] !== ")") throw new Error("UNMATCHED_PAREN");
      pos++;
      return inner;
    }
    const start = pos;
    while (pos < s.length && /[0-9.]/.test(s[pos])) {
      pos++;
    }
    if (start === pos) throw new Error("INVALID_TOKEN");
    const num = Number(s.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error("INVALID_NUMBER");
    return num;
  }

  if (!s) throw new Error("EMPTY");
  const result = parseExpression();
  if (pos < s.length) throw new Error("TRAILING_TOKENS");
  return result;
}

export function evaluateSpreadsheetCell(
  row: number,
  col: number,
  grid: string[][],
  visited = new Set<string>()
): string {
  const key = `${row}:${col}`;
  if (visited.has(key)) return "#CYCLE!";
  const raw = grid[row]?.[col] ?? "";
  const trimmed = String(raw).trim();
  if (!trimmed.startsWith("=")) return raw;

  const nextVisited = new Set(visited);
  nextVisited.add(key);

  const getNumericCell = (r: number, c: number): number => {
    const val = evaluateSpreadsheetCell(r, c, grid, nextVisited);
    if (val.startsWith("#")) throw new Error(val);
    const num = Number(String(val).replace(/,/g, ""));
    return Number.isFinite(num) ? num : 0;
  };

  try {
    let body = trimmed.slice(1).trim();

    // Resolve aggregate functions SUM(...), AVG(...), AVERAGE(...), MIN(...), MAX(...), COUNT(...)
    body = body.replace(
      /\b(SUM|AVG|AVERAGE|MIN|MAX|COUNT)\s*\(([^()]+)\)/gi,
      (_match, fnRaw: string, argsRaw: string) => {
        const fn = fnRaw.toUpperCase();
        const nums: number[] = [];
        for (const part of argsRaw.split(",")) {
          const item = part.trim();
          if (!item) continue;
          if (item.includes(":")) {
            const [sRef, eRef] = item.split(":");
            for (const coord of expandCellRange(sRef, eRef)) {
              const cellStr = evaluateSpreadsheetCell(coord.row, coord.col, grid, nextVisited);
              if (cellStr.startsWith("#")) throw new Error(cellStr);
              const parsed = Number(String(cellStr).replace(/,/g, ""));
              if (cellStr !== "" && Number.isFinite(parsed)) {
                nums.push(parsed);
              }
            }
          } else {
            const coord = parseCellRef(item);
            if (coord) {
              const cellStr = evaluateSpreadsheetCell(coord.row, coord.col, grid, nextVisited);
              if (cellStr.startsWith("#")) throw new Error(cellStr);
              const parsed = Number(String(cellStr).replace(/,/g, ""));
              if (cellStr !== "" && Number.isFinite(parsed)) {
                nums.push(parsed);
              }
            } else {
              const literal = Number(item);
              if (Number.isFinite(literal)) nums.push(literal);
            }
          }
        }
        if (fn === "COUNT") return String(nums.length);
        if (nums.length === 0) return "0";
        if (fn === "SUM") return String(nums.reduce((a, b) => a + b, 0));
        if (fn === "AVG" || fn === "AVERAGE") {
          return String(nums.reduce((a, b) => a + b, 0) / nums.length);
        }
        if (fn === "MIN") return String(Math.min(...nums));
        if (fn === "MAX") return String(Math.max(...nums));
        return "0";
      }
    );

    // Replace remaining standalone cell references like A1, C12
    body = body.replace(/\b([A-Z]{1,3}\d{1,4})\b/gi, (ref) => {
      const coord = parseCellRef(ref);
      if (!coord) return ref;
      return String(getNumericCell(coord.row, coord.col));
    });

    const computed = evaluateArithmeticExpression(body);
    const rounded = Math.round(computed * 10000) / 10000;
    return String(rounded);
  } catch (err: any) {
    const msg = String(err?.message || "");
    if (msg.startsWith("#")) return msg;
    if (msg === "DIV_ZERO") return "#DIV/0!";
    return "#ERR!";
  }
}

export function evaluateSpreadsheetGrid(grid: string[][]): string[][] {
  return grid.map((row, rIdx) =>
    row.map((_, cIdx) => evaluateSpreadsheetCell(rIdx, cIdx, grid))
  );
}

export function spreadsheetToCsv(grid: string[][]): string {
  const evaluated = evaluateSpreadsheetGrid(grid);
  return evaluated
    .map((row) =>
      row
        .map((cell) => {
          const str = String(cell ?? "");
          if (/[",\n\r]/.test(str)) {
            return `"${str.replace(/"/g, '""')}"`;
          }
          return str;
        })
        .join(",")
    )
    .join("\n");
}

/* --------------------- Galaxy Interpreter Formatters ---------------------- */

function formatSrtTimestamp(totalMs: number): string {
  const clamped = Math.max(0, Math.floor(totalMs));
  const hrs = Math.floor(clamped / 3600000);
  const mins = Math.floor((clamped % 3600000) / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const ms = clamped % 1000;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function formatInterpreterTxt(turns: InterpreterTurn[]): string {
  if (turns.length === 0) return "";
  return turns
    .map((t, idx) => {
      const timeLabel = new Date(t.timestampMs).toISOString();
      return `[${idx + 1}] Speaker ${t.speaker} (${t.sourceLang} -> ${t.targetLang}) @ ${timeLabel}\nOriginal: ${t.originalText}\nTranslated: ${t.translatedText}`;
    })
    .join("\n\n");
}

export function formatInterpreterSrt(turns: InterpreterTurn[]): string {
  if (turns.length === 0) return "";
  const baseTime = turns[0].timestampMs;
  return turns
    .map((t, idx) => {
      const startMs = Math.max(0, t.timestampMs - baseTime);
      const nextStart =
        idx < turns.length - 1
          ? Math.max(startMs + 1500, turns[idx + 1].timestampMs - baseTime - 100)
          : startMs + 4000;
      const endMs = Math.min(startMs + 8000, nextStart);
      return `${idx + 1}\n${formatSrtTimestamp(startMs)} --> ${formatSrtTimestamp(endMs)}\n[Speaker ${t.speaker} - ${t.sourceLang}] ${t.originalText}\n[${t.targetLang}] ${t.translatedText}`;
    })
    .join("\n\n");
}

/* --------------------- Reasoning Effort & Wake Word ----------------------- */

export function mapEffortToBackend(effort: ReasoningEffortLevel): {
  reasoningEffort: "low" | "medium" | "high" | "xhigh" | "max";
  highThinking: boolean;
  depthMode: "rapid" | "standard" | "deep" | "master";
} {
  switch (effort) {
    case "low":
      return { reasoningEffort: "low", highThinking: false, depthMode: "rapid" };
    case "medium":
      return { reasoningEffort: "medium", highThinking: false, depthMode: "standard" };
    case "high":
      return { reasoningEffort: "high", highThinking: true, depthMode: "deep" };
    case "xhigh":
    case "max":
      return { reasoningEffort: effort, highThinking: true, depthMode: "master" };
    default:
      return { reasoningEffort: "medium", highThinking: false, depthMode: "standard" };
  }
}

export function mapSpeedTierToParams(speedTier: SpeedTierLevel): {
  maxOutputTokens?: number;
  temperature: number;
} {
  if (speedTier === "ultrafast") {
    return { maxOutputTokens: 1200, temperature: 0.35 };
  }
  if (speedTier === "fast") {
    return { maxOutputTokens: 2400, temperature: 0.55 };
  }
  return { temperature: 0.7 };
}

export function detectWakeWord(transcript: string): {
  matched: boolean;
  wakeWord?: string;
  trailingCommand: string;
} {
  const clean = (transcript || "").trim();
  if (!clean) return { matched: false, trailingCommand: "" };
  const pattern = /^(?:hey\s+omni|hey\s+google|hey\s+siri|ok\s+google|sarvagya|alexa|astra)[\s,.:!?-]*(.*)$/i;
  const m = clean.match(pattern);
  if (!m) {
    // Also detect wake phrase embedded mid-sentence
    const mid = clean.match(/\b(hey\s+omni|hey\s+google|hey\s+siri|ok\s+google|sarvagya|alexa|astra)\b[\s,.:!?-]*(.*)$/i);
    if (!mid) return { matched: false, trailingCommand: "" };
    return {
      matched: true,
      wakeWord: mid[1].toLowerCase(),
      trailingCommand: (mid[2] || "").trim(),
    };
  }
  const matchedWord = clean.slice(0, clean.length - (m[1]?.length || 0)).replace(/[\s,.:!?-]+$/, "").toLowerCase();
  return {
    matched: true,
    wakeWord: matchedWord,
    trailingCommand: (m[1] || "").trim(),
  };
}

export function clampThermostatTemp(tempC: number): number {
  if (!Number.isFinite(tempC)) return 22;
  return Math.min(30, Math.max(16, Math.round(tempC * 2) / 2));
}

export function clampBrightness(level: number): number {
  if (!Number.isFinite(level)) return 50;
  return Math.min(100, Math.max(0, Math.round(level)));
}

export function buildProjectSystemContext(project?: ClaudeProject | null): string {
  if (!project) return "";
  const parts: string[] = [`[ACTIVE CLAUDE PROJECT: ${project.name}]`];
  if (project.systemInstruction.trim()) {
    parts.push(`Project Instructions:\n${project.systemInstruction.trim()}`);
  }
  if (project.documents.length > 0) {
    parts.push(
      "Pinned Project Knowledge Base:\n" +
        project.documents
          .slice(0, 8)
          .map((doc) => `--- ${doc.name} ---\n${doc.content.slice(0, 8000)}`)
          .join("\n\n")
    );
  }
  return parts.join("\n\n");
}
