// ============================================================================
// SARVAGYA AI — PERSISTENT SMART HOME & WEBHOOK MANAGER
// Persists rooms, lights (RGB + brightness), thermostat (16-30°C), locks,
// and user-configured Home Assistant / IFTTT webhooks with SSRF validation,
// per-user isolation, and secret redaction on responses.
// ============================================================================

import fs from "fs";
import path from "path";

export type ThermostatMode = "Cool" | "Heat" | "Eco";

export interface SmartRoomLight {
  id: string;
  name: string;
  on: boolean;
  brightness: number;
  colorHex: string;
}

export interface SmartThermostat {
  targetTempC: number;
  currentTempC: number;
  mode: ThermostatMode;
}

export interface SmartLockDevice {
  id: string;
  name: string;
  locked: boolean;
}

export interface SmartHomeWebhook {
  id: string;
  name: string;
  url: string;
  method: "POST" | "GET";
  authHeaderName?: string;
  authHeaderValue?: string;
  lastStatus?: number;
  lastMessage?: string;
  lastTriggeredAt?: string;
}

export type SanitizedSmartHomeWebhook = Omit<SmartHomeWebhook, "authHeaderValue"> & {
  hasAuthHeader: boolean;
};

export interface SmartHomeState {
  rooms: SmartRoomLight[];
  thermostat: SmartThermostat;
  locks: SmartLockDevice[];
  webhooks: SmartHomeWebhook[];
  updatedAt: string;
}

export interface SanitizedSmartHomeState {
  rooms: SmartRoomLight[];
  thermostat: SmartThermostat;
  locks: SmartLockDevice[];
  webhooks: SanitizedSmartHomeWebhook[];
  controlMode: "LOCAL_ONLY";
  physicalDevicesConnected: boolean;
  hasConfiguredWebhooks: boolean;
  missingIntegrationNotice: string;
  updatedAt: string;
}

const DATA_DIR = path.resolve("data");
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const DEFAULT_SMARTHOME_FILE = path.join(DATA_DIR, "smarthome_devices.json");

export function sanitizeWebhookForResponse(webhook: SmartHomeWebhook): SanitizedSmartHomeWebhook {
  const { authHeaderValue, ...rest } = webhook;
  return {
    ...rest,
    hasAuthHeader: Boolean(authHeaderValue && authHeaderValue.trim().length > 0),
  };
}

export function clampThermostatC(val: number): number {
  if (!Number.isFinite(val)) return 22;
  return Math.min(30, Math.max(16, Math.round(val * 2) / 2));
}

export function clampLightBrightness(val: number): number {
  if (!Number.isFinite(val)) return 80;
  return Math.min(100, Math.max(0, Math.round(val)));
}

export function sanitizeHexColor(hex?: string): string {
  const s = (hex || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : "#ffd166";
}

/**
 * Validates external Home Assistant / IFTTT webhook URLs against SSRF targets.
 * Blocks loopback, link-local metadata endpoints (169.254.*), RFC1918 private nets,
 * non-http(s) protocols, and `.local`/`.internal` hostnames.
 */
export function validateWebhookUrl(rawUrl: string): { valid: boolean; reason?: string; normalized?: string } {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return { valid: false, reason: "Webhook URL is required." };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: "Invalid URL format." };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { valid: false, reason: "Only http:// or https:// webhook URLs are permitted." };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return { valid: false, reason: "Loopback and internal hostnames are blocked for security." };
  }

  // Block private & link-local IPv4 ranges
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (
      a === 127 ||
      a === 10 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return { valid: false, reason: "Private, loopback, or metadata IP addresses are blocked." };
    }
  }

  return { valid: true, normalized: parsed.toString() };
}

