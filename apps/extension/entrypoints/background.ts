import { browser } from 'wxt/browser';
import type { Conversation } from '@ferry/core';
import { FerryStore, IdbBackend, migrateLegacy, type HistoryRecord } from '@ferry/storage';
import { JobStore, TERMINAL, applySelection, lengthInfo, reportOutcome, toFerryError, type SelectionSpec, type TransferJob, type TransferReport, type FerryError, isFull, conversationTokens } from '@ferry/transfer';
import { applyRedactions, scanConversation, type Decision } from '@ferry/privacy';
import { memoryContext, type MemorySet } from '@ferry/storage';
import { PLATFORMS, MATCH_PATTERNS, platformById, platformByUrl } from '../lib/platforms';
import { parseToBackground, type CaptureReply, type DeliverReply, type ToBackground } from '../lib/messages';
import { readSettings, writeSettings, pushRecent, defaultTarget, resolvedLang } from '../lib/settings';
import { S, type Lang } from '../lib/strings';
import { uploadAcknowledged } from '../lib/upload-gate';

/**
 * The background runs every transfer as its own job (see @ferry/transfer
 * JobStore): it reads the chat in the source tab, stores it in IndexedDB,
 * freezes a snapshot for the job, opens the target, and hands that one
 * snapshot to that one tab. The popup closes as soon as a new tab takes
 * focus, so the job runs here; the popup and the pages follow it through
 * storage. No server, no telemetry: nothing here talks to the network except
 * the file fetch for Google's file hosts (host permission) on request.
 */

export interface JobSnapshot {
  conv: Conversation;
  recordId: string;
  preface?: string;
  partial?: boolean;
  sourceTotals?: { messages: number; attachments: number; attachmentsRead: number; branches: number };
  includeRaw?: boolean;
}

const store = new FerryStore(new IdbBackend());
const jobs = new JobStore<JobSnapshot>(browser.storage.local as never);
const kv = browser.storage.local as never;

// Keep ownership across service worker suspension. Tab IDs alone never
// authorize a transfer. Only the draft's opaque record ID is used to start one.
const drafts = new Map<number, string>();
async function leave(tab: number) {
  const id = drafts.get(tab);
  if (!id) return;
  drafts.delete(tab);
  await store.remove([id]);
  await browser.storage.local.remove('draftOwner:' + id);
}
async function bindDraft(tab: number | undefined, id: string) {
  if (!id.startsWith('draft/')) return;
  if (tab === undefined) { await store.remove([id]); return; }
  await leave(tab);
  drafts.set(tab, id);
  await browser.storage.local.set({ ['draftOwner:' + id]: tab });
  try { await browser.tabs.get(tab); } catch { await leave(tab); }
}
async function enforceRetention() {
  const s = await readSettings(kv);
  const ids = await store.applyRetention(s.retention, await jobs.busyCaptures(), s.sessionStart || undefined);
  if (s.retention === 'none' || ids.length) {
    await jobs.forgetCopies(s.retention === 'none' ? undefined : new Set(ids));
    const { ferryCurrent } = await browser.storage.local.get('ferryCurrent');
    if (ids.includes(String(ferryCurrent))) await browser.storage.local.remove('ferryCurrent');
  }
  return ids.length;
}

async function lang(): Promise<Lang> {
  return resolvedLang(await readSettings(kv), browser.i18n?.getUILanguage?.());
}

/** A generated file served from another domain (host permission): the bytes as base64, or null. */
async function fetchBytes(url: string): Promise<{ b64: string; type: string } | null> {
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.length || buf.length > 20 * 1024 * 1024) return null;
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { b64: btoa(bin), type: res.headers.get('content-type') ?? '' };
  } catch {
    return null;
  }
}

