export type TaskLifecycleState =
  | "RECEIVED"
  | "UNDERSTANDING"
  | "PLANNING"
  | "ASSIGNED"
  | "EXECUTING"
  | "WAITING_FOR_APPROVAL"
  | "VERIFYING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export type StepStatus =
  | "PENDING"
  | "RUNNING"
  | "WAITING_FOR_APPROVAL"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export type PermissionLevel = "AUTOMATIC" | "PRE_APPROVED" | "HUMAN_APPROVAL";

export type IntegrationStatus =
  | "CONNECTED"
  | "NEEDS SETUP"
  | "DISCONNECTED"
  | "ERROR"
  | "DEMO";

export type AgentId =
  | "master"
  | "intent"
  | "planner"
  | "research"
  | "shopping"
  | "travel"
  | "booking_scheduling"
  | "communication"
  | "business"
  | "student"
  | "developer"
  | "memory"
  | "tool_selection"
  | "verification"
  | "security"
  | "recovery"
  | "notification";

export interface AgentCapabilityCard {
  agentId: AgentId;
  protocol: "A2A/1.0";
  name: string;
  version: string;
  capabilities: string[];
  inputModes: string[];
  outputModes: string[];
}

export interface AgentDefinition {
  id: AgentId;
  name: string;
  category: "core" | "domain" | "governance";
  role: string;
  systemInstruction: string;
  allowedTools: string[];
  permissionTier: PermissionLevel;
  model: string;
  enabled: boolean;
  tasksHandled: number;
  successCount: number;
  failureCount: number;
  capabilityCard: AgentCapabilityCard;
}

export interface TaskStep {
  stepId: string;
  title: string;
  description: string;
  assignedAgent: AgentId;
  toolName: string;
  toolArgs: Record<string, any>;
  permissionLevel: PermissionLevel;
  dependsOn: string[];
  parallelGroup?: string;
  status: StepStatus;
  retries: number;
  maxRetries: number;
  idempotencyKey: string;
  approvalId?: string;
  output?: any;
  error?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface AutonomousTask {
  id: string;
  command: string;
  intentSummary: string;
  domain: string;
  status: TaskLifecycleState;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  assignedAgents: AgentId[];
  memoryContextUsed: Array<{ id: string; title: string; layer: string }>;
  steps: TaskStep[];
  finalReport?: string;
  verificationSummary?: {
    passed: boolean;
    checks: string[];
    notes: string;
  };
  error?: string;
  modelUsed?: string;
  latencyMs?: number;
}

export interface ApprovalRequestRecord {
  id: string;
  taskId?: string;
  stepId?: string;
  workflowRunId?: string;
  requestedByAgent: AgentId;
  actionType: "PURCHASE" | "BOOKING" | "EXTERNAL_COMMUNICATION" | "CALENDAR_WRITE" | "SYSTEM_CHANGE";
  title: string;
  summary: string;
  targetService: string;
  toolName: string;
  toolArgs: Record<string, any>;
  argsHash: string;
  estimatedCostINR?: number;
  requiresGuardianCoSign: boolean;
  guardianSignedBy?: string;
  idempotencyKey: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  createdAt: string;
  expiresAt: string;
  decidedAt?: string;
  decidedBy?: string;
  rejectionReason?: string;
}

export interface MCPToolSchema {
  name: string;
  description: string;
  permissionLevel: PermissionLevel;
  category: string;
  enabled: boolean;
  inputSchema: {
    type: "object";
    properties: Record<string, any>;
    required?: string[];
  };
}

export interface MCPServerRecord {
  id: string;
  name: string;
  transport: "streamable_http";
  endpointUrl: string;
  isBuiltInTestServer: boolean;
  status: IntegrationStatus;
  protocolVersion?: string;
  lastCheckedAt?: string;
  lastLatencyMs?: number;
  lastError?: string;
  tools: MCPToolSchema[];
  resources: Array<{ uri: string; name: string; description: string; mimeType: string }>;
  prompts: Array<{ name: string; description: string }>;
}

export interface MCPExecutionLog {
  id: string;
  serverId: string;
  toolName: string;
  args: Record<string, any>;
  status: "SUCCESS" | "BLOCKED" | "ERROR";
  latencyMs: number;
  resultPreview: string;
  timestamp: string;
}

export interface IntegrationConnector {
  id: string;
  name: string;
  category: "AI" | "Workspace" | "Travel" | "Commerce" | "Messaging" | "MCP";
  status: IntegrationStatus;
  mode: "live_api" | "oauth_client" | "local_mcp" | "demo_adapter";
  description: string;
  setupRequirements: string;
  lastTestedAt?: string;
  lastTestMessage?: string;
}

export interface WorkflowStepDef {
  id: string;
  title: string;
  agentId: AgentId;
  toolName: string;
  toolArgs: Record<string, any>;
  parallelGroup?: string;
  requiresApproval: boolean;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  triggerType: "manual" | "schedule" | "event";
  scheduleCron?: string;
  enabled: boolean;
  steps: WorkflowStepDef[];
  createdAt: string;
  updatedAt: string;
  lastRunAt?: string;
  lastRunStatus?: "COMPLETED" | "WAITING_FOR_APPROVAL" | "FAILED";
  runCount: number;
}

export interface ActionMemoryItem {
  id: string;
  layer: "preferences" | "project" | "knowledge" | "task" | "conversation";
  title: string;
  content: string;
  tags: string[];
  redactedSecretsCount: number;
  approved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location?: string;
  notes?: string;
  source: "autonomous_agent" | "user";
  createdAt: string;
}

export interface PreparedDraftItem {
  id: string;
  kind: "email" | "booking_order" | "report";
  toOrProvider: string;
  subjectOrTitle: string;
  body: string;
  status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED_DISPATCHED" | "CANCELLED";
  approvalId?: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  severity: "info" | "success" | "warning" | "error";
  title: string;
  message: string;
  taskId?: string;
  approvalId?: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  agentId?: AgentId;
  action: string;
  target: string;
  permissionLevel: PermissionLevel;
  outcome: "ALLOWED" | "PAUSED_FOR_APPROVAL" | "BLOCKED" | "FAILED" | "EXECUTED";
  details: string;
  taskId?: string;
}

export interface SecurityPolicySettings {
  emergencyStopActive: boolean;
  l1AutoEnabled: boolean;
  l2PreApprovedTools: string[];
  requireGuardianApprovalForPayments: boolean;
  maxRetriesPerStep: number;
  approvalExpiryMinutes: number;
}

export interface EvaluationCheckItem {
  id: string;
  name: string;
  category: "permissions" | "approvals" | "idempotency" | "ssrf" | "mcp" | "memory" | "recovery";
  passed: boolean;
  latencyMs: number;
  details: string;
}

export interface EvaluationResult {
  runId: string;
  timestamp: string;
  totalChecks: number;
  passedChecks: number;
  scorePercent: number;
  checks: EvaluationCheckItem[];
}
