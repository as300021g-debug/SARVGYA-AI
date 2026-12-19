// ============================================================================
// SARVAGYA AI — DEEPSEEK PROVIDER (`server/ai/providers/DeepSeekProvider.ts`)
// Connects natively to DeepSeek OpenAI-compatible Chat & Reasoner APIs
// ============================================================================

import { geminiProvider } from "./GeminiProvider.ts";
import {
  getApiKeyValidation,
  isLikelyValidApiKey,
  PRIMARY_GEMINI_MODEL,
  sanitizeDeepSeekModel,
} from "../quotaGuard.ts";
import { validateHttpsUrl } from "../../../src/lib/envConfigUtils.ts";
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

function resolveDeepSeekBaseUrl(): {
  valid: boolean;
  url: string;
  status: "VALID" | "PLACEHOLDER_VALUE" | "INVALID_CONFIGURATION";
  reason?: string;
} {
  const raw = String(process.env.DEEPSEEK_BASE_URL || "").trim();
  if (!raw) {
    return { valid: true, url: "https://api.deepseek.com", status: "VALID" };
  }
  const checked = validateHttpsUrl(raw, "DEEPSEEK_BASE_URL");
  if (checked.status === "VALID" && checked.url) {
    return { valid: true, url: checked.url.replace(/\/+$/, ""), status: "VALID" };
  }
  return {
    valid: false,
    url: "",
    status: checked.status === "PLACEHOLDER_VALUE" ? "PLACEHOLDER_VALUE" : "INVALID_CONFIGURATION",
    reason: checked.reason || "DEEPSEEK_BASE_URL is invalid.",
  };
}

export class DeepSeekProvider implements AIProvider {
  public readonly name: AIProviderName = "deepseek";
  public readonly defaultModel: string = sanitizeDeepSeekModel(process.env.DEEPSEEK_MODEL);

  private apiKey: string = "";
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
    const key = (customKey || process.env.DEEPSEEK_API_KEY || "").trim();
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
    if (isLikelyValidApiKey(key, "deepseek") && !this.authFailed) {
      this.apiKey = key;
      this.apiKeyPresent = true;
    } else {
      this.apiKey = "";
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
    const baseCfg = resolveDeepSeekBaseUrl();
    if (!this.apiKeyPresent || !this.apiKey || this.authFailed || !baseCfg.valid) {
      return {
        models: [],
        verified: false,
        error: !baseCfg.valid
          ? baseCfg.reason || "Invalid DEEPSEEK_BASE_URL"
          : this.authFailed
          ? "DeepSeek authentication failed"
          : "DEEPSEEK_API_KEY not configured",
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
      const res = await fetch(`${baseCfg.url}/models`, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
        signal: AbortSignal.timeout(4500),
      });
      this.catalogCheckedAt = Date.now();
      this.reachable = true;
      if (res.status === 401 || res.status === 403) {
        this.authFailed = true;
        this.apiKeyPresent = false;
        this.catalogVerified = false;
        this.lastError = `Authentication failed (${res.status})`;
        return { models: [], verified: false, error: this.lastError };
      }
      if (!res.ok) {
        this.catalogVerified = false;
        this.lastError = `DeepSeek /models HTTP ${res.status}`;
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
        this.lastError = "DeepSeek /models returned zero models";
      }
    } catch (err: any) {
      this.catalogCheckedAt = Date.now();
      this.catalogVerified = false;
      this.reachable = false;
      this.lastError = err?.message || "Catalog probe timed out";
    }
    return {
      models: [...this.discoveredModels],
      verified: this.catalogVerified,
      ...(this.lastError ? { error: this.lastError } : {}),
    };
  }

