import React, { useState } from "react";
import { FolderKanban, Plus, Trash2, Upload, FileText, X, Check } from "lucide-react";
import { ClaudeProject, ProjectAttachmentDoc } from "../../lib/omniverseUtils";

interface ProjectsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  projects: ClaudeProject[];
  activeProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  onCreateProject: (project: ClaudeProject) => void;
  onUpdateProject: (project: ClaudeProject) => void;
  onDeleteProject: (id: string) => void;
}

export const ProjectsDrawer: React.FC<ProjectsDrawerProps> = ({
  isOpen,
  onClose,
  projects,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
}) => {
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newInstruction, setNewInstruction] = useState("");
  const [editingId, setEditingId] = useState<string | null>(activeProjectId);

  if (!isOpen) return null;

  const inspectedProject =
    projects.find((p) => p.id === (editingId || activeProjectId)) || projects[0] || null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created: ClaudeProject = {
      id: `proj-${Date.now()}`,
      name: newName.trim(),
      description: newDesc.trim() || "Dedicated workspace knowledge base",
      systemInstruction: newInstruction.trim(),
      documents: [],
      updatedAt: new Date().toISOString(),
    };
    onCreateProject(created);
    onSelectProject(created.id);
    setEditingId(created.id);
    setNewName("");
    setNewDesc("");
    setNewInstruction("");
  };

  const handleUploadDoc = (proj: ClaudeProject, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || "").slice(0, 12000);
      const doc: ProjectAttachmentDoc = {
        id: `doc-${Date.now()}`,
        name: file.name,
        content,
      };
      onUpdateProject({
        ...proj,
        documents: [...proj.documents, doc],
        updatedAt: new Date().toISOString(),
      });
    };
    reader.readAsText(file);
    e.target.value = "";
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
        aria-label="Claude Projects and Knowledge Base"
        className="w-full max-w-3xl max-h-[85vh] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/70">
          <div className="flex items-center gap-2.5">
            <span className="p-1.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
              <FolderKanban className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Claude Projects &amp; Knowledge Base</h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Attach persistent instructions &amp; reference files injected automatically into every prompt
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Projects Drawer"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* Left: Project list & create */}
          <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 p-4 overflow-y-auto space-y-4">
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => onSelectProject(null)}
                className={`w-full text-left px-3 py-2 rounded-xl border text-xs font-medium transition ${
                  activeProjectId === null
                    ? "bg-cyan-50 dark:bg-cyan-500/15 border-cyan-300 dark:border-cyan-500/40 text-cyan-800 dark:text-cyan-200"
                    : "bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                No Active Project (Global Context)
              </button>
              {projects.map((p) => {
                const isActive = activeProjectId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition ${
                      isActive
                        ? "bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-200"
                        : "bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(p.id);
                        onSelectProject(p.id);
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                        {isActive && <Check className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />}
                        <span className="truncate">{p.name}</span>
                      </div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {p.documents.length} file(s)
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(p.id)}
                      aria-label={`Delete project ${p.name}`}
                      className="p-1 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition"
                      title={`Delete project ${p.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleCreate} className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                New Project
              </span>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Project name (e.g. Payments Architecture)"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
              />
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Short description"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
              />
              <textarea
                rows={3}
                value={newInstruction}
                onChange={(e) => setNewInstruction(e.target.value)}
                placeholder="Project system instructions..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create &amp; Activate Project</span>
              </button>
            </form>
          </div>

          {/* Right: Active project editor & knowledge documents */}
          <div className="md:col-span-7 p-4 overflow-y-auto space-y-4">
            {inspectedProject ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{inspectedProject.name}</h3>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">{inspectedProject.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectProject(inspectedProject.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border transition ${
                      activeProjectId === inspectedProject.id
                        ? "bg-emerald-50 dark:bg-emerald-500/20 border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                        : "bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-amber-500/50"
                    }`}
                  >
                    {activeProjectId === inspectedProject.id ? "Active" : "Set Active"}
                  </button>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Custom Project System Instructions
                  </label>
                  <textarea
                    rows={4}
                    value={inspectedProject.systemInstruction}
                    onChange={(e) =>
                      onUpdateProject({
                        ...inspectedProject,
                        systemInstruction: e.target.value,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                    placeholder="Define coding standards, tone, constraints, or schema conventions..."
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Knowledge Base Files ({inspectedProject.documents.length})
                    </span>
                    <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer transition">
                      <Upload className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Upload Text / Code File</span>
                      <input
                        type="file"
                        accept=".txt,.md,.json,.ts,.tsx,.js,.py,.csv,.yaml,.yml"
                        onChange={(e) => handleUploadDoc(inspectedProject, e)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {inspectedProject.documents.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-800 text-center text-xs text-slate-500">
                      Upload specification markdown, code, or CSV notes to pin them to every conversation in this project.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {inspectedProject.documents.map((doc) => (
                        <div
                          key={doc.id}
                          className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                              <FileText className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              <span className="truncate">{doc.name}</span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 mt-0.5">
                              {doc.content.slice(0, 140)}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove document ${doc.name}`}
                            onClick={() =>
                              onUpdateProject({
                                ...inspectedProject,
                                documents: inspectedProject.documents.filter((d) => d.id !== doc.id),
                                updatedAt: new Date().toISOString(),
                              })
                            }
                            className="p-1 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Create a project on the left to pin persistent instructions and knowledge files.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
