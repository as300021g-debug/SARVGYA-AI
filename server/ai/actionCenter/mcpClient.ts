import { validateEndpointUrl } from "./permissionGateway.ts";
import type { ActionCenterStore } from "./actionCenterStore.ts";
import type { MCPServerRecord, MCPToolSchema } from "./types.ts";

async function sendMcpRpc(
  endpointUrl: string,
  method: string,
  params: Record<string, any> = {},
  allowInternalTestServer: boolean = false
): Promise<{ result: any; latencyMs: number }> {
  const safeUrl = await validateEndpointUrl(endpointUrl, { allowInternalTestServer });
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(safeUrl.toString(), {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "User-Agent": "sarvagya-mcp-client/1.0",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: `rpc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        method,
        params,
      }),
    });

    const latencyMs = Date.now() - start;
    if (!response.ok) {
      throw new Error(`MCP server responded with HTTP ${response.status}`);
    }

    const contentType = response.headers.get("content-type") || "";
    const rawText = await response.text();
    let payload: any;

    if (contentType.includes("text/event-stream")) {
      const dataLines = rawText
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .filter(Boolean);
      const lastJson = dataLines[dataLines.length - 1];
      if (!lastJson) throw new Error("Empty SSE stream from MCP server.");
      payload = JSON.parse(lastJson);
    } else {
      payload = JSON.parse(rawText);
    }

    if (payload.error) {
      throw new Error(payload.error.message || `JSON-RPC error ${payload.error.code}`);
    }

    return { result: payload.result, latencyMs };
  } finally {
    clearTimeout(timer);
  }
}

export async function discoverMcpServer(
  store: ActionCenterStore,
  serverId: string
): Promise<MCPServerRecord> {
  const existing = store.getMcpServer(serverId);
  if (!existing) {
    throw new Error(`MCP server "${serverId}" not found.`);
  }

  const start = Date.now();
  try {
    const initRes = await sendMcpRpc(
      existing.endpointUrl,
      "initialize",
      {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "sarvagya-action-center", version: "1.0.0" },
      },
      existing.isBuiltInTestServer
    );

    const [toolsRes, resourcesRes, promptsRes] = await Promise.all([
      sendMcpRpc(existing.endpointUrl, "tools/list", {}, existing.isBuiltInTestServer),
      sendMcpRpc(existing.endpointUrl, "resources/list", {}, existing.isBuiltInTestServer).catch(() => ({ result: { resources: [] } })),
      sendMcpRpc(existing.endpointUrl, "prompts/list", {}, existing.isBuiltInTestServer).catch(() => ({ result: { prompts: [] } })),
    ]);

    const prevEnabled = new Map(existing.tools.map((t) => [t.name, t.enabled]));
    const discoveredTools: MCPToolSchema[] = Array.isArray(toolsRes.result?.tools)
      ? toolsRes.result.tools.map((t: any) => ({
          name: String(t.name),
          description: String(t.description || ""),
          permissionLevel:
            t.permissionLevel === "HUMAN_APPROVAL" || t.permissionLevel === "PRE_APPROVED"
              ? t.permissionLevel
              : "AUTOMATIC",
          category: String(t.category || "external"),
          enabled: prevEnabled.has(t.name) ? prevEnabled.get(t.name)! : t.enabled !== false,
          inputSchema: t.inputSchema || { type: "object", properties: {} },
        }))
      : [];

    const updated: MCPServerRecord = {
      ...existing,
      status: "CONNECTED",
      protocolVersion: String(initRes.result?.protocolVersion || "2025-03-26"),
      lastCheckedAt: new Date().toISOString(),
      lastLatencyMs: Date.now() - start,
      lastError: undefined,
      tools: discoveredTools,
      resources: Array.isArray(resourcesRes.result?.resources) ? resourcesRes.result.resources : [],
      prompts: Array.isArray(promptsRes.result?.prompts) ? promptsRes.result.prompts : [],
    };
    store.upsertMcpServer(updated);
    return updated;
  } catch (err: any) {
    const updated: MCPServerRecord = {
      ...existing,
      status: "ERROR",
      lastCheckedAt: new Date().toISOString(),
      lastLatencyMs: Date.now() - start,
      lastError: err?.message || "Connection failed",
    };
    store.upsertMcpServer(updated);
    throw err;
  }
}

export async function invokeMcpServerTool(
  store: ActionCenterStore,
  serverId: string,
  toolName: string,
  args: Record<string, any>
): Promise<{ output: any; latencyMs: number }> {
  const server = store.getMcpServer(serverId);
  if (!server) {
    throw new Error(`MCP server "${serverId}" not found.`);
  }

  const tool = server.tools.find((t) => t.name === toolName);
  if (tool && !tool.enabled) {
    store.addMcpLog({
      serverId,
      toolName,
      args,
      status: "BLOCKED",
      latencyMs: 0,
      resultPreview: "Tool is disabled in MCP Hub.",
    });
    throw new Error(`Tool "${toolName}" is currently disabled.`);
  }

  try {
    const { result, latencyMs } = await sendMcpRpc(
      server.endpointUrl,
      "tools/call",
      { name: toolName, arguments: args },
      server.isBuiltInTestServer
    );

    const output =
      result?.structuredContent ??
      (() => {
        const text = result?.content?.[0]?.text;
        if (!text) return result;
        try {
          return JSON.parse(text);
        } catch {
          return { text };
        }
      })();

    if (result?.isError) {
      throw new Error(output?.error || "MCP tool returned error");
    }

    store.addMcpLog({
      serverId,
      toolName,
      args,
      status: "SUCCESS",
      latencyMs,
      resultPreview: JSON.stringify(output).slice(0, 220),
    });

    return { output, latencyMs };
  } catch (err: any) {
    store.addMcpLog({
      serverId,
      toolName,
      args,
      status: "ERROR",
      latencyMs: 0,
      resultPreview: err?.message || "Tool call failed",
    });
    throw err;
  }
}
