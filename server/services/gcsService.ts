// ============================================================================
// SARVAGYA AI — GOOGLE CLOUD STORAGE (GCS) REAL-TIME INSPECTOR SERVICE
// Uses official GCS JSON API v1 (`https://storage.googleapis.com/storage/v1/...`)
// Strict bucket name validation, server/OAuth/Cloud Run metadata auth, zero mocks.
// ============================================================================

import { apiUsageMetrics } from "./apiUsageMetrics.ts";
import {
  detectPlaceholderValue,
  isConfiguredNonPlaceholder,
  validateApiKeyValue,
} from "../../src/lib/envConfigUtils.ts";

export interface GcsObjectSummary {
  name: string;
  sizeBytes: number;
  contentType: string;
  updated: string | null;
  etag: string | null;
  storageClass: string | null;
  selfLink: string | null;
}

export interface GcsListObjectsResult {
  success: boolean;
  bucket: string;
  prefix: string;
  objects: GcsObjectSummary[];
  prefixes: string[];
  nextPageToken: string | null;
  authMode: "bearer_token" | "server_token" | "cloud_run_metadata" | "public_anonymous";
  timestamp: string;
}

const GCS_BUCKET_REGEX = /^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/;

export function isPlaceholderBucketToken(rawBucket: string): boolean {
  const val = String(rawBucket || "").trim();
  if (!val) return false;
  if (detectPlaceholderValue(val, "GCS_BUCKET_NAME").isPlaceholder) {
    return true;
  }
  const upper = val.toUpperCase();
  return (
    upper.includes("YOUR_BUCKET") ||
    upper.includes("=YOUR_") ||
    upper.includes("EXAMPLE_BUCKET") ||
    upper === "MY_BUCKET" ||
    upper.startsWith("GCS_BUCKET_NAME=")
  );
}

