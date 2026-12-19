// ============================================================================
// SARVAGYA AI — ATOMIC PERSISTENT SYSTEM STATE STORE
// (`server/services/systemStateStore.ts`)
// Persists User Profile, Plugins, and Personal Memories to disk across restarts.
// ============================================================================

import fs from "fs";
import path from "path";
import { pickAllowedFields } from "../middleware/security.ts";

export interface StoredProfile {
  name: string;
  avatar: string;
  theme: "dark" | "light";
  goal: string;
  interests: string;
  created: string;
  learningStyle: string;
  pacing: string;
  allowGoogleSearch: boolean;
  allowOfficeFeed: boolean;
  allowSelfUpdates: boolean;
  communicationStyle: string;
  interactionCount: number;
  brainwaveProfile: "Delta" | "Theta" | "Alpha" | "Beta" | "Gamma";
  soundscapeEnabled: boolean;
  soundscapeVolume: number;
  pinnedApps: string[];
}

export interface StoredPlugin {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  iconName: string;
  category: "Tool" | "Module" | "AI Capability";
  enabled: boolean;
  systemPromptModifier: string;
}

export interface StoredMemory {
  id: string;
  category: string;
  fact: string;
  approved: boolean;
  dateAdded: string;
}

export interface StoredWidgetPref {
  id: string;
  label?: string;
  enabled: boolean;
  span?: 1 | 2 | 3;
}

export interface StoredDashboardPreferences {
  widgets: StoredWidgetPref[];
  ecosystemFavIds: string[];
  updatedAt: string;
}

export interface PersistedSystemState {
  profile: StoredProfile;
  plugins: StoredPlugin[];
  memories: StoredMemory[];
  dashboardPreferences?: StoredDashboardPreferences;
  updatedAt: string;
}

export const PROFILE_ALLOWED_FIELDS: ReadonlyArray<keyof StoredProfile> = [
  "name",
  "avatar",
  "theme",
  "goal",
  "interests",
  "learningStyle",
  "pacing",
  "allowGoogleSearch",
  "allowOfficeFeed",
  "allowSelfUpdates",
  "communicationStyle",
  "brainwaveProfile",
  "soundscapeEnabled",
  "soundscapeVolume",
  "pinnedApps",
];

function createDefaultProfile(): StoredProfile {
  return {
    name: "Sarvagya Commander",
    avatar: "⚡",
    theme: "dark",
    goal: "Supercharged Intelligence & Multimodal Research",
    interests: "Deep Learning, Quantitative Finance, Bioscience, Spatial Navigation, Deal Intelligence",
    created: new Date().toISOString(),
    learningStyle: "Interactive Multi-Model",
    pacing: "Rapid & Adaptive",
    allowGoogleSearch: true,
    allowOfficeFeed: true,
    allowSelfUpdates: true,
    communicationStyle: "Analytical, Insightful & Direct",
    interactionCount: 0,
    brainwaveProfile: "Beta",
    soundscapeEnabled: false,
    soundscapeVolume: 0.35,
    pinnedApps: ["google-drive", "google-sheets", "gmail", "gemini-live", "buyhatke", "stocks"],
  };
}

function stripInventedProfileFields(rawProfile: Record<string, any>): StoredProfile {
  const merged = { ...createDefaultProfile(), ...rawProfile } as Record<string, any>;
  delete merged.bondLevel;
  delete merged.rapportLevel;
  delete merged.sentimentScore;
  delete merged.sentimentLabel;
  return merged as StoredProfile;
}

export function createDefaultPlugins(): StoredPlugin[] {
  return [
    {
      id: "scientific-calculator",
      name: "Bioscience & Chemistry Analyzer",
      description: "Google Gemini + AlphaFold DB, PubChem, and Google Search scientific engine",
      version: "2.4.0",
      author: "Google & DeepMind Science",
      iconName: "flask",
      category: "AI Capability",
      enabled: true,
      systemPromptModifier:
        "When bioscience or chemistry queries arise, ground molecular formulas, reaction thermodynamics, and structural pLDDT scores via PubChem, AlphaFold DB, and Google Search.",
    },
    {
      id: "stock-quant-engine",
      name: "Stock Quant & Live Market Grounding",
      description: "Live Yahoo Finance OHLCV quotes + Google Search financial catalysts",
      version: "3.1.0",
      author: "Sarvagya FinTech",
      iconName: "trending-up",
      category: "Module",
      enabled: true,
      systemPromptModifier:
        "Provide quantitative metrics, live quote context, support/resistance levels, and Google Search-grounded market catalysts for every stock ticker.",
    },
    {
      id: "buyhatke-deal-scout",
      name: "BuyHatke Live Web Deal & Coupon Scout",
      description: "Discovers active merchant offers, bank promotions, and pricing links via Google Search",
      version: "1.9.0",
      author: "Google Search Deals",
      iconName: "tag",
      category: "Tool",
      enabled: true,
      systemPromptModifier:
        "Synthesize active retail promotions, verified public offers, and live merchant comparison links via Google Search grounding.",
    },
    {
      id: "workspace-automator",
      name: "Google Workspace OAuth Automator",
      description: "Connects Drive, Docs, Sheets, Gmail, Calendar, and Classroom via live Google OAuth 2.0",
      version: "4.0.0",
      author: "Google Workspace APIs",
      iconName: "briefcase",
      category: "Tool",
      enabled: true,
      systemPromptModifier:
        "Structure drafts for Google Docs, tabular data for Google Sheets, replies for Gmail, and events for Google Calendar using live OAuth APIs.",
    },
  ];
}