let booted: Promise<void> | null = null;
/** Once per service-worker life: move 0.1.x data, fail stale jobs, sweep old ones, apply retention. */
function boot(): Promise<void> {
  booted ??= (async () => {
    try { await migrateLegacy(browser.storage.local as never, store); } catch { /* recorded in meta; retried next start */ }
    try {
      // Captures staged by a content script that the background never picked up (it restarted mid-way).
      const all = await browser.storage.local.get(null);
      const tabs = await browser.tabs.query({});
      for (const id of await store.db.keys('snapshots')) {
        if (!id.startsWith('draft/')) continue;
        const owner = all['draftOwner:' + id];
        if (typeof owner === 'number' && tabs.some(t => t.id === owner && t.url?.includes('/app.html#/transfer'))) drafts.set(owner, id);
        else { await store.remove([id]); await browser.storage.local.remove('draftOwner:' + id); }
      }
      const stale = Object.keys(all).filter((k) => k.startsWith('ferryStage:'));
      if (stale.length) await browser.storage.local.remove(stale);
      const r = await jobs.recover();
      // Nothing reached a page yet for these: continue them. Claimed ones are never re-run (see recover()).
      for (const j of r.resumable) {
        let reuse: number | undefined;
        if (j.targetTabId !== undefined) {
          try { await browser.tabs.get(j.targetTabId); reuse = j.targetTabId; } catch { reuse = undefined; }
        }
        void runDelivery(j, reuse);
      }
      const s = await readSettings(kv);
      // With no history kept, finished transfers (title, counts, file names) go after 10 minutes, not a day.
      await jobs.sweep(s.retention === 'none' ? 10 * 60_000 : undefined);
    } catch { /* storage hiccup: next boot */ }
    try {
      await enforceRetention();
    } catch { /* retention retried on the next start */ }
  })();
  return booted;
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((raw: unknown, sender: { tab?: { id?: number } }) => {
    const msg = parseToBackground(raw);
    if (!msg) return undefined;
    return handle(msg, sender.tab?.id).catch((e) => ({ ok: false, error: toFerryError(e) }));
  });

  browser.runtime.onInstalled.addListener((details) => {
    void buildMenus(); void boot();
    // First install: a short, skippable welcome (3 steps) in the extension's own page.
    if (details?.reason === 'install') void browser.tabs.create({ url: browser.runtime.getURL('/app.html#/welcome' as never) });
  });
  browser.runtime.onStartup?.addListener(async () => {
    await writeSettings(kv, { sessionStart: Date.now() });
    void buildMenus();
    await boot(); // boot() already applies retention for the new session
  });
  browser.storage.onChanged.addListener((changes) => {
    if ('ferrySettings' in changes) void buildMenus();
  });
  browser.tabs.onRemoved.addListener(async tabId => {
    await boot();
    await leave(tabId);
    await jobs.onTabClosed(tabId);
  });
  browser.tabs.onUpdated.addListener((id, info) => {
    if (info.url && !info.url.includes('/app.html#/transfer')) void boot().then(() => leave(id));
  });

  browser.contextMenus?.onClicked.addListener((info, tab) => {
    const id = String(info.menuItemId);
    if (!id.startsWith('ferry-go:') || tab?.id === undefined) return;
    void startFromTab(tab.id, id.slice('ferry-go:'.length));
  });

  browser.commands?.onCommand.addListener(async (command) => {
    if (command !== 'ferry-go') return;
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    const here = platformByUrl(tab?.url);
    if (tab?.id === undefined || !here) return;
    await startFromTab(tab.id, defaultTarget(await readSettings(kv), here.id));
  });

  void boot();
});

