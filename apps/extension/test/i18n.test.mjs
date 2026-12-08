import { test } from 'node:test';
import assert from 'node:assert/strict';
import { S, langFrom, fieldLabel, detailLabel } from './.bundles/strings.mjs';
import { renderPopup, receiptModel } from './.bundles/popup-view.mjs';

test('langFrom: stored choice wins, else browser UI language', () => {
  assert.equal(langFrom('en-US', 'zh'), 'zh');
  assert.equal(langFrom('zh-CN', undefined), 'zh');
  assert.equal(langFrom('zh-TW', undefined), 'zh');
  assert.equal(langFrom('en-US', undefined), 'en');
  assert.equal(langFrom('fr-FR', undefined), 'en');
  assert.equal(langFrom(undefined, undefined), 'en');
});

test('every UI string has both languages', () => {
  for (const [key, v] of Object.entries(S)) {
    assert.ok(v.zh !== undefined && v.en !== undefined, `missing language on ${key}`);
  }
});const baseState = (lang, over = {}) => ({
  lang, theme: 'auto', version: '0.1.0', view: 'home', page: { platform: 'chatgpt', title: 'Q3 <earnings>' },
  current: null, target: 'claude', lastTarget: 'claude', busy: null, receipt: null, recent: [], notice: null,
  menuOpen: false, confirmClear: false, shortcut: 'Alt+Shift+F', now: Date.parse('2026-12-08T03:00:00Z'), ...over,
});

test('renderPopup: one language per render, escaped page title, one-step take-and-go', () => {
  const zh = renderPopup(baseState('zh'));
  assert.match(zh, /带走，在 Claude 继续/);
  assert.match(zh, /Q3 &lt;earnings&gt;/);
  assert.doesNotMatch(zh, /Take it to/);
  const en = renderPopup(baseState('en'));
  assert.match(en, /Take it to Claude/);
  assert.doesNotMatch(en, /带走/);
});

test('renderPopup: unsupported page with no capture disables the main button', () => {
  const html = renderPopup(baseState('en', { page: null }));
  assert.match(html, /<button class="cta" disabled>Open an AI chat first/);
  assert.match(html, /data-act="take" disabled/);
});

test('renderPopup: unsupported page with a capture offers to continue with it', () => {
  const html = renderPopup(baseState('zh', { page: null, current: { id: 'a', title: '西湖', platform: 'gemini', messageCount: 12, approxTokens: 900 } }));
  assert.match(html, /data-act="open">打开 Claude 继续/);
  assert.match(html, /将使用最近带走的对话/);
});

test('renderPopup: all eight targets, the chosen one checked; theme attribute applied', () => {
  const html = renderPopup(baseState('en', { theme: 'dark', target: 'kimi' }));
  assert.equal((html.match(/data-act="target"/g) || []).length, 8);
  assert.match(html, /data-id="kimi" role="radio" aria-checked="true"/);
  assert.match(html, /data-theme="dark"/);
});

test('renderPopup: recent list shows time, where it went, and a remove button', () => {
  const recent = [{ id: 'x', title: '<b>hi</b>', platform: 'gemini', messageCount: 3, exportedAt: '2026-12-08T01:00:00Z', ferriedTo: 'kimi' }];
  const html = renderPopup(baseState('zh', { recent, current: { id: 'x', title: 'hi', platform: 'gemini', messageCount: 3, approxTokens: 10 } }));
  assert.match(html, /&lt;b&gt;hi&lt;\/b&gt;/);
  assert.match(html, /已渡到 Kimi/);
  assert.match(html, /2 小时前/);
  assert.match(html, /data-act="remove" data-id="x"/);
  assert.match(html, /ri cur/);
});

