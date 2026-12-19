export type PrivacyDomainId =
  | "microphone"
  | "camera"
  | "location"
  | "google_account"
  | "ai_memory"
  | "local_files"
  | "search_history";

export type PrivacyPreferences = Record<PrivacyDomainId, boolean>;

export interface PrivacyDomainSpec {
  id: PrivacyDomainId;
  label: string;
  description: string;
  browserPermissionName?: "microphone" | "camera" | "geolocation";
  defaultEnabled: boolean;
}

export const PRIVACY_DOMAIN_SPECS: PrivacyDomainSpec[] = [
  {
    id: "microphone",
    label: "Microphone & Foreground Voice",
    description: "Allows active-tab SpeechRecognition & live voice duplex capture when initiated by you.",
    browserPermissionName: "microphone",
    defaultEnabled: true,
  },
  {
    id: "camera",
    label: "Camera & Screen Vision",
    description: "Allows webcam/screen frame capture inside Vision Lab, Voice Agent, and Omni Core.",
    browserPermissionName: "camera",
    defaultEnabled: true,
  },
  {
    id: "location",
    label: "Location Services (GPS)",
    description: "Permits browser geolocation lookup for weather, transit, and Maps distance helpers.",
    browserPermissionName: "geolocation",
    defaultEnabled: true,
  },
  {
    id: "google_account",
    label: "Connected Google Account & Workspace",
    description: "Controls whether Workspace OAuth calls (Gmail, Drive, Docs, Sheets, Calendar) are active.",
    defaultEnabled: true,
  },
  {
    id: "ai_memory",
    label: "AI Memory & Knowledge Sync",
    description: "Permits saving approved facts to persistent Memory Vault / Firestore.",
    defaultEnabled: true,
  },
  {
    id: "local_files",
    label: "Local Files & Attachments",
    description: "Allows reading user-selected PDFs, CSVs, images, and code backups in workspaces.",
    defaultEnabled: true,
  },
  {
    id: "search_history",
    label: "Search & Activity History",
    description: "Stores client research history, activity logs, and recent chat titles in browser storage.",
    defaultEnabled: true,
  },
];

export const DEFAULT_PRIVACY_PREFERENCES: PrivacyPreferences = {
  microphone: true,
  camera: true,
  location: true,
  google_account: true,
  ai_memory: true,
  local_files: true,
  search_history: true,
};

export function normalizePrivacyPreferences(raw: unknown): PrivacyPreferences {
  const result: PrivacyPreferences = { ...DEFAULT_PRIVACY_PREFERENCES };
  if (!raw || typeof raw !== "object") return result;
  const obj = raw as Record<string, unknown>;
  for (const spec of PRIVACY_DOMAIN_SPECS) {
    if (typeof obj[spec.id] === "boolean") {
      result[spec.id] = obj[spec.id] as boolean;
    }
  }
  return result;
}

export type PlatformId = "web" | "android" | "ios" | "windows" | "macos";
export type PlatformSupportLevel = "LIVE" | "LOCAL" | "BROWSER_GATED" | "UNAVAILABLE";

export interface PlatformCapabilityRow {
  capability: string;
  description: string;
  support: Record<PlatformId, PlatformSupportLevel>;
}

export const PLATFORM_COLUMNS: Array<{ id: PlatformId; label: string; runtimeNote: string }> = [
  { id: "web", label: "Web Browser", runtimeNote: "Active Runtime" },
  { id: "android", label: "Android", runtimeNote: "Web / PWA" },
  { id: "ios", label: "iOS", runtimeNote: "Web / Safari" },
  { id: "windows", label: "Windows", runtimeNote: "Web / Desktop Browser" },
  { id: "macos", label: "macOS", runtimeNote: "Web / Desktop Browser" },
];

export const PLATFORM_CAPABILITY_MATRIX: PlatformCapabilityRow[] = [
  {
    capability: "Gemini Chat, Search Grounding & URL Context",
    description: "Live server-side @google/genai + Google Search & URL grounding across desktop and mobile browsers.",
    support: {
      web: "LIVE",
      android: "LIVE",
      ios: "LIVE",
      windows: "LIVE",
      macos: "LIVE",
    },
  },
  {
    capability: "Google Account & Workspace OAuth (Gmail/Drive/Docs/Keep)",
    description: "Client OAuth consent + Firestore cloud sync when signed in.",
    support: {
      web: "LIVE",
      android: "LIVE",
      ios: "LIVE",
      windows: "LIVE",
      macos: "LIVE",
    },
  },
  {
    capability: "Foreground Voice Recognition & Wake Phrase ('Hey Sarvagya')",
    description: "Web SpeechRecognition in EN / HI / Hinglish while the browser tab stays open in foreground.",
    support: {
      web: "BROWSER_GATED",
      android: "BROWSER_GATED",
      ios: "BROWSER_GATED",
      windows: "BROWSER_GATED",
      macos: "BROWSER_GATED",
    },
  },
  {
    capability: "Always-On OS Background Wake-Word / Lock-Screen Overlay",
    description: "Requires a native Android/iOS/Desktop daemon; impossible inside a standard browser sandbox.",
    support: {
      web: "UNAVAILABLE",
      android: "UNAVAILABLE",
      ios: "UNAVAILABLE",
      windows: "UNAVAILABLE",
      macos: "UNAVAILABLE",
    },
  },
  {
    capability: "Native OS Window Automation / Apple SiriKit / Shell Execution",
    description: "Local desktop app control, SiriKit, or OS registry hooks are blocked by browser security boundaries.",
    support: {
      web: "UNAVAILABLE",
      android: "UNAVAILABLE",
      ios: "UNAVAILABLE",
      windows: "UNAVAILABLE",
      macos: "UNAVAILABLE",
    },
  },
  {
    capability: "Camera, Microphone & GPS Geolocation",
    description: "Explicit browser permission prompt required before accessing hardware streams or coordinates.",
    support: {
      web: "BROWSER_GATED",
      android: "BROWSER_GATED",
      ios: "BROWSER_GATED",
      windows: "BROWSER_GATED",
      macos: "BROWSER_GATED",
    },
  },
  {
    capability: "Local Smart-Home Simulation & Offline Workspace Cache",
    description: "Browser localStorage + server-side simulated device state (external webhooks dispatch separately).",
    support: {
      web: "LOCAL",
      android: "LOCAL",
      ios: "LOCAL",
      windows: "LOCAL",
      macos: "LOCAL",
    },
  },
];

export function summarizePlatformMatrix(rows: PlatformCapabilityRow[]): {
  totalCapabilities: number;
  liveWebCount: number;
  unavailableNativeCount: number;
} {
  let liveWebCount = 0;
  let unavailableNativeCount = 0;
  for (const row of rows) {
    if (row.support.web === "LIVE") liveWebCount++;
    if (row.support.web === "UNAVAILABLE") unavailableNativeCount++;
  }
  return {
    totalCapabilities: rows.length,
    liveWebCount,
    unavailableNativeCount,
  };
}