async function handle(msg: ToBackground, tabId: number | undefined): Promise<unknown> {
  await boot();
  switch (msg.type) {
    case 'ferry:fetch-bytes':
      return fetchBytes(msg.url);
    case 'ferry:capture': {
      const r = await capture(msg.sourceTabId, undefined, msg.select);
      if (r.ok && msg.select) await bindDraft(tabId, r.record.id);
      return r.ok ? { ok: true, record: r.record, reply: r.reply } : { ok: false, error: r.error };
    }
    case 'ferry:start':
      return startFromTab(msg.sourceTabId, msg.target, msg.selection, msg.skipLengthCheck);
    case 'ferry:start-record':
      return startRecord(msg);
    case 'ferry:cancel': {
      const job = await jobs.cancel(msg.jobId);
      // Tell the page working on it to stop before its next upload or typing.
      if (job?.targetTabId !== undefined) {
        try { await browser.tabs.sendMessage(job.targetTabId, { type: 'ferry:abort', jobId: msg.jobId }); } catch { /* page gone or not started */ }
      }
      return { ok: job?.status === 'cancelled', status: job?.status };
    }
    case 'ferry:alive':
      return { alive: await jobs.alive(msg.jobId) };
    case 'ferry:inventory': {
      const inv = await store.inventory();
      const js = await jobs.list();
      return { ...inv, transfers: js.length, running: js.filter((j) => !TERMINAL.has(j.status)).length };
    }
    case 'ferry:retention': return { ok: true, count: await enforceRetention() };
    case 'ferry:purge':
      return purge(msg.scope, msg.ids);
    case 'ferry:msg-action': {
      if (tabId === undefined) return { ok: false };
      // Indices come from the page's visible order (0-based); the transfer page maps them onto the captured chat.
      const q = msg.action === 'from' ? `&from=${msg.index + 1}` : msg.action === 'only' ? `&only=${msg.index + 1}` : msg.action === 'pick-go' ? `&pick=${msg.picked.map((i) => i + 1).join(',')}` : '';
      if (msg.action === 'project') {
        const r = await capture(tabId);
        if (!r.ok) return { ok: false, error: r.error };
        await browser.tabs.create({ url: browser.runtime.getURL(`/app.html#/view?record=${encodeURIComponent(r.record.id)}` as never) });
        return { ok: true };
      }
      await browser.tabs.create({ url: browser.runtime.getURL(`/app.html#/transfer?tab=${tabId}${q}` as never) });
      return { ok: true };
    }
    case 'ferry:uncertain': {
      const js = await jobs.list();
      return js.filter((j) => j.uncertain && j.status === 'failed').map((j) => ({ id: j.id, from: j.sourcePlatform, to: j.targetPlatform, title: j.title ?? null, updatedAt: j.updatedAt, targetTabId: j.targetTabId ?? null }));
    }
    case 'ferry:resolve': {
      // The user looked at the target tab. Never re-run automatically: "arrived" closes it as placed
      // (with the outcome unconfirmed by Ferry), "did not arrive" leaves a normal retry on the same snapshot.
      const j = await jobs.get(msg.jobId);
      if (!j || !j.uncertain) return { ok: false };
      if (msg.arrived) {
        await jobs.update(j.id, { uncertain: false, resolution: 'arrived' });
        await store.markTransferred(j.captureId, j.targetPlatform, 'pending').catch(() => undefined);
        return { ok: true };
      }
      await jobs.update(j.id, { uncertain: false, resolution: 'not-arrived' });
      return { ok: true, retry: true };
    }
    case 'ferry:retry': {
      const old = await jobs.get(msg.jobId);
      const job = await jobs.retry(msg.jobId);
      if (!old || !job) return { ok: false, error: { code: 'SNAPSHOT_MISSING' } };
      let reuse: number | undefined;
      if (old.targetTabId !== undefined) {
        try { await browser.tabs.get(old.targetTabId); reuse = old.targetTabId; } catch { reuse = undefined; }
      }
      void runDelivery(job, reuse);
      return { ok: true, jobId: job.id };
    }
    case 'ferry:claim':
      return jobs.claim(msg.jobId, tabId, msg.platform);
    case 'ferry:report':
      return finishJob(msg.jobId, msg.report, msg.error);
  }
}

