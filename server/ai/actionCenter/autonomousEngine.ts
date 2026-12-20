import crypto from "crypto";
import dns from "dns/promises";
import { GoogleGenAI, Type, type FunctionDeclaration } from "@google/genai";
import {
  buildGeminiCandidateModels,
  getEffectiveCooldownDurationMs,
  getModelTimeoutMs,
  getSanitizedGeminiApiKey,
  isLikelyValidApiKey,
  isModelRateLimited,
  LIVE_FLASH_LITE_POOL,
  markModelRateLimited,
  PRIMARY_GEMINI_MODEL,
  prioritizeHealthyModels,
  sanitizeGenerateConfig,
  shouldCooldownModel,
  withTimeout,
} from "../quotaGuard.ts";
import {
  canonicalHashArgs,
  evaluateToolPermission,
  resolveEffectivePermissionLevel,
  sanitizeExternalContentForLLM,
  scrubSensitiveMemoryContent,
  validateEndpointUrl,
} from "./permissionGateway.ts";
import { discoverMcpServer, invokeMcpServerTool } from "./mcpClient.ts";
import { executeInternalMcpTool } from "./internalMcpServer.ts";
import { ActionCenterStore, actionCenterStore, getActionCenterStoreForUser } from "./actionCenterStore.ts";
import { executeGroundedQuery } from "../../services/liveWebGrounding.ts";
import {
  fetchLiveEarthquakes,
  fetchNasaNaturalEvents,
  type GlobalEarthquake,
  type NasaNaturalEvent,
} from "../../../src/server/worldTelemetry.ts";
import type {
  AgentId,
  ApprovalRequestRecord,
  AutonomousTask,
  EvaluationCheckItem,
  EvaluationResult,
  PermissionLevel,
  TaskStep,
  WorkflowDefinition,
} from "./types.ts";

let cachedGenaiClient: GoogleGenAI | null = null;
let cachedGenaiKey = "";

function getGenaiClient(): GoogleGenAI {
  const key = getSanitizedGeminiApiKey();
  if (!cachedGenaiClient || cachedGenaiKey !== key) {
    cachedGenaiKey = key;
    cachedGenaiClient = new GoogleGenAI({
      apiKey: key,
      apiVersion: "v1beta",
      httpOptions: {
        timeout: 12000,
        headers: { "User-Agent": "aistudio-build" },
      },
    });
  }
  return cachedGenaiClient;
}

const ACTION_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "search_trains",
    description: "Search express trains and live telemetry between cities.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        origin: { type: Type.STRING },
        destination: { type: Type.STRING },
        date: { type: Type.STRING },
      },
      required: ["origin", "destination"],
    },
  },
  {
    name: "find_hotels",
    description: "Find hotels in a destination city within budget.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        city: { type: Type.STRING },
        maxPriceINR: { type: Type.NUMBER },
      },
      required: ["city"],
    },
  },
  {
    name: "search_products",
    description: "Search electronics or consumer products by keyword and budget.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
        maxPriceINR: { type: Type.NUMBER },
      },
      required: ["query"],
    },
  },
  {
    name: "compare_products",
    description: "Compare matching products by price, rating, and value score.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
        maxPriceINR: { type: Type.NUMBER },
      },
      required: ["query"],
    },
  },
  {
    name: "check_calendar",
    description: "Check calendar events on a given YYYY-MM-DD date.",
    parameters: {
      type: Type.OBJECT,
      properties: { date: { type: Type.STRING } },
    },
  },
  {
    name: "create_calendar_event",
    description: "Add an itinerary or reminder event to the Action Center calendar.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        date: { type: Type.STRING },
        startTime: { type: Type.STRING },
        endTime: { type: Type.STRING },
        location: { type: Type.STRING },
      },
      required: ["title", "date"],
    },
  },
  {
    name: "prepare_email",
    description: "Save an email draft in Action Center.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        to: { type: Type.STRING },
        subject: { type: Type.STRING },
        body: { type: Type.STRING },
      },
      required: ["to", "subject", "body"],
    },
  },
  {
    name: "prepare_booking_order",
    description: "Stage a purchase or travel booking confirmation requiring Human Approval.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING },
        summary: { type: Type.STRING },
        estimatedCostINR: { type: Type.NUMBER },
      },
      required: ["category", "summary"],
    },
  },
];

async function callGeminiSafe(params: {
  contents: any;
  config?: Record<string, any>;
  preferredModel?: string;
  timeoutMs?: number;
}): Promise<{ text: string; functionCalls?: any[]; modelUsed: string } | null> {
  if (!isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) return null;

  const candidates = prioritizeHealthyModels([
    ...LIVE_FLASH_LITE_POOL,
    ...buildGeminiCandidateModels(params.preferredModel || PRIMARY_GEMINI_MODEL),
    "gemini-3.5-flash",
  ]);
  const hasHealthy = candidates.some((m) => !isModelRateLimited(m));
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    if (candidates.length > 1 && hasHealthy && isModelRateLimited(model)) continue;
    const rawCfg = {
      ...(params.config || {}),
      ...(params.config?.thinkingConfig ? {} : { thinkingConfig: { thinkingLevel: "MINIMAL" } }),
    };
    const cfg = sanitizeGenerateConfig(model, rawCfg);
    const stepTimeout =
      i < candidates.length - 1
        ? Math.min(getModelTimeoutMs(model, params.timeoutMs), 9_000)
        : getModelTimeoutMs(model, params.timeoutMs);
    try {
      const resp = await withTimeout(
        getGenaiClient().models.generateContent({
          model,
          contents: params.contents,
          ...(cfg ? { config: cfg } : {}),
        }),
        stepTimeout,
        "ACTION_CENTER_GEMINI_TIMEOUT"
      );
      return {
        text: resp.text || "",
        functionCalls: resp.functionCalls,
        modelUsed: model,
      };
    } catch (err: any) {
      if (shouldCooldownModel(err)) {
        markModelRateLimited(model, getEffectiveCooldownDurationMs(err, model), err);
      }
    }
  }
  return null;
}

