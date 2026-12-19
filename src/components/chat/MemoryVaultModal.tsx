import React, { useState } from "react";
import { Brain, Plus, Trash2, Check, X, Sparkles } from "lucide-react";
import { useFirebase } from "../../lib/FirebaseContext";

interface MemoryVaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  lastModelReply?: string;
}

export const MemoryVaultModal: React.FC<MemoryVaultModalProps> = ({
  isOpen,
  onClose,
  lastModelReply,
}) => {
  const { memories, savePersonalMemory, deletePersonalMemory } = useFirebase();
  const [newFact, setNewFact] = useState("");
  const [category, setCategory] = useState<"preference" | "fact" | "goal" | "skill">("fact");

  if (!isOpen) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFact.trim()) return;
    await savePersonalMemory({ fact: newFact.trim(), category, approved: true });
    setNewFact("");
  };

  const handleExtractFromReply = async () => {
    if (!lastModelReply?.trim()) return;
    const summary = lastModelReply
      .replace(/```[\s\S]*?```/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 240);
    if (summary) {
      await savePersonalMemory({ fact: summary, category: "fact", approved: true });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 dark:bg-slate-950/75 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Persistent Memory Vault"
        className="w-full max-w-xl max-h-[82vh] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/70">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30">
              <Brain className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Persistent Memory Vault</h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Approved facts &amp; preferences stored for long-term personalization
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Memory Vault"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-slate-50/70 dark:bg-slate-900/30">
          <form onSubmit={handleAdd} className="flex flex-wrap sm:flex-nowrap gap-2">
            <select
              aria-label="Memory category"
              value={category}
              onChange={(e) => setCategory(e.target.value as any)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              <option value="fact">Fact</option>
              <option value="preference">Preference</option>
              <option value="goal">Goal</option>
              <option value="skill">Skill</option>
            </select>
            <input
              type="text"
              value={newFact}
              onChange={(e) => setNewFact(e.target.value)}
              placeholder="Remember that I prefer TypeScript strict mode..."
              className="flex-1 min-w-[180px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
            />
            <button
              type="submit"
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
          </form>

          {lastModelReply?.trim() && (
            <button
              type="button"
              onClick={handleExtractFromReply}
              className="flex items-center gap-1.5 text-[11px] font-medium text-cyan-600 dark:text-cyan-400 hover:text-cyan-500 dark:hover:text-cyan-300 transition"
            >
              <Sparkles className="w-3 h-3" />
              <span>Save takeaway from last AI response</span>
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {memories.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500">
              No saved memories yet. Add a preference, goal, or technical constraint above.
            </div>
          ) : (
            memories.map((m) => (
              <div
                key={m.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] font-mono uppercase text-cyan-600 dark:text-cyan-400">
                      {m.category}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {m.approved ? "Active in context" : "Paused"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">{m.fact}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={m.approved ? `Pause memory ${m.fact.slice(0, 30)}` : `Approve memory ${m.fact.slice(0, 30)}`}
                    onClick={() =>
                      savePersonalMemory({
                        id: m.id,
                        category: m.category,
                        fact: m.fact,
                        approved: !m.approved,
                      })
                    }
                    title={m.approved ? "Pause memory" : "Approve memory"}
                    className={`p-1.5 rounded-lg border transition ${
                      m.approved
                        ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                        : "bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete memory ${m.fact.slice(0, 30)}`}
                    onClick={() => deletePersonalMemory(m.id)}
                    title="Delete memory"
                    className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
