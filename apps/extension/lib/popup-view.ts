/**
 * The popup, as pure render functions over a plain state object (no browser
 * imports), so tests and the screenshot harness can render every state.
 * entrypoints/popup/main.ts owns the state and the events (data-act).
 */
import type { HistoryRecord } from '@ferry/storage';
import type { TransferReport, AttachmentDelivery } from '@ferry/transfer';
import { reportCounts, reportOutcome, errorText, type FerryError } from '@ferry/transfer';
import { platformById, PLATFORMS } from './platforms';
import { t } from './text';
import { S, type Lang } from './strings';
import { SERIF_STACK, type Theme } from './theme';
import { fmtSize, fmtTokens, timeAgo } from './estimate';
import { BASE_CSS, esc } from './ui/base';
import { I } from './ui/icons';
import { ROUTE_CSS } from './ui/route';

export { esc };

export type View = 'home' | 'progress' | 'receipt' | 'notice' | 'length';

export interface JobView {
  id: string;
  status: string;
  from: string;
  to: string;
  title: string | null;
  error?: FerryError;
}

export interface LengthView {
  recordId: string;
  target: string;
  tokens: number;
  messages: number;
  attachments: number;
  bytes: number;
  level: 'long' | 'very-long';
  parts: number;
  lastN: number;
}

export interface FieldRow { field: string; status: string; detail?: string }

export interface ReceiptModel {
  from: string;
  to: string | null;
  title: string | null;
  report: TransferReport | null;
  /** Capture-only receipt (saved locally, nothing delivered). */
  capture?: { messages: number; attachments: number; attachmentsRead: number; branches: number; tokens: number; bytes: number; partial: boolean };
  tokens: number;
  fields: FieldRow[];
  jobId?: string;
  recordId?: string;
}

export interface PopupState {
  lang: Lang;
  theme: Theme;
  version: string;
  view: View;
  page: { platform: string; title: string | null } | null;
  pageRecord: HistoryRecord | null;
  current: HistoryRecord | null;
  targets: string[];
  target: string;
  pinned: string[];
  expanded: boolean;
  busy: null | 'go' | 'save' | 'place';
  job: JobView | null;
  receipt: ReceiptModel | null;
  recent: HistoryRecord[];
  toast: { kind: 'ok' | 'bad'; text: string } | null;
  menu: null | string;
  error: FerryError | null;
  length: LengthView | null;
  firstRun: boolean;
  shortcut: string | null;
  now: number;
}

const pname = (id: string | null | undefined, lang: Lang) => (id ? platformById(id)?.name[lang] ?? id : '');
const picon = (id: string) => `/${platformById(id)?.icon ?? 'icon/48.png'}`;
const logo = (id: string, size = 34) => `<span class="logo" style="width:${size}px;height:${size}px"><img src="${esc(picon(id))}" alt=""></span>`;

// The 0.1 popup layout (his preference), carrying every 0.3 action.
function header(s: PopupState): string {
  const L = s.lang;
  const themeIcon = s.theme === 'dark' ? I.moon(15) : s.theme === 'light' ? I.sun(15) : I.auto(15);
  const themeName = t(L, s.theme === 'dark' ? 'themeDark' : s.theme === 'light' ? 'themeLight' : 'themeAuto');
  const back = s.view === 'receipt' || s.view === 'length' || s.view === 'notice'
    ? `<button class="ib" data-act="back" aria-label="${esc(S.back[L])}" title="${esc(S.back[L])}">${I.chevronL(16)}</button>` : '';
  return `<header class="hd">
    ${back}<img class="brandmark" src="/icon/128.png" alt="" width="30" height="30">
    <div class="brand"><b>Ferry</b><span class="zh">渡</span></div>
    <div class="sp"></div>
    <button class="pill" data-act="lang" aria-label="${esc(t(L, 'langLabel'))}" title="中文 / English">${S.toggle[L]}</button>
    <button class="ib" data-act="theme" aria-label="${esc(t(L, 'themeLabel', themeName))}" title="${esc(themeName)}">${themeIcon}</button>
    ${back ? '' : `<button class="ib" data-act="settings" aria-label="${esc(t(L, 'settings'))}" title="${esc(t(L, 'settings'))}">${I.settings(15)}</button>`}
  </header>`;
}

function sourceCard(s: PopupState): string {
  const L = s.lang;
  if (!s.page) {
    const first = s.firstRun && !s.recent.length;
    return `<div class="src empty"><span class="logo brandtile">${I.logo(34)}</span>
      <div class="grow"><div class="t">${esc(first ? t(L, 'firstRunTitle') : S.notSupportedTitle[L])}</div><div class="m wrap">${esc(first ? t(L, 'firstRunBody') : S.notSupportedMeta[L])}</div></div></div>`;
  }
  const rec = s.pageRecord;
  const meta = rec
    ? `${esc(t(L, 'lastRead', rec.messageCount, timeAgo(rec.updatedAt, s.now, L)))}`
    : esc(S.thisPage[L]);
  return `<div class="src">${logo(s.page.platform)}
    <div class="grow"><div class="t" title="${esc(s.page.title ?? '')}">${esc(s.page.title ?? t(L, 'untitled'))}</div>
    <div class="m">${esc(pname(s.page.platform, L))}<i class="dot"></i><span class="ell">${meta}</span></div></div>
    <span class="badge">${esc(S.canTake[L])}</span></div>`;
}

function grid(s: PopupState, from?: string | null): string {
  const L = s.lang;
  const src = from ?? s.page?.platform;
  // Fixed 4x2 grid as in 0.1; platforms pinned in Settings come first, nothing else moves.
  const order = [...PLATFORMS.filter((p) => s.pinned.includes(p.id)).sort((a, b) => s.pinned.indexOf(a.id) - s.pinned.indexOf(b.id)), ...PLATFORMS.filter((p) => !s.pinned.includes(p.id))];
  return `<div class="grid" role="radiogroup" aria-label="${esc(S.ferryTo[L])}">${order.map((p) => {
    const self = p.id === src;
    const on = p.id === s.target && !self;
    return `<button class="tg${on ? ' on' : ''}${self ? ' self' : ''}" data-act="target" data-id="${p.id}" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}"${self ? ` disabled title="${esc(t(L, 'isSource'))}"` : ''}>
      ${logo(p.id, 28)}<span>${esc(p.name[L])}</span></button>`;
  }).join('')}</div>`;
}

