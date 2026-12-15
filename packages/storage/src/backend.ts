/**
 * Storage backends. The store logic runs over this small interface, so it
 * is the same in the extension (IndexedDB) and in tests (memory).
 */
export const STORES = ['records', 'snapshots', 'blobs', 'search', 'projects', 'memory', 'presets', 'meta'] as const;
export type StoreName = (typeof STORES)[number];

export interface Backend {
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  getAll<T>(store: StoreName): Promise<T[]>;
  keys(store: StoreName): Promise<string[]>;
  /** Apply several writes at once: all of them or none (a single IndexedDB transaction). */
  batch(ops: Array<{ store: StoreName; key: string; value?: unknown; del?: boolean }>): Promise<void>;
  clear(store: StoreName): Promise<void>;
  estimate(): Promise<{ usage: number; quota: number } | null>;
}

export class MemoryBackend implements Backend {
  private data = new Map<StoreName, Map<string, unknown>>(STORES.map((s) => [s, new Map()]));
  /** Simulate a full disk: writes above this many bytes (JSON size) fail. */
  quotaBytes = Infinity;

  private size(): number {
    let n = 0;
    for (const m of this.data.values()) for (const v of m.values()) n += JSON.stringify(v ?? null).length;
    return n;
  }

  async get<T>(store: StoreName, key: string) {
    const v = this.data.get(store)!.get(key);
    return v === undefined ? undefined : (structuredClone(v) as T);
  }
  async getAll<T>(store: StoreName) {
    return [...this.data.get(store)!.values()].map((v) => structuredClone(v) as T);
  }
  async keys(store: StoreName) {
    return [...this.data.get(store)!.keys()];
  }
  async batch(ops: Array<{ store: StoreName; key: string; value?: unknown; del?: boolean }>) {
    const before = new Map([...this.data].map(([k, m]) => [k, new Map(m)]));
    for (const op of ops) {
      const m = this.data.get(op.store)!;
      if (op.del) m.delete(op.key);
      else m.set(op.key, structuredClone(op.value));
    }
    if (this.size() > this.quotaBytes) {
      this.data = before as Map<StoreName, Map<string, unknown>>;
      const e = new Error('QuotaExceededError: the quota has been exceeded');
      e.name = 'QuotaExceededError';
      throw e;
    }
  }
  async clear(store: StoreName) {
    this.data.get(store)!.clear();
  }
  async estimate() {
    return { usage: this.size(), quota: this.quotaBytes === Infinity ? 0 : this.quotaBytes };
  }
}

const DB_NAME = 'ferry';
const DB_VERSION = 1;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, bad) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => bad(r.error);
  });
}

/** IndexedDB, one object store per collection, out-of-line string keys. */
export class IdbBackend implements Backend {
  private conn: Promise<IDBDatabase> | null = null;

  /** Opens the database on first use, so creating a store at module load never touches IndexedDB (build tools import entrypoints in Node). */
  constructor(private idb?: IDBFactory, private name = DB_NAME) {}

  private get db(): Promise<IDBDatabase> {
    this.conn ??= this.open();
    return this.conn;
  }

  private open(): Promise<IDBDatabase> {
    const idb = this.idb ?? indexedDB;
    const name = this.name;
    return new Promise((ok, bad) => {
      const open = idb.open(name, DB_VERSION);
      open.onupgradeneeded = () => {
        const db = open.result;
        // Version 1: every collection. Later versions add stores here, never drop data in place.
        for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
      };
      open.onsuccess = () => ok(open.result);
      open.onerror = () => bad(open.error);
      open.onblocked = () => bad(new Error('IndexedDB upgrade blocked by another Ferry window'));
    });
  }

  private async store(name: StoreName, mode: IDBTransactionMode) {
    return (await this.db).transaction(name, mode).objectStore(name);
  }

  async get<T>(store: StoreName, key: string) {
    return (await req((await this.store(store, 'readonly')).get(key))) as T | undefined;
  }
  async getAll<T>(store: StoreName) {
    return (await req((await this.store(store, 'readonly')).getAll())) as T[];
  }
  async keys(store: StoreName) {
    return (await req((await this.store(store, 'readonly')).getAllKeys())).map(String);
  }
  async batch(ops: Array<{ store: StoreName; key: string; value?: unknown; del?: boolean }>) {
    if (!ops.length) return;
    const db = await this.db;
    const names = [...new Set(ops.map((o) => o.store))];
    await new Promise<void>((ok, bad) => {
      const tx = db.transaction(names, 'readwrite');
      tx.oncomplete = () => ok();
      tx.onerror = () => bad(tx.error);
      tx.onabort = () => bad(tx.error ?? new Error('transaction aborted'));
      for (const op of ops) {
        const s = tx.objectStore(op.store);
        if (op.del) s.delete(op.key);
        else s.put(op.value, op.key);
      }
    });
  }
  async clear(store: StoreName) {
    await req((await this.store(store, 'readwrite')).clear());
  }
  async estimate() {
    try {
      const nav = (globalThis as { navigator?: { storage?: { estimate?: () => Promise<StorageEstimate> } } }).navigator;
      const e = await nav?.storage?.estimate?.();
      return e ? { usage: e.usage ?? 0, quota: e.quota ?? 0 } : null;
    } catch {
      return null;
    }
  }
}
