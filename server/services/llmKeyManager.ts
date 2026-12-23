import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import dotenv from "dotenv";
import {
  mergeUniqueSources,
  needsLiveWebForPrompt,
  prepareLivePromptForGemini,
  type LiveSource,
} from "./liveWebGrounding.ts";
import { astraProvider } from "../ai/providers/AstraProvider.ts";
import { claudeProvider } from "../ai/providers/ClaudeProvider.ts";
import { deepseekProvider } from "../ai/providers/DeepSeekProvider.ts";
import { solveUniversalQuery } from "./cognitiveEngine.ts";
import {
  buildGeminiCandidateModels,
  FAST_LIVE_FALLBACK_GEMINI_MODEL,
  getEffectiveCooldownDurationMs,
  getModelTimeoutMs,
  getNativeToolTimeoutMs,
  isModelRateLimited,
  isNativeSearchToolAvailable,
  isSearchToolFallbackError,
  LIVE_FLASH_LITE_POOL,
  LIVE_WORKHORSE_GEMINI_MODEL,
  markModelRateLimited,
  markNativeSearchToolUnavailable,
  PRIMARY_GEMINI_MODEL,
  prioritizeHealthyModels,
  recordLiveModelFailure,
  recordLiveModelSuccess,
  sanitizeGenerateConfig,
  SECONDARY_GEMINI_MODEL,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
  shouldCooldownModel,
  withTimeout,
} from "../ai/quotaGuard.ts";

dotenv.config();

export interface ModelExecutionResult {
  text: string;
  success: boolean;
  latencyMs: number;
  mode: string;
  model: string;
  sources?: Array<{ title: string; uri: string }>;
}

export interface MultiModelExecutionResults {
  claude: ModelExecutionResult;
  gemini: ModelExecutionResult;
  chatgpt: ModelExecutionResult;
  deepseek: ModelExecutionResult;
}

class LLMKeyManager {
  private ai: GoogleGenAI;

  constructor() {
    this.ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY || "",
      apiVersion: "v1beta",
      httpOptions: {
        timeout: 30000,
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }

  public getAI(): GoogleGenAI {
    return this.ai;
  }

  /**
   * Safe execute Gemini with live web intelligence & automatic fallback on quota errors or timeouts
   */
  public async safeGenerate(
    preferredModel: string,
    prompt: string,
    systemInstruction: string,
    useSearch: boolean = true
  ): Promise<{ text: string; modelUsed: string; sources: Array<{ title: string; uri: string }> }> {
    const uniqueModels = prioritizeHealthyModels([
      ...buildGeminiCandidateModels(preferredModel),
      ...LIVE_FLASH_LITE_POOL,
      "gemini-3.5-flash",
    ]);
    const today = new Date().toISOString().split("T")[0];
    const livePrep = await Promise.race([
      prepareLivePromptForGemini(prompt, useSearch),
      new Promise<{
        shouldSearch: boolean;
        enhancedUserText: string;
        liveSources: LiveSource[];
        groundingRule: string;
      }>((resolve) =>
        setTimeout(
          () =>
            resolve({
              shouldSearch: useSearch,
              enhancedUserText: prompt,
              liveSources: [],
              groundingRule: `Today's date is ${today}.`,
            }),
          1_100
        )
      ),
    ]);
    const combinedSystem = [systemInstruction, livePrep.groundingRule].filter(Boolean).join("\n\n");

    const hasHealthyModel = uniqueModels.some((m) => !isModelRateLimited(m));
    const cascadeDeadlineMs = Date.now() + 11_500;
    for (let mIdx = 0; mIdx < uniqueModels.length; mIdx++) {
      if (mIdx > 0 && Date.now() >= cascadeDeadlineMs) break;
      const model = uniqueModels[mIdx];
      if (uniqueModels.length > 1 && hasHealthyModel && isModelRateLimited(model)) continue;
      const tryNativeSearch = livePrep.shouldSearch && isNativeSearchToolAvailable();
      for (const withSearch of tryNativeSearch ? [true, false] : [false]) {
        try {
          const rawConfig: any = {
            systemInstruction: combinedSystem,
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.MINIMAL,
            },
          };

          if (withSearch) {
            rawConfig.tools = [{ googleSearch: {} }];
          }

          if (model === SECONDARY_GEMINI_MODEL) {
            rawConfig.thinkingConfig = {
              thinkingLevel: ThinkingLevel.LOW,
            };
          }

          const config = sanitizeGenerateConfig(model, rawConfig);
          const baseTimeout = withSearch ? getNativeToolTimeoutMs(model) : getModelTimeoutMs(model);
          const remainingBudget = Math.max(2_800, cascadeDeadlineMs - Date.now());
          const stepTimeout =
            mIdx < uniqueModels.length - 1
              ? Math.min(baseTimeout, 6_000, remainingBudget)
              : Math.min(baseTimeout, remainingBudget + 1_500);
          const response: any = await withTimeout(
            this.ai.models.generateContent({
              model,
              contents: withSearch ? prompt : livePrep.enhancedUserText,
              ...(config ? { config } : {}),
            }),
            stepTimeout,
            withSearch ? "SEARCH_TIMEOUT" : "GENERATION_TIMEOUT"
          );

          const text = String(response.text || "").trim();
          const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
          const nativeSources: LiveSource[] = [];

          for (const chunk of rawChunks) {
            if (chunk.web?.uri) {
              nativeSources.push({
                title: chunk.web.title || chunk.web.uri,
                uri: chunk.web.uri,
              });
            }
          }

          if (text) {
            recordLiveModelSuccess(model);
            return {
              text,
              modelUsed: model,
              sources: mergeUniqueSources(nativeSources, livePrep.liveSources),
            };
          }
        } catch (err: any) {
          if (withSearch && isSearchToolFallbackError(err)) {
            markNativeSearchToolUnavailable(undefined, err);
            continue;
          }
          if (shouldCooldownModel(err)) {
            markModelRateLimited(model, getEffectiveCooldownDurationMs(err, model), err);
            recordLiveModelFailure(model);
            break;
          }
        }
      }
    }

    // 2. Live Web Cognitive Engine Fallback (zero redundant second Gemini cascade)
    const cognitive = await solveUniversalQuery(prompt);
    return {
      text: cognitive.text,
      modelUsed: "sarvagya-cognitive-core",
      sources: mergeUniqueSources(cognitive.sources, livePrep.liveSources),
    };
  }

