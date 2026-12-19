import React, { useState } from "react";
import {
  ShieldAlert,
  ShieldCheck,
  XCircle,
  RotateCcw,
  OctagonAlert,
  Check,
  X,
  Lock,
  FileSearch,
  Trash2,
} from "lucide-react";
import { ActionCenterSnapshot, statusBadgeClass } from "./types";

interface Props {
  mode: "tasks" | "approvals";
  snapshot: ActionCenterSnapshot;
  onCancelTask: (taskId: string) => Promise<void>;
  onRetryTask: (taskId: string) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onDecideApproval: (approvalId: string, decision: "APPROVE" | "REJECT", guardianName?: string) => Promise<void>;
  onUpdatePolicy: (patch: Partial<ActionCenterSnapshot["policy"]>) => Promise<void>;
  onToggleEmergencyStop: (active: boolean) => Promise<void>;
}

export const TasksApprovalsView: React.FC<Props> = ({
  mode,
  snapshot,
  onCancelTask,
  onRetryTask,
  onDeleteTask,
  onDecideApproval,
  onUpdatePolicy,
  onToggleEmergencyStop,
}) => {
  const [taskFilter, setTaskFilter] = useState<string>("ALL");
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(snapshot.tasks[0]?.id || null);
  const [guardianByApproval, setGuardianByApproval] = useState<Record<string, string>>({});

  if (mode === "tasks") {
    const filteredTasks =
      taskFilter === "ALL"
        ? snapshot.tasks
        : snapshot.tasks.filter((t) => t.status === taskFilter);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Active Tasks & Execution History</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Full 10-state lifecycle tracking with step outputs, dependency traces, retries, and cancellation.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["ALL", "WAITING_FOR_APPROVAL", "COMPLETED", "FAILED", "CANCELLED"].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setTaskFilter(f)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium border whitespace-nowrap shrink-0 transition ${
                  taskFilter === f
                    ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/40"
                    : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {f.replace(/_/g, " ")}
              </button>
            ))}
          </div>
        </div>

        {filteredTasks.length === 0 ? (
          <div className="p-8 text-center rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            No tasks match the current filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredTasks.map((task) => {
              const isOpen = expandedTaskId === task.id;
              const canCancel = ["RECEIVED", "UNDERSTANDING", "PLANNING", "ASSIGNED", "EXECUTING", "WAITING_FOR_APPROVAL"].includes(task.status);
              const canRetry = task.status === "FAILED" || task.status === "CANCELLED";
              const canDelete = ["COMPLETED", "FAILED", "CANCELLED"].includes(task.status);

              return (
                <div key={task.id} className="rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm dark:shadow-none">
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedTaskId(isOpen ? null : task.id)}
                      className="text-left min-w-0 flex-1 space-y-1"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${statusBadgeClass(task.status)}`}>
                          {task.status}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {new Date(task.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{task.command}</div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">{task.intentSummary}</div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => onCancelTask(task.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Cancel</span>
                        </button>
                      )}
                      {canRetry && (
                        <button
                          type="button"
                          onClick={() => onRetryTask(task.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Retry</span>
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label={`Delete task ${task.command}`}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/15 dark:hover:bg-rose-500/20 border border-slate-300 dark:border-slate-700 hover:border-rose-500/40 text-slate-700 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 text-xs font-medium flex items-center gap-1 whitespace-nowrap transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isOpen && (
                    <div className="px-4 pb-4 pt-2 border-t border-slate-200 dark:border-slate-800/80 space-y-2.5 bg-slate-50 dark:bg-slate-950/40">
                      {task.memoryContextUsed?.length > 0 && (
                        <div className="text-xs text-cyan-800 dark:text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 rounded-lg px-3 py-2">
                          Memory Context Injected:{" "}
                          {task.memoryContextUsed.map((m: any) => m.title).join(", ")}
                        </div>
                      )}

                      {(task.steps || []).map((step: any) => (
                        <div key={step.stepId} className="p-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {step.title}{" "}
                              <span className="font-mono text-[11px] text-cyan-700 dark:text-cyan-300 ml-1">({step.toolName})</span>
                            </div>
                            <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${statusBadgeClass(step.status)}`}>
                              {step.status}
                            </span>
                          </div>
                          {step.output && (
                            <pre className="text-[11px] font-mono text-slate-200 bg-slate-950 border border-slate-300 dark:border-slate-800 rounded p-2.5 overflow-x-auto max-h-48">
                              {JSON.stringify(step.output, null, 2)}
                            </pre>
                          )}
                          {step.error && <div className="text-xs text-rose-700 dark:text-rose-300">{step.error}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Approvals & Security Center
  const { policy } = snapshot;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Security, Permissions & Approvals Center</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Server-side Level 1 / 2 / 3 security enforcement, argument-hash binding, and global Emergency Stop.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onToggleEmergencyStop(!policy.emergencyStopActive)}
          data-testid="security-emergency-stop-btn"
          className={`px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
            policy.emergencyStopActive
              ? "bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white"
              : "bg-rose-600 hover:bg-rose-500 border-rose-500 text-white"
          }`}
        >
          <OctagonAlert className="w-4 h-4" />
          <span>{policy.emergencyStopActive ? "Clear Emergency Stop" : "Activate Emergency Stop"}</span>
        </button>
      </div>

      {/* Policy Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2 shadow-sm dark:shadow-none">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Level 1 — Automatic</span>
            <input
              type="checkbox"
              checked={policy.l1AutoEnabled}
              onChange={(e) => onUpdatePolicy({ l1AutoEnabled: e.target.checked })}
              className="accent-cyan-500"
            />
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Search, product compare, train/flight lookup, calendar read, and draft prep run automatically.
          </p>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2 shadow-sm dark:shadow-none">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">Level 2 — Pre-Approved</span>
            <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
              {policy.l2PreApprovedTools.length} tools
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["create_calendar_event", "prepare_email"].map((tool) => {
              const active = policy.l2PreApprovedTools.includes(tool);
              return (
                <button
                  key={tool}
                  type="button"
                  onClick={() => {
                    const next = active
                      ? policy.l2PreApprovedTools.filter((t) => t !== tool)
                      : [...policy.l2PreApprovedTools, tool];
                    onUpdatePolicy({ l2PreApprovedTools: next });
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-mono border ${
                    active
                      ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40"
                      : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-500 border-slate-200 dark:border-slate-800"
                  }`}
                >
                  {tool}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2 shadow-sm dark:shadow-none">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">Level 3 — Human Approval</span>
            <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 pt-1">
            <span>Require Guardian Co-Sign for Payments</span>
            <input
              type="checkbox"
              checked={policy.requireGuardianApprovalForPayments}
              onChange={(e) => onUpdatePolicy({ requireGuardianApprovalForPayments: e.target.checked })}
              className="accent-amber-500"
            />
          </label>
          <p className="text-[11px] text-slate-600 dark:text-slate-500">
            Purchases, bookings, and external emails can never auto-execute without explicit human sign-off.
          </p>
        </div>
      </div>

      {/* Approvals List */}
      <section className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-300" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Approval Requests ({snapshot.approvals.length})</h3>
        </div>

        {snapshot.approvals.length === 0 ? (
          <div className="p-6 text-center rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            No Level 3 approvals recorded yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {snapshot.approvals.map((appr) => (
              <div key={appr.id} className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{appr.title}</div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">{appr.summary}</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${statusBadgeClass(appr.status)}`}>
                    {appr.status}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900/50 border border-slate-200 dark:border-transparent rounded p-2">
                  <div>Agent: {appr.requestedByAgent}</div>
                  <div>Tool: {appr.toolName}</div>
                  <div className="truncate">Hash: {appr.argsHash.slice(0, 16)}...</div>
                </div>

                {appr.status === "PENDING" && (
                  <div className="space-y-2 pt-1">
                    {appr.requiresGuardianCoSign && (
                      <input
                        type="text"
                        placeholder="Guardian full name for co-signature"
                        value={guardianByApproval[appr.id] || ""}
                        onChange={(e) => setGuardianByApproval((prev) => ({ ...prev, [appr.id]: e.target.value }))}
                        className="w-full px-3 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                      />
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onDecideApproval(appr.id, "APPROVE", guardianByApproval[appr.id])}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDecideApproval(appr.id, "REJECT")}
                        className="px-3 py-1.5 rounded-lg bg-rose-600/15 dark:bg-rose-600/20 hover:bg-rose-600/25 dark:hover:bg-rose-600/30 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Immutable Audit Log */}
      <section className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
        <div className="flex items-center gap-2">
          <FileSearch className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Immutable Security Audit Log</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <th className="py-2 pr-3">Time</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Outcome</th>
                <th className="py-2">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
              {snapshot.auditLogs.slice(0, 20).map((log) => (
                <tr key={log.id} className="text-slate-700 dark:text-slate-300">
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap font-medium">{log.actor}</td>
                  <td className="py-2 pr-3 font-mono text-[11px] text-cyan-700 dark:text-cyan-300 whitespace-nowrap">{log.action}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${statusBadgeClass(log.outcome)}`}>
                      {log.outcome}
                    </span>
                  </td>
                  <td className="py-2 text-slate-600 dark:text-slate-400">{log.details}</td>
                </tr>
              ))}
              {snapshot.auditLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-slate-500">
                    No security audit events logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
