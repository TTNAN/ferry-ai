import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTranscript,
  buildHandoffPrompt,
  injectArchive,
  acceptAllowsExt,
  chooseUploadPlan,
} from '../dist/index.js';

const conv = {
  manifest: {
    conversationId: 'c1', sourcePlatform: 'chatgpt', exportedAt: '2026-12-02T00:00:00Z',
    messageCount: 2, attachmentCount: 1,
  },
  messages: [
    { id: 'm1', role: 'user', content: '你好', createdAt: '2026-12-01T10:00:00Z', model: null, attachments: [] },
    { id: 'm2', role: 'assistant', content: '你好!', createdAt: null, model: 'gpt-5', attachments: [{ filename: 'a.pdf', archivePath: null }] },
  ],
  branches: [{ messages: [{ id: 'b1', role: 'assistant', content: 'alternate', createdAt: null, model: null, attachments: [] }] }],
  raw: { hidden_field: 'only-in-raw' },
};

test('transcript carries messages, branches and attachment names, not raw', () => {
  const t = buildTranscript(conv);
  assert.match(t, /# Conversation transcript - chatgpt/);
  assert.match(t, /## 1\. User \(2026-12-01T10:00:00Z\)/);
  assert.match(t, /## 2\. Assistant \(gpt-5\)/);
  assert.match(t, /# Alternate branch 1/);
  assert.match(t, /\[attachment: a\.pdf - not included/);
  assert.match(t, /readable layer only/);
  assert.ok(!t.includes('hidden_field'), 'raw-only fields must not leak into the transcript');
});

test('handoff prompt wording follows the payload kind', () => {
  assert.match(buildHandoffPrompt(conv), /\(c1\.aictx\.zip\) is a complete archive/);
  assert.match(buildHandoffPrompt(conv, 'transcript', 'c1.transcript.md'), /\(c1\.transcript\.md\) is a complete transcript/);
  assert.match(buildHandoffPrompt(conv, 'inline'), /^Below is a complete transcript/);
  for (const p of [buildHandoffPrompt(conv), buildHandoffPrompt(conv, 'inline')])
    assert.match(p, /参考材料/, 'bilingual paragraph stays');
});

test('acceptAllowsExt reads real accept shapes', () => {
  assert.ok(acceptAllowsExt('', '.zip'));
  assert.ok(acceptAllowsExt('application/zip,.aictx', '.zip'));
  assert.ok(acceptAllowsExt('image/*,.md', '.md'));
  assert.ok(acceptAllowsExt('text/plain', '.txt'));
  assert.ok(acceptAllowsExt('*/*', '.zip'));
  assert.ok(!acceptAllowsExt('image/*', '.zip'));
  assert.ok(!acceptAllowsExt('text/plain', '.md')); // .md is not text/plain to a picker
  assert.ok(!acceptAllowsExt('image/png,image/jpeg', '.txt'));
});

test('chooseUploadPlan falls back zip -> md -> txt -> paste', () => {
  assert.deepEqual(chooseUploadPlan([{ disabled: false, visible: true, accept: '' }]), { format: 'zip' });
  assert.deepEqual(chooseUploadPlan([{ disabled: false, visible: true, accept: 'image/*,.md,.txt' }]), { format: 'transcript-md' });
  assert.deepEqual(chooseUploadPlan([{ disabled: false, visible: true, accept: 'text/plain' }]), { format: 'transcript-txt' });
  assert.deepEqual(chooseUploadPlan([{ disabled: false, visible: true, accept: 'image/*' }]), { format: 'paste' });
  assert.deepEqual(chooseUploadPlan([{ disabled: true, visible: true, accept: '' }]), { format: 'paste' });
});

test('injectArchive transcript mode uploads a .md and says so', async () => {
  const uploaded = [];
  const pasted = [];
  const report = await injectArchive(conv, {
    uploadArchive: async (name, bytes) => { uploaded.push([name, bytes.length]); return true; },
    pastePrompt: async (text) => { pasted.push(text); return true; },
  }, 'transcript-md');
  assert.equal(report.ok, true);
  assert.equal(report.formatUsed, 'transcript-md');
  assert.equal(uploaded[0][0], 'c1.transcript.md');
  assert.ok(uploaded[0][1] > 0);
  assert.match(pasted[0], /c1\.transcript\.md\) is a complete transcript/);
});

test('injectArchive default stays the zip path', async () => {
  const uploaded = [];
  const report = await injectArchive(conv, { uploadArchive: async (n) => { uploaded.push(n); return true; }, pastePrompt: async () => true });
  assert.equal(report.formatUsed, 'zip');
  assert.equal(uploaded[0], 'c1.aictx.zip');
});

test('injectArchive leaves the raw layer out unless asked', async () => {
  const withRaw = { ...conv, raw: { secretField: 'only-in-raw' } };
  const has = (bytes) => new TextDecoder().decode(bytes).includes('raw/source.json');
  let sent;
  await injectArchive(withRaw, { uploadArchive: async (_n, b) => { sent = b; return true; }, pastePrompt: async () => true });
  assert.equal(has(sent), false, 'default inject strips raw');
  await injectArchive(withRaw, { uploadArchive: async (_n, b) => { sent = b; return true; }, pastePrompt: async () => true }, 'zip', 'bi', true);
  assert.equal(has(sent), true, 'includeRaw keeps it');
  assert.ok(withRaw.raw, 'caller object untouched');
});

test('buildHandoffPrompt lang: en keeps one short Chinese line, zh keeps one short English line', async () => {
  const { buildConversation } = await import('../dist/index.js');
  const conv = await buildConversation({ sourcePlatform: 'kimi', conversationId: 'c9', messages: [{ role: 'user', content: 'q' }] });
  const en = buildHandoffPrompt(conv, 'inline', undefined, 'en');
  assert.match(en, /^Below is a complete transcript/);
  assert.match(en, /请把以上内容当作我带来的参考对话记录/);
  const zh = buildHandoffPrompt(conv, 'inline', undefined, 'zh');
  assert.match(zh, /^下面是我和 kimi 的一段完整对话记录。/);
  assert.match(zh, /Treat the above as a reference record/);
  const bi = buildHandoffPrompt(conv, 'inline');
  assert.match(bi, /Please read the archive/);
  assert.match(bi, /请阅读存档/);
});

test('rejected upload falls back to the inline transcript, never a false success', async () => {
  const pasted = [];
  const r = await injectArchive(conv, {
    uploadArchive: async () => true,
    verifyUpload: async () => false,
    pastePrompt: async (t) => { pasted.push(t); return true; },
  });
  assert.equal(r.archiveUploaded, false);
  assert.equal(r.uploadFailed, true);
  assert.equal(r.formatUsed, 'paste');
  assert.equal(r.ok, true);
  assert.equal(pasted.length, 1);
  assert.match(pasted[0], /^Below is a complete transcript/);
  assert.match(pasted[0], /## 2\. Assistant/);
});

test('accepted upload keeps the archive prompt', async () => {
  const pasted = [];
  const r = await injectArchive(conv, {
    uploadArchive: async () => true,
    verifyUpload: async () => true,
    pastePrompt: async (t) => { pasted.push(t); return true; },
  });
  assert.equal(r.formatUsed, 'zip');
  assert.equal(r.archiveUploaded, true);
  assert.ok(!r.uploadFailed);
  assert.match(pasted[0], /c1\.aictx\.zip/);
});
