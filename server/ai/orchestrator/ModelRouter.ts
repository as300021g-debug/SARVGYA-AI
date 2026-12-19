// ============================================================================
// SARVAGYA AI — MODEL ROUTER (`server/ai/orchestrator/ModelRouter.ts`)
// Evaluates Intent, Complexity, Capabilities & Availability to route Gemini, OpenAI, Claude
// ============================================================================

import type { AIProviderName } from "../providers/AIProvider.ts";
import type { IntentAnalysis } from "./IntentClassifier.ts";
import type { ComplexityMetrics } from "./ComplexityAnalyzer.ts";
import { providerRegistry } from "../providers/ProviderRegistry.ts";
import {
  PRIMARY_GEMINI_MODEL,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
} from "../quotaGuard.ts";

export type OrchestrationMode =
  | "auto"
  | "quick"
  | "reasoning"
  | "research"
  | "creative"
  | "coding"
  | "vision"
  | "long_doc"
  | "council"
  | "astra"
  | "gemini"
  | "claude"
  | "deepseek"
  | "multi"
  | "ensemble";

export interface RoutingDecision {
  selectedProvider: AIProviderName;
  selectedModel: string;
  mode: OrchestrationMode;
  reason: string;
  isMultiModel: boolean;
  contributingProviders: AIProviderName[];
  fallbackProvider?: AIProviderName;
  fallbackUsed?: boolean;
  unavailableReason?: string;
  envVarRequired?: string;
  estimatedCostTier: "minimal" | "standard" | "premium";
  requiresHumanApproval: boolean;
  approvalActionType?: string;
}

