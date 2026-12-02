import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mapChatGptConversation, matches, conversationIdFromUrl, extract } from '../dist/index.js';
import { verifyAgainstManifest } from '@ferry/core';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(await readFile(path.join(here, 'fixtures/chatgpt-conversation.json'), 'utf8'));

test('matches() recognises ChatGPT URLs', () => {
  assert.ok(matches('https://chatgpt.com/c/conv-fixture-001'));
  assert.ok(!matches('https://claude.ai/chat/123'));
});

test('conversationIdFromUrl() extracts the id', () => {
  assert.equal(conversationIdFromUrl('https://chatgpt.com/c/conv-fixture-001'), 'conv-fixture-001');
  assert.equal(conversationIdFromUrl('https://chatgpt.com/'), null);
});

test('maps a fixture conversation to .aictx (golden)', async () => {
  const conv = await mapChatGptConversation(fixture);
  const golden = JSON.parse(await readFile(path.join(here, 'fixtures/golden-conversation.json'), 'utf8'));
  assert.deepEqual(JSON.parse(JSON.stringify(conv)), golden);
});

test('verification receipt: counts match the manifest', async () => {
  const conv = await mapChatGptConversation(fixture);
  assert.equal(conv.manifest.messageCount, 4);
  assert.equal(conv.manifest.attachmentCount, 2); // asset_pointer + metadata attachment
  assert.equal(conv.manifest.missingAttachmentCount, 2); // nothing downloaded in extract mapping
  assert.equal(conv.branches.length, 1);
  assert.equal(conv.branches[0].forkAtMessageId, 'm2');
  const report = verifyAgainstManifest(conv);
  assert.equal(report.ok, true);
  assert.deepEqual(report.mismatches, []);
});

test('hidden/system mapping: roles are preserved', async () => {
  const conv = await mapChatGptConversation(fixture);
  assert.deepEqual(conv.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
});

test('extract() reads backend-api via injected fetch (no network)', async () => {
  const calls = [];
  const fetchFn = async (url, opts) => {
    calls.push({ url, opts });
    if (url === '/api/auth/session') return { ok: true, json: async () => ({ accessToken: 'tok-123' }) };
    return { ok: true, json: async () => fixture };
  };
  const conv = await extract({ url: 'https://chatgpt.com/c/conv-fixture-001', fetchFn });
  assert.equal(calls[0].url, '/api/auth/session');
  assert.equal(calls[1].url, '/backend-api/conversation/conv-fixture-001');
  assert.equal(calls[1].opts.credentials, 'include');
  assert.equal(calls[1].opts.headers.authorization, 'Bearer tok-123');
  assert.equal(conv.manifest.sourcePlatform, 'chatgpt');
  assert.notEqual(conv.manifest.exportedAt, new Date(0).toISOString());
});

test('extract() fails clearly when the session has no accessToken', async () => {
  const fetchFn = async (url) => ({ ok: true, json: async () => ({}) });
  await assert.rejects(
    extract({ url: 'https://chatgpt.com/c/conv-fixture-001', fetchFn }),
    /no accessToken/,
  );
});
