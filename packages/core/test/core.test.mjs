import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createZip, buildArchiveEntries, buildHandoffPrompt } from '../dist/index.js';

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
