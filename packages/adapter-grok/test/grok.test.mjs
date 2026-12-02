import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches, conversationIdFromUrl, mapGrokConversation, extract, domSelectors } from '../dist/index.js';

const fixture = { responses: [
  { responseId: 'r1', sender: 'human', message: 'hi grok', createTime: '2024-11-30T20:00:00Z', parentResponseId: null },
  { responseId: 'r2', sender: 'assistant', message: 'hello human', createTime: '2024-11-30T20:01:00Z', parentResponseId: 'r1', fileAttachments: [{ fileName: 'out.pdf' }] },
]};

test('matches + id', () => {
  assert.ok(matches('https://grok.com/c/abc-123'));
  assert.equal(conversationIdFromUrl('https://grok.com/c/abc-123'), 'abc-123');
});

test('maps API fixture', async () => {
  const conv = await mapGrokConversation(fixture, 'abc-123');
  assert.equal(conv.manifest.sourcePlatform, 'grok');
  assert.equal(conv.manifest.messageCount, 2);
  assert.equal(conv.manifest.attachmentCount, 1);
  assert.deepEqual(conv.messages.map((m) => m.role), ['user', 'assistant']);
});

test('extract falls back to DOM scrape when API fails', async () => {
  const fetchFn = async () => ({ ok: false, status: 403, json: async () => ({}) });
  const conv = await extract({ url: 'https://grok.com/c/abc-123', fetchFn, domScrape: (sel) => {
    assert.equal(sel, domSelectors);
    return [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'yo' }];
  }});
  assert.equal(conv.manifest.messageCount, 2);
});

test('extract keeps the raw API payload', async () => {
  const fetchFn = async () => ({ ok: true, status: 200, json: async () => fixture });
  const conv = await extract({ url: 'https://grok.com/c/abc-123', fetchFn });
  assert.deepEqual(conv.raw, fixture);
});
