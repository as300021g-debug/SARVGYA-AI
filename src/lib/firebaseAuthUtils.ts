import { parseWorkspaceScopesByService } from "./ecosystemStatus.ts";

export interface ClassifiedAuthError {
  code: string | null;
  isUserCancelled: boolean;
  shouldLogError: boolean;
  userMessage: string | null;
}

export function extractFirebaseAuthCode(error: unknown): string | null {
  if (!error || typeof error !== "object") {
    if (typeof error === "string") {
      const m = error.match(/auth\/[a-z0-9-]+/i);
      return m ? m[0].toLowerCase() : null;
    }
    return null;
  }
  const errObj = error as { code?: unknown; message?: unknown };
  if (typeof errObj.code === "string" && errObj.code.trim()) {
    return errObj.code.trim().toLowerCase();
  }
  if (typeof errObj.message === "string") {
    const m = errObj.message.match(/auth\/[a-z0-9-]+/i);
    if (m) return m[0].toLowerCase();
  }
  return null;
}

export function classifyFirebaseAuthError(error: unknown): ClassifiedAuthError {
  const code = extractFirebaseAuthCode(error);
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === "string"
      ? error
      : typeof (error as any)?.message === "string"
      ? String((error as any).message)
      : "";

  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return {
      code,
      isUserCancelled: true,
      shouldLogError: false,
      userMessage: null,
    };
  }

  if (code === "auth/popup-blocked") {
    return {
      code,
      isUserCancelled: false,
      shouldLogError: false,
      userMessage:
        "Google Sign-In popup was blocked by your browser. Allow popups for this site and try again.",
    };
  }

  if (code === "auth/unauthorized-domain") {
    return {
      code,
      isUserCancelled: false,
      shouldLogError: true,
      userMessage:
        "This host domain is not listed under Authorized Domains in Firebase Authentication.",
    };
  }

  if (code === "auth/network-request-failed") {
    return {
      code,
      isUserCancelled: false,
      shouldLogError: false,
      userMessage: "Network interruption during Google Sign-In. Check your connection and retry.",
    };
  }

  if (code === "auth/account-exists-with-different-credential") {
    return {
      code,
      isUserCancelled: false,
      shouldLogError: false,
      userMessage:
        "An account with this email already exists with a different sign-in credential.",
    };
  }

  return {
    code,
    isUserCancelled: false,
    shouldLogError: true,
    userMessage: rawMessage || "Google Sign-In could not complete.",
  };
}

export function buildActiveWorkspaceScopes(
  allScopes: string[],
  disabledServices: Record<string, boolean> = {}
): string[] {
  if (!Array.isArray(allScopes) || allScopes.length === 0) return [];
  const groups = parseWorkspaceScopesByService(allScopes);
  const activeScopes: string[] = [];
  for (const group of groups) {
    if (disabledServices[group.serviceId]) continue;
    for (const entry of group.scopes) {
      if (!activeScopes.includes(entry.scope)) {
        activeScopes.push(entry.scope);
      }
    }
  }
  return activeScopes;
}
