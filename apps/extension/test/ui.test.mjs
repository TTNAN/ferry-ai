import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLATFORMS } from './.bundles/platforms.mjs';
import { readSettings, writeSettings, orderTargets, defaultTarget, pushRecent, resolvedLang, DEFAULTS } from './.bundles/settings.mjs';
import { parseToBackground, parseToContent } from './.bundles/messages.mjs';
import { T } from './.bundles/text.mjs';
import { S, deliveryLine } from './.bundles/strings.mjs';
import { renderPopup, receiptHtml, receiptStatus } from './.bundles/popup-view.mjs';

function kv(init = {}) {
  const s = { ...init };
  return { s, async get(k) { const ks = Array.isArray(k) ? k : [k]; return Object.fromEntries(ks.filter((x) => x in s).map((x) => [x, structuredClone(s[x])])); }, async set(i) { Object.assign(s, structuredClone(i)); } };
}

test('every platform declares capabilities, honest verification, and limits in both languages', () => {
  for (const p of PLATFORMS) {
    assert.ok(['api', 'dom', 'hybrid'].includes(p.caps.capture), p.id);
    assert.ok(['tested', 'guest', 'untested'].includes(p.caps.verification.capture));
    assert.ok(p.caps.limits.zh && p.caps.limits.en, p.id);
    // Nothing is claimed as tested without a real-site date.
    if (p.caps.verification.capture === 'tested' || p.caps.verification.deliver === 'tested') assert.ok(p.caps.lastVerifiedAt, p.id);
  }
});

test('settings: defaults, 0.1.x carry-over, pinned/recent ordering, source last', async () => {
  const store = kv({ ferryLang: 'zh', ferryTheme: 'dark', ferryTarget: 'gemini' });
  const s = await readSettings(store);
  assert.equal(s.lang, 'zh');
  assert.equal(s.theme, 'dark');
  assert.deepEqual(s.recentTargets, ['gemini']);
  assert.equal(s.retention, DEFAULTS.retention);
  const s2 = await writeSettings(store, { pinned: ['kimi'], recentTargets: pushRecent(['gemini'], 'claude') });
  assert.deepEqual(orderTargets(s2, 'chatgpt').slice(0, 3), ['kimi', 'claude', 'gemini']);
  assert.equal(orderTargets(s2, 'chatgpt').at(-1), 'chatgpt');
  assert.equal(defaultTarget(s2, 'kimi'), 'claude');
  assert.equal(defaultTarget({ pinned: [], recentTargets: [] }, 'claude'), 'chatgpt');
  assert.equal(resolvedLang({ lang: 'auto' }, 'zh-TW'), 'zh');
});

test('messages: well-formed ones pass, malformed and unknown ones are dropped', () => {
  assert.ok(parseToBackground({ type: 'ferry:start', sourceTabId: 3, target: 'claude' }));
  assert.equal(parseToBackground({ type: 'ferry:start', sourceTabId: '3', target: 'claude' }), null);
  assert.equal(parseToBackground({ type: 'ferry:claim', jobId: 'j' }), null);
  assert.equal(parseToBackground({ type: 'ferry:report', jobId: 'j', report: { version: 2 } }), null);
  assert.equal(parseToBackground({ type: 'ferry:fetch-bytes', url: 'https://evil.example/x' }), null);
  assert.ok(parseToBackground({ type: 'ferry:fetch-bytes', url: 'https://lh3.googleusercontent.com/x' }));
  assert.equal(parseToBackground({ type: 'ferry:whatever' }), null);
  assert.ok(parseToContent({ type: 'ferry:deliver', jobId: 'j1' }));
  assert.equal(parseToContent({ type: 'ferry:deliver' }), null);
});

test('every UI text has both languages, and privacy wording is not absolute', () => {
  for (const [k, v] of Object.entries(T)) assert.ok(v.zh !== undefined && v.en !== undefined, k);
  for (const v of [...Object.values(T), ...Object.values(S)]) {
    for (const x of [v.zh, v.en]) if (typeof x === 'string') assert.doesNotMatch(x, /纯本地|不上传任何服务器|nothing leaves your browser/i);
  }
});

const base = (over = {}) => ({
  lang: 'en', theme: 'auto', version: '0.2.0', view: 'home', page: { platform: 'chatgpt', title: 'Plan <b>' }, pageRecord: null, current: null,
  targets: PLATFORMS.map((p) => p.id), target: 'claude', pinned: [], expanded: false, busy: null, job: null, receipt: null, recent: [],
  toast: null, menu: null, error: null, length: null, firstRun: false, shortcut: 'Alt+Shift+F', now: Date.parse('2026-12-15T04:00:00Z'), ...over,
});

