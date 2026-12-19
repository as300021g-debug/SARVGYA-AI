import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GOOGLE_ECOSYSTEM_REGISTRY } from "../data/googleEcosystemRegistry.ts";
import {
  ALL_CONNECTION_STATES,
  resolveEcosystemConnectionState,
  parseWorkspaceScopesByService,
} from "./ecosystemStatus.ts";

describe("ecosystemStatus 8-state resolver & scope parser", () => {
  it("resolves all 8 documented ecosystem states cleanly", () => {
    const gmail = GOOGLE_ECOSYSTEM_REGISTRY.find((s) => s.id === "gmail")!;
    const maps = GOOGLE_ECOSYSTEM_REGISTRY.find((s) => s.id === "google-maps")!;
    const search = GOOGLE_ECOSYSTEM_REGISTRY.find((s) => s.id === "google-search")!;
    const trends = GOOGLE_ECOSYSTEM_REGISTRY.find((s) => s.id === "google-trends")!;

    assert.equal(ALL_CONNECTION_STATES.length, 8);

    // Connected
    assert.equal(
      resolveEcosystemConnectionState(search, {
        hasOAuthToken: false,
        hasFirebaseUser: false,
        hasMapsKey: false,
        disconnectedServiceIds: [],
      }).state,
      "connected"
    );

    // Authentication required vs Connected vs Additional permission required
    assert.equal(
      resolveEcosystemConnectionState(gmail, {
        hasOAuthToken: false,
        hasFirebaseUser: false,
        hasMapsKey: false,
        disconnectedServiceIds: [],
      }).state,
      "authentication_required"
    );
    assert.equal(
      resolveEcosystemConnectionState(gmail, {
        hasOAuthToken: false,
        hasFirebaseUser: true,
        hasMapsKey: false,
        disconnectedServiceIds: [],
      }).state,
      "additional_permission_required"
    );
    assert.equal(
      resolveEcosystemConnectionState(gmail, {
        hasOAuthToken: true,
        hasFirebaseUser: true,
        hasMapsKey: false,
        disconnectedServiceIds: [],
      }).state,
      "connected"
    );

    // Billing / quota required
    assert.equal(
      resolveEcosystemConnectionState(maps, {
        hasOAuthToken: false,
        hasFirebaseUser: false,
        hasMapsKey: false,
        disconnectedServiceIds: [],
      }).state,
      "billing_or_quota_required"
    );

    // Not connected (disconnected manually)
    assert.equal(
      resolveEcosystemConnectionState(search, {
        hasOAuthToken: false,
        hasFirebaseUser: false,
        hasMapsKey: false,
        disconnectedServiceIds: ["google-search"],
      }).state,
      "not_connected"
    );

    // Not supported
    assert.equal(
      resolveEcosystemConnectionState(trends, {
        hasOAuthToken: false,
        hasFirebaseUser: false,
        hasMapsKey: false,
        disconnectedServiceIds: [],
      }).state,
      "not_supported"
    );

    // Temporarily unavailable
    assert.equal(
      resolveEcosystemConnectionState(search, {
        hasOAuthToken: false,
        hasFirebaseUser: false,
        hasMapsKey: false,
        disconnectedServiceIds: [],
        unavailableServiceIds: ["google-search"],
      }).state,
      "temporarily_unavailable"
    );
  });

  it("groups Workspace OAuth scopes by Google service accurately", () => {
    const groups = parseWorkspaceScopesByService([
      "https://www.googleapis.com/auth/drive.readonly",
      "https://www.googleapis.com/auth/drive.file",
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/spreadsheets",
    ]);
    assert.equal(groups.length, 3);
    const drive = groups.find((g) => g.serviceId === "drive");
    assert.equal(drive?.scopes.length, 2);
    assert.equal(drive?.scopes[0].accessLevel, "Read");
    assert.equal(drive?.scopes[1].accessLevel, "Write / Manage");
  });
});
