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

test('reasoning_recap nodes are omitted from the readable layer, disclosed, and the chain is spliced', async () => {
  const raw = {
    title: 'fixture', conversation_id: 'conv-recap-001', current_node: 'r3',
    mapping: {
      root: { id: 'root', parent: null, children: ['r1'], message: null },
      r1: { id: 'r1', parent: 'root', children: ['r2'], message: {
        id: 'r1', author: { role: 'user' }, create_time: 1733000000,
        content: { content_type: 'text', parts: ['免费版能用思考模式吗?'] }, metadata: {} } },
      r2: { id: 'r2', parent: 'r1', children: ['r3'], message: {
        id: 'r2', author: { role: 'assistant' }, create_time: 1733000001,
        content: { content_type: 'reasoning_recap', content: '思考了一秒' }, metadata: {} } },
      r3: { id: 'r3', parent: 'r2', children: [], message: {
        id: 'r3', author: { role: 'assistant' }, create_time: 1733000002,
        content: { content_type: 'text', parts: ['可以,点 Think 按钮即可。'] }, metadata: { model_slug: 'gpt-6' } } },
    },
  };
  const conv = await mapChatGptConversation(raw);
  // readable layer: only the real turns, no ghost and no recap message
  assert.equal(conv.messages.length, 2);
  assert.equal(conv.manifest.messageCount, 2);
  assert.deepEqual(conv.messages.map((m) => m.role), ['user', 'assistant']);
  assert.ok(conv.messages.every((m) => m.content.length > 0), 'no empty ghost messages');
  // chain spliced: the reply points at the user message, not the dropped recap
  assert.equal(conv.messages[1].parentId, 'r1');
  // omission disclosed and reported raw-retained once raw is attached
  assert.deepEqual(conv.omissions?.map((o) => [o.kind, o.count]), [['reasoning_recap', 1]]);
  const { buildPreservationReport } = await import('@ferry/core');
  const report = buildPreservationReport({ ...conv, raw });
  const omitted = report.fields.find((f) => f.field === 'omitted:reasoning_recap');
  assert.equal(omitted.status, 'raw-retained');
  assert.match(omitted.detail, /1 条/);
});

test('app render markup (<text> spans, <Cite> markers) is cleaned and disclosed', async () => {
  const raw = {
    title: 'fixture', conversation_id: 'conv-markup-001', current_node: 'c2',
    mapping: {
      root: { id: 'root', parent: null, children: ['c1'], message: null },
      c1: { id: 'c1', parent: 'root', children: ['c2'], message: {
        id: 'c1', author: { role: 'user' }, create_time: 1733000000,
        content: { content_type: 'text', parts: ['我现在用的是什么模型?'] }, metadata: {} } },
      c2: { id: 'c2', parent: 'c1', children: [], message: {
        id: 'c2', author: { role: 'assistant' }, create_time: 1733000001,
        content: { content_type: 'text', parts: [
          '默认模型是 <text color="success" weight="medium">示例模型 X</text>。<Cite refs={["turn0search0"]}/>\n<text weight="medium">提示:</text>以界面显示为准。',
        ] }, metadata: {} } },
    },
  };
  const conv = await mapChatGptConversation(raw);
  const assistant = conv.messages[1];
  assert.equal(assistant.content, '默认模型是 示例模型 X。\n提示:以界面显示为准。');
  assert.match(assistant.conversionNote, /渲染标签/);
  assert.match(assistant.conversionNote, /1 处搜索引用标记已移除/);
  const { buildPreservationReport } = await import('@ferry/core');
  const report = buildPreservationReport({ ...conv, raw });
  const contentField = report.messages[1].fields.find((f) => f.field === 'content');
  assert.equal(contentField.status, 'converted');
  assert.ok(report.totals.converted >= 1);
});

test('unknown content types get a disclosed placeholder, not an empty message', async () => {
  const raw = {
    title: 'fixture', conversation_id: 'conv-unknown-001', current_node: 'u2',
    mapping: {
      root: { id: 'root', parent: null, children: ['u1'], message: null },
      u1: { id: 'u1', parent: 'root', children: ['u2'], message: {
        id: 'u1', author: { role: 'user' }, create_time: 1733000000,
        content: { content_type: 'text', parts: ['画个图'] }, metadata: {} } },
      u2: { id: 'u2', parent: 'u1', children: [], message: {
        id: 'u2', author: { role: 'assistant' }, create_time: 1733000001,
        content: { content_type: 'tether_display' }, metadata: {} } },
    },
  };
  const conv = await mapChatGptConversation(raw);
  assert.match(conv.messages[1].content, /tether_display/);
  assert.match(conv.messages[1].content, /raw/);
  assert.match(conv.messages[1].conversionNote, /非普通文本|non-text/);
});

test('fileIdOf finds the file id in every attachment reference form', async () => {
  const { fileIdOf } = await import('../dist/index.js');
  assert.equal(fileIdOf('file-service://file-AbC123'), 'file-AbC123');
  assert.equal(fileIdOf('sediment://file_00000000abcd'), 'file_00000000abcd');
  assert.equal(fileIdOf('file-XYZ'), 'file-XYZ');
  assert.equal(fileIdOf('notes.txt'), null);
});
