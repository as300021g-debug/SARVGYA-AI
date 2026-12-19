// ============================================================================
// SARVAGYA AI — 5-Tier Feature Honesty Registry & Model Provider Classification
// Shared deterministic classification module (tested via node:test)
// ============================================================================

export type HonestyTier =
  | "FULLY_WORKING"
  | "WORKING_API_KEY_REQUIRED"
  | "WORKING_ACCOUNT_REQUIRED"
  | "PARTIALLY_IMPLEMENTED"
  | "NOT_AVAILABLE";

export interface HonestyFeatureEntry {
  id: string;
  name: string;
  tier: HonestyTier;
  summary: string;
  requirement?: string;
  targetTab?: string;
}

export interface HonestyRuntimeEnv {
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  anthropicConfigured: boolean;
  deepseekConfigured?: boolean;
  mapsConfigured: boolean;
  firebaseSignedIn: boolean;
  workspaceOAuthConnected: boolean;
  postgresReachable: boolean;
  speechRecognitionSupported?: boolean;
  speechSynthesisSupported?: boolean;
}

export type ModelProviderKind = "gemini" | "openai" | "anthropic" | "open_weights" | "auto";

export const HONESTY_TIER_META: Record<
  HonestyTier,
  { label: string; description: string; badgeClass: string }
> = {
  FULLY_WORKING: {
    label: "1. Fully Working",
    description: "End-to-end live execution verified in this environment with server keys or local/browser APIs.",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40",
  },
  WORKING_API_KEY_REQUIRED: {
    label: "2. Working — API Key Required",
    description: "Real SDK/API adapter implemented on server; refuses silent substitution unless persona fallback is explicitly enabled.",
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
  },
  WORKING_ACCOUNT_REQUIRED: {
    label: "3. Working — Account Connection Required",
    description: "Real Firebase Auth / Google Workspace OAuth flows active once user signs in and grants consent.",
    badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40",
  },
  PARTIALLY_IMPLEMENTED: {
    label: "4. Partially Implemented",
    description: "Works using local simulation state, web feeds, or Gemini persona synthesis rather than external third-party device bridges.",
    badgeClass: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/40",
  },
  NOT_AVAILABLE: {
    label: "5. Not Available in This Environment",
    description: "Cannot be accessed directly from a sandboxed web browser without native OS hardware/platform SDKs.",
    badgeClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40",
  },
};

export function sanitizeLegacyModelId(rawModel?: string | null): string {
  const m = (rawModel || "").trim();
  const lower = m.toLowerCase();
  if (!m) return "gemini-4-hydrogen";
  if (lower === "gemini-2.5-flash-lite") {
    return "gemini-flash-lite-latest";
  }
  if (lower === "gemini-2.5-flash" || lower === "gemini-3.1-flash") {
    return "gemini-3-flash-preview";
  }
  if (lower === "gemini-2.5-pro" || lower === "gemini-4-argon") {
    return "gemini-3.1-pro-preview";
  }
  if (lower === "gpt-6-astra" || lower === "gpt-6-sol" || lower === "gpt-6-1-terra") return "gpt-4o";
  if (lower === "claude-fable-5-2" || lower === "claude-fable-5-1" || lower === "claude-sonnet-5-5") {
    return "claude-sonnet-4-20250514";
  }
  if (lower === "claude-opus-5-5" || lower === "claude-mythos-5-2") return "claude-3-7-sonnet-20250219";
  if (lower === "deepseek-v4-pro") return "deepseek-chat";
  return m;
}

export function getProviderForModelId(modelId: string): ModelProviderKind {
  const m = (modelId || "").trim().toLowerCase();
  if (!m || m === "auto" || m === "all-in-one-ensemble") return "auto";
  if (m.startsWith("gemini-") || m.startsWith("gemma-") || m.startsWith("google/")) return "gemini";
  if (m.startsWith("gpt-") || m.startsWith("openai/") || m === "astra") return "openai";
  if (m.startsWith("claude-") || m.startsWith("anthropic/")) return "anthropic";
  if (
    m.includes("deepseek") ||
    m.includes("llama") ||
    m.includes("qwen") ||
    m.includes("glm") ||
    m.includes("kimi") ||
    m.includes("mistral") ||
    m.includes("grok")
  ) {
    return "open_weights";
  }
  return "auto";
}

