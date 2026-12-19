export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";
export type AccentColorId = "cyan" | "indigo" | "emerald" | "amber" | "rose";
export type VoiceLocaleId = "en-US" | "hi-IN" | "en-IN";

export interface AccentPreset {
  id: AccentColorId;
  label: string;
  hex: string;
  softHex: string;
  ringHex: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    id: "cyan",
    label: "Cyan",
    hex: "#06b6d4",
    softHex: "rgba(6, 182, 212, 0.16)",
    ringHex: "rgba(6, 182, 212, 0.45)",
  },
  {
    id: "indigo",
    label: "Indigo",
    hex: "#6366f1",
    softHex: "rgba(99, 102, 241, 0.16)",
    ringHex: "rgba(99, 102, 241, 0.45)",
  },
  {
    id: "emerald",
    label: "Emerald",
    hex: "#10b981",
    softHex: "rgba(16, 185, 129, 0.16)",
    ringHex: "rgba(16, 185, 129, 0.45)",
  },
  {
    id: "amber",
    label: "Amber",
    hex: "#f59e0b",
    softHex: "rgba(245, 158, 11, 0.16)",
    ringHex: "rgba(245, 158, 11, 0.45)",
  },
  {
    id: "rose",
    label: "Rose",
    hex: "#f43f5e",
    softHex: "rgba(244, 63, 94, 0.16)",
    ringHex: "rgba(244, 63, 94, 0.45)",
  },
];

export const VOICE_LOCALE_OPTIONS: Array<{
  id: VoiceLocaleId;
  shortLabel: string;
  label: string;
}> = [
  { id: "en-US", shortLabel: "EN", label: "English (US)" },
  { id: "hi-IN", shortLabel: "HI", label: "Hindi (hi-IN)" },
  { id: "en-IN", shortLabel: "Hinglish", label: "English / Hinglish (en-IN)" },
];

export function normalizeThemePreference(raw: unknown): ThemePreference {
  if (raw === "light" || raw === "dark" || raw === "system") return raw;
  return "dark";
}

export function resolveEffectiveTheme(
  pref: ThemePreference,
  systemPrefersDark: boolean
): ResolvedTheme {
  if (pref === "system") {
    return systemPrefersDark ? "dark" : "light";
  }
  return pref;
}

export function normalizeAccentColor(raw: unknown): AccentColorId {
  if (
    raw === "cyan" ||
    raw === "indigo" ||
    raw === "emerald" ||
    raw === "amber" ||
    raw === "rose"
  ) {
    return raw;
  }
  return "cyan";
}

export function normalizeVoiceLocale(raw: unknown): VoiceLocaleId {
  if (raw === "en-US" || raw === "hi-IN" || raw === "en-IN") return raw;
  return "en-US";
}

export function formatNavbarDateTime(
  date: Date = new Date(),
  locale?: string
): string {
  try {
    const dayDate = new Intl.DateTimeFormat(locale, {
      weekday: "short",
      day: "2-digit",
      month: "short",
    }).format(date);
    const time = new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
    return `${dayDate} • ${time}`;
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " • ");
  }
}

export type SensitiveAssistantActionKind =
  | "smart_lock"
  | "security_mode"
  | "webhook_dispatch"
  | "routine_security"
  | "device_control";

export interface AssistantActionPreview {
  kind: SensitiveAssistantActionKind;
  title: string;
  target: string;
  actionSummary: string;
  parameters: Array<{ label: string; value: string }>;
  scopeLabel: "LOCAL / SIMULATED STATE" | "EXTERNAL WEBHOOK DISPATCH";
}

export function requiresConfirmationPreview(kind: SensitiveAssistantActionKind): boolean {
  return (
    kind === "smart_lock" ||
    kind === "security_mode" ||
    kind === "webhook_dispatch" ||
    kind === "routine_security"
  );
}
