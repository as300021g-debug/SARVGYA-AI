import React, { useState } from "react";
import {
  Workflow,
  Play,
  Plus,
  Trash2,
  Brain,
  Search,
  Activity,
  CheckCircle2,
  XCircle,
  Bell,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { ActionCenterSnapshot, statusBadgeClass } from "./types";
import { authFetch } from "../../lib/authFetch";

interface Props {
  mode: "workflows" | "memory" | "monitoring";
  snapshot: ActionCenterSnapshot;
  onRefresh: () => Promise<void>;
  onError?: (message: string | null) => void;
}

export const WorkflowsMemoryMonitoringView: React.FC<Props> = ({
  mode,
  snapshot,
  onRefresh,
  onError,
}) => {
  // Workflow Builder state
  const [wfName, setWfName] = useState("");
  const [wfDesc, setWfDesc] = useState("");
  const [wfTool, setWfTool] = useState("search_trains");
  const [wfRequiresApproval, setWfRequiresApproval] = useState(false);
  const [runningWfId, setRunningWfId] = useState<string | null>(null);

  // Memory Center state
  const [memSearch, setMemSearch] = useState("");
  const [memLayer, setMemLayer] = useState<"preferences" | "project" | "knowledge" | "task">("preferences");
  const [memTitle, setMemTitle] = useState("");
  const [memContent, setMemContent] = useState("");
  const [memNotice, setMemNotice] = useState<string | null>(null);
  const [ragResults, setRagResults] = useState<any[] | null>(null);

  // Monitoring & Evaluation state
  const [runningEval, setRunningEval] = useState(false);

  if (mode === "workflows") {
    const handleCreateWorkflow = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!wfName.trim()) return;
      onError?.(null);
      const res = await authFetch("/api/action-center/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: wfName.trim(),
          description: wfDesc.trim() || "Custom multi-step autonomous workflow",
          triggerType: "manual",
          enabled: true,
          steps: [
            {
              title: `Execute ${wfTool}`,
              agentId: wfTool === "prepare_booking_order" ? "booking_scheduling" : "travel",
              toolName: wfTool,
              toolArgs:
                wfTool === "search_trains"
                  ? { origin: "Agra", destination: "Delhi" }
                  : wfTool === "search_products"
                  ? { query: "headphones", maxPriceINR: 15000 }
                  : { category: "CUSTOM_WORKFLOW", summary: wfName.trim(), estimatedCostINR: 2500 },
              requiresApproval: wfRequiresApproval,
            },
          ],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        onError?.(data.error || "Failed to create workflow");
        return;
      }
      setWfName("");
      setWfDesc("");
      await onRefresh();
    };

    const handleRunWorkflow = async (id: string) => {
      setRunningWfId(id);
      onError?.(null);
      try {
        const res = await authFetch(`/api/action-center/workflows/${encodeURIComponent(id)}/run`, { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          onError?.(data.error || "Failed to run workflow");
        }
        await onRefresh();
      } finally {
        setRunningWfId(null);
      }
    };

    const handleToggleWorkflow = async (wf: any) => {
      onError?.(null);
      const res = await authFetch(`/api/action-center/workflows/${encodeURIComponent(wf.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !wf.enabled }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        onError?.(data.error || "Failed to update workflow");
      }
      await onRefresh();
    };

    const handleDeleteWorkflow = async (id: string) => {
      onError?.(null);
      const res = await authFetch(`/api/action-center/workflows/${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        onError?.(data.error || "Failed to delete workflow");
      }
      await onRefresh();
    };

    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Workflow Automation Builder</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Create, enable/disable, and run multi-step workflows with parallel tool execution and Level 3 approval checkpoints.
          </p>
        </div>

        <form onSubmit={handleCreateWorkflow} className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end shadow-sm dark:shadow-none">
          <div className="sm:col-span-3 space-y-1">
            <label className="text-[11px] text-slate-600 dark:text-slate-400">Workflow Name</label>
            <input
              type="text"
              placeholder="Morning Commute Check"
              value={wfName}
              onChange={(e) => setWfName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="sm:col-span-4 space-y-1">
            <label className="text-[11px] text-slate-600 dark:text-slate-400">Description</label>
            <input
              type="text"
              placeholder="Check trains and schedule"
              value={wfDesc}
              onChange={(e) => setWfDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="sm:col-span-3 space-y-1">
            <label className="text-[11px] text-slate-600 dark:text-slate-400">Primary Step Tool</label>
            <select
              aria-label="Primary workflow step tool"
              value={wfTool}
              onChange={(e) => setWfTool(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-slate-100"
            >
              <option value="search_trains">search_trains (L1)</option>
              <option value="search_products">search_products (L1)</option>
              <option value="check_calendar">check_calendar (L1)</option>
              <option value="prepare_booking_order">prepare_booking_order (L3)</option>
            </select>
          </div>
          <div className="sm:col-span-2 flex items-center gap-2">
            <label className="flex items-center gap-1 text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
              <input
                type="checkbox"
                checked={wfRequiresApproval}
                onChange={(e) => setWfRequiresApproval(e.target.checked)}
                className="accent-cyan-500"
              />
              <span>L3 Gate</span>
            </label>
            <button
              type="submit"
              disabled={!wfName.trim()}
              className="px-3 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create</span>
            </button>
          </div>
        </form>

        <div className="space-y-3">
          {snapshot.workflows.map((wf) => (
            <div key={wf.id} className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-sm dark:shadow-none">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Workflow className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{wf.name}</span>
                    {wf.lastRunStatus && (
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${statusBadgeClass(wf.lastRunStatus)}`}>
                        {wf.lastRunStatus}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{wf.description}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleWorkflow(wf)}
                    className={`px-2.5 py-1 rounded text-xs font-medium border ${
                      wf.enabled
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700"
                    }`}
                  >
                    {wf.enabled ? "Enabled" : "Disabled"}
                  </button>
                  <button
                    type="button"
                    disabled={!wf.enabled || runningWfId === wf.id}
                    onClick={() => handleRunWorkflow(wf.id)}
                    className="px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{runningWfId === wf.id ? "Running..." : "Run Now"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteWorkflow(wf.id)}
                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-700 dark:text-rose-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 text-[11px] font-mono text-slate-700 dark:text-slate-300">
                {(wf.steps || []).map((st: any, idx: number) => (
                  <span key={st.id} className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    {idx + 1}. {st.title} ({st.toolName})
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === "memory") {
    const handleAddMemory = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!memTitle.trim() || !memContent.trim()) return;
      onError?.(null);
      const res = await authFetch("/api/action-center/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          layer: memLayer,
          title: memTitle.trim(),
          content: memContent.trim(),
          tags: [memLayer],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        onError?.(data.error || "Failed to save memory");
        setMemNotice(data.error || "Failed to save memory.");
        return;
      }
      if (data.memory?.redactedSecretsCount > 0) {
        setMemNotice(`Secret scrubbing active: redacted ${data.memory.redactedSecretsCount} sensitive value(s) before saving.`);
      } else {
        setMemNotice("Memory saved cleanly.");
      }
      setMemTitle("");
      setMemContent("");
      await onRefresh();
    };

    const handleSearchRag = async () => {
      onError?.(null);
      const res = await authFetch(`/api/action-center/memories?query=${encodeURIComponent(memSearch)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        onError?.(data.error || "RAG retrieval failed");
        return;
      }
      setRagResults(data.memories || []);
    };

    const handleDeleteMemory = async (id: string) => {
      onError?.(null);
      const res = await authFetch(`/api/action-center/memories/${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        onError?.(data.error || "Failed to delete memory");
      }
      await onRefresh();
    };

    const displayedMemories = ragResults ?? snapshot.memories;

    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Memory & Knowledge Center</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            5-layer persistent memory with automatic PII/API-key/OTP redaction and keyword RAG retrieval testing.
          </p>
        </div>

        {/* RAG Search Bar */}
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={memSearch}
            onChange={(e) => setMemSearch(e.target.value)}
            placeholder="Test RAG memory retrieval (e.g., train, security, preferences)..."
            className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={handleSearchRag}
            className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
            <span>Test RAG Retrieval</span>
          </button>
          {ragResults !== null && (
            <button
              type="button"
              onClick={() => {
                setRagResults(null);
                setMemSearch("");
              }}
              className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400"
            >
              Show All
            </button>
          )}
        </div>

        {/* Add Memory Form */}
        <form onSubmit={handleAddMemory} className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-sm dark:shadow-none">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              aria-label="Memory layer"
              value={memLayer}
              onChange={(e) => setMemLayer(e.target.value as any)}
              className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="preferences">Preferences</option>
              <option value="project">Project</option>
              <option value="knowledge">Knowledge</option>
              <option value="task">Task Constraint</option>
            </select>
            <input
              type="text"
              placeholder="Memory Title"
              value={memTitle}
              onChange={(e) => setMemTitle(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              placeholder="Memory fact or constraint (cards, OTPs, and API keys are automatically redacted)"
              value={memContent}
              onChange={(e) => setMemContent(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={!memTitle.trim() || !memContent.trim()}
              className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
            >
              Save Memory
            </button>
          </div>
          {memNotice && <div className="text-xs text-cyan-700 dark:text-cyan-300">{memNotice}</div>}
        </form>

        {/* Memories List */}
        <div className="space-y-2">
          {displayedMemories.map((m) => (
            <div key={m.id} className="p-3.5 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shadow-sm dark:shadow-none">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <Brain className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{m.title}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                    {m.layer}
                  </span>
                  {m.redactedSecretsCount > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300">
                      {m.redactedSecretsCount} secret(s) redacted
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300">{m.content}</p>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteMemory(m.id)}
                className="p-1.5 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-700 dark:text-rose-300 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Monitoring & Evaluations Center
  const handleRunEvaluations = async () => {
    setRunningEval(true);
    onError?.(null);
    try {
      const res = await authFetch("/api/action-center/evaluations/run", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        onError?.(data.error || "Failed to run live evaluation suite");
      }
      await onRefresh();
    } finally {
      setRunningEval(false);
    }
  };

  const handleMarkNotificationsRead = async () => {
    onError?.(null);
    const res = await authFetch("/api/action-center/notifications/read-all", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      onError?.(data.error || "Failed to mark notifications read");
    }
    await onRefresh();
  };

  // Real persisted metrics for Recharts
  const taskCountsChart = [
    { name: "Completed", count: snapshot.tasks.filter((t) => t.status === "COMPLETED").length },
    { name: "Awaiting Approval", count: snapshot.tasks.filter((t) => t.status === "WAITING_FOR_APPROVAL").length },
    { name: "Failed", count: snapshot.tasks.filter((t) => t.status === "FAILED").length },
    { name: "Cancelled", count: snapshot.tasks.filter((t) => t.status === "CANCELLED").length },
    { name: "MCP Calls", count: snapshot.mcpLogs.length },
  ];

  const latestEval = snapshot.evaluations[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Monitoring, Notifications & Live Self-Evaluations</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Real execution metrics derived from persisted tasks, MCP logs, and live 7-point security & protocol evaluations.
          </p>
        </div>

        <button
          type="button"
          disabled={runningEval}
          onClick={handleRunEvaluations}
          data-testid="run-evaluations-btn"
          className="px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
        >
          <Activity className="w-4 h-4" />
          <span>{runningEval ? "Running 7 Checks..." : "Run Live Evaluation Suite"}</span>
        </button>
      </div>

      {/* Live Evaluation Result */}
      {latestEval && (
        <section className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Latest Security & Reliability Evaluation ({latestEval.passedChecks}/{latestEval.totalChecks} Passed)
            </div>
            <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">{latestEval.scorePercent}%</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(latestEval.checks || []).map((c: any) => (
              <div key={c.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start gap-2 text-xs">
                {c.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">{c.name}</div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">{c.details}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Real Persisted Metrics Chart */}
      <section className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2 shadow-sm dark:shadow-none">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Persisted Execution & Tool Telemetry</h3>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={taskCountsChart}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
              <XAxis dataKey="name" stroke="#64748b" fontSize={11} />
              <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "rgba(15, 23, 42, 0.95)",
                  border: "1px solid #334155",
                  borderRadius: "8px",
                  color: "#f8fafc",
                  fontSize: "12px",
                }}
                itemStyle={{ color: "#22d3ee" }}
                labelStyle={{ color: "#e2e8f0" }}
              />
              <Bar dataKey="count" fill="#06b6d4" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Notifications Inbox */}
      <section className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Notification Agent Inbox ({snapshot.notifications.length})</h3>
          </div>
          {snapshot.notifications.length > 0 && (
            <button
              type="button"
              onClick={handleMarkNotificationsRead}
              className="text-xs text-cyan-700 dark:text-cyan-300 hover:underline"
            >
              Mark all read
            </button>
          )}
        </div>
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {snapshot.notifications.map((n) => (
            <div key={n.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2 text-xs">
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{n.title}</div>
                <div className="text-slate-600 dark:text-slate-400 mt-0.5">{n.message}</div>
              </div>
              <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
                {new Date(n.createdAt).toLocaleTimeString()}
              </span>
            </div>
          ))}
          {snapshot.notifications.length === 0 && (
            <div className="text-xs text-slate-500 py-4 text-center">No notifications yet.</div>
          )}
        </div>
      </section>
    </div>
  );
};