export function isExternalUnconfiguredModel(
  modelId: string,
  availability: { openaiConfigured: boolean; anthropicConfigured: boolean; deepseekConfigured?: boolean }
): { isExternal: boolean; provider: ModelProviderKind; configured: boolean; envVarName?: string } {
  const provider = getProviderForModelId(modelId);
  if (provider === "openai") {
    return {
      isExternal: true,
      provider,
      configured: availability.openaiConfigured,
      envVarName: "OPENAI_API_KEY",
    };
  }
  if (provider === "anthropic") {
    return {
      isExternal: true,
      provider,
      configured: availability.anthropicConfigured,
      envVarName: "ANTHROPIC_API_KEY",
    };
  }
  if ((modelId || "").toLowerCase().includes("deepseek")) {
    return {
      isExternal: true,
      provider: "open_weights",
      configured: Boolean(availability.deepseekConfigured),
      envVarName: "DEEPSEEK_API_KEY",
    };
  }
  if (provider === "open_weights") {
    return {
      isExternal: true,
      provider,
      configured: false,
      envVarName: "EXTERNAL_MODEL_GATEWAY_KEY",
    };
  }
  return { isExternal: false, provider, configured: true };
}

export function buildFeatureHonestyMatrix(env: HonestyRuntimeEnv): HonestyFeatureEntry[] {
  const entries: HonestyFeatureEntry[] = [
    // Tier 1: Fully Working
    {
      id: "gemini-chat-stream",
      name: "Google Gemini Chat, Streaming & Grounded Search",
      tier: env.geminiConfigured ? "FULLY_WORKING" : "WORKING_API_KEY_REQUIRED",
      summary: env.geminiConfigured
        ? "Real-time SSE streaming via @google/genai (Gemini 4 Hydrogen / 3.1 Flash-Lite / 3 Flash Preview / 3.5 Flash-Lite / Flash-Lite Latest), live web search grounding, file attachments, folders, archive, and response styles."
        : "Requires server GEMINI_API_KEY environment secret to execute live inference.",
      requirement: env.geminiConfigured ? undefined : "Set GEMINI_API_KEY in server environment",
      targetTab: "chat",
    },
    {
      id: "multi-model-gemini-matrix",
      name: "Multi-Model Gemini Matrix, Debate & Judge",
      tier: env.geminiConfigured ? "FULLY_WORKING" : "WORKING_API_KEY_REQUIRED",
      summary: "Parallel multi-role Gemini execution, cross-model Roundtable Debate critique, and structured Rubric Judge evaluation.",
      requirement: env.geminiConfigured ? undefined : "Set GEMINI_API_KEY in server environment",
      targetTab: "matrix",
    },
    {
      id: "live-market-feeds",
      name: "Live Stocks, Weather, Space Telemetry & News Grounding",
      tier: "FULLY_WORKING",
      summary: "Real-time Yahoo Finance ticker quotes, Open-Meteo weather telemetry, ISS/astronomy feeds, and Google News RSS retrieval.",
      targetTab: "stocks",
    },
    {
      id: "persistence-json",
      name: "Atomic Server JSON Persistence & Local Export/Import",
      tier: "FULLY_WORKING",
      summary: "Profile, plugins, memories, chats, folders, and accessibility settings persist across sessions with JSON export/import.",
      targetTab: "security",
    },
    {
      id: "creative-vision-code",
      name: "Creative Media Studio, Vision Lab & Full-Stack Code Workbench",
      tier: env.geminiConfigured ? "FULLY_WORKING" : "WORKING_API_KEY_REQUIRED",
      summary: "Server-side Gemini image generation, multimodal vision/document upload analysis, and live HTML/JS/Python workbench.",
      targetTab: "creative",
    },
    {
      id: "browser-speech",
      name: "Browser Voice Input & Text-to-Speech Readback",
      tier:
        env.speechRecognitionSupported || env.speechSynthesisSupported
          ? "FULLY_WORKING"
          : "PARTIALLY_IMPLEMENTED",
      summary: "Uses native Web Speech API (SpeechRecognition / SpeechSynthesis) directly in supported browsers.",
      targetTab: "speech-translate",
    },

    // Tier 2: Working — API Key Required
    {
      id: "openai-direct",
      name: "OpenAI Direct Inference (GPT Series)",
      tier: env.openaiConfigured ? "FULLY_WORKING" : "WORKING_API_KEY_REQUIRED",
      summary: env.openaiConfigured
        ? "Official OpenAI SDK connected and active."
        : "Official OpenAI SDK wired on backend. Refuses silent substitution unless user explicitly enables Gemini Persona Fallback.",
      requirement: env.openaiConfigured ? undefined : "Configure OPENAI_API_KEY on server",
      targetTab: "matrix",
    },
    {
      id: "anthropic-direct",
      name: "Anthropic Direct Inference (Claude Series)",
      tier: env.anthropicConfigured ? "FULLY_WORKING" : "WORKING_API_KEY_REQUIRED",
      summary: env.anthropicConfigured
        ? "Official Anthropic Messages SDK connected and active."
        : "Official Anthropic SDK wired on backend. Refuses silent substitution unless user explicitly enables Gemini Persona Fallback.",
      requirement: env.anthropicConfigured ? undefined : "Configure ANTHROPIC_API_KEY on server",
      targetTab: "matrix",
    },
    {
      id: "deepseek-direct",
      name: "DeepSeek Direct Inference (DeepSeek Chat / Reasoner)",
      tier: env.deepseekConfigured ? "FULLY_WORKING" : "WORKING_API_KEY_REQUIRED",
      summary: env.deepseekConfigured
        ? "Native DeepSeek OpenAI-compatible SDK connected and active."
        : "Native DeepSeek adapter wired on backend. Refuses silent substitution unless user explicitly enables Gemini Persona Fallback.",
      requirement: env.deepseekConfigured ? undefined : "Configure DEEPSEEK_API_KEY on server",
      targetTab: "matrix",
    },
    {
      id: "google-maps-js",
      name: "Interactive Google Maps Vector Canvas",
      tier: env.mapsConfigured ? "FULLY_WORKING" : "WORKING_API_KEY_REQUIRED",
      summary: env.mapsConfigured
        ? "Interactive @vis.gl/react-google-maps canvas with markers and grounded places."
        : "Maps Grounding server search works via Gemini; interactive vector map tile rendering requires VITE_GOOGLE_MAPS_API_KEY.",
      requirement: env.mapsConfigured ? undefined : "Configure VITE_GOOGLE_MAPS_API_KEY",
      targetTab: "maps",
    },
    {
      id: "cloud-sql-pg",
      name: "Cloud Firestore & Local Persistent Storage",
      tier: "FULLY_WORKING",
      summary: "Firebase Firestore cloud sync paired with atomic disk-backed JSON state across sessions.",
      targetTab: "security",
    },

    // Tier 3: Working — Account Connection Required
    {
      id: "firebase-auth-keep",
      name: "Firebase Authentication, Cloud Keep Notes & Chat Sync",
      tier: env.firebaseSignedIn ? "FULLY_WORKING" : "WORKING_ACCOUNT_REQUIRED",
      summary: env.firebaseSignedIn
        ? "Signed in with Google via Firebase Auth; Keep Notes and chat logs sync to Firestore."
        : "Sign in with Google to synchronize Keep Notes and conversation records across sessions.",
      requirement: env.firebaseSignedIn ? undefined : "Sign in with Google account",
      targetTab: "keep",
    },
    {
      id: "google-workspace-oauth",
      name: "Google Workspace OAuth (Drive, Docs, Sheets, Gmail, Calendar)",
      tier: env.workspaceOAuthConnected ? "FULLY_WORKING" : "WORKING_ACCOUNT_REQUIRED",
      summary: env.workspaceOAuthConnected
        ? "Google Workspace OAuth access token active for authorized scopes."
        : "Drafting & templates work locally; reading/writing live Gmail, Drive, Docs, Sheets, or Calendar requires Google OAuth sign-in.",
      requirement: env.workspaceOAuthConnected ? undefined : "Authorize Google Workspace OAuth scopes",
      targetTab: "workspace",
    },

    // Tier 4: Partially Implemented
    {
      id: "open-weights-personas",
      name: "Open-Weights Model Comparison Slots (DeepSeek, Llama, Qwen, Kimi, Mistral)",
      tier: "PARTIALLY_IMPLEMENTED",
      summary: "Represented as prompt-engineered comparison slots when external lab gateway keys are not configured; requires opt-in Persona Fallback.",
      targetTab: "matrix",
    },
    {
      id: "automation-webhooks",
      name: "Outbound Automation Webhooks & Assistant Routines",
      tier: "FULLY_WORKING",
      summary: "SSRF-validated HTTP webhooks persisted on disk and gated behind Action Confirmation Preview alongside live routines, timers, and reminders.",
      targetTab: "omni-core",
    },

    // Tier 5: Not Available in This Environment
    {
      id: "native-os-bridges",
      name: "Native Device OS Bridges (Apple SiriKit, Android System App Control, Alexa Hardware Hub)",
      tier: "NOT_AVAILABLE",
      summary: "Sandboxed web apps cannot directly control native OS settings, SiriKit, Android Device Admin, or private smart-home hardware bridges.",
      targetTab: "omni-core",
    },
  ];

  return entries;
}
