export interface ClientActivityLogEntry {
  id: string;
  category: "auth" | "search" | "workspace" | "security" | "ecosystem" | "analytics";
  action: string;
  detail: string;
  timestamp: string;
}

const ACTIVITY_LOG_KEY = "sarvagya_activity_log_v1";
const MAX_ACTIVITY = 80;

export function getClientActivityLogs(): ClientActivityLogEntry[] {
  try {
    const raw = localStorage.getItem(ACTIVITY_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordActivityEvent(
  category: ClientActivityLogEntry["category"],
  action: string,
  detail: string
): void {
  const entry: ClientActivityLogEntry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    category,
    action,
    detail: String(detail || "").slice(0, 280),
    timestamp: new Date().toISOString(),
  };

  try {
    const existing = getClientActivityLogs();
    localStorage.setItem(ACTIVITY_LOG_KEY, JSON.stringify([entry, ...existing].slice(0, MAX_ACTIVITY)));
    window.dispatchEvent(new CustomEvent("sarvagya:activity-updated"));
  } catch {}
}

export function clearClientActivityLogs(): void {
  try {
    localStorage.removeItem(ACTIVITY_LOG_KEY);
    window.dispatchEvent(new CustomEvent("sarvagya:activity-updated"));
  } catch {}
}
