import React, { useState } from "react";
import {
  ShoppingBag,
  Train,
  Calendar,
  Mail,
  Briefcase,
  Search,
  GraduationCap,
  Code2,
  Globe,
  ShieldAlert,
  Play,
} from "lucide-react";
import { ActionCenterSnapshot } from "./types";
import { authFetch } from "../../lib/authFetch";

interface Props {
  mode: "workbenches" | "computer-use";
  snapshot: ActionCenterSnapshot;
  onSubmitCommand: (command: string) => Promise<void>;
}

const DOMAIN_WORKBENCHES = [
  {
    id: "shopping",
    name: "Shopping Workbench",
    icon: <ShoppingBag className="w-4 h-4 text-cyan-400" />,
    description: "Product discovery, spec comparison, and L3-gated order prep.",
    defaultPrompt: "Compare wireless noise-canceling headphones under ₹15,000 and prepare an order",
  },
  {
    id: "travel",
    name: "Travel Workbench",
    icon: <Train className="w-4 h-4 text-emerald-400" />,
    description: "Train & flight lookups, hotel filters, and full itinerary building.",
    defaultPrompt: "Plan my trip from Agra to Delhi, find a suitable train, book a hotel and organize my journey",
  },
  {
    id: "booking_scheduling",
    name: "Booking & Scheduling",
    icon: <Calendar className="w-4 h-4 text-amber-400" />,
    description: "Calendar conflict checks, schedule events, and guarded bookings.",
    defaultPrompt: "Check calendar conflicts for tomorrow and schedule a 9 AM strategy session",
  },
  {
    id: "communication",
    name: "Communication Workbench",
    icon: <Mail className="w-4 h-4 text-sky-400" />,
    description: "Draft structured emails & team updates cleanly before approval.",
    defaultPrompt: "Draft a concise Q4 launch update email to the engineering team",
  },
  {
    id: "business",
    name: "Business Operations",
    icon: <Briefcase className="w-4 h-4 text-purple-400" />,
    description: "Executive reporting, checklists, and meeting action trackers.",
    defaultPrompt: "Create an executive operations checklist for weekly deployment sign-off",
  },
  {
    id: "research",
    name: "Research Workbench",
    icon: <Search className="w-4 h-4 text-teal-400" />,
    description: "Grounded multi-source research synthesis and fact comparison.",
    defaultPrompt: "Research Model Context Protocol (MCP) Streamable HTTP security patterns in 2026",
  },
  {
    id: "student",
    name: "Student Study Hub",
    icon: <GraduationCap className="w-4 h-4 text-indigo-400" />,
    description: "Study schedules, revision plans, and topic mastery breakdowns.",
    defaultPrompt: "Build a 5-day thermodynamics & electromagnetism study plan with calendar blocks",
  },
  {
    id: "developer",
    name: "Developer Workbench",
    icon: <Code2 className="w-4 h-4 text-rose-400" />,
    description: "API design, TypeScript architecture, and automated verification specs.",
    defaultPrompt: "Design an idempotent webhook processor in TypeScript with SHA-256 verification",
  },
];

