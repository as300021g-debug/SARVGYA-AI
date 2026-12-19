// ============================================================================
// SARVAGYA AI — SECURITY MIDDLEWARE, SANDBOX GUARD & INPUT VALIDATION
// (`server/middleware/security.ts`)
// ============================================================================

import type { NextFunction, Request, Response } from "express";
import os from "os";
import { adminAuth } from "../../src/lib/firebase-admin.ts";

export interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email?: string;
  };
}

/**
 * Sets standard HTTP security headers cleanly without breaking same-origin iframe previews.
 */
export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(self)");
  next();
}

/**
 * Lightweight fixed-window rate limiter keyed by client IP + prefix.
 */
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
  skipPaths?: string[];
}) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const prefix = options.keyPrefix || "api";

  return (req: Request, res: Response, next: NextFunction): void => {
    if (options.skipPaths?.some((p) => req.path === p || req.path.startsWith(p))) {
      next();
      return;
    }

    const now = Date.now();
    // Prune expired buckets occasionally to bound memory
    if (buckets.size > 2000) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }

    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const key = `${prefix}:${ip}`;
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      const resetAt = now + options.windowMs;
      buckets.set(key, { count: 1, resetAt });
      res.setHeader("X-RateLimit-Limit", String(options.maxRequests));
      res.setHeader("X-RateLimit-Remaining", String(Math.max(0, options.maxRequests - 1)));
      res.setHeader("X-RateLimit-Reset", String(Math.ceil(resetAt / 1000)));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, options.maxRequests - existing.count);
    res.setHeader("X-RateLimit-Limit", String(options.maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(existing.resetAt / 1000)));

    if (existing.count > options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        success: false,
        error: `Rate limit exceeded. Retry in ${retryAfterSec}s.`,
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    next();
  };
}

/**
 * Attaches verified Firebase user info if a Bearer ID token is provided.
 */
export async function attachOptionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    next();
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    next();
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.authUser = {
      uid: decoded.uid,
      email: decoded.email,
    };
  } catch {
    // Do not reject anonymous non-authenticated routes here; endpoints needing strict auth inspect req.authUser via requireAuth.
  }
  next();
}

/**
 * Enforces verified Firebase Authentication on private or mutating API routes.
 */
export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.authUser?.uid) {
    res.status(401).json({
      success: false,
      code: "UNAUTHENTICATED",
      error: "Authentication required. Sign in with Google to access private or mutating resources.",
    });
    return;
  }
  next();
}

/**
 * Rejects prototype pollution keys and copies only explicit allowlisted fields.
 */
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function pickAllowedFields<T extends Record<string, any>>(
  input: unknown,
  allowedKeys: ReadonlyArray<keyof T>
): Partial<T> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {};
  }

  const record = input as Record<string, unknown>;
  const allowedSet = new Set<string>(allowedKeys as ReadonlyArray<string>);
  const out: Partial<T> = {};

  for (const key of Object.keys(record)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (!allowedSet.has(key)) continue;
    (out as Record<string, unknown>)[key] = record[key];
  }

  return out;
}

/**
 * Escapes HTML special characters to neutralize reflected/stored XSS inside generated markup.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Minimal sanitized environment for local code runner subprocesses — zero API keys or DB secrets exposed.
 */
export function getSandboxMinimalEnv(): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
    HOME: os.tmpdir(),
    TMPDIR: os.tmpdir(),
    LANG: "C.UTF-8",
    PYTHONDONTWRITEBYTECODE: "1",
  };
}

