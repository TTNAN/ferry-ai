/**
 * Pure popup view: state in, HTML out. No wxt/browser import, so tests and
 * the screenshot harness can render every state standalone. Interaction is
 * wired in entrypoints/popup/main.ts through data-act attributes.
 */
import { S, fieldLabel, detailLabel, type Lang } from './strings';
import { PLATFORMS, platformById } from './platforms';
import type { HistoryEntry } from './history';
import { themeCss, FONT_STACK, SERIF_STACK, type Theme } from './theme';
import { fmtSize, fmtTokens, timeAgo, LONG_CHAT_TOKENS } from './estimate';

export type NoticeKind = 'ok' | 'info' | 'warn' | 'err';

export interface CurrentCapture {
  id: string;
  title: string | null;
  platform: string;
  messageCount: number;
  approxTokens: number;
}

export interface PopupState {
  lang: Lang;
  theme: Theme;
  version: string;
  view: 'home' | 'receipt';
  /** The active tab, when Ferry supports it. */
  page: { platform: string; title: string | null } | null;
  current: CurrentCapture | null;
  target: string;
  lastTarget: string | null;
  busy: null | 'take' | 'go';
  receipt: any | null;
  recent: HistoryEntry[];
  notice: { kind: NoticeKind; text: string } | null;
  menuOpen: boolean;
  confirmClear: boolean;
  shortcut: string | null;
  now: number;
}

