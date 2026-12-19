import test from "node:test";
import assert from "node:assert/strict";
import path from "path";
import os from "os";
import fs from "fs";
import { MCPServerEngine } from "../ai/mcp/MCPServer.ts";
import { MemoryManager } from "../ai/memory/MemoryManager.ts";
import { toolRegistry } from "../ai/tools/ToolRegistry.ts";
import { responseVerifier } from "../ai/orchestrator/ResponseVerifier.ts";
import { aiEntriesManager } from "./aiEntriesManager.ts";
import { inferOriginFromCallsign } from "./orbitalPropagator.ts";

test("MCPServerEngine tags StractiAI, BotPlayers, and SIMA tool outputs with webGrounded: true and Google+WWW branding", () => {
  const tmpSessions = path.join(os.tmpdir(), `mcp-audit-${Date.now()}.json`);
  try {
    const engine = new MCPServerEngine(tmpSessions);
    const stracti = engine.executeTool("stractiai_screen_automation", { gameTitle: "Arena", actionGoal: "farm_xp" });
    const botplayers = engine.executeTool("botplayers_rl_agent", { gameGenre: "rpg", policyType: "PPO" });
    const sima = engine.executeTool("sima_3d_multiworld_agent", { instruction: "Inspect beacon" });

    assert.equal(stracti.webGrounded, true);
    assert.equal(botplayers.webGrounded, true);
    assert.equal(sima.webGrounded, true);
    assert.equal(stracti.sandboxMode, undefined);
    assert.match(stracti.system, /Google Gemini \+ Web Grounded/i);
    assert.match(botplayers.system, /Google Gemini \+ Web Grounded/i);
    assert.match(sima.system, /Google Gemini \+ Web Grounded/i);
  } finally {
    if (fs.existsSync(tmpSessions)) fs.unlinkSync(tmpSessions);
  }
});

test("ToolRegistry travel_search resolves real rail corridors with liveAvailability: false and refuses live schedule claims", async () => {
  const travelTool = toolRegistry.get("travel_search");
  assert.ok(travelTool, "travel_search tool should be registered");

  const result = await travelTool.execute({ origin: "Delhi", destination: "Mumbai", enableLiveGrounding: false });
  assert.equal(result.webGrounded, true);
  assert.equal(result.liveAvailability, false);
  assert.match(result.verifiedScheduleSource, /Published Rail Corridor/i);
  assert.ok(Array.isArray(result.options?.trains) && result.options.trains.length > 0);
  assert.equal(result.options.trains.some((t: any) => String(t.trainNumber) === "12952"), true);

  const airlines = (result.options?.flights || []).map((f: any) => String(f.airline || ""));
  assert.equal(airlines.some((a: string) => /vistara/i.test(a)), false);

  const verification = responseVerifier.verify("Checked Delhi to Mumbai corridors.", [result], false);
  assert.equal(
    verification.verifiedClaims.some((c) => /Schedule verified via/i.test(c)),
    false,
    "ResponseVerifier must not emit live schedule verification claims when liveAvailability is false"
  );
});

test("aiEntriesManager omits pre-seeded fabricated entries like gen-live-01..04", () => {
  const all = aiEntriesManager.getAllEntries();
  const seedIds = new Set(["gen-live-01", "gen-live-02", "gen-live-03", "gen-live-04"]);
  const seedEntries = all.filter((e) => seedIds.has(e.id));

  assert.equal(seedEntries.length, 0);
});

test("orbitalPropagator maps legacy VTI transponder prefix accurately post-merger", () => {
  assert.equal(inferOriginFromCallsign("VTI995"), "India (Air India · VTI)");
});

test("MCPServerEngine starts empty with no pre-seeded sessions or hardcoded PII", () => {
  const tmpSessions = path.join(os.tmpdir(), `mcp-clean-${Date.now()}.json`);
  try {
    const engine = new MCPServerEngine(tmpSessions);
    const sessions = engine.getSessions();
    assert.equal(sessions.gameSessions.length, 0);
    assert.equal(sessions.bookingSessions.length, 0);

    const staged = engine.executeTool("rpa_ticket_booking_bot", {
      provider: "IRCTC_RAILWAYS",
      origin: "NDLS",
      destination: "AGC",
      travelDate: "2026-12-15",
    });
    const serialized = JSON.stringify(staged);
    assert.equal(serialized.includes("roysharma2345@gmail.com"), false);
    assert.equal(serialized.includes("+91 98765 43210"), false);
    assert.equal(staged.itinerary.fareINR, null);
  } finally {
    if (fs.existsSync(tmpSessions)) fs.unlinkSync(tmpSessions);
  }
});

test("MemoryManager supports atomic persistence, updateMemory, deleteMemory, and hybrid semantic search", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sarvagya-mem-crud-"));
  const memFile = path.join(tmpDir, "memories.json");
  try {
    const mgr1 = new MemoryManager(memFile);
    const created = mgr1.addMemory({
      layer: "project",
      title: "Orbital Station Ephemeris",
      content: "Configure CelesTrak NORAD GP backup when telemetry stalls.",
      tags: ["space", "telemetry"],
      source: "user",
      approved: true,
    });
    assert.ok(created.id);

    const updated = mgr1.updateMemory(created.id, {
      title: "Updated Orbital Ephemeris Protocol",
      tags: ["space", "celestrak"],
    });
    assert.equal(updated?.title, "Updated Orbital Ephemeris Protocol");

    const mgr2 = new MemoryManager(memFile);
    const found = await mgr2.searchRelevantContextSemantic("celestrak orbital ephemeris", 3);
    assert.equal(found.length, 1);
    assert.equal(found[0].id, created.id);

    assert.equal(mgr2.deleteMemory(created.id), true);
    assert.equal(fs.existsSync(`${memFile}.tmp`), false);

    const mgr3 = new MemoryManager(memFile);
    assert.equal(mgr3.getAll().length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("ToolRegistry travel_search resolves real published corridor rail schedules without invented fares", async () => {
  const travelTool = toolRegistry.get("travel_search");
  assert.ok(travelTool);
  const result = await travelTool.execute({ origin: "New Delhi", destination: "Mumbai" });
  assert.ok(Array.isArray(result.options?.trains));
  assert.equal(result.options.trains.some((t: any) => String(t.trainNumber) === "12952"), true);
});

