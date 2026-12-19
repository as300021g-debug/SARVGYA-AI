// ============================================================================
// SARVAGYA AI — ANTHROPIC CLAUDE PROVIDER (`server/ai/providers/ClaudeProvider.ts`)
// Connects to Anthropic Messages API (Claude 3.7 Sonnet, Claude 3.5 Sonnet / Opus)
// ============================================================================

import Anthropic from "@anthropic-ai/sdk";
import { geminiProvider } from "./GeminiProvider.ts";
import {
  getApiKeyValidation,
  isLikelyValidApiKey,
  PRIMARY_GEMINI_MODEL,
  sanitizeAnthropicModel,
} from "../quotaGuard.ts";
import type { ConnectivityState } from "../../services/globalConnectivityEngine.ts";
import { classifyErrorToState } from "../../services/globalConnectivityEngine.ts";
import type {
  AIProvider,
  AIProviderName,
  AIRequest,
  AIResult,
  AIStreamChunk,
  DetailedAvailability,
  ProviderHealth,
} from "./AIProvider.ts";

export class ClaudeProvider implements AIProvider {
  public readonly name: AIProviderName = "claude";
  public readonly defaultModel: string = sanitizeAnthropicModel(process.env.ANTHROPIC_MODEL);

  private client: Anthropic | null = null;
  private apiKeyValue: string = "";
  private apiKeyPresent: boolean = false;
  private authFailed: boolean = false;
  private lastKeySeen: string = "";
  private lastError: string | undefined = undefined;
  private reachable: boolean | null = null;
  private catalogCheckedAt: number = 0;
  private catalogVerified: boolean = false;
  private discoveredModels: string[] = [];
  private generationSucceeded: boolean | null = null;
  private lastSuccessAt: string | null = null;

  constructor() {
    this.refreshClient();
  }

  public refreshClient(customKey?: string): void {
    const key = (customKey || process.env.ANTHROPIC_API_KEY || "").trim();
    if (key !== this.lastKeySeen) {
      this.authFailed = false;
      this.lastError = undefined;
      this.reachable = null;
      this.catalogCheckedAt = 0;
      this.catalogVerified = false;
      this.discoveredModels = [];
      this.generationSucceeded = null;
      this.lastKeySeen = key;
    }
    if (isLikelyValidApiKey(key, "anthropic") && !this.authFailed) {
      try {
        this.client = new Anthropic({ apiKey: key, timeout: 10000, maxRetries: 0 });
        this.apiKeyValue = key;
        this.apiKeyPresent = true;
      } catch {
        this.client = null;
        this.apiKeyValue = "";
        this.apiKeyPresent = false;
      }
    } else {
      this.client = null;
      this.apiKeyValue = "";
      this.apiKeyPresent = false;
    }
  }

  public async isAvailable(): Promise<boolean> {
    this.refreshClient();
    return this.apiKeyPresent && !this.authFailed;
  }

