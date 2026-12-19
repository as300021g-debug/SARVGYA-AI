// ============================================================================
// SARVAGYA AI — CENTRALIZED PROVIDER CONFIGURATION & SECRET AUDIT REGISTRY
// (`server/services/envConfigRegistry.ts`)
// Evaluates all environment variables across the platform, strictly rejecting
// placeholders & malformed URLs, never leaking secret values, and guaranteeing
// optional providers never crash or block server startup.
// ============================================================================

import fs from "fs";
import path from "path";
import {
  ConfigValidationState,
  detectPlaceholderValue,
  isConfiguredNonPlaceholder,
  validateApiKeyValue,
  validateHostValue,
  validateHttpsUrl,
} from "../../src/lib/envConfigUtils.ts";

export type EnvVariableKind =
  | "api_key_gemini"
  | "api_key_openai"
  | "api_key_anthropic"
  | "api_key_deepseek"
  | "api_key_google"
  | "api_key_generic"
  | "secret_token"
  | "https_url"
  | "https_url_or_domain"
  | "host_name"
  | "sql_host"
  | "gcs_bucket"
  | "model_id"
  | "non_empty_identifier"
  | "boolean_flag"
  | "port_number";

export interface EvaluatedEnvVar {
  name: string;
  requiredForCoreBoot: boolean;
  present: boolean;
  configured: boolean;
  status: ConfigValidationState;
  isSecret: boolean;
  reason?: string;
}

export interface ProviderConfigAudit {
  providerId: string;
  name: string;
  category: "ai" | "google" | "transit" | "database" | "runtime";
  requiredForCoreBoot: boolean;
  configured: boolean;
  status: ConfigValidationState;
  variables: EvaluatedEnvVar[];
  missingVars: string[];
  placeholderVars: string[];
  invalidVars: string[];
  guidance: string;
}

function readEnvVal(env: NodeJS.ProcessEnv, name: string): string {
  return String(env[name] ?? "").trim();
}

