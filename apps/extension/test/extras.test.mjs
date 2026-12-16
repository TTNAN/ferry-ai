import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localEndpoint, summaryPrompt, listModels, summarise } from './.bundles/summary.mjs';
import { MESSAGE_SELECTORS, messageElements } from './.bundles/msg-buttons.mjs';
import { PLATFORMS } from './.bundles/platforms.mjs';
import { DEFAULTS } from './.bundles/settings.mjs';
import { parseToBackground } from './.bundles/messages.mjs';

test('local summary: only loopback endpoints, off by default, never a fake "available" state', async () => {
  assert.equal(DEFAULTS.localSummary.enabled, false);
  assert.equal(localEndpoint('http://localhost:11434/'), 'http://localhost:11434');
  assert.equal(localEndpoint('http://127.0.0.1:11434'), 'http://127.0.0.1:11434');
  assert.equal(localEndpoint('https://api.example.com'), null);
  assert.equal(localEndpoint('http://192.168.1.5:11434'), null);
  assert.equal(localEndpoint('file:///etc/passwd'), null);
  // A server error is an error, not an empty success.
  await assert.rejects(listModels('http://localhost:1', async () => ({ ok: false, status: 500 })), /HTTP 500/);
  assert.deepEqual(await listModels('http://localhost:1', async () => ({ ok: true, json: async () => ({ models: [{ name: 'llama3.1' }] }) })), ['llama3.1']);
  let sent;
  const out = await summarise('http://localhost:1', 'llama3.1', 'p', undefined, async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return { ok: true, json: async () => ({ response: ' summary ' }) }; });
  assert.equal(out, 'summary');
  assert.equal(sent.url, 'http://localhost:1/api/generate');
  assert.equal(sent.body.stream, false);
});

test('local summary prompt keeps the conversation text and asks not to invent', () => {
  const conv = { manifest: { title: 't', sourcePlatform: 'chatgpt', messageCount: 1, exportedAt: '2026-12-16' }, messages: [{ id: 'm1', parentId: null, role: 'user', content: 'hello there', createdAt: null, attachments: [], checksumSha256: '' }] };
  const p = summaryPrompt(conv, 'en');
  assert.match(p, /hello there/);
  assert.match(p, /Do not invent/);
});

test('message buttons: a selector for every platform, outermost matches only', () => {
  for (const p of PLATFORMS) assert.ok(MESSAGE_SELECTORS[p.id], `selector for ${p.id}`);
  const a = { contains: (x) => x === b }, b = { contains: () => false }, c = { contains: () => false };
  const root = { querySelectorAll: () => [a, b, c] };
  assert.deepEqual(messageElements(root, 'x'), [a, c]);
  assert.deepEqual(messageElements({ querySelectorAll: () => { throw new Error('bad selector'); } }, 'x'), []);
  assert.equal(DEFAULTS.messageButtons, true);
});

test('new background messages are validated', () => {
  assert.ok(parseToBackground({ type: 'ferry:msg-action', action: 'from', index: 3, picked: [] }));
  assert.equal(parseToBackground({ type: 'ferry:msg-action', action: 'send', index: 3, picked: [] }), null);
  assert.equal(parseToBackground({ type: 'ferry:msg-action', action: 'pick-go', index: 1, picked: ['x'] }), null);
  assert.ok(parseToBackground({ type: 'ferry:resolve', jobId: 'j', arrived: true }));
  assert.equal(parseToBackground({ type: 'ferry:resolve', jobId: 'j' }), null);
  assert.ok(parseToBackground({ type: 'ferry:uncertain' }));
});

test('summary requests stay on loopback, omit credentials and refuse redirects', async () => {
  let calls = 0;
  const stub = async (url, init) => {
    calls++;
    assert.equal(new URL(url).origin, 'http://localhost:11434');
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
    return { ok: true, json: async () => ({}) };
  };
  await assert.rejects(listModels('https://example.org', stub), /Local endpoint/);
  await assert.rejects(summarise('https://example.org', 'm', 'p', undefined, stub), /Local endpoint/);
  await listModels('http://localhost:11434', stub);
  await summarise('http://localhost:11434', 'm', 'p', undefined, stub);
  assert.equal(calls, 2);
});