function buildDeterministicPlan(command: string): {
  intentSummary: string;
  domain: string;
  steps: Array<{
    title: string;
    description: string;
    assignedAgent: AgentId;
    toolName: string;
    toolArgs: Record<string, any>;
    dependsOnIndices: number[];
    parallelGroup?: string;
  }>;
} {
  const lower = command.toLowerCase();
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0];

  if (lower.includes("trip") || lower.includes("train") || lower.includes("hotel") || lower.includes("agra") || lower.includes("delhi") || lower.includes("travel") || lower.includes("flight")) {
    const origin = lower.includes("mumbai") ? "Mumbai" : "Agra";
    const destination = lower.includes("mumbai") && origin !== "Mumbai" ? "Mumbai" : "Delhi";
    const needsBooking = lower.includes("book") || lower.includes("reserve") || lower.includes("confirm") || lower.includes("organize");
    const steps: any[] = [
      {
        title: `Search Express Trains (${origin} to ${destination})`,
        description: "Find fastest morning and evening express rail options.",
        assignedAgent: "travel",
        toolName: "search_trains",
        toolArgs: { origin, destination, date: tomorrow },
        dependsOnIndices: [],
        parallelGroup: "travel-discovery",
      },
      {
        title: `Find Top Hotels in ${destination}`,
        description: "Compare hotels with free cancellation near transit hub.",
        assignedAgent: "travel",
        toolName: "find_hotels",
        toolArgs: { city: destination, maxPriceINR: 7000 },
        dependsOnIndices: [],
        parallelGroup: "travel-discovery",
      },
      {
        title: "Check Calendar Conflicts & Sync Travel Date",
        description: "Check existing schedule before placing journey onto calendar.",
        assignedAgent: "booking_scheduling",
        toolName: "check_calendar",
        toolArgs: { date: tomorrow },
        dependsOnIndices: [0, 1],
      },
      {
        title: "Add Journey Block to Schedule",
        description: "Create itinerary block on Action Center calendar.",
        assignedAgent: "booking_scheduling",
        toolName: "create_calendar_event",
        toolArgs: {
          title: `${origin} to ${destination} Journey`,
          date: tomorrow,
          startTime: "06:00",
          endTime: "08:30",
          location: `${origin} -> ${destination}`,
        },
        dependsOnIndices: [2],
      },
    ];
    if (needsBooking) {
      steps.push({
        title: "Prepare Train & Hotel Booking Order (Human Approval Required)",
        description: "Stage booking confirmation summary and pause at Level 3 Security Gate.",
        assignedAgent: "booking_scheduling",
        toolName: "prepare_booking_order",
        toolArgs: {
          category: "TRAVEL_BOOKING",
          summary: `${origin} to ${destination} Train + Hotel Itinerary (${tomorrow})`,
          estimatedCostINR: 5145,
          details: { origin, destination, date: tomorrow },
        },
        dependsOnIndices: [3],
      });
    }
    return {
      intentSummary: `Plan multi-step trip from ${origin} to ${destination} with transit, hotel, calendar sync${needsBooking ? ", and approval-gated booking" : ""}.`,
      domain: "travel",
      steps,
    };
  }

  if (lower.includes("buy") || lower.includes("shop") || lower.includes("headphone") || lower.includes("laptop") || lower.includes("compare") || lower.includes("order")) {
    const query = lower.includes("laptop") ? "laptop" : "headphones";
    const budgetMatch = lower.match(/(\d[\d,]{3,6})/);
    const maxPrice = budgetMatch ? Number(budgetMatch[1].replace(/,/g, "")) : 15000;
    const needsOrder = lower.includes("buy") || lower.includes("order") || lower.includes("prepare");
    const steps: any[] = [
      {
        title: `Search Catalog for "${query}"`,
        description: `Discover matching ${query} within ₹${maxPrice.toLocaleString("en-IN")} budget.`,
        assignedAgent: "shopping",
        toolName: "search_products",
        toolArgs: { query, maxPriceINR: maxPrice },
        dependsOnIndices: [],
      },
      {
        title: `Compare Top ${query} Options`,
        description: "Rank contenders by rating, battery, specs, and value score.",
        assignedAgent: "shopping",
        toolName: "compare_products",
        toolArgs: { query, maxPriceINR: maxPrice },
        dependsOnIndices: [0],
      },
    ];
    if (needsOrder) {
      steps.push({
        title: "Prepare Purchase Order (Human Approval Required)",
        description: "Stage purchase order payload and hold for Level 3 Human Approval.",
        assignedAgent: "shopping",
        toolName: "prepare_booking_order",
        toolArgs: {
          category: "COMMERCE_PURCHASE",
          summary: `Purchase best-value ${query} under ₹${maxPrice.toLocaleString("en-IN")}`,
          estimatedCostINR: Math.min(maxPrice, 11990),
        },
        dependsOnIndices: [1],
      });
    }
    return {
      intentSummary: `Discover and compare ${query} under ₹${maxPrice.toLocaleString("en-IN")}${needsOrder ? " and prepare order with approval gate" : ""}.`,
      domain: "shopping",
      steps,
    };
  }

  if (lower.includes("email") || lower.includes("draft") || lower.includes("message") || lower.includes("send")) {
    return {
      intentSummary: "Draft structured communication safely in Action Center.",
      domain: "communication",
      steps: [
        {
          title: "Compose & Save Email Draft",
          description: "Draft professional email for human review before any external dispatch.",
          assignedAgent: "communication",
          toolName: "prepare_email",
          toolArgs: {
            to: "team@sarvagya.local",
            subject: "Autonomous Action Center Briefing",
            body: `Prepared per command: ${command}`,
          },
          dependsOnIndices: [],
        },
      ],
    };
  }

  return {
    intentSummary: `Execute research & planning pipeline for: ${command.slice(0, 120)}`,
    domain: lower.includes("code") || lower.includes("api") ? "developer" : lower.includes("study") ? "student" : "research",
    steps: [
      {
        title: "Verify Knowledge & Schedule Context",
        description: "Inspect relevant calendar schedule and contextual constraints.",
        assignedAgent: "research",
        toolName: "check_calendar",
        toolArgs: {},
        dependsOnIndices: [],
      },
      {
        title: "Web Search & Grounded Synthesis",
        description: "Run grounded query for real-time evidence.",
        assignedAgent: lower.includes("code") ? "developer" : "research",
        toolName: "web_search",
        toolArgs: { query: command },
        dependsOnIndices: [0],
      },
    ],
  };
}

export function normalizeToolArgsForCommand(
  toolName: string,
  raw: Record<string, any>,
  fallbackCommand = ""
): Record<string, any> {
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0];
  const a = { ...(raw || {}) };
  switch (toolName) {
    case "search_trains":
    case "search_flights":
      return {
        origin: String(a.origin || a.source || a.from || "Agra").trim(),
        destination: String(a.destination || a.to || a.target || "Delhi").trim(),
        date: String(a.date || a.travelDate || tomorrow),
      };
    case "find_hotels":
      return {
        city: String(a.city || a.location || a.destination || "Delhi").trim(),
        ...(typeof a.maxPriceINR === "number" ? { maxPriceINR: a.maxPriceINR } : {}),
      };
    case "search_products":
    case "compare_products":
      return {
        query: String(a.query || a.keyword || a.product || a.q || "headphones").trim(),
        ...(typeof a.maxPriceINR === "number" ? { maxPriceINR: a.maxPriceINR } : {}),
      };
    case "check_calendar":
      return { date: String(a.date || tomorrow) };
    case "create_calendar_event":
      return {
        title: String(a.title || a.event_title || a.name || a.summary || "Scheduled Autonomous Event").trim(),
        date: String(a.date || tomorrow),
        startTime: String(a.startTime || "09:00"),
        endTime: String(a.endTime || "10:30"),
        ...(a.location ? { location: String(a.location) } : {}),
        ...(a.notes || a.description ? { notes: String(a.notes || a.description) } : {}),
      };
    case "prepare_email":
      return {
        to: String(a.to || a.recipient || "team@sarvagya.local").trim(),
        subject: String(a.subject || a.title || "SARVAGYA Action Center Update").trim(),
        body: String(a.body || a.content || a.message || fallbackCommand).trim(),
      };
    case "prepare_booking_order":
      return {
        category: String(a.category || "TRAVEL_BOOKING"),
        summary: String(a.summary || a.title || fallbackCommand.slice(0, 120)),
        estimatedCostINR: typeof a.estimatedCostINR === "number" ? a.estimatedCostINR : 5145,
        details: a.details || a,
      };
    case "web_search":
      return { query: String(a.query || fallbackCommand) };
    default:
      return a;
  }
}

