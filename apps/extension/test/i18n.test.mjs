import { test } from 'node:test';
import assert from 'node:assert/strict';
import { S, langFrom, fieldLabel, detailLabel } from '../lib/.test-strings.mjs';
import { shellHtml, receiptLines } from '../lib/.test-popup-view.mjs';

test('langFrom: stored choice wins, else browser UI language', () => {
  assert.equal(langFrom('en-US', 'zh'), 'zh');
  assert.equal(langFrom('zh-CN', undefined), 'zh');
  assert.equal(langFrom('zh-TW', undefined), 'zh');
  assert.equal(langFrom('en-US', undefined), 'en');
  assert.equal(langFrom('fr-FR', undefined), 'en');
  assert.equal(langFrom(undefined, undefined), 'en');
});

test('every UI string has both languages', () => {
  for (const [key, v] of Object.entries(S)) {
    assert.ok(v.zh !== undefined && v.en !== undefined, `missing language on ${key}`);
  }
});

test('shellHtml: single language per render, toggle shows the other language', () => {
  const zh = shellHtml('zh');
  assert.match(zh, /带走这段对话/);
  assert.match(zh, />EN</);
  assert.doesNotMatch(zh, /Take this chat<\/button>/);
  const en = shellHtml('en');
  assert.match(en, /Take this chat<\/button>/);
  assert.match(en, />中文</);
  assert.doesNotMatch(en, /带走这段对话<\/button>/);
});

const sampleReceipt = {
  platform: 'kimi',
  manifest: { messageCount: 8, attachmentCount: 0 },
  branchCount: 0,
  archiveBytes: 12_000,
  rawIncluded: true,
  report: {
    totals: { preserved: 9, converted: 0, lost: 0, notProvided: 9, rawRetained: 0 },
    fields: [{ field: 'title', status: 'not-provided', detail: 'source did not provide a title' }],
    messages: [{ messageId: 'm1', fields: [{ field: 'timestamp', status: 'not-provided', detail: 'source did not provide a timestamp' }] }],
  },
  warnings: ['没能滚到对话最顶部,更早的消息可能没读到'],
};

test('receiptLines: zh output carries no English UI sentences, en carries no Chinese', () => {
  const zh = receiptLines(sampleReceipt, 'zh').join('\n');
  assert.match(zh, /已捕获并校验/);
  assert.match(zh, /来源没有提供/);
  assert.doesNotMatch(zh, /Not provided by the source/);
  const en = receiptLines(sampleReceipt, 'en').join('\n');
  assert.match(en, /Captured and verified/);
  assert.match(en, /Not provided by the source/);
  assert.doesNotMatch(en, /来源没有提供/);
});

test('fieldLabel/detailLabel translate known report tokens', () => {
  assert.equal(fieldLabel('timestamp', 'zh'), '时间戳');
  assert.equal(fieldLabel('attachment:report.pdf', 'zh'), '附件:report.pdf');
  assert.equal(detailLabel('source did not provide a title', 'zh'), '来源没有提供标题');
  assert.equal(detailLabel('3 branch(es) archived', 'zh'), '已存档 3 条分支');
  assert.equal(fieldLabel('timestamp', 'en'), 'timestamp');
});

test('renderOutHtml escapes HTML and wraps digit runs in number spans', async () => {
  const { renderOutHtml } = await import('../lib/.test-popup-view.mjs');
  const html = renderOutHtml('保留 15 / 丢失 0 <b>x</b>');
  assert.ok(html.includes('<span class="num">15</span>'));
  assert.ok(html.includes('<span class="num">0</span>'));
  assert.ok(html.includes('&lt;b&gt;'));
  assert.ok(!html.includes('<b>'));
});