/** Right-click on any supported chat page: "Ferry: take this chat to…" with one entry per platform. */
async function buildMenus() {
  if (!browser.contextMenus) return;
  const l = await lang();
  await browser.contextMenus.removeAll();
  browser.contextMenus.create({ id: 'ferry-go', title: S.menuParent[l], contexts: ['page', 'selection'], documentUrlPatterns: MATCH_PATTERNS });
  for (const p of PLATFORMS) {
    browser.contextMenus.create({ id: `ferry-go:${p.id}`, parentId: 'ferry-go', title: p.name[l], contexts: ['page', 'selection'], documentUrlPatterns: MATCH_PATTERNS });
  }
}

/** Ask the source tab to read its chat, then move the staged capture into IndexedDB. */
async function capture(tabId: number, announce?: { to: string }, select = false): Promise<{ ok: true; record: HistoryRecord; reply: CaptureReply } | { ok: false; error: FerryError }> {
  let reply: CaptureReply;
  try {
    reply = (await browser.tabs.sendMessage(tabId, { type: 'ferry:take-away', announce })) as CaptureReply;
  } catch (e) {
    return { ok: false, error: { code: 'TARGET_NOT_READY', detail: toFerryError(e).detail } };
  }
  if (!reply?.ok || !reply.stageKey) return { ok: false, error: reply?.error ?? { code: 'CAPTURE_FAILED' } };
  const got = await browser.storage.local.get(reply.stageKey);
  const conv = got[reply.stageKey] as Conversation | undefined;
  await browser.storage.local.remove(reply.stageKey);
  if (!conv) return { ok: false, error: { code: 'CAPTURE_FAILED', detail: 'staged capture missing' } };
  try {
    const extra = { approxTokens: reply.approxTokens, partial: reply.partial };
    if ((announce || select) && (await readSettings(kv)).retention === 'none') {
      return { ok: true, record: await store.stage(conv, extra), reply };
    }
    const record = await store.saveCapture(conv, extra);
    await browser.storage.local.set({ ferryCurrent: record.id });
    return { ok: true, record, reply };
  } catch (e) {
    return { ok: false, error: toFerryError(e, 'STORAGE_FULL') };
  }
}

/**
 * Main button, shortcut, right-click: read, then transfer. A long chat stops
 * here and opens the length check (the same screen the popup shows), so every
 * entry point goes through one check.
 */
async function startFromTab(tabId: number, target: string, selection?: SelectionSpec, skipLengthCheck = false) {
  await boot();
  const c = await capture(tabId, { to: target });
  if (!c.ok) return c;
  const settings = await readSettings(kv);
  if (!skipLengthCheck && settings.lengthCheck && isFull(selection)) {
    const conv = await store.load(c.record.id);
    if (conv && lengthInfo(conv).level !== 'ok') {
      await openLengthCheck(c.record.id, target);
      return { ok: true, needsConfirm: true, recordId: c.record.id };
    }
  }
  return startRecord({ type: 'ferry:start-record', recordId: c.record.id, target, selection });
}

async function openLengthCheck(recordId: string, target: string) {
  const url = browser.runtime.getURL(`/app.html#/transfer?record=${encodeURIComponent(recordId)}&target=${encodeURIComponent(target)}` as never);
  try {
    const win = await browser.windows.create({ url, type: 'popup', width: 440, height: 720 });
    const tab = win.tabs?.[0] ?? (await browser.tabs.query({windowId: win.id}))[0];
    await bindDraft(tab?.id, recordId);
  } catch {
    const tab = await browser.tabs.create({ url });
    await bindDraft(tab.id, recordId);
  }
}

