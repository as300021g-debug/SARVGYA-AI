import React, { useState } from "react";
import { Bot, Shield, Save, Code2 } from "lucide-react";
import { ActionCenterSnapshot } from "./types";

interface Props {
  snapshot: ActionCenterSnapshot;
  onUpdateAgent: (agentId: string, patch: { enabled?: boolean; systemInstruction?: string; allowedTools?: string[] }) => Promise<void>;
}

export const AgentsA2AView: React.FC<Props> = ({ snapshot, onUpdateAgent }) => {
  const [selectedId, setSelectedId] = useState<string>(snapshot.agents[0]?.id || "master");
  const selected = snapshot.agents.find((a) => a.id === selectedId) || snapshot.agents[0];
  const [instructionDraft, setInstructionDraft] = useState<string>(selected?.systemInstruction || "");
  const [toolsDraft, setToolsDraft] = useState<string>((selected?.allowedTools || []).join(", "));
  const [saving, setSaving] = useState(false);

  const handleSelect = (agent: any) => {
    setSelectedId(agent.id);
    setInstructionDraft(agent.systemInstruction || "");
    setToolsDraft((agent.allowedTools || []).join(", "));
  };

  const handleSave = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await onUpdateAgent(selected.id, {
        systemInstruction: instructionDraft,
        allowedTools: toolsDraft
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Agent Network List */}
      <div className="lg:col-span-7 space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Agent Network (17 Specialized Agents)</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            A2A-compatible specialized roles with server-enforced tool allowlists and anti-escalation protection.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {snapshot.agents.map((agent) => {
            const isSelected = agent.id === selected?.id;
            return (
              <div
                key={agent.id}
                onClick={() => handleSelect(agent)}
                role="button"
                tabIndex={0}
                className={`p-3.5 rounded-xl border cursor-pointer transition space-y-1.5 ${
                  isSelected
                    ? "bg-cyan-50 dark:bg-cyan-950/25 border-cyan-500/50"
                    : "bg-white dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-sm dark:shadow-none"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bot className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{agent.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateAgent(agent.id, { enabled: !agent.enabled });
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap shrink-0 ${
                      agent.enabled
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700"
                    }`}
                  >
                    {agent.enabled ? "ENABLED" : "DISABLED"}
                  </button>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">{agent.role}</p>
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 tabular-nums pt-0.5">
                  <span>{agent.permissionTier}</span>
                  <span>Runs: {agent.tasksHandled}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Agent Inspector & A2A Capability Card */}
      {selected && (
        <div className="lg:col-span-5 space-y-4">
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{selected.name}</h3>
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{selected.model}</span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400">{selected.role}</p>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">System Instruction</label>
              <textarea
                rows={3}
                value={instructionDraft}
                onChange={(e) => setInstructionDraft(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Allowed Tools (comma-separated, anti-escalation guarded)
              </label>
              <input
                type="text"
                value={toolsDraft}
                onChange={(e) => setToolsDraft(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? "Saving..." : "Save Agent Policy"}</span>
            </button>
          </div>

          <div className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2 shadow-sm dark:shadow-none">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <Code2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span>A2A Protocol Capability Card (/.well-known/agent.json)</span>
            </div>
            <pre className="text-[11px] font-mono text-slate-200 bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-3 overflow-x-auto">
              {JSON.stringify(selected.capabilityCard, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