export class ModelRouter {
  public async route(
    message: string,
    intent: IntentAnalysis,
    complexity: ComplexityMetrics,
    requestedMode: OrchestrationMode = "auto",
    options: { allowFallback?: boolean } = {}
  ): Promise<RoutingDecision> {
    const astraProv = providerRegistry.get("astra");
    const geminiProv = providerRegistry.get("gemini");
    const claudeProv = providerRegistry.get("claude");
    const deepseekProv = providerRegistry.get("deepseek");

    const [astraAvailable, geminiAvailable, claudeAvailable, deepseekAvailable] = await Promise.all([
      astraProv?.isAvailable() ?? false,
      geminiProv?.isAvailable() ?? false,
      claudeProv?.isAvailable() ?? false,
      deepseekProv?.isAvailable() ?? false,
    ]);
    const allowFallback = Boolean(options.allowFallback);
    const astraModel = astraProv?.defaultModel || "gpt-4o";
    const claudeModel = claudeProv?.defaultModel || "claude-sonnet-4-20250514";
    const deepseekModel = deepseekProv?.defaultModel || "deepseek-chat";

    // 1. Explicit Manual Mode Overrides
    if (requestedMode === "astra") {
      if (astraAvailable) {
        return {
          selectedProvider: "astra",
          selectedModel: astraModel,
          mode: "astra",
          reason: "User selected Astra Mode — routed to OpenAI API",
          isMultiModel: false,
          contributingProviders: ["astra"],
          fallbackProvider: geminiAvailable ? "gemini" : undefined,
          estimatedCostTier: "premium",
          requiresHumanApproval: intent.requiresHumanApproval,
          approvalActionType: intent.approvalActionType,
        };
      }
      if (!allowFallback) {
        return {
          selectedProvider: "astra",
          selectedModel: astraModel,
          mode: "astra",
          reason: "OPENAI_API_KEY is not configured on the server.",
          isMultiModel: false,
          contributingProviders: [],
          unavailableReason: "OpenAI API key (OPENAI_API_KEY) is not configured on the server.",
          envVarRequired: "OPENAI_API_KEY",
          estimatedCostTier: "premium",
          requiresHumanApproval: intent.requiresHumanApproval,
          approvalActionType: intent.approvalActionType,
        };
      }
      return {
        selectedProvider: "gemini",
        selectedModel: PRIMARY_GEMINI_MODEL,
        mode: "astra",
        reason: "Explicit Gemini Persona Fallback enabled: executed Astra persona via Google Gemini",
        isMultiModel: false,
        contributingProviders: ["gemini"],
        fallbackUsed: true,
        estimatedCostTier: "standard",
        requiresHumanApproval: intent.requiresHumanApproval,
        approvalActionType: intent.approvalActionType,
      };
    }

    if (requestedMode === "claude") {
      if (claudeAvailable) {
        return {
          selectedProvider: "claude",
          selectedModel: claudeModel,
          mode: "claude",
          reason: "User selected Claude Mode — routed to Anthropic Claude API",
          isMultiModel: false,
          contributingProviders: ["claude"],
          fallbackProvider: geminiAvailable ? "gemini" : undefined,
          estimatedCostTier: "premium",
          requiresHumanApproval: intent.requiresHumanApproval,
          approvalActionType: intent.approvalActionType,
        };
      }
      if (!allowFallback) {
        return {
          selectedProvider: "claude",
          selectedModel: claudeModel,
          mode: "claude",
          reason: "ANTHROPIC_API_KEY is not configured on the server.",
          isMultiModel: false,
          contributingProviders: [],
          unavailableReason: "Anthropic API key (ANTHROPIC_API_KEY) is not configured on the server.",
          envVarRequired: "ANTHROPIC_API_KEY",
          estimatedCostTier: "premium",
          requiresHumanApproval: intent.requiresHumanApproval,
          approvalActionType: intent.approvalActionType,
        };
      }
      return {
        selectedProvider: "gemini",
        selectedModel: PRIMARY_GEMINI_MODEL,
        mode: "claude",
        reason: "Explicit Gemini Persona Fallback enabled: executed Claude persona via Google Gemini",
        isMultiModel: false,
        contributingProviders: ["gemini"],
        fallbackUsed: true,
        estimatedCostTier: "standard",
        requiresHumanApproval: intent.requiresHumanApproval,
        approvalActionType: intent.approvalActionType,
      };
    }

    if (requestedMode === "deepseek") {
      if (deepseekAvailable) {
        return {
          selectedProvider: "deepseek",
          selectedModel: deepseekModel,
          mode: "deepseek",
          reason: "User selected DeepSeek Mode — routed to DeepSeek API",
          isMultiModel: false,
          contributingProviders: ["deepseek"],
          fallbackProvider: geminiAvailable ? "gemini" : undefined,
          estimatedCostTier: "standard",
          requiresHumanApproval: intent.requiresHumanApproval,
          approvalActionType: intent.approvalActionType,
        };
      }
      if (!allowFallback) {
        return {
          selectedProvider: "deepseek",
          selectedModel: deepseekModel,
          mode: "deepseek",
          reason: "DEEPSEEK_API_KEY is not configured on the server.",
          isMultiModel: false,
          contributingProviders: [],
          unavailableReason: "DeepSeek API key (DEEPSEEK_API_KEY) is not configured on the server.",
          envVarRequired: "DEEPSEEK_API_KEY",
          estimatedCostTier: "standard",
          requiresHumanApproval: intent.requiresHumanApproval,
          approvalActionType: intent.approvalActionType,
        };
      }
      return {
        selectedProvider: "gemini",
        selectedModel: PRIMARY_GEMINI_MODEL,
        mode: "deepseek",
        reason: "Explicit Gemini Persona Fallback enabled: executed DeepSeek persona via Google Gemini",
        isMultiModel: false,
        contributingProviders: ["gemini"],
        fallbackUsed: true,
        estimatedCostTier: "standard",
        requiresHumanApproval: intent.requiresHumanApproval,
        approvalActionType: intent.approvalActionType,
      };
    }

    if (requestedMode === "gemini") {
      return {
        selectedProvider: "gemini",
        selectedModel: PRIMARY_GEMINI_MODEL,
        mode: "gemini",
        reason: `User selected Gemini Engine (${PRIMARY_GEMINI_MODEL}) with live search grounding`,
        isMultiModel: false,
        contributingProviders: ["gemini"],
        fallbackProvider: undefined,
        estimatedCostTier: complexity.score >= 8 ? "standard" : "minimal",
        requiresHumanApproval: intent.requiresHumanApproval,
        approvalActionType: intent.approvalActionType,
      };
    }

    // 2. Multi-Model Council / Ensemble / Multi Mode
    if (
      requestedMode === "ensemble" ||
      requestedMode === "council" ||
      requestedMode === "multi" ||
      intent.isMultiModelRequested
    ) {
      const activeContributors: AIProviderName[] = ["gemini"];
      if (astraAvailable) activeContributors.push("astra");
      if (claudeAvailable) activeContributors.push("claude");
      if (deepseekAvailable) activeContributors.push("deepseek");

      return {
        selectedProvider: "gemini",
        selectedModel: `SARVAGYA All-In-One Parallel Ensemble (${PRIMARY_GEMINI_MODEL} + ${SECONDARY_WORKHORSE_GEMINI_MODEL} + Live Web Grounding)`,
        mode: requestedMode === "ensemble" ? "ensemble" : "council",
        reason:
          `All-In-One Parallel Ensemble: Simultaneous multi-engine execution across ${PRIMARY_GEMINI_MODEL}, ${SECONDARY_WORKHORSE_GEMINI_MODEL}, Live Web Grounding, and configured external providers`,
        isMultiModel: true,
        contributingProviders: activeContributors,
        estimatedCostTier: "standard",
        requiresHumanApproval: intent.requiresHumanApproval,
        approvalActionType: intent.approvalActionType,
      };
    }

    // 3. Fast Response Mode
    if (requestedMode === "quick" || intent.category === "simple") {
      return {
        selectedProvider: "gemini",
        selectedModel: PRIMARY_GEMINI_MODEL,
        mode: "quick",
        reason: "Fast conversational routing for sub-second, search-grounded responsiveness",
        isMultiModel: false,
        contributingProviders: ["gemini"],
        estimatedCostTier: "minimal",
        requiresHumanApproval: false,
      };
    }

    // 4. Advanced Reasoning Mode — Google Gemini Primary + Live Search Grounding
    if (requestedMode === "reasoning") {
      return {
        selectedProvider: "gemini",
        selectedModel: PRIMARY_GEMINI_MODEL,
        mode: "reasoning",
        reason: `Advanced Reasoning mode: Routed to Google ${PRIMARY_GEMINI_MODEL} with extended reasoning and live Google Search grounding`,
        isMultiModel: false,
        contributingProviders: ["gemini"],
        estimatedCostTier: "standard",
        requiresHumanApproval: intent.requiresHumanApproval,
      };
    }

    // 5. Deep Research Mode
    if (requestedMode === "research") {
      return {
        selectedProvider: "gemini",
        selectedModel: PRIMARY_GEMINI_MODEL,
        mode: "research",
        reason: "Deep Research mode: Live web & Google Search grounding with verifiable source citations",
        isMultiModel: false,
        contributingProviders: ["gemini"],
        estimatedCostTier: "standard",
        requiresHumanApproval: false,
      };
    }

    // 6. Coding Intelligence Mode — Google Gemini Primary + Live Dev Web Docs
    if (requestedMode === "coding" || intent.category === "coding") {
      return {
        selectedProvider: "gemini",
        selectedModel: SECONDARY_WORKHORSE_GEMINI_MODEL,
        mode: "coding",
        reason: `Coding Intelligence mode: Routed to Google ${SECONDARY_WORKHORSE_GEMINI_MODEL} grounded with live npm, GitHub, and Google documentation`,
        isMultiModel: false,
        contributingProviders: ["gemini"],
        estimatedCostTier: "standard",
        requiresHumanApproval: intent.requiresHumanApproval,
      };
    }

    // 7. Long-Document Analysis Mode — Google Gemini Primary + Live URL Grounding
    if (requestedMode === "long_doc") {
      return {
        selectedProvider: "gemini",
        selectedModel: PRIMARY_GEMINI_MODEL,
        mode: "long_doc",
        reason: `Long-Document Analysis mode: Routed to Google ${PRIMARY_GEMINI_MODEL} with live document and web grounding`,
        isMultiModel: false,
        contributingProviders: ["gemini"],
        estimatedCostTier: "standard",
        requiresHumanApproval: false,
      };
    }

    // 8. Vision Intelligence Mode
    if (requestedMode === "vision" || intent.requiresVision) {
      return {
        selectedProvider: "gemini",
        selectedModel: PRIMARY_GEMINI_MODEL,
        mode: "vision",
        reason: "Vision Intelligence: Native multimodal image, diagram, and screenshot comprehension",
        isMultiModel: false,
        contributingProviders: ["gemini"],
        estimatedCostTier: "standard",
        requiresHumanApproval: false,
      };
    }

    // 9. Creative Intelligence Mode
    if (requestedMode === "creative") {
      return {
        selectedProvider: "gemini",
        selectedModel: PRIMARY_GEMINI_MODEL,
        mode: "creative",
        reason: "Creative Intelligence: Narrative synthesis, brainstorming, and media prompt design",
        isMultiModel: false,
        contributingProviders: ["gemini"],
        estimatedCostTier: "minimal",
        requiresHumanApproval: false,
      };
    }

    // 10. Travel & Booking Automation
    if (intent.category === "travel_planning" || intent.category === "booking_preparation") {
      return {
        selectedProvider: "gemini",
        selectedModel: PRIMARY_GEMINI_MODEL,
        mode: "auto",
        reason: "Travel planning and agentic booking workflow routed to Google Gemini + Maps/Web Grounding.",
        isMultiModel: false,
        contributingProviders: ["gemini"],
        estimatedCostTier: "standard",
        requiresHumanApproval: intent.requiresHumanApproval,
        approvalActionType: intent.approvalActionType,
      };
    }

    // 11. Default Intelligent Auto Selection
    if (complexity.score >= 8) {
      return {
        selectedProvider: "gemini",
        selectedModel: PRIMARY_GEMINI_MODEL,
        mode: "auto",
        reason: `High complexity task (${complexity.score}/10). Auto-routed to ${PRIMARY_GEMINI_MODEL} with live Google Search & WWW grounding.`,
        isMultiModel: false,
        contributingProviders: ["gemini"],
        estimatedCostTier: "standard",
        requiresHumanApproval: intent.requiresHumanApproval,
        approvalActionType: intent.approvalActionType,
      };
    }

    return {
      selectedProvider: "gemini",
      selectedModel: PRIMARY_GEMINI_MODEL,
      mode: "auto",
      reason: `Everyday query routed to ${PRIMARY_GEMINI_MODEL} for fast search-grounded response`,
      isMultiModel: false,
      contributingProviders: ["gemini"],
      estimatedCostTier: "minimal",
      requiresHumanApproval: false,
    };
  }
}

export const modelRouter = new ModelRouter();
