import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mapClaudeConversation, matches, conversationIdFromUrl, extract, inject } from '../dist/index.js';
import { verifyAgainstManifest } from '@ferry/core';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(await readFile(path.join(here, 'fixtures/claude-conversation.json'), 'utf8'));

test('matches() recognises Claude URLs', () => {
  assert.ok(matches('https://claude.ai/chat/conv-claude-1'));
  assert.ok(!matches('https://chatgpt.com/c/x'));
});

test('conversationIdFromUrl()', () => {
  assert.equal(conversationIdFromUrl('https://claude.ai/chat/conv-claude-1'), 'conv-claude-1');
  assert.equal(conversationIdFromUrl('https://claude.ai/'), null);
});

test('maps fixture to .aictx (counts, branch, attachment, roles)', async () => {
  const conv = await mapClaudeConversation(fixture);
  assert.equal(conv.manifest.messageCount, 4);
  assert.equal(conv.manifest.sourcePlatform, 'claude');
  assert.equal(conv.manifest.title, 'Tokyo itinerary');
  assert.equal(conv.manifest.attachmentCount, 1);
  assert.equal(conv.branches.length, 1);
  assert.equal(conv.branches[0].forkAtMessageId, 'c2');
  assert.deepEqual(conv.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
  assert.equal(conv.messages[0].parentId, null);
  const report = verifyAgainstManifest(conv);
  assert.equal(report.ok, true);
});

test('extract() uses injected fetch: organizations then chat_conversations', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    if (url === '/api/organizations') return { ok: true, json: async () => [{ uuid: 'org-1' }] };
    return { ok: true, json: async () => fixture };
  };
  const conv = await extract({ url: 'https://claude.ai/chat/conv-claude-1', fetchFn });
  assert.equal(calls[0], '/api/organizations');
  assert.ok(calls[1].startsWith('/api/organizations/org-1/chat_conversations/conv-claude-1'));
  assert.equal(conv.manifest.messageCount, 4);
});

test('inject() uploads archive and places prompt via hooks', async () => {
  const conv = await mapClaudeConversation(fixture);
  const uploaded = [];
  const pasted = [];
  const report = await inject(conv, {
    uploadArchive: async (name, bytes) => { uploaded.push({ name, size: bytes.length }); return true; },
    pastePrompt: async (t) => { pasted.push(t); return true; },
  });
  assert.equal(report.ok, true);
  assert.equal(uploaded[0].name, 'conv-claude-1.aictx.zip');
  assert.ok(uploaded[0].size > 100);
  assert.ok(pasted[0].includes('4 messages'));
  assert.ok(pasted[0].includes('reference material'));
  assert.deepEqual(report.undeliverableAttachments, ['museum-ticket.pdf']);
});

test('inject() reports failure when hooks are absent', async () => {
  const conv = await mapClaudeConversation(fixture);
  const report = await inject(conv, {});
  assert.equal(report.ok, false);
  assert.equal(report.archiveUploaded, false);
});

test('pasted documents travel as files; uploaded files keep their download link', async () => {
  const conv = await mapClaudeConversation({
    uuid: 'c-files',
    name: 'files',
    chat_messages: [
      { uuid: 'u1', sender: 'human', text: 'see attached', parent_message_uuid: null,
        attachments: [{ id: 'a1', file_name: 'notes.md', file_type: 'text/markdown', file_size: 11, extracted_content: '# my notes\n' }],
        files: [{ uuid: 'f1', file_name: 'shot.png', file_kind: 'image', preview_url: '/api/org/files/f1/preview' }] },
      { uuid: 'a2', sender: 'assistant', text: 'got it', parent_message_uuid: 'u1' },
    ],
  });
  const [md, png] = conv.messages[0].attachments;
  assert.equal(md.archivePath, 'attachments/001-notes.md');
  assert.equal(Buffer.from(conv.files[md.archivePath], 'base64').toString(), '# my notes\n');
  assert.equal(png.archivePath, undefined);
  assert.equal(png.url, '/api/org/files/f1/preview');
  assert.equal(conv.manifest.missingAttachmentCount, 1);
});
