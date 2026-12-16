import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildConversation, bytesToBase64 } from '../../core/dist/index.js';
import {
  JobStore, canTransition, deliver, reportCounts, reportOutcome, candidateFormats, uniqueNames,
  applySelection, selectMessages, compactLite, lengthInfo, splitRanges, turnsOf, estimateTokens, selectionStats,
  sanitizeDetail, toFerryError, errorText, ERRORS,
} from '../dist/index.js';

function memKV() {
  const store = new Map();
  return {
    store,
    async get(k) {
      const keys = Array.isArray(k) ? k : [k];
      const out = {};
      for (const key of keys) if (store.has(key)) out[key] = structuredClone(store.get(key));
      return out;
    },
    async set(items) { await new Promise((r) => setTimeout(r, Math.random() * 3)); for (const [k, v] of Object.entries(items)) store.set(k, structuredClone(v)); },
    async remove(keys) { for (const k of Array.isArray(keys) ? keys : [keys]) store.delete(k); },
  };
}

async function conv(id, n = 4, attach = []) {
  const msgs = [];
  for (let i = 0; i < n; i++) msgs.push({ role: i % 2 ? 'assistant' : 'user', content: `${id} message ${i + 1}` });
  const c = await buildConversation({ sourcePlatform: 'chatgpt', conversationId: id, title: `Chat ${id}`, messages: msgs });
  attach.forEach((a, i) => {
    const ref = { id: `att-${i}`, filename: a.name, mimeType: a.type ?? 'text/plain', byteSize: a.bytes ? a.bytes.length : null };
    if (a.bytes) {
      ref.archivePath = `attachments/${String(i + 1).padStart(3, '0')}-${a.name}`;
      c.files = { ...(c.files ?? {}), [ref.archivePath]: bytesToBase64(a.bytes) };
    }
    c.messages[a.at ?? 0].attachments.push(ref);
  });
  return c;
}

let seq = 0;
const ids = () => `job${++seq}`;

test('jobs: A, B and C transferred at once each reach their own target tab', async () => {
  const kv = memKV();
  const store = new JobStore(kv, Date.now, ids);
  const [a, b, c] = await Promise.all([conv('A'), conv('B', 6), conv('C', 2)]);
  // Started back to back, as three quick clicks would.
  const jobs = await Promise.all([a, b, c].map((cv, i) => store.create({ captureId: cv.manifest.conversationId, sourcePlatform: 'chatgpt', targetPlatform: ['claude', 'gemini', 'kimi'][i], snapshot: cv, title: cv.manifest.title })));
  // Tabs open in a different order than the clicks.
  await Promise.all([store.bindTarget(jobs[2].id, 303), store.bindTarget(jobs[0].id, 101), store.bindTarget(jobs[1].id, 202)]);
  // Meanwhile the user picks another record and a new capture replaces "current": jobs must not care.
  const claims = await Promise.all([
    store.claim(jobs[1].id, 202, 'gemini'),
    store.claim(jobs[2].id, 303, 'kimi'),
    store.claim(jobs[0].id, 101, 'claude'),
  ]);
  assert.deepEqual(claims.map((r) => r.ok), [true, true, true]);
  assert.equal(claims[0].snapshot.manifest.conversationId, 'B');
  assert.equal(claims[0].snapshot.messages.length, 6);
  assert.equal(claims[1].snapshot.manifest.conversationId, 'C');
  assert.equal(claims[2].snapshot.manifest.conversationId, 'A');
  assert.equal(claims[2].snapshot.messages[0].content, 'A message 1');
});

test('jobs: snapshot is frozen at creation; later changes to the source object do not leak in', async () => {
  const store = new JobStore(memKV(), Date.now, ids);
  const cv = await conv('X');
  const job = await store.create({ captureId: 'X', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: cv });
  cv.messages[0].content = 'edited later';
  cv.messages.push({ ...cv.messages[0], id: 'extra' });
  const snap = await store.snapshot(job.id);
  assert.equal(snap.messages[0].content, 'X message 1');
  assert.equal(snap.messages.length, 4);
});

