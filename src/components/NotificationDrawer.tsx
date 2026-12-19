import React, { useState } from "react";
import {
  Bell,
  X,
  CheckCheck,
  RefreshCw,
  AlertTriangle,
  AlertCircle,
  Info,
  CheckCircle2,
  Moon,
  ArrowRight,
} from "lucide-react";
import { ActiveTab, AppNotification } from "../types";

interface NotificationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  quietHours: boolean;
  onToggleQuietHours: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  onNavigateTab: (tab: ActiveTab) => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  isOpen,
  onClose,
  notifications,
  quietHours,
  onToggleQuietHours,
  onMarkRead,
  onMarkAllRead,
  onRefresh,
  isRefreshing,
  onNavigateTab,
}) => {
  const [filter, setFilter] = useState<"all" | "unread" | "workflow" | "system">("all");

  if (!isOpen) return null;

  const filtered = notifications.filter((n) => {
    if (filter === "unread") return !n.read;
    if (filter === "workflow") return n.category === "workflow";
    if (filter === "system") return n.category === "system" || n.category === "security";
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.read).length;

  const severityIcon = (sev: AppNotification["severity"]) => {
    if (sev === "error") return <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />;
    if (sev === "warning") return <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />;
    if (sev === "success") return <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />;
    return <Info className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        aria-label="Notification Center"
        className="w-full max-w-md h-full bg-white dark:bg-slate-950 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-cyan-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Notification Center
            </h2>
            <span className="font-mono tabular-nums text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              {unreadCount} unread
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Refresh notifications"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter & Quiet Hours Controls */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1">
            {(["all", "unread", "workflow", "system"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-2 py-1 rounded-md capitalize font-medium ${
                  filter === f
                    ? "bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleQuietHours}
            className={`px-2 py-1 rounded-md border flex items-center gap-1 ${
              quietHours
                ? "bg-indigo-500/15 border-indigo-500/40 text-indigo-700 dark:text-indigo-300"
                : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400"
            }`}
          >
            <Moon className="w-3 h-3" />
            <span>{quietHours ? "Quiet On" : "Quiet"}</span>
          </button>
        </div>

        {/* Notification Feed */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Bell className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                All clear — no notifications match this view
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pending Action Center approvals, system alerts, and workspace reminders appear here automatically.
              </p>
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                onClick={() => onMarkRead(item.id)}
                className={`p-3.5 rounded-xl border transition cursor-pointer space-y-1.5 ${
                  item.read
                    ? "border-slate-200 dark:border-slate-800/70 bg-slate-50/50 dark:bg-slate-900/30 opacity-75"
                    : "border-cyan-500/40 bg-white dark:bg-slate-900 shadow-xs"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    {severityIcon(item.severity)}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {item.message}
                      </p>
                    </div>
                  </div>
                  {!item.read && (
                    <span className="w-2 h-2 rounded-full bg-cyan-500 shrink-0 mt-1" />
                  )}
                </div>

                <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-mono">
                    {new Date(item.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  {item.targetTab && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onMarkRead(item.id);
                        onNavigateTab(item.targetTab!);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 text-cyan-600 dark:text-cyan-400 font-medium hover:underline"
                    >
                      Open <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={onMarkAllRead}
            disabled={unreadCount === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark all read</span>
          </button>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Live Server Aggregator
          </span>
        </div>
      </aside>
    </div>
  );
};
