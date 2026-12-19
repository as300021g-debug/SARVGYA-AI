export type ActionCenterSection =
  | "overview"
  | "tasks"
  | "approvals"
  | "agents"
  | "mcp"
  | "integrations"
  | "workbenches"
  | "computer-use"
  | "workflows"
  | "memory"
  | "monitoring";

export interface ActionCenterSnapshot {
  tasks: any[];
  approvals: any[];
  agents: any[];
  mcpServers: any[];
  mcpLogs: any[];
  integrations: any[];
  workflows: any[];
  memories: any[];
  calendarEvents: any[];
  drafts: any[];
  notifications: any[];
  auditLogs: any[];
  evaluations: any[];
  policy: {
    emergencyStopActive: boolean;
    l1AutoEnabled: boolean;
    l2PreApprovedTools: string[];
    requireGuardianApprovalForPayments: boolean;
    maxRetriesPerStep: number;
    approvalExpiryMinutes: number;
  };
}

export function statusBadgeClass(status: string): string {
  switch (status) {
    case "COMPLETED":
    case "CONNECTED":
    case "APPROVED":
    case "SUCCESS":
    case "EXECUTED":
    case "ALLOWED":
      return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
    case "WAITING_FOR_APPROVAL":
    case "PENDING":
    case "NEEDS SETUP":
    case "PAUSED_FOR_APPROVAL":
      return "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30";
    case "DEMO":
    case "PLANNING":
    case "ASSIGNED":
    case "EXECUTING":
    case "VERIFYING":
    case "RUNNING":
    case "UNDERSTANDING":
      return "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30";
    case "FAILED":
    case "ERROR":
    case "REJECTED":
    case "BLOCKED":
    case "CANCELLED":
    case "EXPIRED":
      return "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30";
    default:
      return "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700";
  }
}
