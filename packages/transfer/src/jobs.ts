/**
 * Transfer jobs. Every "take this chat to X" is its own job with a unique id
 * and its own immutable snapshot of the conversation, so two transfers that
 * run at the same time can never read each other's data, and picking another
 * record in the history list only changes what the popup shows.
 *
 * The store works over a small key-value interface (chrome.storage.local in
 * the extension, a Map in tests). All writes go through one queue, so the
 * background service worker applies them in order even when several tabs
 * report at once. Jobs survive a service-worker restart: they are persisted,
 * and recover() fails the ones that went stale while it was asleep.
 */
import type { FerryError, FerryErrorCode } from './errors.js';

export type JobStatus =
  | 'pending'
  | 'capturing'
  | 'packing'
  | 'opening'
  | 'uploading'
  | 'verifying'
  | 'ready'
  | 'failed'
  | 'cancelled';

export const TERMINAL: ReadonlySet<JobStatus> = new Set(['ready', 'failed', 'cancelled']);

const NEXT: Record<JobStatus, JobStatus[]> = {
  pending: ['capturing', 'packing', 'opening', 'failed', 'cancelled'],
  capturing: ['packing', 'opening', 'failed', 'cancelled'],
  packing: ['opening', 'ready', 'failed', 'cancelled'],
  opening: ['uploading', 'failed', 'cancelled'],
  uploading: ['verifying', 'ready', 'failed', 'cancelled'],
  verifying: ['ready', 'failed', 'cancelled'],
  ready: [],
  failed: [],
  cancelled: [],
};

export function canTransition(from: JobStatus, to: JobStatus): boolean {
  return from === to || NEXT[from].includes(to);
}

export interface TransferJob {
  id: string;
  /** The history record this job was started from. */
  captureId: string;
  sourcePlatform: string;
  targetPlatform: string;
  sourceTabId?: number;
  targetTabId?: number;
  createdAt: number;
  updatedAt: number;
  status: JobStatus;
  error?: FerryError;
  /** How many times delivery was attempted on the target page. */
  attempts: number;
  /** Set when a target page claimed the delivery; a second claim is refused. */
  claimedAt?: number;
  /** Title and size, for the UI without loading the snapshot. */
  title: string | null;
  messageCount: number;
  /** After an uncertain restart, what the user found on the target tab (Ferry itself never re-runs it). */
  resolution?: 'arrived' | 'not-arrived';
  attachmentCount: number;
  /** What the target page reported, once it finished. */
  report?: unknown;
  /** The job this one retries, if any. */
  retryOf?: string;
  /**
   * Keep the frozen copy after the job ends, so Retry works (default). False when the user keeps no
   * history: the copy is deleted the moment the job finishes, fails or is cancelled.
   */
  keepSnapshot?: boolean;
  /** Set by recovery when the outcome cannot be known (the page may already hold the files). */
  uncertain?: boolean;
}

/** What `recover()` found after a service-worker restart. */
export interface Recovery {
  /** Not yet handed to a page: safe to continue (open the tab / ask it to deliver again). */
  resumable: TransferJob[];
  /** A page already claimed it; it may have uploaded. Not retried automatically: the user checks the tab. */
  uncertain: string[];
  /** Did not move within the timeout. */
  timedOut: string[];
}