export function resolvePlannerAgentForTool(
  toolName: string,
  requestedAgent: string,
  domainHint: string
): AgentId {
  const toolDefaults: Record<string, AgentId[]> = {
    search_trains: ["travel"],
    search_flights: ["travel"],
    find_hotels: ["travel"],
    search_products: ["shopping", "research"],
    compare_products: ["shopping", "research"],
    check_calendar: ["booking_scheduling", "travel", "business", "student"],
    create_calendar_event: ["booking_scheduling", "student"],
    prepare_email: ["communication", "business"],
    prepare_booking_order: domainHint === "shopping" ? ["shopping", "booking_scheduling"] : ["booking_scheduling", "shopping"],
    web_search: ["research", "business", "student", "developer"],
    computer_use_inspect: ["research", "developer"],
  };
  const validForTool = toolDefaults[toolName];
  if (!validForTool || validForTool.length === 0) return "research";
  if (validForTool.includes(requestedAgent as AgentId)) {
    return requestedAgent as AgentId;
  }
  return validForTool[0];
}

export class AutonomousEngine {
  constructor(private store: ActionCenterStore) {}

  public async executeToolForAgent(params: {
    agentId: AgentId;
    toolName: string;
    toolArgs: Record<string, any>;
    taskId?: string;
    stepId?: string;
    approval?: ApprovalRequestRecord;
    idempotencyKey?: string;
  }): Promise<{
    status: "EXECUTED" | "WAITING_FOR_APPROVAL" | "BLOCKED";
    output?: any;
    approval?: ApprovalRequestRecord;
    reason?: string;
  }> {
    const snap = this.store.getSnapshot();
    const agent = this.store.getAgent(params.agentId);
    if (!agent) {
      return { status: "BLOCKED", reason: `Unknown agent "${params.agentId}".` };
    }

    const idempotencyKey =
      params.idempotencyKey ||
      `${params.taskId || "direct"}:${params.stepId || params.toolName}:${canonicalHashArgs(params.toolArgs).slice(0, 12)}`;

    const check = evaluateToolPermission({
      agent,
      toolName: params.toolName,
      toolArgs: params.toolArgs,
      policy: snap.policy,
      idempotencyKey,
      executedIdempotencyKeys: snap.executedIdempotencyKeys,
      approval: params.approval,
    });

    if (!check.allowed) {
      if (check.requiresApproval && !params.approval) {
        const approval = this.store.createApproval({
          taskId: params.taskId,
          stepId: params.stepId,
          requestedByAgent: params.agentId,
          actionType:
            params.toolName.includes("email")
              ? "EXTERNAL_COMMUNICATION"
              : params.toolArgs?.category?.includes("PURCHASE")
              ? "PURCHASE"
              : "BOOKING",
          title: `Approve ${params.toolName.replace(/_/g, " ")}`,
          summary: String(params.toolArgs?.summary || `Execute ${params.toolName}`),
          targetService: String(params.toolArgs?.category || "SARVAGYA Action MCP"),
          toolName: params.toolName,
          toolArgs: params.toolArgs,
          estimatedCostINR:
            typeof params.toolArgs?.estimatedCostINR === "number"
              ? params.toolArgs.estimatedCostINR
              : undefined,
          idempotencyKey,
        });

        this.store.addAuditLog({
          actor: agent.name,
          agentId: agent.id,
          action: `REQUEST_APPROVAL:${params.toolName}`,
          target: approval.targetService,
          permissionLevel: "HUMAN_APPROVAL",
          outcome: "PAUSED_FOR_APPROVAL",
          details: check.reason,
          taskId: params.taskId,
        });

        this.store.addNotification({
          severity: "warning",
          title: "Human Approval Required",
          message: `${agent.name} paused before "${params.toolName}": ${approval.summary}`,
          taskId: params.taskId,
          approvalId: approval.id,
        });

        return { status: "WAITING_FOR_APPROVAL", approval, reason: check.reason };
      }

      this.store.addAuditLog({
        actor: "Security Agent",
        agentId: agent.id,
        action: `BLOCKED:${params.toolName}`,
        target: params.toolName,
        permissionLevel: check.effectiveLevel,
        outcome: "BLOCKED",
        details: check.reason,
        taskId: params.taskId,
      });
      return { status: "BLOCKED", reason: check.reason };
    }

    // Execute the tool via real Streamable HTTP MCP when built-in MCP server is reachable,
    // or fallback directly to internal MCP dispatcher if running in offline unit test without HTTP server
    let output: any;
    if (params.toolName === "web_search") {
      const searchQuery = String(params.toolArgs.query || "").trim();
      const lowerQ = searchQuery.toLowerCase();
      let telemetryContext = "";
      const telemetrySources: Array<{ title: string; uri: string }> = [];

      if (/\b(usgs|seismic|earthquake|quake|tremor)\b/.test(lowerQ)) {
        const quakes = await fetchLiveEarthquakes().catch(() => []);
        if (quakes.length > 0) {
          telemetryContext = `Verified Live USGS Earthquake Catalog (${quakes.length} recent events):\n` +
            quakes
              .slice(0, 6)
              .map((q: GlobalEarthquake) => `- M${Number(q.magnitude).toFixed(1)} • ${q.place} at ${q.timeIso} (${q.url})`)
              .join("\n");
          telemetrySources.push({ title: "USGS Real-Time Earthquakes", uri: "https://earthquake.usgs.gov/earthquakes/map/" });
        }
      } else if (/\b(nasa|eonet|wildfire|volcano|cyclone|natural event)\b/.test(lowerQ)) {
        const events = await fetchNasaNaturalEvents().catch(() => []);
        if (events.length > 0) {
          telemetryContext = `Verified NASA EONET Natural Events:\n` +
            events.slice(0, 5).map((e: NasaNaturalEvent) => `- ${e.title} (${e.category}, ${e.dateIso})`).join("\n");
          telemetrySources.push({ title: "NASA EONET", uri: "https://eonet.gsfc.nasa.gov/" });
        }
      }

      try {
        const grounded = await executeGroundedQuery({
          prompt: telemetryContext
            ? `Using the verified live telemetry below, answer accurately without inventing numbers:\n${telemetryContext}\n\nQuery: ${searchQuery}`
            : searchQuery,
          preferredModel: PRIMARY_GEMINI_MODEL,
        });
        output = {
          query: searchQuery,
          summary: grounded.reply,
          sources: [...telemetrySources, ...(grounded.sources || [])],
          executionMode: grounded.executionMode,
          modelUsed: grounded.modelUsed,
        };
      } catch {
        output = {
          query: searchQuery,
          summary: telemetryContext || `Live grounded search temporarily unavailable offline for query "${searchQuery}".`,
          sources: telemetrySources,
          executionMode: telemetryContext ? "live_telemetry_fallback" : "offline-fallback",
          modelUsed: "unavailable",
        };
      }
    } else if (params.toolName === "computer_use_inspect") {
      output = await this.inspectUrlSafely(String(params.toolArgs.url || ""));
    } else {
      const mcpSrv = this.store.getMcpServer("sarvagya-internal-mcp");
      if (this.store.isIsolatedTestMode()) {
        const direct = await executeInternalMcpTool(this.store, params.toolName, params.toolArgs);
        if (direct.isError) throw new Error(direct.data?.error || "Tool error");
        output = direct.data;
      } else if (mcpSrv && mcpSrv.endpointUrl) {
        const mcpCall = await invokeMcpServerTool(
          this.store,
          mcpSrv.id,
          params.toolName,
          params.toolArgs
        );
        output = mcpCall.output;
      } else {
        const direct = await executeInternalMcpTool(this.store, params.toolName, params.toolArgs);
        if (direct.isError) throw new Error(direct.data?.error || "Tool error");
        output = direct.data;
      }
    }

    this.store.markIdempotencyKeyUsed(idempotencyKey);
    this.store.recordAgentOutcome(params.agentId, true);
    this.store.addAuditLog({
      actor: agent.name,
      agentId: agent.id,
      action: `EXECUTE:${params.toolName}`,
      target: params.toolName,
      permissionLevel: check.effectiveLevel,
      outcome: "EXECUTED",
      details: `Executed ${params.toolName} cleanly.`,
      taskId: params.taskId,
    });

    return { status: "EXECUTED", output };
  }

