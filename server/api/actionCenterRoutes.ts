import { Router, type Request, type Response } from "express";
import { getApiKeyValidation } from "../ai/quotaGuard.ts";
import { requireAuth, type AuthenticatedRequest } from "../middleware/security.ts";
import { actionCenterStore, getActionCenterStoreForUser } from "../ai/actionCenter/actionCenterStore.ts";
import { getAutonomousEngineForUser } from "../ai/actionCenter/autonomousEngine.ts";
import { handleInternalMcpHttp } from "../ai/actionCenter/internalMcpServer.ts";
import { discoverMcpServer, invokeMcpServerTool } from "../ai/actionCenter/mcpClient.ts";
import { validateEndpointUrl } from "../ai/actionCenter/permissionGateway.ts";
import type { AgentId } from "../ai/actionCenter/types.ts";

export function createActionCenterRouter(): Router {
  const router = Router();

  // ---------------- Built-In Streamable HTTP MCP Test Server ----------------
  router.all("/api/mcp/internal-test-server", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    return handleInternalMcpHttp(store, req, res);
  });

  // ---------------- A2A Discovery Agent Card (Public Read-Only) ----------------
  router.get("/.well-known/agent.json", (_req: Request, res: Response) => {
    const agents = actionCenterStore.listAgents();
    return res.json({
      protocol: "A2A/1.0",
      name: "SARVAGYA Autonomous Action Center",
      description: "Multi-agent autonomous action platform with Level 1/2/3 security controls and Streamable HTTP MCP.",
      url: "/api/action-center",
      agents: agents.map((a) => a.capabilityCard),
    });
  });

  // Fail-closed Firebase Auth enforcement for all user Action Center routes
  router.use("/api/action-center", requireAuth);

  // ---------------- Unified Snapshot State ----------------
  router.get("/api/action-center/state", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const snap = store.getSnapshot();
    return res.json({
      success: true,
      ...snap,
    });
  });

  // ---------------- Tasks & Commands ----------------
  router.get("/api/action-center/tasks", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    return res.json({ success: true, tasks: store.listTasks() });
  });

  router.post("/api/action-center/tasks", async (req: AuthenticatedRequest, res: Response) => {
    try {
      const command = String(req.body?.command || "").trim();
      if (!command) {
        return res.status(400).json({ success: false, error: "Command is required." });
      }
      const engine = getAutonomousEngineForUser(req.authUser?.uid);
      const task = await engine.submitCommand(command);
      return res.json({ success: true, task });
    } catch (err: any) {
      const msg = err?.message || "Failed to execute command.";
      const code = msg.includes("Emergency Stop") ? 403 : 500;
      return res.status(code).json({ success: false, error: msg });
    }
  });

  router.post("/api/action-center/tasks/:id/cancel", (req: AuthenticatedRequest, res: Response) => {
    try {
      const engine = getAutonomousEngineForUser(req.authUser?.uid);
      const task = engine.cancelTask(req.params.id);
      return res.json({ success: true, task });
    } catch (err: any) {
      return res.status(404).json({ success: false, error: err?.message });
    }
  });

  router.post("/api/action-center/tasks/:id/retry", async (req: AuthenticatedRequest, res: Response) => {
    try {
      const engine = getAutonomousEngineForUser(req.authUser?.uid);
      const task = await engine.retryTask(req.params.id);
      return res.json({ success: true, task });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message });
    }
  });

  router.delete("/api/action-center/tasks/:id", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const taskId = req.params.id;
    const result = store.deleteTask(taskId);
    if (!result.deleted) {
      if (result.reason === "NOT_FOUND") {
        return res.status(404).json({ success: false, error: `Task "${taskId}" not found.` });
      }
      return res.status(400).json({
        success: false,
        error: "Cancel active tasks before deleting them.",
      });
    }
    store.addAuditLog({
      actor: req.authUser?.email || "User",
      action: "DELETE_TASK",
      target: taskId,
      permissionLevel: "AUTOMATIC",
      outcome: "ALLOWED",
      details: `Removed completed/terminal task "${taskId}" from history`,
      taskId,
    });
    return res.json({ success: true, deletedTaskId: taskId });
  });

  // ---------------- Approvals & Security Policy ----------------
  router.get("/api/action-center/approvals", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    return res.json({ success: true, approvals: store.listApprovals() });
  });

  router.post("/api/action-center/approvals/:id/decide", async (req: AuthenticatedRequest, res: Response) => {
    try {
      const decision = req.body?.decision === "REJECT" ? "REJECT" : req.body?.decision === "APPROVE" ? "APPROVE" : null;
      if (!decision) {
        return res.status(400).json({ success: false, error: "decision must be APPROVE or REJECT." });
      }
      const engine = getAutonomousEngineForUser(req.authUser?.uid);
      const outcome = await engine.decideApproval({
        approvalId: req.params.id,
        decision,
        decidedBy: req.body?.decidedBy ? String(req.body.decidedBy) : req.authUser?.email || "Commander",
        guardianSignedBy: req.body?.guardianSignedBy ? String(req.body.guardianSignedBy) : undefined,
        rejectionReason: req.body?.rejectionReason ? String(req.body.rejectionReason) : undefined,
      });
      return res.json({ success: true, ...outcome });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message });
    }
  });

  router.patch("/api/action-center/policy", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const policy = store.updatePolicy(req.body || {});
    store.addAuditLog({
      actor: req.authUser?.email || "User",
      action: "UPDATE_SECURITY_POLICY",
      target: "SecurityPolicy",
      permissionLevel: "HUMAN_APPROVAL",
      outcome: "ALLOWED",
      details: JSON.stringify(req.body || {}),
    });
    return res.json({ success: true, policy });
  });

  router.post("/api/action-center/emergency-stop", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const engine = getAutonomousEngineForUser(req.authUser?.uid);
    const active = Boolean(req.body?.active);
    engine.toggleEmergencyStop(active, req.body?.actor || req.authUser?.email || "User");
    return res.json({ success: true, policy: store.getPolicy() });
  });

  // ---------------- Agents Registry ----------------
  router.get("/api/action-center/agents", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    return res.json({ success: true, agents: store.listAgents() });
  });

  router.patch("/api/action-center/agents/:id", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const updated = store.updateAgent(req.params.id as AgentId, req.body || {});
    if (!updated) {
      return res.status(404).json({ success: false, error: "Agent not found." });
    }
    return res.json({ success: true, agent: updated });
  });

  // ---------------- MCP Hub (Streamable HTTP) ----------------
  router.get("/api/action-center/mcp/servers", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    return res.json({
      success: true,
      servers: store.listMcpServers(),
      logs: store.getSnapshot().mcpLogs,
    });
  });

  router.post("/api/action-center/mcp/servers", async (req: AuthenticatedRequest, res: Response) => {
    try {
      const store = getActionCenterStoreForUser(req.authUser?.uid);
      const name = String(req.body?.name || "").trim();
      const endpointUrl = String(req.body?.endpointUrl || "").trim();
      if (!name || !endpointUrl) {
        return res.status(400).json({ success: false, error: "name and endpointUrl are required." });
      }
      await validateEndpointUrl(endpointUrl, { allowInternalTestServer: false });

      const id = `mcp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      store.upsertMcpServer({
        id,
        name: name.slice(0, 80),
        transport: "streamable_http",
        endpointUrl,
        isBuiltInTestServer: false,
        status: "DISCONNECTED",
        tools: [],
        resources: [],
        prompts: [],
      });

      try {
        const discovered = await discoverMcpServer(store, id);
        return res.json({ success: true, server: discovered });
      } catch (connErr: any) {
        return res.json({
          success: true,
          server: store.getMcpServer(id),
          warning: connErr?.message || "Registered server, but initial discovery failed.",
        });
      }
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message || "Invalid MCP server URL." });
    }
  });

  router.delete("/api/action-center/mcp/servers/:id", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const deleted = store.deleteMcpServer(req.params.id);
    if (!deleted) {
      return res.status(400).json({ success: false, error: "Cannot delete built-in or non-existent server." });
    }
    return res.json({ success: true });
  });

  router.post("/api/action-center/mcp/servers/:id/discover", async (req: AuthenticatedRequest, res: Response) => {
    try {
      const store = getActionCenterStoreForUser(req.authUser?.uid);
      const server = await discoverMcpServer(store, req.params.id);
      return res.json({ success: true, server });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message });
    }
  });

  router.patch("/api/action-center/mcp/servers/:id/tools/:toolName", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const enabled = Boolean(req.body?.enabled);
    const updated = store.toggleMcpTool(req.params.id, req.params.toolName, enabled);
    if (!updated) return res.status(404).json({ success: false, error: "Server not found." });
    return res.json({ success: true, server: updated });
  });

  router.post("/api/action-center/mcp/servers/:id/tools/call", async (req: AuthenticatedRequest, res: Response) => {
    try {
      const store = getActionCenterStoreForUser(req.authUser?.uid);
      const engine = getAutonomousEngineForUser(req.authUser?.uid);
      const toolName = String(req.body?.toolName || "").trim();
      const args = req.body?.arguments || {};
      if (!toolName) return res.status(400).json({ success: false, error: "toolName is required." });

      const server = store.getMcpServer(req.params.id);
      const schema = server?.tools.find((t) => t.name === toolName);
      if (schema?.permissionLevel === "HUMAN_APPROVAL" && !req.body?.approvedByHuman) {
        const exec = await engine.executeToolForAgent({
          agentId: "booking_scheduling",
          toolName,
          toolArgs: args,
        });
        return res.json({ success: true, gated: true, ...exec });
      }

      const result = await invokeMcpServerTool(store, req.params.id, toolName, args);
      return res.json({ success: true, ...result });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message });
    }
  });

  // ---------------- Integrations ----------------
  router.get("/api/action-center/integrations", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    return res.json({ success: true, integrations: store.listIntegrations() });
  });

  router.post("/api/action-center/integrations/:id/test", async (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const id = req.params.id;
    const item = store.listIntegrations().find((i) => i.id === id);
    if (!item) return res.status(404).json({ success: false, error: "Integration not found." });

    let status = item.status;
    let message = "Checked connector health.";
    if (id === "internal-mcp-server") {
      try {
        const srv = await discoverMcpServer(store, "sarvagya-internal-mcp");
        status = "CONNECTED";
        message = `Live MCP handshake OK (${srv.tools.length} tools in ${srv.lastLatencyMs}ms).`;
      } catch (e: any) {
        status = "ERROR";
        message = e?.message || "MCP handshake failed";
      }
    } else if (id === "gemini-multi-model") {
      const validation = getApiKeyValidation(process.env.GEMINI_API_KEY, "gemini");
      status = validation.valid ? "CONNECTED" : "NEEDS SETUP";
      message = validation.valid
        ? "Server-side GEMINI_API_KEY active."
        : validation.reason || "GEMINI_API_KEY missing in runtime.";
    } else if (item.mode === "demo_adapter") {
      status = "DEMO";
      message = "Demo adapter operational with mandatory Level 3 Human Approval gate.";
    } else if (item.status === "NEEDS SETUP") {
      message = `Requires external configuration: ${item.setupRequirements}`;
    }

    const updated = store.updateIntegration(id, {
      status,
      lastTestedAt: new Date().toISOString(),
      lastTestMessage: message,
    });
    return res.json({ success: true, integration: updated });
  });

  // ---------------- Workflows ----------------
  router.get("/api/action-center/workflows", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    return res.json({ success: true, workflows: store.listWorkflows() });
  });

  router.post("/api/action-center/workflows", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const { id, name, description, triggerType = "manual", enabled = true, steps = [] } = req.body || {};
    if (!name || !Array.isArray(steps) || steps.length === 0) {
      return res.status(400).json({ success: false, error: "Workflow name and at least one step are required." });
    }
    const existing = id ? store.getWorkflow(id) : undefined;
    const now = new Date().toISOString();
    const saved = store.upsertWorkflow({
      id: existing?.id || `wf-${Date.now()}`,
      name: String(name).slice(0, 120),
      description: String(description || "").slice(0, 400),
      triggerType,
      enabled: Boolean(enabled),
      steps: steps.map((s: any, idx: number) => ({
        id: s.id || `wfs-${idx + 1}`,
        title: String(s.title || `Step ${idx + 1}`),
        agentId: s.agentId || "research",
        toolName: String(s.toolName || "search_products"),
        toolArgs: s.toolArgs || {},
        parallelGroup: s.parallelGroup,
        requiresApproval: Boolean(s.requiresApproval),
      })),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      lastRunAt: existing?.lastRunAt,
      lastRunStatus: existing?.lastRunStatus,
      runCount: existing?.runCount || 0,
    });
    return res.json({ success: true, workflow: saved });
  });

  router.patch("/api/action-center/workflows/:id", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const wf = store.getWorkflow(req.params.id);
    if (!wf) return res.status(404).json({ success: false, error: "Workflow not found." });
    const updated = store.upsertWorkflow({
      ...wf,
      enabled: typeof req.body?.enabled === "boolean" ? req.body.enabled : wf.enabled,
      updatedAt: new Date().toISOString(),
    });
    return res.json({ success: true, workflow: updated });
  });

  router.delete("/api/action-center/workflows/:id", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const ok = store.deleteWorkflow(req.params.id);
    if (!ok) return res.status(404).json({ success: false, error: "Workflow not found." });
    return res.json({ success: true });
  });

  router.post("/api/action-center/workflows/:id/run", async (req: AuthenticatedRequest, res: Response) => {
    try {
      const engine = getAutonomousEngineForUser(req.authUser?.uid);
      const task = await engine.runWorkflow(req.params.id);
      return res.json({ success: true, task });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message });
    }
  });

  // ---------------- Memory Center ----------------
  router.get("/api/action-center/memories", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const q = String(req.query.query || "").trim();
    const memories = q ? store.searchMemories(q, 20) : store.listMemories();
    return res.json({ success: true, memories });
  });

  router.post("/api/action-center/memories", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const { layer = "knowledge", title, content, tags = [] } = req.body || {};
    if (!title || !content) {
      return res.status(400).json({ success: false, error: "title and content are required." });
    }
    const created = store.addMemory({ layer, title, content, tags });
    return res.json({ success: true, memory: created });
  });

  router.patch("/api/action-center/memories/:id", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const updated = store.updateMemory(req.params.id, req.body || {});
    if (!updated) return res.status(404).json({ success: false, error: "Memory not found." });
    return res.json({ success: true, memory: updated });
  });

  router.delete("/api/action-center/memories/:id", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    const ok = store.deleteMemory(req.params.id);
    if (!ok) return res.status(404).json({ success: false, error: "Memory not found." });
    return res.json({ success: true });
  });

  // ---------------- Computer Use Safe Inspector ----------------
  router.post("/api/action-center/computer-use/inspect", async (req: AuthenticatedRequest, res: Response) => {
    try {
      const store = getActionCenterStoreForUser(req.authUser?.uid);
      const engine = getAutonomousEngineForUser(req.authUser?.uid);
      const url = String(req.body?.url || "").trim();
      if (!url) return res.status(400).json({ success: false, error: "url is required." });
      const report = await engine.inspectUrlSafely(url);
      store.addAuditLog({
        actor: req.authUser?.email || "Computer Use Inspector",
        action: "COMPUTER_USE_INSPECT",
        target: url,
        permissionLevel: "AUTOMATIC",
        outcome: "EXECUTED",
        details: `Inspected ${url} safely (captcha=${report.captchaOrLoginDetected})`,
      });
      return res.json({ success: true, report });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message });
    }
  });

  // ---------------- Notifications & Evaluations ----------------
  router.post("/api/action-center/notifications/read-all", (req: AuthenticatedRequest, res: Response) => {
    const store = getActionCenterStoreForUser(req.authUser?.uid);
    store.markAllNotificationsRead();
    return res.json({ success: true });
  });

  router.post("/api/action-center/evaluations/run", async (req: AuthenticatedRequest, res: Response) => {
    const engine = getAutonomousEngineForUser(req.authUser?.uid);
    const evaluation = await engine.runLiveEvaluations();
    return res.json({ success: true, evaluation });
  });

  return router;
}
