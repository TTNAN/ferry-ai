import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { uploadGate, uploadAcknowledged } from './.bundles/upload-gate.mjs';
import { overlayHtml } from './.bundles/overlay.mjs';

function kv(init = {}) {
  const s = { ...init };
  return { s, async get(k) { const ks = Array.isArray(k) ? k : [k]; return Object.fromEntries(ks.filter((x) => x in s).map((x) => [x, structuredClone(s[x])])); }, async set(i) { Object.assign(s, structuredClone(i)); } };
}

test('upload gate: first time asks and waits; OK stores the flag; later transfers do not ask', async () => {
  const store = kv();
  let asked = 0;
  assert.equal(await uploadAcknowledged(store), false);
  assert.equal(await uploadGate(store, async () => { asked++; return true; }), true);
  assert.equal(asked, 1);
  assert.equal(await uploadAcknowledged(store), true);
  assert.equal(await uploadGate(store, async () => { asked++; return true; }), true);
  assert.equal(asked, 1, 'acknowledged: no second question');
});

test('upload gate: cancel (or a failing prompt) aborts and stores nothing, so the next transfer asks again', async () => {
  const store = kv();
  assert.equal(await uploadGate(store, async () => false), false);
  assert.equal(await uploadAcknowledged(store), false);
  assert.equal(await uploadGate(store, async () => { throw new Error('page gone'); }), false);
  assert.equal(await uploadAcknowledged(store), false);
});

test('upload gate: a transfer cancelled while the question is open does not deliver or store', async () => {
  const store = kv();
  const ctl = new AbortController();
  const p = uploadGate(store, () => new Promise((res) => setTimeout(() => res(true), 5)), ctl.signal);
  ctl.abort();
  assert.equal(await p, false);
  assert.equal(await uploadAcknowledged(store), false);
  const pre = new AbortController(); pre.abort();
  let asked = false;
  assert.equal(await uploadGate(store, async () => { asked = true; return true; }, pre.signal), false);
  assert.equal(asked, false);
});

test('upload gate: delivery never starts before the user answers', async () => {
  const store = kv();
  const log = [];
  let answer;
  const run = (async () => {
    if (!(await uploadGate(store, () => new Promise((res) => { log.push('asked'); answer = res; })))) { log.push('cancelled'); return; }
    log.push('deliver');
  })();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(log, ['asked']);
  answer(true);
  await run;
  assert.deepEqual(log, ['asked', 'deliver']);
});

test('overlay: the confirmation card has explicit OK and Cancel buttons', () => {
  const html = overlayHtml({ tone: 'busy', title: 'T', steps: [], ask: { body: 'may upload <now>', ok: 'Got it', cancel: 'Cancel' }, closeLabel: 'x', brandIcon: 'i.png' });
  assert.match(html, /data-act="ask-ok">Got it</);
  assert.match(html, /data-act="ask-cancel">Cancel</);
  assert.match(html, /may upload &lt;now&gt;/);
  assert.match(html, /role="alertdialog"/);
});

// Entry-point wiring. The entrypoints import wxt/browser and cannot run under node, so this
// checks the source: every entry point reaches delivery through one path, and that path is gated.
const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const bg = src('../entrypoints/background.ts');
const content = src('../entrypoints/content.ts');
const popup = src('../entrypoints/popup/main.ts');

test('gate wiring: shortcut and context menu go through startFromTab → startRecord → runDelivery', () => {
  const cmd = bg.slice(bg.indexOf('browser.commands?.onCommand'), bg.indexOf('void boot();\n});'));
  assert.match(cmd, /startFromTab\(/, 'shortcut');
  const menu = bg.slice(bg.indexOf('browser.contextMenus?.onClicked'), bg.indexOf('browser.commands?.onCommand'));
  assert.match(menu, /startFromTab\(/, 'context menu');
  assert.match(bg.slice(bg.indexOf('async function startFromTab'), bg.indexOf('async function openLengthCheck')), /startRecord\(/);
  assert.match(bg.slice(bg.indexOf('async function startRecord'), bg.indexOf('async function runDelivery')), /runDelivery\(/);
  // Only runDelivery asks a page to deliver.
  assert.equal(bg.split("type: 'ferry:deliver'").length - 1, 1);
  assert.ok(bg.indexOf("type: 'ferry:deliver'") > bg.indexOf('async function runDelivery'));
});

test('gate wiring: the target page asks before it claims the job or places anything', () => {
  const body = content.slice(content.indexOf('async function deliverJob'), content.indexOf('/** Whether a file input'));
  const gate = body.indexOf('uploadGate(');
  assert.ok(gate > 0, 'deliverJob calls uploadGate');
  assert.ok(gate < body.indexOf("'ferry:claim'"), 'before claim');
  assert.ok(gate < body.indexOf('await deliver('), 'before deliver');
  assert.match(body.slice(gate, body.indexOf("'ferry:claim'")), /if \(!allowed\)[^]*?ferry:cancel[^]*?return/);
  // The only ferry:deliver handler is deliverJob.
  assert.match(content, /msg\.type === 'ferry:deliver'\) return deliverJob\(/);
});

test('gate wiring: popup actions ask through the same helper before starting', () => {
  assert.match(popup, /from '..\/..\/lib\/upload-gate'/);
  for (const fn of ['async function go()', 'async place()', 'async again(el)']) {
    const at = popup.indexOf(fn);
    assert.ok(at > 0, fn);
    const body = popup.slice(at, at + 600);
    assert.ok(body.indexOf('uploadOk()') > 0 && body.indexOf('uploadOk()') < body.search(/sendMessage|startRecord\(/), fn);
  }
  assert.match(popup, /uploadGate\(kv, askInPopup\)/);
});
