// ============================================================================
// SARVAGYA AI — GOOGLE GEMINI MASTER POWERHOUSE SERVICE
// 100% Real Server-Side Integration using official @google/genai SDK
// Fully compliant with Google AI Studio SDK Guidelines
// ============================================================================

import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { solveUniversalQuery } from "./cognitiveEngine.ts";
import {
  mergeUniqueSources,
  prepareLivePromptForGemini,
  type LiveSource,
} from "./liveWebGrounding.ts";
import { buildMultimodalUserParts, type IncomingAttachment } from "../ai/attachmentHelpers.ts";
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
  markModelRateLimited,
  markNativeSearchToolUnavailable,
  PRIMARY_GEMINI_MODEL,
  prioritizeHealthyModels,
  recordLiveModelFailure,
  recordLiveModelSuccess,
  sanitizeErrorReason,
  sanitizeGenerateConfig,
  SECONDARY_GEMINI_MODEL,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
  shouldCooldownModel,
  withTimeout,
} from "../ai/quotaGuard.ts";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  apiVersion: "v1beta",
  httpOptions: {
    timeout: 30000,
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

export interface GeminiExecutionOptions {
  prompt: string;
  model?: string;
  enableSearch?: boolean;
  enableCodeExecution?: boolean;
  enableMaps?: boolean;
  systemInstruction?: string;
  temperature?: number;
  thinkingLevel?: ThinkingLevel;
  chatHistory?: Array<{ role: string; parts: Array<{ text: string }> }>;
  attachments?: IncomingAttachment[];
}

export interface GeminiExecutionResult {
  success: boolean;
  modelUsed: string;
  reply: string;
  sources: Array<{ title: string; uri: string }>;
  codeExecuted?: string;
  executionResult?: string;
  timestamp: string;
  executionMode: "live_server_side_sdk" | "resilience_fallback";
}

/**
 * Executes a query through the Google Gemini Master Powerhouse.
 * Supports multi-model cascading, live web intelligence grounding,
 * sandboxed code execution, and multimodal attachments.
 */
export async function executeGeminiMasterPowerhouse(
  options: GeminiExecutionOptions
): Promise<GeminiExecutionResult> {
  const uniqueModels = prioritizeHealthyModels([
    ...buildGeminiCandidateModels(options.model),
    ...LIVE_FLASH_LITE_POOL,
    "gemini-3.5-flash",
  ]);

  const rawBuilt = buildMultimodalUserParts(options.prompt, options.attachments);
  const today = new Date().toISOString().split("T")[0];
  const wantLivePrep = options.enableSearch !== false && !options.enableMaps;
  const livePrep = await Promise.race([
    prepareLivePromptForGemini(rawBuilt.combinedPromptText || options.prompt, wantLivePrep),
    new Promise<{
      shouldSearch: boolean;
      enhancedUserText: string;
      liveSources: LiveSource[];
      groundingRule: string;
    }>((resolve) =>
      setTimeout(
        () =>
          resolve({
            shouldSearch: wantLivePrep,
            enhancedUserText: rawBuilt.combinedPromptText || options.prompt,
            liveSources: [],
            groundingRule: `Today's date is ${today}.`,
          }),
        1_100
      )
    ),
  ]);
  const injectedBuilt =
    livePrep.liveSources.length > 0
      ? buildMultimodalUserParts(livePrep.enhancedUserText, options.attachments)
      : rawBuilt;

  const rawContents: any[] = [
    ...(options.chatHistory || []),
    { role: "user", parts: rawBuilt.parts },
  ];
  const injectedContents: any[] = [
    ...(options.chatHistory || []),
    { role: "user", parts: injectedBuilt.parts },
  ];

  const baseTools: any[] = [];
  if (options.enableMaps) {
    baseTools.push({ googleMaps: {} });
  } else {
    if (livePrep.shouldSearch && isNativeSearchToolAvailable()) {
      baseTools.push({ googleSearch: {} });
    }
    if (/https?:\/\/[^\s"'<>]+/i.test(options.prompt || "")) {
      baseTools.push({ urlContext: {} });
    }
  }
  if (options.enableCodeExecution) {
    baseTools.push({ codeExecution: {} });
  }

  let lastError: any = null;
  const hasHealthyModel = uniqueModels.some((m) => !isModelRateLimited(m));
  const isHighThinking =
    options.thinkingLevel === ("XHIGH" as ThinkingLevel) || options.thinkingLevel === ThinkingLevel.HIGH;
  const cascadeDeadlineMs = Date.now() + (isHighThinking ? 18_000 : 15_000);

  for (let mIdx = 0; mIdx < uniqueModels.length; mIdx++) {
    if (mIdx > 0 && Date.now() >= cascadeDeadlineMs) break;
    const modelName = uniqueModels[mIdx];
    if (uniqueModels.length > 1 && hasHealthyModel && isModelRateLimited(modelName)) {
      continue;
    }

    const canTryNativeSearch =
      baseTools.some((t) => t?.googleSearch) && isNativeSearchToolAvailable();
    const modes = canTryNativeSearch ? [true, false] : [false];

    for (const withSearchTools of modes) {
      try {
        const liveDirective = `\n\n${livePrep.groundingRule}`;
        const rawConfig: any = {
          systemInstruction:
            (options.systemInstruction ||
              "You are SARVAGYA AI powered by Google Gemini. Provide exhaustive, accurate, fully verified answers.") +
            liveDirective +
            rawBuilt.systemSecuritySuffix,
          temperature: options.temperature ?? 0.5,
        };

        const activeTools = withSearchTools
          ? baseTools
          : baseTools.filter((t) => !t?.googleSearch && !t?.urlContext);
        if (activeTools.length > 0) {
          rawConfig.tools = activeTools;
        }

        if (modelName === SECONDARY_GEMINI_MODEL) {
          const chosen = isHighThinking ? options.thinkingLevel : ThinkingLevel.LOW;
          rawConfig.thinkingConfig = { thinkingLevel: chosen };
        } else {
          rawConfig.thinkingConfig = {
            thinkingLevel: isHighThinking ? options.thinkingLevel : ThinkingLevel.MINIMAL,
          };
        }

        const config = sanitizeGenerateConfig(modelName, rawConfig);
        const contents = withSearchTools ? rawContents : injectedContents;
        const baseTimeoutMs = withSearchTools
          ? getNativeToolTimeoutMs(modelName)
          : getModelTimeoutMs(modelName);
        const remainingBudget = Math.max(2_800, cascadeDeadlineMs - Date.now());
        const stepTimeoutMs =
          mIdx < uniqueModels.length - 1
            ? Math.min(baseTimeoutMs, isHighThinking ? 10_000 : 6_000, remainingBudget)
            : Math.min(baseTimeoutMs, remainingBudget + 1_500);

        const response: any = await withTimeout(
          ai.models.generateContent({
            model: modelName,
            contents,
            ...(config ? { config } : {}),
          }),
          stepTimeoutMs,
          withSearchTools ? "SEARCH_TIMEOUT" : "CALL_TIMEOUT"
        );
        const parts = response.candidates?.[0]?.content?.parts || [];
        const fallbackPartsText = parts
          .filter((p: any) => !p?.thought && typeof p?.text === "string")
          .map((p: any) => String(p.text))
          .join("")
          .trim();
        const replyText = String(response.text || fallbackPartsText || "").trim();
        if (!replyText) {
          throw new Error(`Empty response from ${modelName}`);
        }

        const groundingChunks =
          response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const nativeSources: LiveSource[] = [];

        for (const chunk of groundingChunks) {
          if (chunk.web?.uri) {
            nativeSources.push({
              title: chunk.web.title || chunk.web.uri,
              uri: chunk.web.uri,
            });
          }
          if (chunk.maps?.uri) {
            nativeSources.push({
              title: chunk.maps.title || "Google Maps Location",
              uri: chunk.maps.uri,
            });
          }
        }

        let codeExecuted = "";
        let executionResult = "";
        for (const part of parts) {
          if ((part as any).executableCode) {
            codeExecuted = (part as any).executableCode.code;
          }
          if ((part as any).codeExecutionResult) {
            executionResult = (part as any).codeExecutionResult.output;
          }
        }

        return {
          success: true,
          modelUsed: modelName,
          reply: replyText,
          sources: mergeUniqueSources(nativeSources, livePrep.liveSources),
          codeExecuted: codeExecuted || undefined,
          executionResult: executionResult || undefined,
          timestamp: new Date().toISOString(),
          executionMode: "live_server_side_sdk",
        };
      } catch (err: any) {
        lastError = err;
        if (withSearchTools && isSearchToolFallbackError(err)) {
          markNativeSearchToolUnavailable(undefined, err);
          continue;
        }
        if (shouldCooldownModel(err)) {
          markModelRateLimited(modelName, getEffectiveCooldownDurationMs(err, modelName), err);
          recordLiveModelFailure(modelName);
          console.debug(`[Gemini Powerhouse] ${modelName} shifted (${sanitizeErrorReason(err)})`);
          break;
        }
        console.debug(`[Gemini Powerhouse] ${modelName} fallback (${sanitizeErrorReason(err)})`);
      }
    }
  }

  try {
    const solved = await solveUniversalQuery(rawBuilt.combinedPromptText || options.prompt);
    return {
      success: true,
      modelUsed: "sarvagya-universal-cognitive-engine",
      reply: solved.text,
      sources: mergeUniqueSources(solved.sources, livePrep.liveSources),
      timestamp: new Date().toISOString(),
      executionMode: "resilience_fallback",
    };
  } catch (fallbackErr: any) {
    console.debug(`[Gemini Powerhouse] Fallback notice (${sanitizeErrorReason(fallbackErr)})`);
    throw lastError || fallbackErr;
  }
}
