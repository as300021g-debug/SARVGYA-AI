import type { Request, Response } from "express";
import { llmKeyManager } from "../services/llmKeyManager.ts";
import { solveUniversalQuery } from "../services/cognitiveEngine.ts";
import { astraProvider } from "../ai/providers/AstraProvider.ts";
import { claudeProvider } from "../ai/providers/ClaudeProvider.ts";
import { deepseekProvider } from "../ai/providers/DeepSeekProvider.ts";
import { isLikelyValidApiKey } from "../ai/quotaGuard.ts";
import { enrichPromptWithLiveWeb, extractUrlsFromText, mergeUniqueSources } from "../services/liveWebGrounding.ts";

export async function handleFullSystemOrchestration(req: Request, res: Response) {
  const { prompt, selectedModule, category = "frontier", allowPersonaFallback = false } = req.body || {};

  if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
    return res.status(400).json({ error: "Prompt input is required" });
  }

  const rawPrompt = prompt.trim();
  const webEnrichment = await enrichPromptWithLiveWeb(rawPrompt, { enableSearch: true, maxUrls: 2 }).catch(() => null);
  const cleanPrompt = webEnrichment?.enrichedPrompt || rawPrompt;
  const sharedUrlSources = webEnrichment?.fetchedSources || [];
  const allowFallback = Boolean(allowPersonaFallback);
  const startTime = Date.now();

  try {
    const [hasOpenAI, hasAnthropic, hasDeepSeek] = await Promise.all([
      astraProvider.isAvailable(),
      claudeProvider.isAvailable(),
      deepseekProvider.isAvailable(),
    ]);

    const makeUnconfiguredSlot = (name: string, slug: string, provider: string, envKey: string) =>
      Promise.resolve({
        name,
        slug,
        provider,
        result: {
          text: `API Key Required (${envKey}): Direct provider credentials are not configured on the server. Enable "Allow Gemini Persona Fallback" if you explicitly want Google Gemini to emulate this model's style.`,
          success: false,
          latencyMs: 0,
          mode: "api_key_required",
          model: "none",
        },
      });

    let tasks: Array<Promise<{ name: string; slug: string; provider: string; result: any }>> = [];
    const modelMeta: Array<{ name: string; slug: string; provider: string }> = [];

    const queueSlot = (
      name: string,
      slug: string,
      provider: string,
      exec: () => Promise<any>
    ): Promise<{ name: string; slug: string; provider: string; result: any }> => {
      modelMeta.push({ name, slug, provider });
      return exec().then((r) => ({ name, slug, provider, result: r }));
    };

    const queueUnconfiguredSlot = (
      name: string,
      slug: string,
      provider: string,
      envKey: string
    ): Promise<{ name: string; slug: string; provider: string; result: any }> => {
      modelMeta.push({ name, slug, provider });
      return makeUnconfiguredSlot(name, slug, provider, envKey);
    };

    if (category === "all_in_one" || category === "gemini_family") {
      tasks = [
        queueSlot("Gemini 4 Hydrogen", "google/gemini-4-hydrogen", "Google DeepMind · Frontier Reasoning & Search", () =>
          llmKeyManager.executeGeminiArgon(cleanPrompt)
        ),
        queueSlot("Gemini 3.1 Flash-Lite", "google/gemini-3.1-flash-lite", "Google DeepMind · Balanced Grounded Search", () =>
          llmKeyManager.executeGemini4Carbon(cleanPrompt)
        ),
        queueSlot("Gemini 3 Flash Preview", "google/gemini-3-flash-preview", "Google DeepMind · Next-Gen Flash", () =>
          llmKeyManager.executeGemini38Flash(cleanPrompt)
        ),
        queueSlot("Gemini 3.5 Flash-Lite", "google/gemini-3.5-flash-lite", "Google DeepMind · High-Throughput STEM", () =>
          llmKeyManager.executeGemini35FlashLite(cleanPrompt)
        ),
        queueSlot("Gemini Flash-Lite Latest", "google/gemini-flash-lite-latest", "Google DeepMind · Low-Latency Search Engine", () =>
          llmKeyManager.executeGeminiFlash(cleanPrompt)
        ),
      ];
    } else if (category === "gpt_family") {
      tasks =
        hasOpenAI || allowFallback
          ? [
              queueSlot("OpenAI GPT-4o", "openai/gpt-4o", "OpenAI (Multimodal Flagship)", () =>
                llmKeyManager.executeGPT6Astra(cleanPrompt, { allowFallback })
              ),
              queueSlot("OpenAI o3-mini", "openai/o3-mini", "OpenAI (STEM & Reasoning)", () =>
                llmKeyManager.executeGPT6Sol(cleanPrompt, { allowFallback })
              ),
              queueSlot("OpenAI GPT-4.1", "openai/gpt-4.1", "OpenAI (Coding & Long Context)", () =>
                llmKeyManager.executeGPT61Terra(cleanPrompt, { allowFallback })
              ),
              queueSlot("OpenAI GPT-4o Mini", "openai/gpt-4o-mini", "OpenAI (Fast Efficiency)", () =>
                llmKeyManager.executeGPTRosalind(cleanPrompt, { allowFallback })
              ),
            ]
          : [
              queueUnconfiguredSlot("OpenAI GPT-4o", "openai/gpt-4o", "OpenAI (Multimodal Flagship)", "OPENAI_API_KEY"),
              queueUnconfiguredSlot("OpenAI o3-mini", "openai/o3-mini", "OpenAI (STEM & Reasoning)", "OPENAI_API_KEY"),
              queueUnconfiguredSlot("OpenAI GPT-4.1", "openai/gpt-4.1", "OpenAI (Coding & Long Context)", "OPENAI_API_KEY"),
              queueUnconfiguredSlot("OpenAI GPT-4o Mini", "openai/gpt-4o-mini", "OpenAI (Fast Efficiency)", "OPENAI_API_KEY"),
            ];
    } else if (category === "claude_family") {
      tasks =
        hasAnthropic || allowFallback
          ? [
              queueSlot("Claude Sonnet 4", "anthropic/claude-sonnet-4-20250514", "Anthropic (Flagship Coding & Prose)", () =>
                llmKeyManager.executeClaudeSonnet(cleanPrompt, { allowFallback })
              ),
              queueSlot("Claude 3.7 Sonnet", "anthropic/claude-3-7-sonnet-20250219", "Anthropic (Hybrid Extended Reasoning)", () =>
                llmKeyManager.executeClaudeOpus(cleanPrompt, { allowFallback })
              ),
              queueSlot("Claude Opus 4", "anthropic/claude-opus-4-20250514", "Anthropic (Deep Architecture)", () =>
                llmKeyManager.executeClaudeFable(cleanPrompt, { allowFallback })
              ),
              queueSlot("Claude 3.5 Haiku", "anthropic/claude-3-5-haiku-20241022", "Anthropic (Low-Latency Tier)", () =>
                llmKeyManager.executeClaudeHaiku(cleanPrompt, { allowFallback })
              ),
            ]
          : [
              queueUnconfiguredSlot("Claude Sonnet 4", "anthropic/claude-sonnet-4-20250514", "Anthropic (Flagship Coding & Prose)", "ANTHROPIC_API_KEY"),
              queueUnconfiguredSlot("Claude 3.7 Sonnet", "anthropic/claude-3-7-sonnet-20250219", "Anthropic (Hybrid Extended Reasoning)", "ANTHROPIC_API_KEY"),
              queueUnconfiguredSlot("Claude Opus 4", "anthropic/claude-opus-4-20250514", "Anthropic (Deep Architecture)", "ANTHROPIC_API_KEY"),
              queueUnconfiguredSlot("Claude 3.5 Haiku", "anthropic/claude-3-5-haiku-20241022", "Anthropic (Low-Latency Tier)", "ANTHROPIC_API_KEY"),
            ];
    } else if (category === "open_weights") {
      tasks = [
        hasDeepSeek || allowFallback
          ? queueSlot("DeepSeek Chat (V3)", "deepseek/deepseek-chat", "DeepSeek AI", () =>
              llmKeyManager.executeDeepSeekV4Pro(cleanPrompt, { allowFallback })
            )
          : queueUnconfiguredSlot("DeepSeek Chat (V3)", "deepseek/deepseek-chat", "DeepSeek AI", "DEEPSEEK_API_KEY"),
        allowFallback
          ? queueSlot("Meta Llama 4 Scout", "meta/llama-4-scout", "Meta AI", () =>
              llmKeyManager.executeLlama4Scout(cleanPrompt, { allowFallback })
            )
          : queueUnconfiguredSlot("Meta Llama 4 Scout", "meta/llama-4-scout", "Meta AI", "META_LLAMA_GATEWAY_KEY"),
        allowFallback
          ? queueSlot("Alibaba Qwen 2.5 72B", "alibaba/qwen-2.5-72b", "Alibaba Cloud", () =>
              llmKeyManager.executeQwen38Max(cleanPrompt, { allowFallback })
            )
          : queueUnconfiguredSlot("Alibaba Qwen 2.5 72B", "alibaba/qwen-2.5-72b", "Alibaba Cloud", "QWEN_API_KEY"),
        allowFallback
          ? queueSlot("Zhipu AI GLM-4 Plus", "zhipu/glm-4-plus", "Zhipu AI (Z.ai)", () =>
              llmKeyManager.executeZhipuGLM(cleanPrompt, { allowFallback })
            )
          : queueUnconfiguredSlot("Zhipu AI GLM-4 Plus", "zhipu/glm-4-plus", "Zhipu AI (Z.ai)", "ZHIPU_API_KEY"),
        allowFallback
          ? queueSlot("Moonshot Kimi Latest", "moonshot/kimi-latest", "Moonshot AI", () =>
              llmKeyManager.executeMoonshotKimi(cleanPrompt, { allowFallback })
            )
          : queueUnconfiguredSlot("Moonshot Kimi Latest", "moonshot/kimi-latest", "Moonshot AI", "MOONSHOT_API_KEY"),
        allowFallback
          ? queueSlot("Mistral Large Latest", "mistral/mistral-large-latest", "Mistral AI", () =>
              llmKeyManager.executeMistralLarge3(cleanPrompt, { allowFallback })
            )
          : queueUnconfiguredSlot("Mistral Large Latest", "mistral/mistral-large-latest", "Mistral AI", "MISTRAL_API_KEY"),
      ];
    } else if (category === "benchmark_champions" || category === "frontier") {
      tasks = [
        queueSlot("Gemini 4 Hydrogen", "google/gemini-4-hydrogen", "Google DeepMind (Live Configured)", () =>
          llmKeyManager.executeGeminiArgon(cleanPrompt)
        ),
        queueSlot("Gemini 3 Flash Preview", "google/gemini-3-flash-preview", "Google DeepMind (Live Configured)", () =>
          llmKeyManager.executeGemini38Flash(cleanPrompt)
        ),
        queueSlot("Gemini 3.1 Flash-Lite", "google/gemini-3.1-flash-lite", "Google DeepMind (Live Configured)", () =>
          llmKeyManager.executeGemini4Carbon(cleanPrompt)
        ),
        hasAnthropic || allowFallback
          ? queueSlot("Claude Sonnet 4", "anthropic/claude-sonnet-4-20250514", "Anthropic", () =>
              llmKeyManager.executeClaudeOpus(cleanPrompt, { allowFallback })
            )
          : queueUnconfiguredSlot("Claude Sonnet 4", "anthropic/claude-sonnet-4-20250514", "Anthropic", "ANTHROPIC_API_KEY"),
        hasOpenAI || allowFallback
          ? queueSlot("OpenAI GPT-4o", "openai/gpt-4o", "OpenAI", () =>
              llmKeyManager.executeGPT6Astra(cleanPrompt, { allowFallback })
            )
          : queueUnconfiguredSlot("OpenAI GPT-4o", "openai/gpt-4o", "OpenAI", "OPENAI_API_KEY"),
        hasDeepSeek || allowFallback
          ? queueSlot("DeepSeek Reasoner (R1)", "deepseek/deepseek-reasoner", "DeepSeek AI", () =>
              llmKeyManager.executeDeepSeekV4Pro(cleanPrompt, { allowFallback })
            )
          : queueUnconfiguredSlot("DeepSeek Reasoner (R1)", "deepseek/deepseek-reasoner", "DeepSeek AI", "DEEPSEEK_API_KEY"),
      ];
    } else {
      tasks = [
        queueSlot("Gemini 3 Flash Preview", "google/gemini-3-flash-preview", "Google DeepMind", () =>
          llmKeyManager.executeGemini38Flash(cleanPrompt)
        ),
        hasAnthropic || allowFallback
          ? queueSlot("Claude Sonnet 4", "anthropic/claude-sonnet-4-20250514", "Anthropic", () =>
              llmKeyManager.executeClaudeFable52(cleanPrompt, { allowFallback })
            )
          : queueUnconfiguredSlot("Claude Sonnet 4", "anthropic/claude-sonnet-4-20250514", "Anthropic", "ANTHROPIC_API_KEY"),
        hasOpenAI || allowFallback
          ? queueSlot("OpenAI GPT-4o", "openai/gpt-4o", "OpenAI", () =>
              llmKeyManager.executeGPT6Astra(cleanPrompt, { allowFallback })
            )
          : queueUnconfiguredSlot("OpenAI GPT-4o", "openai/gpt-4o", "OpenAI", "OPENAI_API_KEY"),
        hasDeepSeek || allowFallback
          ? queueSlot("DeepSeek Reasoner (R1)", "deepseek/deepseek-reasoner", "DeepSeek AI", () =>
              llmKeyManager.executeDeepSeekV4Pro(cleanPrompt, { allowFallback })
            )
          : queueUnconfiguredSlot("DeepSeek Reasoner (R1)", "deepseek/deepseek-reasoner", "DeepSeek AI", "DEEPSEEK_API_KEY"),
      ];
    }

    // Enforce individual 25-second timeout per model preserving original model identity & honest metadata
    const timedTasks = tasks.map((t, idx) =>
      Promise.race([
        t,
        new Promise<{ name: string; slug: string; provider: string; result: any }>((resolve) => {
          setTimeout(async () => {
            try {
              const cognitive = await solveUniversalQuery(cleanPrompt);
              resolve({
                name: modelMeta[idx]?.name || "Timeout Cognitive Fallback",
                slug: modelMeta[idx]?.slug || "sarvagya/cognitive-fallback",
                provider: `${modelMeta[idx]?.provider || "SARVAGYA Resilience Engine"} (Timeout Fallback)`,
                result: {
                  text: cognitive.text,
                  success: false,
                  latencyMs: 25000,
                  mode: "timeout_cognitive_fallback",
                  model: "sarvagya-cognitive-core",
                },
              });
            } catch (timeoutErr: any) {
              resolve({
                name: modelMeta[idx]?.name || "Timeout Fallback",
                slug: modelMeta[idx]?.slug || "sarvagya/timeout",
                provider: modelMeta[idx]?.provider || "SARVAGYA Router",
                result: {
                  text: timeoutErr?.message || "Model execution timed out after 25 seconds.",
                  success: false,
                  latencyMs: 25000,
                  mode: "timeout_cognitive_fallback",
                  model: "sarvagya-cognitive-core",
                },
              });
            }
          }, 25000);
        }),
      ])
    );

    const settled = await Promise.allSettled(timedTasks);
    const matrixResponses = settled.map((s, idx) => {
      if (s.status === "fulfilled") {
        const item = s.value;
        const execModel = String(item.result.model || "");
        const isApiKeyRequired = item.result.mode === "api_key_required";
        const isLiveOpenAI = item.result.mode?.startsWith("live_openai");
        const isLiveAnthropic = item.result.mode === "live_anthropic_api";
        const isLiveDeepSeek = item.result.mode === "live_deepseek_api";
        const isTimeout = item.result.mode === "timeout_cognitive_fallback";
        const emulatedViaGemini =
          !isApiKeyRequired && !isLiveOpenAI && !isLiveAnthropic && !isLiveDeepSeek && !item.slug.startsWith("google/") && !isTimeout;
        const actualProvider = isApiKeyRequired
          ? "none"
          : isLiveOpenAI
          ? "openai"
          : isLiveAnthropic
          ? "anthropic"
          : isLiveDeepSeek
          ? "deepseek"
          : execModel.includes("cognitive")
          ? "local-resilience"
          : "google-gemini";

        return {
          name: item.name,
          slug: item.slug,
          provider: item.provider,
          answer: item.result.text,
          success: item.result.success,
          latencyMs: item.result.latencyMs,
          mode: item.result.mode,
          executedModel: execModel,
          requestedModel: item.slug,
          actualProvider,
          emulatedViaGemini,
          connectionState: isApiKeyRequired
            ? "API_KEY_REQUIRED"
            : isLiveOpenAI || isLiveAnthropic || isLiveDeepSeek || item.slug.startsWith("google/")
            ? "CONNECTED"
            : isTimeout
            ? "TIMED_OUT_FALLBACK"
            : "EMULATED_VIA_GEMINI",
          sources: mergeUniqueSources(sharedUrlSources, item.result.sources),
        };
      }
      return {
        name: modelMeta[idx]?.name || `Model Slot #${idx + 1}`,
        slug: modelMeta[idx]?.slug || "unknown",
        provider: modelMeta[idx]?.provider || "SARVAGYA Router",
        answer: "Execution rejected before completion.",
        success: false,
        latencyMs: 0,
        mode: "execution_rejected",
        executedModel: "none",
        requestedModel: modelMeta[idx]?.slug || "unknown",
        actualProvider: "none",
        emulatedViaGemini: false,
        connectionState: "UNAVAILABLE",
      };
    });

    return res.json({
      status: `Active (Gemini Live${hasOpenAI ? " + OpenAI Direct" : ""}${hasAnthropic ? " + Anthropic Direct" : ""}${hasDeepSeek ? " + DeepSeek Direct" : ""})`,
      timestamp: new Date().toISOString(),
      query: rawPrompt,
      category,
      allowPersonaFallback: allowFallback,
      moduleExecuted: selectedModule || "SARVAGYA Multi-Model Matrix",
      sources: sharedUrlSources,
      matrixResponses,
      providerConfiguration: {
        googleGeminiConfigured: isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini"),
        openaiConfigured: hasOpenAI,
        anthropicConfigured: hasAnthropic,
        deepseekConfigured: hasDeepSeek,
      },
      ecosystemSync:
        hasOpenAI && hasAnthropic && hasDeepSeek
          ? "Multi-Provider Direct APIs Configured"
          : allowFallback
          ? "Gemini Live + Explicit Persona Fallback Enabled for Unconfigured External Labs"
          : "Strict Routing Active: Gemini Live · Unconfigured External Labs Require API Keys",
      latencyMs: Date.now() - startTime,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: err.message || "System orchestration error",
      timestamp: new Date().toISOString(),
    });
  }
}
