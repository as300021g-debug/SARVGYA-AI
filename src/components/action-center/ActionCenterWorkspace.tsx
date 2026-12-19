import React, { useState, useEffect, useCallback } from "react";
import {
  LayoutDashboard,
  ListChecks,
  ShieldAlert,
  Bot,
  Server,
  Plug,
  Briefcase,
  Monitor,
  Workflow,
  Brain,
  Activity,
  OctagonAlert,
  RefreshCw,
} from "lucide-react";
import { useFirebase } from "../../lib/FirebaseContext";
import { authFetch } from "../../lib/authFetch";
import { ActionCenterSection, ActionCenterSnapshot } from "./types";
import { CommandOverviewView } from "./CommandOverviewView";
import { TasksApprovalsView } from "./TasksApprovalsView";
import { AgentsA2AView } from "./AgentsA2AView";
import { MCPHubIntegrationsView } from "./MCPHubIntegrationsView";
import { WorkbenchesComputerUseView } from "./WorkbenchesComputerUseView";
import { WorkflowsMemoryMonitoringView } from "./WorkflowsMemoryMonitoringView";

const EMPTY_SNAPSHOT: ActionCenterSnapshot = {
  tasks: [],
  approvals: [],
  agents: [],
  mcpServers: [],
  mcpLogs: [],
  integrations: [],
  workflows: [],
  memories: [],
  calendarEvents: [],
  drafts: [],
  notifications: [],
  auditLogs: [],
  evaluations: [],
  policy: {
    emergencyStopActive: false,
    l1AutoEnabled: true,
    l2PreApprovedTools: ["create_calendar_event", "prepare_email"],
    requireGuardianApprovalForPayments: false,
    maxRetriesPerStep: 2,
    approvalExpiryMinutes: 15,
  },
};

