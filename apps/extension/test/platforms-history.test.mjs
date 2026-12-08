import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLATFORMS, MATCH_PATTERNS, platformById, platformByUrl, cleanTitle } from './.bundles/platforms.mjs';
import { saveCapture, readHistory, selectCapture, removeCapture, clearHistory, markFerried, CURRENT_KEY } from './.bundles/history.mjs';
import { estimateTokens, timeAgo, fmtTokens } from './.bundles/estimate.mjs';
import { overlayHtml } from './.bundles/overlay.mjs';
import { nextTheme, themeFrom } from './.bundles/theme.mjs';
import { continueOutcome } from './.bundles/strings.mjs';
import { continueRetry } from './.bundles/open-continue.mjs';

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

test('platformByUrl and cleanTitle', () => {
  assert.equal(platformByUrl('https://chatgpt.com/c/123')?.id, 'chatgpt');
  assert.equal(platformByUrl('https://www.kimi.com/chat/x')?.id, 'kimi');
  assert.equal(platformByUrl('https://example.com/'), undefined);
  assert.equal(platformByUrl(undefined), undefined);
  assert.equal(cleanTitle('帮我梳理财报 - ChatGPT'), '帮我梳理财报');
  assert.equal(cleanTitle('Claude'), null);
  for (const p of PLATFORMS) assert.equal(p.icon, `platforms/${p.id}.png`);
});

test('selectCapture moves the pick to the top; markFerried records the target', async () => {
  const kv = memKV();
  await saveCapture(kv, conv('a'));
  await saveCapture(kv, conv('b'));
  await selectCapture(kv, 'a');
  assert.deepEqual((await readHistory(kv)).map((e) => e.id), ['a', 'b']);
  await markFerried(kv, 'a', 'claude');
  assert.equal((await readHistory(kv))[0].ferriedTo, 'claude');
});

test('removeCapture drops the body and promotes the next one to current; clearHistory wipes all', async () => {
  const kv = memKV();
  await saveCapture(kv, conv('a'));
  await saveCapture(kv, conv('b'));
  await removeCapture(kv, 'b');
  assert.deepEqual((await readHistory(kv)).map((e) => e.id), ['a']);
  assert.equal('ferryConv:b' in kv.store, false);
  assert.equal(kv.store[CURRENT_KEY].manifest.conversationId, 'a');
  await removeCapture(kv, 'a');
  assert.equal(CURRENT_KEY in kv.store, false);
  await saveCapture(kv, conv('c'));
  await clearHistory(kv);
  assert.deepEqual(Object.keys(kv.store), []);
});

test('estimateTokens counts CJK per character and Latin per ~4 chars', () => {
  assert.equal(estimateTokens('你好世界'), 4);
  assert.equal(estimateTokens('abcdefgh'), 2);
  assert.equal(fmtTokens(250_000, 'en'), '250k');
  assert.equal(fmtTokens(125_000, 'zh'), '12.5 万');
});

test('timeAgo in both languages', () => {
  const now = Date.parse('2026-12-08T12:00:00Z');
  assert.equal(timeAgo('2026-12-08T11:59:30Z', now, 'zh'), '刚刚');
  assert.equal(timeAgo('2026-12-08T10:00:00Z', now, 'en'), '2h ago');
  assert.equal(timeAgo('2026-12-07T10:00:00Z', now, 'zh'), '昨天');
  assert.equal(timeAgo('not a date', now, 'en'), '');
});

test('theme cycles auto → dark → light', () => {
  assert.equal(themeFrom(undefined), 'auto');
  assert.equal(nextTheme('auto'), 'dark');
  assert.equal(nextTheme('light'), 'auto');
});

test('overlayHtml escapes text and marks step states', () => {
  const html = overlayHtml({ tone: 'busy', title: '<x>', steps: [{ label: 'a', state: 'done' }, { label: 'b', state: 'active' }], closeLabel: 'Close', brandIcon: 'i.png' });
  assert.match(html, /&lt;x&gt;/);
  assert.match(html, /class="st done"/);
  assert.match(html, /class="st active"/);
});

test('continueOutcome picks the right sentence', () => {
  assert.match(continueOutcome({ ok: true, formatUsed: 'paste' }, 'en'), /composer/);
  assert.match(continueOutcome({ ok: false, uploadFailed: true }, 'zh'), /拒收/);
  assert.match(continueOutcome(undefined, 'en'), /did not respond/);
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
