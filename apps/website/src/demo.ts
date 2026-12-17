// Homepage demo: the hero's three windows play one transfer with the extension's real popup code.
// Left window: pick a source. Popup: press the take button. Messages and files cross the river,
// Claude's composer fills with the archive and handoff, then the popup shows the receipt (~7 s).
// Without JavaScript the static hero stays as it is.
import { renderPopup, POPUP_CSS, type PopupState } from '../../extension/lib/popup-view';
import { ROUTE_CSS, FerryRoute } from '../../extension/lib/ui/route';

type Lang = 'zh' | 'en';
type Src = 'chatgpt' | 'gemini' | 'deepseek' | 'kimi';
const stage = document.querySelector<HTMLElement>('[data-demo]');
const lang: Lang = document.documentElement.lang.startsWith('zh') ? 'zh' : 'en';
const T = (zh: string, en: string) => (lang === 'zh' ? zh : en);

const SRC: Record<Src, { host: string; name: string; title: string; chat: [string, string, string]; msgs: number }> = {
  chatgpt: { host: 'chatgpt.com', name: 'ChatGPT', title: T('英伟达 Q3 财报整理', 'NVIDIA Q3 earnings'), msgs: 28,
    chat: [T('帮我把英伟达 Q3 财报整理成表格。', 'Break down NVIDIA’s Q3 earnings into a table.'), T('数据中心收入是主角，同比大幅增长，毛利率维持在七成以上……', 'Data-center revenue was the story: up sharply year on year, with margins holding in the mid-70s…'), T('再和上个季度的指引对比一下。', 'Now compare guidance with last quarter.')] },
  gemini: { host: 'gemini.google.com', name: 'Gemini', title: T('东京五天行程', 'Five days in Tokyo'), msgs: 34,
    chat: [T('帮我排一个东京五天的行程，预算一万。', 'Plan five days in Tokyo on a mid-range budget.'), T('第一天浅草和上野，第二天去涩谷和原宿，晚上……', 'Day one: Asakusa and Ueno. Day two: Shibuya and Harajuku, then…'), T('交通换成 JR Pass，再算一遍。', 'Redo it with a JR Pass.')] },
  deepseek: { host: 'chat.deepseek.com', name: 'DeepSeek', title: T('SQL 索引优化', 'SQL index review'), msgs: 12,
    chat: [T('这段 SQL 为什么这么慢？', 'Why is this SQL query so slow?'), T('主要是 orders 表缺少联合索引，查询走了全表扫描……', 'The orders table has no composite index, so it scans the whole table…'), T('写出建索引的语句。', 'Write the CREATE INDEX statement.')] },
  kimi: { host: 'kimi.com', name: 'Kimi', title: T('行业报告总结', 'Industry report summary'), msgs: 19,
    chat: [T('总结这份 40 页的行业报告。', 'Summarize this 40-page industry report.'), T('报告的核心结论有三点：需求回暖、价格企稳、产能……', 'Three takeaways: demand is recovering, prices are steady, and capacity…'), T('把第三点展开讲讲。', 'Expand on the third point.')] },
};
const ARCH: Record<Src, string> = { chatgpt: 'nvidia-q3', gemini: 'tokyo-trip', deepseek: 'sql-index', kimi: 'industry-report' };
const FILES: Record<Src, [string, string]> = { chatgpt: ['nvidia-q3.pdf', 'guidance.xlsx'], gemini: ['flights.pdf', 'hotel.png'], deepseek: ['schema.sql', 'explain.png'], kimi: ['report.pdf', 'chart.png'] };

if (stage) init(stage);

