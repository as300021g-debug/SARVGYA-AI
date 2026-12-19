export interface ResearchChatMessageExport {
  id: string;
  role: "user" | "model";
  content: string;
  timestamp: string;
  mode?: string;
  modelUsed?: string;
  webSearchQueries?: string[];
  sources?: Array<{
    title: string;
    url: string;
    domain: string;
    sourceOrigin?: string;
  }>;
}

export function formatResearchTranscriptMarkdown(
  messages: ResearchChatMessageExport[],
  sessionTitle = "SARVAGYA Live Google-Grounded Web Research"
): string {
  const lines: string[] = [
    `# ${sessionTitle}`,
    `Exported: ${new Date().toISOString()}`,
    "",
  ];

  for (const msg of messages) {
    const speaker = msg.role === "user" ? "User" : `SARVAGYA AI (${msg.modelUsed || "gemini-flash-lite-latest"})`;
    lines.push(`## ${speaker} · ${msg.timestamp}`);
    if (msg.mode && msg.role === "user") {
      lines.push(`*Mode: ${msg.mode}*`);
    }
    lines.push("");
    lines.push(msg.content);
    lines.push("");

    if (msg.webSearchQueries && msg.webSearchQueries.length > 0) {
      lines.push(`**Executed Search Queries:** ${msg.webSearchQueries.map((q) => `\`${q}\``).join(", ")}`);
      lines.push("");
    }

    if (msg.sources && msg.sources.length > 0) {
      lines.push("**Verified Google Sources:**");
      for (const s of msg.sources) {
        lines.push(`- [${s.title}](${s.url}) (${s.domain})`);
      }
      lines.push("");
    }
    lines.push("---");
    lines.push("");
  }

  return lines.join("\n").trim() + "\n";
}

export function formatResearchTranscriptJson(
  messages: ResearchChatMessageExport[],
  sessionTitle = "SARVAGYA Live Google-Grounded Web Research"
): string {
  return JSON.stringify(
    {
      title: sessionTitle,
      exportedAt: new Date().toISOString(),
      messageCount: messages.length,
      messages,
    },
    null,
    2
  );
}

export type SyntaxTokenKind = "plain" | "comment" | "string" | "keyword" | "number";

export interface SyntaxToken {
  text: string;
  kind: SyntaxTokenKind;
}

const CODE_TOKEN_REGEX =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|import|from|export|async|await|if|else|for|while|try|catch|throw|new|class|interface|type|extends|implements|true|false|null|undefined|def|print|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE)\b|\b\d+(?:\.\d+)?\b)/g;

export function tokenizeCodeLine(line: string): SyntaxToken[] {
  const source = String(line || "");
  if (!source) return [{ text: "", kind: "plain" }];

  const tokens: SyntaxToken[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  CODE_TOKEN_REGEX.lastIndex = 0;

  while ((match = CODE_TOKEN_REGEX.exec(source)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ text: source.slice(lastIdx, match.index), kind: "plain" });
    }
    const token = match[0];
    let kind: SyntaxTokenKind = "plain";
    if (token.startsWith("//") || token.startsWith("/*") || token.startsWith("#")) {
      kind = "comment";
    } else if (token.startsWith('"') || token.startsWith("'") || token.startsWith("`")) {
      kind = "string";
    } else if (/^\d/.test(token)) {
      kind = "number";
    } else {
      kind = "keyword";
    }
    tokens.push({ text: token, kind });
    lastIdx = match.index + token.length;
  }

  if (lastIdx < source.length) {
    tokens.push({ text: source.slice(lastIdx), kind: "plain" });
  }
  return tokens;
}
