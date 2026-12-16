// README animation: the popup's real view code playing one transfer (home → crossing → receipt).
import { renderPopup, POPUP_CSS, type PopupState } from '../../apps/extension/lib/popup-view';
import { ROUTE_CSS, FerryRoute } from '../../apps/extension/lib/ui/route';

const now = Date.parse('2026-12-16T04:00:00Z');
const rec = (id: string, platform: string, title: string, n: number, lastTarget?: string, lastOutcome?: 'done' | 'partial', minsAgo = 3) => ({ id: `${platform}:${id}`, platform, conversationId: id, version: 1, title, messageCount: n, attachmentCount: 1, attachmentBytes: 0, approxTokens: n * 180, capturedAt: '', updatedAt: new Date(now - minsAgo * 60_000).toISOString(), lastTarget, lastOutcome });
const titles = { zh: ['落地页文案改写', 'GitHub 项目改进建议', 'SQL 索引优化'], en: ['Landing page copy, warmer tone', 'GitHub project review', 'SQL index review'] };
const att = (key: string, filename: string) => ({ key, filename, messageId: key.split('/')[0], read: true, saved: true, state: 'accepted', via: 'archive' });
const report = { version: 1, source: { platform: 'chatgpt', messages: 28, attachments: 2, attachmentsRead: 2, branches: 1, partial: false }, archive: { messages: 28, attachmentsSaved: 2, bytes: 43_008 },
  target: { platform: 'claude', format: 'zip', fileState: 'accepted', promptPlaced: true, messagesPlaced: 28, draftKept: false, tried: [], attachments: [att('m2/0', 'pricing-2026.pdf'), att('m4/0', 'logo.png')] } };

(globalThis as any).__play = (lang: 'zh' | 'en', theme: 'light' | 'dark') => {
  const T = titles[lang];
  const recent = [rec('b', 'gemini', T[1], 46, 'kimi', 'partial', 90), rec('c', 'deepseek', T[2], 12, undefined, undefined, 60 * 26)];
  const cur = rec('a', 'chatgpt', T[0], 28);
  const S = (over: Partial<PopupState> = {}): PopupState => ({
    lang, theme, version: '', view: 'home', page: { platform: 'chatgpt', title: T[0] }, pageRecord: null, current: cur as never,
    targets: ['claude', 'gemini', 'kimi', 'deepseek', 'doubao', 'yuanbao', 'grok', 'chatgpt'], target: 'claude', pinned: ['claude'], expanded: false, busy: null, job: null, receipt: null, recent: recent as never,
    toast: null, menu: null, error: null, length: null, firstRun: false, shortcut: 'Alt+Shift+F', now, ...over,
  });
  document.head.insertAdjacentHTML('beforeend', `<style>${POPUP_CSS}${ROUTE_CSS} body{margin:0;background:transparent} .pop{height:600px!important;max-height:600px!important}
  .press{transform:scale(.97);filter:brightness(1.08);transition:transform .12s,filter .12s}</style>`);
  let route: FerryRoute | null = null;
  const pop = (s: PopupState) => {
    route?.destroy(); route = null;
    document.body.innerHTML = renderPopup(s);
    if (s.view === 'progress' && s.job) {
      route = new FerryRoute({ icon: `/platforms/${s.job.from}.png`, name: s.job.from }, { icon: `/platforms/${s.job.to}.png`, name: s.job.to });
      document.querySelector('[data-route]')!.appendChild(route.el);
      route.setStage(s.job.status as never);
    }
  };
  const job = (status: string) => ({ id: 'j', status, from: 'chatgpt', to: 'claude', title: T[0] }) as never;
  const at = (sec: number, fn: () => void) => setTimeout(fn, sec * 1000);
  pop(S());
  at(1.0, () => document.querySelector('[data-act="go"]')?.classList.add('press'));
  at(1.3, () => pop(S({ view: 'progress', job: job('capturing') })));
  // advance the checklist with the real view code, keeping the same crossing animation
  const stage = (st: string) => { const el = route!.el; document.body.innerHTML = renderPopup(S({ view: 'progress', job: job(st) })); document.querySelector('[data-route]')!.appendChild(el); route!.setStage(st as never); };
  for (const [t, st] of [[2.3, 'packing'], [3.3, 'opening'], [4.3, 'uploading'], [5.3, 'verifying'], [6.3, 'ready']] as const) at(t, () => stage(st));
  at(7.6, () => pop(S({ view: 'receipt', receipt: { from: 'chatgpt', to: 'claude', title: T[0], report: report as never, tokens: 5040, fields: [] } })));
};