export function esc(t: string): string {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const pname = (id: string, lang: Lang) => platformById(id)?.name[lang] ?? id;

const I = {
  arrow: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`,
  back: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>`,
  down: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>`,
  place: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 12h8M12 8v8"/></svg>`,
  up: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>`,
  copy: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>`,
  x: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
  check: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`,
  info: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>`,
  warn: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/></svg>`,
  sun: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
  moon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`,
  auto: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>`,
  shield: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 4 6v6c0 5 3.4 8.7 8 10 4.6-1.3 8-5 8-10V6z"/></svg>`,
  gh: `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5z"/></svg>`,
};

function logo(id: string, cls = 'logo'): string {
  const p = platformById(id);
  return p ? `<span class="${cls}"><img src="${p.icon}" alt=""></span>` : `<span class="${cls}"></span>`;
}

// ---------------------------------------------------------------- receipt model

export interface ReceiptRow { chip: 'converted' | 'raw' | 'missing' | 'unseen' | 'lost'; label: string; right: string }

export interface ReceiptModel {
  totals: { preserved: number; converted: number; rawRetained: number; missing: number; lost: number; all: number };
  /** Share of observable fields Ferry carried (preserved, converted or kept in raw). */
  percent: number;
  rows: ReceiptRow[];
}

export function receiptModel(r: any, lang: Lang): ReceiptModel | null {
  if (!r?.report) return null;
  const t = r.report.totals;
  const missing = (t.notProvided ?? 0) + (t.unobservable ?? 0);
  const all = t.preserved + t.converted + (t.rawRetained ?? 0) + missing + t.lost;
  const observable = all - missing;
  const percent = observable > 0 ? Math.floor(((observable - t.lost) / observable) * 100) : 100;
  const fields = [...r.report.fields, ...r.report.messages.flatMap((m: any) => m.fields)];
  const rows: ReceiptRow[] = [];
  const det = (f: any) => (f.detail ? detailLabel(f.detail, lang) : '');
  for (const f of fields.filter((x: any) => x.status === 'lost')) rows.push({ chip: 'lost', label: fieldLabel(f.field, lang), right: det(f) });
  for (const f of fields.filter((x: any) => x.status === 'converted')) rows.push({ chip: 'converted', label: fieldLabel(f.field, lang), right: det(f) });
  for (const f of fields.filter((x: any) => x.status === 'raw-retained')) rows.push({ chip: 'raw', label: fieldLabel(f.field, lang), right: det(f) });
  // "Not provided" repeats per message: collapse per field.
  const np = new Map<string, number>();
  for (const f of fields.filter((x: any) => x.status === 'not-provided')) np.set(f.field, (np.get(f.field) ?? 0) + 1);
  for (const [field, n] of np) rows.push({ chip: 'missing', label: fieldLabel(field, lang), right: n > 1 || field === 'timestamp' ? S.nMessages[lang](n) : '' });
  for (const f of fields.filter((x: any) => x.status === 'unobservable')) rows.push({ chip: 'unseen', label: fieldLabel(f.field, lang), right: det(f) });
  return { totals: { preserved: t.preserved, converted: t.converted, rawRetained: t.rawRetained ?? 0, missing, lost: t.lost, all }, percent, rows };
}

// ---------------------------------------------------------------- pieces

function header(s: PopupState): string {
  const L = s.lang;
  const themeIcon = s.theme === 'dark' ? I.moon : s.theme === 'light' ? I.sun : I.auto;
  const themeLabel = s.theme === 'dark' ? S.themeDark[L] : s.theme === 'light' ? S.themeLight[L] : S.themeAuto[L];
  const left =
    s.view === 'receipt'
      ? `<button class="ib" data-act="back" title="${S.back[L]}" aria-label="${S.back[L]}">${I.back}</button>`
      : '';
  return `<header class="hd">
    ${left}<img class="brandmark" src="icon/128.png" alt="">
    <div class="brand"><b>Ferry</b><span class="zh">渡</span><span class="ver">${esc(s.version)}</span></div>
    <div class="sp"></div>
    <button class="pill" data-act="lang" title="中文 / English">${S.toggle[L]}</button>
    <button class="ib" data-act="theme" title="${themeLabel}" aria-label="${themeLabel}">${themeIcon}</button>
  </header>`;
}

function sourceCard(s: PopupState): string {
  const L = s.lang;
  if (s.page) {
    const title = s.page.title ?? S.untitled[L];
    return `<div class="src">
      ${logo(s.page.platform)}
      <div class="grow"><div class="t">${esc(title)}</div>
      <div class="m">${esc(pname(s.page.platform, L))}<i class="dot"></i>${S.thisPage[L]}</div></div>
      <span class="badge">${S.canTake[L]}</span></div>`;
  }
  if (s.current) {
    return `<div class="src">
      ${logo(s.current.platform)}
      <div class="grow"><div class="t">${esc(s.current.title ?? S.untitled[L])}</div>
      <div class="m">${esc(pname(s.current.platform, L))}<i class="dot"></i>${S.msgs[L](s.current.messageCount)}<i class="dot"></i>${S.usingCapture[L]}</div></div></div>`;
  }
  return `<div class="src empty"><span class="logo ghost">?</span>
    <div class="grow"><div class="t">${S.notSupportedTitle[L]}</div><div class="m">${S.notSupportedMeta[L]}</div></div></div>`;
}

function grid(s: PopupState): string {
  const L = s.lang;
  return `<div class="grid" role="radiogroup">${PLATFORMS.map((p) => {
    const on = p.id === s.target;
    const self = (s.view === 'receipt' ? s.current?.platform ?? s.page?.platform : s.page?.platform) === p.id;
    return `<button class="tg${on ? ' on' : ''}${self ? ' self' : ''}" data-act="target" data-id="${p.id}" role="radio" aria-checked="${on}"${self ? ' aria-disabled="true"' : ''}>
      ${logo(p.id)}<span>${esc(p.name[L])}</span></button>`;
  }).join('')}</div>`;
}

function exportMenu(s: PopupState): string {
  const L = s.lang;
  if (!s.menuOpen) return '';
  return `<div class="menu" role="menu">
    <button data-act="copy" role="menuitem">${I.copy}${S.copyAll[L]}</button>
    <button data-act="export-full" role="menuitem">${I.up}${S.exportFull[L]}</button>
    <button data-act="export-lite" role="menuitem">${I.shield}${S.exportLite[L]}</button>
  </div>`;
}

function notice(s: PopupState): string {
  if (!s.notice) return '';
  const icon = s.notice.kind === 'ok' ? I.check : s.notice.kind === 'info' ? I.info : I.warn;
  return `<div class="note n-${s.notice.kind}" role="status">${icon}<span>${esc(s.notice.text).replace(/\n/g, '<br>')}</span></div>`;
}

function cta(s: PopupState, mode: 'home' | 'receipt'): string {
  const L = s.lang;
  const tname = esc(pname(s.target, L));
  if (s.busy) {
    return `<button class="cta busy" disabled><span class="spin"></span>${S.reading[L]}</button>`;
  }
  if (mode === 'home' && s.page) {
    const kbd = s.shortcut ? `<span class="k">${esc(s.shortcut)}</span>` : '';
    return `<button class="cta" data-act="go">${S.takeAndGo[L](tname)}${I.arrow}${kbd}</button>`;
  }
  if (s.current) return `<button class="cta" data-act="open">${S.goWithCapture[L](tname)}${I.arrow}</button>`;
  return `<button class="cta" disabled>${S.openChatFirst[L]}</button>`;
}

function recent(s: PopupState): string {
  const L = s.lang;
  if (s.recent.length === 0) return '';
  const rows = s.recent
    .map((e) => {
      const cur = e.id === s.current?.id;
      const title = e.title ? esc(e.title) : esc(pname(e.platform, L));
      const meta = [esc(pname(e.platform, L)), S.msgs[L](e.messageCount)];
      if (e.ferriedTo) meta.push(S.ferriedTo[L](esc(pname(e.ferriedTo, L))));
      else if (cur) meta.push(S.current[L]);
      return `<div class="ri${cur ? ' cur' : ''}">
        <button class="ri-main" data-act="pick" data-id="${esc(e.id)}">${logo(e.platform)}
          <span class="grow"><span class="t">${title}</span><span class="m">${meta.join(' · ')}</span></span>
          <span class="ago">${esc(timeAgo(e.exportedAt, s.now, L))}</span></button>
        <button class="rm" data-act="remove" data-id="${esc(e.id)}" title="${S.removeOne[L]}" aria-label="${S.removeOne[L]}">${I.x}</button>
      </div>`;
    })
    .join('');
  return `<div class="lbl">${S.recent[L]}<button class="r link${s.confirmClear ? ' danger' : ''}" data-act="clear">${s.confirmClear ? S.confirmClear[L] : S.clearAll[L]}</button></div>
    <div class="rc">${rows}</div>`;
}

function footer(s: PopupState): string {
  return `<footer class="ft"><span class="lock"><i></i>${S.localOnly[s.lang]}</span><span class="sp"></span>
    <a href="https://github.com/TTNAN/ferry-ai" target="_blank" rel="noreferrer">${I.gh}GitHub</a></footer>`;
}

function home(s: PopupState): string {
  const L = s.lang;
  const last = s.lastTarget ? S.lastTarget[L](esc(pname(s.lastTarget, L))) : '';
  const canPlace = Boolean(s.page && s.current);
  const hasCurrent = Boolean(s.current);
  return `
    <div class="lbl first">${S.currentChat[L]}<span class="r">${s.page ? S.autoDetected[L] : ''}</span></div>
    ${sourceCard(s)}
    <div class="lbl">${S.ferryTo[L]}<span class="r">${last}</span></div>
    ${grid(s)}
    ${cta(s, 'home')}
    <div class="row2">
      <button class="sec" data-act="take"${s.page && !s.busy ? '' : ' disabled'}>${I.down}${S.takeOnly[L]}</button>
      <button class="sec" data-act="place"${canPlace && !s.busy ? '' : ' disabled'}>${I.place}${S.placeHere[L]}</button>
      <div class="mwrap"><button class="sec${s.menuOpen ? ' open' : ''}" data-act="menu"${hasCurrent ? '' : ' disabled'}>${I.up}${S.export[L]} ▾</button>${exportMenu(s)}</div>
    </div>
    ${notice(s)}
    ${recent(s)}`;
}

function ring(pct: number, ok: boolean, lang: Lang, partial = false): string {
  const C = 2 * Math.PI * 24;
  const off = C * (1 - pct / 100);
  return `<div class="ring"><svg width="60" height="60" viewBox="0 0 58 58" aria-hidden="true">
    <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--acc)"/><stop offset="1" stop-color="var(--acc2)"/></linearGradient></defs>
    <circle cx="29" cy="29" r="24" fill="none" stroke="var(--panel2)" stroke-width="6"/>
    <circle cx="29" cy="29" r="24" fill="none" stroke="${ok && !partial ? 'url(#rg)' : 'var(--warn)'}" stroke-width="6" stroke-linecap="round"
      stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 29 29)"/></svg>
    <div class="v"><b>${partial ? "?" : `${pct}%`}</b><small>${partial ? S.maybeIncomplete[lang] : ok ? S.noLoss[lang] : S.someLoss[lang]}</small></div></div>`;
}

function receipt(s: PopupState): string {
  const L = s.lang;
  const r = s.receipt;
  const m = receiptModel(r, L);
  const title = r?.manifest?.title ?? s.current?.title ?? S.untitled[L];
  const tokens = s.current?.approxTokens ?? 0;
  const partial = Boolean(r?.warnings?.length);
  const head = `<div class="ok-hd">${ring(m?.percent ?? 100, (m?.totals.lost ?? 0) === 0, L, partial)}
    <div class="grow"><h3>${partial ? `${S.capturedPartial[L]}<span class="okc warn">${I.warn}</span>` : `${S.verified[L]}<span class="okc">${I.check}</span>`}</h3>
    <p class="tt">${esc(title)}</p>
    <p>${esc(pname(r?.platform ?? '', L))}${tokens ? ` · ${S.tokensMeta[L](fmtTokens(tokens, L))}` : ''}</p></div></div>`;
  const stats = `<div class="stats">
    <div class="st"><b>${r?.manifest?.messageCount ?? 0}</b><span>${S.statMsgs[L]}</span></div>
    <div class="st"><b>${r?.manifest?.attachmentCount ?? 0}</b><span>${S.statAtt[L]}</span></div>
    <div class="st"><b>${r?.branchCount ?? 0}</b><span>${S.statBranches[L]}</span></div>
    <div class="st"><b>${r?.archiveBytes ? fmtSize(r.archiveBytes).replace(/ (KB|MB)$/, '<small> $1</small>') : '-'}</b><span>${S.statSize[L]}</span></div></div>`;
  let body = '';
  if (m) {
    const t = m.totals;
    const segs = [
      [t.preserved, 'var(--ok)'], [t.converted, 'var(--info)'], [t.rawRetained, 'var(--violet)'], [t.missing, 'var(--muted)'], [t.lost, 'var(--bad)'],
    ].filter(([n]) => (n as number) > 0).map(([n, c]) => `<i style="flex:${n};background:${c}"></i>`).join('');
    const lg = (n: number, c: string, label: string, always = false) =>
      n > 0 || always ? `<span><i style="background:${c}"></i>${label} <b>${n}</b></span>` : '';
    const chipCls: Record<ReceiptRow['chip'], [string, string]> = {
      converted: ['c-info', S.chipConverted[L]], raw: ['c-violet', S.chipRaw[L]], missing: ['c-m', S.chipMissing[L]],
      unseen: ['c-m', S.chipUnseen[L]], lost: ['c-bad', S.chipLost[L]],
    };
    const shown = m.rows.slice(0, 5);
    const rows = shown.length
      ? `<div class="det">${shown.map((x) => `<div class="ln"><span class="chip ${chipCls[x.chip][0]}">${chipCls[x.chip][1]}</span><span class="grow ell">${esc(x.label)}</span><span class="n">${esc(x.right)}</span></div>`).join('')}${
          m.rows.length > shown.length ? `<div class="ln more">${S.moreItems[L](m.rows.length - shown.length)}</div>` : ''}</div>`
      : `<div class="note n-ok">${I.check}<span>${S.allPreserved[L]}</span></div>`;
    body = `<div class="lbl">${S.receipt[L]}<span class="r">${S.itemsTotal[L](t.all)}</span></div>
      <div class="bar">${segs}</div>
      <div class="legend">${lg(t.preserved, 'var(--ok)', S.lgPreserved[L])}${lg(t.converted, 'var(--info)', S.lgConverted[L])}${lg(t.rawRetained, 'var(--violet)', S.lgRaw[L])}${lg(t.missing, 'var(--muted)', S.lgMissing[L])}${lg(t.lost, 'var(--bad)', S.lgLost[L], true)}</div>
      ${rows}`;
  }
  const warns = r?.warnings?.length ? `<div class="note n-warn">${I.warn}<span>${S.warningsHeader[L]}<br>${r.warnings.map((w: string) => esc(w)).join('<br>')}</span></div>` : '';
  const long = tokens > LONG_CHAT_TOKENS ? `<div class="note n-warn">${I.warn}<span>${S.longNote[L](fmtTokens(tokens, L))}</span></div>` : '';
  const raw = r?.rawIncluded ? `<div class="note n-info">${I.info}<span>${S.rawNote[L]}</span></div>` : '';
  return `${head}${stats}${body}${warns}${long}${raw}
    <div class="lbl">${S.ferryTo[L]}</div>${grid(s)}
    ${cta(s, 'receipt')}
    <div class="row2">
      <button class="sec" data-act="place"${s.page && s.current ? '' : ' disabled'}>${I.place}${S.placeHere[L]}</button>
      <div class="mwrap"><button class="sec${s.menuOpen ? ' open' : ''}" data-act="menu">${I.up}${S.export[L]} ▾</button>${exportMenu(s)}</div>
    </div>
    ${notice(s)}`;
}

export function renderPopup(s: PopupState): string {
  return `<div class="ferry" data-theme="${s.theme}" lang="${s.lang === 'zh' ? 'zh-CN' : 'en'}">
    ${header(s)}
    <main class="body">${s.view === 'receipt' ? receipt(s) : home(s)}</main>
    ${footer(s)}
  </div>`;
}

export const POPUP_CSS = `
@font-face{font-family:'Inter';src:url('fonts/inter-latin-400-normal.woff2') format('woff2');font-weight:400;font-display:swap}
@font-face{font-family:'Inter';src:url('fonts/inter-latin-600-normal.woff2') format('woff2');font-weight:500 600;font-display:swap}
@font-face{font-family:'Inter';src:url('fonts/inter-latin-700-normal.woff2') format('woff2');font-weight:700;font-display:swap}
${themeCss('.ferry')}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:transparent}
.ferry{width:360px;font:13px/1.45 ${FONT_STACK};color:var(--tx);background:var(--wash);-webkit-font-smoothing:antialiased;font-feature-settings:'tnum' 1}
.ferry button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:inherit}
.ferry button:disabled{cursor:not-allowed}
.ferry button:focus-visible{outline:2px solid var(--acc2);outline-offset:2px}
.grow{flex:1;min-width:0}
.ell{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hd{display:flex;align-items:center;gap:9px;padding:14px 16px 10px}
.brandmark{width:30px;height:30px;border-radius:8px;box-shadow:0 4px 12px -4px rgba(0,0,0,.45)}
.brand{display:flex;align-items:baseline;gap:6px}
.brand b{font-weight:700;font-size:15.5px;letter-spacing:-.01em}
.brand .zh{font-family:${SERIF_STACK};font-weight:700;font-size:16.5px;background:linear-gradient(120deg,var(--acc),var(--acc2));-webkit-background-clip:text;background-clip:text;color:transparent}
.ver{font-size:10.5px;color:var(--tx3);font-weight:500}
.sp{flex:1}
.ib{width:28px;height:28px;border-radius:9px;display:grid!important;place-items:center;color:var(--tx2)!important;border:1px solid var(--line)!important;background:var(--panel)!important}
.ib:hover,.pill:hover{color:var(--tx)!important;border-color:var(--line2)!important}
.pill{height:28px;padding:0 10px!important;border-radius:9px;font-size:11.5px;font-weight:600;color:var(--tx2)!important;border:1px solid var(--line)!important;background:var(--panel)!important}
.body{padding:0 16px 14px}
.lbl{font-size:10.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--tx3);margin:14px 2px 8px;display:flex;align-items:center;gap:8px}
.lbl.first{margin-top:4px}
.lbl .r{margin-left:auto;text-transform:none;letter-spacing:0;font-weight:500;color:var(--tx3)}
.lbl .link:hover{color:var(--tx2)}
.lbl .danger{color:var(--bad)!important;font-weight:600}
.src{border:1px solid var(--line);background:var(--panel);border-radius:14px;padding:12px;display:flex;gap:11px;align-items:center}
.logo{width:34px;height:34px;border-radius:10px;overflow:hidden;flex:none;display:grid;place-items:center;background:var(--tilebg);box-shadow:0 0 0 1px var(--line)}
.logo img{width:100%;height:100%;object-fit:cover;display:block}
.logo.ghost{background:var(--panel2);color:var(--tx3);font-weight:700;box-shadow:none}
.src .t{font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.src .m{font-size:11.5px;color:var(--tx2);margin-top:2px;display:flex;gap:6px;align-items:center;white-space:nowrap;overflow:hidden}
.src.empty .t{color:var(--tx2)}
.dot{width:3px;height:3px;border-radius:50%;background:var(--tx3);flex:none}
.badge{font-size:10.5px;font-weight:600;padding:3px 8px;border-radius:999px;color:var(--ok);background:color-mix(in srgb,var(--ok) 15%,transparent);white-space:nowrap}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}
.tg{border:1px solid var(--line)!important;background:var(--panel)!important;border-radius:12px;padding:10px 4px 8px!important;display:flex!important;flex-direction:column;align-items:center;gap:6px;font-size:11px;color:var(--tx2)!important;font-weight:500;position:relative;text-align:center!important;transition:transform .12s ease,border-color .12s ease}
.tg:hover{border-color:var(--line2)!important;transform:translateY(-1px)}
.tg .logo{width:28px;height:28px;border-radius:8px}
.tg.on{color:var(--tx)!important;font-weight:600;border:1.5px solid transparent!important;background:linear-gradient(var(--bg2),var(--bg2)) padding-box,linear-gradient(135deg,var(--acc),var(--acc2)) border-box!important;box-shadow:0 8px 20px -10px color-mix(in srgb,var(--acc) 70%,transparent)}
.tg.on::after{content:"";position:absolute;top:6px;right:6px;width:7px;height:7px;border-radius:50%;background:var(--acc)}
.tg.self:not(.on){opacity:.45;cursor:not-allowed}
.cta{margin-top:14px;width:100%;height:46px;border-radius:13px;display:flex!important;align-items:center;justify-content:center;gap:9px;font-weight:700;font-size:14px;color:var(--onacc)!important;background:linear-gradient(110deg,var(--acc) 0%,var(--acc2) 100%)!important;box-shadow:var(--glow);position:relative;overflow:hidden;transition:filter .15s ease,transform .1s ease}
.cta::before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,255,255,.26),transparent 55%);pointer-events:none}
.cta:hover:not(:disabled){filter:brightness(1.06)}
.cta:active:not(:disabled){transform:translateY(1px)}
.cta:disabled:not(.busy){background:var(--panel2)!important;color:var(--tx3)!important;box-shadow:none}
.cta:disabled:not(.busy)::before{display:none}
.cta .k{font-size:10.5px;font-weight:600;opacity:.75;border:1px solid currentColor;border-radius:5px;padding:0 5px;margin-left:2px}
.spin{width:15px;height:15px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:sp .8s linear infinite}
@keyframes sp{to{transform:rotate(360deg)}}
.row2{display:flex;gap:7px;margin-top:8px}
.row2>*{flex:1;min-width:0}
.sec{width:100%;height:36px;border-radius:11px;border:1px solid var(--line)!important;background:var(--panel)!important;display:flex!important;align-items:center;justify-content:center;gap:6px;font-size:12px;font-weight:550;white-space:nowrap}
.sec svg{color:var(--tx2);flex:none}
.sec:hover:not(:disabled),.sec.open{border-color:var(--line2)!important}
.sec:disabled{opacity:.45}
.mwrap{position:relative}
.menu{position:absolute;right:0;bottom:42px;z-index:5;min-width:250px;padding:6px;border-radius:13px;background:var(--bg2);border:1px solid var(--line2);box-shadow:var(--shadow)}
.menu button{display:flex!important;width:100%;align-items:center;gap:9px;padding:9px 10px!important;border-radius:9px;font-size:12.5px}
.menu button svg{color:var(--tx2);flex:none}
.menu button:hover{background:var(--panel2)!important}
.note{display:flex;gap:8px;align-items:flex-start;margin-top:10px;font-size:11.5px;line-height:1.5;color:var(--tx2);padding:9px 11px;border-radius:11px;border:1px solid}
.note svg{flex:none;margin-top:2px}
.n-info{background:color-mix(in srgb,var(--info) 8%,transparent);border-color:color-mix(in srgb,var(--info) 20%,transparent)}.n-info svg{color:var(--info)}
.n-ok{background:color-mix(in srgb,var(--ok) 8%,transparent);border-color:color-mix(in srgb,var(--ok) 22%,transparent)}.n-ok svg{color:var(--ok)}
.n-warn{background:color-mix(in srgb,var(--warn) 9%,transparent);border-color:color-mix(in srgb,var(--warn) 24%,transparent)}.n-warn svg{color:var(--warn)}
.n-err{background:color-mix(in srgb,var(--bad) 9%,transparent);border-color:color-mix(in srgb,var(--bad) 26%,transparent)}.n-err svg{color:var(--bad)}
.rc{display:flex;flex-direction:column;gap:6px}
.ri{position:relative;border-radius:12px;border:1px solid var(--line);background:var(--panel)}
.ri.cur{border-color:color-mix(in srgb,var(--acc) 45%,transparent);background:color-mix(in srgb,var(--acc) 7%,var(--panel))}
.ri-main{display:flex!important;align-items:center;gap:10px;width:100%;padding:8px 34px 8px 10px!important}
.ri .logo{width:26px;height:26px;border-radius:7px}
.ri .t{display:block;font-size:12.5px;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ri .m{display:block;font-size:10.5px;color:var(--tx3);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ri .ago{color:var(--tx3);font-size:10.5px;white-space:nowrap}
.ri .rm{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:20px;height:20px;border-radius:6px;display:grid!important;place-items:center;color:var(--tx3)!important;opacity:0;transition:opacity .12s}
.ri:hover .rm,.ri .rm:focus-visible{opacity:1}
.ri:hover .ago{visibility:hidden}
.ri .rm:hover{background:var(--panel2)!important;color:var(--bad)!important}
.ft{display:flex;align-items:center;gap:8px;padding:10px 16px;border-top:1px solid var(--line);font-size:10.5px;color:var(--tx3)}
.ft a{color:var(--tx2);text-decoration:none;display:flex;align-items:center;gap:5px}
.ft a:hover{color:var(--tx)}
.lock{display:flex;align-items:center;gap:6px}
.lock i{width:6px;height:6px;border-radius:50%;background:var(--ok);box-shadow:0 0 0 3px color-mix(in srgb,var(--ok) 22%,transparent)}
.ok-hd{display:flex;align-items:center;gap:12px;margin-top:2px}
.ring{width:60px;height:60px;flex:none;position:relative}
.ring .v{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}
.ring .v b{font-size:12.5px;font-weight:700;letter-spacing:-.02em;line-height:1.1}
.ring .v small{font-size:9px;font-weight:600;color:var(--tx3)}
.ok-hd h3{margin:0;font-size:15px;font-weight:650;display:flex;align-items:center;gap:6px}
.okc{color:var(--ok);display:flex}.okc.warn{color:var(--warn)}
.ok-hd p.tt{color:var(--tx);font-weight:550;margin-top:3px}
.ok-hd p{margin:1px 0 0;font-size:11.5px;color:var(--tx2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:12px}
.st{border:1px solid var(--line);background:var(--panel);border-radius:11px;padding:8px 9px}
.st b{display:block;font-size:17px;font-weight:700;letter-spacing:-.02em}
.st b small{font-size:11px;font-weight:600}
.st span{font-size:10.5px;color:var(--tx3)}
.bar{display:flex;height:7px;border-radius:99px;overflow:hidden;gap:2px}
.bar i{display:block;height:100%}
.legend{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:8px;font-size:11px;color:var(--tx2)}
.legend span{display:flex;align-items:center;gap:5px}
.legend i{width:7px;height:7px;border-radius:2px;display:block}
.legend b{color:var(--tx);font-weight:650}
.det{margin-top:10px;border:1px solid var(--line);border-radius:12px;background:var(--panel);overflow:hidden}
.det .ln{display:flex;align-items:center;gap:8px;padding:8px 11px;font-size:11.5px;border-top:1px solid var(--line)}
.det .ln:first-child{border-top:0}
.det .ln .n{color:var(--tx3);font-size:11px;white-space:nowrap;max-width:46%;overflow:hidden;text-overflow:ellipsis}
.det .more{color:var(--tx3);justify-content:center}
.chip{font-size:10px;font-weight:650;padding:2px 7px;border-radius:6px;white-space:nowrap;flex:none}
.c-info{color:var(--info);background:color-mix(in srgb,var(--info) 14%,transparent)}
.c-violet{color:var(--violet);background:color-mix(in srgb,var(--violet) 15%,transparent)}
.c-bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 14%,transparent)}
.c-m{color:var(--tx2);background:var(--panel2)}
`;
