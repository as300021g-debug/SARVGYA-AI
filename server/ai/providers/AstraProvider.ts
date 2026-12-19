// ============================================================================
// SARVAGYA AI — OPENAI ASTRA PROVIDER (`server/ai/providers/AstraProvider.ts`)
// Connects to official OpenAI Chat Completions API with valid OpenAI model IDs
// ============================================================================

import OpenAI from "openai";
import { geminiProvider } from "./GeminiProvider.ts";
import {
  getApiKeyValidation,
  isLikelyValidApiKey,
  PRIMARY_GEMINI_MODEL,
  sanitizeOpenAIModel,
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
  ReasoningEffort,
} from "./AIProvider.ts";

export class AstraProvider implements AIProvider {
  public readonly name: AIProviderName = "astra";
  public readonly defaultModel: string = sanitizeOpenAIModel(process.env.OPENAI_MODEL);

  private client: OpenAI | null = null;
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
    const key = (customKey || process.env.OPENAI_API_KEY || "").trim();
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
    if (isLikelyValidApiKey(key, "openai") && !this.authFailed) {
      try {
        this.client = new OpenAI({ apiKey: key, timeout: 10000, maxRetries: 0 });
        this.apiKeyPresent = true;
      } catch {
        this.client = null;
        this.apiKeyPresent = false;
      }
    } else {
      this.client = null;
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
    if (!this.client || !this.apiKeyPresent || this.authFailed) {
      return {
        models: [],
        verified: false,
        error: this.authFailed ? "OpenAI authentication failed" : "OPENAI_API_KEY not configured",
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
      const page = await this.client.models.list();
      this.catalogCheckedAt = Date.now();
      const ids = (page?.data || []).map((m: any) => String(m?.id || "")).filter(Boolean);
      this.reachable = true;
      if (ids.length > 0) {
        this.discoveredModels = ids;
        this.catalogVerified = true;
        this.lastError = undefined;
        this.lastSuccessAt = new Date().toISOString();
      } else {
        this.catalogVerified = false;
        this.lastError = "OpenAI /models returned zero models";
      }
    } catch (err: any) {
      this.catalogCheckedAt = Date.now();
      this.catalogVerified = false;
      this.classifyOpenAIError(err);
    }

    return {
      models: [...this.discoveredModels],
      verified: this.catalogVerified,
      ...(this.lastError ? { error: this.lastError } : {}),
    };
  }

  private resolveActiveModel(
    requested?: string,
    allowSubstitute = true
  ): { model: string; inCatalog: boolean; catalogChecked: boolean } {
    const sanitized = requested ? sanitizeOpenAIModel(requested) : this.defaultModel;
    if (!this.catalogVerified || this.discoveredModels.length === 0) {
      return { model: sanitized, inCatalog: false, catalogChecked: false };
    }
    if (this.discoveredModels.includes(sanitized)) {
      return { model: sanitized, inCatalog: true, catalogChecked: true };
    }
    if (!allowSubstitute) {
      return { model: sanitized, inCatalog: false, catalogChecked: true };
    }
    if (this.discoveredModels.includes(this.defaultModel)) {
      return { model: this.defaultModel, inCatalog: true, catalogChecked: true };
    }
    const preferred = ["gpt-4o", "gpt-4.1", "gpt-4o-mini"].find((m) =>
      this.discoveredModels.includes(m)
    );
    return {
      model: preferred || this.discoveredModels[0] || this.defaultModel,
      inCatalog: Boolean(preferred || this.discoveredModels[0]),
      catalogChecked: true,
    };
  }

  private classifyOpenAIError(err: any): void {
    const msg = String(err?.message || err || "");
    const lowerMsg = msg.toLowerCase();
    this.lastError = msg;
    if (
      err?.status === 401 ||
      err?.status === 403 ||
      lowerMsg.includes("incorrect api key") ||
      lowerMsg.includes("invalid api key") ||
      lowerMsg.includes("authentication")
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
    const resolved = this.resolveActiveModel(requestedModel, true);
    const keyValidation = getApiKeyValidation(this.lastKeySeen, "openai");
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
      provider: "astra",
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
      provider: "astra",
      name: "OpenAI (GPT Series)",
      isConfigured: detailed.keyConfigured && !this.authFailed,
      isHealthy: detailed.state === "CONNECTED",
      state: detailed.state,
      preferredModel: detailed.activeModel,
      supportedCapabilities: [
        "complex_reasoning",
        "deep_coding",
        "mathematics",
        "agentic_planning",
        "responses_api",
        "function_calling",
        "streaming",
      ],
      catalogVerified: this.catalogVerified,
      discoveredModels: this.discoveredModels.slice(0, 12),
      lastError: detailed.lastError || this.lastError,
      lastChecked: detailed.lastCheckedAt,
      detailedAvailability: detailed,
      statusMessage: !detailed.keyConfigured
        ? detailed.state === "PLACEHOLDER_VALUE"
          ? "OPENAI_API_KEY contains a placeholder value. Replace it with a real OpenAI API key."
          : detailed.state === "INVALID_CONFIGURATION"
          ? `OPENAI_API_KEY is malformed (${detailed.lastError || "must start with sk-"}).`
          : "OPENAI_API_KEY not configured on server. Direct OpenAI execution requires an API key (or explicit Gemini persona opt-in)."
        : this.authFailed
        ? "Server OPENAI_API_KEY failed authentication (401/403). Direct OpenAI execution is unavailable."
        : detailed.state === "CONNECTED"
        ? `Connected to OpenAI API (${detailed.activeModel} verified in live catalog)`
        : detailed.lastError || `OpenAI key present (${detailed.activeModel}); live verification pending`,
    };
  }

  public async generate(request: AIRequest): Promise<AIResult> {
    const start = Date.now();
    this.refreshClient();

    const hadKey = Boolean(this.client && this.apiKeyPresent && !this.authFailed);
    let runtimeError = "";
    const resolved = this.resolveActiveModel(request.model, Boolean(request.allowFallback));

    if (this.client && this.apiKeyPresent && !this.authFailed) {
      if (resolved.catalogChecked && !resolved.inCatalog && !request.allowFallback) {
        return {
          provider: "astra",
          model: resolved.model,
          text: "",
          latencyMs: Date.now() - start,
          executionMode: "ERROR",
          requestedProvider: "astra",
          fallbackUsed: false,
          reasoningSummary: `Requested model '${resolved.model}' is not present in your verified OpenAI account catalog.`,
        };
      }
      try {
        const effort: ReasoningEffort = request.reasoningEffort || "medium";

        const messages: any[] = [];
        if (request.systemInstructions) {
          messages.push({
            role: "system",
            content: request.systemInstructions,
          });
        }
        if (request.context && request.context.length > 0) {
          for (const c of request.context) {
            messages.push({
              role: c.role === "model" ? "assistant" : c.role,
              content: c.content,
            });
          }
        }
        messages.push({ role: "user", content: request.message });

        const activeModel = resolved.model;
        const completion = await this.client.chat.completions.create({
          model: activeModel,
          messages,
          temperature: request.temperature ?? 0.7,
        });

        const reply = completion.choices[0]?.message?.content || "";
        const usage = completion.usage;
        this.lastError = undefined;
        this.reachable = true;
        this.generationSucceeded = true;
        this.lastSuccessAt = new Date().toISOString();

        return {
          provider: "astra",
          model: completion.model || activeModel,
          text: reply,
          responseId: completion.id,
          usage: {
            inputTokens: usage?.prompt_tokens,
            outputTokens: usage?.completion_tokens,
            totalTokens: usage?.total_tokens,
          },
          latencyMs: Date.now() - start,
          executionMode: "live_openai_api",
          reasoningSummary: `OpenAI ${completion.model || activeModel} Reasoning Completed (${effort} effort) via official OpenAI endpoint`,
        };
      } catch (err: any) {
        runtimeError = String(err?.message || err || "");
        this.classifyOpenAIError(err);
        console.warn(`[AstraProvider] OpenAI error: ${runtimeError}`);
      }
    }

    if (!request.allowFallback) {
      const unconfigured = !hadKey || this.authFailed || !this.apiKeyPresent;
      return {
        provider: "astra",
        model: resolved.model || this.defaultModel,
        text: "",
        latencyMs: Date.now() - start,
        executionMode: unconfigured ? "UNCONFIGURED_NOTICE" : "ERROR",
        requestedProvider: "astra",
        fallbackUsed: false,
        reasoningSummary: unconfigured
          ? this.authFailed
            ? "OPENAI_API_KEY failed authentication (401/403)."
            : "OPENAI_API_KEY is not configured on the server."
          : `OpenAI execution failed: ${runtimeError || this.lastError || "Unknown OpenAI API error"}`,
      };
    }

    const fallbackRes = await geminiProvider.generate({
      ...request,
      model: PRIMARY_GEMINI_MODEL,
      reasoningEffort: request.reasoningEffort || "high",
      systemInstructions: `${request.systemInstructions || ""}\nOperating Mode: High-precision architectural reasoning, step-by-step derivations, and verified live Search Grounding.`.trim(),
    });
    return {
      ...fallbackRes,
      fallbackUsed: true,
      requestedProvider: "astra",
    };
  }

  public async generateStream(
    request: AIRequest,
    onChunk: (chunk: AIStreamChunk) => void
  ): Promise<AIResult> {
    const start = Date.now();
    const requestId = request.requestId || `req-astra-${Date.now()}`;
    let sequence = 0;
    this.refreshClient();

    const hadKey = Boolean(this.client && this.apiKeyPresent && !this.authFailed);
    let runtimeError = "";
    const resolved = this.resolveActiveModel(request.model, Boolean(request.allowFallback));

    if (this.client && this.apiKeyPresent && !this.authFailed) {
      if (resolved.catalogChecked && !resolved.inCatalog && !request.allowFallback) {
        const reason = `Requested model '${resolved.model}' is not present in your verified OpenAI account catalog.`;
        onChunk({
          requestId,
          sequence: 1,
          provider: "astra",
          model: resolved.model,
          isComplete: true,
          error: reason,
        });
        return {
          provider: "astra",
          model: resolved.model,
          text: "",
          latencyMs: Date.now() - start,
          executionMode: "ERROR",
          requestedProvider: "astra",
          fallbackUsed: false,
          reasoningSummary: reason,
        };
      }
      try {
        const messages: any[] = [];
        if (request.systemInstructions) {
          messages.push({ role: "system", content: request.systemInstructions });
        }
        if (request.context) {
          for (const c of request.context) {
            messages.push({
              role: c.role === "model" ? "assistant" : c.role,
              content: c.content,
            });
          }
        }
        messages.push({ role: "user", content: request.message });

        const activeModel = resolved.model;
        const stream = await this.client.chat.completions.create({
          model: activeModel,
          messages,
          stream: true,
          temperature: request.temperature ?? 0.7,
        });

        let accumulatedText = "";

        for await (const chunk of stream) {
          const token = chunk.choices[0]?.delta?.content || "";
          if (token) {
            accumulatedText += token;
            sequence++;
            onChunk({
              requestId,
              sequence,
              provider: "astra",
              model: activeModel,
              token,
            });
          }
        }

        onChunk({
          requestId,
          sequence: sequence + 1,
          provider: "astra",
          model: activeModel,
          isComplete: true,
        });
        this.lastError = undefined;
        this.reachable = true;
        this.generationSucceeded = true;
        this.lastSuccessAt = new Date().toISOString();

        return {
          provider: "astra",
          model: activeModel,
          text: accumulatedText,
          latencyMs: Date.now() - start,
          executionMode: "live_openai_api_stream",
        };
      } catch (err: any) {
        runtimeError = String(err?.message || err || "");
        this.classifyOpenAIError(err);
        console.warn(`[AstraProvider] OpenAI stream error: ${runtimeError}`);
      }
    }

    if (!request.allowFallback) {
      const unconfigured = !hadKey || this.authFailed || !this.apiKeyPresent;
      const reason = unconfigured
        ? this.authFailed
          ? "OPENAI_API_KEY failed authentication (401/403)."
          : "OPENAI_API_KEY is not configured on the server."
        : `OpenAI stream failed: ${runtimeError || this.lastError || "Unknown OpenAI API error"}`;
      onChunk({
        requestId,
        sequence: 1,
        provider: "astra",
        model: resolved.model || this.defaultModel,
        isComplete: true,
        error: reason,
      });
      return {
        provider: "astra",
        model: resolved.model || this.defaultModel,
        text: "",
        latencyMs: Date.now() - start,
        executionMode: unconfigured ? "UNCONFIGURED_NOTICE" : "ERROR",
        requestedProvider: "astra",
        fallbackUsed: false,
        reasoningSummary: reason,
      };
    }

    const fallbackStream = await geminiProvider.generateStream(
      {
        ...request,
        model: PRIMARY_GEMINI_MODEL,
        reasoningEffort: request.reasoningEffort || "high",
        systemInstructions: `${request.systemInstructions || ""}\nOperating Mode: High-precision architectural reasoning, step-by-step derivations, and verified live Search Grounding.`.trim(),
      },
      onChunk
    );
    return {
      ...fallbackStream,
      fallbackUsed: true,
      requestedProvider: "astra",
    };
  }
}

export const astraProvider = new AstraProvider();