test('jobs: a second claim (retry racing, reload) is refused, so nothing uploads twice', async () => {
  const store = new JobStore(memKV(), Date.now, ids);
  const job = await store.create({ captureId: 'X', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('X') });
  await store.bindTarget(job.id, 5);
  const [r1, r2] = await Promise.all([store.claim(job.id, 5, 'claude'), store.claim(job.id, 5, 'claude')]);
  assert.equal([r1, r2].filter((r) => r.ok).length, 1);
  assert.equal([r1, r2].find((r) => !r.ok).code, 'ALREADY_DELIVERED');
});

test('jobs: wrong platform or wrong tab gets nothing', async () => {
  const store = new JobStore(memKV(), Date.now, ids);
  const job = await store.create({ captureId: 'X', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('X') });
  await store.bindTarget(job.id, 5);
  assert.deepEqual(await store.claim(job.id, 5, 'gemini'), { ok: false, code: 'TARGET_MISMATCH' });
  assert.deepEqual(await store.claim(job.id, 6, 'claude'), { ok: false, code: 'TARGET_MISMATCH' });
  assert.equal((await store.claim(job.id, 5, 'claude')).ok, true);
});

test('jobs: cancel, closed tab, timeout after restart, and retry on the same snapshot', async () => {
  let now = 1_000_000;
  const kv = memKV();
  const store = new JobStore(kv, () => now, ids);
  const a = await store.create({ captureId: 'A', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('A') });
  const b = await store.create({ captureId: 'B', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('B') });
  const c = await store.create({ captureId: 'C', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('C') });
  await store.bindTarget(a.id, 1);
  await store.bindTarget(b.id, 2);
  await store.cancel(c.id);
  assert.deepEqual(await store.claim(c.id, undefined, 'claude'), { ok: false, code: 'TRANSFER_CANCELLED' });
  assert.deepEqual(await store.onTabClosed(1), [a.id]);
  assert.equal((await store.get(a.id)).status, 'cancelled');
  // The service worker sleeps; a fresh store over the same storage recovers.
  now += 10 * 60_000;
  const revived = new JobStore(kv, () => now, ids);
  const { timedOut } = await revived.recover();
  assert.deepEqual(timedOut, [b.id]);
  assert.equal((await revived.get(b.id)).error.code, 'TRANSFER_TIMEOUT');
  // Retry gets a new job with the same frozen data.
  const r = await revived.retry(b.id);
  assert.notEqual(r.id, b.id);
  assert.equal(r.retryOf, b.id);
  assert.equal((await revived.snapshot(r.id)).manifest.conversationId, 'B');
});

test('jobs: finished states are final; sweep removes old finished jobs and keeps running ones', async () => {
  let now = 0;
  const store = new JobStore(memKV(), () => now, ids);
  const done = await store.create({ captureId: 'A', sourcePlatform: 'x', targetPlatform: 'claude', snapshot: { a: 1 } });
  const running = await store.create({ captureId: 'B', sourcePlatform: 'x', targetPlatform: 'claude', snapshot: { b: 1 } });
  await store.update(done.id, { status: 'opening' });
  await store.update(done.id, { status: 'uploading' });
  await store.finish(done.id, { ok: true });
  assert.equal((await store.update(done.id, { status: 'uploading' })).status, 'ready');
  assert.equal(canTransition('failed', 'ready'), false);
  assert.equal(canTransition('opening', 'uploading'), true);
  now = 2 * 24 * 3600_000;
  assert.deepEqual(await store.sweep(), [done.id]);
  assert.equal(await store.snapshot(done.id), undefined);
  assert.ok(await store.get(running.id));
  assert.deepEqual([...(await store.busyCaptures())], ['B']);
});

// ---------- delivery ----------

function page({ accept = '*/*', upload = 'submitted', verify = 'accepted', perFormat = {}, multiple = true, composer = true, draft = '' } = {}) {
  const log = { uploads: [], placed: null, draftKept: false };
  return {
    log,
    hooks: {
      inputs: () => (accept === null ? [] : [{ disabled: false, visible: false, accept }]),
      async upload(file, extras) {
        log.uploads.push({ name: file.name, extras: extras.map((x) => x.name) });
        const fmt = file.name.endsWith('.zip') ? 'zip' : file.name.endsWith('.md') ? 'md' : 'txt';
        const outcome = perFormat[fmt]?.upload ?? upload;
        return { outcome, extras: outcome === 'submitted' && multiple ? extras.map((x) => x.key) : [] };
      },
      async verify(name) {
        const fmt = name.endsWith('.zip') ? 'zip' : name.endsWith('.md') ? 'md' : 'txt';
        return perFormat[fmt]?.verify ?? verify;
      },
      async place(text) {
        if (!composer) return { placed: false };
        log.placed = draft ? `${draft}\n\n${text}` : text;
        return { placed: true, draftKept: Boolean(draft) };
      },
    },
  };
}

