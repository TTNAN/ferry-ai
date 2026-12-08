import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildConversation, buildPreservationReport, summarizeReport } from '../dist/index.js';

test('full-fidelity conversation: everything preserved', async () => {
  const conv = await buildConversation({
    sourcePlatform: 'chatgpt',
    conversationId: 'c1',
    title: 't',
    messages: [
      { role: 'user', content: 'hi', createdAt: '2026-01-01T00:00:00Z' },
      { role: 'assistant', content: 'hello', createdAt: '2026-01-01T00:00:01Z' },
    ],
  });
  conv.branches.push({ forkAtMessageId: 'm1', messages: conv.messages, kind: 'regeneration' });
  const r = buildPreservationReport(conv, { branchCapable: true, toolCallsCapable: true });
  assert.equal(r.totals.lost, 0);
  assert.ok(r.totals.preserved > 0);
});

test('DOM-scrape conversation: timestamps not provided, branches flagged when adapter cannot see them', async () => {
  const conv = await buildConversation({
    sourcePlatform: 'yuanbao',
    conversationId: 'c2',
    messages: [
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'hello' },
    ],
  });
  const r = buildPreservationReport(conv, { branchCapable: false, toolCallsCapable: false });
  const allF = [...r.fields, ...r.messages.flatMap((m) => m.fields)];
  const lostFields = allF.filter((f) => f.status === 'lost');
  assert.ok(allF.some((f) => f.field === 'timestamp' && f.status === 'not-provided'), 'missing timestamps are not-provided, not lost');
  assert.equal(lostFields.some((f) => f.field === 'timestamp'), false);
  assert.ok(allF.some((f) => f.field === 'branches' && f.status === 'unobservable'), 'branches unobservable, not lost');
  assert.ok(allF.some((f) => f.field === 'toolCalls' && f.status === 'unobservable'), 'tool calls unobservable, not lost');
  assert.equal(r.totals.unobservable, 2);
  assert.equal(lostFields.some((f) => f.field === 'content'), false);
  assert.match(summarizeReport(r), /适配器看不到 2 项/);
});

test('missing attachment bytes are reported lost, never dropped', async () => {
  const conv = await buildConversation({
    sourcePlatform: 'claude',
    conversationId: 'c3',
    title: 'x',
    messages: [
      { role: 'user', content: 'see file', createdAt: '2026-01-01T00:00:00Z',
        attachments: [{ id: 'a1', filename: 'spec.pdf', mimeType: 'application/pdf', byteSize: 100 }] },
    ],
  });
  const r = buildPreservationReport(conv, { branchCapable: true, toolCallsCapable: true });
  const att = r.messages[0].fields.find((f) => f.field === 'attachment:spec.pdf');
  assert.equal(att.status, 'lost');
  assert.match(att.detail, /reference kept/);
});

test('captured attachment and tool roles are preserved', async () => {
  const conv = await buildConversation({
    sourcePlatform: 'deepseek',
    conversationId: 'c4',
    title: 'x',
    messages: [
      { role: 'user', content: 'run it', createdAt: '2026-01-01T00:00:00Z' },
      { role: 'tool_call', content: 'ls', createdAt: '2026-01-01T00:00:01Z' },
      { role: 'assistant', content: 'done', createdAt: '2026-01-01T00:00:02Z',
        attachments: [{ id: 'a2', filename: 'out.txt', mimeType: 'text/plain', byteSize: 3, archivePath: 'attachments/a2' }] },
    ],
  });
  const r = buildPreservationReport(conv, { branchCapable: true, toolCallsCapable: true });
  assert.ok(r.messages[1].fields.some((f) => f.field === 'toolCall' && f.status === 'preserved'));
  assert.equal(r.messages[2].fields.find((f) => f.field === 'attachment:out.txt').status, 'preserved');
});

test('summary line is bilingual and matches totals', async () => {
  const conv = await buildConversation({ sourcePlatform: 'gemini', conversationId: 'c5', messages: [{ role: 'user', content: 'x' }] });
  const r = buildPreservationReport(conv, {});
  const s = summarizeReport(r);
  assert.match(s, /保留 \d+ 项 \/ 转换 \d+ 项 \/ 丢失 \d+ 项/);
  assert.match(s, new RegExp(`丢失 ${r.totals.lost} 项`));
});

test('with a raw layer, lost fields are reported as retained in raw, not lost', async () => {
  const conv = {
    manifest: { conversationId: 'c1', sourcePlatform: 'grok', title: null, exportedAt: 'x', messageCount: 1, attachmentCount: 1 },
    messages: [{ id: 'm1', role: 'user', content: 'hi', createdAt: null, model: null, attachments: [{ filename: 'a.pdf', archivePath: null }] }],
    branches: [],
    raw: { original: 'payload' },
  };
  const r = buildPreservationReport(conv, { branchCapable: false, toolCallsCapable: false });
  assert.equal(r.totals.lost, 0);
  assert.ok(r.totals.rawRetained >= 1, `expected attachment raw-retained, got ${r.totals.rawRetained}`);
  assert.equal(r.totals.notProvided, 2, 'title and timestamp were never provided by the source');
  const all = [...r.fields, ...r.messages.flatMap((m) => m.fields)];
  assert.ok(all.every((f) => f.status !== 'lost'));
  assert.match(summarizeReport(r), /raw 层/);
});

test('receipt separates source-not-provided from lost; summary says so', async () => {
  const conv = await buildConversation({ sourcePlatform: 'kimi', conversationId: 'k1', messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] });
  const r = buildPreservationReport(conv, { branchCapable: true, toolCallsCapable: true });
  assert.equal(r.totals.lost, 0);
  assert.equal(r.totals.notProvided, 3); // title + 2 timestamps
  assert.match(summarizeReport(r), /来源未提供 3 项\(非 Ferry 丢失\)/);
});

test('a file the source itself says it cannot give is lost with that reason', async () => {
  const conv = await buildConversation({ sourcePlatform: 'gemini', conversationId: 'g1', messages: [
    { role: 'assistant', content: 'a', attachments: [{ id: 'x', filename: 'results.xlsx', mimeType: 'application/octet-stream', byteSize: null, missingReason: 'Gemini removed this file (code-execution sandbox); it has no download link' }] },
  ] });
  const r = buildPreservationReport(conv, { branchCapable: true, toolCallsCapable: true });
  const f = r.messages[0].fields.find((x) => x.field === 'attachment:results.xlsx');
  assert.equal(f.status, 'lost');
  assert.match(f.detail, /removed/);
});
