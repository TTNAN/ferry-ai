import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches, conversationIdFromUrl, mapKimiConversation, extract } from '../dist/index.js';

test('matches + id', () => {
  assert.ok(matches('https://kimi.com/chat/abc'));
  assert.equal(conversationIdFromUrl('https://kimi.com/chat/abc'), 'abc');
});

test('maps fixture', async () => {
  const conv = await mapKimiConversation({ items: [
    { role: 'user', content: '写首诗', files: [{ name: 'ref.txt', size: 100 }] },
    { role: 'assistant', blocks: [{ text: '好。' }] },
  ] }, 'abc');
  assert.equal(conv.manifest.messageCount, 2);
  assert.equal(conv.manifest.attachmentCount, 1);
});
test('extract keeps the raw API payload', async () => {
  const fixture = { items: [{ role: 'user', content: 'hi' }] };
  const fetchFn = async () => ({ ok: true, status: 200, json: async () => fixture });
  const conv = await extract({ url: 'https://kimi.com/chat/abc', fetchFn });
  assert.deepEqual(conv.raw, fixture);
});