const bytes = (s) => new TextEncoder().encode(s);

test('delivery: zip accepted, attachments travel inside the archive; unread ones are undelivered', async () => {
  const c = await conv('Z', 4, [{ name: 'a.txt', bytes: bytes('aaa') }, { name: 'gone.pdf', at: 1 }]);
  const p = page();
  const r = await deliver(c, p.hooks, { lang: 'en' });
  assert.equal(r.target.format, 'zip');
  assert.equal(r.target.fileState, 'accepted');
  const [a, gone] = r.target.attachments;
  assert.deepEqual([a.state, a.via], ['accepted', 'archive']);
  assert.deepEqual([gone.state, gone.reason, gone.read], ['undelivered', 'not-read', false]);
  assert.equal(reportOutcome(r), 'partial');
  const n = reportCounts(r);
  assert.deepEqual([n.attachmentsTotal, n.attachmentsSaved, n.delivered, n.failed, n.messagesPlaced], [2, 1, 1, 1, 4]);
});

test('delivery: text-only paste never claims an attachment was delivered, even when it is in the local archive', async () => {
  const c = await conv('P', 2, [{ name: 'a.txt', bytes: bytes('aaa') }]);
  const p = page({ accept: null });
  const r = await deliver(c, p.hooks);
  assert.equal(r.target.format, 'paste');
  assert.equal(r.target.attachments[0].saved, true);
  assert.equal(r.target.attachments[0].state, 'undelivered');
  assert.equal(r.target.attachments[0].reason, 'text-only');
  assert.equal(reportOutcome(r), 'partial');
  assert.match(p.log.placed, /P message 1/);
});

test('delivery: zip refused by type falls back to Markdown, then TXT, with files alongside', async () => {
  const c = await conv('F', 2, [{ name: 'pic.png', type: 'image/png', bytes: bytes('png') }]);
  const p = page({ perFormat: { zip: { upload: 'format-rejected' }, md: { verify: 'format-rejected' } } });
  const r = await deliver(c, p.hooks);
  assert.deepEqual(p.log.uploads.map((u) => u.name), ['F.aictx.zip', 'F.transcript.md', 'F.transcript.txt']);
  assert.equal(r.target.format, 'transcript-txt');
  assert.deepEqual(r.target.attachments.map((a) => [a.state, a.via]), [['accepted', 'file']]);
  assert.deepEqual(r.target.tried.map((t) => t.outcome), ['format-rejected', 'format-rejected', 'accepted', 'placed']);
});

test('delivery: a site that refuses files (signed out) goes straight to text and says why', async () => {
  const c = await conv('L', 2, [{ name: 'a.txt', bytes: bytes('a') }]);
  const p = page({ verify: 'not-logged-in' });
  const r = await deliver(c, p.hooks);
  assert.equal(p.log.uploads.length, 1, 'no second upload attempt after a site rejection');
  assert.equal(r.target.format, 'paste');
  assert.equal(r.target.error.code, 'NOT_LOGGED_IN');
  assert.equal(r.target.attachments[0].reason, 'site-rejected');
});

test('delivery: an upload still processing is "submitted" (pending), never "accepted"', async () => {
  const c = await conv('S', 2, [{ name: 'a.txt', bytes: bytes('a') }]);
  const r = await deliver(c, page({ verify: 'pending' }).hooks);
  assert.equal(r.target.fileState, 'submitted');
  assert.equal(r.target.attachments[0].state, 'submitted');
  assert.equal(reportOutcome(r), 'pending');
  assert.equal(r.target.error.code, 'VERIFICATION_UNKNOWN');
});

test('delivery: two files with the same name keep separate identities', async () => {
  const c = await conv('D', 4, [{ name: 'image.png', type: 'image/png', bytes: bytes('one') }, { name: 'image.png', type: 'image/png', bytes: bytes('two'), at: 2 }]);
  const p = page({ accept: '.md,image/*' });
  const r = await deliver(c, p.hooks);
  assert.deepEqual(p.log.uploads[0].extras, ['image.png', 'image (2).png']);
  const keys = r.target.attachments.map((a) => a.key);
  assert.equal(new Set(keys).size, 2);
  assert.deepEqual(uniqueNames([{ key: 'a', name: 'x' }, { key: 'b', name: 'x' }, { key: 'c', name: 'X' }]).get('c'), 'X (3)');
});