test('popup home: CTA names the target; no message count is shown before the chat is read', () => {
  const html = renderPopup(base());
  assert.match(html, /Take it to Claude/);
  assert.match(html, /Plan &lt;b&gt;/);
  assert.match(html, /Open in this tab/);
  assert.doesNotMatch(html, /\d+ messages/);
  const zh = renderPopup(base({ lang: 'zh', target: 'gemini' }));
  assert.match(zh, /带走，在 Gemini 继续/);
  assert.doesNotMatch(zh, /Take it to/);
});

test('popup home: the source platform is disabled, unsupported page disables actions', () => {
  const exp = renderPopup(base({ expanded: true }));
  assert.match(exp, /data-id="chatgpt"[^>]*disabled/);
  const none = renderPopup(base({ page: null }));
  assert.match(none, /<button class="cta" disabled>Open an AI chat first/);
  // The 0.1 row: take only, place here, export; take and place need a chat page.
  assert.match(none, /data-act="save"\s+disabled/);
  assert.match(none, /data-act="place"\s+disabled/);
  // Choosing content and the export formats live in the Export menu.
  assert.doesNotMatch(renderPopup(base({})), /data-act="choose"/);
  assert.match(renderPopup(base({ menu: 'more' })), /data-act="choose"/);
  assert.match(renderPopup(base({ page: null, menu: 'more' })), /data-act="choose"\s+disabled/);
});

test('popup progress: steps follow the real job status and failure shows the error with retry', () => {
  const p = renderPopup(base({ view: 'progress', job: { id: 'j', status: 'opening', from: 'chatgpt', to: 'claude', title: 't' } }));
  assert.equal((p.match(/class="ps done"/g) ?? []).length, 2);
  assert.match(p, /class="ps active">.*Opening Claude/s);
  const f = renderPopup(base({ view: 'progress', job: { id: 'j', status: 'failed', from: 'chatgpt', to: 'claude', title: 't', error: { code: 'NOT_LOGGED_IN' } } }));
  assert.match(f, /signed out/);
  assert.match(f, /data-act="retry-job"/);
});

function report(over = {}) {
  return {
    version: 1,
    source: { platform: 'chatgpt', messages: 28, attachments: 2, attachmentsRead: 2, branches: 1, partial: false },
    archive: { messages: 28, attachmentsSaved: 2, bytes: 42_000 },
    target: { platform: 'claude', format: 'zip', fileState: 'accepted', promptPlaced: true, messagesPlaced: 28, draftKept: false, tried: [],
      attachments: [
        { key: 'm1/0', filename: 'a.png', messageId: 'm1', read: true, saved: true, state: 'accepted', via: 'archive' },
        { key: 'm3/0', filename: 'b.pdf', messageId: 'm3', read: true, saved: true, state: 'undelivered', via: 'none', reason: 'text-only' },
      ] },
    ...over,
  };
}

test('receipt: three stages, partial outcome, problem files open with reasons', () => {
  const html = receiptHtml({ from: 'chatgpt', to: 'claude', title: 'x', report: report(), tokens: 5040, fields: [] }, 'en');
  // First screen: the plain result; the three stages and the numbers fold into "Full receipt".
  assert.match(html, /28 messages placed in Claude/);
  assert.match(html, /1 file was not carried.*by hand before sending/);
  assert.match(html, /<details class="rc-more">/);
  // Per-item status rows, no combined percentage.
  assert.match(html, /data-state="ok"[^]*?Messages[^]*?28\/28/);
  assert.match(html, /data-state="lost"[^]*?Files[^]*?1\/2 · 1 not carried/);
  assert.doesNotMatch(html, /class="ring"|\d+%/);
  assert.match(html, /data-overall="lost"/);
  assert.match(html, /Read from source/);
  assert.match(html, /Saved locally/);
  assert.match(html, /Delivered to target/);
  assert.match(html, /chip c-bad/);
  assert.match(html, /5k|5\.0k/);
});

test('receipt: a paste never shows files as delivered; capture-only receipt says saved', () => {
  const r = report();
  r.target.format = 'paste';
  r.target.fileState = 'none';
  r.target.attachments = r.target.attachments.map((a) => ({ ...a, state: 'undelivered', via: 'none', reason: 'text-only' }));
  const html = receiptHtml({ from: 'chatgpt', to: 'claude', title: 'x', report: r, tokens: 10, fields: [] }, 'zh');
  assert.match(html, /附件[^]*?0\/2 · 2 个没带上/);
  assert.match(html, /文本粘贴/);
  assert.doesNotMatch(html, /目标页已显示/);
  const saved = receiptHtml({ from: 'kimi', to: null, title: 'y', report: null, tokens: 10, fields: [], capture: { messages: 3, attachments: 0, attachmentsRead: 0, branches: 0, tokens: 10, bytes: 900, partial: false } }, 'en');
  assert.match(saved, /Saved locally/);
});