async function startRecord(msg: Extract<ToBackground, { type: 'ferry:start-record' }>) {
  const p = platformById(msg.target);
  if (!p) return { ok: false, error: { code: 'UNSUPPORTED_PLATFORM' } };
  const record = await store.record(msg.recordId);
  const full = await store.load(msg.recordId);
  if (!record || !full) return { ok: false, error: { code: 'SNAPSHOT_MISSING' } };
  let { conv } = applySelection(full, msg.selection ?? { mode: 'all' });
  if (msg.redact && Object.keys(msg.redact).length) {
    const s = await readSettings(kv);
    const findings = scanConversation(conv, { customWords: s.customSensitiveWords });
    conv = applyRedactions(conv, findings, msg.redact as Record<string, Decision>, 'keep').conv;
  }
  const settings = await readSettings(kv);
  const l = resolvedLang(settings, browser.i18n?.getUILanguage?.());
  const memoryId = msg.memorySetId === undefined ? settings.defaultMemorySet : msg.memorySetId;
  let preface = '';
  if (memoryId) {
    const set = (await store.list<MemorySet>('memory')).find((m) => m.id === memoryId);
    if (set) preface = memoryContext(set.items, l);
  }
  if (msg.intro?.trim()) preface = [msg.intro.trim(), preface].filter(Boolean).join('\n\n');
  const snapshot: JobSnapshot = {
    conv,
    recordId: record.id,
    preface: preface || undefined,
    partial: record.partial,
    includeRaw: settings.includeRawOnPlace,
    sourceTotals: {
      messages: full.messages.length,
      attachments: full.messages.reduce((n, m) => n + m.attachments.length, 0),
      attachmentsRead: full.messages.reduce((n, m) => n + m.attachments.filter((a) => a.archivePath).length, 0),
      branches: full.branches.length,
    },
  };
  const job = await jobs.create({
    captureId: record.id,
    sourcePlatform: record.platform,
    targetPlatform: p.id,
    snapshot,
    title: record.title,
    messageCount: conv.messages.length,
    attachmentCount: conv.messages.reduce((n, m) => n + m.attachments.length, 0),
    status: 'packing',
    // "Keep no history": the frozen copy lives only while this transfer runs.
    keepSnapshot: settings.retention !== 'none' && !record.id.startsWith('draft/'),
  });
  await writeSettings(kv, { recentTargets: pushRecent(settings.recentTargets, p.id) });
  // "Keep no history": the job holds its own frozen copy, so the record can go now.
  if (record.id.startsWith('draft/')) {
    await store.remove([record.id]);
    await browser.storage.local.remove('draftOwner:' + record.id);
    for (const [tab, id] of drafts) if (id === record.id) drafts.delete(tab);
  }
  void runDelivery(job, msg.targetTabId);
  return { ok: true, jobId: job.id, tokens: conversationTokens(conv) };
}

/** Open (or reuse) the target tab and ask it, patiently, to take the job. */
async function runDelivery(job: TransferJob, reuseTabId?: number) {
  const p = platformById(job.targetPlatform)!;
  let tabId = reuseTabId;
  try {
    if (tabId === undefined) {
      const tab = await browser.tabs.create({ url: p.newChatUrl, active: true });
      tabId = tab.id;
    }
    if (tabId === undefined) throw new Error('no tab');
    await jobs.bindTarget(job.id, tabId);
    // The first-upload confirmation (lib/upload-gate) waits on the target page: bring a reused tab to the front so it is seen.
    if (reuseTabId !== undefined && !(await uploadAcknowledged(kv))) await browser.tabs.update(tabId, { active: true }).catch(() => undefined);
    await waitForComplete(tabId);
  } catch (e) {
    await jobs.fail(job.id, toFerryError(e, 'TARGET_NOT_READY'));
    return;
  }
  const overlay = { from: job.sourcePlatform, to: job.targetPlatform, title: job.title, count: job.messageCount };
  const deadline = Date.now() + 45_000;
  let last: DeliverReply | undefined;
  await sleep(reuseTabId === undefined ? 1500 : 200);
  while (Date.now() < deadline) {
    const cur = await jobs.get(job.id);
    if (!cur || cur.status === 'cancelled' || cur.status === 'failed' || cur.status === 'ready') return;
    try {
      last = (await browser.tabs.sendMessage(tabId, { type: 'ferry:deliver', jobId: job.id, overlay })) as DeliverReply;
    } catch {
      last = undefined; // the content script is not listening yet
    }
    if (last && last.status !== 'not-ready') return; // done, refused or error: the page reports through ferry:report
    await sleep(1500);
  }
  const code = last?.status === 'not-ready' && last.reason === 'signed-out' ? 'NOT_LOGGED_IN' : last?.status === 'not-ready' && last.reason === 'composer' ? 'COMPOSER_NOT_FOUND' : 'TARGET_NOT_READY';
  await jobs.fail(job.id, { code });
  try { await browser.tabs.sendMessage(tabId, { type: 'ferry:overlay-fail', overlay, code }); } catch { /* the popup shows it */ }
}