test('delivery: an existing draft is kept, and no composer means COMPOSER_NOT_FOUND', async () => {
  const c = await conv('K', 2);
  const p = page({ accept: null, draft: 'my own notes' });
  const r = await deliver(c, p.hooks);
  assert.equal(r.target.draftKept, true);
  assert.match(p.log.placed, /^my own notes\n\n/);
  const none = await deliver(c, page({ accept: null, composer: false }).hooks);
  assert.equal(none.target.error.code, 'COMPOSER_NOT_FOUND');
  assert.equal(reportOutcome(none), 'failed');
  assert.equal(none.target.messagesPlaced, 0);
});

test('delivery: candidate formats follow the page inputs', () => {
  assert.deepEqual(candidateFormats([{ disabled: false, visible: true, accept: 'image/*' }]), ['paste']);
  assert.deepEqual(candidateFormats([{ disabled: false, visible: true, accept: '.md,.txt' }]), ['transcript-md', 'transcript-txt', 'paste']);
  assert.deepEqual(candidateFormats([]), ['paste']);
});

test('delivery: excluded attachments are reported as excluded', async () => {
  const c = await conv('E', 2, [{ name: 'a.txt', bytes: bytes('a') }]);
  const { conv: sel } = applySelection(c, { mode: 'all', attachments: false });
  const r = await deliver(sel, page().hooks);
  assert.equal(r.target.attachments[0].state, 'excluded');
  assert.equal(sel.files, undefined);
});

// ---------- selection ----------

test('selection: last N turns, ranges, roles, picks and exclusions', async () => {
  const c = await conv('T', 10);
  assert.equal(turnsOf(c.messages).length, 5);
  assert.deepEqual(selectMessages(c, { mode: 'last', lastTurns: 2 }).map((m) => m.content), ['T message 7', 'T message 8', 'T message 9', 'T message 10']);
  assert.equal(selectMessages(c, { mode: 'range', from: 3, to: 5 }).length, 3);
  assert.equal(selectMessages(c, { mode: 'from', fromId: 'm9' }).length, 2);
  assert.equal(selectMessages(c, { mode: 'all', roles: 'user' }).length, 5);
  assert.equal(selectMessages(c, { mode: 'pick', pick: ['m1', 'm4'] }).length, 2);
  assert.equal(selectMessages(c, { mode: 'all', exclude: ['m1'] }).length, 9);
  const { conv: sel } = applySelection(c, { mode: 'range', from: 3, to: 4 });
  assert.equal(sel.manifest.messageCount, 2);
  assert.equal(sel.messages[0].parentId, null);
  assert.equal(c.messages.length, 10, 'original untouched');
});

test('selection: lite compaction trims whitespace and repeats but keeps code', async () => {
  const msgs = [
    { id: 'a', parentId: null, role: 'user', content: 'Hello   \n\n\n\nworld', createdAt: null, attachments: [], checksumSha256: '' },
    { id: 'b', parentId: 'a', role: 'assistant', content: '```\nx  \n\n\n\ny\n```', createdAt: null, attachments: [], checksumSha256: '' },
    { id: 'c', parentId: 'b', role: 'assistant', content: '```\nx  \n\n\n\ny\n```', createdAt: null, attachments: [], checksumSha256: '' },
    { id: 'd', parentId: 'c', role: 'user', content: '> Hello\nthanks', createdAt: null, attachments: [], checksumSha256: '' },
    { id: 'e', parentId: 'd', role: 'assistant', content: '   ', createdAt: null, attachments: [], checksumSha256: '' },
  ];
  const r = compactLite(msgs);
  assert.deepEqual(r.messages.map((m) => m.content), ['Hello\n\nworld', '```\nx  \n\n\n\ny\n```', 'thanks']);
  assert.equal(r.dropped, 2);
});