  private resolveTargetModel(
    requested?: string,
    allowSubstitute = true
  ): { model: string; inCatalog: boolean; catalogChecked: boolean } {
    const raw = String(requested || "").trim().toLowerCase();
    const target =
      raw.includes("reasoner") || raw.includes("r1")
        ? "deepseek-reasoner"
        : raw === "deepseek-chat"
        ? "deepseek-chat"
        : this.defaultModel;

    if (!this.catalogVerified || this.discoveredModels.length === 0) {
      return { model: target, inCatalog: false, catalogChecked: false };
    }
    if (this.discoveredModels.includes(target)) {
      return { model: target, inCatalog: true, catalogChecked: true };
    }
    if (!allowSubstitute) {
      return { model: target, inCatalog: false, catalogChecked: true };
    }
    const sub = this.discoveredModels.includes(this.defaultModel)
      ? this.defaultModel
      : this.discoveredModels[0];
    return {
      model: sub,
      inCatalog: Boolean(sub),
      catalogChecked: true,
    };
  }

  public async getDetailedAvailability(requestedModel?: string): Promise<DetailedAvailability> {
    const nowIso = new Date().toISOString();
    const available = await this.isAvailable();
    if (available && !this.catalogCheckedAt) {
      await this.listCatalogModels(false);
    }
    const resolved = this.resolveTargetModel(requestedModel, true);
    const keyValidation = getApiKeyValidation(this.lastKeySeen, "deepseek");
    const baseCfg = resolveDeepSeekBaseUrl();
    const keyConfigured = keyValidation.valid && baseCfg.valid;

    let state: ConnectivityState = "UNAVAILABLE";
    if (!keyValidation.valid) {
      state =
        keyValidation.status === "PLACEHOLDER_VALUE"
          ? "PLACEHOLDER_VALUE"
          : keyValidation.status === "INVALID_CONFIGURATION"
          ? "INVALID_CONFIGURATION"
          : "CONFIGURATION_REQUIRED";
    } else if (!baseCfg.valid) {
      state =
        baseCfg.status === "PLACEHOLDER_VALUE"
          ? "PLACEHOLDER_VALUE"
          : "INVALID_CONFIGURATION";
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
      provider: "deepseek",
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
      lastError: (!keyValidation.valid ? keyValidation.reason : !baseCfg.valid ? baseCfg.reason : this.lastError) || null,
    };
  }

  public async getHealth(): Promise<ProviderHealth> {
    const detailed = await this.getDetailedAvailability();
    return {
      provider: "deepseek",
      name: "DeepSeek AI (Chat & Reasoner)",
      isConfigured: detailed.keyConfigured && !this.authFailed,
      isHealthy: detailed.state === "CONNECTED",
      state: detailed.state,
      preferredModel: detailed.activeModel,
      supportedCapabilities: [
        "moe_reasoning",
        "step_by_step_chain_of_thought",
        "deep_coding",
        "mathematics",
        "streaming",
      ],
      catalogVerified: this.catalogVerified,
      discoveredModels: this.discoveredModels.slice(0, 12),
      lastError: detailed.lastError || this.lastError,
      lastChecked: detailed.lastCheckedAt,
      detailedAvailability: detailed,
      statusMessage: !detailed.keyConfigured
        ? detailed.state === "PLACEHOLDER_VALUE"
          ? `DeepSeek config uses placeholder value (${detailed.lastError || "replace with real credential"})`
          : detailed.state === "INVALID_CONFIGURATION"
          ? `DeepSeek configuration invalid (${detailed.lastError || "check DEEPSEEK_API_KEY / DEEPSEEK_BASE_URL"})`
          : "DEEPSEEK_API_KEY not configured on server. Direct DeepSeek execution requires an API key (or explicit Gemini persona opt-in)."
        : this.authFailed
        ? "Server DEEPSEEK_API_KEY failed authentication (401/403). Direct DeepSeek execution is unavailable."
        : detailed.state === "CONNECTED"
        ? `Connected to DeepSeek API (${detailed.activeModel} verified in live catalog)`
        : detailed.lastError || `DeepSeek key configured (${detailed.activeModel}); live verification pending`,
    };
  }

  private buildMessages(request: AIRequest): Array<{ role: "system" | "user" | "assistant"; content: string }> {
    const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [];
    if (request.systemInstructions) {
      messages.push({ role: "system", content: request.systemInstructions });
    }
    if (request.context && request.context.length > 0) {
      for (const c of request.context) {
        if (!c.content) continue;
        messages.push({
          role: c.role === "model" ? "assistant" : (c.role as "user" | "assistant" | "system"),
          content: c.content,
        });
      }
    }
    messages.push({ role: "user", content: request.message });
    return messages;
  }