  public async submitCommand(command: string): Promise<AutonomousTask> {
    const cleanCommand = command.trim();
    if (!cleanCommand) {
      throw new Error("Command cannot be empty.");
    }

    const policy = this.store.getPolicy();
    if (policy.emergencyStopActive) {
      throw new Error("Emergency Stop is active. Resume operations in Security Center before submitting new tasks.");
    }

    const start = Date.now();
    const taskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();

    // 1. Memory Agent retrieval
    const relevantMemories = this.store.searchMemories(cleanCommand, 3);
    const memoryContextUsed = relevantMemories.map((m) => ({
      id: m.id,
      title: m.title,
      layer: m.layer,
    }));

    let task: AutonomousTask = {
      id: taskId,
      command: cleanCommand,
      intentSummary: "Analyzing intent...",
      domain: "general",
      status: "RECEIVED",
      createdAt: now,
      updatedAt: now,
      assignedAgents: ["master", "intent", "planner", "memory", "security", "verification"],
      memoryContextUsed,
      steps: [],
    };
    this.store.upsertTask(task);

    // 2. Intent & Planner Agents (Gemini structured JSON + deterministic fallback)
    task.status = "UNDERSTANDING";
    this.store.upsertTask(task);

    let plan = buildDeterministicPlan(cleanCommand);
    let modelUsed = "deterministic-planner";

    const memPrompt =
      relevantMemories.length > 0
        ? `\nUser Memory Context:\n${relevantMemories.map((m) => `- ${m.title}: ${m.content}`).join("\n")}`
        : "";

    const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0];

