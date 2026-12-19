export interface ClientSessionOverlay {
  userEmail?: string | null;
  userUid?: string | null;
  hasWorkspaceToken?: boolean;
}

export function mergeClientSessionIntoMonitorSnapshot<T extends Record<string, any> | null>(
  snapshot: T,
  session: ClientSessionOverlay
): T {
  if (!snapshot || typeof snapshot !== "object") {
    return snapshot;
  }

  const isFirebaseSignedIn = Boolean(session.userEmail || session.userUid);
  const hasWorkspaceToken = Boolean(session.hasWorkspaceToken);

  const patchRecord = (rec: any) => {
    if (!rec || typeof rec !== "object") return rec;
    if (rec.id === "google_firebase_auth" && isFirebaseSignedIn) {
      return {
        ...rec,
        state: "CONNECTED",
        verifiedLive: true,
        configured: true,
        authState: "AUTHENTICATED",
        freshness: "LIVE_SESSION_ACTIVE",
        missingCredentials: [],
        detail: `Signed in via Firebase Google Authentication (${session.userEmail || session.userUid}).`,
      };
    }
    if (rec.id === "google_workspace_oauth" && hasWorkspaceToken) {
      return {
        ...rec,
        state: "CONNECTED",
        verifiedLive: true,
        configured: true,
        authState: "AUTHENTICATED",
        freshness: "LIVE_SESSION_ACTIVE",
        missingCredentials: [],
        detail: "Google Workspace OAuth access token active in current browser session.",
      };
    }
    const workspaceSubServiceLabels: Record<string, string> = {
      google_drive_api: "Google Drive API v3",
      google_gmail_api: "Gmail API v1",
      google_calendar_api: "Google Calendar API v3",
      google_sheets_api: "Google Sheets API v4",
    };
    if (workspaceSubServiceLabels[rec.id] && hasWorkspaceToken) {
      return {
        ...rec,
        state: "CONNECTED",
        verifiedLive: true,
        configured: true,
        authState: "AUTHENTICATED",
        freshness: "LIVE_SESSION_ACTIVE",
        missingCredentials: [],
        detail: `${workspaceSubServiceLabels[rec.id]} authorized via active browser Workspace OAuth token.`,
      };
    }
    return rec;
  };

  const sections = snapshot.sections || {};
  const nextSections = {
    applicationInfrastructure: Array.isArray(sections.applicationInfrastructure)
      ? sections.applicationInfrastructure.map(patchRecord)
      : [],
    googleInfrastructure: Array.isArray(sections.googleInfrastructure)
      ? sections.googleInfrastructure.map(patchRecord)
      : [],
    aiProviders: Array.isArray(sections.aiProviders)
      ? sections.aiProviders.map(patchRecord)
      : [],
    worldDataProviders: Array.isArray(sections.worldDataProviders)
      ? sections.worldDataProviders.map(patchRecord)
      : [],
  };

  const allRecords = [
    ...nextSections.applicationInfrastructure,
    ...nextSections.googleInfrastructure,
    ...nextSections.aiProviders,
    ...nextSections.worldDataProviders,
  ];

  const connectedVerified = allRecords.filter((r) => r.state === "CONNECTED" && r.verifiedLive).length;
  const configurationRequired = allRecords.filter((r) => r.state === "CONFIGURATION_REQUIRED").length;
  const placeholderValue = allRecords.filter((r) => r.state === "PLACEHOLDER_VALUE").length;
  const invalidConfiguration = allRecords.filter((r) => r.state === "INVALID_CONFIGURATION").length;
  const authenticationFailed = allRecords.filter((r) => r.state === "AUTHENTICATION_FAILED").length;
  const rateLimited = allRecords.filter((r) => r.state === "RATE_LIMITED").length;
  const offlineOrError = allRecords.filter(
    (r) => r.state === "PROVIDER_OFFLINE" || r.state === "CONNECTION_ERROR"
  ).length;
  const staleData = allRecords.filter((r) => r.state === "STALE_DATA").length;
  const unavailable = allRecords.filter((r) => r.state === "UNAVAILABLE").length;

  return {
    ...snapshot,
    sections: nextSections,
    summary: {
      ...(snapshot.summary || {}),
      total: allRecords.length,
      connectedVerified,
      configurationRequired,
      placeholderValue,
      invalidConfiguration,
      authenticationFailed,
      rateLimited,
      offlineOrError,
      staleData,
      unavailable,
      overallState: connectedVerified > 0 ? "CONNECTED" : snapshot.summary?.overallState || "UNAVAILABLE",
    },
  } as T;
}
