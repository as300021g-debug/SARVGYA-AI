import React, { useState } from "react";
import {
  Server,
  Plus,
  RefreshCw,
  Play,
  Trash2,
  PlugZap,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { ActionCenterSnapshot, statusBadgeClass } from "./types";
import { authFetch } from "../../lib/authFetch";

interface Props {
  mode: "mcp" | "integrations";
  snapshot: ActionCenterSnapshot;
  onRefresh: () => Promise<void>;
}

export const MCPHubIntegrationsView: React.FC<Props> = ({ mode, snapshot, onRefresh }) => {
  const [selectedServerId, setSelectedServerId] = useState<string>(
    snapshot.mcpServers[0]?.id || "sarvagya-internal-mcp"
  );
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [addingServer, setAddingServer] = useState(false);
  const [serverMsg, setServerMsg] = useState<string | null>(null);

  const [selectedTool, setSelectedTool] = useState<string>("search_trains");
  const [toolArgsText, setToolArgsText] = useState<string>('{\n  "origin": "Agra",\n  "destination": "Delhi"\n}');
  const [toolOutput, setToolOutput] = useState<any>(null);
  const [callingTool, setCallingTool] = useState(false);
  const [testingIntegrationId, setTestingIntegrationId] = useState<string | null>(null);

  const selectedServer =
    snapshot.mcpServers.find((s) => s.id === selectedServerId) || snapshot.mcpServers[0];

  if (mode === "integrations") {
    const handleTestConnector = async (id: string) => {
      setTestingIntegrationId(id);
      try {
        await authFetch(`/api/action-center/integrations/${encodeURIComponent(id)}/test`, {
          method: "POST",
        });
        await onRefresh();
      } finally {
        setTestingIntegrationId(null);
      }
    };

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Integrations Marketplace</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Transparent connector statuses distinguishing live APIs, built-in MCP, credentials needed (NEEDS SETUP), and demo adapters (DEMO).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {snapshot.integrations.map((conn) => (
            <div key={conn.id} className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-sm dark:shadow-none">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{conn.name}</div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    {conn.category} · {conn.mode.replace(/_/g, " ")}
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap shrink-0 ${statusBadgeClass(conn.status)}`}>
                  {conn.status}
                </span>
              </div>

              <p className="text-xs text-slate-700 dark:text-slate-300">{conn.description}</p>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-lg p-2">
                {conn.setupRequirements}
              </div>

              {conn.lastTestMessage && (
                <div className="text-[11px] text-cyan-700 dark:text-cyan-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{conn.lastTestMessage}</span>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={testingIntegrationId === conn.id}
                  onClick={() => handleTestConnector(conn.id)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <PlugZap className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                  <span>{testingIntegrationId === conn.id ? "Testing..." : "Test Connection"}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // MCP Hub
  const handleAddServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newUrl.trim()) return;
    setAddingServer(true);
    setServerMsg(null);
    try {
      const res = await authFetch("/api/action-center/mcp/servers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), endpointUrl: newUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setServerMsg(data.error || "Failed to add MCP server");
      } else {
        setServerMsg(data.warning || `Registered MCP server "${data.server?.name}" cleanly.`);
        setNewName("");
        setNewUrl("");
        if (data.server?.id) setSelectedServerId(data.server.id);
        await onRefresh();
      }
    } finally {
      setAddingServer(false);
    }
  };

  const handleDiscover = async (serverId: string) => {
    setServerMsg(null);
    const res = await authFetch(`/api/action-center/mcp/servers/${encodeURIComponent(serverId)}/discover`, {
      method: "POST",
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      setServerMsg(data.error || "Discovery failed");
    } else {
      setServerMsg(`Discovered ${data.server?.tools?.length || 0} tools in ${data.server?.lastLatencyMs}ms.`);
    }
    await onRefresh();
  };

  const handleToggleTool = async (serverId: string, toolName: string, enabled: boolean) => {
    await authFetch(
      `/api/action-center/mcp/servers/${encodeURIComponent(serverId)}/tools/${encodeURIComponent(toolName)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      }
    );
    await onRefresh();
  };

  const handleCallTool = async () => {
    if (!selectedServer) return;
    setCallingTool(true);
    setToolOutput(null);
    try {
      let parsedArgs: any = {};
      try {
        parsedArgs = JSON.parse(toolArgsText || "{}");
      } catch {
        setToolOutput({ error: "Invalid JSON arguments." });
        return;
      }

      const res = await authFetch(
        `/api/action-center/mcp/servers/${encodeURIComponent(selectedServer.id)}/tools/call`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ toolName: selectedTool, arguments: parsedArgs }),
        }
      );
      const data = await res.json();
      setToolOutput(data);
      await onRefresh();
    } finally {
      setCallingTool(false);
    }
  };

  const handleDeleteServer = async (id: string) => {
    await authFetch(`/api/action-center/mcp/servers/${encodeURIComponent(id)}`, { method: "DELETE" });
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">MCP Hub (Model Context Protocol — Streamable HTTP)</h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Real JSON-RPC 2.0 Streamable HTTP client connected to SARVAGYA Local Action MCP Server plus SSRF-guarded external HTTPS MCP registration.
        </p>
      </div>

      {/* Register External Streamable HTTP MCP Server */}
      <form
        onSubmit={handleAddServer}
        className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end shadow-sm dark:shadow-none"
      >
        <div className="sm:col-span-4 space-y-1">
          <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">Server Name</label>
          <input
            type="text"
            placeholder="e.g. Custom Commerce MCP"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="sm:col-span-6 space-y-1">
          <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">HTTPS Endpoint URL (SSRF-validated)</label>
          <input
            type="url"
            placeholder="https://mcp.example.com/rpc"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={addingServer || !newName.trim() || !newUrl.trim()}
            className="w-full px-3 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Server</span>
          </button>
        </div>
      </form>

      {serverMsg && (
        <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-cyan-700 dark:text-cyan-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{serverMsg}</span>
        </div>
      )}

      {/* Server Registry Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {snapshot.mcpServers.map((srv) => (
          <div
            key={srv.id}
            onClick={() => setSelectedServerId(srv.id)}
            role="button"
            tabIndex={0}
            className={`p-4 rounded-xl border cursor-pointer transition space-y-2 ${
              selectedServer?.id === srv.id
                ? "bg-cyan-50 dark:bg-cyan-950/20 border-cyan-500/50"
                : "bg-white dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Server className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{srv.name}</div>
                  <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate">{srv.endpointUrl}</div>
                </div>
              </div>
              <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap shrink-0 ${statusBadgeClass(srv.status)}`}>
                {srv.status}
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 tabular-nums pt-1">
              <span>
                Tools: {srv.tools?.length || 0} · Resources: {srv.resources?.length || 0}
                {typeof srv.lastLatencyMs === "number" ? ` · ${srv.lastLatencyMs}ms` : ""}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDiscover(srv.id);
                  }}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Discover</span>
                </button>
                {!srv.isBuiltInTestServer && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteServer(srv.id);
                    }}
                    className="p-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-700 dark:text-rose-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Discovered Tools & Interactive Test Invoker */}
      {selectedServer && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Discovered MCP Tools ({selectedServer.tools?.length || 0})
            </h3>
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {(selectedServer.tools || []).map((t: any) => (
                <div key={t.name} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTool(t.name);
                          const sample: Record<string, any> = {};
                          Object.keys(t.inputSchema?.properties || {}).forEach((k) => {
                            sample[k] = t.inputSchema.properties[k].type === "number" ? 5000 : "test";
                          });
                          setToolArgsText(JSON.stringify(sample, null, 2));
                        }}
                        className="text-xs font-mono font-semibold text-cyan-700 dark:text-cyan-300 hover:underline"
                      >
                        {t.name}
                      </button>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                        {t.permissionLevel}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">{t.description}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={t.enabled !== false}
                    onChange={(e) => handleToggleTool(selectedServer.id, t.name, e.target.checked)}
                    title="Enable/disable MCP tool"
                    className="accent-cyan-500 mt-1"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Interactive MCP Tool Tester</h3>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-600 dark:text-slate-400">Selected Tool</label>
              <select
                aria-label="Selected MCP tool"
                value={selectedTool}
                onChange={(e) => setSelectedTool(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-slate-100"
              >
                {(selectedServer.tools || []).map((t: any) => (
                  <option key={t.name} value={t.name}>
                    {t.name} ({t.permissionLevel})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-600 dark:text-slate-400">JSON Arguments</label>
              <textarea
                rows={5}
                value={toolArgsText}
                onChange={(e) => setToolArgsText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              type="button"
              disabled={callingTool}
              onClick={handleCallTool}
              data-testid="mcp-run-tool-btn"
              className="px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{callingTool ? "Calling MCP..." : "Invoke MCP Tool"}</span>
            </button>

            {toolOutput && (
              <pre className="text-[11px] font-mono text-slate-200 bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-3 overflow-x-auto max-h-56">
                {JSON.stringify(toolOutput, null, 2)}
              </pre>
            )}
          </div>
        </div>
      )}

      {/* MCP Execution History */}
      <section className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-sm dark:shadow-none">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Recent MCP Tool Execution Logs</h3>
        <div className="space-y-1.5 max-h-48 overflow-y-auto">
          {snapshot.mcpLogs.slice(0, 12).map((log) => (
            <div key={log.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${statusBadgeClass(log.status)}`}>
                  {log.status}
                </span>
                <span className="font-mono text-cyan-700 dark:text-cyan-300">{log.toolName}</span>
                <span className="text-slate-600 dark:text-slate-400 truncate max-w-md">{log.resultPreview}</span>
              </div>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">{log.latencyMs}ms</span>
            </div>
          ))}
          {snapshot.mcpLogs.length === 0 && (
            <div className="text-xs text-slate-500 py-3 text-center">No MCP calls executed yet.</div>
          )}
        </div>
      </section>
    </div>
  );
};