const sampleReceipt = {
  platform: 'kimi',
  manifest: { messageCount: 8, attachmentCount: 0, title: 't' },
  branchCount: 0,
  archiveBytes: 12_000,
  rawIncluded: true,
  report: {
    totals: { preserved: 9, converted: 1, lost: 0, notProvided: 9, rawRetained: 0, unobservable: 1 },
    fields: [{ field: 'title', status: 'not-provided', detail: 'source did not provide a title' }, { field: 'branches', status: 'unobservable', detail: 'this adapter cannot see branches; the source may have some' }],
    messages: [
      { messageId: 'm1', fields: [{ field: 'timestamp', status: 'not-provided', detail: 'source did not provide a timestamp' }, { field: 'content', status: 'converted', detail: 'html → markdown' }] },
      { messageId: 'm2', fields: [{ field: 'timestamp', status: 'not-provided', detail: 'source did not provide a timestamp' }] },
    ],
  },
  warnings: ['没能滚到对话最顶部,更早的消息可能没读到'],
};

test('receiptModel: fields the source never had are left out entirely', () => {
  const m = receiptModel(sampleReceipt, 'zh');
  assert.equal(m.percent, 100);
  assert.equal(m.totals.all, 10);
  assert.equal(m.rows.find((r) => r.label === '时间戳'), undefined);
  assert.ok(m.rows.every((r) => r.chip !== 'missing' && r.chip !== 'unseen'));
  assert.equal(m.rows[0].chip, 'converted');
  const zh = renderPopup(baseState('zh', { view: 'receipt', receipt: sampleReceipt }));
  assert.doesNotMatch(zh, /来源未提供|看不到|未提供/);
  const lossy = receiptModel({ ...sampleReceipt, report: { ...sampleReceipt.report, totals: { ...sampleReceipt.report.totals, lost: 5 } } }, 'en');
  assert.ok(lossy.percent < 100);
  const lostView = renderPopup(baseState('zh', { view: 'receipt', receipt: { ...sampleReceipt, warnings: undefined, report: { ...sampleReceipt.report, totals: { ...sampleReceipt.report.totals, lost: 1 } } } }));
  assert.match(lostView, /已捕获，1 项没带上/);
  assert.doesNotMatch(lostView, /已捕获并校验/);
});

test('receipt view: single language, warnings and raw note shown', () => {
  const zh = renderPopup(baseState('zh', { view: 'receipt', receipt: sampleReceipt }));
  // Warnings present: the header and ring must not claim a clean, complete capture.
  assert.match(zh, /已捕获，可能不完整/);
  assert.match(zh, /可能不全/);
  assert.doesNotMatch(zh, /已捕获并校验|无丢失/);
  assert.match(zh, /这次读取可能不完整/);
  assert.match(zh, /存档含平台原始响应/);
  assert.doesNotMatch(zh, /Captured/);
  const en = renderPopup(baseState('en', { view: 'receipt', receipt: sampleReceipt }));
  assert.match(en, /Captured, may be partial/);
  assert.doesNotMatch(en, /已捕获/);
  const clean = renderPopup(baseState('zh', { view: 'receipt', receipt: { ...sampleReceipt, warnings: undefined } }));
  assert.match(clean, /已捕获并校验/);
});

test('the source platform tile is marked unavailable as a target', () => {
  const html = renderPopup(baseState('zh', { view: 'receipt', receipt: sampleReceipt, page: { platform: 'gemini', title: 't' }, current: { id: 'a', title: 't', platform: 'gemini', messageCount: 8, approxTokens: 10 } }));
  assert.match(html, /class="tg self"[^>]*data-id="gemini"[^>]*aria-disabled="true"/);
});

test('receipt view: long chats get a heads-up', () => {
  const html = renderPopup(baseState('en', { view: 'receipt', receipt: sampleReceipt, current: { id: 'a', title: 't', platform: 'kimi', messageCount: 8, approxTokens: 250_000 } }));
  assert.match(html, /This chat is long \(~250k tokens\)/);
});



test('fieldLabel/detailLabel translate known report tokens', () => {
  assert.equal(fieldLabel('timestamp', 'zh'), '时间戳');
  assert.equal(fieldLabel('attachment:report.pdf', 'zh'), '附件 · report.pdf');
  assert.equal(detailLabel('source did not provide a title', 'zh'), '来源没有提供标题');
  assert.equal(detailLabel('3 branch(es) archived', 'zh'), '已存档 3 条分支');
  assert.equal(fieldLabel('timestamp', 'en'), 'timestamp');
});

