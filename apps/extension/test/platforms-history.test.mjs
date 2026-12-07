import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLATFORMS, MATCH_PATTERNS, platformById } from './.bundles/platforms.mjs';
import { saveCapture, readHistory, selectCapture, CURRENT_KEY } from './.bundles/history.mjs';
import { continueRetry } from './.bundles/open-continue.mjs';
import { recentHtml } from './.bundles/popup-view.mjs';

const ADAPTERS = ['chatgpt', 'claude', 'grok', 'deepseek', 'kimi', 'doubao', 'yuanbao', 'gemini'];

test('every adapter has a platform entry with https patterns and a new-chat page it matches', () => {
  for (const id of ADAPTERS) {
    const p = platformById(id);
    assert.ok(p, `missing platform ${id}`);
    assert.ok(p.patterns.length > 0);
    const host = new URL(p.newChatUrl).host;
    assert.ok(p.patterns.some((pat) => pat.includes(`//${host}/`)), `${id} newChatUrl host not in its patterns`);
  }
  assert.equal(PLATFORMS.length, ADAPTERS.length);
  assert.equal(new Set(MATCH_PATTERNS).size, MATCH_PATTERNS.length, 'no duplicate patterns');
});

function memKV() {
  const store = {};
  return {
    store,
    async get(k) { return k in store ? { [k]: store[k] } : {}; },
    async set(items) { Object.assign(store, items); },
    async remove(keys) { for (const k of [].concat(keys)) delete store[k]; },
  };
}
const conv = (id, n = 2) => ({ manifest: { conversationId: id, title: `t-${id}`, sourcePlatform: 'kimi', messageCount: n, exportedAt: '2026-12-07T00:00:00Z' }, messages: [] });

test('history keeps recent captures, newest first, capped, and evicts old bodies', async () => {
  const kv = memKV();
  for (let i = 1; i <= 4; i++) await saveCapture(kv, conv(`c${i}`), 3);
  const list = await readHistory(kv);
  assert.deepEqual(list.map((e) => e.id), ['c4', 'c3', 'c2']);
  assert.equal(kv.store[CURRENT_KEY].manifest.conversationId, 'c4');
  assert.equal('ferryConv:c1' in kv.store, false, 'evicted body removed');
  await saveCapture(kv, conv('c2', 5), 3);
  assert.deepEqual((await readHistory(kv)).map((e) => e.id), ['c2', 'c4', 'c3'], 're-capture moves to front, no duplicate');
});

test('selecting an earlier capture makes it current; a cleared one reports false', async () => {
  const kv = memKV();
  await saveCapture(kv, conv('a'));
  await saveCapture(kv, conv('b'));
  assert.equal(await selectCapture(kv, 'a'), true);
  assert.equal(kv.store[CURRENT_KEY].manifest.conversationId, 'a');
  assert.equal(await selectCapture(kv, 'zzz'), false);
});

test('recentHtml marks the current capture and escapes titles', () => {
  const html = recentHtml([{ id: 'x', title: '<b>hi</b>', platform: 'claude', messageCount: 3, exportedAt: '' }], 'x', 'zh');
  assert.match(html, /最近带走的对话/);
  assert.match(html, /&lt;b&gt;hi&lt;\/b&gt;/);
  assert.match(html, /当前/);
  assert.equal(recentHtml([], null, 'en'), '');
});

const noSleep = async () => {};

test('continueRetry retries while the page is not ready, then returns the result', async () => {
  let n = 0;
  const r = await continueRetry({ send: async () => { n++; if (n < 3) throw new Error('no receiver'); return { ok: true, archiveUploaded: true, promptPlaced: true }; }, sleep: noSleep });
  assert.equal(r.ok, true);
  assert.equal(n, 3);
});

test('continueRetry never retries after something was placed, or on a fatal error', async () => {
  let n = 0;
  const partial = await continueRetry({ send: async () => { n++; return { ok: false, archiveUploaded: true, promptPlaced: false }; }, sleep: noSleep });
  assert.equal(n, 1);
  assert.equal(partial.archiveUploaded, true);
  n = 0;
  await continueRetry({ send: async () => { n++; return { ok: false, fatal: true, error: 'nothing stored' }; }, sleep: noSleep });
  assert.equal(n, 1);
});

test('continueRetry gives up after the attempt budget', async () => {
  let n = 0;
  const r = await continueRetry({ send: async () => { n++; return undefined; }, sleep: noSleep }, 4);
  assert.equal(n, 4);
  assert.equal(r.ok, false);
});

test('continueRetry does not retry after the site rejected an upload', async () => {
  let n = 0;
  const r = await continueRetry({ send: async () => { n++; return { ok: false, uploadFailed: true, archiveUploaded: false, promptPlaced: false }; }, sleep: noSleep });
  assert.equal(n, 1);
  assert.equal(r.uploadFailed, true);
});
