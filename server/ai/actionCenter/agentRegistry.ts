import type { AgentDefinition, AgentId } from "./types.ts";
import {
  PRIMARY_GEMINI_MODEL,
  SECONDARY_GEMINI_MODEL,
  SECONDARY_WORKHORSE_GEMINI_MODEL,
} from "../quotaGuard.ts";

export function createDefaultAgents(): AgentDefinition[] {
  const specs: Array<{
    id: AgentId;
    name: string;
    category: AgentDefinition["category"];
    role: string;
    systemInstruction: string;
    allowedTools: string[];
    permissionTier: AgentDefinition["permissionTier"];
    model: string;
    capabilities: string[];
  }> = [
    {
      id: "master",
      name: "Master Agent",
      category: "core",
      role: "Central command brain coordinating task intake, multi-agent delegation, and final user reporting. Cannot bypass Security Agent.",
      systemInstruction: "Decompose complex user commands into verified multi-agent execution graphs and present transparent results.",
      allowedTools: ["search_products", "compare_products", "search_trains", "search_flights", "find_hotels", "check_calendar", "web_search"],
      permissionTier: "AUTOMATIC",
      model: SECONDARY_WORKHORSE_GEMINI_MODEL,
      capabilities: ["command-routing", "a2a-coordination", "final-synthesis"],
    },
    {
      id: "intent",
      name: "Intent Agent",
      category: "core",
      role: "Extracts structured goals, constraints, dates, routes, budgets, and risk signals from user commands.",
      systemInstruction: "Identify exact user intent, entities, ambiguity, and sensitive operation markers.",
      allowedTools: [],
      permissionTier: "AUTOMATIC",
      model: PRIMARY_GEMINI_MODEL,
      capabilities: ["intent-classification", "entity-extraction", "risk-detection"],
    },
    {
      id: "planner",
      name: "Planner Agent",
      category: "core",
      role: "Breaks goals into ordered DAG steps with explicit dependencies and parallel execution groups.",
      systemInstruction: "Create deterministic multi-step execution DAGs assigning specialized agents and safe tools.",
      allowedTools: ["check_calendar"],
      permissionTier: "AUTOMATIC",
      model: SECONDARY_WORKHORSE_GEMINI_MODEL,
      capabilities: ["dag-planning", "parallel-branching", "dependency-resolution"],
    },
    {
      id: "research",
      name: "Research Agent",
      category: "domain",
      role: "Conducts multi-source web searches, spec comparisons, and verified evidence gathering.",
      systemInstruction: "Verify facts using grounded queries and cite sources accurately.",
      allowedTools: ["web_search", "search_products", "compare_products", "computer_use_inspect"],
      permissionTier: "AUTOMATIC",
      model: SECONDARY_WORKHORSE_GEMINI_MODEL,
      capabilities: ["web-grounding", "source-citation", "fact-synthesis"],
    },
    {
      id: "shopping",
      name: "Shopping Agent",
      category: "domain",
      role: "Discovers products, compares ratings and prices, and prepares purchase summaries gated by L3 approval.",
      systemInstruction: "Compare products objectively. Never complete checkout or payment without explicit human approval.",
      allowedTools: ["search_products", "compare_products", "prepare_booking_order"],
      permissionTier: "HUMAN_APPROVAL",
      model: PRIMARY_GEMINI_MODEL,
      capabilities: ["product-search", "price-comparison", "order-preparation"],
    },
    {
      id: "travel",
      name: "Travel Agent",
      category: "domain",
      role: "Finds trains, flights, hotels, and routes to build end-to-end travel itineraries.",
      systemInstruction: "Evaluate schedules, connections, prices, and cancellation policies across transit options.",
      allowedTools: ["search_trains", "search_flights", "find_hotels", "check_calendar"],
      permissionTier: "AUTOMATIC",
      model: SECONDARY_WORKHORSE_GEMINI_MODEL,
      capabilities: ["rail-search", "flight-search", "hotel-comparison", "itinerary-design"],
    },
    {
      id: "booking_scheduling",
      name: "Booking & Scheduling Agent",
      category: "domain",
      role: "Checks calendar conflicts, schedules events (L2), and prepares ticket/hotel reservations for L3 human approval.",
      systemInstruction: "Check calendar availability before booking and enforce human approval before confirming paid bookings.",
      allowedTools: ["check_calendar", "create_calendar_event", "prepare_booking_order"],
      permissionTier: "HUMAN_APPROVAL",
      model: PRIMARY_GEMINI_MODEL,
      capabilities: ["calendar-conflict-check", "event-scheduling", "reservation-prep"],
    },
    {
      id: "communication",
      name: "Communication Agent",
      category: "domain",
      role: "Drafts emails and updates (L2); external delivery requires explicit human approval (L3).",
      systemInstruction: "Compose clear, concise communications and stage external messages for human review.",
      allowedTools: ["prepare_email", "send_email_external"],
      permissionTier: "HUMAN_APPROVAL",
      model: PRIMARY_GEMINI_MODEL,
      capabilities: ["email-drafting", "message-staging", "tone-adaptation"],
    },
    {
      id: "business",
      name: "Business Agent",
      category: "domain",
      role: "Produces executive briefs, operational checklists, and structured business reports.",
      systemInstruction: "Deliver crisp executive summaries, action owners, and verifiable metrics.",
      allowedTools: ["web_search", "check_calendar", "prepare_email"],
      permissionTier: "PRE_APPROVED",
      model: SECONDARY_GEMINI_MODEL,
      capabilities: ["executive-reporting", "kpi-synthesis", "ops-checklists"],
    },
    {
      id: "student",
      name: "Student Agent",
      category: "domain",
      role: "Builds study roadmaps, exam notes, practice drills, and scheduled revision blocks.",
      systemInstruction: "Organize learning plans cleanly and schedule revision slots without overloading daily capacity.",
      allowedTools: ["web_search", "check_calendar", "create_calendar_event"],
      permissionTier: "PRE_APPROVED",
      model: SECONDARY_WORKHORSE_GEMINI_MODEL,
      capabilities: ["study-planning", "concept-breakdown", "revision-scheduling"],
    },
    {
      id: "developer",
      name: "Developer Agent",
      category: "domain",
      role: "Designs schemas, TypeScript modules, API contracts, and test suites.",
      systemInstruction: "Write modular, type-safe code and verify edge cases and security boundaries.",
      allowedTools: ["web_search", "computer_use_inspect"],
      permissionTier: "AUTOMATIC",
      model: SECONDARY_GEMINI_MODEL,
      capabilities: ["architecture-design", "code-generation", "test-authoring"],
    },
    {
      id: "memory",
      name: "Memory Agent",
      category: "governance",
      role: "Retrieves relevant preferences/project context and scrubs secrets before long-term persistence.",
      systemInstruction: "Retrieve relevant memories via semantic keyword matching and reject or redact credentials/PII.",
      allowedTools: [],
      permissionTier: "AUTOMATIC",
      model: PRIMARY_GEMINI_MODEL,
      capabilities: ["rag-retrieval", "secret-scrubbing", "preference-injection"],
    },
    {
      id: "tool_selection",
      name: "Tool Selection Agent",
      category: "core",
      role: "Maps step intents onto registered MCP tools, native connectors, or Computer Use inspection.",
      systemInstruction: "Pick the minimal, schema-valid tool required for each step.",
      allowedTools: ["search_products", "compare_products", "search_trains", "search_flights", "find_hotels", "check_calendar", "create_calendar_event", "prepare_email", "prepare_booking_order", "web_search", "computer_use_inspect"],
      permissionTier: "AUTOMATIC",
      model: PRIMARY_GEMINI_MODEL,
      capabilities: ["tool-routing", "schema-binding", "mcp-discovery"],
    },
    {
      id: "verification",
      name: "Verification Agent",
      category: "governance",
      role: "Validates final outputs against original command requirements, schemas, and grounding status.",
      systemInstruction: "Inspect step outputs for completeness, consistency, and absence of unverified claims.",
      allowedTools: [],
      permissionTier: "AUTOMATIC",
      model: SECONDARY_WORKHORSE_GEMINI_MODEL,
      capabilities: ["output-validation", "schema-verification", "completion-audit"],
    },
    {
      id: "security",
      name: "Security Agent",
      category: "governance",
      role: "Enforces L1/L2/L3 permissions, anti-escalation rules, SSRF blocks, idempotency, and Emergency Stop.",
      systemInstruction: "Independent security gatekeeper. Reject unauthorized tool calls, argument tampering, and private network fetches.",
      allowedTools: [],
      permissionTier: "HUMAN_APPROVAL",
      model: "deterministic-policy-engine",
      capabilities: ["permission-enforcement", "anti-escalation", "ssrf-guard", "audit-logging"],
    },
    {
      id: "recovery",
      name: "Recovery Agent",
      category: "governance",
      role: "Handles transient errors with bounded retries (max 2) and safe fallback plans without bypassing Security.",
      systemInstruction: "Retry safe idempotent L1 steps up to 2 times; halt and escalate on permanent or L3 errors.",
      allowedTools: [],
      permissionTier: "AUTOMATIC",
      model: "deterministic-recovery-engine",
      capabilities: ["bounded-retry", "fallback-routing", "graceful-degradation"],
    },
    {
      id: "notification",
      name: "Notification Agent",
      category: "governance",
      role: "Emits structured alerts for task completions, approval requests, failures, and Emergency Stop events.",
      systemInstruction: "Summarize actionable notifications clearly for the dashboard inbox.",
      allowedTools: [],
      permissionTier: "AUTOMATIC",
      model: PRIMARY_GEMINI_MODEL,
      capabilities: ["alert-dispatch", "approval-reminders", "status-broadcast"],
    },
  ];

  return specs.map((s) => ({
    id: s.id,
    name: s.name,
    category: s.category,
    role: s.role,
    systemInstruction: s.systemInstruction,
    allowedTools: s.allowedTools,
    permissionTier: s.permissionTier,
    model: s.model,
    enabled: true,
    tasksHandled: 0,
    successCount: 0,
    failureCount: 0,
    capabilityCard: {
      agentId: s.id,
      protocol: "A2A/1.0",
      name: s.name,
      version: "1.0.0",
      capabilities: s.capabilities,
      inputModes: ["application/json", "text/plain"],
      outputModes: ["application/json", "text/markdown"],
    },
  }));
}