const PYTHON_DANGEROUS_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\bimport\s+(os|subprocess|pty|shutil|ctypes|socket|importlib|sys|pathlib|urllib|requests|httpx)\b/i, reason: "Direct OS/process/network/filesystem module import is blocked in sandbox." },
  { pattern: /\bfrom\s+(os|subprocess|pty|shutil|ctypes|socket|importlib|sys|pathlib|urllib|requests|httpx)\s+import\b/i, reason: "Direct OS/process/network/filesystem module import is blocked in sandbox." },
  { pattern: /__import__\s*\(|\bopen\s*\(/i, reason: "Dynamic __import__() and file open() calls are blocked in sandbox." },
  { pattern: /\b(os\.environ|os\.system|os\.popen|subprocess\.|eval\(|exec\(|compile\()\b/i, reason: "Environment/shell/dynamic execution call is blocked in sandbox." },
  { pattern: /\/proc\/|\/etc\/|\.env\b/i, reason: "Restricted system or environment path access is blocked in sandbox." },
];

const JS_DANGEROUS_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(process|globalThis\.process)\.(env|exit|kill|dlopen|binding|mainModule)\b/i, reason: "Access to host process internals or secrets is blocked in sandbox." },
  { pattern: /\b(child_process|node:child_process|worker_threads|node:fs|fs\/promises|require\s*\(\s*['"](fs|child_process|os|net|http|https|cluster)['"]\s*\))/i, reason: "Filesystem, network, and child_process modules are blocked in sandbox." },
  { pattern: /\bimport\s*\(|\bimport\.meta\b|\bDeno\.|\bBun\./i, reason: "Dynamic import() and host runtime globals are blocked in sandbox." },
  { pattern: /\b(eval\s*\(|new\s+Function\s*\()/i, reason: "Dynamic code evaluation is blocked in sandbox." },
];

export function validateSandboxCode(
  code: string,
  language: string
): { allowed: boolean; reason?: string } {
  const trimmed = (code || "").trim();
  if (!trimmed) {
    return { allowed: false, reason: "Code snippet cannot be empty." };
  }
  if (trimmed.length > 16_000) {
    return { allowed: false, reason: "Code payload exceeds 16KB sandbox limit." };
  }

  const lang = language.toLowerCase();
  const rules = lang === "python" || lang === "py" ? PYTHON_DANGEROUS_PATTERNS : JS_DANGEROUS_PATTERNS;

  for (const rule of rules) {
    if (rule.pattern.test(trimmed)) {
      return { allowed: false, reason: rule.reason };
    }
  }

  return { allowed: true };
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function parseCandidateHosts(headerValue: string | string[] | undefined): string[] {
  const raw = Array.isArray(headerValue) ? headerValue.join(",") : String(headerValue || "");
  return raw
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

function splitHostPort(hostStr: string): { hostname: string; port: string } {
  if (hostStr.startsWith("[")) {
    const closeIdx = hostStr.indexOf("]");
    if (closeIdx !== -1) {
      const hostname = hostStr.slice(1, closeIdx).toLowerCase();
      const rest = hostStr.slice(closeIdx + 1);
      const port = rest.startsWith(":") ? rest.slice(1) : "";
      return { hostname, port };
    }
  }
  const lastColon = hostStr.lastIndexOf(":");
  if (lastColon > -1) {
    return {
      hostname: hostStr.slice(0, lastColon).toLowerCase(),
      port: hostStr.slice(lastColon + 1),
    };
  }
  return { hostname: hostStr.toLowerCase(), port: "" };
}

/**
 * Validates WebSocket upgrade Origin headers against request Host / X-Forwarded-Host
 * to block Cross-Site WebSocket Hijacking (CSWSH) from third-party browser pages.
 */
export function isAllowedWebSocketOrigin(
  originHeader: string | undefined,
  hostHeader: string | undefined,
  forwardedHostHeader?: string | string[] | undefined
): boolean {
  if (!originHeader) {
    // Non-browser CLI / health-check WebSocket clients omit Origin.
    return true;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }

  if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") {
    return false;
  }

  const originHost = parsedOrigin.host.toLowerCase();
  const originHostname = parsedOrigin.hostname.toLowerCase();
  const originPort = parsedOrigin.port || (parsedOrigin.protocol === "https:" ? "443" : "80");

  const candidates = [
    ...parseCandidateHosts(forwardedHostHeader),
    ...parseCandidateHosts(hostHeader),
  ];

  if (candidates.length === 0) {
    return LOOPBACK_HOSTS.has(originHostname);
  }

  for (const candidate of candidates) {
    if (candidate === originHost) return true;
    const { hostname: candHostname, port: candPort } = splitHostPort(candidate);
    if (!candHostname) continue;

    if (!candPort && candHostname === originHostname) {
      return true;
    }

    if (LOOPBACK_HOSTS.has(originHostname) && LOOPBACK_HOSTS.has(candHostname)) {
      const effectiveCandPort = candPort || "80";
      if (!candPort || effectiveCandPort === originPort) {
        return true;
      }
    }
  }

  return false;
}

