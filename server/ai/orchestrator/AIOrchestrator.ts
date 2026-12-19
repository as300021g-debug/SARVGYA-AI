// ============================================================================
// SARVAGYA AI — CENTRAL AI ORCHESTRATOR (`server/ai/orchestrator/AIOrchestrator.ts`)
// Central intelligence orchestrator: Coordinates Astra, Gemini, Tools, Memory & Security
// ============================================================================

import type { AIRequest, AIResult, AIStreamChunk } from "../providers/AIProvider.ts";
import { intentClassifier, type IntentAnalysis } from "./IntentClassifier.ts";
import { complexityAnalyzer, type ComplexityMetrics } from "./ComplexityAnalyzer.ts";
import { modelRouter, type RoutingDecision, type OrchestrationMode } from "./ModelRouter.ts";
import { responseVerifier } from "./ResponseVerifier.ts";
import { providerRegistry } from "../providers/ProviderRegistry.ts";
import { toolRegistry } from "../tools/ToolRegistry.ts";
import { getMemoryManagerForUser } from "../memory/MemoryManager.ts";
import { getApprovalManagerForUser } from "../security/ApprovalManager.ts";
import type { IncomingAttachment } from "../attachmentHelpers.ts";
import {
  FAST_LIVE_FALLBACK_GEMINI_MODEL,
  PRIMARY_GEMINI_MODEL,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
} from "../quotaGuard.ts";
import { needsLiveWebForPrompt } from "../../services/liveWebGrounding.ts";

export interface SARVAGYAEvent {
  requestId: string;
  sequence: number;
  timestamp: string;
  type:
    | "request_received"
    | "model_selected"
    | "planning"
    | "token"
    | "tool_requested"
    | "tool_started"
    | "tool_completed"
    | "approval_required"
    | "verification"
    | "completed"
    | "error";
  provider?: "astra" | "gemini" | "claude" | "deepseek";
  model?: string;
  payload: any;
}