  public async listCatalogModels(force: boolean = false): Promise<{
    models: string[];
    verified: boolean;
    error?: string;
  }> {
    this.refreshClient();
    if (!this.apiKeyPresent || !this.apiKeyValue || this.authFailed) {
      return {
        models: [],
        verified: false,
        error: this.authFailed ? "Anthropic authentication failed" : "ANTHROPIC_API_KEY not configured",
      };
    }
    if (!force && this.catalogCheckedAt && Date.now() - this.catalogCheckedAt < 5 * 60_000) {
      return {
        models: [...this.discoveredModels],
        verified: this.catalogVerified,
        ...(this.lastError ? { error: this.lastError } : {}),
      };
    }

    try {
      const res = await fetch("https://api.anthropic.com/v1/models", {
        headers: {
          "x-api-key": this.apiKeyValue,
          "anthropic-version": "2023-06-01",
        },
        signal: AbortSignal.timeout(4500),
      });
      this.catalogCheckedAt = Date.now();
      this.reachable = true;
      if (res.status === 401 || res.status === 403) {
        this.authFailed = true;
        this.apiKeyPresent = false;
        this.client = null;
        this.catalogVerified = false;
        this.lastError = `Anthropic authentication failed (${res.status})`;
        return { models: [], verified: false, error: this.lastError };
      }
      if (!res.ok) {
        this.catalogVerified = false;
        this.lastError = `Anthropic /v1/models HTTP ${res.status}`;
        return { models: [], verified: false, error: this.lastError };
      }
      const data: any = await res.json();
      const ids = Array.isArray(data?.data)
        ? data.data.map((m: any) => String(m?.id || "")).filter(Boolean)
        : [];
      if (ids.length > 0) {
        this.discoveredModels = ids;
        this.catalogVerified = true;
        this.lastError = undefined;
        this.lastSuccessAt = new Date().toISOString();
      } else {
        this.catalogVerified = false;
        this.lastError = "Anthropic /v1/models returned zero models";
      }
    } catch (err: any) {
      this.catalogCheckedAt = Date.now();
      this.catalogVerified = false;
      this.reachable = false;
      this.lastError = err?.message || "Anthropic catalog probe timed out";
    }
    return {
      models: [...this.discoveredModels],
      verified: this.catalogVerified,
      ...(this.lastError ? { error: this.lastError } : {}),
    };
  }

  private pickDiscoveredDefault(): string | null {
    if (this.discoveredModels.length === 0) return null;
    if (process.env.ANTHROPIC_MODEL && this.discoveredModels.includes(this.defaultModel)) {
      return this.defaultModel;
    }
    const sonnetMatch = this.discoveredModels.find((id) => /sonnet/i.test(id));
    return sonnetMatch || this.discoveredModels[0];
  }

  private resolveActiveModel(
    requested?: string,
    allowSubstitute = true
  ): { model: string; inCatalog: boolean; catalogChecked: boolean } {
    const cleanReq = requested ? sanitizeAnthropicModel(requested) : "";
    if (!this.catalogVerified || this.discoveredModels.length === 0) {
      return {
        model: cleanReq || this.defaultModel || "UNCONFIGURED",
        inCatalog: false,
        catalogChecked: false,
      };
    }

    const candidate = cleanReq || this.pickDiscoveredDefault() || this.discoveredModels[0];
    if (this.discoveredModels.includes(candidate)) {
      return { model: candidate, inCatalog: true, catalogChecked: true };
    }
    if (!allowSubstitute) {
      return { model: candidate, inCatalog: false, catalogChecked: true };
    }
    const discoveredDefault = this.pickDiscoveredDefault();
    return {
      model: discoveredDefault || this.discoveredModels[0],
      inCatalog: Boolean(discoveredDefault || this.discoveredModels[0]),
      catalogChecked: true,
    };
  }

  private classifyAnthropicError(err: any): void {
    const msg = String(err?.message || err || "");
    const lowerMsg = msg.toLowerCase();
    this.lastError = msg;
    if (
      err?.status === 401 ||
      err?.status === 403 ||
      msg.includes("401") ||
      lowerMsg.includes("authentication") ||
      lowerMsg.includes("invalid x-api-key") ||
      lowerMsg.includes("invalid api key")
    ) {
      this.authFailed = true;
      this.apiKeyPresent = false;
      this.client = null;
      this.reachable = true;
    } else if (err?.status === 404) {
      this.reachable = true;
    } else if (classifyErrorToState(err).state === "CONNECTION_ERROR") {
      this.reachable = false;
    }
  }

