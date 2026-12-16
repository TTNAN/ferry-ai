/**
 * Ferry's local store. History records, conversation snapshots, attachment
 * files, projects, memory sets and transfer presets live in IndexedDB.
 *
 * - One record per (platform, conversation id): a platform-qualified id, so
 *   two platforms using the same conversation id never collide. Taking the
 *   same chat again bumps the record's snapshot version.
 * - Attachment bytes are stored once per SHA-256 and reference-counted, so
 *   taking the same chat twice, or two chats sharing a file, does not store
 *   the file twice. Deleting the last record that uses a file deletes it.
 * - Every write that touches several collections is one transaction.
 */
import type { Conversation } from '@ferry/core';
import { MemoryBackend } from './backend.js';
import type { Backend } from './backend.js';

export const SCHEMA_VERSION = 2;

export interface HistoryRecord {
  /** `${platform}:${conversationId}` */
  id: string;
  platform: string;
  conversationId: string;
  /** Increases each time this chat is captured again. */
  version: number;
  title: string | null;
  messageCount: number;
  attachmentCount: number;
  /** Bytes of the attachment files this record holds. */
  attachmentBytes: number;
  approxTokens: number;
  capturedAt: string;
  updatedAt: string;
  partial?: boolean;
  /** Where it was transferred to last, and how that went. */
  lastTarget?: string;
  lastOutcome?: 'done' | 'pending' | 'partial' | 'failed';
  lastTransferAt?: string;
  targets?: string[];
  starred?: boolean;
  tags?: string[];
  projectId?: string | null;
  /** The last transfer report for this record. */
  lastReport?: unknown;
}

interface BlobRow { hash: string; b64: string; size: number; type: string; refs: number }
interface SnapshotRow { conv: Conversation; blobs: Record<string, string> }

export type RetentionPolicy = 'none' | 'session' | '24h' | '7d' | '30d' | 'last10' | 'last30' | 'last100' | 'manual';
export const RETENTION_POLICIES: RetentionPolicy[] = ['none', 'session', '24h', '7d', '30d', 'last10', 'last30', 'last100', 'manual'];

export const recordId = (platform: string, conversationId: string) => `${platform}:${conversationId}`;

function b64Size(b64: string): number {
  return Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
}

