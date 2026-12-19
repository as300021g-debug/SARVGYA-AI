import React, { useState, useRef } from "react";
import {
  Send,
  Mic,
  MicOff,
  CheckCircle2,
  Clock,
  ShieldAlert,
  AlertTriangle,
  Bot,
  Layers,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { ActionCenterSection, ActionCenterSnapshot, statusBadgeClass } from "./types";

interface Props {
  snapshot: ActionCenterSnapshot;
  isSubmitting: boolean;
  onSubmitCommand: (command: string) => Promise<void>;
  onNavigateSection: (sec: ActionCenterSection) => void;
  onDecideApproval: (approvalId: string, decision: "APPROVE" | "REJECT", guardianName?: string) => Promise<void>;
}

const QUICK_ACTION_PRESETS = [
  "Plan my trip from Agra to Delhi, find a suitable train, book a hotel and organize my journey",
  "Compare noise-canceling headphones under ₹15,000 and prepare an order",
  "Draft an executive project status email and check tomorrow's calendar conflicts",
  "Research latest 2026 MCP agentic orchestration best practices",
];

export const CommandOverviewView: React.FC<Props> = ({
  snapshot,
  isSubmitting,
  onSubmitCommand,
  onNavigateSection,
  onDecideApproval,
}) => {
  const [command, setCommand] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [guardianInput, setGuardianInput] = useState<Record<string, string>>({});
  const recognitionRef = useRef<any>(null);

  const pendingApprovals = snapshot.approvals.filter((a) => a.status === "PENDING");
  const activeTasks = snapshot.tasks.filter((t) =>
    ["RECEIVED", "UNDERSTANDING", "PLANNING", "ASSIGNED", "EXECUTING", "WAITING_FOR_APPROVAL", "VERIFYING"].includes(t.status)
  );
  const completedCount = snapshot.tasks.filter((t) => t.status === "COMPLETED").length;
  const connectedMcp = snapshot.mcpServers.filter((s) => s.status === "CONNECTED").length;
  const latestTask = snapshot.tasks[0];

  const handleToggleVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceNotice("Browser Speech Recognition is unavailable in this environment. Type your command below.");
      return;
    }
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = "en-IN";
      rec.interimResults = false;
      rec.onresult = (evt: any) => {
        const transcript = evt?.results?.[0]?.[0]?.transcript || "";
        if (transcript) {
          setCommand((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
        setIsListening(false);
      };
      rec.onerror = () => {
        setIsListening(false);
        setVoiceNotice("Microphone permission or speech capture failed. Enter text manually.");
      };
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
      setVoiceNotice(null);
    } catch {
      setIsListening(false);
      setVoiceNotice("Unable to start voice capture.");
    }
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!command.trim() || isSubmitting) return;
    const cmd = command.trim();
    setCommand("");
    await onSubmitCommand(cmd);
  };

  return (
    <div className="space-y-5">
      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigateSection("tasks")}
          className="text-left p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition shadow-sm dark:shadow-none"
        >
          <div className="text-xs text-slate-600 dark:text-slate-400">Active & Pending Tasks</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">{activeTasks.length}</div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">{completedCount} completed total</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateSection("approvals")}
          className="text-left p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition shadow-sm dark:shadow-none"
        >
          <div className="text-xs text-slate-600 dark:text-slate-400">Pending Approvals</div>
          <div className={`mt-1.5 text-2xl font-bold tabular-nums ${pendingApprovals.length > 0 ? "text-amber-600 dark:text-amber-300" : "text-slate-900 dark:text-slate-100"}`}>
            {pendingApprovals.length}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Level 3 Human Gate</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateSection("agents")}
          className="text-left p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition shadow-sm dark:shadow-none"
        >
          <div className="text-xs text-slate-600 dark:text-slate-400">Specialized Agents</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {snapshot.agents.filter((a) => a.enabled).length} / {snapshot.agents.length}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">A2A registry active</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateSection("mcp")}
          className="text-left p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition shadow-sm dark:shadow-none"
        >
          <div className="text-xs text-slate-600 dark:text-slate-400">MCP Servers Online</div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-300 tabular-nums">{connectedMcp}</div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {snapshot.mcpServers.reduce((sum, s) => sum + (s.tools?.length || 0), 0)} discovered tools
          </div>
        </button>
      </div>

      {/* AI Command Center */}
      <section className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">AI Command Center</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Submit a multi-step goal. SARVAGYA plans a DAG, assigns specialized agents, and pauses at Level 3 approvals before commitments.
            </p>
          </div>
          {snapshot.policy.emergencyStopActive && (
            <span className="px-2.5 py-1 rounded-md text-xs font-semibold border bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40 whitespace-nowrap shrink-0">
              EMERGENCY STOP ACTIVE
            </span>
          )}
        </div>

        <form onSubmit={handleRun} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="Describe a goal (e.g., Plan my trip from Agra to Delhi, find a train, book a hotel...)"
            disabled={isSubmitting || snapshot.policy.emergencyStopActive}
            data-testid="action-center-command-input"
            className="flex-1 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleVoice}
              title="Voice command"
              className={`px-3 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                isListening
                  ? "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40"
                  : "bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{isListening ? "Stop" : "Voice"}</span>
            </button>

            <button
              type="submit"
              disabled={!command.trim() || isSubmitting || snapshot.policy.emergencyStopActive}
              data-testid="action-center-submit-btn"
              className="px-4 py-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
            >
              {isSubmitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{isSubmitting ? "Executing..." : "Run Autonomous Goal"}</span>
            </button>
          </div>
        </form>

        {voiceNotice && (
          <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
            {voiceNotice}
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {QUICK_ACTION_PRESETS.map((preset, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setCommand(preset)}
              className="text-left text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-slate-950/80 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 transition"
            >
              {preset}
            </button>
          ))}
        </div>
      </section>

      {/* Pending Human Approval Queue (Highlighted when non-empty) */}
      {pendingApprovals.length > 0 && (
        <section className="p-4 sm:p-5 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-500/40 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
              <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                Action Paused — Level 3 Human Approval Required ({pendingApprovals.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection("approvals")}
              className="text-xs text-amber-700 dark:text-amber-300 hover:underline whitespace-nowrap shrink-0"
            >
              Open Security Center
            </button>
          </div>

          <div className="grid gap-3">
            {pendingApprovals.slice(0, 3).map((appr) => (
              <div key={appr.id} className="p-3.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{appr.title}</div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">{appr.summary}</div>
                  </div>
                  <div className="flex items-center gap-2 text-xs tabular-nums">
                    {typeof appr.estimatedCostINR === "number" && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold">
                        ₹{appr.estimatedCostINR.toLocaleString("en-IN")}
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded border font-semibold ${statusBadgeClass(appr.status)}`}>
                      {appr.status}
                    </span>
                  </div>
                </div>

                <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/70 rounded p-2 overflow-x-auto">
                  Tool: {appr.toolName} · Target: {appr.targetService} · Expires:{" "}
                  {new Date(appr.expiresAt).toLocaleTimeString()}
                </div>

                {appr.requiresGuardianCoSign && (
                  <input
                    type="text"
                    placeholder="Guardian full name required for co-signature"
                    value={guardianInput[appr.id] || ""}
                    onChange={(e) => setGuardianInput((prev) => ({ ...prev, [appr.id]: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                  />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onDecideApproval(appr.id, "APPROVE", guardianInput[appr.id])}
                    data-testid={`approve-btn-${appr.id}`}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Approve & Resume Task
                  </button>
                  <button
                    type="button"
                    onClick={() => onDecideApproval(appr.id, "REJECT")}
                    data-testid={`reject-btn-${appr.id}`}
                    className="px-3 py-1.5 rounded-lg bg-rose-600/15 hover:bg-rose-600/25 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Reject & Cancel Step
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Latest Execution Pipeline */}
      <section className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Latest Autonomous Execution Pipeline</h3>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection("tasks")}
            className="text-xs text-cyan-700 dark:text-cyan-300 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <span>View All Tasks</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {!latestTask ? (
          <div className="p-6 text-center rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            No autonomous tasks run yet. Enter a command above or pick a preset to see multi-agent planning and execution in real time.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="space-y-1 min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{latestTask.command}</div>
                <div className="text-xs text-slate-600 dark:text-slate-400">{latestTask.intentSummary}</div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-600 dark:text-slate-400">
                  <Bot className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                  <span>Agents: {(latestTask.assignedAgents || []).join(", ")}</span>
                </div>
              </div>
              <span className={`px-2.5 py-1 rounded-md border text-xs font-semibold whitespace-nowrap shrink-0 ${statusBadgeClass(latestTask.status)}`}>
                {latestTask.status}
              </span>
            </div>

            <div className="space-y-2">
              {(latestTask.steps || []).map((step: any, idx: number) => (
                <div key={step.stepId} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      <span className="tabular-nums text-slate-500">0{idx + 1}</span>
                      <span>{step.title}</span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      Agent: <span className="text-slate-900 dark:text-slate-200">{step.assignedAgent}</span> · Tool:{" "}
                      <span className="font-mono text-cyan-700 dark:text-cyan-300">{step.toolName}</span> · Tier:{" "}
                      <span className="text-slate-700 dark:text-slate-300">{step.permissionLevel}</span>
                    </div>
                    {step.error && (
                      <div className="text-[11px] text-rose-700 dark:text-rose-300 flex items-center gap-1 pt-0.5">
                        <AlertTriangle className="w-3 h-3" />
                        <span>{step.error}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap ${statusBadgeClass(step.status)}`}>
                      {step.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {latestTask.verificationSummary && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Verification Agent Summary</div>
                  <div className="text-emerald-700 dark:text-emerald-300/90 mt-0.5">
                    {(latestTask.verificationSummary.checks || []).join(" · ")}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