function cta(s: PopupState): string {
  const L = s.lang;
  if (s.busy === 'go') return `<button class="cta busy" disabled><span class="spin"></span>${esc(t(L, 'reading'))}</button>`;
  if (!s.page) return `<button class="cta" disabled>${esc(S.openChatFirst[L])}</button>`;
  const kbd = s.shortcut ? `<span class="k">${esc(s.shortcut)}</span>` : '';
  return `<button class="cta" data-act="go" ${s.busy ? 'disabled' : ''}>${esc(S.takeAndGo[L](pname(s.target, L)))}${I.arrow(16)}${kbd}</button>`;
}

function moreMenu(s: PopupState): string {
  if (s.menu !== 'more') return '';
  const L = s.lang;
  const zh = L === 'zh';
  const item = (act: string, icon: string, label: string, disabled = false, extra = '') => `<button role="menuitem" data-act="${act}" ${extra} ${disabled ? 'disabled' : ''}>${icon}<span>${esc(label)}</span></button>`;
  return `<div class="menu" role="menu">
    ${item('choose', I.sliders(14), t(L, 'chooseContent'), !s.page || !!s.busy)}
    ${item('view-archive', I.file(14), zh ? '查看存档' : 'Open the archive', !s.current)}
    ${item('copy', I.copy(14), t(L, 'copyText'), !s.current)}
    ${item('export', I.shield(14), zh ? '分享精简副本' : 'Share a compact copy', !s.current, 'data-fmt="lite"')}
    <div class="menu-h">${esc(zh ? '导出为' : 'Export as')}</div>
    <div class="menu-grid">${(['zip', 'md', 'json', 'txt', 'html'] as const).map((f) => `<button role="menuitem" data-act="export" data-fmt="${f}" ${!s.current ? 'disabled' : ''}>${f === 'zip' ? 'ZIP' : f.toUpperCase()}</button>`).join('')}</div>
  </div>`;
}

function row2(s: PopupState, withTake = true): string {
  const L = s.lang;
  const placeTitle = s.current ? s.current.title ?? t(L, 'untitled') : '';
  return `<div class="row2">
    ${withTake ? `<button class="sec" data-act="save" ${s.page && !s.busy ? '' : 'disabled'}>${I.save(14)}${esc(S.takeOnly[L])}</button>` : ''}
    <button class="sec" data-act="place" ${s.current && s.page && !s.busy ? '' : 'disabled'} ${placeTitle ? `title="${esc(t(L, 'placeWhich', placeTitle))}"` : ''}>${I.plus(14)}${esc(S.placeHere[L])}</button>
    <div class="mwrap"><button class="sec${s.menu === 'more' ? ' open' : ''}" data-act="menu" data-menu="more" aria-haspopup="menu" aria-expanded="${s.menu === 'more'}">${I.upload(14)}${esc(S.export[L])} ▾</button>${moreMenu(s)}</div>
  </div>`;
}

export function outcomeChip(rec: HistoryRecord, lang: Lang): string {
  const o = rec.lastOutcome;
  if (!o) return `<span class="chip mute">${esc(t(lang, 'outcomeSaved'))}</span>`;
  const cls = o === 'done' ? 'ok' : o === 'pending' ? 'info' : o === 'partial' ? 'warn' : 'bad';
  const key = ({ done: 'outcomeDone', pending: 'outcomePending', partial: 'outcomePartial', failed: 'outcomeFailed' } as const)[o];
  return `<span class="chip ${cls}">${esc(t(lang, key))}</span>`;
}

function recent(s: PopupState): string {
  const L = s.lang;
  const list = s.recent.slice(0, 3);
  if (!list.length) return '';
  const rows = list.map((r) => `<div class="ri${r.id === s.current?.id ? ' cur' : ''}">
      <button class="ri-main" data-act="preview" data-id="${esc(r.id)}">${logo(r.platform, 26)}
        <span class="grow"><span class="t">${esc(r.title ?? t(L, 'untitled'))}</span>
        <span class="m">${esc(pname(r.platform, L))} · ${esc(S.msgs[L](r.messageCount))}${r.lastTarget ? ` · ${esc(S.ferriedTo[L](pname(r.lastTarget, L)))}` : ''}</span></span>
        <span class="ago">${esc(timeAgo(r.updatedAt, s.now, L))}</span></button>
      <span class="ri-acts">
        <button data-act="again" data-id="${esc(r.id)}" title="${esc(t(L, 'retransfer'))}" aria-label="${esc(t(L, 'retransfer'))}">${I.retry(13)}</button>
        <button data-act="rec-export" data-id="${esc(r.id)}" title="${esc(t(L, 'export'))}" aria-label="${esc(t(L, 'export'))}">${I.export(13)}</button>
        <button class="rm" data-act="delete" data-id="${esc(r.id)}" title="${esc(t(L, 'delete'))}" aria-label="${esc(t(L, 'delete'))}">${I.x(12)}</button>
      </span>
    </div>`).join('');
  return `<div class="lbl">${esc(S.recent[L])}<button class="r link" data-act="history">${esc(t(L, 'viewAll'))} ›</button></div><div class="rc">${rows}</div>`;
}

function footer(s: PopupState): string {
  return `<footer class="ft"><span class="lock"><i></i>${esc(S.localOnly[s.lang])}</span><span class="sp"></span>
    <a href="https://github.com/TTNAN/ferry-ai" target="_blank" rel="noopener">${I.github(13)}GitHub</a></footer>`;
}

function errorCard(s: PopupState): string {
  if (!s.error) return '';
  const e = errorText(s.error, s.lang);
  return `<section class="err rise" role="alert">${I.alert(16)}<div><b>${esc(e.title)}</b><p>${esc(e.fix)}</p>
    <div class="err-acts">${e.retryable ? `<button class="btn sm" data-act="go">${esc(t(s.lang, 'retry'))}</button>` : ''}<button class="btn sm ghost" data-act="dismiss">${esc(t(s.lang, 'ignoreContinue'))}</button>
    ${s.error.code === 'CAPTURE_FAILED' || s.error.code === 'UNKNOWN' ? `<a class="btn sm ghost" href="https://github.com/TTNAN/ferry-ai/issues/new" target="_blank" rel="noopener">${esc(t(s.lang, 'openGithub'))}</a>` : ''}</div>
    ${s.error.detail ? `<details><summary>${esc(t(s.lang, 'details'))}</summary><code>${esc(s.error.code)}: ${esc(s.error.detail)}</code></details>` : ''}</div></section>`;
}

// ---------- progress ----------

const ORDER = ['capturing', 'packing', 'opening', 'uploading', 'verifying', 'ready'];