export function evaluateEnvVariable(
  name: string,
  kind: EnvVariableKind,
  opts: {
    env?: NodeJS.ProcessEnv;
    requiredForCoreBoot?: boolean;
    isSecret?: boolean;
    minLength?: number;
  } = {}
): EvaluatedEnvVar {
  const env = opts.env || process.env;
  const raw = readEnvVal(env, name);
  const requiredForCoreBoot = Boolean(opts.requiredForCoreBoot);
  const isSecret =
    opts.isSecret ??
    (kind.startsWith("api_key") || kind === "secret_token" || /KEY|SECRET|PASSWORD|TOKEN/i.test(name));

  if (!raw) {
    return {
      name,
      requiredForCoreBoot,
      present: false,
      configured: false,
      status: "CONFIGURATION_REQUIRED",
      isSecret,
      reason: `${name} is not set.`,
    };
  }

  const placeholderCheck = detectPlaceholderValue(raw, name);
  if (placeholderCheck.isPlaceholder) {
    return {
      name,
      requiredForCoreBoot,
      present: true,
      configured: false,
      status: "PLACEHOLDER_VALUE",
      isSecret,
      reason: placeholderCheck.reason || `${name} contains a placeholder value.`,
    };
  }

  if (kind === "api_key_gemini") {
    const res = validateApiKeyValue(raw, { envVarName: name, provider: "gemini", minLength: opts.minLength });
    return { name, requiredForCoreBoot, present: true, configured: res.valid, status: res.status, isSecret, reason: res.reason };
  }
  if (kind === "api_key_openai") {
    const res = validateApiKeyValue(raw, { envVarName: name, provider: "openai", minLength: opts.minLength });
    return { name, requiredForCoreBoot, present: true, configured: res.valid, status: res.status, isSecret, reason: res.reason };
  }
  if (kind === "api_key_anthropic") {
    const res = validateApiKeyValue(raw, { envVarName: name, provider: "anthropic", minLength: opts.minLength });
    return { name, requiredForCoreBoot, present: true, configured: res.valid, status: res.status, isSecret, reason: res.reason };
  }
  if (kind === "api_key_deepseek") {
    const res = validateApiKeyValue(raw, { envVarName: name, provider: "deepseek", minLength: opts.minLength });
    return { name, requiredForCoreBoot, present: true, configured: res.valid, status: res.status, isSecret, reason: res.reason };
  }
  if (kind === "api_key_google") {
    const res = validateApiKeyValue(raw, { envVarName: name, provider: "google", minLength: opts.minLength ?? 16 });
    return { name, requiredForCoreBoot, present: true, configured: res.valid, status: res.status, isSecret, reason: res.reason };
  }
  if (kind === "api_key_generic" || kind === "secret_token") {
    const res = validateApiKeyValue(raw, { envVarName: name, provider: "generic", minLength: opts.minLength ?? 8 });
    return { name, requiredForCoreBoot, present: true, configured: res.valid, status: res.status, isSecret, reason: res.reason };
  }
  if (kind === "https_url" || kind === "https_url_or_domain") {
    const urlRes = validateHttpsUrl(raw, name);
    return {
      name,
      requiredForCoreBoot,
      present: true,
      configured: urlRes.status === "VALID",
      status: urlRes.status === "VALID" ? "CONFIGURED" : urlRes.status === "MISSING" ? "CONFIGURATION_REQUIRED" : urlRes.status,
      isSecret,
      reason: urlRes.reason,
    };
  }
  if (kind === "host_name") {
    const hostRes = validateHostValue(raw, name);
    return {
      name,
      requiredForCoreBoot,
      present: true,
      configured: hostRes.status === "VALID",
      status: hostRes.status === "VALID" ? "CONFIGURED" : hostRes.status === "MISSING" ? "CONFIGURATION_REQUIRED" : hostRes.status,
      isSecret,
      reason: hostRes.reason,
    };
  }
  if (kind === "sql_host") {
    const hostRes = validateHostValue(raw, name, { allowUnixSocket: true, allowIpOrLocalhost: true });
    return {
      name,
      requiredForCoreBoot,
      present: true,
      configured: hostRes.status === "VALID",
      status: hostRes.status === "VALID" ? "CONFIGURED" : hostRes.status === "MISSING" ? "CONFIGURATION_REQUIRED" : hostRes.status,
      isSecret,
      reason: hostRes.reason,
    };
  }
  if (kind === "gcs_bucket") {
    if (!/^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/.test(raw)) {
      return {
        name,
        requiredForCoreBoot,
        present: true,
        configured: false,
        status: "INVALID_CONFIGURATION",
        isSecret: false,
        reason: `${name} must be a lowercase GCS bucket name (3-222 chars, a-z, 0-9, '.', '_', '-').`,
      };
    }
    return { name, requiredForCoreBoot, present: true, configured: true, status: "CONFIGURED", isSecret: false };
  }
  if (kind === "port_number") {
    const num = Number(raw);
    if (!Number.isInteger(num) || num < 1 || num > 65535) {
      return {
        name,
        requiredForCoreBoot,
        present: true,
        configured: false,
        status: "INVALID_CONFIGURATION",
        isSecret: false,
        reason: `${name} must be a TCP port between 1 and 65535.`,
      };
    }
    return { name, requiredForCoreBoot, present: true, configured: true, status: "CONFIGURED", isSecret: false };
  }
  if (kind === "boolean_flag") {
    const lower = raw.toLowerCase();
    if (lower !== "true" && lower !== "false") {
      return {
        name,
        requiredForCoreBoot,
        present: true,
        configured: false,
        status: "INVALID_CONFIGURATION",
        isSecret: false,
        reason: `${name} should be 'true' or 'false'.`,
      };
    }
    return { name, requiredForCoreBoot, present: true, configured: true, status: "CONFIGURED", isSecret: false };
  }

  return {
    name,
    requiredForCoreBoot,
    present: true,
    configured: true,
    status: "CONFIGURED",
    isSecret,
  };
}

