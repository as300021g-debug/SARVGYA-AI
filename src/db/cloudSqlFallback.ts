import fs from "fs";
import path from "path";

export interface LocalSqlUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  createdAt: string;
}

export interface LocalSqlEntry {
  id: number;
  userId: number;
  content: string;
  date: string;
  createdAt: string;
}

interface FallbackStoreData {
  nextUserId: number;
  nextEntryId: number;
  users: LocalSqlUser[];
  entries: LocalSqlEntry[];
}

const DEFAULT_STORE_PATH = path.resolve(process.cwd(), "data", "cloudsql-fallback.json");

function createEmptyStore(): FallbackStoreData {
  return {
    nextUserId: 1,
    nextEntryId: 1,
    users: [],
    entries: [],
  };
}

export class LocalRelationalStore {
  private storePath: string;

  constructor(storePath: string = DEFAULT_STORE_PATH) {
    this.storePath = storePath;
  }

  private ensureDir(): void {
    const dir = path.dirname(this.storePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private readStore(): FallbackStoreData {
    try {
      if (!fs.existsSync(this.storePath)) {
        return createEmptyStore();
      }
      const raw = fs.readFileSync(this.storePath, "utf-8");
      const parsed = JSON.parse(raw);
      return {
        nextUserId: typeof parsed.nextUserId === "number" ? parsed.nextUserId : 1,
        nextEntryId: typeof parsed.nextEntryId === "number" ? parsed.nextEntryId : 1,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      };
    } catch {
      return createEmptyStore();
    }
  }

  private writeStore(data: FallbackStoreData): void {
    this.ensureDir();
    fs.writeFileSync(this.storePath, JSON.stringify(data, null, 2), "utf-8");
  }

  public getOrCreateUser(
    uid: string,
    email: string,
    displayName?: string,
    photoUrl?: string
  ): LocalSqlUser {
    const store = this.readStore();
    const existingIdx = store.users.findIndex((u) => u.uid === uid);

    if (existingIdx !== -1) {
      const updated: LocalSqlUser = {
        ...store.users[existingIdx],
        email,
        displayName: displayName || null,
        photoUrl: photoUrl || null,
      };
      store.users[existingIdx] = updated;
      this.writeStore(store);
      return updated;
    }

    const created: LocalSqlUser = {
      id: store.nextUserId++,
      uid,
      email,
      displayName: displayName || null,
      photoUrl: photoUrl || null,
      createdAt: new Date().toISOString(),
    };
    store.users.push(created);
    this.writeStore(store);
    return created;
  }

  public getUserById(userDbId: number): LocalSqlUser | null {
    const store = this.readStore();
    return store.users.find((u) => u.id === userDbId) || null;
  }

  public getUserEntries(userDbId: number): LocalSqlEntry[] {
    const store = this.readStore();
    return store.entries.filter((e) => e.userId === userDbId);
  }

  public createEntry(userDbId: number, content: string, date: string): LocalSqlEntry {
    const store = this.readStore();
    const created: LocalSqlEntry = {
      id: store.nextEntryId++,
      userId: userDbId,
      content,
      date,
      createdAt: new Date().toISOString(),
    };
    store.entries.push(created);
    this.writeStore(store);
    return created;
  }

  public deleteEntry(entryId: number, userDbId: number): LocalSqlEntry[] {
    const store = this.readStore();
    const target = store.entries.find((e) => e.id === entryId && e.userId === userDbId);
    if (!target) {
      return [];
    }
    store.entries = store.entries.filter((e) => !(e.id === entryId && e.userId === userDbId));
    this.writeStore(store);
    return [target];
  }
}

export const localRelationalStore = new LocalRelationalStore();
