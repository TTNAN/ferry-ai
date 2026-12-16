import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLATFORMS, MATCH_PATTERNS, platformById, platformByUrl, cleanTitle } from './.bundles/platforms.mjs';
import { estimateTokens, timeAgo, fmtTokens } from './.bundles/estimate.mjs';
import { overlayHtml } from './.bundles/overlay.mjs';
import { nextTheme, themeFrom } from './.bundles/theme.mjs';

const ADAPTERS = ['chatgpt', 'claude', 'grok', 'deepseek', 'kimi', 'doubao', 'yuanbao', 'gemini'];

test('every adapter has a platform entry with https patterns and a new-chat page it matches', () => {
  for (const id of ADAPTERS) {
    const p = platformById(id);
    assert.ok(p, `missing platform ${id}`);
    assert.ok(p.patterns.length > 0);
    const host = new URL(p.newChatUrl).host;
    assert.ok(p.patterns.some((pat) => pat.includes(`//${host}/`)), `${id} newChatUrl host not in its patterns`);
  }
  assert.equal(PLATFORMS.length, ADAPTERS.length);
  assert.equal(new Set(MATCH_PATTERNS).size, MATCH_PATTERNS.length, 'no duplicate patterns');
});

const conv = (id, n = 2) => ({ manifest: { conversationId: id, title: `t-${id}`, sourcePlatform: 'kimi', messageCount: n, exportedAt: '2026-12-07T00:00:00Z' }, messages: [] });

test('platformByUrl and cleanTitle', () => {
  assert.equal(platformByUrl('https://chatgpt.com/c/123')?.id, 'chatgpt');
  assert.equal(platformByUrl('https://www.kimi.com/chat/x')?.id, 'kimi');
  assert.equal(platformByUrl('https://example.com/'), undefined);
  assert.equal(platformByUrl(undefined), undefined);
  assert.equal(cleanTitle('帮我梳理财报 - ChatGPT'), '帮我梳理财报');
  assert.equal(cleanTitle('Claude'), null);
  for (const p of PLATFORMS) assert.equal(p.icon, `platforms/${p.id}.png`);
});

test('estimateTokens counts CJK per character and Latin per ~4 chars', () => {
  assert.equal(estimateTokens('你好世界'), 4);
  assert.equal(estimateTokens('abcdefgh'), 2);
  assert.equal(fmtTokens(250_000, 'en'), '250k');
  assert.equal(fmtTokens(125_000, 'zh'), '12.5 万');
});

test('timeAgo in both languages', () => {
  const now = Date.parse('2026-12-08T12:00:00Z');
  assert.equal(timeAgo('2026-12-08T11:59:30Z', now, 'zh'), '刚刚');
  assert.equal(timeAgo('2026-12-08T10:00:00Z', now, 'en'), '2h ago');
  assert.equal(timeAgo('2026-12-07T10:00:00Z', now, 'zh'), '昨天');
  assert.equal(timeAgo('not a date', now, 'en'), '');
});

test('theme cycles auto → dark → light', () => {
  assert.equal(themeFrom(undefined), 'light');
  assert.equal(themeFrom('auto'), 'auto');
  assert.equal(nextTheme('auto'), 'dark');
  assert.equal(nextTheme('light'), 'auto');
});

test('overlayHtml escapes text and marks step states', () => {
  const html = overlayHtml({ tone: 'busy', title: '<x>', steps: [{ label: 'a', state: 'done' }, { label: 'b', state: 'active' }], closeLabel: 'Close', brandIcon: 'i.png' });
  assert.match(html, /&lt;x&gt;/);
  assert.match(html, /class="st done"/);
  assert.match(html, /class="st active"/);
});
