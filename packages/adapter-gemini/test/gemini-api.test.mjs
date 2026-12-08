import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPreservationReport } from '@ferry/core';
import * as G from '../dist/index.js';
import { extract, parseBatchexecute, readTokens, turnsToMessages, turnsOf, conversationIdFromUrl, accountPrefix, REMOVED } from '../dist/index.js';

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const PAGE1 = fx('hNvQHb-page1.txt');
const PAGE2 = fx('hNvQHb-page2.txt');
const APP = fx('app.html');

/** A fetch that serves /app and the two history pages, and records what was asked. */
function mockFetch({ failRpc = false } = {}) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const u = new URL(String(url));
    if (u.pathname.endsWith('/app')) return new Response(APP, { status: 200, headers: { 'content-type': 'text/html' } });
    if (u.pathname.endsWith('/_/BardChatUi/data/batchexecute')) {
      if (failRpc) return new Response('', { status: 500 });
      const freq = JSON.parse(new URLSearchParams(init.body).get('f.req'));
      const args = JSON.parse(freq[0][0][1]);
      return new Response(args[2] === 'PAGE_TOKEN_2' ? PAGE2 : PAGE1, { status: 200 });
    }
    return new Response('', { status: 404 });
  };
  return { fn, calls };
}

test('readTokens reads at / bl / f.sid from WIZ_global_data', () => {
  assert.deepEqual(readTokens(APP), { at: 'AT_TOKEN_FAKE:1700000000000', bl: 'boq_assistant-bard-web-server_20261201.00_p0', fsid: '-1234567890' });
  assert.equal(readTokens('<html>signed out</html>'), null);
});

test('parseBatchexecute finds the wrb.fr payload among length-prefixed chunks', () => {
  const p = parseBatchexecute(PAGE1, 'hNvQHb');
  assert.equal(p[1], 'PAGE_TOKEN_2');
  assert.equal(p[0].length, 2);
  assert.throws(() => parseBatchexecute(fx('hNvQHb-error.txt'), 'hNvQHb'), /status 7/);
  assert.throws(() => parseBatchexecute(PAGE1, 'MaZiqc'), /no result/);
});

test('conversation id from /app, /u/N/app and /gem paths', () => {
  assert.equal(conversationIdFromUrl('https://gemini.google.com/app/0123456789abcdef'), '0123456789abcdef');
  assert.equal(conversationIdFromUrl('https://gemini.google.com/u/1/app/0123456789abcdef?hl=zh'), '0123456789abcdef');
  assert.equal(conversationIdFromUrl('https://gemini.google.com/gem/brainstormer/0123456789abcdef'), '0123456789abcdef');
  assert.equal(accountPrefix('/u/2/app/x'), '/u/2');
  assert.equal(accountPrefix('/app/x'), '');
});