test('receipt status: all delivered reads "ready to send"', () => {
  const r = report();
  r.target.attachments[1] = { ...r.target.attachments[1], state: 'accepted', via: 'archive', reason: undefined };
  const st = receiptStatus({ report: r }, 'zh');
  assert.deepEqual(st.items.map((i) => [i.key, i.state, i.value]), [['messages', 'ok', '28/28'], ['files', 'ok', '2/2'], ['branches', 'ok', '1/1']]);
  assert.equal(st.overall, 'ready');
  assert.match(st.line, /可以发送/);
  const html = receiptHtml({ from: 'chatgpt', to: 'claude', title: 'x', report: r, tokens: 1, fields: [] }, 'en');
  assert.match(html, /Ready to send/);
  assert.doesNotMatch(html, /\d+%/);
});

test('receipt status: pending files are never counted as done', () => {
  const r = report();
  r.target.fileState = 'submitted';
  r.target.attachments = r.target.attachments.map((a) => ({ ...a, state: 'submitted', via: 'archive', reason: undefined }));
  const st = receiptStatus({ report: r }, 'zh');
  const files = st.items.find((i) => i.key === 'files');
  assert.equal(files.state, 'pending');
  assert.equal(files.value, '2 个待确认');
  // Messages and branches ride in the same archive file, so they are pending too.
  assert.equal(st.items.find((i) => i.key === 'messages').state, 'pending');
  assert.equal(st.overall, 'check');
  assert.match(st.line, /请检查附件后发送/);
  assert.doesNotMatch(st.line, /可以发送/);
  const html = receiptHtml({ from: 'chatgpt', to: 'claude', title: 'x', report: r, tokens: 1, fields: [] }, 'en');
  assert.match(html, /Check the files before sending/);
  assert.doesNotMatch(html, /Ready to send|100%/);
});

test('receipt status: one lost file among many placed messages is still a warning', () => {
  const r = report();
  r.source.messages = 1000; r.archive.messages = 1000; r.target.messagesPlaced = 1000;
  r.target.attachments = [{ key: 'm9/0', filename: 'contract.pdf', messageId: 'm9', read: true, saved: true, state: 'rejected', via: 'archive' }];
  const st = receiptStatus({ report: r }, 'en');
  assert.equal(st.items[0].state, 'ok');
  assert.equal(st.items.find((i) => i.key === 'files').state, 'lost');
  assert.equal(st.overall, 'lost');
  assert.equal(st.lost, 1);
  assert.match(st.line, /Warning: 1 file was not carried/);
  const html = receiptHtml({ from: 'chatgpt', to: 'claude', title: 'x', report: r, tokens: 1, fields: [] }, 'zh');
  assert.match(html, /注意：1 个附件没带上/);
  assert.doesNotMatch(html, /100%|可以发送/);
});

test('receipt status: pending plus lost shows the worst state (lost)', () => {
  const r = report();
  r.target.fileState = 'unverified';
  r.target.attachments[0] = { ...r.target.attachments[0], state: 'unverified' };
  const st = receiptStatus({ report: r }, 'en');
  assert.equal(st.items.find((i) => i.key === 'files').value, '0/2 · 1 pending · 1 not carried');
  assert.equal(st.overall, 'lost');
});

test('receipt status: a picked subset is not a loss, and saved-only receipts say saved', () => {
  const r = report();
  r.archive.messages = 10; r.target.messagesPlaced = 10;
  r.target.attachments = [];
  const st = receiptStatus({ report: r }, 'en');
  assert.equal(st.items[0].state, 'ok');
  assert.equal(st.items[0].value, '10/10 · 10 of 28 picked');
  assert.equal(st.overall, 'ready');
  const saved = receiptStatus({ report: null, capture: { messages: 3, attachments: 2, attachmentsRead: 1, branches: 0, tokens: 1, bytes: 1, partial: false } }, 'zh');
  assert.equal(saved.overall, 'saved-partial');
  assert.equal(saved.items[1].value, '1/2 · 1 个没读到');
});

test('deliveryLine: honest counts in both languages', () => {
  const c = { messagesRead: 28, messagesPlaced: 28, attachmentsTotal: 2, attachmentsSaved: 2, delivered: 1, pending: 0, failed: 1, excluded: 0 };
  assert.match(deliveryLine(c, { target: { format: 'zip', draftKept: false, promptPlaced: true } }, 'zh'), /已读取 28 条消息.*未交付 1/);
  assert.match(deliveryLine(c, { target: { format: 'paste', draftKept: true, promptPlaced: true } }, 'en'), /files cannot travel as text.*draft was kept/);
});