function summarizeProviderVars(
  vars: EvaluatedEnvVar[],
  opts?: { anyOfNames?: string[]; requiredNames?: string[] }
): {
  status: ConfigValidationState;
  configured: boolean;
  missingVars: string[];
  placeholderVars: string[];
  invalidVars: string[];
} {
  const placeholderVars = vars.filter((v) => v.status === "PLACEHOLDER_VALUE").map((v) => v.name);
  const invalidVars = vars.filter((v) => v.status === "INVALID_CONFIGURATION").map((v) => v.name);

  let effectiveVars = vars;
  if (opts?.requiredNames && opts.requiredNames.length > 0) {
    effectiveVars = vars.filter((v) => opts.requiredNames!.includes(v.name));
  }

  const missingVars = effectiveVars
    .filter((v) => v.status === "CONFIGURATION_REQUIRED")
    .map((v) => v.name);

  if (opts?.anyOfNames && opts.anyOfNames.length > 0) {
    const anyVars = vars.filter((v) => opts.anyOfNames!.includes(v.name));
    const anyConfigured = anyVars.some((v) => v.configured);
    const anyPlaceholder = anyVars.filter((v) => v.status === "PLACEHOLDER_VALUE").map((v) => v.name);
    const anyInvalid = anyVars.filter((v) => v.status === "INVALID_CONFIGURATION").map((v) => v.name);
    if (anyConfigured) {
      return {
        status: anyInvalid.length > 0 ? "INVALID_CONFIGURATION" : anyPlaceholder.length > 0 ? "PLACEHOLDER_VALUE" : "CONFIGURED",
        configured: true,
        missingVars: [],
        placeholderVars,
        invalidVars,
      };
    }
    return {
      status:
        anyInvalid.length > 0
          ? "INVALID_CONFIGURATION"
          : anyPlaceholder.length > 0
          ? "PLACEHOLDER_VALUE"
          : "CONFIGURATION_REQUIRED",
      configured: false,
      missingVars: opts.anyOfNames,
      placeholderVars,
      invalidVars,
    };
  }

  if (invalidVars.length > 0) {
    return { status: "INVALID_CONFIGURATION", configured: false, missingVars, placeholderVars, invalidVars };
  }
  if (placeholderVars.length > 0) {
    return { status: "PLACEHOLDER_VALUE", configured: false, missingVars, placeholderVars, invalidVars };
  }
  if (missingVars.length > 0) {
    return { status: "CONFIGURATION_REQUIRED", configured: false, missingVars, placeholderVars, invalidVars };
  }

  return { status: "CONFIGURED", configured: true, missingVars: [], placeholderVars: [], invalidVars: [] };
}

export function getGoogleCloudRuntimeConfig(env: NodeJS.ProcessEnv = process.env): {
  cloudSqlInstanceConnectionName: string | null;
  cloudSqlRegion: string;
  projectId: string;
  gcsBucketName: string | null;
} {
  const instanceRaw = evaluateEnvVariable("CLOUD_SQL_INSTANCE_NAME", "non_empty_identifier", { env, isSecret: false });
  const regionRaw = evaluateEnvVariable("CLOUD_SQL_REGION", "non_empty_identifier", { env, isSecret: false });
  const projectPrimary = evaluateEnvVariable("GOOGLE_CLOUD_PROJECT", "non_empty_identifier", { env, isSecret: false });
  const projectSecondary = evaluateEnvVariable("GCLOUD_PROJECT", "non_empty_identifier", { env, isSecret: false });
  const bucketEval = evaluateEnvVariable("GCS_BUCKET_NAME", "gcs_bucket", { env, isSecret: false });

  const cleanInstance = instanceRaw.configured ? readEnvVal(env, "CLOUD_SQL_INSTANCE_NAME") : null;
  const cleanRegion = regionRaw.configured ? readEnvVal(env, "CLOUD_SQL_REGION") : "asia-southeast1";
  const cleanProject = projectPrimary.configured
    ? readEnvVal(env, "GOOGLE_CLOUD_PROJECT")
    : projectSecondary.configured
    ? readEnvVal(env, "GCLOUD_PROJECT")
    : "Not configured";
  const cleanBucket = bucketEval.configured ? readEnvVal(env, "GCS_BUCKET_NAME") : null;

  return {
    cloudSqlInstanceConnectionName: cleanInstance,
    cloudSqlRegion: cleanRegion,
    projectId: cleanProject,
    gcsBucketName: cleanBucket,
  };
}