test('extract reads every page through hNvQHb, oldest first, with all files', async () => {
  const { fn, calls } = mockFetch();
  const conv = await extract({ url: 'https://gemini.google.com/u/1/app/0000000000000abc', fetchFn: fn, domScrape: () => { throw new Error('DOM must not be read'); } });
  const rpc = calls.filter((c) => c.url.includes('batchexecute'));
  assert.equal(rpc.length, 2, 'two pages, linked by the page token');
  assert.ok(calls[0].url.endsWith('/u/1/app'), 'tokens from the same account');
  const q = new URL(rpc[0].url).searchParams;
  assert.equal(q.get('rpcids'), 'hNvQHb');
  assert.equal(q.get('bl'), 'boq_assistant-bard-web-server_20261201.00_p0');
  assert.equal(q.get('f.sid'), '-1234567890');
  assert.equal(q.get('source-path'), '/u/1/app/0000000000000abc');
  assert.ok(rpc[0].url.startsWith('https://gemini.google.com/u/1/_/BardChatUi/data/batchexecute?'));
  assert.equal(rpc[0].init.headers['x-same-domain'], '1');
  assert.equal(rpc[0].init.credentials, 'include');
  const body = new URLSearchParams(rpc[0].init.body);
  assert.equal(body.get('at'), 'AT_TOKEN_FAKE:1700000000000');
  assert.deepEqual(JSON.parse(JSON.parse(body.get('f.req'))[0][0][1]), ['c_0000000000000abc', 10, null, 1, [1], [4], null, 1]);
  assert.equal(JSON.parse(JSON.parse(new URLSearchParams(rpc[1].init.body).get('f.req'))[0][0][1])[2], 'PAGE_TOKEN_2');

  assert.equal(conv.manifest.messageCount, 6);
  assert.deepEqual(conv.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant', 'user', 'assistant']);
  assert.equal(conv.messages[0].content, '看看这几个文件');
  assert.equal(conv.messages[1].content, '这是一个投资组合项目，用 Docker 部署。', 'cite markers removed');
  assert.ok(conv.messages[1].conversionNote);
  assert.equal(conv.messages[1].model, '3.8 Flash');
  assert.ok(conv.messages[0].createdAt?.startsWith('2026-'));
  assert.equal(conv.messages[3].parentId, conv.messages[2].id);

  const names = conv.messages.map((m) => m.attachments.map((a) => a.filename));
  assert.deepEqual(names, [
    ['README.md', 'docker-compose.yml', 'portfolio.py'], // each upload once, though Gemini lists it twice
    [],
    ['test.yml'],
    ['duetfolio-improvements.zip', 'results.xlsx'], // thought_signature .pb is internal: skipped
    ['diagram.png'],
    ['watermarked_img_1.jpg'],
  ]);
  const all = conv.messages.flatMap((m) => m.attachments);
  const by = Object.fromEntries(all.map((a) => [a.filename, a]));
  assert.match(by['README.md'].url, /^https:\/\/contribution\.usercontent\.google\.com\/download\?c=D1&filename=README\.md/);
  assert.match(by['duetfolio-improvements.zip'].url, /contribution\.usercontent\.google\.com\/download\?c=G1/);
  assert.equal(by['diagram.png'].url, 'https://lh3.googleusercontent.com/gg/UPIMG');
  assert.equal(by['watermarked_img_1.jpg'].url, 'https://lh3.googleusercontent.com/gg/GENIMG=s0', 'generated image at full size');
  assert.equal(by['watermarked_img_1.jpg'].byteSize, 357236);
  assert.equal(by['results.xlsx'].url, undefined);
  assert.equal(by['results.xlsx'].missingReason, REMOVED);
  assert.equal(conv.messages[5].content, '好的：\n\n[image: watermarked_img_1.jpg]', 'image placeholder named');
  assert.equal(conv.manifest.attachmentCount, 8);
  assert.equal(conv.raw, undefined, 'no raw layer: a file not carried must read as lost');
  assert.equal(G.lastExtractMethod, 'api');
  assert.ok(!JSON.stringify(conv).includes('AT_TOKEN_FAKE'), 'the session token is never kept');

  // The receipt names the removed file with Gemini's own reason.
  const r = buildPreservationReport(conv, { branchCapable: true });
  assert.equal(r.totals.lost, 8, 'nothing fetched in a unit test: every file reads as not carried');
  const lost = r.messages.flatMap((m) => m.fields).filter((f) => f.status === 'lost');
  assert.deepEqual(lost.map((f) => [f.field, f.detail]).filter(([f]) => f === 'attachment:results.xlsx'), [['attachment:results.xlsx', REMOVED]]);
});

test('tokens are read from the open page scripts when there is a document', async () => {
  const { fn, calls } = mockFetch();
  globalThis.document = { scripts: [{ textContent: 'var x=1' }, { textContent: APP }] };
  try {
    const conv = await extract({ url: 'https://gemini.google.com/app/0000000000000abc', fetchFn: fn });
    assert.equal(conv.manifest.messageCount, 6);
    assert.ok(!calls.some((c) => new URL(c.url).pathname === '/app'), '/app not fetched again');
  } finally {
    delete globalThis.document;
  }
});

test('falls back to the DOM scrape when the RPC fails', async () => {
  const { fn } = mockFetch({ failRpc: true });
  const conv = await extract({ url: 'https://gemini.google.com/app/0000000000000abc', fetchFn: fn, domScrape: () => [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }] });
  assert.equal(conv.manifest.messageCount, 2);
  assert.equal(G.lastExtractMethod, 'dom');
});

test('falls back to the DOM scrape when there are no tokens (signed out / guest)', async () => {
  const fn = async () => new Response('<html></html>', { status: 200 });
  const conv = await extract({ url: 'https://gemini.google.com/app/0000000000000abc', fetchFn: fn, domScrape: () => [{ role: 'user', content: 'q' }] });
  assert.equal(conv.manifest.messageCount, 1);
});

test('upstream fixture: uploaded pdf and docx carry their byte-for-byte download links', () => {
  const d = JSON.parse(fx('upstream-upload-documents.json'));
  const msgs = turnsToMessages(turnsOf(d.history));
  const files = msgs.filter((m) => m.role === 'user').flatMap((m) => m.attachments);
  assert.deepEqual(files.map((a) => a.filename), ['fruit-prices.pdf', 'meeting-notes.docx']);
  assert.ok(files.every((a) => a.url.startsWith('https://contribution.usercontent.google.com/download?')));
  assert.equal(files[0].mimeType, 'application/pdf');
});

test('upstream fixture: generated image at full size, thought signature skipped', () => {
  const d = JSON.parse(fx('upstream-image.json'));
  const msgs = turnsToMessages(turnsOf(d.history));
  const gen = msgs.filter((m) => m.role === 'assistant').flatMap((m) => m.attachments);
  assert.equal(gen.length, 1);
  assert.match(gen[0].filename, /^watermarked_img_\d+\.jpg$/);
  assert.ok(gen[0].url.endsWith('=s0'));
  const reply = msgs.find((m) => m.role === 'assistant').content;
  assert.ok(!reply.includes('image_generation_content'));
});