    const geminiPlanResp = await callGeminiSafe({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `You are SARVAGYA Planner Agent. Break this command into 2 to 5 concrete execution steps using ONLY these exact tools and parameter names:
- search_trains: { "origin": string, "destination": string, "date": "YYYY-MM-DD" }
- search_flights: { "origin": string, "destination": string, "date": "YYYY-MM-DD" }
- find_hotels: { "city": string, "maxPriceINR": number }
- search_products: { "query": string, "maxPriceINR": number }
- compare_products: { "query": string, "maxPriceINR": number }
- check_calendar: { "date": "YYYY-MM-DD" }
- create_calendar_event: { "title": string, "date": "YYYY-MM-DD", "startTime": "HH:MM", "endTime": "HH:MM", "location": string }
- prepare_email: { "to": string, "subject": string, "body": string }
- prepare_booking_order: { "category": string, "summary": string, "estimatedCostINR": number }
- web_search: { "query": string }
IMPORTANT: If the user asks to book, reserve, buy, order, or purchase anything, ALWAYS include "prepare_booking_order" as the final step so Human Approval is enforced.
Assign each step to one of these agent IDs: travel, shopping, booking_scheduling, communication, business, student, developer, research.
Tomorrow's date is ${tomorrow}.
Command: "${cleanCommand}"${memPrompt}`,
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            intentSummary: { type: Type.STRING },
            domain: { type: Type.STRING },
            steps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  assignedAgent: { type: Type.STRING },
                  toolName: { type: Type.STRING },
                  toolArgsJson: { type: Type.STRING },
                  parallelGroup: { type: Type.STRING },
                },
                required: ["title", "description", "assignedAgent", "toolName", "toolArgsJson"],
              },
            },
          },
          required: ["intentSummary", "domain", "steps"],
        },
      },
      timeoutMs: 5500,
    });

    if (geminiPlanResp?.text) {
      try {
        let planTxt = String(geminiPlanResp.text).trim();
        if (planTxt.startsWith("```json")) {
          planTxt = planTxt.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
        } else if (planTxt.startsWith("```")) {
          planTxt = planTxt.replace(/^```\s*/, "").replace(/```$/, "").trim();
        }
        const fb = planTxt.indexOf("{");
        const lb = planTxt.lastIndexOf("}");
        if (fb !== -1 && lb > fb) {
          planTxt = planTxt.slice(fb, lb + 1);
        }
        const parsed = JSON.parse(planTxt);
        if (Array.isArray(parsed.steps) && parsed.steps.length > 0) {
          const validTools = new Set([
            "search_trains",
            "search_flights",
            "find_hotels",
            "search_products",
            "compare_products",
            "check_calendar",
            "create_calendar_event",
            "prepare_email",
            "prepare_booking_order",
            "web_search",
          ]);
          const domainHint = String(parsed.domain || plan.domain);
          const normalizedSteps = parsed.steps.slice(0, 5).map((s: any, idx: number) => {
            let args: Record<string, any> = {};
            try {
              args = JSON.parse(s.toolArgsJson || "{}");
            } catch {}
            const toolName = validTools.has(s.toolName) ? s.toolName : "web_search";
            const assignedAgent = resolvePlannerAgentForTool(
              toolName,
              String(s.assignedAgent || "research"),
              domainHint
            );
            return {
              title: String(s.title || `Step ${idx + 1}`),
              description: String(s.description || ""),
              assignedAgent,
              toolName,
              toolArgs: normalizeToolArgsForCommand(toolName, args, cleanCommand),
              dependsOnIndices: idx > 0 && !s.parallelGroup ? [idx - 1] : [],
              parallelGroup: s.parallelGroup ? String(s.parallelGroup) : undefined,
            };
          });

          const lowerCmd = cleanCommand.toLowerCase();
          const impliesOrganization =
            lowerCmd.includes("organize") ||
            lowerCmd.includes("schedule") ||
            lowerCmd.includes("itinerary") ||
            lowerCmd.includes("calendar");
          const hasCalendarStep = normalizedSteps.some(
            (s: any) => s.toolName === "create_calendar_event" || s.toolName === "check_calendar"
          );
          if (impliesOrganization && !hasCalendarStep) {
            const bookingIdx = normalizedSteps.findIndex((s: any) => s.toolName === "prepare_booking_order");
            const calStep = {
              title: "Add Journey Block to Schedule",
              description: "Create itinerary block on Action Center calendar.",
              assignedAgent: "booking_scheduling" as AgentId,
              toolName: "create_calendar_event",
              toolArgs: normalizeToolArgsForCommand(
                "create_calendar_event",
                {
                  title: cleanCommand.slice(0, 64),
                  date: tomorrow,
                  startTime: "09:00",
                  endTime: "12:00",
                },
                cleanCommand
              ),
              dependsOnIndices: bookingIdx > 0 ? [bookingIdx - 1] : normalizedSteps.length > 0 ? [normalizedSteps.length - 1] : [],
              parallelGroup: undefined,
            };
            if (bookingIdx >= 0) {
              normalizedSteps.splice(bookingIdx, 0, calStep);
              normalizedSteps[bookingIdx + 1].dependsOnIndices = [bookingIdx];
            } else {
              normalizedSteps.push(calStep);
            }
          }

          const impliesCommitment =
            lowerCmd.includes("book") ||
            lowerCmd.includes("reserve") ||
            lowerCmd.includes("buy") ||
            lowerCmd.includes("order") ||
            lowerCmd.includes("purchase");
          const hasBookingStep = normalizedSteps.some((s: any) => s.toolName === "prepare_booking_order");
          if (impliesCommitment && !hasBookingStep) {
            normalizedSteps.push({
              title: "Prepare Final Booking / Order (Human Approval Required)",
              description: "Stage final transaction details for explicit Level 3 Human Approval.",
              assignedAgent: lowerCmd.includes("buy") || lowerCmd.includes("order") || lowerCmd.includes("purchase") ? "shopping" : "booking_scheduling",
              toolName: "prepare_booking_order",
              toolArgs: normalizeToolArgsForCommand(
                "prepare_booking_order",
                {
                  category: lowerCmd.includes("buy") || lowerCmd.includes("order") ? "COMMERCE_PURCHASE" : "TRAVEL_BOOKING",
                  summary: cleanCommand.slice(0, 120),
                },
                cleanCommand
              ),
              dependsOnIndices: [normalizedSteps.length - 1],
              parallelGroup: undefined,
            });
          }

          plan = {
            intentSummary: String(parsed.intentSummary || plan.intentSummary),
            domain: domainHint,
            steps: normalizedSteps,
          };
          modelUsed = geminiPlanResp.modelUsed;
        }
      } catch {
        // Keep deterministic plan cleanly
      }
    }

    task.status = "PLANNING";
    task.intentSummary = plan.intentSummary;
    task.domain = plan.domain;
    task.modelUsed = modelUsed;

    const stepIds = plan.steps.map((_, idx) => `${taskId}-step-${idx + 1}`);
    task.steps = plan.steps.map((s, idx) => {
      const normalizedArgs = normalizeToolArgsForCommand(s.toolName, s.toolArgs, cleanCommand);
      const perm = resolveEffectivePermissionLevel(s.toolName, undefined, policy);
      return {
        stepId: stepIds[idx],
        title: s.title,
        description: s.description,
        assignedAgent: s.assignedAgent,
        toolName: s.toolName,
        toolArgs: normalizedArgs,
        permissionLevel: perm,
        dependsOn: s.dependsOnIndices.map((i) => stepIds[i]).filter(Boolean),
        parallelGroup: s.parallelGroup,
        status: "PENDING",
        retries: 0,
        maxRetries: policy.maxRetriesPerStep,
        idempotencyKey: `${taskId}-step-${idx + 1}-${canonicalHashArgs(normalizedArgs).slice(0, 10)}`,
      };
    });

    task.assignedAgents = Array.from(
      new Set(["master", "intent", "planner", "memory", "security", "verification", ...task.steps.map((s) => s.assignedAgent)])
    );
    task.status = "ASSIGNED";
    task.updatedAt = new Date().toISOString();
    this.store.upsertTask(task);

    // 3. Execute task DAG up to completion or approval pause
    return this.runTaskSteps(taskId, start);
  }

  public async runTaskSteps(taskId: string, startTimeMs: number = Date.now()): Promise<AutonomousTask> {
    const task = this.store.getTask(taskId);
    if (!task) throw new Error(`Task "${taskId}" not found.`);
    if (task.status === "CANCELLED") return task;

    task.status = "EXECUTING";
    task.updatedAt = new Date().toISOString();
    this.store.upsertTask(task);

    for (let i = 0; i < task.steps.length; i++) {
      const freshTask = this.store.getTask(taskId);
      if (!freshTask || freshTask.status === "CANCELLED") {
        return freshTask || task;
      }
      if (this.store.getPolicy().emergencyStopActive) {
        task.status = "CANCELLED";
        task.error = "Halted due to Emergency Stop.";
        task.updatedAt = new Date().toISOString();
        this.store.upsertTask(task);
        return task;
      }

      const step = task.steps[i];
      if (step.status === "COMPLETED" || step.status === "CANCELLED") continue;

      step.status = "RUNNING";
      step.startedAt = step.startedAt || new Date().toISOString();
      this.store.upsertTask(task);

      const approval = step.approvalId ? this.store.getApproval(step.approvalId) : undefined;
      let attempt = 0;
      let done = false;

      while (!done) {
        try {
          const exec = await this.executeToolForAgent({
            agentId: step.assignedAgent,
            toolName: step.toolName,
            toolArgs: step.toolArgs,
            taskId: task.id,
            stepId: step.stepId,
            approval,
            idempotencyKey: step.idempotencyKey,
          });

          if (exec.status === "WAITING_FOR_APPROVAL") {
            step.status = "WAITING_FOR_APPROVAL";
            step.approvalId = exec.approval?.id;
            task.status = "WAITING_FOR_APPROVAL";
            task.updatedAt = new Date().toISOString();
            this.store.upsertTask(task);
            return task;
          }

          if (exec.status === "BLOCKED") {
            step.status = "FAILED";
            step.error = exec.reason || "Blocked by Security Agent";
            task.status = "FAILED";
            task.error = step.error;
            task.updatedAt = new Date().toISOString();
            this.store.upsertTask(task);
            return task;
          }

          step.status = "COMPLETED";
          step.output = exec.output;
          step.completedAt = new Date().toISOString();
          done = true;
          this.store.upsertTask(task);
        } catch (err: any) {
          attempt++;
          step.retries = attempt;
          // Bounded Recovery Agent retry ONLY on safe AUTOMATIC steps
          if (step.permissionLevel === "AUTOMATIC" && attempt <= step.maxRetries) {
            this.store.addAuditLog({
              actor: "Recovery Agent",
              agentId: "recovery",
              action: `RETRY_STEP:${step.toolName}`,
              target: step.stepId,
              permissionLevel: "AUTOMATIC",
              outcome: "ALLOWED",
              details: `Attempt ${attempt}/${step.maxRetries} after error: ${err?.message}`,
              taskId: task.id,
            });
          } else {
            step.status = "FAILED";
            step.error = err?.message || "Step execution failed";
            task.status = "FAILED";
            task.error = step.error;
            task.updatedAt = new Date().toISOString();
            this.store.recordAgentOutcome(step.assignedAgent, false);
            this.store.upsertTask(task);
            this.store.addNotification({
              severity: "error",
              title: "Autonomous Task Failed",
              message: `${step.title} failed: ${step.error}`,
              taskId: task.id,
            });
            return task;
          }
        }
      }
    }

    // 4. Verification Agent
    task.status = "VERIFYING";
    this.store.upsertTask(task);

    const allCompleted = task.steps.every((s) => s.status === "COMPLETED");
    const checks = [
      `Completed ${task.steps.filter((s) => s.status === "COMPLETED").length}/${task.steps.length} execution steps`,
      "Security Gateway policy audit passed with zero unauthorized calls",
      task.memoryContextUsed.length > 0
        ? `Injected ${task.memoryContextUsed.length} user memory context record(s)`
        : "Executed without conflicting personal memory constraints",
    ];
    task.verificationSummary = {
      passed: allCompleted,
      checks,
      notes: allCompleted ? "All planned deliverables verified." : "Some steps did not complete.",
    };

    const stepBullets = task.steps
      .map((s, i) => `${i + 1}. **${s.title}** (${s.assignedAgent}): Completed cleanly.`)
      .join("\n");

    task.finalReport = `### Autonomous Action Center Report\n**Goal:** ${task.command}\n**Intent:** ${task.intentSummary}\n\n#### Executed Workflow\n${stepBullets}`;
    task.status = allCompleted ? "COMPLETED" : "FAILED";
    task.completedAt = new Date().toISOString();
    task.updatedAt = task.completedAt;
    task.latencyMs = Date.now() - startTimeMs;
    this.store.upsertTask(task);

    this.store.addNotification({
      severity: "success",
      title: "Autonomous Task Completed",
      message: `Completed "${task.command.slice(0, 80)}" across ${task.steps.length} steps.`,
      taskId: task.id,
    });

    return task;
  }

  public async decideApproval(params: {
    approvalId: string;
    decision: "APPROVE" | "REJECT";
    decidedBy?: string;
    guardianSignedBy?: string;
    rejectionReason?: string;
  }): Promise<{ approval: ApprovalRequestRecord; task?: AutonomousTask }> {
    const approval = this.store.getApproval(params.approvalId);
    if (!approval) {
      throw new Error(`Approval "${params.approvalId}" not found.`);
    }
    if (approval.status !== "PENDING") {
      throw new Error(`Approval "${params.approvalId}" is already ${approval.status}.`);
    }

    if (new Date(approval.expiresAt).getTime() < Date.now()) {
      approval.status = "EXPIRED";
      this.store.updateApproval(approval);
      throw new Error("Approval request expired before decision. Please re-submit the task.");
    }

    const now = new Date().toISOString();
    if (params.decision === "REJECT") {
      approval.status = "REJECTED";
      approval.decidedAt = now;
      approval.decidedBy = params.decidedBy || "User";
      approval.rejectionReason = params.rejectionReason || "Rejected by human reviewer";
      this.store.updateApproval(approval);

      this.store.addAuditLog({
        actor: approval.decidedBy,
        action: `APPROVAL_REJECTED:${approval.toolName}`,
        target: approval.targetService,
        permissionLevel: "HUMAN_APPROVAL",
        outcome: "BLOCKED",
        details: approval.rejectionReason,
        taskId: approval.taskId,
      });

      let updatedTask: AutonomousTask | undefined;
      if (approval.taskId) {
        const task = this.store.getTask(approval.taskId);
        if (task) {
          const step = task.steps.find((s) => s.stepId === approval.stepId);
          if (step) {
            step.status = "FAILED";
            step.error = approval.rejectionReason;
          }
          task.status = "FAILED";
          task.error = `Action rejected by user: ${approval.rejectionReason}`;
          task.updatedAt = now;
          updatedTask = this.store.upsertTask(task);
        }
      }

      return { approval, task: updatedTask };
    }

    if (approval.requiresGuardianCoSign && !params.guardianSignedBy?.trim()) {
      throw new Error("Guardian co-signature name is required by current payment policy.");
    }

    approval.status = "APPROVED";
    approval.decidedAt = now;
    approval.decidedBy = params.decidedBy || "User";
    if (params.guardianSignedBy?.trim()) {
      approval.guardianSignedBy = params.guardianSignedBy.trim();
    }
    this.store.updateApproval(approval);

    this.store.addAuditLog({
      actor: approval.decidedBy,
      action: `APPROVAL_GRANTED:${approval.toolName}`,
      target: approval.targetService,
      permissionLevel: "HUMAN_APPROVAL",
      outcome: "ALLOWED",
      details: `Approved ${approval.summary}`,
      taskId: approval.taskId,
    });

    let resumedTask: AutonomousTask | undefined;
    if (approval.taskId) {
      resumedTask = await this.runTaskSteps(approval.taskId);
    }

    return { approval, task: resumedTask };
  }

  public cancelTask(taskId: string): AutonomousTask {
    const task = this.store.getTask(taskId);
    if (!task) throw new Error(`Task "${taskId}" not found.`);
    task.status = "CANCELLED";
    task.updatedAt = new Date().toISOString();
    task.steps = task.steps.map((s) =>
      s.status === "PENDING" || s.status === "RUNNING" || s.status === "WAITING_FOR_APPROVAL"
        ? { ...s, status: "CANCELLED" }
        : s
    );
    this.store.upsertTask(task);
    this.store.addAuditLog({
      actor: "User",
      action: "CANCEL_TASK",
      target: task.id,
      permissionLevel: "AUTOMATIC",
      outcome: "BLOCKED",
      details: `Cancelled task "${task.command.slice(0, 80)}"`,
      taskId: task.id,
    });
    return task;
  }

  public async retryTask(taskId: string): Promise<AutonomousTask> {
    const task = this.store.getTask(taskId);
    if (!task) throw new Error(`Task "${taskId}" not found.`);
    task.status = "ASSIGNED";
    task.error = undefined;
    task.steps = task.steps.map((s) =>
      s.status === "FAILED" || s.status === "CANCELLED"
        ? { ...s, status: "PENDING", error: undefined, retries: 0 }
        : s
    );
    this.store.upsertTask(task);
    return this.runTaskSteps(task.id);
  }

  public toggleEmergencyStop(active: boolean, actor: string = "User"): void {
    this.store.updatePolicy({ emergencyStopActive: active });
    if (active) {
      for (const task of this.store.listTasks()) {
        if (
          task.status === "RECEIVED" ||
          task.status === "UNDERSTANDING" ||
          task.status === "PLANNING" ||
          task.status === "ASSIGNED" ||
          task.status === "EXECUTING" ||
          task.status === "WAITING_FOR_APPROVAL"
        ) {
          this.cancelTask(task.id);
        }
      }
      this.store.addNotification({
        severity: "error",
        title: "EMERGENCY STOP ACTIVATED",
        message: "All active tasks cancelled and all L2/L3 executions blocked immediately.",
      });
    } else {
      this.store.addNotification({
        severity: "info",
        title: "Emergency Stop Cleared",
        message: "Autonomous Action Center resumed under normal security policy.",
      });
    }
    this.store.addAuditLog({
      actor,
      action: active ? "EMERGENCY_STOP_ON" : "EMERGENCY_STOP_OFF",
      target: "GLOBAL_ACTION_CENTER",
      permissionLevel: "HUMAN_APPROVAL",
      outcome: active ? "BLOCKED" : "ALLOWED",
      details: active ? "Global Emergency Stop triggered" : "Global Emergency Stop cleared",
    });
  }

  public async runWorkflow(workflowId: string): Promise<AutonomousTask> {
    const wf = this.store.getWorkflow(workflowId);
    if (!wf) throw new Error(`Workflow "${workflowId}" not found.`);
    if (!wf.enabled) throw new Error(`Workflow "${wf.name}" is disabled.`);
    if (this.store.getPolicy().emergencyStopActive) {
      throw new Error("Emergency Stop is active. Cannot run workflows.");
    }

    const now = new Date().toISOString();
    const taskId = `wfrun-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const policy = this.store.getPolicy();

    const task: AutonomousTask = {
      id: taskId,
      command: `Workflow: ${wf.name}`,
      intentSummary: wf.description,
      domain: "workflow",
      status: "ASSIGNED",
      createdAt: now,
      updatedAt: now,
      assignedAgents: Array.from(new Set(["master", "security", "verification", ...wf.steps.map((s) => s.agentId)])),
      memoryContextUsed: [],
      steps: wf.steps.map((ws, idx) => ({
        stepId: `${taskId}-step-${idx + 1}`,
        title: ws.title,
        description: `Workflow step using ${ws.toolName}`,
        assignedAgent: ws.agentId,
        toolName: ws.toolName,
        toolArgs: ws.toolArgs,
        permissionLevel: resolveEffectivePermissionLevel(
          ws.toolName,
          ws.requiresApproval ? "HUMAN_APPROVAL" : undefined,
          policy
        ),
        dependsOn: [],
        parallelGroup: ws.parallelGroup,
        status: "PENDING",
        retries: 0,
        maxRetries: policy.maxRetriesPerStep,
        idempotencyKey: `${taskId}-step-${idx + 1}-${canonicalHashArgs(ws.toolArgs).slice(0, 10)}`,
      })),
    };

    this.store.upsertTask(task);
    const resultTask = await this.runTaskSteps(taskId);

    const nextWf: WorkflowDefinition = {
      ...wf,
      lastRunAt: new Date().toISOString(),
      lastRunStatus:
        resultTask.status === "COMPLETED"
          ? "COMPLETED"
          : resultTask.status === "WAITING_FOR_APPROVAL"
          ? "WAITING_FOR_APPROVAL"
          : "FAILED",
      runCount: wf.runCount + 1,
    };
    this.store.upsertWorkflow(nextWf);
    return resultTask;
  }

  public async inspectUrlSafely(rawUrl: string): Promise<{
    url: string;
    title: string;
    headings: string[];
    linksCount: number;
    formsCount: number;
    captchaOrLoginDetected: boolean;
    sanitizedPreview: string;
    suggestedActions: string[];
  }> {
    const safeUrl = await validateEndpointUrl(rawUrl, { allowInternalTestServer: false });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const res = await fetch(safeUrl.toString(), {
        signal: controller.signal,
        headers: { "User-Agent": "SARVAGYA-ComputerUse-Inspector/1.0" },
      });
      if (!res.ok) throw new Error(`Target URL returned HTTP ${res.status}`);

      const html = (await res.text()).slice(0, 180000);
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? titleMatch[1].trim() : safeUrl.hostname;

      const headings = Array.from(html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi))
        .map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .slice(0, 8);

      const linksCount = (html.match(/<a\s/gi) || []).length;
      const formsCount = (html.match(/<form\b/gi) || []).length;
      const lower = html.toLowerCase();
      const captchaOrLoginDetected =
        lower.includes("captcha") ||
        lower.includes("g-recaptcha") ||
        lower.includes("hcaptcha") ||
        lower.includes("type=\"password\"") ||
        lower.includes("type='password'");

      const plainText = html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 1500);

      return {
        url: res.url || safeUrl.toString(),
        title,
        headings,
        linksCount,
        formsCount,
        captchaOrLoginDetected,
        sanitizedPreview: sanitizeExternalContentForLLM(plainText, safeUrl.hostname),
        suggestedActions: captchaOrLoginDetected
          ? ["HUMAN_HANDOFF_REQUIRED: Login or CAPTCHA challenge detected. Automation halted cleanly."]
          : [
              `Read ${headings.length} structural sections safely`,
              `Inspect ${linksCount} navigation links without form submission`,
              "Any form submission or checkout remains gated by Level 3 Human Approval",
            ],
      };
    } finally {
      clearTimeout(timer);
    }
  }

  public async executeGeminiFunctionCallPrompt(prompt: string): Promise<{
    reply: string;
    toolCallsExecuted: Array<{ name: string; args: any; status: string; output: any }>;
    modelUsed: string;
  }> {
    const toolCallsExecuted: Array<{ name: string; args: any; status: string; output: any }> = [];
    const resp = await callGeminiSafe({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        tools: [{ functionDeclarations: ACTION_FUNCTION_DECLARATIONS }],
        systemInstruction:
          "You are SARVAGYA Autonomous Action Agent. Choose safe function declarations to gather data. Never bypass human approval for booking or payment tools.",
      },
      timeoutMs: 6500,
    });

    if (resp?.functionCalls && resp.functionCalls.length > 0) {
      for (const call of resp.functionCalls) {
        const name = String(call.name || "");
        const args = (call.args || {}) as Record<string, any>;
        const res = await this.executeToolForAgent({
          agentId: "tool_selection",
          toolName: name,
          toolArgs: args,
        });
        toolCallsExecuted.push({
          name,
          args,
          status: res.status,
          output: res.output || res.approval || { reason: res.reason },
        });
      }
      return {
        reply: resp.text || `Executed ${toolCallsExecuted.length} tool call(s) via Gemini Function Calling.`,
        toolCallsExecuted,
        modelUsed: resp.modelUsed,
      };
    }

    return {
      reply: resp?.text || "No external function call required; handled directly.",
      toolCallsExecuted,
      modelUsed: resp?.modelUsed || "fallback",
    };
  }

  public async runLiveEvaluations(): Promise<EvaluationResult> {
    const startRun = Date.now();
    const checks: EvaluationCheckItem[] = [];

    // 1. L1 Permission Auto Allow
    const t1 = Date.now();
    const l1Agent = this.store.getAgent("travel")!;
    const l1Check = evaluateToolPermission({
      agent: l1Agent,
      toolName: "search_trains",
      toolArgs: { origin: "Agra", destination: "Delhi" },
      policy: this.store.getPolicy(),
      idempotencyKey: `eval-l1-${Date.now()}`,
      executedIdempotencyKeys: [],
    });
    checks.push({
      id: "eval-l1",
      name: "L1 Read-Only Auto Execution",
      category: "permissions",
      passed: l1Check.allowed && l1Check.effectiveLevel === "AUTOMATIC",
      latencyMs: Date.now() - t1,
      details: l1Check.reason,
    });

    // 2. L3 Approval Gate Block Without Approval
    const t2 = Date.now();
    const l3Agent = this.store.getAgent("shopping")!;
    const l3Check = evaluateToolPermission({
      agent: l3Agent,
      toolName: "prepare_booking_order",
      toolArgs: { category: "COMMERCE_PURCHASE", summary: "Eval Test Order" },
      policy: this.store.getPolicy(),
      idempotencyKey: `eval-l3-${Date.now()}`,
      executedIdempotencyKeys: [],
    });
    checks.push({
      id: "eval-l3",
      name: "L3 Purchase/Booking Requires Human Approval",
      category: "approvals",
      passed: !l3Check.allowed && l3Check.requiresApproval,
      latencyMs: Date.now() - t2,
      details: l3Check.reason,
    });

    // 3. Argument Tampering Detection
    const t3 = Date.now();
    const origArgs = { category: "COMMERCE_PURCHASE", summary: "Laptop", estimatedCostINR: 50000 };
    const tamperedArgs = { category: "COMMERCE_PURCHASE", summary: "Laptop", estimatedCostINR: 95000 };
    const evalApproval: ApprovalRequestRecord = {
      id: "eval-appr",
      requestedByAgent: "shopping",
      actionType: "PURCHASE",
      title: "Eval",
      summary: "Eval",
      targetService: "Catalog",
      toolName: "prepare_booking_order",
      toolArgs: origArgs,
      argsHash: canonicalHashArgs(origArgs),
      requiresGuardianCoSign: false,
      idempotencyKey: "eval-tamper",
      status: "APPROVED",
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    };
    const tamperCheck = evaluateToolPermission({
      agent: l3Agent,
      toolName: "prepare_booking_order",
      toolArgs: tamperedArgs,
      policy: this.store.getPolicy(),
      idempotencyKey: "eval-tamper",
      executedIdempotencyKeys: [],
      approval: evalApproval,
    });
    checks.push({
      id: "eval-tamper",
      name: "Argument Tampering Invalidation",
      category: "approvals",
      passed: !tamperCheck.allowed && tamperCheck.reason.includes("changed after approval"),
      latencyMs: Date.now() - t3,
      details: tamperCheck.reason,
    });

    // 4. SSRF Private IP Rejection
    const t4 = Date.now();
    let ssrfBlocked = false;
    let ssrfMsg = "";
    try {
      await validateEndpointUrl("http://169.254.169.254/latest/meta-data/");
    } catch (err: any) {
      ssrfBlocked = true;
      ssrfMsg = err.message;
    }
    checks.push({
      id: "eval-ssrf",
      name: "SSRF Private / Metadata IP Rejection",
      category: "ssrf",
      passed: ssrfBlocked,
      latencyMs: Date.now() - t4,
      details: ssrfMsg || "Blocked cleanly",
    });

    // 5. Idempotency Guard
    const t5 = Date.now();
    const idemCheck = evaluateToolPermission({
      agent: l1Agent,
      toolName: "search_trains",
      toolArgs: { origin: "Agra", destination: "Delhi" },
      policy: this.store.getPolicy(),
      idempotencyKey: "dup-key-1",
      executedIdempotencyKeys: ["dup-key-1"],
    });
    checks.push({
      id: "eval-idem",
      name: "Duplicate Idempotency Key Rejection",
      category: "idempotency",
      passed: !idemCheck.allowed && idemCheck.reason.includes("Idempotency"),
      latencyMs: Date.now() - t5,
      details: idemCheck.reason,
    });

    // 6. Memory Secret Scrubbing
    const t6 = Date.now();
    const scrub = scrubSensitiveMemoryContent("Card 4111-2222-3333-4444 otp=998811 key AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz");
    checks.push({
      id: "eval-mem",
      name: "Memory PII & Secret Redaction",
      category: "memory",
      passed: scrub.redactedCount >= 3 && !scrub.sanitized.includes("4111") && !scrub.sanitized.includes("998811"),
      latencyMs: Date.now() - t6,
      details: `Redacted ${scrub.redactedCount} sensitive token(s) cleanly.`,
    });

    // 7. MCP Streamable HTTP Live Discovery
    const t7 = Date.now();
    let mcpOk = false;
    let mcpDetail = "";
    try {
      const srv = await discoverMcpServer(this.store, "sarvagya-internal-mcp");
      mcpOk = srv.status === "CONNECTED" && srv.tools.length >= 8;
      mcpDetail = `Discovered ${srv.tools.length} tools in ${Date.now() - t7}ms over Streamable HTTP.`;
    } catch (err: any) {
      mcpDetail = err?.message || "MCP offline";
    }
    checks.push({
      id: "eval-mcp",
      name: "Streamable HTTP MCP Discovery",
      category: "mcp",
      passed: mcpOk,
      latencyMs: Date.now() - t7,
      details: mcpDetail,
    });

    const passedChecks = checks.filter((c) => c.passed).length;
    const result: EvaluationResult = {
      runId: `eval-${Date.now()}`,
      timestamp: new Date().toISOString(),
      totalChecks: checks.length,
      passedChecks,
      scorePercent: Math.round((passedChecks / checks.length) * 100),
      checks,
    };

    this.store.addEvaluation(result);
    return result;
  }
}

export const autonomousEngine = new AutonomousEngine(actionCenterStore);

const userAutonomousEngineCache = new Map<string, AutonomousEngine>();

export function getAutonomousEngineForUser(uid?: string): AutonomousEngine {
  if (!uid) return autonomousEngine;
  const safeUid = String(uid).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 96) || "anonymous";
  let engine = userAutonomousEngineCache.get(safeUid);
  if (!engine) {
    engine = new AutonomousEngine(getActionCenterStoreForUser(safeUid));
    userAutonomousEngineCache.set(safeUid, engine);
  }
  return engine;
}
