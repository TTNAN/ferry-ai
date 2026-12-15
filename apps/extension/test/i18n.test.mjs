import { test } from 'node:test';
import assert from 'node:assert/strict';
import { S, langFrom, fieldLabel, detailLabel } from './.bundles/strings.mjs';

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
});const baseState = (lang, over = {}) => ({
  lang, theme: 'auto', version: '0.1.0', view: 'home', page: { platform: 'chatgpt', title: 'Q3 <earnings>' },
  current: null, target: 'claude', lastTarget: 'claude', busy: null, receipt: null, recent: [], notice: null,
  menuOpen: false, confirmClear: false, shortcut: 'Alt+Shift+F', now: Date.parse('2026-12-08T03:00:00Z'), ...over,
});

test('fieldLabel/detailLabel translate known report tokens', () => {
  assert.equal(fieldLabel('timestamp', 'zh'), '时间戳');
  assert.equal(fieldLabel('attachment:report.pdf', 'zh'), '附件 · report.pdf');
  assert.equal(detailLabel('source did not provide a title', 'zh'), '来源没有提供标题');
  assert.equal(detailLabel('3 branch(es) archived', 'zh'), '已存档 3 条分支');
  assert.equal(fieldLabel('timestamp', 'en'), 'timestamp');
});

