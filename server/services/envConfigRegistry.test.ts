import test from "node:test";
import assert from "node:assert/strict";
import { getAllProviderConfigurations, getGoogleCloudRuntimeConfig } from "./envConfigRegistry.ts";

test("getAllProviderConfigurations allows non-blocking startup when optional env vars are missing", () => {
  const audit = getAllProviderConfigurations({});
  assert.equal(audit.startupBlockingRequired, false);
  assert.equal(audit.summary.totalProviders, 13);
  assert.equal(audit.summary.placeholderValueCount, 0);
  assert.equal(audit.summary.invalidConfigurationCount, 0);
  assert.ok(audit.providers.every((p) => p.requiredForCoreBoot === false));
});

test("getAllProviderConfigurations flags same-name placeholders and invalid URLs accurately", () => {
  const audit = getAllProviderConfigurations({
    GEMINI_API_KEY: "GEMINI_API_KEY",
    INDIAN_RAILWAYS_API_KEY: "INDIAN_RAILWAYS_API_KEY",
    INDIAN_RAILWAYS_API_HOST: "INDIAN_RAILWAYS_API_HOST",
    INDIAN_RAILWAYS_LIVE_URL: "INDIAN_RAILWAYS_LIVE_URL",
    INDIAN_RAILWAYS_PNR_URL: "INDIAN_RAILWAYS_PNR_URL",
    SQL_HOST: "SQL_HOST",
    SQL_USER: "postgres",
    SQL_DB_NAME: "sarvagya",
    DEEPSEEK_API_KEY: "sk-valid-deepseek-key-1234567890",
    DEEPSEEK_BASE_URL: "http://insecure-deepseek.example.net/v1",
  });

  const byId = Object.fromEntries(audit.providers.map((p) => [p.providerId, p]));

  assert.equal(byId.google_gemini.status, "PLACEHOLDER_VALUE");
  assert.equal(byId.google_gemini.configured, false);
  assert.deepEqual(byId.google_gemini.placeholderVars, ["GEMINI_API_KEY"]);

  assert.equal(byId.indian_railways_partner.status, "PLACEHOLDER_VALUE");
  assert.equal(byId.indian_railways_partner.configured, false);
  assert.deepEqual(byId.indian_railways_partner.placeholderVars, [
    "INDIAN_RAILWAYS_API_KEY",
    "INDIAN_RAILWAYS_API_HOST",
    "INDIAN_RAILWAYS_LIVE_URL",
    "INDIAN_RAILWAYS_PNR_URL",
  ]);

  assert.equal(byId.postgresql_cloud_sql.status, "PLACEHOLDER_VALUE");
  assert.equal(byId.postgresql_cloud_sql.configured, false);
  assert.deepEqual(byId.postgresql_cloud_sql.placeholderVars, ["SQL_HOST"]);

  assert.equal(byId.deepseek.status, "INVALID_CONFIGURATION");
  assert.equal(byId.deepseek.configured, false);
  assert.deepEqual(byId.deepseek.invalidVars, ["DEEPSEEK_BASE_URL"]);
});

test("getAllProviderConfigurations and getGoogleCloudRuntimeConfig never leak secrets in serialized output", () => {
  const secretGemini = "AIzaSySuperSecretGeminiKeyDoNotLeak999";
  const secretOpenAi = "sk-proj-SuperSecretOpenAIKeyDoNotLeak888";
  const secretRail = "super-secret-rail-partner-token-777";
  const secretJob = "ultra-secret-cron-token-666";
  const secretSql = "postgres-secret-password-555";

  const fakeEnv: NodeJS.ProcessEnv = {
    GEMINI_API_KEY: secretGemini,
    OPENAI_API_KEY: secretOpenAi,
    INDIAN_RAILWAYS_API_KEY: secretRail,
    INDIAN_RAILWAYS_API_HOST: "irctc-partner.googleapis.com",
    INDIAN_RAILWAYS_LIVE_URL: "https://irctc-partner.googleapis.com/v1/live",
    INTERNAL_JOB_SECRET: secretJob,
    SQL_HOST: "10.0.0.5",
    SQL_USER: "sarvagya",
    SQL_PASSWORD: secretSql,
    SQL_DB_NAME: "sarvagya_db",
    CLOUD_SQL_INSTANCE_NAME: "CLOUD_SQL_INSTANCE_NAME",
    GOOGLE_CLOUD_PROJECT: "GOOGLE_CLOUD_PROJECT",
    GCS_BUCKET_NAME: "GCS_BUCKET_NAME",
  };

  const audit = getAllProviderConfigurations(fakeEnv);
  const gcpRuntime = getGoogleCloudRuntimeConfig(fakeEnv);

  const serialized = JSON.stringify({ audit, gcpRuntime });
  assert.equal(serialized.includes(secretGemini), false);
  assert.equal(serialized.includes(secretOpenAi), false);
  assert.equal(serialized.includes(secretRail), false);
  assert.equal(serialized.includes(secretJob), false);
  assert.equal(serialized.includes(secretSql), false);

  // Placeholder non-secret GCP metadata should also be rejected safely
  assert.equal(gcpRuntime.cloudSqlInstanceConnectionName, null);
  assert.equal(gcpRuntime.projectId, "Not configured");
  assert.equal(gcpRuntime.gcsBucketName, null);
});
