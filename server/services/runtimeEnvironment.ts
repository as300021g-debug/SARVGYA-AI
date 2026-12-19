// ============================================================================
// SARVAGYA AI — RUNTIME ENVIRONMENT & DURABILITY POLICY
// Separates AI Studio preview/dev containers from true multi-instance Cloud Run
// production so preview remains healthy while Cloud Run enforces durable DBs.
// ============================================================================

export function isPreviewOrDevEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  const nodeEnv = String(env.NODE_ENV || "").trim().toLowerCase();
  const kService = String(env.K_SERVICE || "").trim();
  if (kService.startsWith("ais-dev-")) {
    return true;
  }
  return nodeEnv !== "production";
}

export function shouldRequireDurablePersistence(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.ENFORCE_DURABLE_IN_DEV === "true") {
    return true;
  }
  if (env.REQUIRE_DURABLE_PERSISTENCE !== "true") {
    return false;
  }
  return !isPreviewOrDevEnvironment(env);
}

export function getLocalFallbackModeLabel(
  env: NodeJS.ProcessEnv = process.env
): "local_ephemeral_fallback" | "local_persistent_fallback" {
  return isPreviewOrDevEnvironment(env) ? "local_persistent_fallback" : "local_ephemeral_fallback";
}