export function progressView(s: PopupState): string {
  const L = s.lang;
  const j = s.job!;
  const idx = ORDER.indexOf(j.status === 'pending' ? 'capturing' : j.status);
  const failed = j.status === 'failed' || j.status === 'cancelled';
  const steps = ORDER.map((st, i) => {
    const label = st === 'capturing' ? t(L, 'stCapturing') : st === 'packing' ? t(L, 'stPacking') : st === 'opening' ? t(L, 'stOpening', pname(j.to, L)) : st === 'uploading' ? t(L, 'stUploading') : st === 'verifying' ? t(L, 'stVerifying') : t(L, 'stReady');
    const state = failed && i === Math.max(0, idx) ? 'fail' : i < idx || j.status === 'ready' ? 'done' : i === idx ? 'active' : 'wait';
    return `<li class="ps ${state}"><span class="ps-ic">${state === 'done' ? `<span class="draw">${I.check(12)}</span>` : state === 'fail' ? I.x(12) : ''}</span>${esc(label)}</li>`;
  }).join('');
  const err = j.error ? errorText(j.error, L) : null;
  return `<section class="prog">
    <div class="prog-t">${esc(pname(j.from, L))} <span class="faint">→</span> ${esc(pname(j.to, L))}</div>
    <div class="prog-s faint">${esc(j.title ?? t(L, 'untitled'))}</div>
    <div class="route-host" data-route></div>
    <ol class="steps" aria-live="polite">${steps}</ol>
    ${err ? `<div class="err" role="alert">${I.alert(16)}<div><b>${esc(err.title)}</b><p>${esc(err.fix)}</p>${err.detail ? `<details><summary>${esc(t(L, 'details'))}</summary><code>${esc(j.error!.code)}: ${esc(err.detail)}</code></details>` : ''}</div></div>` : ''}
    <div class="prog-acts">
      ${failed ? `<button class="btn" data-act="retry-job">${I.retry(14)}${esc(t(L, 'retry'))}</button><button class="btn ghost" data-act="copy">${I.copy(14)}${esc(t(L, 'copyManual'))}</button><button class="btn ghost" data-act="back">${esc(t(L, 'done'))}</button>` : `<button class="btn ghost" data-act="cancel-job">${esc(t(L, 'cancel'))}</button>`}
    </div>
  </section>`;
}

// ---------- receipt ----------

function whyOf(a: AttachmentDelivery, lang: Lang): string {
  if (a.state === 'submitted') return t(lang, 'whyPending');
  if (a.state === 'unverified') return t(lang, 'whyUnverified');
  if (a.state === 'accepted') return a.via === 'archive' ? t(lang, 'viaArchive') : t(lang, 'viaFile');
  const base = a.reason === 'not-read' ? t(lang, 'whyNotRead') : a.reason === 'text-only' ? t(lang, 'whyTextOnly') : a.reason === 'not-accepted-type' ? t(lang, 'whyType') : a.reason === 'site-rejected' ? t(lang, 'whySite') : a.reason === 'excluded' ? t(lang, 'whyExcluded') : '';
  return a.sourceReason ? `${base} ${a.sourceReason}` : base;
}

export type ItemState = 'ok' | 'pending' | 'lost' | 'partial' | 'muted';
export interface StatusItem { key: 'messages' | 'files' | 'branches'; state: ItemState; label: string; value: string }
/** The worst state across the rows: 'ready' only when nothing is pending, partial or lost. */
export type Overall = 'ready' | 'check' | 'partial' | 'lost' | 'failed' | 'saved' | 'saved-partial';
export interface ReceiptStatus { items: StatusItem[]; overall: Overall; line: string; pending: number; lost: number }

/**
 * Per-item status for the receipt. There is no combined percentage on
 * purpose: one lost file among a thousand placed messages must still read as
 * a warning, and a file still uploading is never counted as delivered.
 */
export function receiptStatus(m: Pick<ReceiptModel, 'report' | 'capture'>, lang: Lang): ReceiptStatus {
  const L = lang;
  const r = m.report;
  const items: StatusItem[] = [];
  if (!r) {
    const cap = m.capture;
    const msgs = cap?.messages ?? 0;
    items.push({ key: 'messages', state: cap?.partial ? 'partial' : 'ok', label: t(L, 'rsMessages'), value: t(L, 'rsOf', msgs, msgs) });
    if (cap?.attachments) {
      const notRead = cap.attachments - cap.attachmentsRead;
      items.push({ key: 'files', state: notRead ? 'lost' : 'ok', label: t(L, 'rsFiles'), value: notRead ? `${t(L, 'rsOf', cap.attachmentsRead, cap.attachments)} · ${t(L, 'rsNotRead', notRead)}` : t(L, 'rsOf', cap.attachmentsRead, cap.attachments) });
    }
    if (cap?.branches) items.push({ key: 'branches', state: 'ok', label: t(L, 'rsBranches'), value: t(L, 'rsOf', cap.branches, cap.branches) });
    const lost = items.some((i) => i.state === 'lost') ? cap!.attachments - cap!.attachmentsRead : 0;
    const bad = lost || cap?.partial;
    return { items, overall: bad ? 'saved-partial' : 'saved', line: lost ? t(L, 'rsNotRead', lost) : cap?.partial ? t(L, 's1partial') : t(L, 'rsSaved'), pending: 0, lost };
  }
  const c = reportCounts(r);
  const outcome = reportOutcome(r);
  const fileBased = r.target.format !== null && r.target.format !== 'paste';
  const fs = r.target.fileState;
  // Messages: in the archive / transcript file they share the file's fate; pasted, they are in the composer.
  const archived = r.archive.messages;
  const picked = archived < r.source.messages ? ` · ${t(L, 'rsPicked', archived, r.source.messages)}` : '';
  const placed = r.target.messagesPlaced;
  let mState: ItemState;
  if (!placed) mState = archived ? 'lost' : 'ok';
  else if (fileBased && (fs === 'submitted' || fs === 'unverified')) mState = 'pending';
  else if (fileBased && fs === 'rejected') mState = 'lost';
  else mState = placed < archived ? 'partial' : 'ok';
  const mValue = !placed && archived ? t(L, 'rsNotPlaced') : mState === 'pending' ? `${t(L, 'rsOf', placed, archived)} · ${t(L, 'rsWithFile')}` : t(L, 'rsOf', placed, archived);
  items.push({ key: 'messages', state: mState, label: t(L, 'rsMessages'), value: mValue + picked });
  const counted = c.attachmentsTotal - c.excluded;
  if (counted > 0) {
    const fState: ItemState = c.failed ? 'lost' : c.pending ? 'pending' : 'ok';
    const parts = [t(L, 'rsOf', c.delivered, counted)];
    if (c.pending) parts.push(t(L, 'rsPending', c.pending));
    if (c.failed) parts.push(t(L, 'rsLost', c.failed));
    items.push({ key: 'files', state: fState, label: t(L, 'rsFiles'), value: c.pending && !c.delivered && !c.failed ? t(L, 'rsPending', c.pending) : parts.join(' · ') });
  }
  if (r.source.branches) {
    // Branches travel only inside the archive file; a paste or transcript leaves them in the local archive.
    const b = r.source.branches;
    const bState: ItemState = r.target.format !== 'zip' ? 'muted' : fs === 'accepted' ? 'ok' : fs === 'rejected' || fs === 'none' ? 'lost' : 'pending';
    items.push({ key: 'branches', state: bState, label: t(L, 'rsBranches'), value: bState === 'muted' ? t(L, 'rsLocalOnly') : bState === 'ok' ? t(L, 'rsOf', b, b) : bState === 'pending' ? `${t(L, 'rsOf', b, b)} · ${t(L, 'rsWithFile')}` : t(L, 'rsNotPlaced') });
  }
  const pending = items.filter((i) => i.state === 'pending').length;
  const lostFiles = c.failed;
  const overall: Overall = outcome === 'failed' ? 'failed'
    : lostFiles || items.some((i) => i.state === 'lost') ? 'lost'
    : items.some((i) => i.state === 'partial') || r.source.partial ? 'partial'
    : pending || outcome === 'pending' ? 'check'
    : outcome === 'done' ? 'ready' : 'partial';
  const line = overall === 'failed' ? t(L, 'rsFailed')
    : overall === 'lost' ? (lostFiles ? t(L, 'rsLostLine', lostFiles) : t(L, 'rsMsgsShort'))
    : overall === 'partial' ? (r.source.partial ? t(L, 's1partial') : t(L, 'rsMsgsShort'))
    : overall === 'check' ? t(L, 'rsCheck')
    : t(L, 'rsReady');
  return { items, overall, line, pending, lost: lostFiles };
}

