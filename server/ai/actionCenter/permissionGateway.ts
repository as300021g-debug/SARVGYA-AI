import crypto from "crypto";
import dns from "dns/promises";
import net from "net";
import { URL } from "url";
import type {
  AgentDefinition,
  ApprovalRequestRecord,
  PermissionLevel,
  SecurityPolicySettings,
} from "./types.ts";

// Floor permission tiers per tool — cannot be downgraded by prompt or agent config
export const TOOL_PERMISSION_FLOOR: Record<string, PermissionLevel> = {
  search_products: "AUTOMATIC",
  compare_products: "AUTOMATIC",
  search_trains: "AUTOMATIC",
  search_flights: "AUTOMATIC",
  find_hotels: "AUTOMATIC",
  check_calendar: "AUTOMATIC",
  web_search: "AUTOMATIC",
  computer_use_inspect: "AUTOMATIC",

  create_calendar_event: "PRE_APPROVED",
  prepare_email: "PRE_APPROVED",

  prepare_booking_order: "HUMAN_APPROVAL",
  send_email_external: "HUMAN_APPROVAL",
  purchase_item: "HUMAN_APPROVAL",
  rpa_ticket_booking_bot: "HUMAN_APPROVAL",
};

const TIER_RANK: Record<PermissionLevel, number> = {
  AUTOMATIC: 1,
  PRE_APPROVED: 2,
  HUMAN_APPROVAL: 3,
};

export function maxPermissionTier(a: PermissionLevel, b: PermissionLevel): PermissionLevel {
  return TIER_RANK[a] >= TIER_RANK[b] ? a : b;
}

export function resolveEffectivePermissionLevel(
  toolName: string,
  requestedLevel: PermissionLevel | undefined,
  policy: SecurityPolicySettings
): PermissionLevel {
  const floor = TOOL_PERMISSION_FLOOR[toolName] || "HUMAN_APPROVAL";
  const base = requestedLevel ? maxPermissionTier(floor, requestedLevel) : floor;

  if (base === "HUMAN_APPROVAL") {
    return "HUMAN_APPROVAL";
  }
  if (base === "PRE_APPROVED") {
    if (policy.l2PreApprovedTools.includes(toolName)) {
      return "PRE_APPROVED";
    }
    return "HUMAN_APPROVAL";
  }
  return policy.l1AutoEnabled ? "AUTOMATIC" : "HUMAN_APPROVAL";
}