function defaultState(): SmartHomeState {
  return {
    rooms: [
      { id: "living-room", name: "Living Room", on: true, brightness: 85, colorHex: "#ffd166" },
      { id: "bedroom", name: "Bedroom", on: false, brightness: 40, colorHex: "#a78bfa" },
      { id: "studio", name: "Studio", on: true, brightness: 100, colorHex: "#38bdf8" },
    ],
    thermostat: {
      targetTempC: 22,
      currentTempC: 23,
      mode: "Cool",
    },
    locks: [
      { id: "front-door", name: "Front Door Lock", locked: true },
      { id: "studio-door", name: "Studio Access Lock", locked: true },
    ],
    webhooks: [],
    updatedAt: new Date().toISOString(),
  };
}

export class SmartHomeManager {
  private readonly filePath: string;
  private state: SmartHomeState;

  constructor(customFilePath?: string) {
    this.filePath = customFilePath || DEFAULT_SMARTHOME_FILE;
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    this.state = this.load();
  }

  private load(): SmartHomeState {
    if (!fs.existsSync(this.filePath)) {
      const init = defaultState();
      this.saveState(init);
      return init;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf-8"));
      if (parsed && Array.isArray(parsed.rooms) && parsed.thermostat && Array.isArray(parsed.locks)) {
        return {
          rooms: parsed.rooms,
          thermostat: parsed.thermostat,
          locks: parsed.locks,
          webhooks: Array.isArray(parsed.webhooks) ? parsed.webhooks : [],
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      }
    } catch {}
    return defaultState();
  }

  private save(): void {
    this.state.updatedAt = new Date().toISOString();
    this.saveState(this.state);
  }

  private saveState(st: SmartHomeState): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(st, null, 2));
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.error("[SmartHomeManager] Failed to persist state:", err);
    }
  }

  public getState(): SmartHomeState {
    return this.state;
  }

  public getSanitizedState(): SanitizedSmartHomeState {
    return {
      rooms: this.state.rooms,
      thermostat: this.state.thermostat,
      locks: this.state.locks,
      webhooks: this.state.webhooks.map(sanitizeWebhookForResponse),
      controlMode: "LOCAL_ONLY",
      physicalDevicesConnected: false,
      hasConfiguredWebhooks: this.state.webhooks.length > 0,
      missingIntegrationNotice:
        "Local persisted device state only — physical smart-home hardware is not directly paired; use Outbound Webhooks to trigger Home Assistant or IFTTT.",
      updatedAt: this.state.updatedAt,
    };
  }

  public updateRoomLight(
    roomIdOrName: string,
    patch: { on?: boolean; brightness?: number; colorHex?: string }
  ): SmartRoomLight | null {
    const q = roomIdOrName.toLowerCase().trim();
    const room = this.state.rooms.find(
      (r) => r.id.toLowerCase() === q || r.name.toLowerCase() === q || r.name.toLowerCase().includes(q)
    );
    if (!room) return null;
    if (typeof patch.on === "boolean") room.on = patch.on;
    if (typeof patch.brightness === "number") room.brightness = clampLightBrightness(patch.brightness);
    if (typeof patch.colorHex === "string") room.colorHex = sanitizeHexColor(patch.colorHex);
    this.save();
    return room;
  }

  public updateThermostat(patch: { targetTempC?: number; mode?: ThermostatMode }): SmartThermostat {
    if (typeof patch.targetTempC === "number") {
      this.state.thermostat.targetTempC = clampThermostatC(patch.targetTempC);
    }
    if (patch.mode && ["Cool", "Heat", "Eco"].includes(patch.mode)) {
      this.state.thermostat.mode = patch.mode;
    }
    this.save();
    return this.state.thermostat;
  }

  public updateLock(lockIdOrName: string, locked: boolean): SmartLockDevice | null {
    const q = lockIdOrName.toLowerCase().trim();
    const lock = this.state.locks.find(
      (l) => l.id.toLowerCase() === q || l.name.toLowerCase().includes(q)
    );
    if (!lock) return null;
    lock.locked = Boolean(locked);
    this.save();
    return lock;
  }

  public addWebhook(input: {
    name: string;
    url: string;
    method?: "POST" | "GET";
    authHeaderName?: string;
    authHeaderValue?: string;
  }): { ok: true; webhook: SanitizedSmartHomeWebhook } | { ok: false; error: string } {
    const check = validateWebhookUrl(input.url);
    if (!check.valid || !check.normalized) {
      return { ok: false, error: check.reason || "Invalid webhook URL." };
    }
    const webhook: SmartHomeWebhook = {
      id: `wh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: (input.name || "Home Webhook").trim().slice(0, 64),
      url: check.normalized,
      method: input.method === "GET" ? "GET" : "POST",
      ...(input.authHeaderName?.trim() ? { authHeaderName: input.authHeaderName.trim() } : {}),
      ...(input.authHeaderValue?.trim() ? { authHeaderValue: input.authHeaderValue.trim() } : {}),
    };
    this.state.webhooks.unshift(webhook);
    this.save();
    return { ok: true, webhook: sanitizeWebhookForResponse(webhook) };
  }

  public deleteWebhook(id: string): boolean {
    const idx = this.state.webhooks.findIndex((w) => w.id === id);
    if (idx === -1) return false;
    this.state.webhooks.splice(idx, 1);
    this.save();
    return true;
  }

  public async executeWebhook(
    id: string,
    payload: Record<string, any> = {}
  ): Promise<{
    ok: boolean;
    status?: number;
    responseSnippet?: string;
    error?: string;
    webhook?: SanitizedSmartHomeWebhook;
  }> {
    const webhook = this.state.webhooks.find((w) => w.id === id);
    if (!webhook) return { ok: false, error: "Webhook not found." };

    const check = validateWebhookUrl(webhook.url);
    if (!check.valid || !check.normalized) {
      return { ok: false, error: check.reason || "Blocked webhook target." };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const headers: Record<string, string> = {
        "User-Agent": "Sarvagya-SmartHome-Bridge/1.0",
      };
      if (webhook.method === "POST") {
        headers["Content-Type"] = "application/json";
      }
      if (webhook.authHeaderName && webhook.authHeaderValue) {
        headers[webhook.authHeaderName] = webhook.authHeaderValue;
      }

      const resp = await fetch(check.normalized, {
        method: webhook.method,
        headers,
        ...(webhook.method === "POST" ? { body: JSON.stringify({ source: "SARVAGYA_AI", ...payload }) } : {}),
        signal: controller.signal,
      });

      const bodyText = await resp.text().catch(() => "");
      webhook.lastStatus = resp.status;
      webhook.lastTriggeredAt = new Date().toISOString();
      webhook.lastMessage = resp.ok ? `HTTP ${resp.status} OK` : `HTTP ${resp.status}`;
      this.save();

      return {
        ok: resp.ok,
        status: resp.status,
        responseSnippet: bodyText.slice(0, 300),
        webhook: sanitizeWebhookForResponse(webhook),
      };
    } catch (err: any) {
      webhook.lastStatus = 0;
      webhook.lastTriggeredAt = new Date().toISOString();
      webhook.lastMessage = err?.message || "Network error";
      this.save();
      return {
        ok: false,
        error: err?.message || "Webhook execution failed.",
        webhook: sanitizeWebhookForResponse(webhook),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export const smartHomeManager = new SmartHomeManager();

const userSmartHomeCache = new Map<string, SmartHomeManager>();

export function getSmartHomeManagerForUser(uid?: string): SmartHomeManager {
  if (!uid) return smartHomeManager;
  const safeUid = String(uid).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 96) || "anonymous";
  let mgr = userSmartHomeCache.get(safeUid);
  if (!mgr) {
    mgr = new SmartHomeManager(path.resolve("data", "users", safeUid, "smarthome_devices.json"));
    userSmartHomeCache.set(safeUid, mgr);
  }
  return mgr;
}
