import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectFullHistory, mergeSnapshot, captureWarnings } from '../dist/index.js';

const mk = (n) => Array.from({ length: n }, (_, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content: `msg ${i + 1}` }));
const m = (arr) => arr.map((x) => x.content);

test('mergeSnapshot joins overlapping windows and keeps real repeats', () => {
  const all = mk(10);
  all[4] = { role: 'user', content: '继续' };
  all[6] = { role: 'user', content: '继续' };
  let acc = [];
  for (const [a, b] of [[0, 4], [3, 7], [6, 10]]) acc = mergeSnapshot(acc, all.slice(a, b));
  assert.deepEqual(m(acc), m(all));
});

// Virtualized list: only 6 rows exist in the DOM at a time, 30 rows total, 40px each, viewport 240px.
function virtual(total, { lazy = 0 } = {}) {
  let loaded = total - lazy; // rows currently known (older rows load when scrolled to top)
  const rows = mk(total);
  const state = { top: lazy ? (loaded * 40 - 240) : 0 };
  const offset = () => total - loaded; // index of first known row
  const hooks = {
    snapshot() {
      const first = Math.floor(state.top / 40);
      return rows.slice(offset() + first, offset() + first + 6);
    },
    metrics: () => ({ top: state.top, height: loaded * 40, view: 240 }),
    scrollTo(t) {
      state.top = Math.max(0, t);
      if (lazy && state.top === 0 && loaded < total) { const add = Math.min(10, total - loaded); loaded += add; state.top = add * 40; }
    },
    sleep: async () => {},
  };
  return { hooks, rows };
}

test('virtualized list: all 30 messages captured in order, stable, top reached', async () => {
  const { hooks, rows } = virtual(30);
  const r = await collectFullHistory(hooks, { settleMs: 0 });
  assert.deepEqual(m(r.messages), m(rows));
  assert.equal(r.reachedTop, true);
  assert.equal(r.stable, true);
});

test('lazy-loaded history: scrolling up loads older turns until the top (the 8-of-14 case)', async () => {
  const { hooks, rows } = virtual(14, { lazy: 6 });
  const r = await collectFullHistory(hooks, { settleMs: 0 });
  assert.equal(r.messages.length, 14);
  assert.deepEqual(m(r.messages), m(rows));
});

test('a list that never settles is flagged, not reported as complete', async () => {
  let grow = 0;
  const hooks = {
    snapshot: () => mk(3 + grow),
    metrics: () => ({ top: 0, height: 200 + grow * 40, view: 200 }),
    scrollTo() { grow++; },
    sleep: async () => {},
  };
  const r = await collectFullHistory(hooks, { settleMs: 0, maxUpPasses: 5, maxDownSteps: 3 });
  assert.equal(r.reachedTop, false);
  assert.ok(captureWarnings(r.messages, r).length >= 1);
});

test('warnings: role imbalance is reported', () => {
  const w = captureWarnings([{ role: 'user' }, { role: 'user' }, { role: 'user' }, { role: 'assistant' }]);
  assert.equal(w.length, 1);
  assert.match(w[0], /3 user vs 1 assistant/);
  assert.deepEqual(captureWarnings(mk(8)), []);
});

test('captureWarnings honors lang', () => {
  const zh = captureWarnings([{ role: 'user' }, { role: 'user' }, { role: 'user' }, { role: 'assistant' }], undefined, 'zh');
  assert.match(zh[0], /数量对不上/);
  assert.doesNotMatch(zh[0], /user vs/);
  const en = captureWarnings([{ role: 'user' }, { role: 'user' }, { role: 'user' }, { role: 'assistant' }], undefined, 'en');
  assert.match(en[0], /3 user vs 1 assistant/);
  assert.doesNotMatch(en[0], /数量对不上/);
});

test('a container that will not scroll stops early instead of running to the deadline', async () => {
  const rows = mk(8);
  let t = 0;
  const hooks = {
    snapshot: () => rows,
    metrics: () => ({ top: 0, height: 2000, view: 600 }),
    scrollTo() {},
    sleep: async (ms) => { t += ms; },
  };
  const r = await collectFullHistory(hooks, { settleMs: 350, now: () => t });
  assert.equal(r.truncatedByTime, false);
  assert.ok(t < 10_000, `took ${t}ms of simulated time`);
  assert.equal(r.messages.length, 8);
  assert.equal(r.reachedBottom, false);
  const w = captureWarnings(r.messages, r, 'zh');
  assert.ok(w.some((x) => x.includes('最底部')));
  assert.ok(!w.some((x) => x.includes('超时')));
});