export class AIOrchestrator {
  public async orchestrate(
    message: string,
    options: {
      mode?: OrchestrationMode;
      uid?: string;
      conversationId?: string;
      requestId?: string;
      enableSearch?: boolean;
      strictWebOnly?: boolean;
      enableCodeExecution?: boolean;
      temperature?: number;
      topP?: number;
      maxOutputTokens?: number;
      systemInstruction?: string;
      preferredModel?: string;
      allowFallback?: boolean;
      reasoningEffort?: "low" | "medium" | "high" | "xhigh" | "max";
      speedTier?: "standard" | "fast" | "ultrafast";
      attachments?: IncomingAttachment[];
      context?: any[];
      onEvent?: (event: SARVAGYAEvent) => void;
    } = {}
  ): Promise<{
    result: AIResult;
    decision: RoutingDecision;
    intent: IntentAnalysis;
    complexity: ComplexityMetrics;
    events: SARVAGYAEvent[];
  }> {
    const start = Date.now();
    const requestId = options.requestId || `req-srv-${Date.now()}`;
    let sequence = 0;
    const events: SARVAGYAEvent[] = [];

    const emit = (
      type: SARVAGYAEvent["type"],
      payload: any,
      provider?: "astra" | "gemini" | "claude" | "deepseek",
      model?: string
    ) => {
      sequence++;
      const ev: SARVAGYAEvent = {
        requestId,
        sequence,
        timestamp: new Date().toISOString(),
        type,
        provider,
        model,
        payload,
      };
      events.push(ev);
      if (options.onEvent) {
        options.onEvent(ev);
      }
    };

    // 1. Request Received
    emit("request_received", {
      messagePreview: message.slice(0, 100),
      timestamp: new Date().toISOString(),
    });

    // 2. Intent Classification & Complexity Analysis
    const hasAttachments = Boolean(options.attachments && options.attachments.length > 0);
    const intent = intentClassifier.classify(message, hasAttachments);
    const complexity = complexityAnalyzer.analyze(message);

    // 3. Model Routing Decision
    const decision = await modelRouter.route(
      message,
      intent,
      complexity,
      options.mode || "auto",
      { allowFallback: Boolean(options.allowFallback) }
    );

    if (decision.unavailableReason && !options.allowFallback) {
      emit("error", { error: decision.unavailableReason, envVarRequired: decision.envVarRequired }, decision.selectedProvider as any, decision.selectedModel);
      return {
        result: {
          provider: decision.selectedProvider,
          model: decision.selectedModel,
          text: "",
          latencyMs: Date.now() - start,
          executionMode: "UNCONFIGURED_NOTICE",
          requestedProvider: decision.selectedProvider,
          fallbackUsed: false,
          reasoningSummary: decision.unavailableReason,
        },
        decision,
        intent,
        complexity,
        events,
      };
    }

    const activeProviderName: "astra" | "gemini" | "claude" | "deepseek" =
      decision.selectedProvider === "astra"
        ? "astra"
        : decision.selectedProvider === "claude"
        ? "claude"
        : decision.selectedProvider === "deepseek"
        ? "deepseek"
        : "gemini";

    emit(
      "model_selected",
      {
        provider: decision.selectedProvider,
        model: decision.selectedModel,
        reason: decision.reason,
        mode: decision.mode,
        complexityScore: complexity.score,
        tier: complexity.tier,
      },
      activeProviderName,
      decision.selectedModel
    );

    // 4. Memory Retrieval (5-layer Shared Context — scoped strictly to authenticated user)
    const relevantMemories = options.uid
      ? await getMemoryManagerForUser(options.uid).searchRelevantContextSemantic(message, 2)
      : [];
    let memoryContextString = "";
    if (relevantMemories.length > 0) {
      memoryContextString = `\n[SARVAGYA Shared Memory Context]:\n` +
        relevantMemories.map((m) => `- [${m.layer.toUpperCase()}]: ${m.content}`).join("\n");
    }

    // 5. Tool Evaluation & Execution (if needed)
    const toolContext = { uid: options.uid };
    const toolOutputs: any[] = [];
    if (intent.needsTools) {
      emit("planning", { status: "Determining tool requirements", tools: intent.requiredTools }, activeProviderName, decision.selectedModel);

      // Travel search
      if (intent.requiredTools.includes("travel_search") && intent.entities.origin && intent.entities.destination) {
        emit("tool_started", { tool: "travel_search", args: intent.entities }, activeProviderName, decision.selectedModel);
        const travelResult = await toolRegistry.get("travel_search")?.execute(intent.entities, toolContext);
        toolOutputs.push(travelResult);
        emit("tool_completed", { tool: "travel_search", outputSummary: "Commercial travel & express rail options retrieved" }, activeProviderName, decision.selectedModel);
      }

      // Booking preparation (Requires Approval Gate)
      if (intent.requiredTools.includes("booking_preparer")) {
        emit("approval_required", {
          action: "BOOKING_AND_PAYMENT_AUTHORIZATION",
          detail: "Human guardian approval is required before flight/train booking or payment.",
          entities: intent.entities,
        }, activeProviderName, decision.selectedModel);

        const prepResult = await toolRegistry.get("booking_preparer")?.execute({
          serviceType: "TRAVEL_BOOKING",
          itinerary: intent.entities,
        }, toolContext);
        toolOutputs.push(prepResult);
      }

      // MCP Game Automation tools execution (StractiAI, BotPlayers, SIMA)
      if (intent.requiredTools.includes("mcp_stractiai_game_bot")) {
        emit("tool_started", { tool: "mcp_stractiai_game_bot" }, activeProviderName, decision.selectedModel);
        const res = await toolRegistry.get("mcp_stractiai_game_bot")?.execute({ gameTitle: "Cyberpunk Citadel", actionGoal: "farm_resources" }, toolContext);
        toolOutputs.push(res);
        emit("tool_completed", { tool: "mcp_stractiai_game_bot", outputSummary: "StractiAI vision auto-play cycle completed" }, activeProviderName, decision.selectedModel);
      }

      if (intent.requiredTools.includes("mcp_botplayers_agent")) {
        emit("tool_started", { tool: "mcp_botplayers_agent" }, activeProviderName, decision.selectedModel);
        const res = await toolRegistry.get("mcp_botplayers_agent")?.execute({ gameGenre: "rpg", policyType: "PPO" }, toolContext);
        toolOutputs.push(res);
        emit("tool_completed", { tool: "mcp_botplayers_agent", outputSummary: "BotPlayers PPO policy executed" }, activeProviderName, decision.selectedModel);
      }

      if (intent.requiredTools.includes("mcp_sima_game_agent")) {
        emit("tool_started", { tool: "mcp_sima_game_agent" }, activeProviderName, decision.selectedModel);
        const res = await toolRegistry.get("mcp_sima_game_agent")?.execute({ instruction: message }, toolContext);
        toolOutputs.push(res);
        emit("tool_completed", { tool: "mcp_sima_game_agent", outputSummary: "Google SIMA 3D spatial actions synthesized" }, activeProviderName, decision.selectedModel);
      }

      if (intent.requiredTools.includes("mcp_ticket_automation_rpa")) {
        emit("tool_started", { tool: "mcp_ticket_automation_rpa" }, activeProviderName, decision.selectedModel);
        const res = await toolRegistry.get("mcp_ticket_automation_rpa")?.execute({
          provider: "IRCTC_RAILWAYS",
          origin: intent.entities.origin || "Delhi",
          destination: intent.entities.destination || "Agra",
          travelDate: intent.entities.date || new Date().toISOString().split("T")[0],
          adultApprovalConfirmed: false,
        }, toolContext);
        toolOutputs.push(res);
        emit("tool_completed", { tool: "mcp_ticket_automation_rpa", outputSummary: "RPA Ticket auto-fill and seat map prepared" }, activeProviderName, decision.selectedModel);
      }
    }

    // 6. Execute Provider (Multi-Model or Single Provider)
    let aiResult: AIResult;
    const customSysPrefix = options.systemInstruction?.trim()
      ? `${options.systemInstruction.trim()}\n`
      : "";
    const effectiveTemp = typeof options.temperature === "number" ? options.temperature : 0.7;

    if (decision.isMultiModel) {
      const [geminiOk, astraOk, claudeOk, deepseekOk] = await Promise.all([
        providerRegistry.get("gemini")!.isAvailable(),
        providerRegistry.get("astra")!.isAvailable(),
        providerRegistry.get("claude")!.isAvailable(),
        providerRegistry.get("deepseek")?.isAvailable() ?? false,
      ]);

      emit(
        "planning",
        { status: "Running All-In-One Parallel Ensemble across active live engines" },
        activeProviderName,
        decision.selectedModel
      );

      const geminiProv = providerRegistry.get("gemini")!;
      const jobs: Array<Promise<{ label: string; res: AIResult }>> = [];

      const smartEnsembleSearch =
        Boolean(options.strictWebOnly) ||
        (options.enableSearch !== false && needsLiveWebForPrompt(message, options.enableSearch));

      if (geminiOk) {
        jobs.push(
          geminiProv
            .generate({
              message,
              model: PRIMARY_GEMINI_MODEL,
              reasoningEffort: "high",
              systemInstructions: `${customSysPrefix}Role: Gemini Deep Reasoning & Architecture Analyst. Deliver rigorous first-principles analysis, mathematical/technical accuracy, and structured synthesis.${memoryContextString}`,
              enableSearch: smartEnsembleSearch,
              strictWebOnly: Boolean(options.strictWebOnly),
              temperature: effectiveTemp,
              attachments: options.attachments,
              context: options.context,
            })
            .then((r) => ({
              label: `1. Deep Reasoning & Architecture (${r.model} · ${r.latencyMs}ms)`,
              res: r,
            }))
        );

        jobs.push(
          geminiProv
            .generate({
              message,
              model: SECONDARY_WORKHORSE_GEMINI_MODEL,
              reasoningEffort: "high",
              systemInstructions: `${customSysPrefix}Role: Multi-Domain STEM & Systems Verification Analyst. Focus on trade-offs, security boundaries, and edge-case validation.${memoryContextString}`,
              enableSearch: smartEnsembleSearch,
              strictWebOnly: Boolean(options.strictWebOnly),
              temperature: effectiveTemp,
              attachments: options.attachments,
              context: options.context,
            })
            .then((r) => ({
              label: `2. STEM & Systems Tradeoffs (${r.model} · ${r.latencyMs}ms)`,
              res: r,
            }))
        );

        jobs.push(
          geminiProv
            .generate({
              message,
              model: PRIMARY_GEMINI_MODEL,
              reasoningEffort: "low",
              systemInstructions: `${customSysPrefix}Role: Live Web Search & Verification Specialist. Ground every claim in current real-time facts and cite live sources.${memoryContextString}`,
              enableSearch: options.enableSearch !== false,
              strictWebOnly: Boolean(options.strictWebOnly),
              temperature: effectiveTemp,
              attachments: options.attachments,
              context: options.context,
            })
            .then((r) => ({
              label: `3. Live Web Grounding & Fact-Check (${r.model} · ${r.latencyMs}ms)`,
              res: r,
            }))
        );

        jobs.push(
          geminiProv
            .generate({
              message,
              model: SECONDARY_WORKHORSE_GEMINI_MODEL,
              reasoningEffort: "low",
              systemInstructions: `${customSysPrefix}Role: Rapid Implementation & Execution Checker. Provide concise, actionable steps, clean code/examples, and verify practical takeaways.${memoryContextString}`,
              enableSearch: smartEnsembleSearch,
              strictWebOnly: Boolean(options.strictWebOnly),
              temperature: effectiveTemp,
              attachments: options.attachments,
              context: options.context,
            })
            .then((r) => ({
              label: `4. Rapid Implementation (${r.model} · ${r.latencyMs}ms)`,
              res: r,
            }))
        );
      }

      if (astraOk) {
        jobs.push(
          providerRegistry
            .get("astra")!
            .generate({
              message,
              systemInstructions: `${customSysPrefix}You are OpenAI GPT in SARVAGYA All-In-One Ensemble.${memoryContextString}`,
              temperature: effectiveTemp,
              context: options.context,
              reasoningEffort: complexity.recommendedReasoningEffort,
            })
            .then((r) => ({ label: `OpenAI (${r.model} · ${r.latencyMs}ms)`, res: r }))
        );
      }

      if (claudeOk) {
        jobs.push(
          providerRegistry
            .get("claude")!
            .generate({
              message,
              systemInstructions: `${customSysPrefix}You are Anthropic Claude in SARVAGYA All-In-One Ensemble.${memoryContextString}`,
              temperature: effectiveTemp,
              context: options.context,
            })
            .then((r) => ({ label: `Anthropic Claude (${r.latencyMs}ms)`, res: r }))
        );
      }

      if (deepseekOk && providerRegistry.get("deepseek")) {
        jobs.push(
          providerRegistry
            .get("deepseek")!
            .generate({
              message,
              systemInstructions: `${customSysPrefix}You are DeepSeek AI in SARVAGYA All-In-One Ensemble.${memoryContextString}`,
              temperature: effectiveTemp,
              context: options.context,
            })
            .then((r) => ({ label: `DeepSeek AI (${r.latencyMs}ms)`, res: r }))
        );
      }

      const settled = await Promise.allSettled(jobs);
      const sections: string[] = [];
      const allSources: Array<{ title: string; uri: string }> = [];
      const seenUris = new Set<string>();
      const allQueries = new Set<string>();
      const allSuggestions = new Map<string, { label: string; url: string }>();
      const modelsUsed: string[] = [];

      for (const item of settled) {
        if (item.status === "fulfilled" && item.value.res.text?.trim()) {
          sections.push(`#### ${item.value.label}\n${item.value.res.text.trim()}`);
          if (item.value.res.model && !modelsUsed.includes(item.value.res.model)) {
            modelsUsed.push(item.value.res.model);
          }
          if (item.value.res.sources) {
            for (const src of item.value.res.sources) {
              if (src?.uri && !seenUris.has(src.uri)) {
                seenUris.add(src.uri);
                allSources.push(src);
              }
            }
          }
          for (const q of item.value.res.webSearchQueries || []) {
            allQueries.add(q);
          }
          for (const chip of item.value.res.searchSuggestions || []) {
            if (chip?.url && !allSuggestions.has(chip.url)) {
              allSuggestions.set(chip.url, chip);
            }
          }
        }
      }

      const combinedText =
        sections.length > 0
          ? `### SARVAGYA All-In-One Parallel Ensemble (${sections.length} Concurrent Engines)\n\n${sections.join("\n\n---\n\n")}`
          : "All ensemble branches were temporarily busy. Please try again in a moment.";

      emit("token", { token: combinedText }, activeProviderName, decision.selectedModel);

      aiResult = {
        provider: "gemini",
        model: modelsUsed.length > 0 ? `All-In-One Ensemble (${modelsUsed.join(" + ")})` : "All-In-One Ensemble",
        text: combinedText,
        sources: allSources,
        webSearchQueries: Array.from(allQueries),
        searchSuggestions: Array.from(allSuggestions.values()),
        latencyMs: Date.now() - start,
        executionMode: "all_in_one_parallel_ensemble",
        reasoningSummary: `${sections.length} concurrent live engines executed in parallel`,
      };
    } else {
      // Single Provider Execution with automatic failover to Gemini
      const provider = providerRegistry.get(decision.selectedProvider) || providerRegistry.get("gemini")!;
      const isAutoGeminiRouting =
        decision.selectedProvider === "gemini" &&
        (!options.preferredModel || options.preferredModel === "auto" || Boolean(decision.fallbackUsed));
      const resolvedModel =
        decision.selectedProvider === "gemini" && options.preferredModel && options.preferredModel !== "auto"
          ? options.preferredModel
          : isAutoGeminiRouting && options.mode === "quick"
          ? FAST_LIVE_FALLBACK_GEMINI_MODEL
          : decision.selectedModel;

      const providerRequest: AIRequest = {
        message: toolOutputs.length > 0
          ? `${message}\n\n[VERIFIED TOOL TELEMETRY]:\n${JSON.stringify(toolOutputs, null, 2)}`
          : message,
        requestId,
        model: resolvedModel,
        temperature: effectiveTemp,
        ...(typeof options.topP === "number" ? { topP: options.topP } : {}),
        ...(typeof options.maxOutputTokens === "number" ? { maxOutputTokens: options.maxOutputTokens } : {}),
        systemInstructions: `${customSysPrefix}You are operating as part of the SARVAGYA AI Universal Command System. Provide authoritative, verified, and complete solutions.${memoryContextString}`,
        context: options.context,
        enableSearch: options.strictWebOnly ? true : options.enableSearch !== false,
        strictWebOnly: Boolean(options.strictWebOnly),
        enableCodeExecution: options.enableCodeExecution,
        attachments: options.attachments,
        reasoningEffort: options.reasoningEffort || complexity.recommendedReasoningEffort,
        speedTier: options.speedTier,
        allowFallback: Boolean(options.allowFallback) || isAutoGeminiRouting,
      };

      aiResult = await provider.generateStream(providerRequest, (chunk) => {
        if (chunk.token && !chunk.error) {
          emit("token", { token: chunk.token }, activeProviderName, chunk.model || resolvedModel);
        }
      });

      if (decision.fallbackUsed) {
        aiResult.fallbackUsed = true;
      }

      if (
        (!aiResult.text?.trim() || aiResult.executionMode === "ERROR" || aiResult.executionMode === "UNCONFIGURED_NOTICE") &&
        (decision.selectedProvider === "gemini" || options.allowFallback)
      ) {
        const geminiProv = providerRegistry.get("gemini")!;
        aiResult = await geminiProv.generateStream(
          { ...providerRequest, model: options.preferredModel || PRIMARY_GEMINI_MODEL },
          (chunk) => {
            if (chunk.token) {
              emit("token", { token: chunk.token }, "gemini", chunk.model || PRIMARY_GEMINI_MODEL);
            }
          }
        );
        if (decision.selectedProvider !== "gemini") {
          aiResult.fallbackUsed = true;
          aiResult.requestedProvider = decision.selectedProvider;
        }
      }
    }

    // 7. Response Verification & Safety Check
    emit("verification", { status: "Auditing assertions and booking claims" }, activeProviderName, decision.selectedModel);
    const verification = responseVerifier.verify(aiResult.text, toolOutputs, decision.requiresHumanApproval);
    aiResult.text = verification.sanitizedText;

    if (decision.requiresHumanApproval) {
      aiResult.approvalRequired = {
        actionType: decision.approvalActionType || "SENSITIVE_ACTION_AUTHORIZATION",
        details: "Human adult authorization required for transactions. AI will never bypass OTP or payment credentials.",
        requiresAdultSupervision: true,
      };
    }

    // 8. Audit Logging & Completion
    getApprovalManagerForUser(options.uid).logAction({
      initiator: "SARVAGYA_ORCHESTRATOR",
      action: `ORCHESTRATE_${decision.mode.toUpperCase()}`,
      modelUsed: aiResult.model,
      toolsInvoked: intent.requiredTools,
      approvalGranted: !decision.requiresHumanApproval,
      success: true,
      details: `Execution took ${Date.now() - start}ms. Category: ${intent.category}. Complexity: ${complexity.score}`,
    });

    emit(
      "completed",
      {
        provider: aiResult.provider,
        model: aiResult.model,
        latencyMs: Date.now() - start,
        sourcesCount: aiResult.sources?.length || 0,
      },
      activeProviderName,
      decision.selectedModel
    );

    return {
      result: aiResult,
      decision,
      intent,
      complexity,
      events,
    };
  }
}

export const aiOrchestrator = new AIOrchestrator();