export const WorkbenchesComputerUseView: React.FC<Props> = ({
  mode,
  snapshot,
  onSubmitCommand,
}) => {
  const [activeBench, setActiveBench] = useState(DOMAIN_WORKBENCHES[0]);
  const [benchPrompt, setBenchPrompt] = useState(DOMAIN_WORKBENCHES[0].defaultPrompt);
  const [runningBench, setRunningBench] = useState(false);

  // Computer Use Safe Inspector state
  const [targetUrl, setTargetUrl] = useState("https://example.com");
  const [inspecting, setInspecting] = useState(false);
  const [inspectReport, setInspectReport] = useState<any>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  if (mode === "computer-use") {
    const handleInspect = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!targetUrl.trim()) return;
      setInspecting(true);
      setInspectError(null);
      setInspectReport(null);
      try {
        const res = await authFetch("/api/action-center/computer-use/inspect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: targetUrl.trim() }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setInspectError(data.error || "URL inspection failed");
        } else {
          setInspectReport(data.report);
        }
      } catch (err: any) {
        setInspectError(err?.message || "Network error");
      } finally {
        setInspecting(false);
      }
    };

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Computer Use & Browser Safety Center</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            SSRF-guarded public webpage DOM & structure inspector. Explicitly stops on CAPTCHA or password login forms and wraps untrusted text in injection-safe delimiters.
          </p>
        </div>

        <form onSubmit={handleInspect} className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-2 shadow-sm dark:shadow-none">
          <input
            type="url"
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
            placeholder="https://example.com"
            className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={inspecting || !targetUrl.trim()}
            className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{inspecting ? "Inspecting..." : "Inspect Public Page"}</span>
          </button>
        </form>

        {inspectError && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{inspectError}</span>
          </div>
        )}

        {inspectReport && (
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{inspectReport.title}</div>
                <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400">{inspectReport.url}</div>
              </div>
              <span
                className={`px-2.5 py-1 rounded border text-xs font-semibold ${
                  inspectReport.captchaOrLoginDetected
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                    : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                }`}
              >
                {inspectReport.captchaOrLoginDetected ? "HUMAN HANDOFF REQUIRED" : "PUBLIC PAGE SAFE"}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-600 dark:text-slate-400">Headings</div>
                <div className="text-base font-bold text-slate-900 dark:text-slate-100">{inspectReport.headings?.length || 0}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-600 dark:text-slate-400">Links</div>
                <div className="text-base font-bold text-slate-900 dark:text-slate-100">{inspectReport.linksCount}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-600 dark:text-slate-400">Forms</div>
                <div className="text-base font-bold text-slate-900 dark:text-slate-100">{inspectReport.formsCount}</div>
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-300">Planned Safe Actions</div>
              <ul className="text-xs text-slate-600 dark:text-slate-400 list-disc list-inside space-y-0.5">
                {(inspectReport.suggestedActions || []).map((act: string, i: number) => (
                  <li key={i}>{act}</li>
                ))}
              </ul>
            </div>

            <pre className="text-[11px] font-mono text-slate-200 bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-3 overflow-x-auto max-h-56">
              {inspectReport.sanitizedPreview}
            </pre>
          </div>
        )}
      </div>
    );
  }

  // Domain Workbenches
  const handleRunBench = async () => {
    if (!benchPrompt.trim()) return;
    setRunningBench(true);
    try {
      await onSubmitCommand(benchPrompt.trim());
    } finally {
      setRunningBench(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Specialized Agent Workbenches</h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Launch domain-specific multi-agent pipelines and inspect persisted Action Center schedule events & staged drafts.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {DOMAIN_WORKBENCHES.map((wb) => (
          <button
            key={wb.id}
            type="button"
            onClick={() => {
              setActiveBench(wb);
              setBenchPrompt(wb.defaultPrompt);
            }}
            className={`text-left p-3 rounded-xl border transition space-y-1 ${
              activeBench.id === wb.id
                ? "bg-cyan-50 dark:bg-cyan-950/25 border-cyan-500/50"
                : "bg-white dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <div className="flex items-center gap-2">
              {wb.icon}
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{wb.name}</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">{wb.description}</p>
          </button>
        ))}
      </div>

      {/* Workbench Runner */}
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          {activeBench.icon}
          <span>{activeBench.name}</span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={benchPrompt}
            onChange={(e) => setBenchPrompt(e.target.value)}
            className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            disabled={runningBench || !benchPrompt.trim()}
            onClick={handleRunBench}
            className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{runningBench ? "Running..." : "Execute in Action Center"}</span>
          </button>
        </div>
      </div>

      {/* Persisted Schedule Events & Staged Drafts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-sm dark:shadow-none">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Action Center Calendar ({snapshot.calendarEvents.length})
          </h3>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {snapshot.calendarEvents.map((ev) => (
              <div key={ev.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-0.5">
                <div className="font-semibold text-slate-900 dark:text-slate-100">{ev.title}</div>
                <div className="text-slate-600 dark:text-slate-400 font-mono text-[11px] tabular-nums">
                  {ev.date} · {ev.startTime} – {ev.endTime} {ev.location ? `· ${ev.location}` : ""}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="p-4 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-sm dark:shadow-none">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Prepared Drafts & Orders ({snapshot.drafts.length})
          </h3>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {snapshot.drafts.map((d) => (
              <div key={d.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{d.subjectOrTitle}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-cyan-700 dark:text-cyan-300">
                    {d.status}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">{d.toOrProvider}</div>
              </div>
            ))}
            {snapshot.drafts.length === 0 && (
              <div className="text-xs text-slate-500 py-4 text-center">No drafts or orders staged yet.</div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
