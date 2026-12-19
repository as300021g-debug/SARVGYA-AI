import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import {
  getLocalFallbackModeLabel,
  isPreviewOrDevEnvironment,
  shouldRequireDurablePersistence,
} from "./runtimeEnvironment.ts";
import { getAssistantManagerForUser } from "./assistantManager.ts";
import { getMemoryManagerForUser } from "../ai/memory/MemoryManager.ts";
import { getApprovalManagerForUser } from "../ai/security/ApprovalManager.ts";
import { getAgentOSForUser } from "../../src/server/agentOS.ts";
import { getMcpServerForUser } from "../ai/mcp/MCPServer.ts";
import { getAiEntriesManagerForUser } from "./aiEntriesManager.ts";

function cleanupTestUsers(uids: string[]): void {
  for (const uid of uids) {
    const dir = path.resolve("data", "users", uid);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}

test("runtimeEnvironment permits preview persistent fallback while failing closed in Cloud Run production", () => {
  const devEnv = {
    NODE_ENV: "development",
    K_SERVICE: "ais-dev-preview-123",
    REQUIRE_DURABLE_PERSISTENCE: "true",
  } as NodeJS.ProcessEnv;
  assert.equal(isPreviewOrDevEnvironment(devEnv), true);
  assert.equal(shouldRequireDurablePersistence(devEnv), false);
  assert.equal(getLocalFallbackModeLabel(devEnv), "local_persistent_fallback");

  const previewProdFlagEnv = {
    NODE_ENV: "production",
    K_SERVICE: "ais-dev-host-99",
    REQUIRE_DURABLE_PERSISTENCE: "true",
  } as NodeJS.ProcessEnv;
  assert.equal(isPreviewOrDevEnvironment(previewProdFlagEnv), true);
  assert.equal(shouldRequireDurablePersistence(previewProdFlagEnv), false);
  assert.equal(getLocalFallbackModeLabel(previewProdFlagEnv), "local_persistent_fallback");

  const forcedDevEnv = {
    NODE_ENV: "development",
    REQUIRE_DURABLE_PERSISTENCE: "true",
    ENFORCE_DURABLE_IN_DEV: "true",
  } as NodeJS.ProcessEnv;
  assert.equal(shouldRequireDurablePersistence(forcedDevEnv), true);

  const realCloudRunEnv = {
    NODE_ENV: "production",
    K_SERVICE: "sarvagya-ai-prod",
    REQUIRE_DURABLE_PERSISTENCE: "true",
  } as NodeJS.ProcessEnv;
  assert.equal(isPreviewOrDevEnvironment(realCloudRunEnv), false);
  assert.equal(shouldRequireDurablePersistence(realCloudRunEnv), true);
  assert.equal(getLocalFallbackModeLabel(realCloudRunEnv), "local_ephemeral_fallback");
});

test("per-user UID isolation separates assistant, memory, approvals, agentOS, MCP, and AI entries stores", () => {
  const uidA = `test-iso-alpha-${Date.now()}`;
  const uidB = `test-iso-beta-${Date.now()}`;

  try {
    // 1. AssistantManager isolation
    const assistA = getAssistantManagerForUser(uidA);
    const assistB = getAssistantManagerForUser(uidB);
    assistA.addReminder({
      title: "Alpha private dentist appointment",
      category: "personal",
      priority: "high",
    });
    assert.equal(
      assistA.listReminders().some((r) => r.title.includes("Alpha private dentist")),
      true
    );
    assert.equal(
      assistB.listReminders().some((r) => r.title.includes("Alpha private dentist")),
      false
    );

    // 2. MemoryManager isolation
    const memA = getMemoryManagerForUser(uidA);
    const memB = getMemoryManagerForUser(uidB);
    memA.addMemory({
      layer: "project",
      title: "Alpha Roadmap",
      content: "Alpha confidential roadmap token",
      tags: ["alpha"],
      source: "user",
      approved: true,
    });
    assert.equal(
      memA.getAll().some((m) => m.content.includes("Alpha confidential")),
      true
    );
    assert.equal(
      memB.getAll().some((m) => m.content.includes("Alpha confidential")),
      false
    );

    // 3. ApprovalManager isolation
    const appA = getApprovalManagerForUser(uidA);
    const appB = getApprovalManagerForUser(uidB);
    appA.createApprovalRequest({
      actionType: "SYSTEM_RECONFIGURATION",
      title: "Alpha action",
      description: "Per-user approval test",
      payload: {},
      requiresAdultAuthorization: false,
      requestedBy: "agent-a",
    });
    assert.equal(appA.listPending().some((a) => a.title === "Alpha action"), true);
    assert.equal(appB.listPending().some((a) => a.title === "Alpha action"), false);

    // 4. AgentOS isolation (deterministic checkpoint reload without live network call)
    const dirA = path.resolve("data", "users", uidA);
    fs.mkdirSync(dirA, { recursive: true });
    fs.writeFileSync(
      path.join(dirA, "agent_jobs.json"),
      JSON.stringify([
        {
          jobId: "job-alpha-iso-1",
          goal: "Alpha private research goal",
          status: "COMPLETED",
          steps: [],
          currentStepIndex: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ])
    );
    const osA = getAgentOSForUser(uidA);
    const osB = getAgentOSForUser(uidB);
    assert.equal(osA.getJob("job-alpha-iso-1")?.goal, "Alpha private research goal");
    assert.equal(osB.getJob("job-alpha-iso-1"), undefined);

    // 5. MCPServer isolation
    const mcpA = getMcpServerForUser(uidA);
    const mcpB = getMcpServerForUser(uidB);
    const beforeBCount = mcpB.getSessions().bookingSessions.length;
    const rpcRes = mcpA.handleJSONRPC({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "rpa_ticket_booking_bot",
        arguments: {
          provider: "IRCTC_RAILWAYS",
          origin: "AlphaOrigin",
          destination: "AlphaDest",
          passengerName: "Alpha Traveler",
        },
      },
    });
    const bookingId = rpcRes?.result?.bookingId;
    assert.ok(bookingId);
    assert.equal(
      mcpA.getSessions().bookingSessions.some((s) => s.bookingId === bookingId),
      true
    );
    assert.equal(mcpB.getSessions().bookingSessions.length, beforeBCount);
    assert.equal(
      mcpB.getSessions().bookingSessions.some((s) => s.bookingId === bookingId),
      false
    );

    // 6. AIEntriesManager isolation + anonymous public read-only safety
    const entriesA = getAiEntriesManagerForUser(uidA);
    const entriesB = getAiEntriesManagerForUser(uidB);
    const entriesPublic = getAiEntriesManagerForUser(undefined);

    const added = entriesA.recordAIEntry({
      title: "Alpha Secret Memo",
      content: "Should never leak to B or anonymous callers",
      source: "User Authorized Directive",
      sourceType: "memory_directive",
      category: "governance",
      tags: ["alpha-only"],
    });
    assert.ok(added.id);
    assert.equal(entriesA.getAllEntries().some((e) => e.title === "Alpha Secret Memo"), true);
    assert.equal(entriesB.getAllEntries().some((e) => e.title === "Alpha Secret Memo"), false);
    assert.equal(entriesPublic.getAllEntries().some((e) => e.title === "Alpha Secret Memo"), false);
    assert.equal(entriesPublic.getAllEntries().every((e) => e.sourceType === "live_intelligence"), true);
  } finally {
    cleanupTestUsers([uidA, uidB]);
  }
});