test('length: estimate, levels, split into parts at turn boundaries, live stats', async () => {
  assert.equal(estimateTokens('你好'), 2);
  assert.equal(estimateTokens('abcdefgh'), 2);
  const c = await conv('Long', 6);
  c.messages.forEach((m) => { m.content = 'x'.repeat(40_000); });
  const info = lengthInfo(c);
  assert.equal(info.tokens, 60_000);
  assert.equal(info.level, 'long');
  const parts = splitRanges(c, 25_000);
  assert.deepEqual(parts.map((p) => [p.from, p.to]), [[1, 2], [3, 4], [5, 6]]);
  const st = selectionStats(c, { mode: 'last', lastTurns: 1 });
  assert.equal(st.messages, 2);
  assert.equal(st.tokens, 20_000);
});

// ---------- errors ----------

test('errors: every code has both languages and a fix; details are redacted', () => {
  for (const [code, info] of Object.entries(ERRORS)) {
    assert.ok(info.zh.title && info.zh.fix && info.en.title && info.en.fix, code);
  }
  const d = sanitizeDetail('Error: GET https://x.com/a?token=abcdef123&x=1 failed for me@mail.com with sk-ABCDEFGHIJKLMNOP\nstack...');
  assert.doesNotMatch(d, /abcdef123|me@mail\.com|sk-ABCDEF|stack/);
  assert.equal(toFerryError(new Error('QuotaExceededError: exceeded the quota')).code, 'STORAGE_FULL');
  assert.equal(toFerryError(new Error('Could not establish connection. Receiving end does not exist.')).code, 'TARGET_NOT_READY');
  assert.equal(errorText({ code: 'UPLOAD_REJECTED' }, 'zh').retryable, true);
});

// ---------------------------------------------------------------- 0.3: data lifecycle, cancellation, recovery

test('lifecycle: with no history kept, the frozen copy is deleted the moment the job ends (done, failed or cancelled)', async () => {
  const kv = memKV();
  const store = new JobStore(kv, () => 1, ids);
  const mk = async (id) => store.create({ captureId: id, sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv(id), keepSnapshot: false });
  const a = await mk('A'); const b = await mk('B'); const c = await mk('C');
  await store.bindTarget(a.id, 1);
  assert.equal((await store.claim(a.id, 1, 'claude')).ok, true);
  await store.finish(a.id, { ok: 1 });
  await store.fail(b.id, { code: 'NETWORK' });
  await store.cancel(c.id);
  for (const j of [a, b, c]) assert.equal(kv.store.has(`ferrySnap:${j.id}`), false, `snapshot of ${j.captureId} left behind`);
  // Retry has nothing to work from, and says so instead of inventing data.
  assert.equal(await store.retry(b.id), undefined);
  // With the default (keep), the copy stays for Retry.
  const d = await store.create({ captureId: 'D', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('D') });
  await store.cancel(d.id);
  assert.equal(kv.store.has(`ferrySnap:${d.id}`), true);
});

test('lifecycle: purge by record removes only those jobs; purge all leaves no snapshot; running jobs become cancelled tombstones', async () => {
  const kv = memKV();
  const store = new JobStore(kv, () => 5, ids);
  const a = await store.create({ captureId: 'A', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('A'), status: 'packing' });
  const b = await store.create({ captureId: 'B', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('B') });
  const c = await store.create({ captureId: 'C', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('C') });
  assert.equal((await store.finish(a.id, {})).status, 'ready');
  await store.bindTarget(c.id, 7);
  assert.equal((await store.claim(c.id, 7, 'claude')).ok, true); // C is mid-delivery
  const r1 = await store.purge(new Set(['A']));
  assert.deepEqual(r1.removed, [a.id]);
  assert.equal(kv.store.has(`ferryJob:${a.id}`), false);
  assert.equal(kv.store.has(`ferrySnap:${b.id}`), true);
  const r2 = await store.purge();
  assert.deepEqual(new Set(r2.cancelled), new Set([b.id, c.id]));
  assert.equal([...kv.store.keys()].filter((k) => k.startsWith('ferrySnap:')).length, 0);
  // The page still working on C learns it was cancelled (not "missing"), and its late report changes nothing.
  assert.equal(await store.alive(c.id), false);
  assert.equal((await store.get(c.id)).status, 'cancelled');
  assert.equal((await store.get(c.id)).title, null);
  assert.equal((await store.finish(c.id, { late: true })).status, 'cancelled');
});

