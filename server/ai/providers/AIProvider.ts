// ============================================================================
// SARVAGYA AI — COMMON AI PROVIDER INTERFACE (`server/ai/providers/AIProvider.ts`)
// Defines unified request, response, streaming and health contracts for all models
// ============================================================================

import type { ConnectivityState } from "../../services/globalConnectivityEngine.ts";

export type AIProviderName = "astra" | "gemini" | "claude" | "deepseek" | "fast_engine" | "multi_synthesis";

export type ReasoningEffort = "low" | "medium" | "high" | "xhigh" | "max";

export interface AIRequest {
  message: string;
  conversationId?: string;
  requestId?: string;
  systemInstructions?: string;
  context?: Array<{ role: "user" | "model" | "assistant" | "system"; content: string }>;
  reasoningEffort?: ReasoningEffort;
  speedTier?: "standard" | "fast" | "ultrafast";
  enableSearch?: boolean;
  strictWebOnly?: boolean;
  enableCodeExecution?: boolean;
  tools?: any[];
  attachments?: Array<{
    name?: string;
    mimeType?: string;
    data?: string;
    kind?: "text" | "binary";
    textContent?: string;
  }>;
  temperature?: number;
  topP?: number;
  maxOutputTokens?: number;
  model?: string;
  allowFallback?: boolean;
}

export interface AIResult {
  provider: AIProviderName;
  model: string;
  text: string;
  responseId?: string;
  sources?: Array<{ title: string; uri: string }>;
  webSearchQueries?: string[];
  searchSuggestions?: Array<{ label: string; url: string }>;
  toolCalls?: Array<{ id: string; name: string; args: any }>;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    costUsd?: number;
  };
  latencyMs: number;
  executionMode: string;
  reasoningSummary?: string;
  fallbackUsed?: boolean;
  requestedProvider?: AIProviderName;
  approvalRequired?: {
    actionType: string;
    details: string;
    requiresAdultSupervision: boolean;
  };
}

export interface AIStreamChunk {
  requestId: string;
  sequence: number;
  provider: AIProviderName;
  model: string;
  token?: string;
  isComplete?: boolean;
  sources?: Array<{ title: string; uri: string }>;
  webSearchQueries?: string[];
  searchSuggestions?: Array<{ label: string; url: string }>;
  toolActivity?: {
    toolName: string;
    status: "requested" | "executing" | "completed" | "error";
    detail?: string;
  };
  error?: string;
}

export interface DetailedAvailability {
  provider: AIProviderName;
  state: ConnectivityState;
  keyConfigured: boolean;
  authSucceeded: boolean | null;
  reachable: boolean | null;
  catalogRetrieved: boolean | null;
  requestedModelAvailable: boolean | null;
  generationSucceeded: boolean | null;
  activeModel: string;
  discoveredModels: string[];
  lastCheckedAt: string;
  lastSuccessAt: string | null;
  lastError: string | null;
}

export interface ProviderHealth {
  provider: AIProviderName;
  name: string;
  isConfigured: boolean;
  isHealthy: boolean;
  state?: ConnectivityState;
  preferredModel: string;
  supportedCapabilities: string[];
  latencyBenchmarkMs?: number;
  lastChecked: string;
  statusMessage: string;
  catalogVerified?: boolean;
  discoveredModels?: string[];
  lastError?: string;
  detailedAvailability?: DetailedAvailability;
}

export interface AIProvider {
  readonly name: AIProviderName;
  readonly defaultModel: string;

  isAvailable(): Promise<boolean>;
  getHealth(): Promise<ProviderHealth>;
  getDetailedAvailability?(requestedModel?: string): Promise<DetailedAvailability>;
  listCatalogModels?(force?: boolean): Promise<{ models: string[]; verified: boolean; error?: string }>;
  generate(request: AIRequest): Promise<AIResult>;
  generateStream(
    request: AIRequest,
    onChunk: (chunk: AIStreamChunk) => void
  ): Promise<AIResult>;
}