export function validateGcsBucketName(rawBucket: string): {
  valid: boolean;
  status?: "CONFIGURATION_REQUIRED" | "PLACEHOLDER_VALUE" | "INVALID_CONFIGURATION" | "CONFIGURED";
  bucket?: string;
  error?: string;
} {
  const bucket = String(rawBucket || "")
    .trim()
    .replace(/^gs:\/\//i, "")
    .split("/")[0]
    .trim();

  if (!bucket) {
    return { valid: false, status: "CONFIGURATION_REQUIRED", error: "GCS bucket name is required." };
  }
  if (isPlaceholderBucketToken(bucket)) {
    return {
      valid: false,
      status: "PLACEHOLDER_VALUE",
      error: "GCS bucket name is set to a placeholder value instead of a real bucket name.",
    };
  }
  if (bucket.includes("..") || bucket.includes("\\") || bucket.includes("://")) {
    return { valid: false, status: "INVALID_CONFIGURATION", error: "Invalid GCS bucket name format." };
  }
  if (!GCS_BUCKET_REGEX.test(bucket)) {
    return {
      valid: false,
      status: "INVALID_CONFIGURATION",
      error:
        "Bucket name must be 3-63 lowercase letters, digits, hyphens, underscores, or dots.",
    };
  }
  return { valid: true, bucket };
}

async function fetchMetadataServerToken(): Promise<string | null> {
  try {
    const res = await fetch(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
      {
        headers: { "Metadata-Flavor": "Google" },
        signal: AbortSignal.timeout(600),
      }
    );
    if (!res.ok) return null;
    const data: any = await res.json().catch(() => null);
    return typeof data?.access_token === "string" && data.access_token.trim()
      ? data.access_token.trim()
      : null;
  } catch {
    return null;
  }
}

export async function resolveGcsAccessToken(explicitBearer?: string): Promise<{
  token: string | null;
  authMode: "bearer_token" | "server_token" | "cloud_run_metadata" | "public_anonymous";
}> {
  const cleanBearer = String(explicitBearer || "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  if (cleanBearer && isConfiguredNonPlaceholder(cleanBearer, "GCS_ACCESS_TOKEN")) {
    return { token: cleanBearer, authMode: "bearer_token" };
  }
  const serverToken = (process.env.GCS_ACCESS_TOKEN || "").trim();
  const serverTokenCheck = validateApiKeyValue(serverToken, {
    envVarName: "GCS_ACCESS_TOKEN",
    provider: "generic",
    minLength: 16,
  });
  if (serverTokenCheck.valid) {
    return { token: serverToken, authMode: "server_token" };
  }
  const metaToken = await fetchMetadataServerToken();
  if (metaToken) {
    return { token: metaToken, authMode: "cloud_run_metadata" };
  }
  return { token: null, authMode: "public_anonymous" };
}

export function getGcsConfigurationStatus() {
  const rawDefaultBucket = (process.env.GCS_BUCKET_NAME || "").trim();
  const bucketValidation = validateGcsBucketName(rawDefaultBucket);
  const rawServerToken = (process.env.GCS_ACCESS_TOKEN || "").trim();
  const tokenValidation = validateApiKeyValue(rawServerToken, {
    envVarName: "GCS_ACCESS_TOKEN",
    provider: "generic",
    minLength: 16,
  });
  const rawProject = (process.env.GOOGLE_CLOUD_PROJECT || "").trim();
  const project = isConfiguredNonPlaceholder(rawProject, "GOOGLE_CLOUD_PROJECT") ? rawProject : null;

  return {
    configured: bucketValidation.valid,
    status: bucketValidation.status || (bucketValidation.valid ? "CONFIGURED" : "CONFIGURATION_REQUIRED"),
    defaultBucket: bucketValidation.valid ? bucketValidation.bucket || null : null,
    hasServerToken: tokenValidation.valid,
    tokenStatus: tokenValidation.status,
    project,
    apiEndpoint: "https://storage.googleapis.com/storage/v1",
  };
}

export async function listGcsBucketObjects(params: {
  bucket?: string;
  prefix?: string;
  maxResults?: number;
  pageToken?: string;
  bearerToken?: string;
}): Promise<GcsListObjectsResult> {
  const started = Date.now();
  const rawBucket = params.bucket?.trim() || (process.env.GCS_BUCKET_NAME || "").trim();
  const validation = validateGcsBucketName(rawBucket);
  if (!validation.valid || !validation.bucket) {
    throw Object.assign(new Error(validation.error || "Invalid GCS bucket name."), {
      httpStatus: 400,
      code: "INVALID_GCS_BUCKET",
    });
  }

  const bucket = validation.bucket;
  const prefix = String(params.prefix || "").trim();
  const maxResults = Math.max(1, Math.min(Number(params.maxResults) || 25, 100));
  const { token, authMode } = await resolveGcsAccessToken(params.bearerToken);

  const url = new URL(
    `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o`
  );
  url.searchParams.set("maxResults", String(maxResults));
  if (prefix) url.searchParams.set("prefix", prefix);
  if (params.pageToken) url.searchParams.set("pageToken", String(params.pageToken));

  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "SARVAGYA-AI-GCS/1.0",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: globalThis.Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(8000),
    });
  } catch (err: any) {
    apiUsageMetrics.recordCall({
      serviceId: "google_cloud_storage",
      ok: false,
      latencyMs: Date.now() - started,
      error: err?.message || "GCS network request failed",
    });
    throw Object.assign(new Error(err?.message || "Could not reach Google Cloud Storage JSON API."), {
      httpStatus: 502,
      code: "GCS_NETWORK_ERROR",
    });
  }

  const latencyMs = Date.now() - started;
  const payload: any = await res.json().catch(() => ({}));

  if (!res.ok) {
    const upstreamMsg =
      payload?.error?.message || `Google Cloud Storage API returned HTTP ${res.status}`;
    apiUsageMetrics.recordCall({
      serviceId: "google_cloud_storage",
      ok: false,
      latencyMs,
      statusCode: res.status,
      error: upstreamMsg,
    });
    const code =
      res.status === 401 || res.status === 403
        ? "GCS_AUTH_REQUIRED"
        : res.status === 404
        ? "GCS_BUCKET_NOT_FOUND"
        : "GCS_API_ERROR";
    throw Object.assign(new Error(upstreamMsg), {
      httpStatus: res.status,
      code,
    });
  }

  apiUsageMetrics.recordCall({
    serviceId: "google_cloud_storage",
    ok: true,
    latencyMs,
  });

  const items: any[] = Array.isArray(payload?.items) ? payload.items : [];
  const prefixes: string[] = Array.isArray(payload?.prefixes)
    ? payload.prefixes.map((p: any) => String(p))
    : [];

  return {
    success: true,
    bucket,
    prefix,
    objects: items.map((item) => ({
      name: String(item?.name || ""),
      sizeBytes: Number(item?.size || 0),
      contentType: String(item?.contentType || "application/octet-stream"),
      updated: item?.updated ? String(item.updated) : null,
      etag: item?.etag ? String(item.etag) : null,
      storageClass: item?.storageClass ? String(item.storageClass) : null,
      selfLink: item?.mediaLink ? String(item.mediaLink) : item?.selfLink ? String(item.selfLink) : null,
    })),
    prefixes,
    nextPageToken: payload?.nextPageToken ? String(payload.nextPageToken) : null,
    authMode,
    timestamp: new Date().toISOString(),
  };
}

