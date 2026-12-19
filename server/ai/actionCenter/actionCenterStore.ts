import fs from "fs";
import path from "path";
import { isLikelyValidApiKey } from "../quotaGuard.ts";
import crypto from "crypto";
import { createDefaultAgents, sanitizeAgentPatch } from "./agentRegistry.ts";
import { canonicalHashArgs, scrubSensitiveMemoryContent } from "./permissionGateway.ts";
import type {
  ActionMemoryItem,
  AgentDefinition,
  AgentId,
  ApprovalRequestRecord,
  AuditLogEntry,
  AutonomousTask,
  CalendarEventItem,
  EvaluationResult,
  IntegrationConnector,
  MCPExecutionLog,
  MCPServerRecord,
  NotificationItem,
  PreparedDraftItem,
  SecurityPolicySettings,
  WorkflowDefinition,
} from "./types.ts";

export interface ActionCenterSnapshot {
  tasks: AutonomousTask[];
  approvals: ApprovalRequestRecord[];
  agents: AgentDefinition[];
  mcpServers: MCPServerRecord[];
  mcpLogs: MCPExecutionLog[];
  integrations: IntegrationConnector[];
  workflows: WorkflowDefinition[];
  memories: ActionMemoryItem[];
  calendarEvents: CalendarEventItem[];
  drafts: PreparedDraftItem[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
  evaluations: EvaluationResult[];
  policy: SecurityPolicySettings;
  executedIdempotencyKeys: string[];
}

function defaultPolicy(): SecurityPolicySettings {
  return {
    emergencyStopActive: false,
    l1AutoEnabled: true,
    l2PreApprovedTools: ["create_calendar_event", "prepare_email"],
    requireGuardianApprovalForPayments: false,
    maxRetriesPerStep: 2,
    approvalExpiryMinutes: 15,
  };
}

function defaultIntegrations(): IntegrationConnector[] {
  const hasGemini = isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini");
  return [
    {
      id: "gemini-multi-model",
      name: "Google Gemini Multi-Model Engine",
      category: "AI",
      status: hasGemini ? "CONNECTED" : "NEEDS SETUP",
      mode: "live_api",
      description: "Powers planner reasoning, tool calling, verification, and search grounding on server side.",
      setupRequirements: "Requires GEMINI_API_KEY in server runtime environment.",
    },
    {
      id: "internal-mcp-server",
      name: "SARVAGYA Built-In Action MCP Server",
      category: "MCP",
      status: "CONNECTED",
      mode: "local_mcp",
      description: "Live Streamable HTTP JSON-RPC 2.0 server hosting shopping, travel, calendar, email, and booking tools.",
      setupRequirements: "Built-in and active at /api/mcp/internal-test-server.",
    },
    {
      id: "firebase-cloud-sync",
      name: "Firebase Auth & Firestore Persistence",
      category: "Workspace",
      status: "NEEDS SETUP",
      mode: "oauth_client",
      description: "Syncs user Action Center tasks, approvals, workflows, and memories when signed in with Google.",
      setupRequirements: "Sign in with Google in the top bar to bind your cloud user account.",
    },
    {
      id: "google-workspace-oauth",
      name: "Gmail & Google Calendar OAuth Bridge",
      category: "Workspace",
      status: "NEEDS SETUP",
      mode: "oauth_client",
      description: "Connects real Gmail inbox and Google Calendar via client-side OAuth scopes.",
      setupRequirements: "Sign in with Google Workspace scopes in the Google Workspace module.",
    },
    {
      id: "indian-railways-ntes",
      name: "Indian Railways Timetable & OpenSky Telemetry",
      category: "Travel",
      status: "CONNECTED",
      mode: "live_api",
      description: "Published Indian Railways timetable schedule estimates (no live NTES GPS connected) and live OpenSky ADS-B flight tracking telemetry.",
      setupRequirements: "Public OpenSky ADS-B feed + local timetable index active automatically.",
    },
    {
      id: "travel-booking-adapter",
      name: "IRCTC / Airline / Hotel Booking Adapter",
      category: "Travel",
      status: "DEMO",
      mode: "demo_adapter",
      description: "Prepares itineraries and booking orders with mandatory L3 Human Approval; does not charge real payment gateways.",
      setupRequirements: "Requires merchant partner API credentials for live paid checkout.",
    },
    {
      id: "ecommerce-shopping-adapter",
      name: "E-Commerce Shopping & Checkout Adapter",
      category: "Commerce",
      status: "DEMO",
      mode: "demo_adapter",
      description: "Catalog search, spec comparison, and L3-gated order preparation using demo catalog + grounded search.",
      setupRequirements: "Requires merchant checkout API keys for real live purchases.",
    },
    {
      id: "messaging-webhooks",
      name: "WhatsApp / Slack / Telegram Webhook Bridge",
      category: "Messaging",
      status: "NEEDS SETUP",
      mode: "live_api",
      description: "Send external notifications and team updates over verified webhook URLs.",
      setupRequirements: "Configure external webhook URL & bot credentials.",
    },
  ];
}

function defaultMcpServers(port: number = Number(process.env.PORT || 3000)): MCPServerRecord[] {
  return [
    {
      id: "sarvagya-internal-mcp",
      name: "SARVAGYA Local Action MCP Server",
      transport: "streamable_http",
      endpointUrl: `http://127.0.0.1:${port}/api/mcp/internal-test-server`,
      isBuiltInTestServer: true,
      status: "CONNECTED",
      protocolVersion: "2025-03-26",
      lastCheckedAt: new Date().toISOString(),
      tools: [],
      resources: [],
      prompts: [],
    },
  ];
}

function defaultWorkflows(): WorkflowDefinition[] {
  const now = new Date().toISOString();
  return [
    {
      id: "wf-trip-planner",
      name: "End-to-End Trip Planner & Calendar Sync",
      description: "Searches train & hotel options in parallel, checks calendar conflicts, and stages booking for human approval.",
      triggerType: "manual",
      enabled: true,
      steps: [
        {
          id: "wf-trip-s1",
          title: "Search Express Trains",
          agentId: "travel",
          toolName: "search_trains",
          toolArgs: { origin: "Agra", destination: "Delhi" },
          parallelGroup: "travel-lookup",
          requiresApproval: false,
        },
        {
          id: "wf-trip-s2",
          title: "Find Business Hotels",
          agentId: "travel",
          toolName: "find_hotels",
          toolArgs: { city: "Delhi", maxPriceINR: 6000 },
          parallelGroup: "travel-lookup",
          requiresApproval: false,
        },
        {
          id: "wf-trip-s3",
          title: "Check Schedule Conflicts",
          agentId: "booking_scheduling",
          toolName: "check_calendar",
          toolArgs: { date: new Date(Date.now() + 86400000).toISOString().split("T")[0] },
          requiresApproval: false,
        },
        {
          id: "wf-trip-s4",
          title: "Prepare Train & Hotel Booking Confirmation",
          agentId: "booking_scheduling",
          toolName: "prepare_booking_order",
          toolArgs: {
            category: "TRAVEL_PACKAGE",
            summary: "Agra to Delhi Express Train + Hotel Stay",
            estimatedCostINR: 6850,
          },
          requiresApproval: true,
        },
      ],
      createdAt: now,
      updatedAt: now,
      runCount: 0,
    },
    {
      id: "wf-smart-shopping",
      name: "Smart Product Compare & Safe Order Prep",
      description: "Finds matching products, runs side-by-side comparison, and stages checkout for human sign-off.",
      triggerType: "manual",
      enabled: true,
      steps: [
        {
          id: "wf-shop-s1",
          title: "Search Product Catalog",
          agentId: "shopping",
          toolName: "search_products",
          toolArgs: { query: "headphones", maxPriceINR: 15000 },
          requiresApproval: false,
        },
        {
          id: "wf-shop-s2",
          title: "Compare Top Contenders",
          agentId: "shopping",
          toolName: "compare_products",
          toolArgs: { query: "headphones" },
          requiresApproval: false,
        },
        {
          id: "wf-shop-s3",
          title: "Stage Purchase Order (Requires Approval)",
          agentId: "shopping",
          toolName: "prepare_booking_order",
          toolArgs: {
            category: "COMMERCE_PURCHASE",
            summary: "Selected Noise-Canceling Headphones Order",
            estimatedCostINR: 12990,
          },
          requiresApproval: true,
        },
      ],
      createdAt: now,
      updatedAt: now,
      runCount: 0,
    },
  ];
}

function defaultMemories(): ActionMemoryItem[] {
  return [];
}

export class ActionCenterStore {
  private storagePath: string;
  private readonly isIsolatedStore: boolean;
  private state: ActionCenterSnapshot;

