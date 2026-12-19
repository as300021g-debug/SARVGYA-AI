import type { GoogleEcosystemService } from "../data/googleEcosystemRegistry";

export type EcosystemConnectionState =
  | "connected"
  | "not_connected"
  | "authentication_required"
  | "api_key_required"
  | "additional_permission_required"
  | "billing_or_quota_required"
  | "not_supported"
  | "temporarily_unavailable";

export const ALL_CONNECTION_STATES: EcosystemConnectionState[] = [
  "connected",
  "not_connected",
  "authentication_required",
  "api_key_required",
  "additional_permission_required",
  "billing_or_quota_required",
  "not_supported",
  "temporarily_unavailable",
];

export const CONNECTION_STATE_META: Record<
  EcosystemConnectionState,
  {
    label: string;
    badgeClass: string;
    shortDesc: string;
  }
> = {
  connected: {
    label: "Connected",
    badgeClass: "text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/30",
    shortDesc: "Service is authorized and operational in this session.",
  },
  not_connected: {
    label: "Not connected",
    badgeClass: "text-slate-600 dark:text-slate-300 bg-slate-500/10 border-slate-500/30",
    shortDesc: "Disconnected manually by user or waiting for initial setup.",
  },
  authentication_required: {
    label: "Authentication required",
    badgeClass: "text-cyan-700 dark:text-cyan-300 bg-cyan-500/10 border-cyan-500/30",
    shortDesc: "Requires Google OAuth 2.0 user sign-in with your account.",
  },
  api_key_required: {
    label: "API key required",
    badgeClass: "text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/30",
    shortDesc: "Requires a valid Cloud or Provider API key in environment configuration.",
  },
  additional_permission_required: {
    label: "Additional permission required",
    badgeClass: "text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 border-indigo-500/30",
    shortDesc: "Signed in, but scoped Workspace permission was disabled or needs re-consent.",
  },
  billing_or_quota_required: {
    label: "Billing or quota setup required",
    badgeClass: "text-orange-700 dark:text-orange-300 bg-orange-500/10 border-orange-500/30",
    shortDesc: "External API requires an active Google Cloud billing account or quota tier.",
  },
  not_supported: {
    label: "Not supported",
    badgeClass: "text-rose-700 dark:text-rose-400 bg-rose-500/10 border-rose-500/30",
    shortDesc: "Official website portal only or discontinued without a public integration API.",
  },
  temporarily_unavailable: {
    label: "Temporarily unavailable",
    badgeClass: "text-yellow-700 dark:text-yellow-300 bg-yellow-500/10 border-yellow-500/30",
    shortDesc: "Limited public API quota or live endpoint is temporarily throttled/offline.",
  },
};

export interface ConnectionResolutionContext {
  hasOAuthToken: boolean;
  hasFirebaseUser: boolean;
  hasMapsKey: boolean;
  disconnectedServiceIds: string[];
  unavailableServiceIds?: string[];
  disabledWorkspaceModules?: Record<string, boolean>;
}

const WORKSPACE_SERVICE_KEY_MAP: Record<string, string> = {
  gmail: "gmail",
  "google-drive": "drive",
  "google-docs": "docs",
  "google-sheets": "sheets",
  "google-slides": "slides",
  "google-calendar": "calendar",
  "google-tasks": "tasks",
  "google-chat": "chat",
  "google-forms": "forms",
  "google-meet": "meet",
  "google-contacts": "contacts",
  "google-classroom": "classroom",
};