test('cancel: a late success report never overrides cancelled', async () => {
  const store = new JobStore(memKV(), () => 1, ids);
  const j = await store.create({ captureId: 'A', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('A') });
  await store.bindTarget(j.id, 3);
  await store.claim(j.id, 3, 'claude');
  await store.cancel(j.id);
  const after = await store.finish(j.id, { version: 1 });
  assert.equal(after.status, 'cancelled');
  assert.equal(after.report, undefined);
});

test('cancel: an aborted delivery uploads and types nothing more, and says what already reached the page', async () => {
  const c = await conv('A', 4, [{ name: 'notes.md', bytes: new TextEncoder().encode('# hi') }]);
  const p = page({ accept: '.md,.txt' });
  const ctl = new AbortController();
  // Cancel arrives right after the first upload was handed over.
  const realUpload = p.hooks.upload;
  p.hooks.upload = async (...a) => { const r = await realUpload(...a); ctl.abort(); return r; };
  await assert.rejects(deliver(c, p.hooks, { signal: ctl.signal }), (e) => e.code === 'TRANSFER_CANCELLED' && e.progress.filesSubmitted.length >= 1 && e.progress.textPlaced === false);
  assert.equal(p.log.placed, null);
});

test('cancel: the background saying "not alive" stops delivery before anything is placed', async () => {
  const c = await conv('A');
  const p = page();
  const ctl = new AbortController();
  await assert.rejects(deliver(c, p.hooks, { signal: ctl.signal, alive: async () => false }), (e) => e.code === 'TRANSFER_CANCELLED' && e.progress.filesSubmitted.length === 0);
  assert.equal(p.log.uploads.length, 0);
  assert.equal(p.log.placed, null);
});

test('recovery: unclaimed jobs resume, claimed ones become "check the tab" (never re-run), stale ones time out', async () => {
  let now = 1_000;
  const kv = memKV();
  const s1 = new JobStore(kv, () => now, ids);
  const fresh = await s1.create({ captureId: 'F', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('F'), status: 'packing' });
  const opened = await s1.create({ captureId: 'O', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('O') });
  await s1.bindTarget(opened.id, 4);
  const claimed = await s1.create({ captureId: 'C', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('C') });
  await s1.bindTarget(claimed.id, 5);
  await s1.claim(claimed.id, 5, 'claude');
  const old = await s1.create({ captureId: 'S', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('S') });
  now += 30_000;
  await s1.update(fresh.id, {}); await s1.update(opened.id, {});
  // `old` did not move for 4 minutes; restart.
  now += 4 * 60_000 - 30_000;
  await s1.update(fresh.id, {}); await s1.update(opened.id, {}); await s1.update(claimed.id, {});
  const s2 = new JobStore(kv, () => now, ids);
  const r = await s2.recover();
  assert.deepEqual(new Set(r.resumable.map((j) => j.id)), new Set([fresh.id, opened.id]));
  assert.deepEqual(r.uncertain, [claimed.id]);
  assert.deepEqual(r.timedOut, [old.id]);
  const u = await s2.get(claimed.id);
  assert.equal(u.status, 'failed');
  assert.equal(u.error.code, 'VERIFICATION_UNKNOWN');
  assert.equal(u.uncertain, true);
  // A resumed job can still be claimed exactly once.
  assert.equal((await s2.claim(opened.id, 4, 'claude')).ok, true);
  assert.equal((await s2.claim(opened.id, 4, 'claude')).ok, false);
  // A restart with no snapshot left (deleted by a purge) does not resume a ghost.
  const g = await s2.create({ captureId: 'G', sourcePlatform: 'chatgpt', targetPlatform: 'claude', snapshot: await conv('G') });
  kv.store.delete(`ferrySnap:${g.id}`);
  const r2 = await new JobStore(kv, () => now, ids).recover();
  assert.deepEqual(r2.timedOut, [g.id]);
});

test('changing to no history revokes old retries and drops live copies at terminal state', async () => {
  const jobs = new JobStore(memKV(), Date.now, ids);
  const make = () => jobs.create({ captureId: 'same', sourcePlatform:'kimi', targetPlatform:'claude', snapshot:{text:'private'} });
  const a = await make(), b = await make();
  await jobs.cancel(a.id);
  await jobs.forgetCopies();
  assert.equal(await jobs.retry(a.id), undefined);
  assert.ok(await jobs.snapshot(b.id));
  await jobs.cancel(b.id);
  assert.equal(await jobs.snapshot(b.id), undefined);
});