  constructor(customPath?: string) {
    this.isIsolatedStore = Boolean(customPath);
    const resolved = customPath || path.resolve("data", "action-center-store.json");
    const dir = path.dirname(resolved);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.storagePath = resolved;
    this.state = this.loadOrInitialize();
  }

  public isIsolatedTestMode(): boolean {
    return this.isIsolatedStore;
  }

  private createFreshState(): ActionCenterSnapshot {
    return {
      tasks: [],
      approvals: [],
      agents: createDefaultAgents(),
      mcpServers: defaultMcpServers(),
      mcpLogs: [],
      integrations: defaultIntegrations(),
      workflows: defaultWorkflows(),
      memories: defaultMemories(),
      calendarEvents: [],
      drafts: [],
      notifications: [],
      auditLogs: [],
      evaluations: [],
      policy: defaultPolicy(),
      executedIdempotencyKeys: [],
    };
  }

  private loadOrInitialize(): ActionCenterSnapshot {
    const fresh = this.createFreshState();
    if (!fs.existsSync(this.storagePath)) {
      this.persist(fresh);
      return fresh;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.storagePath, "utf-8"));
      const existingAgents: AgentDefinition[] = Array.isArray(raw.agents) ? raw.agents : [];
      const agentMap = new Map(existingAgents.map((a) => [a.id, a]));
      const mergedAgents = fresh.agents.map((def) => {
        const saved = agentMap.get(def.id);
        return saved ? { ...def, ...saved, capabilityCard: def.capabilityCard } : def;
      });