function createDefaultMemories(): StoredMemory[] {
  return [];
}

export class SystemStateStore {
  private readonly filePath: string;
  private state: PersistedSystemState;

  constructor(customFilePath?: string) {
    this.filePath = customFilePath || path.resolve("data", "sarvagya_system_state.json");
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): PersistedSystemState {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && parsed.profile && Array.isArray(parsed.plugins) && Array.isArray(parsed.memories)) {
          return {
            profile: stripInventedProfileFields(parsed.profile),
            plugins: parsed.plugins,
            memories: parsed.memories,
            ...(parsed.dashboardPreferences && typeof parsed.dashboardPreferences === "object"
              ? { dashboardPreferences: parsed.dashboardPreferences }
              : {}),
            updatedAt: parsed.updatedAt || new Date().toISOString(),
          };
        }
      } catch (err) {
        console.warn("[SystemStateStore] Failed to parse state file, reinitializing defaults:", err);
      }
    }

    const fresh: PersistedSystemState = {
      profile: createDefaultProfile(),
      plugins: createDefaultPlugins(),
      memories: createDefaultMemories(),
      updatedAt: new Date().toISOString(),
    };
    this.persistSync(fresh);
    return fresh;
  }

  private persistSync(nextState: PersistedSystemState = this.state): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    nextState.updatedAt = new Date().toISOString();
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(nextState, null, 2), "utf-8");
    fs.renameSync(tmpPath, this.filePath);
  }

  // --- Profile ---
  public getProfile(): StoredProfile {
    return { ...this.state.profile };
  }

  public updateProfile(rawInput: unknown): StoredProfile {
    const safePatch = pickAllowedFields<StoredProfile>(rawInput, PROFILE_ALLOWED_FIELDS);
    if (safePatch.theme && safePatch.theme !== "dark" && safePatch.theme !== "light") {
      delete safePatch.theme;
    }
    if (safePatch.soundscapeVolume !== undefined) {
      const vol = Number(safePatch.soundscapeVolume);
      safePatch.soundscapeVolume = Number.isFinite(vol) ? Math.min(1, Math.max(0, vol)) : this.state.profile.soundscapeVolume;
    }
    this.state.profile = stripInventedProfileFields({ ...this.state.profile, ...safePatch });
    this.persistSync();
    return this.getProfile();
  }

  public recordInteraction(): StoredProfile {
    this.state.profile.interactionCount += 1;
    this.persistSync();
    return this.getProfile();
  }

  // --- Plugins ---
  public listPlugins(): StoredPlugin[] {
    return this.state.plugins.map((p) => ({ ...p }));
  }

  public createPlugin(input: {
    name: string;
    description?: string;
    category?: StoredPlugin["category"];
    systemPromptModifier: string;
    author?: string;
  }): StoredPlugin {
    const plugin: StoredPlugin = {
      id: `plugin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim(),
      description: (input.description || "Custom user plugin module").trim(),
      version: "1.0.0",
      author: (input.author || "User Customized").trim(),
      iconName: "cpu",
      category:
        input.category === "Module" || input.category === "AI Capability" ? input.category : "Tool",
      enabled: true,
      systemPromptModifier: input.systemPromptModifier.trim(),
    };
    this.state.plugins.push(plugin);
    this.persistSync();
    return { ...plugin };
  }

  public updatePlugin(id: string, patch: { enabled?: boolean; systemPromptModifier?: string }): StoredPlugin | null {
    const target = this.state.plugins.find((p) => p.id === id);
    if (!target) return null;
    if (typeof patch.enabled === "boolean") {
      target.enabled = patch.enabled;
    }
    if (typeof patch.systemPromptModifier === "string" && patch.systemPromptModifier.trim()) {
      target.systemPromptModifier = patch.systemPromptModifier.trim();
    }
    this.persistSync();
    return { ...target };
  }

  public deletePlugin(id: string): boolean {
    const before = this.state.plugins.length;
    this.state.plugins = this.state.plugins.filter((p) => p.id !== id);
    if (this.state.plugins.length !== before) {
      this.persistSync();
      return true;
    }
    return false;
  }

  // --- Memories ---
  public listMemories(): StoredMemory[] {
    return this.state.memories.map((m) => ({ ...m }));
  }

  public addMemory(input: { category?: string; fact: string; approved?: boolean }): StoredMemory {
    const mem: StoredMemory = {
      id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: (input.category || "Preference").trim(),
      fact: input.fact.trim(),
      approved: input.approved !== false,
      dateAdded: new Date().toISOString(),
    };
    this.state.memories.unshift(mem);
    this.persistSync();
    return { ...mem };
  }

  public deleteMemory(id: string): boolean {
    const before = this.state.memories.length;
    this.state.memories = this.state.memories.filter((m) => m.id !== id);
    if (this.state.memories.length !== before) {
      this.persistSync();
      return true;
    }
    return false;
  }

  // --- Dashboard Preferences ---
  public getDashboardPreferences(): StoredDashboardPreferences {
    const existing = this.state.dashboardPreferences;
    if (!existing) {
      return {
        widgets: [],
        ecosystemFavIds: [],
        updatedAt: this.state.updatedAt,
      };
    }
    return {
      widgets: Array.isArray(existing.widgets) ? existing.widgets.map((w) => ({ ...w })) : [],
      ecosystemFavIds: Array.isArray(existing.ecosystemFavIds) ? [...existing.ecosystemFavIds] : [],
      updatedAt: existing.updatedAt || this.state.updatedAt,
    };
  }

  public updateDashboardPreferences(patch: {
    widgets?: unknown;
    ecosystemFavIds?: unknown;
  }): StoredDashboardPreferences {
    const current = this.getDashboardPreferences();
    let nextWidgets = current.widgets;
    if (Array.isArray(patch?.widgets)) {
      nextWidgets = patch.widgets
        .filter((w): w is Record<string, any> => Boolean(w && typeof w === "object" && typeof (w as any).id === "string"))
        .slice(0, 24)
        .map((w) => ({
          id: String(w.id).trim().slice(0, 64),
          ...(typeof w.label === "string" ? { label: w.label.trim().slice(0, 80) } : {}),
          enabled: w.enabled !== false,
          ...(w.span === 1 || w.span === 2 || w.span === 3 ? { span: w.span } : {}),
        }));
    }

    let nextFavs = current.ecosystemFavIds;
    if (Array.isArray(patch?.ecosystemFavIds)) {
      nextFavs = patch.ecosystemFavIds
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
        .map((id) => id.trim().slice(0, 64))
        .slice(0, 24);
    }

    const updatedAt = new Date().toISOString();
    this.state.dashboardPreferences = {
      widgets: nextWidgets,
      ecosystemFavIds: nextFavs,
      updatedAt,
    };
    this.persistSync();
    return this.getDashboardPreferences();
  }

  public getStorageDiagnostics() {
    const isProd = process.env.NODE_ENV === "production";
    return {
      backend: isProd ? "local_ephemeral_container_fs" : "local_disk_atomic_json",
      durableAcrossMultiInstance: false,
      filePath: path.basename(this.filePath),
      updatedAt: this.state.updatedAt,
      warning: isProd
        ? "Container filesystem JSON is ephemeral across Cloud Run scale-to-zero or multi-instance revisions; enable Cloud SQL / Firestore for durable cross-instance state."
        : null,
    };
  }
}

export const systemStateStore = new SystemStateStore();

const userSystemStoreCache = new Map<string, SystemStateStore>();

export function sanitizeUidForStorage(uid: string): string {
  return String(uid || "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 96) || "anonymous";
}

export function getSystemStateStoreForUser(uid?: string): SystemStateStore {
  if (!uid) return systemStateStore;
  const safeUid = sanitizeUidForStorage(uid);
  let store = userSystemStoreCache.get(safeUid);
  if (!store) {
    store = new SystemStateStore(path.resolve("data", "users", safeUid, "sarvagya_system_state.json"));
    userSystemStoreCache.set(safeUid, store);
  }
  return store;
}