  public async getDetailedAvailability(requestedModel?: string): Promise<DetailedAvailability> {
    const nowIso = new Date().toISOString();
    const available = await this.isAvailable();
    if (available && !this.catalogCheckedAt) {
      await this.listCatalogModels(false);
    }
    const resolved = this.resolveActiveModel(requestedModel, !requestedModel);
    const keyValidation = getApiKeyValidation(this.lastKeySeen, "anthropic");
    const keyConfigured = keyValidation.valid;

    let state: ConnectivityState = "UNAVAILABLE";
    if (!keyConfigured) {
      state =
        keyValidation.status === "PLACEHOLDER_VALUE"
          ? "PLACEHOLDER_VALUE"
          : keyValidation.status === "INVALID_CONFIGURATION"
          ? "INVALID_CONFIGURATION"
          : "CONFIGURATION_REQUIRED";
    } else if (this.authFailed) {
      state = "AUTHENTICATION_FAILED";
    } else if (this.lastError && /429|rate|quota/i.test(this.lastError)) {
      state = "RATE_LIMITED";
    } else if (this.reachable === false) {
      state = "CONNECTION_ERROR";
    } else if (this.catalogVerified || this.generationSucceeded === true) {
      state = "CONNECTED";
    } else if (this.lastError) {
      state = classifyErrorToState({ message: this.lastError }).state;
    }

    return {
      provider: "claude",
      state,
      keyConfigured,
      authSucceeded: !keyConfigured ? null : this.authFailed ? false : this.catalogVerified || this.generationSucceeded === true ? true : null,
      reachable: !keyConfigured ? null : this.reachable,
      catalogRetrieved: !keyConfigured ? null : this.catalogVerified,
      requestedModelAvailable: this.catalogVerified ? resolved.inCatalog : null,
      generationSucceeded: this.generationSucceeded,
      activeModel: resolved.model,
      discoveredModels: this.discoveredModels.slice(0, 25),
      lastCheckedAt: nowIso,
      lastSuccessAt: this.lastSuccessAt,
      lastError: (!keyConfigured ? keyValidation.reason : this.lastError) || null,
    };
  }

  public async getHealth(): Promise<ProviderHealth> {
    const detailed = await this.getDetailedAvailability();
    return {
      provider: "claude",
      name: "Anthropic (Claude Series)",
      isConfigured: detailed.keyConfigured && !this.authFailed,
      isHealthy: detailed.state === "CONNECTED",
      state: detailed.state,
      preferredModel: detailed.activeModel,
      supportedCapabilities: [
        "long_document_analysis",
        "deep_reasoning_and_thinking",
        "code_generation_and_refactoring",
        "computer_use_workflows",
        "multimodal_vision",
        "streaming",
      ],
      catalogVerified: this.catalogVerified,
      discoveredModels: this.discoveredModels.slice(0, 12),
      lastError: detailed.lastError || this.lastError,
      lastChecked: detailed.lastCheckedAt,
      detailedAvailability: detailed,
      statusMessage: !detailed.keyConfigured
        ? detailed.state === "PLACEHOLDER_VALUE"
          ? "ANTHROPIC_API_KEY contains a placeholder value. Replace it with a real Anthropic API key."
          : detailed.state === "INVALID_CONFIGURATION"
          ? `ANTHROPIC_API_KEY is malformed (${detailed.lastError || "must start with sk-ant-"}).`
          : "ANTHROPIC_API_KEY not configured on server. Direct Anthropic execution requires an API key (or explicit Gemini persona opt-in)."
        : this.authFailed
        ? "Server ANTHROPIC_API_KEY failed authentication (401/403). Direct Anthropic execution is unavailable."
        : detailed.state === "CONNECTED"
        ? `Connected to Anthropic Claude Messages API (${detailed.activeModel} verified in live catalog)`
        : detailed.lastError || `Anthropic key present (${detailed.activeModel}); live verification pending`,
    };
  }