async function finishJob(jobId: string, report: TransferReport | undefined, error: FerryError | undefined) {
  const job = await jobs.get(jobId);
  if (!job) return { ok: false };
  // A report that arrives after the job was cancelled (or already finished) changes nothing.
  if (TERMINAL.has(job.status)) return { ok: false, status: job.status };
  if (!report) {
    await jobs.fail(jobId, error ?? { code: 'UNKNOWN' });
    await store.markTransferred(job.captureId, job.targetPlatform, 'failed').catch(() => undefined);
    return { ok: true };
  }
  const outcome = reportOutcome(report);
  if (outcome === 'failed') await jobs.fail(jobId, report.target.error ?? { code: 'UNKNOWN' }, report);
  else {
    await jobs.update(jobId, { status: 'verifying' });
    await jobs.finish(jobId, report);
  }
  await store.markTransferred(job.captureId, job.targetPlatform, outcome, report).catch(() => undefined);
  return { ok: true, outcome };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function waitForComplete(tabId: number, timeoutMs = 30_000): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      browser.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve();
    };
    const listener = (id: number, info: { status?: string }) => {
      if (id === tabId && info.status === 'complete') done();
    };
    const timer = setTimeout(done, timeoutMs);
    browser.tabs.onUpdated.addListener(listener);
    browser.tabs.get(tabId).then((t) => { if (t.status === 'complete') done(); }).catch(done);
  });
}

/** Every place Ferry keeps conversation data, cleared together. Abort messages go to pages still working. */
async function purge(scope: 'history' | 'records' | 'all', ids?: string[]) {
  const running = (await jobs.list()).filter((j) => !TERMINAL.has(j.status));
  const hit = scope === 'records' ? new Set(ids) : undefined;
  const r = await jobs.purge(hit);
  for (const j of running.filter((x) => r.cancelled.includes(x.id))) {
    if (j.targetTabId === undefined) continue;
    try { await browser.tabs.sendMessage(j.targetTabId, { type: 'ferry:abort', jobId: j.id }); } catch { /* page gone */ }
  }
  if (scope === 'records') await store.remove(ids!);
  else if (scope === 'history') await store.clearHistory();
  else await store.wipeAll();
  const all = await browser.storage.local.get(null);
  const extra = Object.keys(all).filter((k) => (scope !== 'records' && (k.startsWith('ferryStage:') || k.startsWith('draftOwner:'))) || (scope !== 'records' && (k === 'ferryCurrent' || k === 'ferryConversation' || k === 'ferryHistory')));
  if (scope === 'records' && ids!.includes((all.ferryCurrent as string) ?? '')) extra.push('ferryCurrent');
  if (scope === 'all') extra.push('ferrySettings');
  if (extra.length) await browser.storage.local.remove(extra);
  if (scope !== 'records') drafts.clear();
  return { ok: true, removedTransfers: r.removed.length, cancelled: r.cancelled.length };
}
