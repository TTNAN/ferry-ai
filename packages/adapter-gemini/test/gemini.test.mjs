import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches, extract, domSelectors } from '../dist/index.js';

test('matches', () => {
  assert.ok(matches('https://gemini.google.com/app/abc'));
});

test('extract via DOM scrape hook', async () => {
  const conv = await extract({ url: 'https://gemini.google.com/app/abc', domScrape: (sel) => {
    assert.equal(sel, domSelectors);
    return [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }];
  }});
  assert.equal(conv.manifest.sourcePlatform, 'gemini');
  assert.equal(conv.manifest.messageCount, 2);
  assert.equal(conv.branches.length, 0);
});

test('extract without hook throws', async () => {
  await assert.rejects(() => extract({ url: 'https://gemini.google.com/app/abc' }));
});

test('multi-line prompts become one message; the aria-hidden copy is dropped', async () => {
  const u = (c) => ({ role: 'user', content: c });
  const a = (c) => ({ role: 'assistant', content: c });
  const conv = await extract({ url: 'https://gemini.google.com/app/abc', domScrape: () => [
    u('第一行'), u('第二行'), u('第一行'), u('第二行'), a('回答一'),
    u('hi'), u('hi'), a('回答二'),
    u('x'), u('x'), u('y'), u('y'), a('回答三'),
  ]});
  assert.equal(conv.manifest.messageCount, 6);
  assert.deepEqual(conv.messages.filter((m) => m.role === 'user').map((m) => m.content), ['第一行\n第二行', 'hi', 'x\ny']);
});