export const ActionCenterWorkspace: React.FC = () => {
  const { user, isAuthLoading, signIn, syncActionTask, syncActionApproval } = useFirebase();
  const [section, setSection] = useState<ActionCenterSection>("overview");
  const [snapshot, setSnapshot] = useState<ActionCenterSnapshot>(EMPTY_SNAPSHOT);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const res = await authFetch("/api/action-center/state");
      const data = await res.json();
      if (res.ok && data.success) {
        setSnapshot(data);
        setErrorBanner(null);
      }
    } catch (err: any) {
      setErrorBanner(err?.message || "Failed to load Action Center state");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!isAuthLoading) {
      loadSnapshot();
    }
  }, [isAuthLoading, loadSnapshot]);

  const handleSubmitCommand = async (command: string) => {
    setIsSubmitting(true);
    setErrorBanner(null);
    try {
      const res = await authFetch("/api/action-center/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorBanner(data.error || "Failed to run command");
      } else if (user && data.task) {
        syncActionTask(data.task).catch(() => {});
      }
      await loadSnapshot();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDecideApproval = async (
    approvalId: string,
    decision: "APPROVE" | "REJECT",
    guardianName?: string
  ) => {
    setErrorBanner(null);
    const res = await authFetch(`/api/action-center/approvals/${encodeURIComponent(approvalId)}/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision,
        decidedBy: user?.displayName || user?.email || "Commander",
        guardianSignedBy: guardianName,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      setErrorBanner(data.error || "Failed to process approval decision");
    } else if (user) {
      if (data.approval) syncActionApproval(data.approval).catch(() => {});
      if (data.task) syncActionTask(data.task).catch(() => {});
    }
    await loadSnapshot();
  };

  const handleCancelTask = async (taskId: string) => {
    setErrorBanner(null);
    const res = await authFetch(`/api/action-center/tasks/${encodeURIComponent(taskId)}/cancel`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      setErrorBanner(data.error || "Failed to cancel task");
    }
    await loadSnapshot();
  };

  const handleRetryTask = async (taskId: string) => {
    setErrorBanner(null);
    const res = await authFetch(`/api/action-center/tasks/${encodeURIComponent(taskId)}/retry`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      setErrorBanner(data.error || "Failed to retry task");
    }
    await loadSnapshot();
  };

  const handleDeleteTask = async (taskId: string) => {
    setErrorBanner(null);
    const res = await authFetch(`/api/action-center/tasks/${encodeURIComponent(taskId)}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      setErrorBanner(data.error || "Failed to delete task");
    }
    await loadSnapshot();
  };

  const handleUpdatePolicy = async (patch: Partial<ActionCenterSnapshot["policy"]>) => {
    setErrorBanner(null);
    const res = await authFetch("/api/action-center/policy", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      setErrorBanner(data.error || "Failed to update security policy");
    }
    await loadSnapshot();
  };

  const handleToggleEmergencyStop = async (active: boolean) => {
    setErrorBanner(null);
    const res = await authFetch("/api/action-center/emergency-stop", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active, actor: user?.displayName || "Commander" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      setErrorBanner(data.error || "Failed to toggle Emergency Stop");
    }
    await loadSnapshot();
  };

  const handleUpdateAgent = async (
    agentId: string,
    patch: { enabled?: boolean; systemInstruction?: string; allowedTools?: string[] }
  ) => {
    setErrorBanner(null);
    const res = await authFetch(`/api/action-center/agents/${encodeURIComponent(agentId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      setErrorBanner(data.error || "Failed to update agent configuration");
    }
    await loadSnapshot();
  };

  const pendingApprovalsCount = snapshot.approvals.filter((a) => a.status === "PENDING").length;

  const navSections: Array<{ id: ActionCenterSection; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: "overview", label: "Command Center", icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: "tasks", label: "Tasks & DAG", icon: <ListChecks className="w-4 h-4" /> },
    {
      id: "approvals",
      label: "Security & Approvals",
      icon: <ShieldAlert className="w-4 h-4" />,
      badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
    },
    { id: "agents", label: `${snapshot.agents.length || 17} Agents & A2A`, icon: <Bot className="w-4 h-4" /> },
    { id: "mcp", label: "MCP Hub", icon: <Server className="w-4 h-4" /> },
    { id: "integrations", label: "Integrations", icon: <Plug className="w-4 h-4" /> },
    { id: "workbenches", label: "Workbenches", icon: <Briefcase className="w-4 h-4" /> },
    { id: "computer-use", label: "Computer Use", icon: <Monitor className="w-4 h-4" /> },
    { id: "workflows", label: "Workflows", icon: <Workflow className="w-4 h-4" /> },
    { id: "memory", label: "Memory & RAG", icon: <Brain className="w-4 h-4" /> },
    { id: "monitoring", label: "Monitoring & Evals", icon: <Activity className="w-4 h-4" /> },
  ];

  return (
    <div className="max-w-7xl mx-auto w-full px-3 sm:px-5 py-4 space-y-4">
      {/* Top 3-Zone Control Header */}
      <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shadow-sm dark:shadow-none">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">SARVAGYA Autonomous Action Center</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {snapshot.agents.length || 17}-Agent Orchestrator · Streamable HTTP MCP · Level 1/2/3 Security Gateway · Persistent Task Engine
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadSnapshot}
            className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-slate-950 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => handleToggleEmergencyStop(!snapshot.policy.emergencyStopActive)}
            data-testid="global-emergency-stop-btn"
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition ${
              snapshot.policy.emergencyStopActive
                ? "bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white"
                : "bg-rose-600 hover:bg-rose-500 border-rose-500 text-white"
            }`}
          >
            <OctagonAlert className="w-3.5 h-3.5" />
            <span>{snapshot.policy.emergencyStopActive ? "Resume System" : "Emergency Stop"}</span>
          </button>
        </div>
      </div>

      {!isAuthLoading && !user && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-200">
          <span>Sign in with Google to synchronize your personal Action Center state, tasks, and approval queue.</span>
          <button
            type="button"
            onClick={() => void signIn()}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold"
          >
            Sign in with Google
          </button>
        </div>
      )}

      {errorBanner && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/40 text-xs text-rose-700 dark:text-rose-300">
          {errorBanner}
        </div>
      )}

      {/* Responsive Sub-Navigation + Active Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Horizontal scroll on mobile, sidebar rail on lg */}
        <aside className="lg:col-span-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0 scrollbar-none">
          {navSections.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                data-testid={`ac-nav-${item.id}`}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition ${
                  active
                    ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40"
                    : "bg-white dark:bg-slate-900/50 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 border border-slate-200 dark:border-slate-800/70"
                }`}
              >
                <span className="flex items-center gap-2">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        <div className="lg:col-span-9 min-w-0">
          {section === "overview" && (
            <CommandOverviewView
              snapshot={snapshot}
              isSubmitting={isSubmitting}
              onSubmitCommand={handleSubmitCommand}
              onNavigateSection={setSection}
              onDecideApproval={handleDecideApproval}
            />
          )}

          {(section === "tasks" || section === "approvals") && (
            <TasksApprovalsView
              mode={section}
              snapshot={snapshot}
              onCancelTask={handleCancelTask}
              onRetryTask={handleRetryTask}
              onDeleteTask={handleDeleteTask}
              onDecideApproval={handleDecideApproval}
              onUpdatePolicy={handleUpdatePolicy}
              onToggleEmergencyStop={handleToggleEmergencyStop}
            />
          )}

          {section === "agents" && (
            <AgentsA2AView snapshot={snapshot} onUpdateAgent={handleUpdateAgent} />
          )}

          {(section === "mcp" || section === "integrations") && (
            <MCPHubIntegrationsView mode={section} snapshot={snapshot} onRefresh={loadSnapshot} />
          )}

          {(section === "workbenches" || section === "computer-use") && (
            <WorkbenchesComputerUseView
              mode={section}
              snapshot={snapshot}
              onSubmitCommand={handleSubmitCommand}
            />
          )}

          {(section === "workflows" || section === "memory" || section === "monitoring") && (
            <WorkflowsMemoryMonitoringView
              mode={section}
              snapshot={snapshot}
              onRefresh={loadSnapshot}
              onError={setErrorBanner}
            />
          )}
        </div>
      </div>
    </div>
  );
};
