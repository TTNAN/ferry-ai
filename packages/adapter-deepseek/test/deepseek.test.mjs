import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches, conversationIdFromUrl, mapDeepSeekConversation, extract } from '../dist/index.js';

const fixture = { data: { biz_data: { chat_messages: [
  { message_id: 'd1', role: 'USER', content: '解释量子纠缠', inserted_at: 1733000000 },
  { message_id: 'd2', role: 'ASSISTANT', content: '量子纠缠是...', inserted_at: 1733000005, files: [{ file_name: 'notes.pdf', file_size: 2048 }] },
] } } };

test('matches + id', () => {
  assert.ok(matches('https://chat.deepseek.com/a/chat/s/abc'));
  assert.equal(conversationIdFromUrl('https://chat.deepseek.com/a/chat/s/abc'), 'abc');
});

test('maps API fixture', async () => {
  const conv = await mapDeepSeekConversation(fixture, 'abc');
  assert.equal(conv.manifest.messageCount, 2);
  assert.equal(conv.manifest.attachmentCount, 1);
  assert.deepEqual(conv.messages.map((m) => m.role), ['user', 'assistant']);
});

test('extract via API fixture', async () => {
  const fetchFn = async (url) => {
    assert.ok(url.startsWith('/api/v0/chat_session/fetch_page'));
    return { ok: true, json: async () => fixture };
  };
  const conv = await extract({ url: 'https://chat.deepseek.com/a/chat/s/abc', fetchFn });
  assert.equal(conv.manifest.messageCount, 2);
});
test('extract keeps the raw API payload', async () => {
  const fetchFn = async () => ({ ok: true, status: 200, json: async () => fixture });
  const conv = await extract({ url: 'https://chat.deepseek.com/a/chat/s/abc', fetchFn });
  assert.deepEqual(conv.raw, fixture);
});
