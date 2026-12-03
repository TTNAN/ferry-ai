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

// Shape of the real flow (from public export scripts): metadata-only conversation
// endpoint, response-node list, then load-responses. Synthetic data, not a live capture.
function realFlowFetch({ meta, nodes, responses }) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', body: init.body });
    if (url.endsWith('/response-node?includeThreads=true')) return { ok: true, status: 200, json: async () => ({ responseNodes: nodes }) };
    if (url.endsWith('/load-responses')) {
      const ids = JSON.parse(init.body).responseIds;
      return { ok: true, status: 200, json: async () => ({ responses: responses.filter((r) => ids.includes(r.responseId)) }) };
    }
    return { ok: true, status: 200, json: async () => meta };
  };
  fn.calls = calls;
  return fn;
}

test('real flow: metadata-only conversation + response-node + load-responses yields the messages (the 0-message bug)', async () => {
  const meta = { conversationId: 'abc-123', title: 'U盘格式化方法', createTime: '2026-10-29T01:00:00Z' };
  const responses = [
    { responseId: 'r2', sender: 'ASSISTANT', message: '先备份数据,再右键选择格式化。', createTime: '2026-10-29T01:00:05Z', parentResponseId: 'r1' },
    { responseId: 'r1', sender: 'human', message: 'U盘怎么格式化?', createTime: '2026-10-29T01:00:00Z', parentResponseId: null },
  ];
  const fetchFn = realFlowFetch({ meta, nodes: [{ responseId: 'r1' }, { responseId: 'r2' }], responses });
  const conv = await extract({ url: 'https://grok.com/c/abc-123', fetchFn });
  assert.equal(conv.manifest.messageCount, 2);
  assert.equal(conv.manifest.title, 'U盘格式化方法');
  assert.deepEqual(conv.messages.map((m) => m.role), ['user', 'assistant']);
  assert.equal(conv.messages[0].content, 'U盘怎么格式化?');
  assert.ok(fetchFn.calls.some((c) => c.method === 'POST' && c.url.endsWith('/load-responses')));
  assert.equal(conv.raw.conversation.title, 'U盘格式化方法');
});

test('metadata-only payload with no messages anywhere throws instead of returning an empty archive', async () => {
  const fetchFn = realFlowFetch({ meta: { title: 'x' }, nodes: [], responses: [] });
  await assert.rejects(extract({ url: 'https://grok.com/c/abc-123', fetchFn, domScrape: () => [] }), /no messages could be read/);
});