export async function probeGcsLiveConnectivity(): Promise<{
  state:
    | "CONNECTED"
    | "CONFIGURATION_REQUIRED"
    | "PLACEHOLDER_VALUE"
    | "INVALID_CONFIGURATION"
    | "AUTHENTICATION_FAILED"
    | "CONNECTION_ERROR";
  verifiedLive: boolean;
  latencyMs: number | null;
  detail: string;
  lastError: string | null;
}> {
  const statusInfo = getGcsConfigurationStatus();
  if (!statusInfo.configured || !statusInfo.defaultBucket) {
    const state =
      statusInfo.status === "PLACEHOLDER_VALUE"
        ? "PLACEHOLDER_VALUE"
        : statusInfo.status === "INVALID_CONFIGURATION"
        ? "INVALID_CONFIGURATION"
        : "CONFIGURATION_REQUIRED";
    return {
      state,
      verifiedLive: false,
      latencyMs: null,
      detail:
        state === "PLACEHOLDER_VALUE"
          ? "GCS_BUCKET_NAME contains a placeholder value. Replace it with a real bucket name."
          : state === "INVALID_CONFIGURATION"
          ? "GCS_BUCKET_NAME format is invalid. Public buckets can still be queried on demand."
          : "GCS_BUCKET_NAME is not set to a real bucket name on server. Public buckets can still be queried on demand via /api/google/storage/objects.",
      lastError: null,
    };
  }

  const defaultBucket = statusInfo.defaultBucket;
  const started = Date.now();
  try {
    const res = await listGcsBucketObjects({ bucket: defaultBucket, maxResults: 1 });
    return {
      state: "CONNECTED",
      verifiedLive: true,
      latencyMs: Date.now() - started,
      detail: `Verified live Cloud Storage access to bucket "${res.bucket}" (${res.authMode}).`,
      lastError: null,
    };
  } catch (err: any) {
    const status = Number(err?.httpStatus || 502);
    const isAuth = status === 401 || status === 403;
    return {
      state: isAuth ? "AUTHENTICATION_FAILED" : "CONNECTION_ERROR",
      verifiedLive: false,
      latencyMs: Date.now() - started,
      detail: isAuth
        ? `GCS authentication required for "${defaultBucket}"`
        : `GCS bucket "${defaultBucket}" unreachable`,
      lastError: err?.message || "GCS probe failed",
    };
  }
}