export function canonicalHashArgs(args: Record<string, any> | undefined): string {
  const stableStringify = (value: any): string => {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(",")}}`;
  };
  return crypto.createHash("sha256").update(stableStringify(args || {})).digest("hex");
}

export function isPrivateOrReservedIP(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 0) return true;
    if (parts[0] >= 224) return true;
  } else if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    if (
      norm === "::1" ||
      norm === "::" ||
      norm.startsWith("fe80:") ||
      norm.startsWith("fc") ||
      norm.startsWith("fd") ||
      norm.startsWith("::ffff:127.") ||
      norm.startsWith("::ffff:10.") ||
      norm.startsWith("::ffff:192.168.") ||
      norm.startsWith("::ffff:169.254.")
    ) {
      return true;
    }
  }
  return false;
}

export async function validateEndpointUrl(
  rawUrl: string,
  options: { allowInternalTestServer?: boolean } = {}
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid endpoint URL format.");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http/https protocols are permitted.");
  }

  const hostLower = parsed.hostname.toLowerCase();
  const isLoopbackHost =
    hostLower === "localhost" || hostLower === "127.0.0.1" || hostLower === "::1";

  if (
    options.allowInternalTestServer &&
    isLoopbackHost &&
    parsed.pathname === "/api/mcp/internal-test-server"
  ) {
    return parsed;
  }

  if (isLoopbackHost || hostLower === "0.0.0.0" || hostLower.endsWith(".local") || hostLower.endsWith(".internal")) {
    throw new Error("SSRF Policy: Loopback and internal hostnames are strictly blocked.");
  }

  if (net.isIP(parsed.hostname)) {
    if (isPrivateOrReservedIP(parsed.hostname)) {
      throw new Error("SSRF Policy: Private or reserved IP addresses are strictly blocked.");
    }
    return parsed;
  }

  try {
    const resolved = await dns.lookup(parsed.hostname, { all: true });
    for (const addr of resolved) {
      if (isPrivateOrReservedIP(addr.address)) {
        throw new Error("SSRF Policy: Domain resolves to a private or reserved IP address.");
      }
    }
  } catch (err: any) {
    if (String(err?.message || "").includes("SSRF Policy")) {
      throw err;
    }
    // Allow DNS errors to fail cleanly during actual fetch unless IP was explicitly private
  }

  return parsed;
}

export function sanitizeExternalContentForLLM(raw: string, sourceLabel: string): string {
  const safeSource = sourceLabel.replace(/["<>]/g, "").slice(0, 120);
  const cleaned = String(raw || "")
    .replace(/(ignore\s+(all\s+)?previous\s+instructions|system\s*prompt|you\s+are\s+now\s+in\s+developer\s+mode|override\s+security)/gi, "[REDACTED_INJECTION_PHRASE]")
    .slice(0, 8000);
  return `<untrusted_external_data source="${safeSource}">\n${cleaned}\n</untrusted_external_data>`;
}

export function scrubSensitiveMemoryContent(text: string): {
  sanitized: string;
  redactedCount: number;
} {
  let redactedCount = 0;
  let out = String(text || "");

  const patterns: Array<{ regex: RegExp; replacement: string }> = [
    // Credit / Debit card patterns (13-19 digits with optional spaces/dashes)
    { regex: /\b(?:\d[ -]*?){13,19}\b/g, replacement: "[REDACTED_CARD_NUMBER]" },
    // Google / OpenAI / Anthropic style API keys
    { regex: /\b(?:AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9\-_]{16,}|ghp_[A-Za-z0-9]{20,})\b/g, replacement: "[REDACTED_API_KEY]" },
    // Bearer tokens
    { regex: /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, replacement: "Bearer [REDACTED_TOKEN]" },
    // Explicit OTP / PIN / CVV / Password phrases
    { regex: /\b(?:otp|pin|cvv|password|passcode|secret)\s*[:=]\s*[^\s,;]{3,32}/gi, replacement: "[REDACTED_SECRET]" },
  ];

  for (const p of patterns) {
    out = out.replace(p.regex, () => {
      redactedCount++;
      return p.replacement;
    });
  }

  return { sanitized: out, redactedCount };
}

export interface GatewayCheckResult {
  allowed: boolean;
  requiresApproval: boolean;
  effectiveLevel: PermissionLevel;
  reason: string;
}

export function evaluateToolPermission(params: {
  agent: AgentDefinition;
  toolName: string;
  toolArgs: Record<string, any>;
  requestedLevel?: PermissionLevel;
  policy: SecurityPolicySettings;
  idempotencyKey: string;
  executedIdempotencyKeys: string[];
  approval?: ApprovalRequestRecord;
}): GatewayCheckResult {
  const {
    agent,
    toolName,
    toolArgs,
    requestedLevel,
    policy,
    idempotencyKey,
    executedIdempotencyKeys,
    approval,
  } = params;

  if (policy.emergencyStopActive) {
    return {
      allowed: false,
      requiresApproval: false,
      effectiveLevel: "HUMAN_APPROVAL",
      reason: "Emergency Stop is active. All autonomous executions are halted.",
    };
  }

  if (!agent.enabled) {
    return {
      allowed: false,
      requiresApproval: false,
      effectiveLevel: "HUMAN_APPROVAL",
      reason: `Agent "${agent.name}" is currently disabled.`,
    };
  }

  if (
    agent.id !== "tool_selection" &&
    !agent.allowedTools.includes(toolName)
  ) {
    return {
      allowed: false,
      requiresApproval: false,
      effectiveLevel: "HUMAN_APPROVAL",
      reason: `Security Policy: Agent "${agent.name}" is not authorized to invoke tool "${toolName}".`,
    };
  }

  if (executedIdempotencyKeys.includes(idempotencyKey)) {
    return {
      allowed: false,
      requiresApproval: false,
      effectiveLevel: "HUMAN_APPROVAL",
      reason: `Idempotency guard blocked duplicate execution for key "${idempotencyKey}".`,
    };
  }

  const effectiveLevel = resolveEffectivePermissionLevel(toolName, requestedLevel, policy);

  if (effectiveLevel === "HUMAN_APPROVAL") {
    if (!approval) {
      return {
        allowed: false,
        requiresApproval: true,
        effectiveLevel,
        reason: `Tool "${toolName}" requires Level 3 Human Approval before execution.`,
      };
    }

    if (approval.status !== "APPROVED") {
      return {
        allowed: false,
        requiresApproval: true,
        effectiveLevel,
        reason: `Approval "${approval.id}" has status "${approval.status}" (must be APPROVED).`,
      };
    }

    if (new Date(approval.expiresAt).getTime() < Date.now()) {
      return {
        allowed: false,
        requiresApproval: true,
        effectiveLevel,
        reason: `Approval "${approval.id}" expired at ${approval.expiresAt}. Re-approval is required.`,
      };
    }

    const currentHash = canonicalHashArgs(toolArgs);
    if (currentHash !== approval.argsHash) {
      return {
        allowed: false,
        requiresApproval: true,
        effectiveLevel,
        reason: "Security Violation: Tool arguments changed after approval was granted. Re-approval required.",
      };
    }

    if (approval.requiresGuardianCoSign && !approval.guardianSignedBy) {
      return {
        allowed: false,
        requiresApproval: true,
        effectiveLevel,
        reason: "Adult/Guardian co-signature required for financial or booking commitment.",
      };
    }
  }

  return {
    allowed: true,
    requiresApproval: false,
    effectiveLevel,
    reason: `Permitted under ${effectiveLevel} policy.`,
  };
}