  private classifyApiFailure(status: number, message: string): void {
    const lower = message.toLowerCase();
    if (
      status === 401 ||
      status === 403 ||
      lower.includes("authentication") ||
      lower.includes("invalid api key")
    ) {
      this.authFailed = true;
      this.apiKeyPresent = false;
      this.apiKey = "";
    }
    this.lastError = message || `HTTP ${status}`;
  }

  public async generate(request: AIRequest): Promise<AIResult> {
    const start = Date.now();
    this.refreshClient();
    const hadKey = Boolean(this.apiKeyPresent && this.apiKey && !this.authFailed);
    const resolved = this.resolveTargetModel(request.model, Boolean(request.allowFallback));
    const model = resolved.model;

    const baseCfg = resolveDeepSeekBaseUrl();
    if (this.apiKeyPresent && this.apiKey && !this.authFailed && baseCfg.valid) {
      if (resolved.catalogChecked && !resolved.inCatalog && !request.allowFallback) {
        return {
          provider: "deepseek",
          model,
          text: "",
          latencyMs: Date.now() - start,
          executionMode: "ERROR",
          requestedProvider: "deepseek",
          fallbackUsed: false,
          reasoningSummary: `Requested model '${model}' is not present in your verified DeepSeek catalog.`,
        };
      }
      try {
        const res = await fetch(`${baseCfg.url}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: this.buildMessages(request),
            ...(typeof request.temperature === "number" ? { temperature: request.temperature } : {}),
            ...(typeof request.maxOutputTokens === "number" ? { max_tokens: request.maxOutputTokens } : {}),
            stream: false,
          }),
          signal: AbortSignal.timeout(25000),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          this.classifyApiFailure(res.status, errText || `HTTP ${res.status}`);
          throw new Error(`DeepSeek HTTP ${res.status}: ${errText.slice(0, 200)}`);
        }

        const json: any = await res.json();
        const reply = String(json?.choices?.[0]?.message?.content || "");
        const usage = json?.usage;
        this.lastError = undefined;
        this.reachable = true;
        this.generationSucceeded = true;
        this.lastSuccessAt = new Date().toISOString();

        return {
          provider: "deepseek",
          model: json?.model || model,
          text: reply,
          responseId: json?.id,
          usage: {
            inputTokens: usage?.prompt_tokens,
            outputTokens: usage?.completion_tokens,
            totalTokens: usage?.total_tokens,
          },
          latencyMs: Date.now() - start,
          executionMode: "live_deepseek_api",
          reasoningSummary: `DeepSeek ${json?.model || model} executed natively via DeepSeek API`,
        };
      } catch (err: any) {
        const msg = String(err?.message || err || "DeepSeek request failed");
        this.lastError = msg;
        console.warn(`[DeepSeekProvider] DeepSeek error: ${msg}`);
      }
    }

    if (!request.allowFallback) {
      const unconfigured = !hadKey || this.authFailed || !this.apiKeyPresent;
      return {
        provider: "deepseek",
        model,
        text: "",
        latencyMs: Date.now() - start,
        executionMode: unconfigured ? "UNCONFIGURED_NOTICE" : "ERROR",
        requestedProvider: "deepseek",
        fallbackUsed: false,
        reasoningSummary: unconfigured
          ? this.authFailed
            ? "DEEPSEEK_API_KEY failed authentication (401/403)."
            : "DEEPSEEK_API_KEY is not configured on the server."
          : `DeepSeek execution failed: ${this.lastError || "Unknown error"}`,
      };
    }

    const fallbackRes = await geminiProvider.generate({
      ...request,
      model: PRIMARY_GEMINI_MODEL,
      reasoningEffort: request.reasoningEffort || "high",
      systemInstructions: `${request.systemInstructions || ""}\nOperating Mode: Step-by-step Mixture-of-Experts analytical verification via Gemini persona fallback.`.trim(),
    });
    return {
      ...fallbackRes,
      fallbackUsed: true,
      requestedProvider: "deepseek",
    };
  }

  public async generateStream(
    request: AIRequest,
    onChunk: (chunk: AIStreamChunk) => void
  ): Promise<AIResult> {
    const start = Date.now();
    const requestId = request.requestId || `req-deepseek-${Date.now()}`;
    this.refreshClient();
    const hadKey = Boolean(this.apiKeyPresent && this.apiKey && !this.authFailed);
    const resolved = this.resolveTargetModel(request.model, Boolean(request.allowFallback));
    const model = resolved.model;
    let sequence = 0;

    const baseCfg = resolveDeepSeekBaseUrl();
    if (this.apiKeyPresent && this.apiKey && !this.authFailed && baseCfg.valid) {
      if (resolved.catalogChecked && !resolved.inCatalog && !request.allowFallback) {
        const reason = `Requested model '${model}' is not present in your verified DeepSeek catalog.`;
        onChunk({
          requestId,
          sequence: 1,
          provider: "deepseek",
          model,
          isComplete: true,
          error: reason,
        });
        return {
          provider: "deepseek",
          model,
          text: "",
          latencyMs: Date.now() - start,
          executionMode: "ERROR",
          requestedProvider: "deepseek",
          fallbackUsed: false,
          reasoningSummary: reason,
        };
      }
      try {
        const res = await fetch(`${baseCfg.url}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: this.buildMessages(request),
            ...(typeof request.temperature === "number" ? { temperature: request.temperature } : {}),
            ...(typeof request.maxOutputTokens === "number" ? { max_tokens: request.maxOutputTokens } : {}),
            stream: true,
          }),
          signal: AbortSignal.timeout(30000),
        });