const ROW_ICON: Record<ItemState, (s?: number) => string> = { ok: I.check, pending: I.clock, lost: I.x, partial: I.alert, muted: I.save };
const ROW_CLS: Record<ItemState, string> = { ok: 'c-ok', pending: 'c-info', lost: 'c-bad', partial: 'c-warn', muted: 'c-m' };

function statusRows(st: ReceiptStatus): string {
  return `<div class="det rs">${st.items.map((i) => `<div class="ln" data-state="${i.state}"><span class="chip ${ROW_CLS[i.state]}">${ROW_ICON[i.state](11)}</span><span class="grow">${esc(i.label)}</span><span class="n rs-v ${ROW_CLS[i.state]}" title="${esc(i.value)}">${esc(i.value)}</span></div>`).join('')}</div>`;
}

/** The transfer receipt in the 0.1 look: headline, one status row per item (no combined percentage), an item-by-item bar and list, the full detail folded. */
export function receiptHtml(m: ReceiptModel, lang: Lang): string {
  const L = lang;
  const zh = L === 'zh';
  const r = m.report;
  const outcome = r ? reportOutcome(r) : 'saved';
  const toName = m.to ? pname(m.to, L) : '';
  const st = receiptStatus(m, L);
  // Tone follows the worst row, never an average.
  const tone = st.overall === 'ready' || st.overall === 'saved' ? 'ok' : st.overall === 'check' ? 'info' : st.overall === 'failed' ? 'bad' : 'warn';
  const cap = m.capture;
  const msgsPlaced = r ? r.target.messagesPlaced : cap?.messages ?? 0;
  const atts = r ? r.target.attachments : [];
  const partialCap = !r && !!cap?.partial;
  const headline = !r ? (partialCap ? S.capturedPartial[L] : S.verified[L])
    : st.overall === 'ready' ? (zh ? `已放入 ${toName}` : `Placed in ${toName}`)
    : st.overall === 'check' ? (zh ? `已放入 ${toName} · 附件待确认` : `Placed in ${toName} · files unconfirmed`)
    : st.overall === 'failed' ? (zh ? `没能放入 ${toName}` : `Could not place it in ${toName}`)
    : (zh ? `${msgsPlaced} 条消息已放入 ${toName}` : `${msgsPlaced} messages placed in ${toName}`);
  const mark = tone === 'ok' ? `<span class="okc">${I.check(15)}</span>` : tone === 'info' ? `<span class="okc info">${I.clock(15)}</span>` : `<span class="okc warn">${I.alert(15)}</span>`;
  const route = `${esc(pname(m.from, L))}${m.to ? ` → ${esc(toName)}` : r ? '' : ` · ${esc(t(L, 'rcSaved'))}`}${m.tokens ? ` · ${esc(S.tokensMeta[L](fmtTokens(m.tokens, L)))}` : ''}`;
  const head = `<div class="ok-hd">
    <div class="grow"><h3>${esc(headline)}${mark}</h3><p class="tt">${esc(m.title ?? t(L, 'untitled'))}</p><p>${route}</p></div></div>`;
  const stats = statusRows(st);
  // Item by item: messages, every file, and any technical field the capture could not keep.
  type Row = { cls: string; chip: string; label: string; right: string };
  const rows: Row[] = [];
  const mItem = st.items[0];
  const M_CHIP: Record<ItemState, [string, string]> = { ok: ['已放入', 'Placed'], pending: ['待确认', 'Pending'], partial: ['部分', 'Partial'], lost: ['没带上', 'Not delivered'], muted: ['', ''] };
  if (r) rows.push({ cls: ROW_CLS[mItem.state], chip: M_CHIP[mItem.state][zh ? 0 : 1], label: zh ? `${msgsPlaced} 条消息` : `${msgsPlaced} messages`, right: r.target.format === 'zip' ? t(L, 'howZip') : r.target.format === 'transcript-md' ? t(L, 'howMd') : r.target.format === 'transcript-txt' ? t(L, 'howTxt') : t(L, 'howPaste') });
  const ST: Record<string, [string, string]> = { accepted: ['c-ok', 'stAccepted'], submitted: ['c-info', 'stSubmitted'], unverified: ['c-info', 'stUnverified'], rejected: ['c-bad', 'stRejected'], undelivered: ['c-bad', 'stUndelivered'], excluded: ['c-m', 'stExcluded'] };
  for (const a of atts) rows.push({ cls: ST[a.state][0], chip: t(L, ST[a.state][1] as never), label: a.filename, right: whyOf(a, L) });
  const FIELD: Record<string, [string, string]> = { converted: ['c-info', 'fConverted'], 'raw-retained': ['c-violet', 'fRaw'], unobservable: ['c-warn', 'fUnobservable'], lost: ['c-bad', 'fLost'], 'not-provided': ['c-m', 'fNotProvided'] };
  for (const f of m.fields) if (FIELD[f.status]) rows.push({ cls: FIELD[f.status][0], chip: t(L, FIELD[f.status][1] as never), label: f.field, right: f.detail ?? '' });
  const n = { ok: rows.filter((x) => x.cls === 'c-ok').length + m.fields.filter((f) => f.status === 'preserved').length, info: rows.filter((x) => x.cls === 'c-info' || x.cls === 'c-violet').length, warn: rows.filter((x) => x.cls === 'c-warn').length, bad: rows.filter((x) => x.cls === 'c-bad').length, mute: rows.filter((x) => x.cls === 'c-m').length };
  const all = n.ok + n.info + n.warn + n.bad + n.mute;
  const seg = (k: number, col: string) => (k ? `<i style="flex:${k};background:${col}"></i>` : '');
  const lg = (k: number, col: string, label: string, always = false) => (k || always ? `<span><i style="background:${col}"></i>${esc(label)} <b>${k}</b></span>` : '');
  const shown = rows.filter((x) => x.cls !== 'c-ok' || atts.length < 4).slice(0, 6);
  const detail = all
    ? `<div class="lbl">${esc(S.receipt[L])}<span class="r">${esc(S.itemsTotal[L](all))}</span></div>
      <div class="bar">${seg(n.ok, 'var(--ok)')}${seg(n.info, 'var(--info)')}${seg(n.warn, 'var(--warn)')}${seg(n.bad, 'var(--bad)')}${seg(n.mute, 'var(--muted)')}</div>
      <div class="legend">${lg(n.ok, 'var(--ok)', zh ? '已送达' : 'Delivered', true)}${lg(n.info, 'var(--info)', zh ? '待确认' : 'Unconfirmed')}${lg(n.warn, 'var(--warn)', zh ? '部分' : 'Partial')}${lg(n.mute, 'var(--muted)', zh ? '未选' : 'Not picked')}${lg(n.bad, 'var(--bad)', zh ? '没带上' : 'Not delivered', true)}</div>
      ${shown.length ? `<div class="det">${shown.map((x) => `<div class="ln"><span class="chip ${x.cls}">${esc(x.chip)}</span><span class="grow ell" title="${esc(x.label)}">${esc(x.label)}</span><span class="n" title="${esc(x.right)}">${esc(x.right)}</span></div>`).join('')}${rows.length > shown.length ? `<div class="ln more">${esc(S.moreItems[L](rows.length - shown.length))}</div>` : ''}</div>` : ''}`
    : '';
  const err = r?.target.error && r.target.error.code !== 'VERIFICATION_UNKNOWN' ? errorText(r.target.error, L) : null;
  const ntone = st.overall === 'ready' || st.overall === 'saved' ? 'n-ok' : st.overall === 'check' ? 'n-info' : 'n-warn';
  const note = err
    ? `<div class="note n-err">${I.alert(14)}<span><b>${esc(err.title)}</b><br>${esc(err.fix)}</span></div>`
    : `<div class="note rs-line ${ntone}" data-overall="${st.overall}">${ntone === 'n-ok' ? I.check(14) : ntone === 'n-info' ? I.clock(14) : I.alert(14)}<span>${esc(st.line)}</span></div>`;
  const stages = r
    ? `<ol class="stages">
        <li class="sg done"><span class="sg-n">1</span><div><b>${esc(t(L, 'stage1'))}</b><p>${esc(t(L, 's1line', r.source.messages, r.source.attachments, r.source.attachmentsRead))}${r.source.partial ? ` <span class="warn-t">${esc(t(L, 's1partial'))}</span>` : ''}</p></div></li>
        <li class="sg done"><span class="sg-n">2</span><div><b>${esc(t(L, 'stage2'))}</b><p>${esc(t(L, 's2line', r.archive.messages, r.archive.attachmentsSaved, fmtSize(r.archive.bytes)))}</p></div></li>
        <li class="sg ${outcome === 'failed' ? 'fail' : outcome === 'done' ? 'done' : 'warn'}"><span class="sg-n">3</span><div><b>${esc(t(L, 'stage3'))}</b><p>${r.target.messagesPlaced ? esc(t(L, 's3line', r.target.messagesPlaced, r.target.format === 'zip' ? t(L, 'howZip') : t(L, 'howPaste'))) : esc(t(L, 's3none'))}${r.target.draftKept ? ` ${esc(t(L, 'draftKept'))}` : ''}</p></div></li>
      </ol>`
    : '';
  const fullRows = rows.length > shown.length ? `<div class="det">${rows.map((x) => `<div class="ln"><span class="chip ${x.cls}">${esc(x.chip)}</span><span class="grow ell" title="${esc(x.label)}">${esc(x.label)}</span><span class="n" title="${esc(x.right)}">${esc(x.right)}</span></div>`).join('')}</div>` : '';
  return `<section class="rcpt ${tone}">${head}${stats}${detail}${note}
    ${stages || fullRows ? `<details class="rc-more"><summary>${esc(zh ? '完整回执' : 'Full receipt')}</summary>${stages}${fullRows}</details>` : ''}
  </section>`;
}

