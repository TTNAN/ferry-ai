import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildConversation } from '../../core/dist/index.js';
import { scanText, scanConversation, applyRedactions, summarize, mask } from '../dist/index.js';

test('finds keys, tokens, private keys, db urls, passwords, emails and phones', () => {
  const text = [
    'my key is sk-proj-ABCDEFGHIJKLMNOPQRSTUVWX1234 ok',
    'gh: ghp_abcdefghijklmnopqrstuvwxyz0123456789',
    'aws AKIAIOSFODNN7EXAMPLE',
    'Authorization: Bearer abcdefghijklmnop1234567890',
    'db postgres://admin:hunter22@db.example.com:5432/app',
    'password: s3cretpass',
    'mail me at jane.doe@example.com or 138 1234 5678',
    '-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----',
  ].join('\n');
  const f = scanText(text, 'm1', 0);
  const s = summarize(f);
  assert.equal(s['api-key'], 3);
  assert.equal(s.token, 1);
  assert.equal(s['db-url'], 1);
  assert.equal(s.password, 1);
  assert.equal(s.email, 1);
  assert.equal(s.phone, 1);
  assert.equal(s['private-key'], 1);
  for (const x of f) assert.ok(!x.masked.includes('hunter22') && !x.context.includes('ABCDEFGHIJKLMNOP'));
});

test('custom words, high-only and no false hits on plain prose', () => {
  assert.equal(scanText('Project Bluebird ships Friday', 'm', 0, { customWords: ['bluebird'] })[0].category, 'custom');
  assert.equal(scanText('call +1 415 555 0100', 'm', 0, { highOnly: true }).length, 0);
  assert.equal(scanText('The quick brown fox jumps over 12 lazy dogs in 2026.', 'm', 0).length, 0);
  assert.equal(mask('abcdefghijkl'), 'ab••••••••kl');
});

test('redaction works on a copy; original untouched; keep and replace honoured', async () => {
  const conv = await buildConversation({ sourcePlatform: 'x', conversationId: 'c', messages: [
    { role: 'user', content: 'key sk-ant-ABCDEFGHIJKLMNOPQRSTUVWXYZ and mail a@b.co' },
    { role: 'assistant', content: 'nothing here' },
  ] });
  const f = scanConversation(conv);
  assert.equal(f.length, 2);
  const { conv: red, changed } = applyRedactions(conv, f);
  assert.equal(changed, 1);
  assert.match(red.messages[0].content, /\[API_KEY REDACTED\]/);
  assert.match(red.messages[0].content, /a@b\.co/, 'low risk kept by default');
  assert.match(conv.messages[0].content, /sk-ant-/);
  const email = f.find((x) => x.category === 'email');
  const key = f.find((x) => x.category === 'api-key');
  const r2 = applyRedactions(conv, f, { [email.id]: { action: 'replace', with: 'me@example' }, [key.id]: { action: 'keep' } });
  assert.match(r2.conv.messages[0].content, /sk-ant-.*me@example/);
  assert.equal(red.messages[1], conv.messages[1]);
});