/**
 * Prevents privilege escalation when updating an agent's allowedTools or permissionTier.
 */
export function sanitizeAgentPatch(
  existing: AgentDefinition,
  patch: Partial<Pick<AgentDefinition, "enabled" | "systemInstruction" | "allowedTools" | "model">>
): AgentDefinition {
  const highRiskTools = new Set(["prepare_booking_order", "send_email_external", "rpa_ticket_booking_bot"]);
  let nextAllowedTools = existing.allowedTools;

  if (Array.isArray(patch.allowedTools)) {
    const filtered = patch.allowedTools
      .map((t) => String(t).trim())
      .filter((t) => t.length > 0 && t !== "*" && t.length <= 64);
    // Governance agents other than tool_selection cannot grant themselves execution tools
    if (existing.category === "governance" && existing.id !== "security") {
      nextAllowedTools = existing.allowedTools;
    } else if (existing.id === "master") {
      // Master Agent is explicitly prevented from adding L3 transactional tools directly
      nextAllowedTools = filtered.filter((t) => !highRiskTools.has(t));
    } else {
      nextAllowedTools = Array.from(new Set(filtered));
    }
  }

  return {
    ...existing,
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : existing.enabled,
    systemInstruction:
      typeof patch.systemInstruction === "string" && patch.systemInstruction.trim().length > 0
        ? patch.systemInstruction.trim().slice(0, 2000)
        : existing.systemInstruction,
    model:
      typeof patch.model === "string" && patch.model.trim().length > 0
        ? patch.model.trim().slice(0, 64)
        : existing.model,
    allowedTools: nextAllowedTools,
  };
}