function receiptView(s: PopupState): string {
  const L = s.lang;
  const m = s.receipt!;
  const r = m.report;
  const problems = r ? r.target.attachments.some((a) => a.state === 'rejected' || a.state === 'undelivered') : false;
  const out = r ? reportOutcome(r) : 'saved';
  const fix = r && (problems || out === 'failed' || out === 'pending')
    ? `<div class="row2">
        ${problems ? `<button class="sec" data-act="dl-missing">${I.save(14)}${esc(t(L, 'downloadMissing'))}</button>` : ''}
        <button class="sec" data-act="retry-job">${I.retry(14)}${esc(t(L, 'retryUpload'))}</button>
        <button class="sec" data-act="copy">${I.copy(14)}${esc(t(L, 'copyManual'))}</button>
      </div>`
    : '';
  if (r) return `${receiptHtml(m, L)}${fix}<button class="cta ghost-cta" data-act="back">${esc(t(L, problems ? 'ignoreContinue' : 'done'))}</button>`;
  // Saved only: the 0.1 receipt, then where to take it.
  return `${receiptHtml(m, L)}
    <div class="lbl">${esc(S.ferryTo[L])}</div>${grid(s, m.from)}
    <button class="cta" data-act="go" ${s.page ? '' : 'disabled'}>${esc(S.takeAndGo[L](pname(s.target, L)))}${I.arrow(16)}</button>
    ${row2(s, false)}`;
}