async function sha256(b64: string): Promise<string> {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Lower-cased searchable text of a conversation (title + messages), capped. */
export function searchText(conv: Conversation, cap = 400_000): string {
  const t = [conv.manifest.title ?? '', ...conv.messages.map((m) => m.content)].join('\n').toLowerCase();
  return t.length > cap ? t.slice(0, cap) : t;
}

export interface SearchFilters {
  platform?: string;
  target?: string;
  projectId?: string | null;
  from?: number;
  to?: number;
  hasAttachments?: boolean;
  starred?: boolean;
  tag?: string;
}

export interface SearchHit {
  record: HistoryRecord;
  /** Where the query matched, with surrounding text, for highlighting. */
  snippets: Array<{ before: string; match: string; after: string }>;
  score: number;
}

export class FerryStore {
  private lastStamp = 0;
  constructor(readonly db: Backend, private now: () => number = Date.now) {}

  /** A strictly increasing time, so records saved in the same millisecond keep their order. */
  private stamp(): string {
    this.lastStamp = Math.max(this.now(), this.lastStamp + 1);
    return new Date(this.lastStamp).toISOString();
  }

  // ---------- history ----------

  async records(): Promise<HistoryRecord[]> {
    const all = await this.db.getAll<HistoryRecord>('records');
    return all.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }

  // Selection and length checks use a private, unindexed working copy.
  // It is keyed independently of any saved or starred conversation.
  async stage(conv: Conversation, extra: { approxTokens?: number; partial?: boolean }): Promise<HistoryRecord> {
    const temp = new FerryStore(new MemoryBackend());
    const record = await temp.saveCapture(conv, extra);
    record.id = 'draft/' + crypto.randomUUID();
    await this.db.batch([{ store: 'snapshots', key: record.id, value: { record, conv } }]);
    return record;
  }

  async record(id: string): Promise<HistoryRecord | undefined> {
    if (id.startsWith('draft/')) return (await this.db.get<{record: HistoryRecord}>('snapshots', id))?.record;
    return this.db.get<HistoryRecord>('records', id);
  }

  /** Save a capture. Files move into the deduplicated blob store; the snapshot keeps hashes. */
  async saveCapture(conv: Conversation, extra: { approxTokens?: number; partial?: boolean } = {}): Promise<HistoryRecord> {
    const m = conv.manifest;
    const id = recordId(m.sourcePlatform, m.conversationId);
    const prev = await this.record(id);
    const prevSnap = prev ? await this.db.get<SnapshotRow>('snapshots', id) : undefined;
    const files = conv.files ?? {};
    const blobsByPath: Record<string, string> = {};
    const refDelta = new Map<string, number>();
    const fresh = new Map<string, BlobRow>();
    for (const [path, b64] of Object.entries(files)) {
      const hash = await sha256(b64);
      blobsByPath[path] = hash;
      refDelta.set(hash, (refDelta.get(hash) ?? 0) + 1);
      if (!fresh.has(hash)) {
        const att = conv.messages.flatMap((x) => x.attachments).find((a) => a.archivePath === path);
        fresh.set(hash, { hash, b64, size: b64Size(b64), type: att?.mimeType ?? 'application/octet-stream', refs: 0 });
      }
    }
    for (const hash of Object.values(prevSnap?.blobs ?? {})) refDelta.set(hash, (refDelta.get(hash) ?? 0) - 1);
    const ops: Parameters<Backend['batch']>[0] = [];
    for (const [hash, delta] of refDelta) {
      if (delta === 0) continue;
      const existing = await this.db.get<BlobRow>('blobs', hash);
      const row = existing ?? fresh.get(hash);
      if (!row) continue;
      const refs = row.refs + delta;
      ops.push(refs > 0 ? { store: 'blobs', key: hash, value: { ...row, refs } } : { store: 'blobs', key: hash, del: true });
    }
    const t = this.stamp();
    const record: HistoryRecord = {
      ...(prev ?? {}),
      id,
      platform: m.sourcePlatform,
      conversationId: m.conversationId,
      version: (prev?.version ?? 0) + 1,
      title: m.title ?? null,
      messageCount: conv.messages.length,
      attachmentCount: conv.messages.reduce((n, x) => n + x.attachments.length, 0),
      attachmentBytes: [...new Set(Object.values(blobsByPath))].reduce((n, h) => n + (fresh.get(h)?.size ?? 0), 0),
      approxTokens: extra.approxTokens ?? prev?.approxTokens ?? 0,
      capturedAt: m.exportedAt || t,
      updatedAt: t,
      partial: Boolean(extra.partial),
    };
    const { files: _drop, ...rest } = conv;
    ops.push({ store: 'snapshots', key: id, value: { conv: rest, blobs: blobsByPath } satisfies SnapshotRow });
    ops.push({ store: 'records', key: id, value: record });
    ops.push({ store: 'search', key: id, value: searchText(conv) });
    await this.db.batch(ops);
    return record;
  }

  /** The full conversation, files included. */
  async load(id: string): Promise<Conversation | undefined> {
    if (id.startsWith('draft/')) return (await this.db.get<{conv: Conversation}>('snapshots', id))?.conv;
    const snap = await this.db.get<SnapshotRow>('snapshots', id);
    if (!snap) return undefined;
    const files: Record<string, string> = {};
    for (const [path, hash] of Object.entries(snap.blobs)) {
      const b = await this.db.get<BlobRow>('blobs', hash);
      if (b) files[path] = b.b64;
    }
    return { ...snap.conv, ...(Object.keys(files).length ? { files } : {}) };
  }

  async update(id: string, patch: Partial<Omit<HistoryRecord, 'id' | 'platform' | 'conversationId'>>): Promise<HistoryRecord | undefined> {
    const r = await this.record(id);
    if (!r) return undefined;
    const next = { ...r, ...patch };
    await this.db.batch([{ store: 'records', key: id, value: next }]);
    return next;
  }

  async markTransferred(id: string, target: string, outcome: HistoryRecord['lastOutcome'], report?: unknown): Promise<void> {
    const r = await this.record(id);
    if (!r) return;
    const targets = [...new Set([target, ...(r.targets ?? [])])];
    await this.update(id, { lastTarget: target, lastOutcome: outcome, lastTransferAt: new Date(this.now()).toISOString(), targets, ...(report !== undefined ? { lastReport: report } : {}) });
  }

  /** Delete records for good, and any file no other record uses. */
  async remove(ids: string[]): Promise<void> {
    const ops: Parameters<Backend['batch']>[0] = [];
    const delta = new Map<string, number>();
    for (const id of ids) {
      const snap = await this.db.get<SnapshotRow>('snapshots', id);
      for (const h of Object.values(snap?.blobs ?? {})) delta.set(h, (delta.get(h) ?? 0) - 1);
      ops.push({ store: 'records', key: id, del: true }, { store: 'snapshots', key: id, del: true }, { store: 'search', key: id, del: true });
    }
    for (const [hash, d] of delta) {
      const b = await this.db.get<BlobRow>('blobs', hash);
      if (!b) continue;
      const refs = b.refs + d;
      ops.push(refs > 0 ? { store: 'blobs', key: hash, value: { ...b, refs } } : { store: 'blobs', key: hash, del: true });
    }
    await this.db.batch(ops);
  }

  /** Every history record, its full text, its files and its search entry. Projects, memory and presets stay. */
  async clearHistory(): Promise<void> {
    for (const s of ['records', 'snapshots', 'search', 'blobs'] as const) await this.db.clear(s);
  }

  /** Everything Ferry keeps in IndexedDB, including projects, memory sets and presets. Only the schema marker stays. */
  async wipeAll(): Promise<void> {
    await this.clearHistory();
    for (const s of ['projects', 'memory', 'presets'] as const) await this.db.clear(s);
  }

  /** What `wipeAll` would remove, for the confirmation screen. */
  async inventory(): Promise<{ records: number; files: number; fileBytes: number; projects: number; memory: number; presets: number }> {
    const u = await this.usage();
    return { records: u.records, files: u.files, fileBytes: u.fileBytes, projects: (await this.list('projects')).length, memory: (await this.list('memory')).length, presets: (await this.list('presets')).length };
  }

  /**
   * Apply the retention setting. Starred records and the ids in `keep`
   * (records a running transfer uses) are never removed automatically.
   */
  async applyRetention(policy: RetentionPolicy, keep: Set<string> = new Set(), sessionStart?: number): Promise<string[]> {
    if (policy === 'manual') return [];
    const all = await this.records();
    const t = this.now();
    const exempt = (r: HistoryRecord) => r.starred || keep.has(r.id);
    let drop: HistoryRecord[] = [];
    const age = { '24h': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5 } as Record<string, number>;
    if (policy === 'none') drop = all;
    else if (policy === 'session') drop = sessionStart ? all.filter((r) => Date.parse(r.updatedAt) < sessionStart) : [];
    else if (age[policy]) drop = all.filter((r) => t - Date.parse(r.updatedAt) > age[policy]);
    else {
      const n = Number(policy.slice(4));
      drop = all.filter((r) => !exempt(r)).slice(n);
    }
    const ids = drop.filter((r) => !exempt(r)).map((r) => r.id);
    if (ids.length) await this.remove(ids);
    return ids;
  }

  // ---------- search ----------

  /** Substring search over titles and message text, newest first, yielding between records so a big history never freezes the page. */
  async search(query: string, filters: SearchFilters = {}, limit = 200): Promise<SearchHit[]> {
    const q = query.trim().toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    const out: SearchHit[] = [];
    const recs = (await this.records()).filter((r) => {
      if (filters.platform && r.platform !== filters.platform) return false;
      if (filters.target && !(r.targets ?? []).includes(filters.target)) return false;
      if (filters.projectId !== undefined && (r.projectId ?? null) !== filters.projectId) return false;
      if (filters.hasAttachments && !r.attachmentCount) return false;
      if (filters.starred && !r.starred) return false;
      if (filters.tag && !(r.tags ?? []).includes(filters.tag)) return false;
      const at = Date.parse(r.updatedAt);
      if (filters.from && at < filters.from) return false;
      if (filters.to && at > filters.to) return false;
      return true;
    });
    let i = 0;
    for (const r of recs) {
      if (++i % 20 === 0) await new Promise((res) => setTimeout(res, 0));
      if (!terms.length) { out.push({ record: r, snippets: [], score: 0 }); continue; }
      const text = (await this.db.get<string>('search', r.id)) ?? '';
      const title = (r.title ?? '').toLowerCase();
      if (!terms.every((tm) => text.includes(tm) || title.includes(tm))) continue;
      const snippets: SearchHit['snippets'] = [];
      let score = 0;
      for (const tm of terms) {
        if (title.includes(tm)) score += 5;
        let from = 0;
        for (let k = 0; k < 3; k++) {
          const at = text.indexOf(tm, from);
          if (at < 0) break;
          score += 1;
          if (snippets.length < 3) snippets.push({ before: text.slice(Math.max(0, at - 40), at).replace(/\s+/g, ' '), match: text.slice(at, at + tm.length), after: text.slice(at + tm.length, at + tm.length + 60).replace(/\s+/g, ' ') });
          from = at + tm.length;
        }
      }
      out.push({ record: r, snippets, score });
      if (out.length >= limit) break;
    }
    return terms.length ? out.sort((a, b) => b.score - a.score) : out;
  }

  // ---------- usage ----------

  async usage(): Promise<{ records: number; files: number; fileBytes: number; snapshotBytes: number; browser: { usage: number; quota: number } | null }> {
    const blobs = await this.db.getAll<BlobRow>('blobs');
    const snaps = await this.db.getAll<SnapshotRow>('snapshots');
    return {
      records: snaps.length,
      files: blobs.length,
      fileBytes: blobs.reduce((n, b) => n + b.size, 0),
      snapshotBytes: snaps.reduce((n, s) => n + JSON.stringify(s.conv).length, 0),
      browser: await this.db.estimate(),
    };
  }

  // ---------- import / export ----------

  async exportAll(ids?: string[]): Promise<HistoryExport> {
    const recs = (await this.records()).filter((r) => !ids || ids.includes(r.id));
    const items: HistoryExport['items'] = [];
    for (const r of recs) {
      const conv = await this.load(r.id);
      if (conv) items.push({ record: r, conv });
    }
    return {
      format: 'ferry-history',
      version: 1,
      exportedAt: new Date(this.now()).toISOString(),
      items,
      projects: await this.list('projects'),
      memory: await this.list('memory'),
      presets: await this.list('presets'),
    };
  }

  /** Merge an export into this store. Existing records are kept unless the import is newer. */
  async importAll(data: unknown): Promise<{ imported: number; skipped: number }> {
    const d = data as Partial<HistoryExport>;
    if (!d || d.format !== 'ferry-history' || !Array.isArray(d.items)) throw new Error('Not a Ferry history export');
    let imported = 0;
    let skipped = 0;
    for (const it of d.items) {
      if (!it?.conv?.manifest || !Array.isArray(it.conv.messages)) { skipped++; continue; }
      const id = recordId(it.conv.manifest.sourcePlatform, it.conv.manifest.conversationId);
      const cur = await this.record(id);
      if (cur && Date.parse(cur.updatedAt) >= Date.parse(it.record?.updatedAt ?? '')) { skipped++; continue; }
      await this.saveCapture(it.conv, { approxTokens: it.record?.approxTokens, partial: it.record?.partial });
      const keep = it.record ? { starred: it.record.starred, tags: it.record.tags, projectId: it.record.projectId, lastTarget: it.record.lastTarget, lastOutcome: it.record.lastOutcome, targets: it.record.targets } : {};
      await this.update(id, keep);
      imported++;
    }
    for (const kind of ['projects', 'memory', 'presets'] as const) {
      for (const item of (d[kind] ?? []) as Array<{ id: string }>) if (item?.id && !(await this.db.get(kind, item.id))) await this.put(kind, item);
    }
    return { imported, skipped };
  }

  // ---------- collections: projects, memory, presets ----------

  async list<T extends { id: string }>(kind: 'projects' | 'memory' | 'presets'): Promise<T[]> {
    const all = await this.db.getAll<T & { updatedAt?: string }>(kind);
    return all.sort((a, b) => Date.parse(b.updatedAt ?? '0') - Date.parse(a.updatedAt ?? '0'));
  }
  async put<T extends { id: string }>(kind: 'projects' | 'memory' | 'presets', item: T): Promise<T> {
    const next = { ...item, updatedAt: new Date(this.now()).toISOString() };
    await this.db.batch([{ store: kind, key: item.id, value: next }]);
    return next;
  }
  async del(kind: 'projects' | 'memory' | 'presets', id: string): Promise<void> {
    const ops: Parameters<Backend['batch']>[0] = [{ store: kind, key: id, del: true }];
    if (kind === 'projects') {
      for (const r of await this.records()) if (r.projectId === id) ops.push({ store: 'records', key: r.id, value: { ...r, projectId: null } });
    }
    await this.db.batch(ops);
  }

  // ---------- meta ----------

  async meta<T>(key: string): Promise<T | undefined> {
    return this.db.get<T>('meta', key);
  }
  async setMeta(key: string, value: unknown): Promise<void> {
    await this.db.batch([{ store: 'meta', key, value }]);
  }
}

export interface HistoryExport {
  format: 'ferry-history';
  version: 1;
  exportedAt: string;
  items: Array<{ record: HistoryRecord; conv: Conversation }>;
  projects: unknown[];
  memory: unknown[];
  presets: unknown[];
}