export interface KV {
  get(key: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export const JOBS_INDEX = 'ferryJobs';
export const jobKey = (id: string) => `ferryJob:${id}`;
export const snapKey = (id: string) => `ferrySnap:${id}`;

/** A job that has not moved for this long is considered stuck and fails. */
export const JOB_TIMEOUT_MS = 3 * 60_000;
/** Finished jobs (and their snapshots) are kept this long for Retry, then swept. */
export const JOB_RETENTION_MS = 24 * 60 * 60_000;

export function newJobId(rand: () => number = Math.random, now: () => number = Date.now): string {
  const r = () => Math.floor(rand() * 0xffffffff).toString(36).padStart(7, '0');
  return `j_${now().toString(36)}_${r()}${r()}`;
}

export interface ClaimOk<S> { ok: true; job: TransferJob; snapshot: S }
export interface ClaimRefused { ok: false; code: FerryErrorCode }

export class JobStore<S = unknown> {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private kv: KV,
    private now: () => number = Date.now,
    private makeId: () => string = () => newJobId(Math.random, now),
  ) {}

  /** Run writes one at a time, in order. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async index(): Promise<string[]> {
    const got = await this.kv.get(JOBS_INDEX);
    const list = got[JOBS_INDEX];
    return Array.isArray(list) ? (list as string[]) : [];
  }

  async get(id: string): Promise<TransferJob | undefined> {
    const got = await this.kv.get(jobKey(id));
    return got[jobKey(id)] as TransferJob | undefined;
  }

  async list(): Promise<TransferJob[]> {
    const ids = await this.index();
    if (!ids.length) return [];
    const got = await this.kv.get(ids.map(jobKey));
    return ids.map((id) => got[jobKey(id)] as TransferJob | undefined).filter((j): j is TransferJob => Boolean(j));
  }

  async snapshot(id: string): Promise<S | undefined> {
    const got = await this.kv.get(snapKey(id));
    return got[snapKey(id)] as S | undefined;
  }

  /**
   * Start a job with its own frozen copy of the conversation. The copy is
   * taken here (structured clone through JSON), so later edits to the history
   * record, a new capture, or history eviction cannot change what this job sends.
   */
  create(input: {
    captureId: string;
    sourcePlatform: string;
    targetPlatform: string;
    snapshot: S;
    sourceTabId?: number;
    title?: string | null;
    messageCount?: number;
    attachmentCount?: number;
    status?: JobStatus;
    retryOf?: string;
    keepSnapshot?: boolean;
  }): Promise<TransferJob> {
    return this.serial(async () => {
      const t = this.now();
      const job: TransferJob = {
        id: this.makeId(),
        captureId: input.captureId,
        sourcePlatform: input.sourcePlatform,
        targetPlatform: input.targetPlatform,
        sourceTabId: input.sourceTabId,
        createdAt: t,
        updatedAt: t,
        status: input.status ?? 'pending',
        attempts: 0,
        title: input.title ?? null,
        messageCount: input.messageCount ?? 0,
        attachmentCount: input.attachmentCount ?? 0,
        ...(input.retryOf ? { retryOf: input.retryOf } : {}),
        ...(input.keepSnapshot === false ? { keepSnapshot: false } : {}),
      };
      const frozen = JSON.parse(JSON.stringify(input.snapshot)) as S;
      const ids = await this.index();
      await this.kv.set({ [snapKey(job.id)]: frozen, [jobKey(job.id)]: job, [JOBS_INDEX]: [job.id, ...ids] });
      return job;
    });
  }

  /** Move a job forward. Illegal moves (e.g. out of a finished state) are ignored and return the job unchanged. */
  update(id: string, patch: Partial<Omit<TransferJob, 'id' | 'createdAt'>>): Promise<TransferJob | undefined> {
    return this.serial(() => this.updateNow(id, patch));
  }

  private async updateNow(id: string, patch: Partial<Omit<TransferJob, 'id' | 'createdAt'>>): Promise<TransferJob | undefined> {
    const job = await this.get(id);
    if (!job) return undefined;
    if (patch.status && !canTransition(job.status, patch.status)) return job;
    const next: TransferJob = { ...job, ...patch, updatedAt: this.now() };
    await this.kv.set({ [jobKey(id)]: next });
    // A job that ends without permission to keep its copy drops it now, not at the next sweep.
    if (next.status !== job.status && TERMINAL.has(next.status) && next.keepSnapshot === false) await this.kv.remove([snapKey(id)]);
    return next;
  }

  /** The target tab opened for this job. */
  bindTarget(id: string, tabId: number): Promise<TransferJob | undefined> {
    return this.update(id, { targetTabId: tabId, status: 'opening' });
  }

  /**
   * A target page asks for the data it should place. Only the tab this job
   * opened, on the platform it was started for, gets it, and only once; a
   * second claim (a retry message racing the first, a reload) is refused so
   * nothing is uploaded twice.
   */
  claim(id: string, tabId: number | undefined, platform: string): Promise<ClaimOk<S> | ClaimRefused> {
    return this.serial(async () => {
      const job = await this.get(id);
      if (!job) return { ok: false, code: 'SNAPSHOT_MISSING' as const };
      if (job.status === 'cancelled') return { ok: false, code: 'TRANSFER_CANCELLED' as const };
      if (TERMINAL.has(job.status)) return { ok: false, code: 'ALREADY_DELIVERED' as const };
      if (job.targetPlatform !== platform) return { ok: false, code: 'TARGET_MISMATCH' as const };
      if (job.targetTabId !== undefined && tabId !== undefined && job.targetTabId !== tabId) return { ok: false, code: 'TARGET_MISMATCH' as const };
      if (job.claimedAt) return { ok: false, code: 'ALREADY_DELIVERED' as const };
      const snapshot = await this.snapshot(id);
      if (snapshot === undefined) return { ok: false, code: 'SNAPSHOT_MISSING' as const };
      const next = await this.updateNow(id, { status: 'uploading', claimedAt: this.now(), attempts: job.attempts + 1, targetTabId: job.targetTabId ?? tabId });
      return { ok: true, job: next!, snapshot };
    });
  }

  finish(id: string, report: unknown): Promise<TransferJob | undefined> {
    return this.update(id, { status: 'ready', report });
  }

  fail(id: string, error: FerryError, report?: unknown): Promise<TransferJob | undefined> {
    return this.update(id, { status: 'failed', error, ...(report !== undefined ? { report } : {}) });
  }

  cancel(id: string): Promise<TransferJob | undefined> {
    return this.update(id, { status: 'cancelled', error: { code: 'TRANSFER_CANCELLED' } });
  }

  /** Is this job still allowed to act? Content scripts ask before each step that touches the page. */
  async alive(id: string): Promise<boolean> {
    const j = await this.get(id);
    return !!j && !TERMINAL.has(j.status);
  }

  /** A new job on the same frozen snapshot, for Retry. */
  async retry(id: string, targetPlatform?: string): Promise<TransferJob | undefined> {
    const job = await this.get(id);
    const snapshot = await this.snapshot(id);
    if (!job || snapshot === undefined) return undefined;
    return this.create({
      captureId: job.captureId,
      sourcePlatform: job.sourcePlatform,
      targetPlatform: targetPlatform ?? job.targetPlatform,
      snapshot,
      title: job.title,
      messageCount: job.messageCount,
      attachmentCount: job.attachmentCount,
      status: 'packing',
      retryOf: id,
      keepSnapshot: job.keepSnapshot,
    });
  }

  /** The tab a job opened was closed: cancel what was still running there. */
  async onTabClosed(tabId: number): Promise<string[]> {
    const hit = (await this.list()).filter((j) => j.targetTabId === tabId && !TERMINAL.has(j.status));
    for (const j of hit) await this.cancel(j.id);
    return hit.map((j) => j.id);
  }

  async byTab(tabId: number): Promise<TransferJob | undefined> {
    return (await this.list()).find((j) => j.targetTabId === tabId && !TERMINAL.has(j.status));
  }

  /**
   * After a service-worker restart. Jobs no page has claimed yet are resumable: nothing reached a
   * target, so continuing cannot upload twice. Claimed jobs may already have placed files on the
   * target page, so they are never re-run automatically: they end as failed with VERIFICATION_UNKNOWN
   * and `uncertain`, and the UI asks the user to look at that tab. Anything that has not moved within
   * the timeout fails with TRANSFER_TIMEOUT.
   */
  async recover(timeoutMs = JOB_TIMEOUT_MS): Promise<Recovery> {
    const t = this.now();
    const out: Recovery = { resumable: [], uncertain: [], timedOut: [] };
    for (const j of await this.list()) {
      if (TERMINAL.has(j.status)) continue;
      if (j.claimedAt) {
        await this.update(j.id, { status: 'failed', error: { code: 'VERIFICATION_UNKNOWN' }, uncertain: true });
        out.uncertain.push(j.id);
      } else if (t - j.updatedAt > timeoutMs || (await this.snapshot(j.id)) === undefined) {
        await this.fail(j.id, { code: 'TRANSFER_TIMEOUT' });
        out.timedOut.push(j.id);
      } else out.resumable.push(j);
    }
    return out;
  }

  /**
   * Delete jobs and their frozen copies. `captureIds` limits it to jobs started from those history
   * records; without it every job goes. Running jobs are cancelled first, so a page that already
   * claimed one stops at its next check, and a late report cannot bring it back.
   */
  purge(captureIds?: Set<string>): Promise<{ removed: string[]; cancelled: string[] }> {
    return this.serial(async () => {
      const ids = await this.index();
      const got = ids.length ? await this.kv.get(ids.map(jobKey)) : {};
      const removed: string[] = [];
      const cancelled: string[] = [];
      for (const id of ids) {
        const j = got[jobKey(id)] as TransferJob | undefined;
        if (j && captureIds && !captureIds.has(j.captureId)) continue;
        if (j && !TERMINAL.has(j.status)) cancelled.push(id);
        removed.push(id);
      }
      // Keep a tombstone for cancelled running jobs (no snapshot) so their page sees "cancelled", not "missing".
      const tomb: Record<string, unknown> = {};
      for (const id of cancelled) {
        const j = got[jobKey(id)] as TransferJob;
        tomb[jobKey(id)] = { ...j, status: 'cancelled', error: { code: 'TRANSFER_CANCELLED' }, title: null, report: undefined, updatedAt: this.now() };
      }
      await this.kv.remove(removed.flatMap((id) => (cancelled.includes(id) ? [snapKey(id)] : [jobKey(id), snapKey(id)])));
      await this.kv.set({ ...tomb, [JOBS_INDEX]: ids.filter((id) => !removed.includes(id) || cancelled.includes(id)) });
      return { removed, cancelled };
    });
  }

  /** Revoke retry permission without interrupting an in-flight delivery. */
  forgetCopies(captures?: Set<string>): Promise<void> {
    return this.serial(async () => {
      const remove: string[] = [];
      const updates: Record<string, TransferJob> = {};
      for (const job of await this.list()) {
        if (captures && !captures.has(job.captureId)) continue;
        if (TERMINAL.has(job.status)) remove.push(snapKey(job.id));
        updates[jobKey(job.id)] = { ...job, keepSnapshot: false };
      }
      if (Object.keys(updates).length) await this.kv.set(updates);
      if (remove.length) await this.kv.remove(remove);
    });
  }

  /** Remove finished jobs older than the retention, with their snapshots. Running jobs are never touched. */
  sweep(retentionMs = JOB_RETENTION_MS, keepAtMost = 30): Promise<string[]> {
    return this.serial(async () => {
      const t = this.now();
      const ids = await this.index();
      const got = ids.length ? await this.kv.get(ids.map(jobKey)) : {};
      const jobs = ids.map((id) => got[jobKey(id)] as TransferJob | undefined);
      const drop: string[] = [];
      let finishedKept = 0;
      jobs.forEach((j, i) => {
        if (!j) { drop.push(ids[i]); return; }
        if (!TERMINAL.has(j.status)) return;
        if (t - j.updatedAt > retentionMs || finishedKept >= keepAtMost) drop.push(j.id);
        else finishedKept++;
      });
      if (!drop.length) return [];
      await this.kv.remove(drop.flatMap((id) => [jobKey(id), snapKey(id)]));
      await this.kv.set({ [JOBS_INDEX]: ids.filter((id) => !drop.includes(id)) });
      return drop;
    });
  }

  /** History records some running job still depends on (for the UI; jobs hold their own copy anyway). */
  async busyCaptures(): Promise<Set<string>> {
    return new Set((await this.list()).filter((j) => !TERMINAL.has(j.status)).map((j) => j.captureId));
  }
}