function noticeView(s: PopupState): string {
  const L = s.lang;
  return `<section class="notice rise">${I.shield(22)}<h2>${esc(t(L, 'noticeTitle'))}</h2><p>${esc(t(L, 'noticeBody'))}</p>
    <button class="btn primary" data-act="notice-ok">${esc(t(L, 'noticeOk'))}</button><button class="btn ghost" data-act="back">${esc(t(L, 'cancel'))}</button></section>`;
}

export function lengthView(lv: LengthView, lang: Lang, cancelAct = 'back'): string {
  const L = lang;
  return `<section class="len rise">${I.alert(20)}
    <h2>${esc(t(L, lv.level === 'very-long' ? 'lenVeryTitle' : 'lenTitle'))}</h2>
    <div class="len-stats num"><span>${esc(t(L, 'tokensEst', fmtTokens(lv.tokens, L)))}</span><span>${esc(t(L, 'msgs', lv.messages))}</span>${lv.attachments ? `<span>${lv.attachments} ${esc(t(L, 'attachments'))}</span>` : ''}<span>${fmtSize(lv.bytes)}</span></div>
    <p class="muted">${esc(t(L, 'lenBody'))}</p>
    <div class="len-opts">
      <button class="opt" data-act="len" data-mode="full">${esc(t(L, 'lenFull'))}</button>
      <button class="opt" data-act="len" data-mode="last">${esc(t(L, 'lenLast', lv.lastN))}</button>
      ${lv.parts > 1 ? `<button class="opt" data-act="len" data-mode="split">${esc(t(L, 'lenSplit', lv.parts))}</button>` : ''}
      <button class="opt" data-act="len" data-mode="lite">${esc(t(L, 'lenLite'))}</button>
      <button class="opt" data-act="len" data-mode="custom">${esc(t(L, 'lenCustom'))}</button>
      <button class="opt" data-act="len" data-mode="download">${esc(t(L, 'lenDownload'))}</button>
    </div>
    <button class="btn ghost" data-act="${cancelAct}">${esc(t(L, 'cancel'))}</button>
  </section>`;
}

export function renderPopup(s: PopupState): string {
  let body: string;
  if (s.view === 'progress' && s.job) body = progressView(s);
  else if (s.view === 'receipt' && s.receipt) body = receiptView(s);
  else if (s.view === 'notice') body = noticeView(s);
  else if (s.view === 'length' && s.length) body = lengthView(s.length, s.lang);
  else body = `${errorCard(s)}<div class="lbl first">${esc(S.currentChat[s.lang])}<span class="r">${s.page ? esc(S.autoDetected[s.lang]) : ''}</span></div>${sourceCard(s)}<div class="lbl">${esc(S.ferryTo[s.lang])}<span class="r">${s.recent[0]?.lastTarget ? esc(S.lastTarget[s.lang](pname(s.recent[0].lastTarget, s.lang))) : ''}</span></div>${grid(s)}${cta(s)}${row2(s)}${recent(s)}`;
  return `<div class="ferry pop" data-theme="${s.theme}" lang="${s.lang === 'zh' ? 'zh-CN' : 'en'}">
    ${header(s)}
    <main class="body" data-view="${s.view}">${body}</main>
    ${s.view === 'home' || s.view === 'receipt' ? footer(s) : ''}
    ${s.toast ? `<div class="toast ${s.toast.kind === 'bad' ? 'bad' : ''}" role="status">${esc(s.toast.text)}</div>` : ''}
  </div>`;
}

export const RECEIPT_CSS = `
.lbl{font-size:10.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--tx3);margin:14px 2px 8px;display:flex;align-items:center;gap:8px}
.lbl.first{margin-top:4px}
.lbl .r{margin-left:auto;text-transform:none;letter-spacing:0;font-weight:500;color:var(--tx3)}
.lbl .link{font-size:11px}.lbl .link:hover{color:var(--tx2)}
.grow{flex:1;min-width:0}.ell{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rcpt{padding:2px 0 0}
.ok-hd{display:flex;align-items:center;gap:12px;margin-top:2px}
.ok-hd h3{margin:0;font-size:15px;font-weight:650;display:flex;align-items:center;gap:6px;line-height:1.3}
.okc{color:var(--ok);display:flex;flex:none}.okc.warn{color:var(--warn)}.okc.info{color:var(--info)}
.rcpt.bad .okc{color:var(--bad)}
.ok-hd p{margin:1px 0 0;font-size:11.5px;color:var(--tx2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ok-hd p.tt{color:var(--tx);font-weight:550;margin-top:3px}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:12px}
.st{border:1px solid var(--line);background:var(--panel);border-radius:11px;padding:8px 9px;min-width:0}
.st b{display:block;font-size:17px;font-weight:700;letter-spacing:-.02em;white-space:nowrap}
.st b small{font-size:11px;font-weight:600;color:var(--tx2)}
.st.warn b{color:var(--warn)}
.st span{font-size:10.5px;color:var(--tx3)}
.bar{display:flex;height:7px;border-radius:99px;overflow:hidden;gap:2px;background:var(--panel2)}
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
.det.rs{margin-top:12px}.det.rs .chip{display:grid;place-items:center;width:20px;height:20px;padding:0;border-radius:50%}.det.rs .ln{font-size:12px}
.det .rs-v{background:none;font-weight:600}.det .rs-v.c-ok{color:var(--ok)}.det .rs-v.c-info{color:var(--info)}.det .rs-v.c-warn{color:var(--warn)}.det .rs-v.c-bad{color:var(--bad)}.det .rs-v.c-m{color:var(--tx3);font-weight:500}
.chip.c-info{color:var(--info);background:color-mix(in srgb,var(--info) 14%,transparent)}
.chip.c-ok{color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)}
.chip.c-warn{color:var(--warn);background:color-mix(in srgb,var(--warn) 15%,transparent)}
.chip.c-violet{color:var(--violet);background:color-mix(in srgb,var(--violet) 15%,transparent)}
.chip.c-bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 14%,transparent)}
.chip.c-m{color:var(--tx2);background:var(--panel2)}
.det .chip{height:auto;font-size:10px;font-weight:650;padding:2px 7px;border-radius:6px;flex:none}
.note{display:flex;gap:8px;align-items:flex-start;margin-top:10px;font-size:11.5px;line-height:1.5;color:var(--tx2);padding:9px 11px;border-radius:11px;border:1px solid}
.note .ic{flex:none;margin-top:2px}
.n-info{background:color-mix(in srgb,var(--info) 8%,transparent);border-color:color-mix(in srgb,var(--info) 20%,transparent)}.n-info .ic{color:var(--info)}
.n-ok{background:color-mix(in srgb,var(--ok) 8%,transparent);border-color:color-mix(in srgb,var(--ok) 22%,transparent)}.n-ok .ic{color:var(--ok)}
.n-warn{background:color-mix(in srgb,var(--warn) 9%,transparent);border-color:color-mix(in srgb,var(--warn) 24%,transparent)}.n-warn .ic{color:var(--warn)}
.n-err{background:color-mix(in srgb,var(--bad) 9%,transparent);border-color:color-mix(in srgb,var(--bad) 26%,transparent)}.n-err .ic{color:var(--bad)}
.n-err b{color:var(--tx)}
.rc-more{margin-top:10px}
.rc-more>summary{cursor:pointer;font-size:11.5px;color:var(--tx3);list-style:none;padding:4px 2px}
.rc-more>summary::-webkit-details-marker{display:none}
.rc-more>summary::after{content:' ›'}.rc-more[open]>summary::after{content:' ‹'}
.rc-more>summary:hover{color:var(--tx2)}
.stages{list-style:none;margin:8px 0 4px;padding:0;display:grid;gap:10px}
.sg{display:grid;grid-template-columns:20px 1fr;gap:10px;align-items:start}
.sg-n{width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:700;background:var(--panel2);color:var(--tx2)}
.sg.done .sg-n{background:var(--accsoft);color:var(--acc)}.sg.warn .sg-n{background:color-mix(in srgb,var(--warn) 16%,transparent);color:var(--warn)}.sg.fail .sg-n{background:color-mix(in srgb,var(--bad) 14%,transparent);color:var(--bad)}
.sg b{font-size:12px;font-weight:600}.sg p{margin:1px 0 0;font-size:11.5px;color:var(--tx2);line-height:1.5}
.warn-t{color:var(--warn)}
.err{display:flex;gap:10px;padding:12px;border-radius:12px;background:color-mix(in srgb,var(--bad) 9%,transparent);border:1px solid color-mix(in srgb,var(--bad) 26%,transparent);color:var(--tx);margin:0 0 12px}
.err>.ic{color:var(--bad);margin-top:2px}.err b{font-size:13px}.err p{margin:2px 0 0;color:var(--tx2);font-size:12.5px}
.err details{margin-top:6px;font-size:11.5px;color:var(--tx3)}.err code{word-break:break-all}
.err-acts{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
`;

