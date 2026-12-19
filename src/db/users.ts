import { db, isPostgresReachable } from './index.ts';
import { users, entries } from './schema.ts';
import { eq, and } from 'drizzle-orm';
import { localRelationalStore } from './cloudSqlFallback.ts';
import {
  getLocalFallbackModeLabel,
  shouldRequireDurablePersistence,
} from '../../server/services/runtimeEnvironment.ts';

export type SqlStorageMode = 'postgresql' | 'local_ephemeral_fallback' | 'local_persistent_fallback';

function fallbackModeLabel(): SqlStorageMode {
  return getLocalFallbackModeLabel();
}

function assertFallbackPermitted(reason: string): void {
  if (shouldRequireDurablePersistence()) {
    const err: any = new Error(`Durable Cloud SQL persistence is required in this environment (${reason}).`);
    err.code = 'DURABLE_PERSISTENCE_UNAVAILABLE';
    err.statusCode = 503;
    throw err;
  }
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string,
  photoUrl?: string
) {
  if (await isPostgresReachable()) {
    try {
      const result = await db
        .insert(users)
        .values({
          uid,
          email,
          displayName: displayName || null,
          photoUrl: photoUrl || null,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email,
            displayName: displayName || null,
            photoUrl: photoUrl || null,
          },
        })
        .returning();

      return { ...result[0], storageMode: 'postgresql' as SqlStorageMode, durableCloudPersistence: true };
    } catch (error) {
      console.warn('Postgres getOrCreateUser unavailable:', error);
    }
  }

  assertFallbackPermitted('PostgreSQL unreachable for getOrCreateUser');
  const user = localRelationalStore.getOrCreateUser(uid, email, displayName, photoUrl);
  return { ...user, storageMode: fallbackModeLabel(), durableCloudPersistence: false };
}

export async function getUserById(userDbId: number) {
  if (await isPostgresReachable()) {
    try {
      const rows = await db.select().from(users).where(eq(users.id, userDbId)).limit(1);
      if (rows[0]) {
        return { ...rows[0], storageMode: 'postgresql' as SqlStorageMode, durableCloudPersistence: true };
      }
      return null;
    } catch (error) {
      console.warn('Postgres getUserById unavailable:', error);
    }
  }
  assertFallbackPermitted('PostgreSQL unreachable for getUserById');
  const user = localRelationalStore.getUserById(userDbId);
  return user ? { ...user, storageMode: fallbackModeLabel(), durableCloudPersistence: false } : null;
}

export async function getUserEntries(userDbId: number) {
  if (await isPostgresReachable()) {
    try {
      const rows = await db.select().from(entries).where(eq(entries.userId, userDbId));
      return { rows, storageMode: 'postgresql' as SqlStorageMode, durableCloudPersistence: true };
    } catch (error) {
      console.warn('Postgres getUserEntries unavailable:', error);
    }
  }

  assertFallbackPermitted('PostgreSQL unreachable for getUserEntries');
  const rows = localRelationalStore.getUserEntries(userDbId);
  return { rows, storageMode: fallbackModeLabel(), durableCloudPersistence: false };
}

export async function createEntry(userDbId: number, content: string, date: string) {
  if (await isPostgresReachable()) {
    try {
      const result = await db
        .insert(entries)
        .values({
          userId: userDbId,
          content,
          date,
        })
        .returning();
      return { ...result[0], storageMode: 'postgresql' as SqlStorageMode, durableCloudPersistence: true };
    } catch (error) {
      console.warn('Postgres createEntry unavailable:', error);
    }
  }

  assertFallbackPermitted('PostgreSQL unreachable for createEntry');
  const created = localRelationalStore.createEntry(userDbId, content, date);
  return { ...created, storageMode: fallbackModeLabel(), durableCloudPersistence: false };
}

export async function deleteEntry(entryId: number, userDbId: number) {
  if (await isPostgresReachable()) {
    try {
      const deleted = await db
        .delete(entries)
        .where(and(eq(entries.id, entryId), eq(entries.userId, userDbId)))
        .returning();
      return { deleted, storageMode: 'postgresql' as SqlStorageMode, durableCloudPersistence: true };
    } catch (error) {
      console.warn('Postgres deleteEntry unavailable:', error);
    }
  }

  assertFallbackPermitted('PostgreSQL unreachable for deleteEntry');
  const deleted = localRelationalStore.deleteEntry(entryId, userDbId);
  return { deleted, storageMode: fallbackModeLabel(), durableCloudPersistence: false };
}
