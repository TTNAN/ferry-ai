import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importConversations, buildAgentHandoff, EMPTY_HANDOFF } from '../dist/index.js';

test('imports ChatGPT, Claude and Open WebUI exports and a generic messages file', async () => {
  const chatgpt = [{ id: 'g1', title: 'GPT chat', current_node: 'c', mapping: {
    root: { message: null, parent: null }, a: { message: { author: { role: 'user' }, content: { parts: ['hi'] }, create_time: 1700000000 }, parent: 'root' },
    b: { message: { author: { role: 'assistant' }, content: { parts: ['old'] } }, parent: 'a' }, c: { message: { author: { role: 'assistant' }, content: { parts: ['hello'] } }, parent: 'a' } } }];
  const [g] = await importConversations(chatgpt);
  assert.equal(g.kind, 'chatgpt-export');
  assert.deepEqual(g.conv.messages.map((m) => m.content), ['hi', 'hello']);
  assert.equal(g.conv.messages[0].createdAt, '2023-11-14T22:13:20.000Z');
  const [c] = await importConversations([{ uuid: 'u', name: 'Claude chat', chat_messages: [{ sender: 'human', text: 'q' }, { sender: 'assistant', text: 'a' }] }]);
  assert.deepEqual([c.kind, c.conv.manifest.sourcePlatform, c.conv.messages[1].role], ['claude-export', 'claude', 'assistant']);
  const [o] = await importConversations([{ id: 'w', title: 'Local', chat: { history: { currentId: '2', messages: { 1: { role: 'user', content: 'x' }, 2: { role: 'assistant', content: 'y', parentId: '1' } } } } }]);
  assert.deepEqual(o.conv.messages.map((m) => m.content), ['x', 'y']);
  const [x] = await importConversations({ title: 't', messages: [{ role: 'user', content: 'z' }] });
  assert.equal(x.kind, 'generic');
  assert.deepEqual(await importConversations({ nothing: true }), []);
});

test('agent handoff leaves out empty sections', () => {
  const md = buildAgentHandoff({ ...EMPTY_HANDOFF, project: 'Ferry', goal: 'ship', testsRun: 'npm test', testResults: '120 pass' }, 'en');
  assert.match(md, /^# Handoff: Ferry/);
  assert.match(md, /## Tests run\n\nnpm test/);
  assert.doesNotMatch(md, /Open issues/);
  assert.match(buildAgentHandoff({ ...EMPTY_HANDOFF, next: '发布' }, 'zh'), /## 下一步建议/);
});
