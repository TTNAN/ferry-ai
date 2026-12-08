import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createZip, buildArchiveEntries, buildConversation, buildHandoffPrompt } from '../dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const golden = JSON.parse(await readFile(path.join(here, '../../adapter-chatgpt/test/fixtures/golden-conversation.json'), 'utf8'));

test('buildArchiveEntries covers manifest, messages, branches, attachments index', () => {
  const entries = buildArchiveEntries(golden);
  const paths = entries.map((e) => e.path);
  assert.deepEqual(paths, [
    'manifest.json',
    'messages/0001.json', 'messages/0002.json', 'messages/0003.json', 'messages/0004.json',
    'branches/branch-1/0001.json',
    'attachments/index.json',
  ]);
});

test('createZip produces a deterministic store-only zip', () => {
  const entries = buildArchiveEntries(golden);
  const a = createZip(entries);
  const b = createZip(entries);
  assert.deepEqual(a, b);
  assert.equal(a[0], 0x50); // P
  assert.equal(a[1], 0x4b); // K
  const text = new TextDecoder().decode(a);
  assert.ok(text.includes('manifest.json'));
  assert.ok(text.includes('messages/0001.json'));
});

test('buildHandoffPrompt states counts and the reference-not-memory framing', () => {
  const prompt = buildHandoffPrompt(golden);
  assert.ok(prompt.includes('4 messages'));
  assert.ok(prompt.includes('2 attachment(s)'));
  assert.ok(prompt.includes('1 alternate branch(es)'));
  assert.ok(prompt.includes('reference material'));
  assert.ok(!prompt.includes('shared conversation history'));
});

test('archive keeps the raw source layer when provided, omits it when absent', async () => {
  const conv = await buildConversation({
    sourcePlatform: 'test',
    conversationId: 'r1',
    messages: [{ role: 'user', content: 'hi', raw: undefined }],
    raw: { platformSpecific: { weirdField: [1, 2, 3] } },
  });
  const entries = buildArchiveEntries(conv);
  const rawEntry = entries.find((e) => e.path === 'raw/source.json');
  assert.ok(rawEntry, 'raw/source.json exists');
  assert.match(rawEntry.content, /weirdField/);
  const plain = await buildConversation({ sourcePlatform: 'test', conversationId: 'r2', messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(buildArchiveEntries(plain).some((e) => e.path.startsWith('raw/')), false);
});

test('handoff prompt is bilingual and honest in both languages', async () => {
  const conv = await buildConversation({ sourcePlatform: 'test', conversationId: 'b1', messages: [{ role: 'user', content: 'hi' }] });
  const prompt = buildHandoffPrompt(conv);
  assert.ok(prompt.includes('reference material'));
  assert.ok(prompt.includes('参考材料'));
  assert.ok(!prompt.includes('shared conversation history'));
  assert.ok(!prompt.includes('共同的对话历史'));
});

test('attachment files travel inside the archive as bytes', async () => {
  const { bytesToBase64, base64ToBytes, refreshAttachmentCounts } = await import('../dist/index.js');
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 128, 7]);
  const conv = await buildConversation({
    sourcePlatform: 'yuanbao',
    conversationId: 'c1',
    messages: [{ role: 'assistant', content: 'here', attachments: [{ id: 'https://x/a.png', filename: 'a.png', mimeType: 'image/png', byteSize: 8, archivePath: 'attachments/001-a.png' }] }],
  });
  conv.files = { 'attachments/001-a.png': bytesToBase64(png) };
  refreshAttachmentCounts(conv);
  assert.equal(conv.manifest.missingAttachmentCount, 0);
  assert.deepEqual(Array.from(base64ToBytes(bytesToBase64(png))), Array.from(png));
  const entries = buildArchiveEntries(conv);
  const f = entries.find((e) => e.path === 'attachments/001-a.png');
  assert.ok(f && f.content instanceof Uint8Array);
  const zip = createZip(entries);
  // The raw bytes appear verbatim in the store-only zip.
  const hay = Buffer.from(zip);
  assert.ok(hay.includes(Buffer.from(png)));
});