export function getAllProviderConfigurations(env: NodeJS.ProcessEnv = process.env): {
  generatedAt: string;
  startupBlockingRequired: boolean;
  summary: {
    totalProviders: number;
    configuredCount: number;
    configurationRequiredCount: number;
    placeholderValueCount: number;
    invalidConfigurationCount: number;
  };
  providers: ProviderConfigAudit[];
} {
  const geminiKey = evaluateEnvVariable("GEMINI_API_KEY", "api_key_gemini", { env });
  const openaiKey = evaluateEnvVariable("OPENAI_API_KEY", "api_key_openai", { env });
  const openaiModel = evaluateEnvVariable("OPENAI_MODEL", "model_id", { env, isSecret: false });
  const anthropicKey = evaluateEnvVariable("ANTHROPIC_API_KEY", "api_key_anthropic", { env });
  const anthropicModel = evaluateEnvVariable("ANTHROPIC_MODEL", "model_id", { env, isSecret: false });
  const deepseekKey = evaluateEnvVariable("DEEPSEEK_API_KEY", "api_key_deepseek", { env });
  const deepseekModel = evaluateEnvVariable("DEEPSEEK_MODEL", "model_id", { env, isSecret: false });
  const deepseekUrl = evaluateEnvVariable("DEEPSEEK_BASE_URL", "https_url", { env, isSecret: false });

  const ytKey = evaluateEnvVariable("YOUTUBE_DATA_API_KEY", "api_key_google", { env });
  const mapsClientKey = evaluateEnvVariable("VITE_GOOGLE_MAPS_API_KEY", "api_key_google", { env, isSecret: false, minLength: 16 });
  const mapsServerKey = evaluateEnvVariable("GOOGLE_MAPS_API_KEY", "api_key_google", { env, minLength: 16 });
  const psiExplicit = evaluateEnvVariable("GOOGLE_PAGESPEED_API_KEY", "api_key_google", { env, minLength: 16 });
  const googleGenericKey = evaluateEnvVariable("GOOGLE_API_KEY", "api_key_google", { env, minLength: 16 });
  const gcsBucket = evaluateEnvVariable("GCS_BUCKET_NAME", "gcs_bucket", { env, isSecret: false });
  const gcsToken = evaluateEnvVariable("GCS_ACCESS_TOKEN", "secret_token", { env, minLength: 16 });
  const gcpProject = evaluateEnvVariable("GOOGLE_CLOUD_PROJECT", "non_empty_identifier", { env, isSecret: false });

  const railKey = evaluateEnvVariable("INDIAN_RAILWAYS_API_KEY", "api_key_generic", { env, minLength: 8 });
  const railHost = evaluateEnvVariable("INDIAN_RAILWAYS_API_HOST", "host_name", { env, isSecret: false });
  const railLiveUrl = evaluateEnvVariable("INDIAN_RAILWAYS_LIVE_URL", "https_url", { env, isSecret: false });
  const railPnrUrl = evaluateEnvVariable("INDIAN_RAILWAYS_PNR_URL", "https_url", { env, isSecret: false });

  const sqlHost = evaluateEnvVariable("SQL_HOST", "sql_host", { env, isSecret: false });
  const sqlUser = evaluateEnvVariable("SQL_USER", "non_empty_identifier", { env, isSecret: false });
  const sqlPass = evaluateEnvVariable("SQL_PASSWORD", "secret_token", { env, minLength: 1 });
  const sqlDb = evaluateEnvVariable("SQL_DB_NAME", "non_empty_identifier", { env, isSecret: false });
  const cloudSqlInstance = evaluateEnvVariable("CLOUD_SQL_INSTANCE_NAME", "non_empty_identifier", { env, isSecret: false });
  const cloudSqlRegion = evaluateEnvVariable("CLOUD_SQL_REGION", "non_empty_identifier", { env, isSecret: false });

  const jobSecret = evaluateEnvVariable("INTERNAL_JOB_SECRET", "secret_token", { env, minLength: 8 });
  const portVar = evaluateEnvVariable("PORT", "port_number", { env, isSecret: false });

  const firebasePresent = fs.existsSync(path.resolve(process.cwd(), "firebase-applet-config.json"));

  const geminiSum = summarizeProviderVars([geminiKey], { requiredNames: ["GEMINI_API_KEY"] });
  const openaiSum = summarizeProviderVars([openaiKey, openaiModel], { requiredNames: ["OPENAI_API_KEY"] });
  const anthropicSum = summarizeProviderVars([anthropicKey, anthropicModel], { requiredNames: ["ANTHROPIC_API_KEY"] });
  const deepseekVarsToCheck = deepseekUrl.present ? [deepseekKey, deepseekUrl, deepseekModel] : [deepseekKey, deepseekModel];
  const deepseekReq = deepseekUrl.present ? ["DEEPSEEK_API_KEY", "DEEPSEEK_BASE_URL"] : ["DEEPSEEK_API_KEY"];
  const deepseekSum = summarizeProviderVars(deepseekVarsToCheck, { requiredNames: deepseekReq });

  // Indian Railways partner API requires key + at least one valid HTTPS endpoint (live or pnr), and rejects bad host/url
  const railAllVars = [railKey, railHost, railLiveUrl, railPnrUrl];
  const railPlaceholders = railAllVars.filter((v) => v.status === "PLACEHOLDER_VALUE").map((v) => v.name);
  const railInvalids = railAllVars.filter((v) => v.status === "INVALID_CONFIGURATION").map((v) => v.name);
  const railHasValidEndpoint = railLiveUrl.configured || railPnrUrl.configured;
  const railMissing: string[] = [];
  if (railKey.status === "CONFIGURATION_REQUIRED") railMissing.push("INDIAN_RAILWAYS_API_KEY");
  if (railLiveUrl.status === "CONFIGURATION_REQUIRED" && railPnrUrl.status === "CONFIGURATION_REQUIRED") {
    railMissing.push("INDIAN_RAILWAYS_LIVE_URL", "INDIAN_RAILWAYS_PNR_URL");
  }
  const railHostConflict = railHost.status === "INVALID_CONFIGURATION";
  const railStatus: ConfigValidationState =
    railInvalids.length > 0 || railHostConflict
      ? "INVALID_CONFIGURATION"
      : railPlaceholders.length > 0
      ? "PLACEHOLDER_VALUE"
      : railKey.configured && railHasValidEndpoint
      ? "CONFIGURED"
      : railMissing.length > 0
      ? "CONFIGURATION_REQUIRED"
      : "INVALID_CONFIGURATION";

  const pgVars = [sqlHost, sqlUser, sqlPass, sqlDb, cloudSqlInstance, cloudSqlRegion];
  const pgSum = summarizeProviderVars(pgVars, { requiredNames: ["SQL_HOST", "SQL_USER", "SQL_DB_NAME"] });
  const psiSum = summarizeProviderVars([psiExplicit, googleGenericKey], {
    anyOfNames: ["GOOGLE_PAGESPEED_API_KEY", "GOOGLE_API_KEY"],
  });
  const ytSum = summarizeProviderVars([ytKey], { requiredNames: ["YOUTUBE_DATA_API_KEY"] });
  const mapsClientSum = summarizeProviderVars([mapsClientKey], { requiredNames: ["VITE_GOOGLE_MAPS_API_KEY"] });
  const mapsServerSum = summarizeProviderVars([mapsServerKey], { requiredNames: ["GOOGLE_MAPS_API_KEY"] });
  const gcsSum = summarizeProviderVars([gcsBucket, gcsToken, gcpProject], {
    requiredNames: ["GCS_BUCKET_NAME"],
  });
  const schedulerSum = summarizeProviderVars([jobSecret, portVar], {
    requiredNames: ["INTERNAL_JOB_SECRET"],
  });

  const providers: ProviderConfigAudit[] = [
    {
      providerId: "google_gemini",
      name: "Google Gemini AI & Search Grounding",
      category: "ai",
      requiredForCoreBoot: false,
      configured: geminiSum.configured,
      status: geminiSum.status,
      variables: [geminiKey],
      missingVars: geminiSum.missingVars,
      placeholderVars: geminiSum.placeholderVars,
      invalidVars: geminiSum.invalidVars,
      guidance: geminiSum.configured
        ? "GEMINI_API_KEY configured cleanly on server."
        : "Set a real GEMINI_API_KEY on the server to enable Gemini chat, search grounding, TTS, image & video.",
    },
    {
      providerId: "openai",
      name: "OpenAI (Astra GPT Provider)",
      category: "ai",
      requiredForCoreBoot: false,
      configured: openaiSum.configured,
      status: openaiSum.status,
      variables: [openaiKey, openaiModel],
      missingVars: openaiSum.missingVars,
      placeholderVars: openaiSum.placeholderVars,
      invalidVars: openaiSum.invalidVars,
      guidance: openaiSum.configured
        ? "OPENAI_API_KEY configured."
        : "Optional: Set OPENAI_API_KEY (sk-...) for direct OpenAI API routing.",
    },
    {
      providerId: "anthropic",
      name: "Anthropic (Claude Provider)",
      category: "ai",
      requiredForCoreBoot: false,
      configured: anthropicSum.configured,
      status: anthropicSum.status,
      variables: [anthropicKey, anthropicModel],
      missingVars: anthropicSum.missingVars,
      placeholderVars: anthropicSum.placeholderVars,
      invalidVars: anthropicSum.invalidVars,
      guidance: anthropicSum.configured
        ? "ANTHROPIC_API_KEY configured."
        : "Optional: Set ANTHROPIC_API_KEY (sk-ant-...) for direct Claude API routing.",
    },
    {
      providerId: "deepseek",
      name: "DeepSeek AI (Chat & Reasoner)",
      category: "ai",
      requiredForCoreBoot: false,
      configured: deepseekSum.configured,
      status: deepseekSum.status,
      variables: deepseekVarsToCheck,
      missingVars: deepseekSum.missingVars,
      placeholderVars: deepseekSum.placeholderVars,
      invalidVars: deepseekSum.invalidVars,
      guidance: deepseekSum.configured
        ? "DEEPSEEK_API_KEY configured."
        : "Optional: Set DEEPSEEK_API_KEY (sk-...) and valid HTTPS DEEPSEEK_BASE_URL if customized.",
    },
    {
      providerId: "indian_railways_partner",
      name: "Indian Railways Partner Live NTES & PNR API",
      category: "transit",
      requiredForCoreBoot: false,
      configured: railStatus === "CONFIGURED",
      status: railStatus,
      variables: railAllVars,
      missingVars: railMissing,
      placeholderVars: railPlaceholders,
      invalidVars: railInvalids,
      guidance:
        railStatus === "CONFIGURED"
          ? "Partner Indian Railways API credentials & HTTPS endpoint configured."
          : "Optional: Set valid INDIAN_RAILWAYS_API_KEY + HTTPS endpoints (INDIAN_RAILWAYS_LIVE_URL / INDIAN_RAILWAYS_PNR_URL). Timetable corridor remains active without live PNR.",
    },
    {
      providerId: "google_maps_client",
      name: "Google Maps JavaScript SDK (Client)",
      category: "google",
      requiredForCoreBoot: false,
      configured: mapsClientSum.configured,
      status: mapsClientSum.status,
      variables: [mapsClientKey],
      missingVars: mapsClientSum.missingVars,
      placeholderVars: mapsClientSum.placeholderVars,
      invalidVars: mapsClientSum.invalidVars,
      guidance: mapsClientSum.configured
        ? "VITE_GOOGLE_MAPS_API_KEY configured."
        : "Optional: Set VITE_GOOGLE_MAPS_API_KEY for interactive Google Maps JS view (OSRM & Earth feeds remain active).",
    },
    {
      providerId: "google_maps_routes",
      name: "Google Maps Routes v2 API (Server)",
      category: "google",
      requiredForCoreBoot: false,
      configured: mapsServerSum.configured,
      status: mapsServerSum.status,
      variables: [mapsServerKey],
      missingVars: mapsServerSum.missingVars,
      placeholderVars: mapsServerSum.placeholderVars,
      invalidVars: mapsServerSum.invalidVars,
      guidance: mapsServerSum.configured
        ? "GOOGLE_MAPS_API_KEY configured for Google Routes API v2."
        : "Optional: Set GOOGLE_MAPS_API_KEY to upgrade route planning to Google Routes API v2 (public OSRM routing works without a key).",
    },
    {
      providerId: "youtube_data_v3",
      name: "YouTube Data API v3",
      category: "google",
      requiredForCoreBoot: false,
      configured: ytSum.configured,
      status: ytSum.status,
      variables: [ytKey],
      missingVars: ytSum.missingVars,
      placeholderVars: ytSum.placeholderVars,
      invalidVars: ytSum.invalidVars,
      guidance: ytSum.configured
        ? "YOUTUBE_DATA_API_KEY configured."
        : "Optional: Set YOUTUBE_DATA_API_KEY for Data API v3 statistics & search (public YouTube oEmbed remains active).",
    },
    {
      providerId: "google_pagespeed",
      name: "Google PageSpeed Insights API",
      category: "google",
      requiredForCoreBoot: false,
      configured: psiSum.configured,
      status: psiSum.status,
      variables: [psiExplicit, googleGenericKey],
      missingVars: psiSum.missingVars,
      placeholderVars: psiSum.placeholderVars,
      invalidVars: psiSum.invalidVars,
      guidance: psiSum.configured
        ? "PageSpeed API key configured."
        : "Optional: Set GOOGLE_PAGESPEED_API_KEY (or GOOGLE_API_KEY) for higher PageSpeed quota.",
    },
    {
      providerId: "google_cloud_storage",
      name: "Google Cloud Storage (GCS)",
      category: "google",
      requiredForCoreBoot: false,
      configured: gcsSum.configured,
      status: gcsSum.status,
      variables: [gcsBucket, gcsToken, gcpProject],
      missingVars: gcsSum.missingVars,
      placeholderVars: gcsSum.placeholderVars,
      invalidVars: gcsSum.invalidVars,
      guidance: gcsSum.configured
        ? "GCS default bucket configured."
        : "Optional: Set valid lowercase GCS_BUCKET_NAME (and optional GCS_ACCESS_TOKEN for private buckets).",
    },
    {
      providerId: "postgresql_cloud_sql",
      name: "PostgreSQL / Cloud SQL Persistence",
      category: "database",
      requiredForCoreBoot: false,
      configured: pgSum.configured,
      status: pgSum.status,
      variables: pgVars,
      missingVars: pgSum.missingVars,
      placeholderVars: pgSum.placeholderVars,
      invalidVars: pgSum.invalidVars,
      guidance: pgSum.configured
        ? "PostgreSQL connection settings configured."
        : "Optional: Set SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME (falls back safely to atomic local JSON + Firestore).",
    },
    {
      providerId: "firebase_auth_firestore",
      name: "Firebase Auth & Firestore Client Config",
      category: "google",
      requiredForCoreBoot: false,
      configured: firebasePresent,
      status: firebasePresent ? "CONFIGURED" : "CONFIGURATION_REQUIRED",
      variables: [],
      missingVars: firebasePresent ? [] : ["firebase-applet-config.json"],
      placeholderVars: [],
      invalidVars: [],
      guidance: firebasePresent
        ? "firebase-applet-config.json present for browser Firebase Auth & Firestore."
        : "Missing firebase-applet-config.json.",
    },
    {
      providerId: "scheduler_maintenance",
      name: "Cloud Scheduler & Server Runtime",
      category: "runtime",
      requiredForCoreBoot: false,
      configured: schedulerSum.configured,
      status: schedulerSum.status,
      variables: [jobSecret, portVar],
      missingVars: schedulerSum.missingVars,
      placeholderVars: schedulerSum.placeholderVars,
      invalidVars: schedulerSum.invalidVars,
      guidance: schedulerSum.configured
        ? "INTERNAL_JOB_SECRET configured for automated Cloud Scheduler maintenance."
        : "Optional: Set INTERNAL_JOB_SECRET to authenticate external POST /api/jobs/maintenance triggers.",
    },
  ];

  return {
    generatedAt: new Date().toISOString(),
    startupBlockingRequired: false,
    summary: {
      totalProviders: providers.length,
      configuredCount: providers.filter((p) => p.status === "CONFIGURED").length,
      configurationRequiredCount: providers.filter((p) => p.status === "CONFIGURATION_REQUIRED").length,
      placeholderValueCount: providers.filter((p) => p.status === "PLACEHOLDER_VALUE").length,
      invalidConfigurationCount: providers.filter((p) => p.status === "INVALID_CONFIGURATION").length,
    },
    providers,
  };
}

export { isConfiguredNonPlaceholder };