  public async generate(request: AIRequest): Promise<AIResult> {
    this.refreshClient();

    if (!this.client || this.authFailed) {
      if (!request.allowFallback) {
        return {
          provider: "claude",
          model: this.defaultModel,
          text: "",
          latencyMs: 0,
          executionMode: "UNCONFIGURED_NOTICE",
          requestedProvider: "claude",
          fallbackUsed: false,
          reasoningSummary: "ANTHROPIC_API_KEY is not configured on the server.",
        };
      }
      const fallbackRes = await geminiProvider.generate({
        ...request,
        model: PRIMARY_GEMINI_MODEL,
      });
      return {
        ...fallbackRes,
        fallbackUsed: true,
        requestedProvider: "claude",
      };
    }

    if (!this.catalogCheckedAt) {
      await this.listCatalogModels(false);
    }
    const resolved = this.resolveActiveModel(request.model, Boolean(request.allowFallback));
    if (resolved.catalogChecked && !resolved.inCatalog && !request.allowFallback) {
      return {
        provider: "claude",
        model: resolved.model,
        text: "",
        latencyMs: 0,
        executionMode: "ERROR",
        requestedProvider: "claude",
        fallbackUsed: false,
        reasoningSummary: `Requested model '${resolved.model}' is not present in your verified Anthropic account catalog.`,
      };
    }

    const start = Date.now();
    try {
      const messages: any[] = [];
      if (request.context && request.context.length > 0) {
        for (const msg of request.context) {
          if (msg.role === "system") continue;
          messages.push({
            role: msg.role === "assistant" || msg.role === "model" ? "assistant" : "user",
            content: msg.content,
          });
        }
      }

      messages.push({
        role: "user",
        content: request.message,
      });

      const activeModel = resolved.model;
      const response = await this.client.messages.create({
        model: activeModel,
        max_tokens: 4096,
        system: request.systemInstructions || "You are Claude, operating inside SARVAGYA AI's unified multi-model intelligence platform.",
        messages,
      });

      let textContent = "";
      for (const block of response.content) {
        if (block.type === "text") {
          textContent += block.text;
        }
      }
      this.lastError = undefined;
      this.reachable = true;
      this.generationSucceeded = true;
      this.lastSuccessAt = new Date().toISOString();

      return {
        provider: "claude",
        model: response.model,
        text: textContent,
        responseId: response.id,
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          totalTokens: response.usage.input_tokens + response.usage.output_tokens,
        },
        latencyMs: Date.now() - start,
        executionMode: "ANTHROPIC_MESSAGES_API",
      };
    } catch (err: any) {
      const msg = String(err?.message || err || "");
      this.classifyAnthropicError(err);
      console.warn(`[ClaudeProvider] Anthropic error: ${msg}`);
      if (!request.allowFallback) {
        return {
          provider: "claude",
          model: resolved.model || this.defaultModel,
          text: "",
          latencyMs: Date.now() - start,
          executionMode: this.authFailed ? "UNCONFIGURED_NOTICE" : "ERROR",
          requestedProvider: "claude",
          fallbackUsed: false,
          reasoningSummary: `Anthropic execution failed: ${msg}`,
        };
      }
      const fallbackRes = await geminiProvider.generate({
        ...request,
        model: PRIMARY_GEMINI_MODEL,
      });
      return {
        ...fallbackRes,
        fallbackUsed: true,
        requestedProvider: "claude",
      };
    }
  }

  public async generateStream(
    request: AIRequest,
    onChunk: (chunk: AIStreamChunk) => void
  ): Promise<AIResult> {
    this.refreshClient();

    if (!this.client || this.authFailed) {
      if (!request.allowFallback) {
        onChunk({
          requestId: request.requestId || `req_${Date.now()}`,
          sequence: 1,
          provider: "claude",
          model: this.defaultModel,
          isComplete: true,
          error: "ANTHROPIC_API_KEY is not configured on the server.",
        });
        return {
          provider: "claude",
          model: this.defaultModel,
          text: "",
          latencyMs: 0,
          executionMode: "UNCONFIGURED_NOTICE",
          requestedProvider: "claude",
          fallbackUsed: false,
          reasoningSummary: "ANTHROPIC_API_KEY is not configured on the server.",
        };
      }
      const fallbackStream = await geminiProvider.generateStream(
        { ...request, model: PRIMARY_GEMINI_MODEL },
        onChunk
      );
      return {
        ...fallbackStream,
        fallbackUsed: true,
        requestedProvider: "claude",
      };
    }

    if (!this.catalogCheckedAt) {
      await this.listCatalogModels(false);
    }
    const resolved = this.resolveActiveModel(request.model, Boolean(request.allowFallback));
    if (resolved.catalogChecked && !resolved.inCatalog && !request.allowFallback) {
      const reason = `Requested model '${resolved.model}' is not present in your verified Anthropic account catalog.`;
      onChunk({
        requestId: request.requestId || `req_${Date.now()}`,
        sequence: 1,
        provider: "claude",
        model: resolved.model,
        isComplete: true,
        error: reason,
      });
      return {
        provider: "claude",
        model: resolved.model,
        text: "",
        latencyMs: 0,
        executionMode: "ERROR",
        requestedProvider: "claude",
        fallbackUsed: false,
        reasoningSummary: reason,
      };
    }

    const start = Date.now();
    try {
      const messages: any[] = [];
      if (request.context && request.context.length > 0) {
        for (const msg of request.context) {
          if (msg.role === "system") continue;
          messages.push({
            role: msg.role === "assistant" || msg.role === "model" ? "assistant" : "user",
            content: msg.content,
          });
        }
      }
      messages.push({
        role: "user",
        content: request.message,
      });

      const activeModel = resolved.model;
      const stream = await this.client.messages.create({
        model: activeModel,
        max_tokens: 4096,
        system: request.systemInstructions || "You are Claude, operating inside SARVAGYA AI's unified multi-model intelligence platform.",
        messages,
        stream: true,
      });

      let fullText = "";
      let sequence = 0;

      for await (const chunk of stream) {
        if (chunk.type === "content_block_delta" && chunk.delta.type === "text_delta") {
          const token = chunk.delta.text;
          fullText += token;
          sequence++;
          onChunk({
            requestId: request.requestId || `req_${Date.now()}`,
            sequence,
            provider: "claude",
            model: activeModel,
            token,
          });
        }
      }

      onChunk({
        requestId: request.requestId || `req_${Date.now()}`,
        sequence: sequence + 1,
        provider: "claude",
        model: activeModel,
        isComplete: true,
      });
      this.lastError = undefined;
      this.reachable = true;
      this.generationSucceeded = true;
      this.lastSuccessAt = new Date().toISOString();

      return {
        provider: "claude",
        model: activeModel,
        text: fullText,
        latencyMs: Date.now() - start,
        executionMode: "ANTHROPIC_STREAMING_API",
      };
    } catch (err: any) {
      const msg = String(err?.message || err || "");
      this.classifyAnthropicError(err);
      console.warn(`[ClaudeProvider] Anthropic stream error: ${msg}`);
      if (!request.allowFallback) {
        onChunk({
          requestId: request.requestId || `req_${Date.now()}`,
          sequence: 1,
          provider: "claude",
          model: resolved.model || this.defaultModel,
          isComplete: true,
          error: `Anthropic stream error: ${msg}`,
        });
        return {
          provider: "claude",
          model: resolved.model || this.defaultModel,
          text: "",
          latencyMs: Date.now() - start,
          executionMode: this.authFailed ? "UNCONFIGURED_NOTICE" : "ERROR",
          requestedProvider: "claude",
          fallbackUsed: false,
          reasoningSummary: `Anthropic stream error: ${msg}`,
        };
      }
      const fallbackStream = await geminiProvider.generateStream(
        { ...request, model: PRIMARY_GEMINI_MODEL },
        onChunk
      );
      return {
        ...fallbackStream,
        fallbackUsed: true,
        requestedProvider: "claude",
      };
    }
  }
}

export const claudeProvider = new ClaudeProvider();
