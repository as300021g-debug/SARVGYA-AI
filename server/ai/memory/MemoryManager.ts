// ============================================================================
// SARVAGYA AI — SHARED MEMORY CENTER (`server/ai/memory/MemoryManager.ts`)
// 5-Layer Shared Memory for Astra, Gemini & Autonomous Agents
// ============================================================================

import fs from "fs";
import path from "path";
import { sanitizeUidForStorage } from "../../services/systemStateStore.ts";
import { embedTexts, rankBySemanticScore, type RankableItem } from "../../services/semanticMemory.ts";
import { isLikelyValidApiKey } from "../quotaGuard.ts";

export interface MemoryRecord {
  id: string;
  layer: "conversation" | "project" | "knowledge" | "task" | "preferences";
  title: string;
  content: string;
  tags: string[];
  source: string;
  approved: boolean;
  createdAt: string;
  updatedAt: string;
}

export class MemoryManager {
  private memories: Map<string, MemoryRecord> = new Map();
  private storagePath: string;

  constructor(customStoragePath?: string) {
    if (customStoragePath) {
      this.storagePath = path.resolve(customStoragePath);
      const dir = path.dirname(this.storagePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    } else {
      const dataDir = path.resolve("data");
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      this.storagePath = path.join(dataDir, "sarvagya_memory_center.json");
    }
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!fs.existsSync(this.storagePath)) return;
    try {
      const data = JSON.parse(fs.readFileSync(this.storagePath, "utf-8"));
      if (Array.isArray(data)) {
        for (const item of data) {
          if (item && typeof item.id === "string") {
            this.memories.set(item.id, item);
          }
        }
      }
    } catch (err) {
      console.warn("[MemoryManager] Failed to read disk memories:", err);
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.storagePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const arr = Array.from(this.memories.values());
      const tmpPath = `${this.storagePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(arr, null, 2));
      fs.renameSync(tmpPath, this.storagePath);
    } catch (err) {
      console.warn("[MemoryManager] Failed to write memories to disk:", err);
    }
  }

  public addMemory(record: Omit<MemoryRecord, "id" | "createdAt" | "updatedAt">): MemoryRecord {
    const id = `mem-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const now = new Date().toISOString();
    const fullRecord: MemoryRecord = {
      ...record,
      id,
      createdAt: now,
      updatedAt: now,
    };
    this.memories.set(id, fullRecord);
    this.saveToDisk();
    return fullRecord;
  }

  public getMemory(id: string): MemoryRecord | undefined {
    return this.memories.get(id);
  }

  public updateMemory(
    id: string,
    updates: Partial<Pick<MemoryRecord, "layer" | "title" | "content" | "tags" | "source" | "approved">>
  ): MemoryRecord | null {
    const existing = this.memories.get(id);
    if (!existing) return null;

    const updated: MemoryRecord = {
      ...existing,
      ...(updates.layer ? { layer: updates.layer } : {}),
      ...(typeof updates.title === "string" && updates.title.trim() ? { title: updates.title.trim() } : {}),
      ...(typeof updates.content === "string" && updates.content.trim() ? { content: updates.content.trim() } : {}),
      ...(Array.isArray(updates.tags) ? { tags: updates.tags.map((t) => String(t).trim()).filter(Boolean) } : {}),
      ...(typeof updates.source === "string" && updates.source.trim() ? { source: updates.source.trim() } : {}),
      ...(typeof updates.approved === "boolean" ? { approved: updates.approved } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.memories.set(id, updated);
    this.saveToDisk();
    return updated;
  }

  public deleteMemory(id: string): boolean {
    if (!this.memories.has(id)) return false;
    this.memories.delete(id);
    this.saveToDisk();
    return true;
  }

  public getMemoriesByLayer(layer: MemoryRecord["layer"]): MemoryRecord[] {
    return Array.from(this.memories.values()).filter((m) => m.layer === layer);
  }

  public searchRelevantContext(query: string, limit: number = 3): MemoryRecord[] {
    const q = query.toLowerCase();
    const words = q.split(/\s+/).filter((w) => w.length > 2);

    const scored = Array.from(this.memories.values()).map((mem) => {
      let score = 0;
      const contentLower = mem.content.toLowerCase();
      const titleLower = mem.title.toLowerCase();

      for (const w of words) {
        if (titleLower.includes(w)) score += 3;
        if (contentLower.includes(w)) score += 1;
        if (mem.tags.some((t) => t.toLowerCase().includes(w))) score += 2;
      }
      return { mem, score };
    });

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((s) => s.mem);
  }

  public async searchRelevantContextSemantic(query: string, limit: number = 3): Promise<MemoryRecord[]> {
    const trimmed = String(query || "").trim();
    const all = Array.from(this.memories.values());
    if (!trimmed || all.length === 0) return [];

    const items: RankableItem[] = all.map((m) => ({
      id: m.id,
      text: `${m.layer} ${m.title} ${m.tags.join(" ")} ${m.content}`,
    }));

    let queryVec: number[] | null = null;
    let itemVecMap: Map<string, number[]> | null = null;

    if (!process.env.NODE_TEST_CONTEXT && isLikelyValidApiKey(process.env.GEMINI_API_KEY, "gemini")) {
      try {
        const vectors = await embedTexts([trimmed, ...items.map((item) => item.text)]);
        if (vectors && vectors.length === items.length + 1) {
          queryVec = vectors[0];
          itemVecMap = new Map<string, number[]>();
          items.forEach((item, idx) => {
            itemVecMap!.set(item.id, vectors[idx + 1]);
          });
        }
      } catch {
        // Fallback to hybrid lexical scoring cleanly
      }
    }

    const ranked = rankBySemanticScore(trimmed, items, queryVec, itemVecMap)
      .filter((r) => r.score > 0)
      .slice(0, limit);

    if (ranked.length === 0) {
      return this.searchRelevantContext(trimmed, limit);
    }

    return ranked
      .map((r) => this.memories.get(r.id))
      .filter((m): m is MemoryRecord => Boolean(m));
  }

  public getAll(): MemoryRecord[] {
    return Array.from(this.memories.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
}

export const memoryManager = new MemoryManager();

const userMemoryManagerCache = new Map<string, MemoryManager>();

export function getMemoryManagerForUser(uid?: string): MemoryManager {
  if (!uid) return memoryManager;
  const safeUid = sanitizeUidForStorage(uid);
  let mgr = userMemoryManagerCache.get(safeUid);
  if (!mgr) {
    mgr = new MemoryManager(path.resolve("data", "users", safeUid, "sarvagya_memory_center.json"));
    userMemoryManagerCache.set(safeUid, mgr);
  }
  return mgr;
}
