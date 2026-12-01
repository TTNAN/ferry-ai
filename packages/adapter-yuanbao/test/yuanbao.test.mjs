import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches, extract, domSelectors } from '../dist/index.js';

test('matches', () => {
  assert.ok(matches('https://yuanbao.tencent.com/chat/abc'));
});

test('extract via DOM scrape hook', async () => {
  const conv = await extract({ url: 'https://yuanbao.tencent.com/chat/abc', domScrape: (sel) => {
    assert.equal(sel, domSelectors);
    return [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }];
  }});
  assert.equal(conv.manifest.sourcePlatform, 'yuanbao');
  assert.equal(conv.manifest.messageCount, 2);
  assert.equal(conv.branches.length, 0);
});

test('extract without hook throws', async () => {
  await assert.rejects(() => extract({ url: 'https://yuanbao.tencent.com/chat/abc' }));
});