export function resolveEcosystemConnectionState(
  service: GoogleEcosystemService,
  ctx: ConnectionResolutionContext
): {
  state: EcosystemConnectionState;
  reason: string;
  configSteps: string[];
} {
  if (ctx.unavailableServiceIds?.includes(service.id)) {
    return {
      state: "temporarily_unavailable",
      reason: "Live health check detected a temporary timeout or quota restriction.",
      configSteps: [
        "Click Re-Test Connection below to re-probe the endpoint.",
        "Open Official Website directly if external quotas are congested.",
      ],
    };
  }

  if (ctx.disconnectedServiceIds.includes(service.id)) {
    return {
      state: "not_connected",
      reason: "Disconnected locally in your SARVAGYA integration preferences.",
      configSteps: [
        "Click Reconnect Service in the controls below to re-enable access.",
        "Sign in with Google OAuth if the service requires user credentials.",
      ],
    };
  }

  const wsKey = WORKSPACE_SERVICE_KEY_MAP[service.id];
  if (wsKey && ctx.disabledWorkspaceModules?.[wsKey]) {
    return {
      state: "additional_permission_required",
      reason: `Scope permission for ${service.name} was paused in Security & Privacy controls.`,
      configSteps: [
        "Re-enable this service scope in Security & Privacy Center or click Reconnect.",
        "Re-authorize via Google OAuth consent if you previously revoked access.",
      ],
    };
  }

  if (service.id === "google-maps") {
    if (ctx.hasMapsKey) {
      return {
        state: "connected",
        reason: "VITE_GOOGLE_MAPS_API_KEY detected and server Gemini Maps Grounding active.",
        configSteps: ["Open Maps Explorer to use live tiles, places, and directions."],
      };
    }
    return {
      state: "billing_or_quota_required",
      reason: "Vector Maps JS tiles require VITE_GOOGLE_MAPS_API_KEY with Cloud Billing; geocoding, grounding, and road routing work without it.",
      configSteps: [
        "Use built-in Directions & Geodetic Radar immediately without billing.",
        "Optionally add VITE_GOOGLE_MAPS_API_KEY (Cloud billing enabled) for interactive vector map tiles.",
      ],
    };
  }

  if (service.integrationStatus === "discontinued" || service.integrationStatus === "official_website_only") {
    return {
      state: "not_supported",
      reason:
        service.honestLimitation ||
        (service.successorName
          ? `Discontinued service (${service.yearsActive || "archive"}). Use successor: ${service.successorName}.`
          : "No public third-party integration API is provided by Google LLC; use the official website portal."),
      configSteps: [
        "Click Official Website to open the verified portal in a new tab.",
        service.successorName ? `Migrate workflows to ${service.successorName}.` : "Ask Gemini for setup guidance or public alternatives.",
      ],
    };
  }

  if (service.integrationStatus === "limited_api") {
    return {
      state: "temporarily_unavailable",
      reason: service.honestLimitation || "Public API offers partial or rate-limited access without enterprise credentials.",
      configSteps: [
        "Launch available actions directly inside the integrated module.",
        service.apiDocsUrl ? "Review official API Docs for enterprise quotas." : "Open Official Portal for full features.",
      ],
    };
  }

  if (service.integrationStatus === "api_setup_required") {
    if (service.billingRequired) {
      return {
        state: "billing_or_quota_required",
        reason: service.honestLimitation || `Requires ${service.authRequirement} with an active Google Cloud billing project.`,
        configSteps: [
          "Create or select a Google Cloud project with Billing enabled.",
          `Configure ${service.authRequirement} credentials on the server environment.`,
          "Review API Docs for required IAM roles and quotas.",
        ],
      };
    }
    return {
      state: "api_key_required",
      reason: service.honestLimitation || `Requires ${service.authRequirement} configuration before direct API calls can execute.`,
      configSteps: [
        `Generate credentials for ${service.authRequirement} in Google Cloud Console.`,
        "Configure the environment variable on the server (never in browser storage).",
      ],
    };
  }

  if (service.integrationStatus === "oauth_required") {
    if (ctx.hasOAuthToken) {
      return {
        state: "connected",
        reason: "Google OAuth 2.0 access token is active in memory for this session.",
        configSteps: ["Open Integrated Workspace Hub or disconnect individually in Security Controls."],
      };
    }
    if (ctx.hasFirebaseUser) {
      return {
        state: "additional_permission_required",
        reason: "Signed into Firebase Auth, but an active Google Workspace OAuth access token is needed after reload.",
        configSteps: [
          "Click Connect via Google OAuth to grant short-lived in-memory Workspace token.",
        ],
      };
    }
    return {
      state: "authentication_required",
      reason: "Connect your Google account via OAuth 2.0 consent to read or modify user data.",
      configSteps: [
        "Click Connect via Google OAuth to open the consent popup.",
        "Approve the scopes listed below and manage them anytime in Security & Privacy.",
      ],
    };
  }

  // Connected natively
  return {
    state: "connected",
    reason: `Ready natively via SARVAGYA (${service.authRequirement}).`,
    configSteps: ["Launch the integrated workspace or open Official Website directly."],
  };
}

export interface ParsedScopeGroup {
  serviceId: string;
  serviceName: string;
  scopes: Array<{
    scope: string;
    shortName: string;
    accessLevel: "Read" | "Write / Manage";
  }>;
}

export function parseWorkspaceScopesByService(scopes: string[]): ParsedScopeGroup[] {
  const groups = new Map<string, ParsedScopeGroup>();

  const identifyGroup = (scope: string): { id: string; name: string } => {
    const lower = scope.toLowerCase();
    if (lower.includes("drive")) return { id: "drive", name: "Google Drive & Picker" };
    if (lower.includes("spreadsheets")) return { id: "sheets", name: "Google Sheets" };
    if (lower.includes("gmail") || lower.includes("mail.google.com")) return { id: "gmail", name: "Gmail" };
    if (lower.includes("calendar")) return { id: "calendar", name: "Google Calendar" };
    if (lower.includes("documents")) return { id: "docs", name: "Google Docs" };
    if (lower.includes("presentations")) return { id: "slides", name: "Google Slides" };
    if (lower.includes("tasks")) return { id: "tasks", name: "Google Tasks" };
    if (lower.includes("chat")) return { id: "chat", name: "Google Chat" };
    if (lower.includes("forms")) return { id: "forms", name: "Google Forms" };
    if (lower.includes("meetings")) return { id: "meet", name: "Google Meet" };
    if (lower.includes("contacts")) return { id: "contacts", name: "Google Contacts" };
    if (lower.includes("classroom")) return { id: "classroom", name: "Google Classroom" };
    return { id: "other", name: "Other Google Scopes" };
  };

  for (const scope of scopes) {
    const groupInfo = identifyGroup(scope);
    const shortName = scope.replace(/^https:\/\/www\.googleapis\.com\/auth\//, "").replace(/^https:\/\//, "");
    const isReadonly = /readonly/i.test(scope);
    const entry = {
      scope,
      shortName,
      accessLevel: (isReadonly ? "Read" : "Write / Manage") as "Read" | "Write / Manage",
    };

    const existing = groups.get(groupInfo.id);
    if (existing) {
      existing.scopes.push(entry);
    } else {
      groups.set(groupInfo.id, {
        serviceId: groupInfo.id,
        serviceName: groupInfo.name,
        scopes: [entry],
      });
    }
  }

  return Array.from(groups.values());
}
