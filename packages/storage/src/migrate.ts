/**
 * Moving 0.1.x history (chrome.storage.local: ferryHistory + ferryConv:<id>
 * + ferryConversation) into IndexedDB.
 *
 * Safe by construction: the old keys are only removed after every record
 * was written AND read back with the same message count. If anything fails,
 * the old data stays exactly where it was, the error is recorded, and the
 * next start tries again. A backup of the old index is kept for one more
 * version in `ferryLegacyIndexBackup`.
 */
import type { Conversation } from '@ferry/core';
import type { FerryStore } from './store.js';
import { recordId, SCHEMA_VERSION } from './store.js';

export interface LegacyKV {
  get(key: string | string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export interface MigrationResult {
  status: 'nothing' | 'done' | 'already' | 'failed';
  moved: number;
  error?: string;
}

interface LegacyEntry { id: string; platform: string; ferriedTo?: string; approxTokens?: number }

export async function migrateLegacy(kv: LegacyKV, store: FerryStore): Promise<MigrationResult> {
  const done = await store.meta<number>('schemaVersion');
  if (done && done >= SCHEMA_VERSION) return { status: 'already', moved: 0 };
  const got = await kv.get(['ferryHistory', 'ferryConversation']);
  const index = (Array.isArray(got.ferryHistory) ? got.ferryHistory : []) as LegacyEntry[];
  const current = got.ferryConversation as Conversation | undefined;
  const bodies: Array<{ entry?: LegacyEntry; conv: Conversation; key?: string }> = [];
  if (index.length) {
    const keys = index.map((e) => `ferryConv:${e.id}`);
    const all = await kv.get(keys);
    index.forEach((e, i) => {
      const conv = all[keys[i]] as Conversation | undefined;
      if (conv?.manifest && Array.isArray(conv.messages)) bodies.push({ entry: e, conv, key: keys[i] });
    });
  }
  if (current?.manifest && !bodies.some((b) => b.conv.manifest.conversationId === current.manifest.conversationId && b.conv.manifest.sourcePlatform === current.manifest.sourcePlatform)) {
    bodies.push({ conv: current });
  }
  if (!bodies.length) {
    await store.setMeta('schemaVersion', SCHEMA_VERSION);
    return { status: 'nothing', moved: 0 };
  }
  try {
    // Oldest first, so the newest ends up most recent.
    for (const b of [...bodies].reverse()) {
      const rec = await store.saveCapture(b.conv, { approxTokens: b.entry?.approxTokens });
      if (b.entry?.ferriedTo) await store.markTransferred(rec.id, b.entry.ferriedTo, 'done');
    }
    // Verify before touching the old data.
    for (const b of bodies) {
      const id = recordId(b.conv.manifest.sourcePlatform, b.conv.manifest.conversationId);
      const back = await store.load(id);
      if (!back || back.messages.length !== b.conv.messages.length) throw new Error(`verification failed for ${id}`);
      const files = Object.keys(b.conv.files ?? {}).length;
      if (Object.keys(back.files ?? {}).length !== files) throw new Error(`file verification failed for ${id}`);
    }
    await kv.set({ ferryLegacyIndexBackup: index });
    await kv.remove(['ferryHistory', 'ferryConversation', ...bodies.map((b) => b.key).filter((k): k is string => Boolean(k))]);
    await store.setMeta('schemaVersion', SCHEMA_VERSION);
    await store.setMeta('migratedAt', new Date().toISOString());
    return { status: 'done', moved: bodies.length };
  } catch (e) {
    await store.setMeta('migrationError', String(e)).catch(() => undefined);
    return { status: 'failed', moved: 0, error: String(e) };
  }
}
