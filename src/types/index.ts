export type ActiveTab =
  | "dashboard"
  | "web-search"
  | "ecosystem"
  | "media-hub"
  | "cloud-dev"
  | "chat"
  | "astra"
  | "omni-core"
  | "vision-lab"
  | "live-agent"
  | "creative"
  | "agent-workbench"
  | "software-studio"
  | "speech-translate"
  | "mcp"
  | "universal"
  | "matrix"
  | "science"
  | "student"
  | "stocks"
  | "buyhatke"
  | "workspace"
  | "maps"
  | "space"
  | "labs"
  | "business"
  | "memory"
  | "plugins"
  | "evolution"
  | "security"
  | "keep"
  | "action-center"
  | "structured-studio";

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  category: "workflow" | "workspace" | "system" | "security" | "reminder";
  severity: "info" | "success" | "warning" | "error";
  timestamp: string;
  read: boolean;
  targetTab?: ActiveTab;
}

export interface ConversationSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  model: string;
  mode:
    | "standard"
    | "astra"
    | "thinking"
    | "pro"
    | "auto"
    | "ensemble"
    | "gemini_4_hydrogen"
    | "gemini_4_neon"
    | "gemini_4_carbon"
    | "gemini_3_1_lite"
    | "gemini_pro"
    | "gemini_3_preview"
    | "gemma_4"
    | "claude_opus"
    | "claude_sonnet"
    | "deepseek";
  pinned?: boolean;
  starred?: boolean;
  temporary?: boolean;
  folder?: string;
  archived?: boolean;
}

export interface ChatAttachment {
  name?: string;
  mimeType: string;
  data?: string;
  textContent?: string;
  kind?: "binary" | "text";
  sizeBytes?: number;
  previewUrl?: string;
}

export interface ArtifactItem {
  id: string;
  title: string;
  type: "html" | "react" | "svg" | "markdown" | "code";
  language: string;
  content: string;
}

export type CompanionProfileType = "MENTOR" | "CREATOR" | "ANALYST";

export interface ModelParameters {
  model: string;
  temperature: number;
  topP: number;
  maxOutputTokens?: number;
  thinkingBudget: number;
  systemInstruction: string;
  deepThinkingEnabled: boolean;
  searchGroundingEnabled: boolean;
  activePersona: CompanionProfileType;
  allowPersonaFallback?: boolean;
}

export interface AccessibilitySettings {
  fontScale: "normal" | "large" | "xl";
  highContrast: boolean;
  reducedMotion: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  content: string;
  timestamp: string;
  modelUsed?: string;
  requestedModel?: string;
  actualProvider?: string;
  fallbackUsed?: boolean;
  emulatedViaGemini?: boolean;
  isQuotaFallback?: boolean;
  isError?: boolean;
  requiresApiKey?: boolean;
  canFallback?: boolean;
  attachments?: Array<{ name?: string; mimeType: string; kind?: "binary" | "text" }>;
  sources?: Array<{ title: string; uri: string }>;
  webSearchQueries?: string[];
  searchSuggestions?: Array<{ label: string; url: string }>;
  strictWebOnly?: boolean;
  telemetry?: {
    latencyMs?: number;
  };
}

export interface MatrixResponseItem {
  name: string;
  slug: string;
  provider: string;
  answer: string;
  success: boolean;
  latencyMs: number;
  mode: string;
  executedModel?: string;
  requestedModel?: string;
  actualProvider?: string;
  emulatedViaGemini?: boolean;
  connectionState?: string;
  sources?: Array<{ title: string; uri: string }>;
}

export interface AIPlugin {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  iconName: string;
  category: "Tool" | "Module" | "AI Capability";
  enabled: boolean;
  systemPromptModifier: string;
}

export interface UserProfile {
  name: string;
  avatar: string;
  theme: "dark" | "light" | "system";
  goal: string;
  interests: string;
  created: string;
  learningStyle: string;
  pacing: string;
  allowGoogleSearch: boolean;
  allowOfficeFeed: boolean;
  allowSelfUpdates: boolean;
  communicationStyle: string;
  interactionCount: number;
  brainwaveProfile: "Delta" | "Theta" | "Alpha" | "Beta" | "Gamma";
  soundscapeEnabled: boolean;
  soundscapeVolume: number;
  pinnedApps: string[];
}

export interface KeepNote {
  id: string;
  title: string;
  content: string;
  color?: string;
  pinned?: boolean;
  labels?: string;
  checklist?: Array<{ id: string; text: string; done: boolean }>;
  authorId: string;
  createdAt: string;
  updatedAt: string;
}