export const POPUP_CSS = `${BASE_CSS}${ROUTE_CSS}${RECEIPT_CSS}
html,body{background:transparent}
body{width:360px}
.pop{width:360px;max-height:600px;display:flex;flex-direction:column;background:var(--wash);background-color:var(--bg);font-size:13px;line-height:1.45}
.ferry button:disabled{opacity:1}
.hd{display:flex;align-items:center;gap:9px;padding:14px 16px 10px}
.brandmark{width:30px;height:30px;border-radius:8px;box-shadow:0 4px 12px -4px rgba(0,0,0,.45)}
.brand{display:flex;align-items:baseline;gap:6px}
.brand b{font-weight:700;font-size:15.5px;letter-spacing:-.01em}
.brand .zh{font-family:${SERIF_STACK};font-weight:700;font-size:16.5px;background:linear-gradient(120deg,var(--acc),var(--acc2));-webkit-background-clip:text;background-clip:text;color:transparent}
.ver{font-size:10.5px;color:var(--tx3);font-weight:500;white-space:nowrap}
.sp{flex:1}
.ib{width:28px;height:28px;border-radius:9px;display:grid;place-items:center;color:var(--tx2);border:1px solid var(--line)!important;background:var(--panel)!important;flex:none}
.ib:hover,.pill:hover{color:var(--tx);border-color:var(--line2)!important}
.pill{height:28px;padding:0 10px!important;border-radius:9px;font-size:11.5px;font-weight:600;color:var(--tx2);border:1px solid var(--line)!important;background:var(--panel)!important;white-space:nowrap}
.body{flex:1;overflow-y:auto;padding:0 16px 14px;scrollbar-width:thin}
.src{border:1px solid var(--line);background:var(--panel);border-radius:14px;padding:12px;display:flex;gap:11px;align-items:center}
.logo{border-radius:10px;overflow:hidden;flex:none;display:grid;place-items:center;background:var(--tilebg);box-shadow:0 0 0 1px var(--line)}
.logo img{width:100%;height:100%;object-fit:cover;display:block}
.logo.ghost{width:34px;height:34px;background:var(--panel2);color:var(--tx2);box-shadow:none}
.src .t{font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.src .m{font-size:11.5px;color:var(--tx2);margin-top:2px;display:flex;gap:6px;align-items:center;white-space:nowrap;overflow:hidden}
.src .m.wrap{white-space:normal;line-height:1.5;display:block}
.src.empty{align-items:flex-start}.src.empty .t{white-space:normal}
.pop .dot{width:3px;height:3px;border-radius:50%;background:var(--tx3);flex:none}
.badge{font-size:10.5px;font-weight:600;padding:3px 8px;border-radius:999px;color:var(--ok);background:color-mix(in srgb,var(--ok) 15%,transparent);white-space:nowrap}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}
.tg{border:1px solid var(--line)!important;background:var(--panel)!important;border-radius:12px;padding:10px 4px 8px!important;display:flex;flex-direction:column;align-items:center;gap:6px;font-size:11px;color:var(--tx2);font-weight:500;position:relative;text-align:center;transition:transform .12s ease,border-color .12s ease}
.tg:hover:not(:disabled){border-color:var(--line2)!important;transform:translateY(-1px)}
.tg .logo{border-radius:8px}
.tg span{white-space:nowrap}
.tg.on{color:var(--tx);font-weight:600;border:1.5px solid transparent!important;background:linear-gradient(var(--bg2),var(--bg2)) padding-box,linear-gradient(135deg,var(--acc),var(--acc2)) border-box!important;box-shadow:0 8px 20px -10px color-mix(in srgb,var(--acc) 70%,transparent)}
.tg.on::after{content:"";position:absolute;top:6px;right:6px;width:7px;height:7px;border-radius:50%;background:var(--acc)}
.tg.self{opacity:.45;cursor:not-allowed}
.cta{margin-top:14px;width:100%;height:46px;border-radius:13px;display:flex;align-items:center;justify-content:center;gap:9px;font-weight:700;font-size:14px;color:var(--onacc)!important;background:linear-gradient(110deg,var(--acc) 0%,var(--acc2) 100%)!important;box-shadow:var(--glow);position:relative;overflow:hidden;transition:filter .15s ease,transform .1s ease}
.cta::before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,255,255,.26),transparent 55%);pointer-events:none}
.cta:hover:not(:disabled){filter:brightness(1.06)}
.cta:active:not(:disabled){transform:translateY(1px)}
.cta:disabled:not(.busy){background:var(--panel2)!important;color:var(--tx3)!important;box-shadow:none}
.cta:disabled:not(.busy)::before{display:none}
.cta .k{font-size:10.5px;font-weight:600;opacity:.75;border:1px solid currentColor;border-radius:5px;padding:0 5px;margin-left:2px}
.cta.ghost-cta{background:var(--panel)!important;color:var(--tx)!important;box-shadow:none;border:1px solid var(--line2)!important;font-weight:600;height:40px;margin-top:10px}
.cta.ghost-cta::before{display:none}
.spin{width:15px;height:15px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:sp .8s linear infinite}
@keyframes sp{to{transform:rotate(360deg)}}
.row2{display:flex;gap:7px;margin-top:8px}
.row2>*{flex:1;min-width:0}
.sec{width:100%;height:36px;border-radius:11px;border:1px solid var(--line)!important;background:var(--panel)!important;display:flex;align-items:center;justify-content:center;gap:6px;font-size:12px;font-weight:550;white-space:nowrap;padding:0 6px!important;overflow:hidden}
.sec .ic{color:var(--tx2)}
.sec:hover:not(:disabled),.sec.open{border-color:var(--line2)!important}
.sec:disabled{opacity:.45}
.mwrap{position:relative}
.menu{position:absolute;right:0;bottom:42px;z-index:5;min-width:250px;padding:6px;border-radius:13px;background:var(--solid);border:1px solid var(--line2);box-shadow:var(--shadow);animation:rise var(--fast) var(--ease)}
.menu>button{display:flex;width:100%;align-items:center;gap:9px;padding:9px 10px!important;border-radius:9px;font-size:12.5px;text-align:left}
.menu>button .ic{color:var(--tx2)}
.menu button:hover:not(:disabled){background:var(--panel2)!important}
.menu button:disabled{opacity:.45}
.menu-h{font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--tx3);padding:8px 10px 4px}
.menu-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;padding:0 4px 4px}
.menu-grid button{text-align:center;padding:6px 2px!important;font-size:11px;font-weight:600;border:1px solid var(--line)!important;border-radius:8px}
.rc{display:flex;flex-direction:column;gap:6px}
.ri{position:relative;border-radius:12px;border:1px solid var(--line);background:var(--panel)}
.ri.cur{border-color:color-mix(in srgb,var(--acc) 45%,transparent);background:color-mix(in srgb,var(--acc) 7%,var(--panel))}
.ri-main{display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px!important;text-align:left}
.ri .logo{border-radius:7px}
.ri .t{display:block;font-size:12.5px;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ri .m{display:block;font-size:10.5px;color:var(--tx3);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ri .ago{color:var(--tx3);font-size:10.5px;white-space:nowrap}
.ri-acts{position:absolute;right:6px;top:50%;transform:translateY(-50%);display:flex;gap:2px;opacity:0;transition:opacity .12s;background:var(--solid);border-radius:8px;padding:2px}
.ri-acts button{width:24px;height:24px;border-radius:6px;display:grid;place-items:center;color:var(--tx2)}
.ri-acts button:hover{background:var(--panel2);color:var(--tx)}.ri-acts .rm:hover{color:var(--bad)}
.ri:hover .ri-acts,.ri:focus-within .ri-acts{opacity:1}
.ri:hover .ago,.ri:focus-within .ago{visibility:hidden}
.ft{display:flex;align-items:center;gap:8px;padding:10px 16px;border-top:1px solid var(--line);font-size:10.5px;color:var(--tx3)}
.ft a{color:var(--tx2);text-decoration:none;display:flex;align-items:center;gap:5px}
.ft a:hover{color:var(--tx)}
.lock{display:flex;align-items:center;gap:6px}
.lock i{width:6px;height:6px;border-radius:50%;background:var(--ok);box-shadow:0 0 0 3px color-mix(in srgb,var(--ok) 22%,transparent);flex:none}
.link{color:var(--tx3)}
.prog{padding:6px 0 4px;text-align:center}
.prog-t{font-size:15px;font-weight:650;letter-spacing:-.01em}.prog-s{font-size:12px;margin:2px 0 10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.steps{list-style:none;margin:6px auto 10px;padding:0;display:grid;gap:7px;text-align:left;max-width:280px}
.ps{display:flex;align-items:center;gap:10px;font-size:12.5px;color:var(--tx3);transition:color var(--mid)}
.ps-ic{width:18px;height:18px;border-radius:50%;display:grid;place-items:center;box-shadow:inset 0 0 0 1.5px var(--line2);flex:none}
.ps.active{color:var(--tx)}.ps.active .ps-ic{box-shadow:inset 0 0 0 1.5px var(--acc)}
.ps.active .ps-ic::after{content:'';width:6px;height:6px;border-radius:50%;background:var(--acc);animation:pulse 1.2s ease-in-out infinite}
.ps.done{color:var(--tx2)}.ps.done .ps-ic{background:linear-gradient(135deg,var(--acc),var(--acc2));color:var(--onacc);box-shadow:none}
.ps.fail{color:var(--bad)}.ps.fail .ps-ic{background:var(--bad);color:#fff;box-shadow:none}
@keyframes pulse{50%{transform:scale(.6);opacity:.5}}
.prog-acts{display:flex;gap:6px;justify-content:center;flex-wrap:wrap;padding:6px 0 12px}
.btn{background:var(--panel);box-shadow:inset 0 0 0 1px var(--line2)}
.btn.primary{background:linear-gradient(110deg,var(--acc),var(--acc2));color:var(--onacc)}
.notice,.len{text-align:center;padding:14px 6px 10px;display:grid;gap:10px;justify-items:center}
.notice h2,.len h2{font-size:16px;margin:0;letter-spacing:-.01em}.notice p,.len p{margin:0;font-size:12.5px;line-height:1.6;color:var(--tx2)}
.notice>.ic{color:var(--acc)}.len>.ic{color:var(--warn)}
.len-stats{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;font-size:12px;color:var(--tx2)}
.len-opts{display:grid;grid-template-columns:1fr 1fr;gap:6px;width:100%}
.opt{padding:10px;border-radius:11px;background:var(--panel);border:1px solid var(--line);font-size:12.5px;font-weight:550;transition:border-color var(--fast)}.opt:hover{border-color:var(--line2)}
.toast{background:var(--solid);color:var(--tx);border:1px solid var(--line2)}
`;