        if (!res.ok || !res.body) {
          const errText = await res.text().catch(() => "");
          this.classifyApiFailure(res.status, errText || `HTTP ${res.status}`);
          throw new Error(`DeepSeek stream HTTP ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let accumulated = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (payload === "[DONE]") continue;
            try {
              const parsed = JSON.parse(payload);
              const delta = parsed?.choices?.[0]?.delta?.content || "";
              if (delta) {
                accumulated += delta;
                sequence++;
                onChunk({
                  requestId,
                  sequence,
                  provider: "deepseek",
                  model,
                  token: delta,
                });
              }
            } catch {}
          }
        }

        onChunk({
          requestId,
          sequence: sequence + 1,
          provider: "deepseek",
          model,
          isComplete: true,
        });
        this.lastError = undefined;
        this.reachable = true;
        this.generationSucceeded = true;
        this.lastSuccessAt = new Date().toISOString();

        return {
          provider: "deepseek",
          model,
          text: accumulated,
          latencyMs: Date.now() - start,
          executionMode: "live_deepseek_api_stream",
        };
      } catch (err: any) {
        const msg = String(err?.message || err || "DeepSeek stream failed");
        this.lastError = msg;
        console.warn(`[DeepSeekProvider] DeepSeek stream error: ${msg}`);
      }
    }

    if (!request.allowFallback) {
      const unconfigured = !hadKey || this.authFailed || !this.apiKeyPresent;
      const reason = unconfigured
        ? this.authFailed
          ? "DEEPSEEK_API_KEY failed authentication (401/403)."
          : "DEEPSEEK_API_KEY is not configured on the server."
        : `DeepSeek stream failed: ${this.lastError || "Unknown error"}`;
      onChunk({
        requestId,
        sequence: 1,
        provider: "deepseek",
        model,
        isComplete: true,
        error: reason,
      });
      return {
        provider: "deepseek",
        model,
        text: "",
        latencyMs: Date.now() - start,
        executionMode: unconfigured ? "UNCONFIGURED_NOTICE" : "ERROR",
        requestedProvider: "deepseek",
        fallbackUsed: false,
        reasoningSummary: reason,
      };
    }

    const fallbackStream = await geminiProvider.generateStream(
      {
        ...request,
        model: PRIMARY_GEMINI_MODEL,
        reasoningEffort: request.reasoningEffort || "high",
      },
      onChunk
    );
    return {
      ...fallbackStream,
      fallbackUsed: true,
      requestedProvider: "deepseek",
    };
  }
}

export const deepseekProvider = new DeepSeekProvider();