function init(stage: HTMLElement) {
  const now = Date.now();
  let src: Src = 'chatgpt';
  let timers: number[] = [];
  let route: FerryRoute | null = null;
  let view: 'home' | 'progress' | 'receipt' = 'home';
  let status = 'capturing';
  let played = false;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const theme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light') as 'dark' | 'light';

  // live popup in a shadow root, so its CSS never meets the site's
  const host = document.createElement('div');
  host.className = 'popup live';
  const root = host.attachShadow({ mode: 'open' });
  stage.querySelectorAll<HTMLElement>('img.popup').forEach((i) => i.style.setProperty('display', 'none', 'important'));
  stage.insertBefore(host, stage.querySelector('.demo-ctl'));
  root.innerHTML = `<style>${POPUP_CSS}${ROUTE_CSS}
:host{display:block;text-align:left;line-height:normal;letter-spacing:normal}.scale{width:360px;transform-origin:0 0}
.pop{max-height:none!important;border-radius:23px;box-shadow:var(--pop-shadow);overflow:hidden}.pop .body{overflow:visible!important}
.cta.press{transform:scale(.97);filter:brightness(1.08)}
button{cursor:default}button[data-act=go],button[data-act=back],button[data-act=theme],button[data-act=cancel-job]{cursor:pointer}
</style><div class="scale"></div>`;
  const box = root.querySelector<HTMLElement>('.scale')!;
  const fit = () => { const w = host.clientWidth || 340; box.style.transform = `scale(${w / 360})`; host.style.height = `${box.firstElementChild ? (box.firstElementChild as HTMLElement).offsetHeight * (w / 360) : 0}px`; };

  const rec = (id: string, platform: string, title: string, n: number, lastTarget?: string, lastOutcome?: 'done' | 'partial', mins = 3) => ({ id: `${platform}:${id}`, platform, conversationId: id, version: 1, title, messageCount: n, attachmentCount: 1, attachmentBytes: 0, approxTokens: n * 180, capturedAt: '', updatedAt: new Date(now - mins * 60_000).toISOString(), lastTarget, lastOutcome });
  const recents = () => (Object.keys(SRC) as Src[]).filter((k) => k !== src).slice(0, 2).map((k, i) => rec(`r${i}`, k, SRC[k].title, SRC[k].msgs, i ? undefined : 'claude', i ? undefined : 'done', i ? 60 * 26 : 90));
  const state = (): PopupState => {
    const s = SRC[src];
    const cur = rec('cur', src, s.title, s.msgs);
    const att = (key: string, filename: string) => ({ key, filename, messageId: key.split('/')[0], read: true, saved: true, state: 'accepted', via: 'archive' });
    const report = { version: 1, source: { platform: src, messages: s.msgs, attachments: 2, attachmentsRead: 2, branches: 1, partial: false }, archive: { messages: s.msgs, attachmentsSaved: 2, bytes: 43_008 },
      target: { platform: 'claude', format: 'zip', fileState: 'accepted', promptPlaced: true, messagesPlaced: s.msgs, draftKept: false, tried: [], attachments: [att('m2/0', FILES[src][0]), att('m4/0', FILES[src][1])] } };
    return {
      lang, theme: theme(), version: '', view, page: { platform: src, title: s.title }, pageRecord: null, current: cur as never,
      targets: ['claude', 'gemini', 'kimi', 'deepseek', 'doubao', 'yuanbao', 'grok', 'chatgpt'].filter((x) => x !== src).concat(src) as never, target: 'claude', pinned: ['claude'], expanded: false, busy: null,
      job: view === 'progress' ? ({ id: 'demo', status, from: src, to: 'claude', title: s.title } as never) : null,
      receipt: view === 'receipt' ? ({ from: src, to: 'claude', title: s.title, report, tokens: s.msgs * 180, fields: [] } as never) : null,
      recent: recents() as never, toast: null, menu: null, error: null, length: null, firstRun: false, shortcut: 'Alt+Shift+F', now,
    } as PopupState;
  };
  const html = (s: PopupState) => renderPopup(s).replace(/src="\/?platforms\//g, 'src="/img/p/').replace(/\/icon\/128\.png/g, '/img/logo.png');
  const paint = () => {
    const keep = view === 'progress' && route ? route.el : null;
    box.innerHTML = html(state());
    if (view === 'progress') {
      if (!route) route = new FerryRoute({ icon: `/img/p/${src}.png`, name: SRC[src].name }, { icon: '/img/p/claude.png', name: 'Claude' });
      box.querySelector('[data-route]')?.appendChild(keep ?? route.el);
      route.setStage(status as never);
    } else { route?.destroy(); route = null; }
    fit();
  };

  // left window, tags and right window
  const left = stage.querySelector<HTMLElement>('.win.l')!;
  const right = stage.querySelector<HTMLElement>('.win.r')!;
  const tagFrom = stage.querySelector<HTMLElement>('.tag.tl')!;
  const setSource = (k: Src) => {
    src = k;
    const s = SRC[k];
    left.querySelector<HTMLImageElement>('.bar img')!.src = `/img/p/${k}.png`;
    left.querySelector('.bar .host')!.textContent = s.host;
    left.querySelectorAll('.srcs button').forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.src === k)));
    const b = left.querySelectorAll('.body .b');
    s.chat.forEach((t, i) => (b[i].textContent = t));
    tagFrom.textContent = `${T('从', 'FROM')} · ${s.name.toUpperCase()}`;
    right.querySelector('.chip .f')!.textContent = `${ARCH[k]}.aictx.zip · ${T(`${s.msgs} 条消息`, `${s.msgs} messages`)}`;
    right.querySelector('.compose .t')!.textContent = T(`这是从 ${s.name} 带来的对话，存档已附上，请接着……`, `Continuing a conversation from ${s.name}. The archive is attached…`);
  };
  const clear = () => { timers.forEach(clearTimeout); timers = []; stage.querySelectorAll('.parcel').forEach((p) => p.remove()); };
  const reset = () => { clear(); view = 'home'; status = 'capturing'; stage.classList.remove('run', 'placed', 'typed', 'ready', 'done'); paint(); };
  const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

  // a message or file crossing along the river under the popup
  const RIVER = 'M360 470 C 480 570, 690 570, 830 548';
  const parcel = (kind: 'msg' | 'file', label = '') => {
    if (reduce || stage.clientWidth < 1180) return;
    const p = document.createElement('span');
    p.className = `parcel ${kind}`;
    p.textContent = label;
    p.style.offsetPath = `path('${RIVER}')`;
    stage.appendChild(p);
    const a = p.animate([{ offsetDistance: '0%', opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.85 }, { offsetDistance: '100%', opacity: 0 }], { duration: 1500, easing: 'cubic-bezier(.45,0,.3,1)' });
    a.onfinish = () => p.remove();
  };

  const play = () => {
    reset(); played = true;
    stage.classList.add('run');
    box.querySelector('[data-act="go"]')?.classList.add('press');
    const steps: [number, string][] = [[350, 'capturing'], [1150, 'packing'], [2000, 'opening'], [2850, 'uploading'], [3700, 'verifying'], [4500, 'ready']];
    at(350, () => { view = 'progress'; status = 'capturing'; paint(); });
    for (const [t, st] of steps.slice(1)) at(t, () => { status = st; paint(); });
    [1250, 1450, 1650, 1850].forEach((t) => at(t, () => parcel('msg')));
    at(2600, () => parcel('file', FILES[src][0]));
    at(2850, () => parcel('file', FILES[src][1]));
    at(3150, () => stage.classList.add('placed'));
    at(3800, () => stage.classList.add('typed'));
    at(4600, () => stage.classList.add('ready'));
    at(5600, () => { view = 'receipt'; paint(); stage.classList.add('done'); });
  };

  // wiring
  root.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'go' && view === 'home') play();
    else if (act === 'back' || act === 'cancel-job') reset();
    else if (act === 'theme') document.querySelector<HTMLElement>('[data-theme-toggle]')?.click();
  });
  left.querySelectorAll<HTMLElement>('.srcs button').forEach((b) => b.addEventListener('click', () => { setSource(b.dataset.src as Src); reset(); }));
  stage.querySelector('[data-replay]')?.addEventListener('click', play);
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  new ResizeObserver(fit).observe(host);
  stage.classList.add('live');
  reset();
  // play once on its own when the hero is in view, unless the visitor prefers less motion or already acted
  if (!reduce) setTimeout(() => { if (!played && stage.getBoundingClientRect().top < innerHeight) play(); }, 1800);
}
