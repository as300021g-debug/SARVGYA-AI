import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { parseMarkdownBlocks } from "../lib/chatUtils";
import { tokenizeCodeLine, type SyntaxTokenKind } from "../lib/researchExport";

interface SimpleMarkdownBlockProps {
  text: string;
  className?: string;
}

const TOKEN_CLASSES: Record<SyntaxTokenKind, string> = {
  plain: "text-slate-100",
  keyword: "text-cyan-300 font-semibold",
  string: "text-emerald-300",
  comment: "text-slate-400 italic",
  number: "text-amber-300",
};

const CodeBlockCard: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const lines = code.replace(/\n$/, "").split(/\r?\n/);

  return (
    <div className="my-2.5 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-950 shadow-sm">
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[11px]">
        <span className="font-mono font-semibold uppercase tracking-wider text-cyan-400">
          {language || "code"}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Copy ${language || "code"} snippet`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-[11px] font-mono leading-relaxed">
        <code>
          {lines.map((line, lineIdx) => (
            <div key={lineIdx} className="whitespace-pre">
              {tokenizeCodeLine(line).map((tok, tIdx) => (
                <span key={tIdx} className={TOKEN_CLASSES[tok.kind]}>
                  {tok.text}
                </span>
              ))}
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
};

function renderInlineSegments(line: string): React.ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*\n]+?\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={`b-${match.index}`} className="font-semibold text-slate-900 dark:text-slate-100">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      parts.push(
        <em key={`i-${match.index}`} className="italic text-slate-800 dark:text-slate-200">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={`c-${match.index}`}
          className="px-1 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[11px] text-cyan-700 dark:text-cyan-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch) {
        parts.push(
          <a
            key={`l-${match.index}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            className="text-cyan-600 dark:text-cyan-400 hover:underline font-medium"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts;
}

const MarkdownSegment: React.FC<{ segment: string }> = ({ segment }) => {
  const blocks = parseMarkdownBlocks(segment);

  return (
    <>
      {blocks.map((block, bIdx) => {
        if (block.type === "table") {
          return (
            <div key={`tbl-${bIdx}`} className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 my-2">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="bg-slate-100 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    {block.headers.map((h, hIdx) => (
                      <th key={hIdx} className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {renderInlineSegments(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-1.5 align-top">
                          {renderInlineSegments(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === "math_block") {
          return (
            <div
              key={`math-${bIdx}`}
              className="my-2 px-4 py-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-500/30 font-mono text-xs text-indigo-900 dark:text-indigo-200 overflow-x-auto text-center"
            >
              {block.content}
            </div>
          );
        }

        return (
          <React.Fragment key={`lines-${bIdx}`}>
            {block.lines.map((rawLine, idx) => {
              const line = rawLine.trim();
              if (!line) {
                return <div key={idx} className="h-1" />;
              }
              if (/^(\*\*\*+|---+|___+)$/.test(line)) {
                return <hr key={idx} className="border-slate-200 dark:border-slate-800 my-2" />;
              }
              const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
              if (headingMatch) {
                const level = headingMatch[1].length;
                const cleanTitle = headingMatch[2].replace(/^\*\*(.+)\*\*$/, "$1");
                return (
                  <div
                    key={idx}
                    className={`font-bold text-slate-900 dark:text-slate-100 ${
                      level <= 2 ? "text-sm pt-1.5" : "text-xs pt-0.5"
                    }`}
                  >
                    {renderInlineSegments(cleanTitle)}
                  </div>
                );
              }
              const bulletMatch = line.match(/^([*\-•]|\d+\.)\s+(.+)$/);
              if (bulletMatch) {
                return (
                  <div key={idx} className="flex items-start gap-2 pl-1">
                    <span className="text-cyan-500 font-bold shrink-0">
                      {bulletMatch[1].endsWith(".") ? bulletMatch[1] : "•"}
                    </span>
                    <div className="min-w-0 flex-1">{renderInlineSegments(bulletMatch[2])}</div>
                  </div>
                );
              }
              return <p key={idx}>{renderInlineSegments(line)}</p>;
            })}
          </React.Fragment>
        );
      })}
    </>
  );
};

export const SimpleMarkdownBlock: React.FC<SimpleMarkdownBlockProps> = ({ text, className = "" }) => {
  const raw = String(text || "");
  const codeBlockRegex = /```([a-zA-Z0-9_\-+]*)\n([\s\S]*?)```/g;
  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let blockIdx = 0;

  while ((match = codeBlockRegex.exec(raw)) !== null) {
    const before = raw.slice(lastIdx, match.index);
    if (before.trim()) {
      nodes.push(<MarkdownSegment key={`md-${blockIdx}`} segment={before} />);
    }
    nodes.push(
      <CodeBlockCard
        key={`code-${blockIdx}`}
        language={match[1]?.trim() || "code"}
        code={match[2] || ""}
      />
    );
    lastIdx = match.index + match[0].length;
    blockIdx += 1;
  }

  const tail = raw.slice(lastIdx);
  if (tail.trim() || nodes.length === 0) {
    nodes.push(<MarkdownSegment key={`md-tail`} segment={tail} />);
  }

  return (
    <div className={`space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed break-words [overflow-wrap:anywhere] ${className}`}>
      {nodes}
    </div>
  );
};