      const mergedIntegrations = fresh.integrations.map((def) => {
        const saved = Array.isArray(raw.integrations)
          ? raw.integrations.find((i: any) => i.id === def.id)
          : undefined;
        // Always refresh live integration definitions honestly
        if (def.id === "gemini-multi-model" || def.id === "internal-mcp-server" || def.id === "indian-railways-ntes") {
          return def;
        }
        return saved ? { ...def, ...saved } : def;
      });

      const nowMs = Date.now();
      const loadedApprovals: ApprovalRequestRecord[] = Array.isArray(raw.approvals)
        ? raw.approvals.map((appr: ApprovalRequestRecord) => {
            if (appr.status === "PENDING" && appr.expiresAt) {
              const expMs = new Date(appr.expiresAt).getTime();
              if (Number.isFinite(expMs) && expMs < nowMs) {
                return { ...appr, status: "EXPIRED" as const };
              }
            }
            return appr;
          })
        : fresh.approvals;

      return {
        tasks: Array.isArray(raw.tasks) ? raw.tasks : fresh.tasks,
        approvals: loadedApprovals,
        agents: mergedAgents,
        mcpServers: Array.isArray(raw.mcpServers) && raw.mcpServers.length > 0 ? raw.mcpServers : fresh.mcpServers,
        mcpLogs: Array.isArray(raw.mcpLogs) ? raw.mcpLogs : [],
        integrations: mergedIntegrations,
        workflows: Array.isArray(raw.workflows) && raw.workflows.length > 0 ? raw.workflows : fresh.workflows,
        memories: Array.isArray(raw.memories) ? raw.memories : fresh.memories,
        calendarEvents: Array.isArray(raw.calendarEvents) ? raw.calendarEvents : fresh.calendarEvents,
        drafts: Array.isArray(raw.drafts) ? raw.drafts : [],
        notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
        auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
        evaluations: Array.isArray(raw.evaluations) ? raw.evaluations : [],
        policy: raw.policy ? { ...fresh.policy, ...raw.policy } : fresh.policy,
        executedIdempotencyKeys: Array.isArray(raw.executedIdempotencyKeys) ? raw.executedIdempotencyKeys : [],
      };
    } catch {
      this.persist(fresh);
      return fresh;
    }
  }

  private persist(nextState: ActionCenterSnapshot = this.state): void {
    const tmpPath = `${this.storagePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(nextState, null, 2), "utf-8");
    fs.renameSync(tmpPath, this.storagePath);
  }

  public getSnapshot(): ActionCenterSnapshot {
    return this.state;
  }

  public resetForTest(newPath?: string): void {
    if (newPath) {
      this.storagePath = newPath;
      const dir = path.dirname(newPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    }
    this.state = this.createFreshState();
    this.persist();
  }

  // ---------------- Tasks ----------------
  public listTasks(): AutonomousTask[] {
    return [...this.state.tasks].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public getTask(taskId: string): AutonomousTask | undefined {
    return this.state.tasks.find((t) => t.id === taskId);
  }

  public upsertTask(task: AutonomousTask): AutonomousTask {
    const idx = this.state.tasks.findIndex((t) => t.id === task.id);
    if (idx >= 0) {
      this.state.tasks[idx] = task;
    } else {
      this.state.tasks.unshift(task);
      if (this.state.tasks.length > 200) this.state.tasks.pop();
    }
    this.persist();
    return task;
  }

  public deleteTask(taskId: string): { deleted: boolean; reason?: string } {
    const idx = this.state.tasks.findIndex((t) => t.id === taskId);
    if (idx < 0) {
      return { deleted: false, reason: "NOT_FOUND" };
    }
    const task = this.state.tasks[idx];
    const terminalStatuses = new Set(["COMPLETED", "FAILED", "CANCELLED"]);
    if (!terminalStatuses.has(task.status)) {
      return { deleted: false, reason: `ACTIVE_TASK:${task.status}` };
    }
    this.state.tasks.splice(idx, 1);
    this.state.approvals = this.state.approvals.filter((a) => a.taskId !== taskId);
    this.persist();
    return { deleted: true };
  }

  // ---------------- Approvals ----------------
  public listApprovals(): ApprovalRequestRecord[] {
    return [...this.state.approvals].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public getApproval(id: string): ApprovalRequestRecord | undefined {
    return this.state.approvals.find((a) => a.id === id);
  }

  public createApproval(input: {
    taskId?: string;
    stepId?: string;
    workflowRunId?: string;
    requestedByAgent: AgentId;
    actionType: ApprovalRequestRecord["actionType"];
    title: string;
    summary: string;
    targetService: string;
    toolName: string;
    toolArgs: Record<string, any>;
    estimatedCostINR?: number;
    idempotencyKey: string;
  }): ApprovalRequestRecord {
    const now = Date.now();
    const expiryMs = (this.state.policy.approvalExpiryMinutes || 15) * 60_000;
    const record: ApprovalRequestRecord = {
      id: `appr-${now}-${Math.random().toString(36).slice(2, 6)}`,
      taskId: input.taskId,
      stepId: input.stepId,
      workflowRunId: input.workflowRunId,
      requestedByAgent: input.requestedByAgent,
      actionType: input.actionType,
      title: input.title,
      summary: input.summary,
      targetService: input.targetService,
      toolName: input.toolName,
      toolArgs: input.toolArgs,
      argsHash: canonicalHashArgs(input.toolArgs),
      estimatedCostINR: input.estimatedCostINR,
      requiresGuardianCoSign:
        this.state.policy.requireGuardianApprovalForPayments &&
        (input.actionType === "PURCHASE" || input.actionType === "BOOKING"),
      idempotencyKey: input.idempotencyKey,
      status: "PENDING",
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + expiryMs).toISOString(),
    };
    this.state.approvals.unshift(record);
    this.persist();
    return record;
  }

  public updateApproval(record: ApprovalRequestRecord): void {
    const idx = this.state.approvals.findIndex((a) => a.id === record.id);
    if (idx >= 0) {
      this.state.approvals[idx] = record;
      this.persist();
    }
  }

  // ---------------- Idempotency ----------------
  public markIdempotencyKeyUsed(key: string): void {
    if (!this.state.executedIdempotencyKeys.includes(key)) {
      this.state.executedIdempotencyKeys.unshift(key);
      if (this.state.executedIdempotencyKeys.length > 500) {
        this.state.executedIdempotencyKeys.pop();
      }
      this.persist();
    }
  }

  // ---------------- Agents ----------------
  public listAgents(): AgentDefinition[] {
    return this.state.agents;
  }

  public getAgent(id: AgentId): AgentDefinition | undefined {
    return this.state.agents.find((a) => a.id === id);
  }

  public updateAgent(
    id: AgentId,
    patch: Partial<Pick<AgentDefinition, "enabled" | "systemInstruction" | "allowedTools" | "model">>
  ): AgentDefinition | null {
    const idx = this.state.agents.findIndex((a) => a.id === id);
    if (idx === -1) return null;
    this.state.agents[idx] = sanitizeAgentPatch(this.state.agents[idx], patch);
    this.persist();
    return this.state.agents[idx];
  }

  public recordAgentOutcome(id: AgentId, success: boolean): void {
    const idx = this.state.agents.findIndex((a) => a.id === id);
    if (idx === -1) return;
    this.state.agents[idx].tasksHandled++;
    if (success) this.state.agents[idx].successCount++;
    else this.state.agents[idx].failureCount++;
    this.persist();
  }

  // ---------------- MCP Servers & Logs ----------------
  public listMcpServers(): MCPServerRecord[] {
    return this.state.mcpServers;
  }

  public getMcpServer(id: string): MCPServerRecord | undefined {
    return this.state.mcpServers.find((s) => s.id === id);
  }

  public upsertMcpServer(server: MCPServerRecord): MCPServerRecord {
    const idx = this.state.mcpServers.findIndex((s) => s.id === server.id);
    if (idx >= 0) this.state.mcpServers[idx] = server;
    else this.state.mcpServers.push(server);
    this.persist();
    return server;
  }

  public deleteMcpServer(id: string): boolean {
    const target = this.getMcpServer(id);
    if (!target || target.isBuiltInTestServer) return false;
    this.state.mcpServers = this.state.mcpServers.filter((s) => s.id !== id);
    this.persist();
    return true;
  }

  public toggleMcpTool(serverId: string, toolName: string, enabled: boolean): MCPServerRecord | null {
    const srv = this.getMcpServer(serverId);
    if (!srv) return null;
    srv.tools = srv.tools.map((t) => (t.name === toolName ? { ...t, enabled } : t));
    this.upsertMcpServer(srv);
    return srv;
  }

  public addMcpLog(entry: Omit<MCPExecutionLog, "id" | "timestamp">): MCPExecutionLog {
    const log: MCPExecutionLog = {
      ...entry,
      id: `mcplog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
    };
    this.state.mcpLogs.unshift(log);
    if (this.state.mcpLogs.length > 200) this.state.mcpLogs.pop();
    this.persist();
    return log;
  }

  // ---------------- Integrations ----------------
  public listIntegrations(): IntegrationConnector[] {
    return this.state.integrations;
  }

  public updateIntegration(id: string, patch: Partial<IntegrationConnector>): IntegrationConnector | null {
    const idx = this.state.integrations.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    this.state.integrations[idx] = { ...this.state.integrations[idx], ...patch };
    this.persist();
    return this.state.integrations[idx];
  }

  // ---------------- Workflows ----------------
  public listWorkflows(): WorkflowDefinition[] {
    return this.state.workflows;
  }

  public getWorkflow(id: string): WorkflowDefinition | undefined {
    return this.state.workflows.find((w) => w.id === id);
  }

  public upsertWorkflow(wf: WorkflowDefinition): WorkflowDefinition {
    const idx = this.state.workflows.findIndex((w) => w.id === wf.id);
    if (idx >= 0) this.state.workflows[idx] = wf;
    else this.state.workflows.unshift(wf);
    this.persist();
    return wf;
  }

  public deleteWorkflow(id: string): boolean {
    const before = this.state.workflows.length;
    this.state.workflows = this.state.workflows.filter((w) => w.id !== id);
    this.persist();
    return this.state.workflows.length < before;
  }

  // ---------------- Memories & RAG ----------------
  public listMemories(): ActionMemoryItem[] {
    return [...this.state.memories].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  public addMemory(input: {
    layer: ActionMemoryItem["layer"];
    title: string;
    content: string;
    tags?: string[];
  }): ActionMemoryItem {
    const { sanitized: cleanTitle, redactedCount: r1 } = scrubSensitiveMemoryContent(input.title);
    const { sanitized: cleanContent, redactedCount: r2 } = scrubSensitiveMemoryContent(input.content);
    const now = new Date().toISOString();
    const record: ActionMemoryItem = {
      id: `ac-mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      layer: input.layer,
      title: cleanTitle.slice(0, 200),
      content: cleanContent.slice(0, 4000),
      tags: Array.isArray(input.tags) ? input.tags.slice(0, 12) : [],
      redactedSecretsCount: r1 + r2,
      approved: true,
      createdAt: now,
      updatedAt: now,
    };
    this.state.memories.unshift(record);
    this.persist();
    return record;
  }

  public updateMemory(
    id: string,
    patch: { title?: string; content?: string; layer?: ActionMemoryItem["layer"]; tags?: string[] }
  ): ActionMemoryItem | null {
    const idx = this.state.memories.findIndex((m) => m.id === id);
    if (idx === -1) return null;
    const prev = this.state.memories[idx];
    const titleCheck = scrubSensitiveMemoryContent(patch.title ?? prev.title);
    const contentCheck = scrubSensitiveMemoryContent(patch.content ?? prev.content);
    this.state.memories[idx] = {
      ...prev,
      layer: patch.layer ?? prev.layer,
      title: titleCheck.sanitized.slice(0, 200),
      content: contentCheck.sanitized.slice(0, 4000),
      tags: patch.tags ?? prev.tags,
      redactedSecretsCount: prev.redactedSecretsCount + titleCheck.redactedCount + contentCheck.redactedCount,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.state.memories[idx];
  }

  public deleteMemory(id: string): boolean {
    const before = this.state.memories.length;
    this.state.memories = this.state.memories.filter((m) => m.id !== id);
    this.persist();
    return this.state.memories.length < before;
  }

  public searchMemories(query: string, limit: number = 4): ActionMemoryItem[] {
    const tokens = query
      .toLowerCase()
      .split(/\W+/)
      .filter((t) => t.length > 2);
    if (tokens.length === 0) return this.listMemories().slice(0, limit);
    return this.state.memories
      .map((m) => {
        const hay = `${m.title} ${m.content} ${m.tags.join(" ")}`.toLowerCase();
        let score = 0;
        for (const t of tokens) {
          if (m.title.toLowerCase().includes(t)) score += 3;
          if (m.tags.some((tag) => tag.toLowerCase().includes(t))) score += 2;
          if (hay.includes(t)) score += 1;
        }
        return { item: m, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => x.item);
  }

  // ---------------- Calendar & Drafts ----------------
  public listCalendarEvents(): CalendarEventItem[] {
    return [...this.state.calendarEvents].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  }

  public addCalendarEvent(evt: Omit<CalendarEventItem, "id" | "createdAt">): CalendarEventItem {
    const created: CalendarEventItem = {
      ...evt,
      id: `cal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    this.state.calendarEvents.unshift(created);
    this.persist();
    return created;
  }

  public listDrafts(): PreparedDraftItem[] {
    return this.state.drafts;
  }

  public addDraft(draft: Omit<PreparedDraftItem, "id" | "createdAt">): PreparedDraftItem {
    const created: PreparedDraftItem = {
      ...draft,
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    this.state.drafts.unshift(created);
    this.persist();
    return created;
  }

  public updateDraftStatus(id: string, status: PreparedDraftItem["status"]): void {
    const d = this.state.drafts.find((x) => x.id === id);
    if (d) {
      d.status = status;
      this.persist();
    }
  }

  // ---------------- Notifications, Audit & Policy ----------------
  public addNotification(n: Omit<NotificationItem, "id" | "read" | "createdAt">): NotificationItem {
    const item: NotificationItem = {
      ...n,
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      read: false,
      createdAt: new Date().toISOString(),
    };
    this.state.notifications.unshift(item);
    if (this.state.notifications.length > 100) this.state.notifications.pop();
    this.persist();
    return item;
  }

  public markAllNotificationsRead(): void {
    this.state.notifications = this.state.notifications.map((n) => ({ ...n, read: true }));
    this.persist();
  }

  public addAuditLog(entry: Omit<AuditLogEntry, "id" | "timestamp">): AuditLogEntry {
    const item: AuditLogEntry = {
      ...entry,
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
    };
    this.state.auditLogs.unshift(item);
    if (this.state.auditLogs.length > 400) this.state.auditLogs.pop();
    this.persist();
    return item;
  }

  public getPolicy(): SecurityPolicySettings {
    return this.state.policy;
  }

  public updatePolicy(patch: Partial<SecurityPolicySettings>): SecurityPolicySettings {
    this.state.policy = {
      ...this.state.policy,
      ...patch,
      maxRetriesPerStep: Math.min(3, Math.max(0, Number(patch.maxRetriesPerStep ?? this.state.policy.maxRetriesPerStep))),
      approvalExpiryMinutes: Math.min(120, Math.max(1, Number(patch.approvalExpiryMinutes ?? this.state.policy.approvalExpiryMinutes))),
    };
    this.persist();
    return this.state.policy;
  }

  public addEvaluation(res: EvaluationResult): void {
    this.state.evaluations.unshift(res);
    if (this.state.evaluations.length > 30) this.state.evaluations.pop();
    this.persist();
  }
}

export const actionCenterStore = new ActionCenterStore();

const userActionStoreCache = new Map<string, ActionCenterStore>();

export function getActionCenterStoreForUser(uid?: string): ActionCenterStore {
  if (!uid) return actionCenterStore;
  const safeUid = String(uid).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 96) || "anonymous";
  let store = userActionStoreCache.get(safeUid);
  if (!store) {
    store = new ActionCenterStore(path.resolve("data", "users", safeUid, "action-center-store.json"));
    userActionStoreCache.set(safeUid, store);
  }
  return store;
}

