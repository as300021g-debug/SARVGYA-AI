import { clearApiUsageTelemetry } from "./usageTracker";
import { recordActivityEvent } from "./activityLog";

export const SAVED_APP_DATA_KEYS = [
  "sarvagya_chat_sessions_v3",
  "sarvagya_active_chat_id_v3",
  "sarvagya_claude_projects_v1",
  "sarvagya_active_project_id_v1",
  "sarvagya_keep_notes_local",
  "sarvagya_personal_memories_local",
  "sarvagya_web_search_history_v1",
  "sarvagya_live_web_research_sessions_v2",
  "sarvagya_tab_usage_v1",
  "sarvagya_notifications_read_v1",
  "sarvagya_quiet_hours_v1",
  "sarvagya_ecosystem_disconnected_v1",
  "sarvagya_disabled_workspace_scopes_v1",
  "sarvagya_privacy_prefs_v1",
  "sarvagya_buyhatke_watchlist_v1",
  "sarvagya_buyhatke_wishlist_v1",
  "sarvagya_stock_watchlist_v1",
  "sarvagya_student_schedule_v1",
  "sarvagya_study_schedule_v1",
  "sarvagya_student_flashcards_v1",
  "sarvagya_student_flashcard_mastery_v1",
  "sarvagya_venture_milestones_v1",
  "sarvagya_dashboard_widgets_v1",
  "sarvagya_plugins_v1",
  "sarvagya_voice_locale_v1",
  "sarvagya_activity_log_v1",
  "SARVAGYA_CALENDAR_STORE",
  "SARVAGYA_TASKS_STORE",
] as const;

export function clearAllSavedAppData(options?: { preserveThemeAndAccessibility?: boolean }): {
  clearedCount: number;
} {
  let clearedCount = 0;
  try {
    for (const key of SAVED_APP_DATA_KEYS) {
      if (localStorage.getItem(key) !== null) {
        localStorage.removeItem(key);
        clearedCount++;
      }
    }
    if (!options?.preserveThemeAndAccessibility) {
      for (const key of ["sarvagya_model_params", "sarvagya_ecosystem_favorites_v1"]) {
        if (localStorage.getItem(key) !== null) {
          localStorage.removeItem(key);
          clearedCount++;
        }
      }
    }
    clearApiUsageTelemetry();
    recordActivityEvent(
      "security",
      "Saved App Data Deleted",
      `Cleared ${clearedCount} persisted workspace storage stores and API usage telemetry.`
    );
  } catch {}

  return { clearedCount };
}
