import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches, extract, domSelectors, mapDoubaoMessage, fetchAllMessages } from '../dist/index.js';

test('matches', () => {
  assert.ok(matches('https://www.doubao.com/chat/abc'));
  assert.ok(matches('https://doubao.com/chat/abc'));
  assert.ok(!matches('https://example.com/chat/abc'));
});

const msg = (over) => ({
  message_id: 'id1',
  user_type: 1,
  content_type: 9999,
  create_time: '1780084567',
  index_in_conv: '5',
  content_block: [{ block_type: 10000, content: { text_block: { text: '你好' } } }],
  ...over,
});

test('mapDoubaoMessage: role from user_type, text block, timestamp', () => {
  const u = mapDoubaoMessage(msg({}), 1);
  assert.equal(u.role, 'user');
  assert.equal(u.content, '你好');
  assert.equal(u.createdAt, new Date(1780084567 * 1000).toISOString());
  const a = mapDoubaoMessage(msg({ user_type: 2 }), 2);
  assert.equal(a.role, 'assistant');
});

test('mapDoubaoMessage: file and image blocks become missing attachments, text survives', () => {
  const m = mapDoubaoMessage(msg({
    content_block: [
      { block_type: 10000, content: { text_block: { text: '看这个文件' } } },
      { block_type: 10052, content: { attachment_block: { attachments: [
        { type: 3, file: { name: 'report.pdf', uri: 'tos://x' } },
        { type: 1, image: { image_ori: { url: 'https://img.example/abc.png?x=1' } } },
      ] } } },
      { block_type: 10056, content: { reference_block: { type: 3, file: { name: 'ref.docx' } } } },
    ],
  }), 1);
  assert.equal(m.content, '看这个文件');
  assert.deepEqual(m.attachments.map((a) => a.filename), ['report.pdf', 'abc.png', 'ref.docx']);
  assert.ok(m.attachments.every((a) => a.archivePath === undefined)); // recorded, not fetched
});

test('mapDoubaoMessage: JSON content fallback and no-content drop', () => {
  const j = mapDoubaoMessage(msg({ content_block: undefined, content: '{"text":"plain"}' }), 1);
  assert.equal(j.content, 'plain');
  const s = mapDoubaoMessage(msg({ content_block: undefined, content: 'just text' }), 1);
  assert.equal(s.content, 'just text');
  assert.equal(mapDoubaoMessage(msg({ content_block: [], content: '' }), 1), null);
});

const page = (list) => ({ downlink_body: { pull_singe_chain_downlink_body: { messages: list } } });

function fakeFetch(pages) {
  const calls = [];
  return Object.assign(async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body.uplink_body.pull_singe_chain_uplink_body);
    const anchor = calls[calls.length - 1].anchor_index;
    const list = anchor === Number.MAX_SAFE_INTEGER ? pages[0] : pages[1] ?? [];
    return { ok: true, json: async () => page(list) };
  }, { calls });
}

test('fetchAllMessages: paginates to the oldest message and sorts ascending', async () => {
  const newest = [msg({ index_in_conv: '6', message_id: 'a' }), msg({ index_in_conv: '5', message_id: 'b' })];
  const older = [msg({ index_in_conv: '2', message_id: 'c' }), msg({ index_in_conv: '1', message_id: 'd' })];
  const f = fakeFetch([newest, older]);
  const all = await fetchAllMessages(f, 'conv1');
  assert.deepEqual(all.map((m) => m.index_in_conv), ['1', '2', '5', '6']);
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].anchor_index, Number.MAX_SAFE_INTEGER);
  assert.equal(f.calls[1].anchor_index, 4); // min(5,6) - 1
});

test('fetchAllMessages: stops when a page makes no progress', async () => {
  const same = [msg({ index_in_conv: '3' })];
  const f = fakeFetch([same, same]);
  const all = await fetchAllMessages(f, 'conv1');
  assert.equal(all.length, 2); // page 1 + page 2 (duplicate), then no-progress break
  assert.equal(f.calls.length, 2);
});

test('extract via API: full conversation, raw retained, no DOM call', async () => {
  const f = fakeFetch([[msg({ index_in_conv: '2' }), msg({ user_type: 2, index_in_conv: '1', content_block: [{ block_type: 10000, content: { text_block: { text: '答' } } }] })]]);
  const conv = await extract({
    url: 'https://www.doubao.com/chat/abc',
    fetchFn: f,
    domScrape: () => { throw new Error('must not be called'); },
  });
  assert.equal(conv.manifest.sourcePlatform, 'doubao');
  assert.equal(conv.manifest.conversationId, 'abc');
  assert.equal(conv.manifest.messageCount, 2);
  assert.equal(conv.messages[0].role, 'assistant'); // index 1 sorts first
  assert.ok(conv.raw);
});

test('extract falls back to DOM scrape when the API fails or maps to nothing', async () => {
  const broken = async () => ({ ok: false, status: 403, json: async () => ({}) });
  const conv = await extract({
    url: 'https://www.doubao.com/chat/abc',
    fetchFn: broken,
    domScrape: (sel) => {
      assert.equal(sel, domSelectors);
      return [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }];
    },
  });
  assert.equal(conv.manifest.messageCount, 2);

  const emptyShape = async () => ({ ok: true, json: async () => page([]) });
  const conv2 = await extract({
    url: 'https://www.doubao.com/chat/abc',
    fetchFn: emptyShape,
    domScrape: () => [{ role: 'user', content: 'q' }],
  });
  assert.equal(conv2.manifest.messageCount, 1);
});

test('extract without any working path throws', async () => {
  await assert.rejects(() => extract({ url: 'https://www.doubao.com/chat/abc' }));
});
