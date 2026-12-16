// Renders the popup's real view code in each state to static HTML, for screenshots (tools/screenshots/popup.py).
import { renderPopup, POPUP_CSS, type PopupState } from '../../apps/extension/lib/popup-view';
import { ROUTE_CSS, FerryRoute } from '../../apps/extension/lib/ui/route';
import { PLATFORMS } from '../../apps/extension/lib/platforms';

const now = Date.parse('2026-12-15T04:00:00Z');
const rec = (id: string, platform: string, title: string, n: number, lastTarget?: string, lastOutcome?: 'done' | 'partial' | 'pending', minsAgo = 3) => ({ id: `${platform}:${id}`, platform, conversationId: id, version: 1, title, messageCount: n, attachmentCount: 1, attachmentBytes: 0, approxTokens: n * 180, capturedAt: '', updatedAt: new Date(now - minsAgo * 60_000).toISOString(), lastTarget, lastOutcome });
const recent = [rec('a', 'chatgpt', 'Landing page copy, warmer tone', 28, 'claude', 'done', 4), rec('b', 'gemini', 'GitHub 项目改进建议', 46, 'kimi', 'partial', 90), rec('c', 'deepseek', 'SQL index review', 12, undefined, undefined, 60 * 26)];
const recentZh = [rec('a', 'chatgpt', '落地页文案改写', 28, 'claude', 'done', 4), rec('b', 'gemini', 'GitHub 项目改进建议', 46, 'kimi', 'partial', 90), rec('c', 'deepseek', 'SQL 索引优化', 12, undefined, undefined, 60 * 26)];
const base = (lang: 'zh' | 'en', over: Partial<PopupState> = {}): PopupState => ({
  lang, theme: 'dark', version: '', view: 'home', page: { platform: 'chatgpt', title: lang === 'zh' ? '落地页文案改写' : 'Landing page copy, warmer tone' }, pageRecord: null, current: recent[0] as never,
  targets: ['claude', 'gemini', 'kimi', 'deepseek', 'doubao', 'yuanbao', 'grok', 'chatgpt'], target: 'claude', pinned: ['claude'], expanded: false, busy: null, job: null, receipt: null, recent: recent as never,
  toast: null, menu: null, error: null, length: null, firstRun: false, shortcut: 'Alt+Shift+F', now, ...(lang === 'zh' ? { recent: recentZh as never, current: recentZh[0] as never } : {}), ...over,
});
const report = {
  version: 1, source: { platform: 'chatgpt', messages: 28, attachments: 2, attachmentsRead: 2, branches: 1, partial: false }, archive: { messages: 28, attachmentsSaved: 2, bytes: 43_008 },
  target: { platform: 'claude', format: 'zip', fileState: 'accepted', promptPlaced: true, messagesPlaced: 28, draftKept: false, tried: [], attachments: [
    { key: 'm2/0', filename: 'pricing-2026.pdf', messageId: 'm2', read: true, saved: true, state: 'accepted', via: 'archive' },
    { key: 'm9/0', filename: 'results.xlsx', messageId: 'm9', read: false, saved: false, state: 'undelivered', via: 'none', reason: 'not-read', sourceReason: 'The platform removed this file.' },
  ] },
};
const okReport = { ...report, target: { ...report.target, attachments: [report.target.attachments[0], { ...report.target.attachments[0], key: 'm4/0', filename: 'logo.png' }] } };
const states: Record<string, PopupState> = {
  'home-more-dark-zh': base('zh', { menu: 'more' as never }),
  'receipt-success-dark-zh': base('zh', { view: 'receipt', receipt: { from: 'chatgpt', to: 'claude', title: '落地页文案改写', report: okReport as never, tokens: 5040, fields: [] } }),
  'home-dark-en': base('en'),
  'home-dark-zh': base('zh'),
  'receipt-success-dark-en': base('en', { view: 'receipt', receipt: { from: 'chatgpt', to: 'claude', title: 'Landing page copy, warmer tone', report: okReport as never, tokens: 5040, fields: [] } }),
  'home-light-zh': base('zh', { theme: 'light' }),
  'home-light-en': base('en', { theme: 'light' }),
  'receipt-success-light-zh': base('zh', { theme: 'light', view: 'receipt', receipt: { from: 'chatgpt', to: 'claude', title: '落地页文案改写', report: okReport as never, tokens: 5040, fields: [] } }),
  'receipt-success-light-en': base('en', { theme: 'light', view: 'receipt', receipt: { from: 'chatgpt', to: 'claude', title: 'Landing page copy, warmer tone', report: okReport as never, tokens: 5040, fields: [] } }),
  'home-expanded-light-en': base('en', { theme: 'light', expanded: true }),
  'unsupported-dark-zh': base('zh', { page: null }),
  'firstrun-light-en': base('en', { theme: 'light', page: null, recent: [], current: null, firstRun: true }),
  'progress-dark-en': base('en', { view: 'progress', job: { id: 'j1', status: 'uploading', from: 'chatgpt', to: 'claude', title: 'Landing page copy, warmer tone' } }),
  'failed-light-zh': base('zh', { theme: 'light', view: 'progress', job: { id: 'j1', status: 'failed', from: 'chatgpt', to: 'kimi', title: '落地页文案改写', error: { code: 'NOT_LOGGED_IN' } } }),
  'receipt-partial-dark-en': base('en', { view: 'receipt', receipt: { from: 'chatgpt', to: 'claude', title: 'Landing page copy, warmer tone', report: report as never, tokens: 5040, fields: [] } }),
  'receipt-partial-dark-zh': base('zh', { view: 'receipt', receipt: { from: 'chatgpt', to: 'claude', title: '落地页文案改写', report: report as never, tokens: 5040, fields: [] } }),
  'receipt-light-zh': base('zh', { theme: 'light', view: 'receipt', receipt: { from: 'chatgpt', to: 'claude', title: '落地页文案改写', report: report as never, tokens: 5040, fields: [] } }),
  'notice-dark-zh': base('zh', { view: 'notice' }),
  'error-light-en': base('en', { theme: 'light', error: { code: 'CAPTURE_FAILED', detail: 'TypeError: cannot read properties of null' } }),
};
(globalThis as any).__render = (name: string) => {
  const s = states[name];
  document.head.insertAdjacentHTML('beforeend', `<style>${POPUP_CSS}${ROUTE_CSS} body{margin:0;background:#888}</style>`);
  document.body.innerHTML = renderPopup(s);
  if (s.view === 'progress' && s.job) {
    const r = new FerryRoute({ icon: `/platforms/${s.job.from}.png`, name: s.job.from }, { icon: `/platforms/${s.job.to}.png`, name: s.job.to });
    document.querySelector('[data-route]')!.appendChild(r.el);
    r.setStage(s.job.status as never);
  }
};
(globalThis as any).__states = Object.keys(states);
void PLATFORMS;
