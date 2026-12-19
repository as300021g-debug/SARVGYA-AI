import test from "node:test";
import assert from "node:assert/strict";
import {
  detectPlaceholderValue,
  isConfiguredNonPlaceholder,
  validateHttpsUrl,
  validateHostValue,
  validateApiKeyValue,
  validateClientMapsKey,
} from "./envConfigUtils.ts";

test("detectPlaceholderValue rejects same-name echoes across all Indian Railways, SQL, and Gemini vars", () => {
  const sameNamePairs: Array<[string, string]> = [
    ["INDIAN_RAILWAYS_API_KEY", "INDIAN_RAILWAYS_API_KEY"],
    ["INDIAN_RAILWAYS_API_HOST", "INDIAN_RAILWAYS_API_HOST"],
    ["INDIAN_RAILWAYS_LIVE_URL", "INDIAN_RAILWAYS_LIVE_URL"],
    ["INDIAN_RAILWAYS_PNR_URL", "INDIAN_RAILWAYS_PNR_URL"],
    ["SQL_HOST", "SQL_HOST"],
    ["GEMINI_API_KEY", "GEMINI_API_KEY"],
    ["GEMINI_API_KEY", "${GEMINI_API_KEY}"],
    ["GEMINI_API_KEY", "<GEMINI_API_KEY>"],
  ];

  for (const [envName, val] of sameNamePairs) {
    const res = detectPlaceholderValue(val, envName);
    assert.equal(res.isPlaceholder, true, `Expected '${val}' for ${envName} to be detected as placeholder`);
    assert.equal(isConfiguredNonPlaceholder(val, envName), false);
  }
});

test("detectPlaceholderValue rejects common placeholder tokens while leaving empty strings distinct", () => {
  const placeholders = [
    "YOUR_API_KEY",
    "YOUR_SECRET",
    "PLACEHOLDER",
    "CHANGE_ME",
    "REPLACE_ME",
    "<YOUR_KEY>",
    "${API_KEY}",
    "xxxx_demo_key",
    "****",
    "ENTER_API_KEY",
    "INSERT_API_KEY",
    "TODO",
    "NONE",
  ];

  for (const sample of placeholders) {
    const res = detectPlaceholderValue(sample, "GENERIC_KEY");
    assert.equal(res.isPlaceholder, true, `Expected '${sample}' to be flagged as placeholder`);
  }

  assert.equal(detectPlaceholderValue("", "GENERIC_KEY").isPlaceholder, false);
  assert.equal(detectPlaceholderValue("   ", "GENERIC_KEY").isPlaceholder, false);
  assert.equal(isConfiguredNonPlaceholder("", "GENERIC_KEY"), false);
});

test("validateHttpsUrl rejects missing, placeholders, non-HTTPS, localhost/private SSRF, and accepts valid HTTPS", () => {
  assert.equal(validateHttpsUrl("", "INDIAN_RAILWAYS_LIVE_URL").status, "MISSING");
  assert.equal(
    validateHttpsUrl("INDIAN_RAILWAYS_LIVE_URL", "INDIAN_RAILWAYS_LIVE_URL").status,
    "PLACEHOLDER_VALUE"
  );
  assert.equal(
    validateHttpsUrl("https://example.com/v1/live", "INDIAN_RAILWAYS_LIVE_URL").status,
    "PLACEHOLDER_VALUE"
  );
  assert.equal(
    validateHttpsUrl("http://insecure.rail-api.com/v1", "INDIAN_RAILWAYS_LIVE_URL").status,
    "INVALID_CONFIGURATION"
  );
  assert.equal(
    validateHttpsUrl("https://localhost:8443/v1", "INDIAN_RAILWAYS_LIVE_URL").status,
    "INVALID_CONFIGURATION"
  );
  assert.equal(
    validateHttpsUrl("https://192.168.1.50/v1", "INDIAN_RAILWAYS_LIVE_URL").status,
    "INVALID_CONFIGURATION"
  );
  assert.equal(
    validateHttpsUrl("not-a-valid-url", "INDIAN_RAILWAYS_LIVE_URL").status,
    "INVALID_CONFIGURATION"
  );

  const valid = validateHttpsUrl("https://rail-partner.googleapis.com/v1/live", "INDIAN_RAILWAYS_LIVE_URL");
  assert.equal(valid.status, "VALID");
  assert.equal(valid.hostname, "rail-partner.googleapis.com");
});

test("validateHostValue rejects same-name host placeholders and malformed hostnames", () => {
  assert.equal(validateHostValue("", "INDIAN_RAILWAYS_API_HOST").status, "MISSING");
  assert.equal(
    validateHostValue("INDIAN_RAILWAYS_API_HOST", "INDIAN_RAILWAYS_API_HOST").status,
    "PLACEHOLDER_VALUE"
  );
  assert.equal(
    validateHostValue("https://irctc1.p.rapidapi.com", "INDIAN_RAILWAYS_API_HOST").status,
    "INVALID_CONFIGURATION"
  );
  assert.equal(
    validateHostValue("singlewordhost", "INDIAN_RAILWAYS_API_HOST").status,
    "INVALID_CONFIGURATION"
  );
  assert.equal(
    validateHostValue("irctc1.p.rapidapi.com", "INDIAN_RAILWAYS_API_HOST").status,
    "VALID"
  );
  assert.equal(
    validateHostValue("/cloudsql/proj:asia-southeast1:db", "SQL_HOST", { allowUnixSocket: true }).status,
    "VALID"
  );
});

test("validateApiKeyValue and validateClientMapsKey enforce provider rules cleanly", () => {
  assert.equal(
    validateApiKeyValue("GEMINI_API_KEY", { envVarName: "GEMINI_API_KEY", provider: "gemini" }).status,
    "PLACEHOLDER_VALUE"
  );
  assert.equal(
    validateApiKeyValue("short", { envVarName: "GEMINI_API_KEY", provider: "gemini" }).status,
    "INVALID_CONFIGURATION"
  );
  assert.equal(
    validateApiKeyValue("AIzaSyValidSampleKey1234567890", { envVarName: "GEMINI_API_KEY", provider: "gemini" }).status,
    "CONFIGURED"
  );
  assert.equal(validateClientMapsKey("VITE_GOOGLE_MAPS_API_KEY").status, "PLACEHOLDER_VALUE");
  assert.equal(validateClientMapsKey("YOUR_API_KEY").status, "PLACEHOLDER_VALUE");
  assert.equal(validateClientMapsKey("AIzaSyClientMapsValidKey1234").status, "CONFIGURED");
});
