// ============================================================================
// SARVAGYA AI — UNIVERSAL ENVIRONMENT & PLACEHOLDER VALIDATION UTILITIES
// Shared by both backend (`server/`) and frontend (`src/`) to consistently
// reject placeholder credentials, malformed URLs, and invalid secrets.
// ============================================================================

export type ConfigValidationState =
  | "CONFIGURED"
  | "CONFIGURATION_REQUIRED"
  | "PLACEHOLDER_VALUE"
  | "INVALID_CONFIGURATION";

export interface PlaceholderDetectionResult {
  isPlaceholder: boolean;
  reason?: string;
  pattern?: string;
}

export interface UrlValidationResult {
  status: "MISSING" | "PLACEHOLDER_VALUE" | "INVALID_CONFIGURATION" | "VALID";
  url?: string;
  hostname?: string;
  reason?: string;
}

export interface HostValidationResult {
  status: "MISSING" | "PLACEHOLDER_VALUE" | "INVALID_CONFIGURATION" | "VALID";
  host?: string;
  reason?: string;
}

export interface ApiKeyValidationResult {
  valid: boolean;
  status: ConfigValidationState;
  reason?: string;
}

function stripSurroundingQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
      (trimmed.startsWith("`") && trimmed.endsWith("`")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizeToken(value: string): string {
  return value.toUpperCase().replace(/[\s-]+/g, "_");
}

const EXACT_PLACEHOLDER_VALUES = new Set([
  "PLACEHOLDER",
  "PLACEHOLDER_VALUE",
  "YOUR_API_KEY",
  "YOUR_SECRET",
  "YOUR_SECRET_KEY",
  "YOUR_KEY",
  "YOUR_TOKEN",
  "YOUR_ACCESS_TOKEN",
  "YOUR_HOST",
  "YOUR_URL",
  "API_KEY",
  "API_KEY_HERE",
  "SECRET_HERE",
  "KEY_HERE",
  "TOKEN_HERE",
  "CHANGE_ME",
  "CHANGEME",
  "REPLACE_ME",
  "REPLACEME",
  "ENTER_KEY",
  "ENTER_API_KEY",
  "INSERT_KEY",
  "INSERT_API_KEY",
  "TODO",
  "TBD",
  "FIXME",
  "FIX_ME",
  "NULL",
  "NONE",
  "UNDEFINED",
  "N/A",
  "NA",
  "NIL",
  "UNSET",
  "EMPTY",
  "SAMPLE",
  "DUMMY",
  "FAKE",
  "TEST",
  "EXAMPLE",
  "DEFAULT",
  "REDACTED",
]);

const PREFIX_PLACEHOLDER_PATTERNS = [
  "YOUR_",
  "MY_API_KEY",
  "MY_SECRET",
  "MY_TOKEN",
  "MY_PASSWORD",
  "MY_KEY_",
  "MY_URL",
  "MY_HOST",
  "MY_BUCKET_NAME",
  "ENTER_",
  "INSERT_",
  "ADD_",
  "SET_YOUR_",
  "PUT_YOUR_",
  "PASTE_",
  "REPLACE_WITH_",
  "CHANGE_ME",
  "CHANGEME",
  "REPLACE_ME",
  "PLACEHOLDER_",
  "DUMMY_",
  "FAKE_",
  "MOCK_",
  "SAMPLE_KEY",
  "SAMPLE_API",
  "SAMPLE_SECRET",
  "SAMPLE_TOKEN",
  "SAMPLE_URL",
  "TEST_API_KEY",
  "TEST_SECRET",
  "TEST_TOKEN",
];

/**
 * Detects whether a configuration string is an unreplaced placeholder value,
 * including exact variable-name echoes (e.g., `INDIAN_RAILWAYS_API_KEY=INDIAN_RAILWAYS_API_KEY`),
 * `YOUR_*`, `CHANGE_ME`, `REPLACE_ME`, `<...>`, `XXXX...`, etc.
 * Empty values return `isPlaceholder: false` so callers distinguish MISSING vs PLACEHOLDER_VALUE.
 */
export function detectPlaceholderValue(
  rawValue: string | undefined | null,
  envVarName?: string
): PlaceholderDetectionResult {
  const cleaned = stripSurroundingQuotes(String(rawValue || ""));
  if (!cleaned) {
    return { isPlaceholder: false };
  }

  const upper = cleaned.toUpperCase();
  const normalized = normalizeToken(cleaned);

  if (envVarName) {
    const varUpper = envVarName.trim().toUpperCase();
    const varNorm = normalizeToken(envVarName);
    if (
      upper === varUpper ||
      normalized === varNorm ||
      upper === `$${varUpper}` ||
      upper === `\${${varUpper}}` ||
      upper === `<${varUpper}>` ||
      upper === `[${varUpper}]` ||
      upper === `{{${varUpper}}}`
    ) {
      return {
        isPlaceholder: true,
        pattern: "ENV_VAR_NAME",
        reason: `Value matches environment variable name '${envVarName}' instead of a real credential.`,
      };
    }
  }

  // Template wrappers like <your-key>, [PLACEHOLDER], {API_KEY}, ${SECRET}, {{TOKEN}}
  if (
    (cleaned.startsWith("<") && cleaned.endsWith(">")) ||
    (cleaned.startsWith("[") && cleaned.endsWith("]")) ||
    (cleaned.startsWith("{") && cleaned.endsWith("}")) ||
    (cleaned.startsWith("${") && cleaned.endsWith("}"))
  ) {
    return {
      isPlaceholder: true,
      pattern: "TEMPLATE_BRACKETS",
      reason: "Value uses unresolved template brackets.",
    };
  }

  if (EXACT_PLACEHOLDER_VALUES.has(upper) || EXACT_PLACEHOLDER_VALUES.has(normalized)) {
    return {
      isPlaceholder: true,
      pattern: normalized,
      reason: "Value is a well-known placeholder token.",
    };
  }

  for (const prefix of PREFIX_PLACEHOLDER_PATTERNS) {
    if (upper.startsWith(prefix) || normalized.startsWith(prefix)) {
      return {
        isPlaceholder: true,
        pattern: prefix,
        reason: `Value begins with placeholder prefix '${prefix}'.`,
      };
    }
  }

  if (
    upper.includes("PLACEHOLDER") ||
    upper.includes("CHANGE_ME") ||
    upper.includes("CHANGEME") ||
    upper.includes("REPLACE_ME") ||
    upper.includes("REPLACEME") ||
    upper.includes("YOUR_API_KEY") ||
    upper.includes("YOUR_SECRET") ||
    upper.includes("API_KEY_HERE") ||
    upper.includes("SECRET_HERE") ||
    upper.includes("TOKEN_HERE") ||
    upper.includes("PUT_HERE") ||
    upper.includes("ENTER_HERE") ||
    /X{4,}/i.test(cleaned) ||
    /\*{4,}/.test(cleaned) ||
    /\.{4,}/.test(cleaned)
  ) {
    return {
      isPlaceholder: true,
      pattern: "SUBSTRING_PLACEHOLDER",
      reason: "Value contains placeholder markers.",
    };
  }

  // Explicit URL placeholder hosts
  if (
    /^https?:\/\/(example\.com|your[-_]|placeholder|change[-_]?me|replace[-_]?me|api\.example\.)/i.test(
      cleaned
    )
  ) {
    return {
      isPlaceholder: true,
      pattern: "PLACEHOLDER_URL",
      reason: "URL points to an example or placeholder domain.",
    };
  }

  return { isPlaceholder: false };
}

/**
 * Checks if an environment value is present AND not a placeholder.
 */
export function isConfiguredNonPlaceholder(
  rawValue: string | undefined | null,
  envVarName?: string
): boolean {
  const cleaned = stripSurroundingQuotes(String(rawValue || ""));
  if (!cleaned) return false;
  return !detectPlaceholderValue(cleaned, envVarName).isPlaceholder;
}

/**
 * Validates an external HTTPS endpoint URL (rejects missing, placeholder, non-HTTPS,
 * and SSRF/loopback/private/internal hostnames).
 */
export function validateHttpsUrl(
  rawValue: string | undefined | null,
  envVarName?: string,
  options?: { allowExampleInTests?: boolean }
): UrlValidationResult {
  const cleaned = stripSurroundingQuotes(String(rawValue || ""));
  if (!cleaned) {
    return { status: "MISSING", reason: `${envVarName || "URL"} is not set.` };
  }

  const placeholder = detectPlaceholderValue(cleaned, envVarName);
  if (placeholder.isPlaceholder && !(options?.allowExampleInTests && /^https:\/\/[a-z0-9.-]*\.example\.com\//i.test(cleaned))) {
    return {
      status: "PLACEHOLDER_VALUE",
      reason: placeholder.reason || `${envVarName || "URL"} contains a placeholder value.`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return {
      status: "INVALID_CONFIGURATION",
      reason: `${envVarName || "URL"} is not a valid URL.`,
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      status: "INVALID_CONFIGURATION",
      reason: `${envVarName || "URL"} must use HTTPS protocol.`,
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return {
      status: "INVALID_CONFIGURATION",
      reason: `${envVarName || "URL"} uses a restricted or non-public hostname '${host}'.`,
    };
  }

  return {
    status: "VALID",
    url: parsed.toString(),
    hostname: host,
  };
}

/**
 * Validates hostnames such as `INDIAN_RAILWAYS_API_HOST` or `SQL_HOST`.
 */
export function validateHostValue(
  rawValue: string | undefined | null,
  envVarName?: string,
  options?: { allowUnixSocket?: boolean; allowIpOrLocalhost?: boolean }
): HostValidationResult {
  const cleaned = stripSurroundingQuotes(String(rawValue || ""));
  if (!cleaned) {
    return { status: "MISSING", reason: `${envVarName || "Host"} is not set.` };
  }

  const placeholder = detectPlaceholderValue(cleaned, envVarName);
  if (placeholder.isPlaceholder) {
    return {
      status: "PLACEHOLDER_VALUE",
      reason: placeholder.reason || `${envVarName || "Host"} contains a placeholder value.`,
    };
  }

  if (options?.allowUnixSocket && cleaned.startsWith("/")) {
    if (cleaned.length < 3 || /\s/.test(cleaned)) {
      return { status: "INVALID_CONFIGURATION", reason: `${envVarName || "Host"} Unix socket path is malformed.` };
    }
    return { status: "VALID", host: cleaned };
  }

  if (/^https?:\/\//i.test(cleaned) || /\s/.test(cleaned) || cleaned.includes("/")) {
    return {
      status: "INVALID_CONFIGURATION",
      reason: `${envVarName || "Host"} must be a hostname without protocol scheme or slashes.`,
    };
  }

  if (!options?.allowIpOrLocalhost && !cleaned.includes(".")) {
    return {
      status: "INVALID_CONFIGURATION",
      reason: `${envVarName || "Host"} must be a valid domain host (e.g. api-host.example.com).`,
    };
  }

  if (!/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(cleaned)) {
    return {
      status: "INVALID_CONFIGURATION",
      reason: `${envVarName || "Host"} contains invalid hostname characters.`,
    };
  }

  return { status: "VALID", host: cleaned };
}

/**
 * Validates API key strings cleanly without leaking values.
 */
export function validateApiKeyValue(
  rawValue: string | undefined | null,
  spec: {
    envVarName: string;
    provider?: "gemini" | "openai" | "anthropic" | "deepseek" | "google" | "generic";
    minLength?: number;
  }
): ApiKeyValidationResult {
  const cleaned = stripSurroundingQuotes(String(rawValue || ""));
  if (!cleaned) {
    return {
      valid: false,
      status: "CONFIGURATION_REQUIRED",
      reason: `${spec.envVarName} is not configured.`,
    };
  }

  const placeholder = detectPlaceholderValue(cleaned, spec.envVarName);
  if (placeholder.isPlaceholder) {
    return {
      valid: false,
      status: "PLACEHOLDER_VALUE",
      reason: placeholder.reason || `${spec.envVarName} contains a placeholder value.`,
    };
  }

  if (/\s/.test(cleaned)) {
    return {
      valid: false,
      status: "INVALID_CONFIGURATION",
      reason: `${spec.envVarName} contains whitespace characters.`,
    };
  }

  const provider = spec.provider || "generic";
  if (provider === "openai") {
    if (!cleaned.startsWith("sk-") || cleaned.length < (spec.minLength ?? 24)) {
      return {
        valid: false,
        status: "INVALID_CONFIGURATION",
        reason: `${spec.envVarName} must start with 'sk-' and be at least 24 characters.`,
      };
    }
    return { valid: true, status: "CONFIGURED" };
  }

  if (provider === "anthropic") {
    if (!cleaned.startsWith("sk-ant-") || cleaned.length < (spec.minLength ?? 24)) {
      return {
        valid: false,
        status: "INVALID_CONFIGURATION",
        reason: `${spec.envVarName} must start with 'sk-ant-' and be at least 24 characters.`,
      };
    }
    return { valid: true, status: "CONFIGURED" };
  }

  if (provider === "deepseek") {
    if (!cleaned.startsWith("sk-") || cleaned.length < (spec.minLength ?? 20)) {
      return {
        valid: false,
        status: "INVALID_CONFIGURATION",
        reason: `${spec.envVarName} must start with 'sk-' and be at least 20 characters.`,
      };
    }
    return { valid: true, status: "CONFIGURED" };
  }

  if (provider === "gemini" || provider === "google") {
    const minLen = spec.minLength ?? 18;
    if (cleaned.length < minLen) {
      return {
        valid: false,
        status: "INVALID_CONFIGURATION",
        reason: `${spec.envVarName} appears too short to be a valid Google API key (minimum ${minLen} characters).`,
      };
    }
    return { valid: true, status: "CONFIGURED" };
  }

  const minLen = spec.minLength ?? 12;
  if (cleaned.length < minLen) {
    return {
      valid: false,
      status: "INVALID_CONFIGURATION",
      reason: `${spec.envVarName} appears too short (minimum ${minLen} characters).`,
    };
  }
  return { valid: true, status: "CONFIGURED" };
}

/**
 * Browser-safe validation helper for `VITE_GOOGLE_MAPS_API_KEY`.
 */
export function validateClientMapsKey(rawValue: string | undefined | null): ApiKeyValidationResult {
  return validateApiKeyValue(rawValue, {
    envVarName: "VITE_GOOGLE_MAPS_API_KEY",
    provider: "google",
    minLength: 16,
  });
}