  /**
   * Execute real search-grounded Gemini 3.8 Flash
   */
  public async executeGeminiFlash(prompt: string): Promise<ModelExecutionResult> {
    const start = Date.now();
    try {
      const needsSearch = needsLiveWebForPrompt(prompt);

      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        "You are the flagship Google Gemini Ecosystem intelligence engine within SARVAGYA AI. Provide comprehensive, accurate, rapid, and search-grounded insights.",
        needsSearch
      );

      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: res.modelUsed.includes("resilience") ? "quota_protected_fallback" : "live_gemini_search_grounded",
        model: res.modelUsed,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: `Gemini execution note: ${err.message || String(err)}`,
        success: false,
        latencyMs: Date.now() - start,
        mode: "gemini_error",
        model: PRIMARY_GEMINI_MODEL,
      };
    }
  }

  /**
   * Execute Astra Claude 3.5 Sonnet
   */
  public async executeClaudeSonnet(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    const claudeReady = await claudeProvider.isAvailable();

    if (claudeReady) {
      try {
        const directRes = await claudeProvider.generate({
          message: prompt,
          systemInstructions:
            "You are operating in the Astra Claude Sonnet persona within SARVAGYA AI. Embody Claude's signature traits: extreme intellectual honesty, nuanced analytical balance, clear structured writing, epistemic humility, and constitutional ethical reasoning.",
        });
        if (directRes.executionMode === "ANTHROPIC_MESSAGES_API" && directRes.text) {
          return {
            text: directRes.text,
            success: true,
            latencyMs: directRes.latencyMs || Date.now() - start,
            mode: "live_anthropic_api",
            model: directRes.model,
          };
        }
      } catch (err: any) {
        if (!options.allowFallback) {
          return {
            text: `Anthropic API error: ${err?.message || String(err)}`,
            success: false,
            latencyMs: Date.now() - start,
            mode: "claude_agent_error",
            model: claudeProvider.defaultModel,
          };
        }
      }
    }

    if (!options.allowFallback) {
      return {
        text: "API Key Required (ANTHROPIC_API_KEY): Direct Anthropic credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }

    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        "You are operating in the Astra Claude Sonnet Persona within SARVAGYA AI. Embody Claude's signature traits: extreme intellectual honesty, nuanced analytical balance, clear structured writing, epistemic humility, and constitutional ethical reasoning.",
        true
      );

      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "gemini_claude_constitutional_agent",
        model: `claude-sonnet-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: `Astra Claude execution note: ${err.message || String(err)}`,
        success: false,
        latencyMs: Date.now() - start,
        mode: "claude_agent_error",
        model: claudeProvider.defaultModel,
      };
    }
  }

  /**
   * Execute ChatGPT Omni 4o
   */
  public async executeChatGPTOmni(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    const astraReady = await astraProvider.isAvailable();

    if (astraReady) {
      try {
        const directRes = await astraProvider.generate({
          message: prompt,
          systemInstructions:
            "You are operating in the ChatGPT Omni Persona within SARVAGYA AI. Embody GPT's signature traits: highly structured, direct, pragmatic solutions, bulleted action items, code blocks, and crisp executive clarity.",
        });
        if (directRes.executionMode === "live_openai_api" && directRes.text) {
          return {
            text: directRes.text,
            success: true,
            latencyMs: directRes.latencyMs || Date.now() - start,
            mode: "live_openai_api",
            model: directRes.model,
          };
        }
      } catch (err: any) {
        if (!options.allowFallback) {
          return {
            text: `OpenAI API error: ${err?.message || String(err)}`,
            success: false,
            latencyMs: Date.now() - start,
            mode: "gpt_agent_error",
            model: astraProvider.defaultModel,
          };
        }
      }
    }

    if (!options.allowFallback) {
      return {
        text: "API Key Required (OPENAI_API_KEY): Direct OpenAI credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }

    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        "You are operating in the ChatGPT Omni 4o Persona within SARVAGYA AI. Embody GPT-4o's signature traits: highly structured, direct, pragmatic solutions, bulleted action items, code blocks, and crisp executive clarity.",
        true
      );

      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "gemini_gpt4o_analytical_agent",
        model: `gpt-4o-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: `ChatGPT Omni execution note: ${err.message || String(err)}`,
        success: false,
        latencyMs: Date.now() - start,
        mode: "gpt_agent_error",
        model: astraProvider.defaultModel,
      };
    }
  }

  /**
   * Execute DeepSeek ASI V4
   */
  public async executeDeepSeekASI(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    const deepseekReady = await deepseekProvider.isAvailable();

    if (deepseekReady) {
      try {
        const directRes = await deepseekProvider.generate({
          message: prompt,
          systemInstructions:
            "You are DeepSeek AI within SARVAGYA AI. Provide rigorous mathematical, algorithmic, and first-principles step-by-step reasoning.",
        });
        if (directRes.executionMode === "live_deepseek_api" && directRes.text) {
          return {
            text: directRes.text,
            success: true,
            latencyMs: directRes.latencyMs || Date.now() - start,
            mode: "live_deepseek_api",
            model: directRes.model,
          };
        }
      } catch (err: any) {
        if (!options.allowFallback) {
          return {
            text: `DeepSeek API error: ${err?.message || String(err)}`,
            success: false,
            latencyMs: Date.now() - start,
            mode: "deepseek_error",
            model: deepseekProvider.defaultModel,
          };
        }
      }
    }

    if (!options.allowFallback) {
      return {
        text: "API Key Required (DEEPSEEK_API_KEY): Direct DeepSeek credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }

    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        `[DEEP REASONING STEP-BY-STEP PROOF]\n${prompt}`,
        "You are operating in a DeepSeek-style rigorous mathematical and algorithmic reasoning persona powered by Google Gemini. Break down the core logic, evaluate edge cases, and deliver proof-backed conclusions.",
        true
      );

      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "gemini_deepseek_reasoning_high_thinking",
        model: `deepseek-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: `DeepSeek reasoning note: ${err.message || String(err)}`,
        success: false,
        latencyMs: Date.now() - start,
        mode: "deepseek_error",
        model: "none",
      };
    }
  }

  /**
   * Execute Anthropic Claude Fable 5.2 — Flagship Reasoning & Multimodal Synthesis Profile
   */
  public async executeClaudeFable52(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (await claudeProvider.isAvailable()) {
      try {
        const directRes = await claudeProvider.generate({
          message: prompt,
          systemInstructions:
            "You are Anthropic Claude within SARVAGYA AI. Operate as a flagship reasoning, coding, agentic workflow, and synthesis engine.",
        });
        if (directRes.executionMode === "ANTHROPIC_MESSAGES_API" && directRes.text) {
          return {
            text: directRes.text,
            success: true,
            latencyMs: directRes.latencyMs || Date.now() - start,
            mode: "live_anthropic_api",
            model: directRes.model,
          };
        }
      } catch (err: any) {
        if (!options.allowFallback) {
          return {
            text: `Anthropic API error: ${err?.message || String(err)}`,
            success: false,
            latencyMs: Date.now() - start,
            mode: "claude_error",
            model: claudeProvider.defaultModel,
          };
        }
      }
    }

    if (!options.allowFallback) {
      return {
        text: "API Key Required (ANTHROPIC_API_KEY): Direct Anthropic credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }

    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        "You are operating in an Anthropic Claude synthesis persona powered by Google Gemini. Deliver thorough, structured, verified solutions."
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "gemini_claude_persona_fallback",
        model: `claude-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Claude execution error: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "claude_error",
        model: "none",
      };
    }
  }

  /**
   * Execute Google Gemini 4 Carbon (Live Deep Reasoning & Search Grounding)
   */
  public async executeGemini4Carbon(prompt: string): Promise<ModelExecutionResult> {
    const start = Date.now();
    try {
      const res = await this.safeGenerate(
        "gemini-4-carbon",
        prompt,
        "You are Google Gemini 4 Carbon within SARVAGYA AI. Focus on deep reasoning, STEM rigor, and multimodal analysis with live Google Search grounding. Deliver clear, empirically anchored insights.",
        true
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "live_gemini_4_carbon",
        model: res.modelUsed,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Gemini 4 Carbon: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gemini_error",
        model: "gemini-4-carbon",
      };
    }
  }

  /**
   * Execute Google Gemini 4 Helium (Live High-Output General & Search Grounding)
   */
  public async executeGemini4Helium(prompt: string): Promise<ModelExecutionResult> {
    const start = Date.now();
    try {
      const res = await this.safeGenerate(
        "gemini-4-helium",
        prompt,
        "You are Google Gemini 4 Helium within SARVAGYA AI. Focus on clear, balanced synthesis, long-form answers, and live Google Search grounding.",
        true
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "live_gemini_4_helium",
        model: res.modelUsed,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Gemini 4 Helium: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gemini_error",
        model: "gemini-4-helium",
      };
    }
  }

  /**
   * Execute Google Gemini 3.1 Flash-Lite — Fast Search-Grounded Reasoning Profile
   */
  public async executeGemini31FlashLite(prompt: string): Promise<ModelExecutionResult> {
    const start = Date.now();
    try {
      const res = await this.safeGenerate(
        "gemini-3.1-flash-lite",
        prompt,
        "You are Google Gemini 3.1 Flash-Lite within SARVAGYA AI. Focus on fast, balanced reasoning with live Google Search grounding.",
        true
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "live_gemini_3_1_flash_lite",
        model: res.modelUsed,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Gemini 3.1 Flash-Lite: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gemini_error",
        model: "gemini-3.1-flash-lite",
      };
    }
  }

  /**
   * Execute Anthropic Claude Verification Persona Fallback
   */
  public async executeClaudeMythos52(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (await claudeProvider.isAvailable()) {
      try {
        const directRes = await claudeProvider.generate({
          message: prompt,
          systemInstructions:
            "You are Anthropic Claude within SARVAGYA AI. Focus on deep research synthesis, rigorous factual verification, and exhaustive analytical clarity.",
        });
        if (directRes.executionMode === "ANTHROPIC_MESSAGES_API" && directRes.text) {
          return {
            text: directRes.text,
            success: true,
            latencyMs: directRes.latencyMs || Date.now() - start,
            mode: "live_anthropic_api",
            model: directRes.model,
          };
        }
      } catch (err: any) {
        if (!options.allowFallback) {
          return {
            text: `Anthropic API error: ${err?.message || String(err)}`,
            success: false,
            latencyMs: Date.now() - start,
            mode: "claude_error",
            model: claudeProvider.defaultModel,
          };
        }
      }
    }

    if (!options.allowFallback) {
      return {
        text: "API Key Required (ANTHROPIC_API_KEY): Direct Anthropic credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }

    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        "You are operating in an Anthropic Claude research synthesis persona powered by Google Gemini. Focus on rigorous factual verification and analytical clarity."
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "gemini_claude_persona_fallback",
        model: `claude-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Claude execution error: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "claude_error",
        model: "none",
      };
    }
  }

  /**
   * Execute Google DeepMind Gemini 4 Argon (Live Multimodal & Reasoning)
   */
  public async executeGeminiArgon(prompt: string): Promise<ModelExecutionResult> {
    const start = Date.now();
    try {
      const res = await this.safeGenerate(
        "gemini-4-argon",
        prompt,
        "You are Google Gemini 4 Argon within SARVAGYA AI. Multimodal frontier model with live Google Search grounding.",
        true
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "live_gemini_4_argon",
        model: res.modelUsed,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Gemini 4 Argon: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gemini_error",
        model: "gemini-4-argon",
      };
    }
  }

  /**
   * Execute Google DeepMind Gemini 4 Neon (Live STEM, Coding & Reasoning)
   */
  public async executeGemini4Neon(prompt: string): Promise<ModelExecutionResult> {
    const start = Date.now();
    try {
      const res = await this.safeGenerate(
        "gemini-4-neon",
        prompt,
        "You are Google Gemini 4 Neon within SARVAGYA AI. Focus on analytical reasoning, STEM, coding, and live Google Search grounding.",
        true
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "live_gemini_4_neon",
        model: res.modelUsed,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Gemini 4 Neon: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gemini_error",
        model: "gemini-4-neon",
      };
    }
  }

  /**
   * Execute Google DeepMind Gemini 4 Hydrogen (Frontier Multimodal & Architecture)
   */
  public async executeGemini4Hydrogen(prompt: string): Promise<ModelExecutionResult> {
    const start = Date.now();
    try {
      const res = await this.safeGenerate(
        "gemini-4-hydrogen",
        prompt,
        "You are Google Gemini 4 Hydrogen within SARVAGYA AI. High-capability multimodal model for scientific reasoning, software architecture, and live Google Search grounding.",
        true
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "live_gemini_4_hydrogen",
        model: res.modelUsed,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Gemini 4 Hydrogen: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gemini_error",
        model: "gemini-4-hydrogen",
      };
    }
  }

  /**
   * Execute OpenAI GPT-6 / GPT-6 Astra
   */
  public async executeGPT6Astra(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    try {
      const astraRes = await astraProvider.generate({
        message: prompt,
        reasoningEffort: "high",
        allowFallback: Boolean(options.allowFallback),
        systemInstructions: "You are OpenAI GPT within SARVAGYA AI. Flagship frontier reasoning model with chain-of-thought verification and multi-step agent workflows.",
      });

      if (astraRes.executionMode === "UNCONFIGURED_NOTICE") {
        return {
          text: astraRes.reasoningSummary || "API Key Required (OPENAI_API_KEY): Direct OpenAI credentials are not configured on the server.",
          success: false,
          latencyMs: astraRes.latencyMs || (Date.now() - start),
          mode: "api_key_required",
          model: "none",
        };
      }

      if (astraRes.executionMode === "ERROR") {
        return {
          text: astraRes.reasoningSummary || "OpenAI provider error.",
          success: false,
          latencyMs: astraRes.latencyMs || (Date.now() - start),
          mode: "gpt6_error",
          model: astraRes.model,
        };
      }

      return {
        text: astraRes.text,
        success: true,
        latencyMs: astraRes.latencyMs || (Date.now() - start),
        mode: astraRes.executionMode,
        model: astraRes.model,
        sources: astraRes.sources,
      };
    } catch (err: any) {
      return {
        text: 'OpenAI Astra execution: ' + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: 'gpt_error',
        model: astraProvider.defaultModel,
      };
    }
  }

  /**
   * Execute Anthropic Claude Opus 5.5
   */
  public async executeClaudeOpus(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (await claudeProvider.isAvailable()) {
      try {
        const directRes = await claudeProvider.generate({
          message: prompt,
          systemInstructions:
            "You are Anthropic Claude within SARVAGYA AI. Excel at complex coding, software architecture, and analytical reasoning.",
        });
        if (directRes.executionMode === "ANTHROPIC_MESSAGES_API" && directRes.text) {
          return {
            text: directRes.text,
            success: true,
            latencyMs: directRes.latencyMs || Date.now() - start,
            mode: "live_anthropic_api",
            model: directRes.model,
          };
        }
      } catch (err: any) {
        if (!options.allowFallback) {
          return {
            text: `Anthropic API error: ${err?.message || String(err)}`,
            success: false,
            latencyMs: Date.now() - start,
            mode: "claude_error",
            model: claudeProvider.defaultModel,
          };
        }
      }
    }

    if (!options.allowFallback) {
      return {
        text: "API Key Required (ANTHROPIC_API_KEY): Direct Anthropic credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }

    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        'You are operating in a Claude architecture and structured coding persona powered by Google Gemini.'
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: 'gemini_anthropic_persona_fallback',
        model: `claude-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: 'Claude Opus execution: ' + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: 'claude_error',
        model: 'none',
      };
    }
  }

  /**
   * Execute xAI Grok (Persona Fallback when unconfigured)
   */
  public async executeGrok47(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (!options.allowFallback) {
      return {
        text: "API Key Required (XAI_API_KEY): Direct xAI credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }
    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        'You are operating in a concise, direct, real-time web-grounded persona powered by Google Gemini.',
        true
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: 'gemini_grok_persona_fallback',
        model: `grok-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: 'xAI Grok execution: ' + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: 'grok_error',
        model: 'none',
      };
    }
  }

  /**
   * Execute DeepSeek
   */
  public async executeDeepSeekV4Pro(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (await deepseekProvider.isAvailable()) {
      try {
        const directRes = await deepseekProvider.generate({
          message: prompt,
          systemInstructions:
            "You are DeepSeek within SARVAGYA AI. Deliver rigorous chain-of-thought reasoning, algorithmic precision, and engineering clarity.",
        });
        if (directRes.executionMode === "live_deepseek_api" && directRes.text) {
          return {
            text: directRes.text,
            success: true,
            latencyMs: directRes.latencyMs || Date.now() - start,
            mode: "live_deepseek_api",
            model: directRes.model,
          };
        }
      } catch (err: any) {
        if (!options.allowFallback) {
          return {
            text: `DeepSeek API error: ${err?.message || String(err)}`,
            success: false,
            latencyMs: Date.now() - start,
            mode: "deepseek_error",
            model: deepseekProvider.defaultModel,
          };
        }
      }
    }

    if (!options.allowFallback) {
      return {
        text: "API Key Required (DEEPSEEK_API_KEY): Direct DeepSeek credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }

    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        '[STEP-BY-STEP PROOF] ' + prompt,
        'You are operating in a DeepSeek-style step-by-step analytical reasoning persona powered by Google Gemini.'
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: 'gemini_deepseek_persona_fallback',
        model: `deepseek-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: 'DeepSeek execution: ' + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: 'deepseek_error',
        model: "none",
      };
    }
  }

  /**
   * Execute Meta Llama
   */
  public async executeLlama4Scout(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (!options.allowFallback) {
      return {
        text: "API Key Required (META_LLAMA_GATEWAY_KEY): Direct Llama gateway credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }
    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        'You are operating in a Meta Llama persona powered by Google Gemini.'
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: 'gemini_llama_persona_fallback',
        model: `llama-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: 'Llama execution: ' + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: 'llama_error',
        model: 'none',
      };
    }
  }

  /**
   * Execute Alibaba Qwen
   */
  public async executeQwen38Max(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (!options.allowFallback) {
      return {
        text: "API Key Required (QWEN_API_KEY): Direct Qwen credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }
    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        'You are operating in an Alibaba Qwen persona powered by Google Gemini.'
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: 'gemini_qwen_persona_fallback',
        model: `qwen-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: 'Qwen execution: ' + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: 'qwen_error',
        model: 'none',
      };
    }
  }

  /**
   * Execute Mistral Large
   */
  public async executeMistralLarge3(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (!options.allowFallback) {
      return {
        text: "API Key Required (MISTRAL_API_KEY): Direct Mistral credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }
    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        'You are operating in a Mistral persona powered by Google Gemini.'
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: 'gemini_mistral_persona_fallback',
        model: `mistral-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: 'Mistral execution: ' + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: 'mistral_error',
        model: 'none',
      };
    }
  }

  /**
   * Execute Google Gemini 3 Flash Preview (High-Speed Next-Gen)
   */
  public async executeGemini38Flash(prompt: string): Promise<ModelExecutionResult> {
    const start = Date.now();
    try {
      const res = await this.safeGenerate(
        SECONDARY_WORKHORSE_GEMINI_MODEL,
        prompt,
        "You are Google Gemini 3 Flash Preview within SARVAGYA AI. High-speed, general-purpose multimodal intelligence delivering fast reasoning, concise debugging, multi-step workflows, and live web intelligence.",
        needsLiveWebForPrompt(prompt)
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "live_gemini_3_flash",
        model: res.modelUsed,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Gemini 3 Flash Preview: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gemini_error",
        model: SECONDARY_WORKHORSE_GEMINI_MODEL,
      };
    }
  }

  /**
   * Execute Google Gemini Live
   */
  public async executeGeminiLive(prompt: string): Promise<ModelExecutionResult> {
    const start = Date.now();
    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        "[VOICE-CONVERSATIONAL STREAM] " + prompt,
        "You are Google Gemini Live within SARVAGYA AI. Optimized for low latency conversational interaction.",
        true
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "google_gemini_live",
        model: res.modelUsed,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Gemini Live: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gemini_error",
        model: PRIMARY_GEMINI_MODEL,
      };
    }
  }

  /**
   * Execute Google Gemini 3.5 Flash-Lite (Ultra Low Latency)
   */
  public async executeGemini35FlashLite(prompt: string): Promise<ModelExecutionResult> {
    const start = Date.now();
    try {
      const res = await this.safeGenerate(
        FAST_LIVE_FALLBACK_GEMINI_MODEL,
        prompt,
        "You are Google Gemini 3.5 Flash-Lite within SARVAGYA AI. High-throughput automation model specialized in rapid code generation, structured extraction, and sub-second execution.",
        needsLiveWebForPrompt(prompt)
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "live_gemini_3_5_flash_lite",
        model: res.modelUsed,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Gemini 3.5 Flash-Lite: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gemini_error",
        model: FAST_LIVE_FALLBACK_GEMINI_MODEL,
      };
    }
  }

  /**
   * Execute Zhipu AI GLM-4
   */
  public async executeZhipuGLM(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (!options.allowFallback) {
      return {
        text: "API Key Required (ZHIPU_API_KEY): Direct Zhipu credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }
    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        "You are operating in a Zhipu AI GLM-4 bilingual reasoning and tool-use persona powered by Google Gemini."
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "gemini_glm_persona_fallback",
        model: `glm-4-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "GLM execution: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "glm_error",
        model: "none",
      };
    }
  }

  /**
   * Execute Moonshot AI Kimi
   */
  public async executeMoonshotKimi(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (!options.allowFallback) {
      return {
        text: "API Key Required (MOONSHOT_API_KEY): Direct Moonshot credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }
    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        "You are operating in a Moonshot Kimi long-context persona powered by Google Gemini."
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "gemini_kimi_persona_fallback",
        model: `kimi-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Kimi execution: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "kimi_error",
        model: "none",
      };
    }
  }

  /**
   * Execute OpenAI GPT
   */
  public async executeGPT6Sol(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (await astraProvider.isAvailable()) {
      try {
        const directRes = await astraProvider.generate({
          message: prompt,
          reasoningEffort: "high",
          systemInstructions:
            "You are OpenAI GPT within SARVAGYA AI. Specialize in deliberate multi-step math, science, and structured planning.",
        });
        if (directRes.executionMode === "live_openai_api" && directRes.text) {
          return {
            text: directRes.text,
            success: true,
            latencyMs: directRes.latencyMs || Date.now() - start,
            mode: "live_openai_api",
            model: directRes.model,
          };
        }
      } catch (err: any) {
        if (!options.allowFallback) {
          return {
            text: `OpenAI API error: ${err?.message || String(err)}`,
            success: false,
            latencyMs: Date.now() - start,
            mode: "gpt6_error",
            model: astraProvider.defaultModel,
          };
        }
      }
    }

    if (!options.allowFallback) {
      return {
        text: "API Key Required (OPENAI_API_KEY): Direct OpenAI credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }

    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        "You are operating in an OpenAI reasoning persona powered by Google Gemini."
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "gemini_openai_persona_fallback",
        model: `openai-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "OpenAI execution: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gpt6_error",
        model: "none",
      };
    }
  }

  /**
   * Execute OpenAI GPT Visual / Writing
   */
  public async executeGPT61Terra(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (await astraProvider.isAvailable()) {
      try {
        const directRes = await astraProvider.generate({
          message: prompt,
          systemInstructions:
            "You are OpenAI GPT within SARVAGYA AI. Excel at reasoning, structured writing, and multi-modal synthesis.",
        });
        if (directRes.executionMode === "live_openai_api" && directRes.text) {
          return {
            text: directRes.text,
            success: true,
            latencyMs: directRes.latencyMs || Date.now() - start,
            mode: "live_openai_api",
            model: directRes.model,
          };
        }
      } catch (err: any) {
        if (!options.allowFallback) {
          return {
            text: `OpenAI API error: ${err?.message || String(err)}`,
            success: false,
            latencyMs: Date.now() - start,
            mode: "gpt6_error",
            model: astraProvider.defaultModel,
          };
        }
      }
    }

    if (!options.allowFallback) {
      return {
        text: "API Key Required (OPENAI_API_KEY): Direct OpenAI credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }

    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        "You are operating in an OpenAI writing persona powered by Google Gemini."
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "gemini_openai_persona_fallback",
        model: `openai-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "OpenAI execution: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gpt6_error",
        model: "none",
      };
    }
  }

  /**
   * Execute OpenAI Scientific & Biomedical
   */
  public async executeGPTRosalind(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (await astraProvider.isAvailable()) {
      try {
        const directRes = await astraProvider.generate({
          message: prompt,
          systemInstructions:
            "You are OpenAI GPT within SARVAGYA AI. Provide rigorous biomedical, molecular biology, and scientific research analysis.",
        });
        if (directRes.executionMode === "live_openai_api" && directRes.text) {
          return {
            text: directRes.text,
            success: true,
            latencyMs: directRes.latencyMs || Date.now() - start,
            mode: "live_openai_api",
            model: directRes.model,
          };
        }
      } catch (err: any) {
        if (!options.allowFallback) {
          return {
            text: `OpenAI API error: ${err?.message || String(err)}`,
            success: false,
            latencyMs: Date.now() - start,
            mode: "gpt_error",
            model: astraProvider.defaultModel,
          };
        }
      }
    }

    if (!options.allowFallback) {
      return {
        text: "API Key Required (OPENAI_API_KEY): Direct OpenAI credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }

    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        "You are operating in a scientific biomedical research persona powered by Google Gemini.",
        true
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "gemini_openai_persona_fallback",
        model: `openai-scientific-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "OpenAI Scientific execution: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gpt_error",
        model: "none",
      };
    }
  }

  /**
   * Execute Anthropic Claude Safety & Cyber
   */
  public async executeClaudeFable(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (await claudeProvider.isAvailable()) {
      try {
        const directRes = await claudeProvider.generate({
          message: prompt,
          systemInstructions:
            "You are Anthropic Claude within SARVAGYA AI. Focus on constitutional safety, security analysis, and deep algorithmic synthesis.",
        });
        if (directRes.executionMode === "ANTHROPIC_MESSAGES_API" && directRes.text) {
          return {
            text: directRes.text,
            success: true,
            latencyMs: directRes.latencyMs || Date.now() - start,
            mode: "live_anthropic_api",
            model: directRes.model,
          };
        }
      } catch (err: any) {
        if (!options.allowFallback) {
          return {
            text: `Anthropic API error: ${err?.message || String(err)}`,
            success: false,
            latencyMs: Date.now() - start,
            mode: "claude_error",
            model: claudeProvider.defaultModel,
          };
        }
      }
    }

    if (!options.allowFallback) {
      return {
        text: "API Key Required (ANTHROPIC_API_KEY): Direct Anthropic credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }

    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        "You are operating in an Anthropic Claude safety & algorithmic synthesis persona powered by Google Gemini."
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "gemini_claude_persona_fallback",
        model: `claude-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Claude execution: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "claude_error",
        model: "none",
      };
    }
  }

  /**
   * Execute Anthropic Claude Haiku
   */
  public async executeClaudeHaiku(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<ModelExecutionResult> {
    const start = Date.now();
    if (await claudeProvider.isAvailable()) {
      try {
        const directRes = await claudeProvider.generate({
          message: prompt,
          systemInstructions:
            "You are Anthropic Claude within SARVAGYA AI. Provide crisp, low-latency, accurate assistance.",
        });
        if (directRes.executionMode === "ANTHROPIC_MESSAGES_API" && directRes.text) {
          return {
            text: directRes.text,
            success: true,
            latencyMs: directRes.latencyMs || Date.now() - start,
            mode: "live_anthropic_api",
            model: directRes.model,
          };
        }
      } catch (err: any) {
        if (!options.allowFallback) {
          return {
            text: `Anthropic API error: ${err?.message || String(err)}`,
            success: false,
            latencyMs: Date.now() - start,
            mode: "claude_error",
            model: claudeProvider.defaultModel,
          };
        }
      }
    }

    if (!options.allowFallback) {
      return {
        text: "API Key Required (ANTHROPIC_API_KEY): Direct Anthropic credentials are not configured on the server.",
        success: false,
        latencyMs: Date.now() - start,
        mode: "api_key_required",
        model: "none",
      };
    }

    try {
      const res = await this.safeGenerate(
        PRIMARY_GEMINI_MODEL,
        prompt,
        "You are operating in an Anthropic Claude Haiku concise persona powered by Google Gemini."
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "gemini_claude_persona_fallback",
        model: `claude-haiku-persona via ${res.modelUsed}`,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Claude Haiku execution: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "claude_error",
        model: "none",
      };
    }
  }

  /**
   * Execute Google Gemini Deep Reasoning (3 Flash Preview / 3.1 Pro Fallback)
   */
  public async executeGemini3DeepThink(prompt: string): Promise<ModelExecutionResult> {
    const start = Date.now();
    try {
      const res = await this.safeGenerate(
        SECONDARY_WORKHORSE_GEMINI_MODEL,
        prompt,
        "You are Google Gemini Deep Reasoning within SARVAGYA AI, performing first-principles scientific, mathematical, and algorithmic reasoning.",
        true
      );
      return {
        text: res.text,
        success: true,
        latencyMs: Date.now() - start,
        mode: "live_gemini_deep_reasoning",
        model: res.modelUsed,
        sources: res.sources,
      };
    } catch (err: any) {
      return {
        text: "Gemini Deep Reasoning: " + (err.message || String(err)),
        success: false,
        latencyMs: Date.now() - start,
        mode: "gemini_error",
        model: SECONDARY_WORKHORSE_GEMINI_MODEL,
      };
    }
  }


  public async executeAllPremierModels(
    prompt: string,
    options: { allowFallback?: boolean } = {}
  ): Promise<MultiModelExecutionResults> {
    const [geminiResult, claudeResult, chatgptResult, deepseekResult] = await Promise.allSettled([
      this.executeGeminiFlash(prompt),
      this.executeClaudeSonnet(prompt, options),
      this.executeChatGPTOmni(prompt, options),
      this.executeDeepSeekASI(prompt, options),
    ]);

    const gemini: ModelExecutionResult =
      geminiResult.status === "fulfilled"
        ? geminiResult.value
        : {
            text: "Gemini execution delayed.",
            success: false,
            latencyMs: 0,
            mode: "error",
            model: PRIMARY_GEMINI_MODEL,
          };

    const claude: ModelExecutionResult =
      claudeResult.status === "fulfilled"
        ? claudeResult.value
        : {
            text: "Claude execution delayed.",
            success: false,
            latencyMs: 0,
            mode: "error",
            model: "none",
          };

    const chatgpt: ModelExecutionResult =
      chatgptResult.status === "fulfilled"
        ? chatgptResult.value
        : {
            text: "OpenAI execution delayed.",
            success: false,
            latencyMs: 0,
            mode: "error",
            model: "none",
          };

    const deepseek: ModelExecutionResult =
      deepseekResult.status === "fulfilled"
        ? deepseekResult.value
        : {
            text: "DeepSeek execution delayed.",
            success: false,
            latencyMs: 0,
            mode: "error",
            model: "none",
          };

    return { claude, gemini, chatgpt, deepseek };
  }
}

export const llmKeyManager = new LLMKeyManager();
