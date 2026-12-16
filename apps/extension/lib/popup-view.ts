/**
 * The popup, as pure render functions over a plain state object (no browser
 * imports), so tests and the screenshot harness can render every state.
 * entrypoints/popup/main.ts owns the state and the events (data-act).
 */
import type { HistoryRecord } from '@ferry/storage';
import type { TransferReport, AttachmentDelivery } from '@ferry/transfer';
import { reportCounts, reportOutcome, errorText, type FerryError } from '@ferry/transfer';
import { platformById } from './platforms';
import { t } from './text';
import type { Lang } from './strings';
import type { Theme } from './theme';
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
const logo = (id: string, size = 20) => `<span class="logo" style="width:${size}px;height:${size}px"><img src="${esc(picon(id))}" alt="" width="${size - 4}" height="${size - 4}"></span>`;

function header(s: PopupState): string {
  const L = s.lang;
  const themeIcon = s.theme === 'dark' ? I.moon() : s.theme === 'light' ? I.sun() : I.auto();
  const themeName = t(L, s.theme === 'dark' ? 'themeDark' : s.theme === 'light' ? 'themeLight' : 'themeAuto');
  return `<header class="hd">
    <div class="brand">${I.sail(20)}<b>Ferry</b><span class="zh">渡</span><span class="ver">${esc(s.version)}</span></div>
    <div class="tools">
      <button class="icon-btn txt" data-act="lang" aria-label="${esc(t(L, 'langLabel'))}">${t(L, 'langToggle')}</button>
      <button class="icon-btn" data-act="theme" aria-label="${esc(t(L, 'themeLabel', themeName))}" title="${esc(themeName)}">${themeIcon}</button>
      <button class="icon-btn" data-act="settings" aria-label="${esc(t(L, 'settings'))}" title="${esc(t(L, 'settings'))}">${I.settings()}</button>
    </div>
  </header>`;
}

function currentCard(s: PopupState): string {
  const L = s.lang;
  if (!s.page) {
    const first = s.firstRun && !s.recent.length;
    return `<section class="now empty rise">
      <div class="now-ic">${I.sail(22)}</div>
      <div><div class="now-t">${esc(t(L, first ? 'firstRunTitle' : 'unsupportedTitle'))}</div>
      <div class="now-m">${esc(t(L, first ? 'firstRunBody' : 'unsupportedBody'))}</div></div>
    </section>`;
  }
  const rec = s.pageRecord;
  const meta = rec
    ? `<span class="num">${esc(t(L, 'lastRead', rec.messageCount, timeAgo(rec.updatedAt, s.now, L)))}</span>${rec.attachmentCount ? `<span class="sep">·</span><span>${rec.attachmentCount} ${esc(t(L, 'attachments'))}</span>` : ''}${rec.approxTokens ? `<span class="sep">·</span><span>${esc(t(L, 'tokensEst', fmtTokens(rec.approxTokens, L)))}</span>` : ''}`
    : `<span>${esc(t(L, 'notRead'))}</span>`;
  return `<section class="now rise">
    <div class="eyebrow">${esc(t(L, 'thisChat'))}</div>
    <div class="now-row">${logo(s.page.platform, 28)}
      <div class="now-body"><div class="now-t" title="${esc(s.page.title ?? '')}">${esc(s.page.title ?? t(L, 'untitled'))}</div>
      <div class="now-m">${esc(pname(s.page.platform, L))}<span class="sep">·</span>${meta}</div></div>
    </div>
  </section>`;
}

function targets(s: PopupState): string {
  const L = s.lang;
  const src = s.page?.platform;
  const shown = s.expanded ? s.targets : s.targets.filter((id) => id !== src).slice(0, 4);
  const tiles = shown
    .map((id) => {
      const disabled = id === src;
      const on = id === s.target && !disabled;
      const pinned = s.pinned.includes(id);
      return `<button class="tg${on ? ' on' : ''}" role="radio" aria-checked="${on}" data-act="target" data-id="${id}" ${disabled ? `disabled title="${esc(t(L, 'isSource'))}"` : ''} tabindex="${on ? 0 : -1}">
        ${logo(id, 30)}<span class="tg-n">${esc(pname(id, L))}</span>${disabled ? `<span class="tg-s">${esc(t(L, 'isSource'))}</span>` : ''}
        ${s.expanded && !disabled ? `<span class="pin${pinned ? ' on' : ''}" data-act="pin" data-id="${id}" role="button" aria-label="${esc(t(L, pinned ? 'unpin' : 'pin'))}" title="${esc(t(L, pinned ? 'unpin' : 'pin'))}">${I.pin(12)}</span>` : ''}
      </button>`;
    })
    .join('');
  return `<section class="tgs">
    <div class="row-h"><span class="eyebrow">${esc(t(L, 'continueIn'))}</span><button class="link" data-act="expand" aria-expanded="${s.expanded}">${esc(t(L, s.expanded ? 'less' : 'more'))} ${s.expanded ? '' : `<span class="faint">${s.targets.length}</span>`}</button></div>
    <div class="tg-grid${s.expanded ? ' all' : ''}" role="radiogroup" aria-label="${esc(t(L, 'continueIn'))}">${tiles}</div>
  </section>`;
}

function primary(s: PopupState): string {
  const L = s.lang;
  if (!s.page) return `<button class="btn primary" disabled>${esc(t(L, 'ctaNoPage'))}</button>`;
  const label = s.busy === 'go' ? t(L, 'reading') : t(L, 'cta', pname(s.target, L));
  return `<button class="btn primary" data-act="go" ${s.busy ? 'disabled' : ''}>${esc(label)}${s.busy === 'go' ? '' : I.arrow(16)}</button>
    ${s.shortcut ? `<div class="kbd-hint faint">${esc(s.shortcut)}</div>` : ''}`;
}

function secondary(s: PopupState): string {
  const L = s.lang;
  const zh = L === 'zh';
  const placeTitle = s.current ? s.current.title ?? t(L, 'untitled') : '';
  const item = (act: string, icon: string, label: string, disabled = false, extra = '') => `<button role="menuitem" data-act="${act}" ${extra} ${disabled ? 'disabled' : ''}>${icon}<span>${esc(label)}</span></button>`;
  // One menu for everything that is not "continue": less on the first screen, nothing removed.
  const more = s.menu === 'more'
    ? `<div class="menu more" role="menu">
        ${item('save', I.save(14), t(L, 'saveLocal'), !s.page || !!s.busy)}
        ${item('place', I.place(14), placeTitle ? t(L, 'placeWhich', placeTitle) : t(L, 'placeHere'), !s.current || !s.page || !!s.busy)}
        ${item('view-archive', I.file(14), zh ? '查看存档' : 'Open the archive', !s.current)}
        ${item('export', I.export(14), zh ? '分享精简副本' : 'Share a compact copy', !s.current, 'data-fmt="lite"')}
        <div class="menu-h">${esc(zh ? '导出为' : 'Export as')}</div>
        <div class="menu-grid">${(['zip', 'md', 'json', 'txt', 'html'] as const).map((f) => `<button role="menuitem" data-act="export" data-fmt="${f}" ${!s.current ? 'disabled' : ''}>${f === 'zip' ? 'ZIP' : f === 'md' ? 'MD' : f.toUpperCase()}</button>`).join('')}</div>
        <hr>${item('copy', I.copy(14), t(L, 'copyText'), !s.current)}
      </div>`
    : '';
  return `<section class="sec two">
    <button class="sec-b" data-act="choose" ${!s.page || s.busy ? 'disabled' : ''}>${I.sliders()}<span>${esc(t(L, 'chooseContent'))}</span></button>
    <div class="sec-wrap"><button class="sec-b" data-act="menu" data-menu="more" aria-haspopup="menu" aria-expanded="${s.menu === 'more'}">${I.more()}<span>${esc(zh ? '更多操作' : 'More')}</span></button>${more}</div>
  </section>`;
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
  const rows = list.length
    ? list
        .map((r) => `<li class="rc rise">
          <button class="rc-main" data-act="preview" data-id="${esc(r.id)}">
            ${logo(r.platform, 22)}
            <span class="rc-body"><span class="rc-t">${esc(r.title ?? t(L, 'untitled'))}</span>
            <span class="rc-m faint">${esc(pname(r.platform, L))}${r.lastTarget ? ` → ${esc(pname(r.lastTarget, L))}` : ''}<span class="sep">·</span>${esc(t(L, 'msgs', r.messageCount))}<span class="sep">·</span>${esc(timeAgo(r.updatedAt, s.now, L))}</span></span>
            ${outcomeChip(r, L)}
          </button>
          <span class="rc-acts">
            <button class="icon-btn sm" data-act="again" data-id="${esc(r.id)}" title="${esc(t(L, 'retransfer'))}" aria-label="${esc(t(L, 'retransfer'))}">${I.retry(14)}</button>
            <button class="icon-btn sm" data-act="rec-export" data-id="${esc(r.id)}" title="${esc(t(L, 'export'))}" aria-label="${esc(t(L, 'export'))}">${I.export(14)}</button>
            <button class="icon-btn sm" data-act="delete" data-id="${esc(r.id)}" title="${esc(t(L, 'delete'))}" aria-label="${esc(t(L, 'delete'))}">${I.trash(14)}</button>
          </span>
        </li>`)
        .join('')
    : `<li class="rc-empty faint">${esc(t(L, 'noHistory'))}</li>`;
  return `<section class="recent">
    <div class="row-h"><span class="eyebrow">${esc(t(L, 'recent'))}</span><button class="link" data-act="history">${esc(t(L, 'viewAll'))} ${I.chevron(12)}</button></div>
    <ul>${rows}</ul>
  </section>`;
}

function footer(s: PopupState): string {
  return `<footer class="ft"><span>${esc(t(s.lang, 'localNote'))}</span><a href="https://github.com/TTNAN/ferry-ai" target="_blank" rel="noopener" aria-label="GitHub">${I.github()}</a></footer>`;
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

function stateChip(a: AttachmentDelivery, lang: Lang): string {
  const map = { accepted: ['ok', 'stAccepted'], submitted: ['info', 'stSubmitted'], unverified: ['info', 'stUnverified'], rejected: ['bad', 'stRejected'], undelivered: ['bad', 'stUndelivered'], excluded: ['mute', 'stExcluded'] } as const;
  const [cls, key] = map[a.state];
  return `<span class="chip ${cls}">${esc(t(lang, key))}</span>`;
}

function whyOf(a: AttachmentDelivery, lang: Lang): string {
  if (a.state === 'submitted') return t(lang, 'whyPending');
  if (a.state === 'unverified') return t(lang, 'whyUnverified');
  if (a.state === 'accepted') return a.via === 'archive' ? t(lang, 'viaArchive') : t(lang, 'viaFile');
  const base = a.reason === 'not-read' ? t(lang, 'whyNotRead') : a.reason === 'text-only' ? t(lang, 'whyTextOnly') : a.reason === 'not-accepted-type' ? t(lang, 'whyType') : a.reason === 'site-rejected' ? t(lang, 'whySite') : a.reason === 'excluded' ? t(lang, 'whyExcluded') : '';
  return a.sourceReason ? `${base} ${a.sourceReason}` : base;
}

const FIELD_STATUS: Record<string, [string, 'fPreserved' | 'fConverted' | 'fRaw' | 'fNotProvided' | 'fUnobservable' | 'fLost']> = {
  preserved: ['ok', 'fPreserved'], converted: ['info', 'fConverted'], 'raw-retained': ['info', 'fRaw'], 'not-provided': ['mute', 'fNotProvided'], unobservable: ['warn', 'fUnobservable'], lost: ['bad', 'fLost'],
};

/** The transfer receipt: outcome, the numbers that matter, three stages, files, then technical fields folded. */
export function receiptHtml(m: ReceiptModel, lang: Lang): string {
  const L = lang;
  const r = m.report;
  const c = r ? reportCounts(r) : null;
  const outcome = r ? reportOutcome(r) : 'saved';
  const title = outcome === 'done' ? t(L, 'rcPlaced') : outcome === 'pending' ? t(L, 'rcPending') : outcome === 'partial' ? t(L, 'rcPartial') : outcome === 'failed' ? t(L, 'rcFailed') : t(L, 'rcSaved');
  const zh = L === 'zh';
  const toName = m.to ? pname(m.to, L) : '';
  const tone = outcome === 'done' ? 'ok' : outcome === 'pending' ? 'info' : outcome === 'saved' ? 'ok' : outcome === 'partial' ? 'warn' : 'bad';
  const cap = m.capture;
  const msgsRead = r ? r.source.messages : cap!.messages;
  const msgsPlaced = r ? r.target.messagesPlaced : cap!.messages;
  const filesTotal = r ? c!.attachmentsTotal : cap!.attachments;
  const filesOk = r ? c!.delivered + c!.pending : cap!.attachmentsRead;
  const branches = r ? r.source.branches : cap!.branches;
  const bytes = r ? r.archive.bytes : cap!.bytes;
  const stat = (label: string, value: string, warn = false) => `<div class="st${warn ? ' warn' : ''}"><div class="st-v num">${value}</div><div class="st-l">${esc(label)}</div></div>`;
  const how = r ? (r.target.format === 'zip' ? t(L, 'howZip') : r.target.format === 'transcript-md' ? t(L, 'howMd') : r.target.format === 'transcript-txt' ? t(L, 'howTxt') : t(L, 'howPaste')) : '';
  const problems = r ? r.target.attachments.filter((a) => a.state !== 'accepted') : [];
  const atts = r ? r.target.attachments : [];
  const stages = r
    ? `<ol class="stages">
        <li class="sg done"><span class="sg-n">1</span><div><b>${esc(t(L, 'stage1'))}</b><p>${esc(t(L, 's1line', r.source.messages, r.source.attachments, r.source.attachmentsRead))}${r.source.partial ? ` <span class="warn-t">${esc(t(L, 's1partial'))}</span>` : ''}</p></div></li>
        <li class="sg done"><span class="sg-n">2</span><div><b>${esc(t(L, 'stage2'))}</b><p>${esc(t(L, 's2line', r.archive.messages, r.archive.attachmentsSaved, fmtSize(r.archive.bytes)))}</p></div></li>
        <li class="sg ${outcome === 'failed' ? 'fail' : outcome === 'done' ? 'done' : 'warn'}"><span class="sg-n">3</span><div><b>${esc(t(L, 'stage3'))}</b><p>${r.target.messagesPlaced ? esc(t(L, 's3line', r.target.messagesPlaced, how)) : esc(t(L, 's3none'))}${r.target.draftKept ? ` ${esc(t(L, 'draftKept'))}` : ''}</p></div></li>
      </ol>`
    : '';
  const fileList = atts.length
    ? `<details class="files"${problems.length ? ' open' : ''}><summary>${esc(t(L, 'attachments'))} <span class="faint num">${filesOk}/${filesTotal}</span></summary><ul>${atts
        .map((a) => `<li><span class="f-n" title="${esc(a.filename)}">${I.file(14)}${esc(a.filename)}</span>${stateChip(a, L)}<span class="f-w faint">${esc(whyOf(a, L))}</span></li>`)
        .join('')}</ul></details>`
    : '';
  const lostFields = m.fields.filter((f) => f.status === 'lost' || f.status === 'unobservable');
  const fields = m.fields.length
    ? `<details class="tech"${lostFields.length && !r ? ' open' : ''}><summary>${esc(t(L, 'techFields'))} <span class="faint num">${m.fields.length}</span></summary><ul>${m.fields
        .map((f) => {
          const [cls, key] = FIELD_STATUS[f.status] ?? ['mute', 'fNotProvided'];
          return `<li><span class="f-n">${esc(f.field)}</span><span class="chip ${cls}">${esc(t(L, key))}</span>${f.detail ? `<span class="f-w faint">${esc(f.detail)}</span>` : ''}</li>`;
        })
        .join('')}</ul></details>`
    : '';
  const err = r?.target.error && r.target.error.code !== 'VERIFICATION_UNKNOWN' ? errorText(r.target.error, L) : null;
  // First screen: the result people care about, in plain words. The engineering detail folds away.
  const missing = problems.filter((a) => a.state === 'rejected' || a.state === 'undelivered').length;
  const pendingN = problems.filter((a) => a.state === 'submitted' || a.state === 'unverified').length;
  const headline = !r ? title
    : outcome === 'done' ? (zh ? `已准备好在 ${toName} 中继续` : `Ready to continue in ${toName}`)
    : outcome === 'pending' ? (zh ? `已放入 ${toName} · 附件待确认` : `Placed in ${toName} · files unconfirmed`)
    : outcome === 'partial' ? (zh ? `${msgsPlaced} 条消息已放入 ${toName}` : `${msgsPlaced} messages placed in ${toName}`)
    : (zh ? `没能放入 ${toName}` : `Could not place it in ${toName}`);
  const lines: Array<[string, string]> = !r ? [] : outcome === 'failed' ? [] : [
    ['', zh ? `${msgsPlaced} 条消息` : `${msgsPlaced} messages`],
    ...(filesTotal ? [[missing ? 'warn' : '', missing ? (zh ? `${missing} 个附件需要手动补充` : `${missing} ${missing === 1 ? 'file needs' : 'files need'} adding by hand`) : (zh ? `${filesOk} 个附件` : `${filesOk} ${filesOk === 1 ? 'file' : 'files'}`)] as [string, string]] : []),
    ...(pendingN ? [['info', zh ? `${pendingN} 个附件待确认（页面还没确认上传完成）` : `${pendingN} ${pendingN === 1 ? 'file' : 'files'} unconfirmed (the page has not confirmed the upload)`] as [string, string]] : []),
    ...(outcome === 'done' ? [['', zh ? '所有选中内容已放入目标页面' : 'Everything you picked is on the target page'] as [string, string]] : []),
  ];
  return `<section class="rcpt ${tone}">
    <div class="rc-route">${logo(m.from, 22)}<span class="faint">${I.arrow(14)}</span>${m.to ? logo(m.to, 22) : `<span class="chip mute">${esc(t(L, 'rcSaved'))}</span>`}<span class="rc-path">${esc(pname(m.from, L))}${m.to ? ` → ${esc(pname(m.to, L))}` : ''}</span></div>
    <h2 class="rc-h"><span class="rc-mark ${tone}">${tone === 'bad' ? I.x(14) : tone === 'warn' ? I.alert(14) : tone === 'info' ? I.clock(14) : `<span class="draw">${I.check(14)}</span>`}</span>${esc(headline)}</h2>
    <p class="rc-sub muted">${esc(m.title ?? t(L, 'untitled'))}</p>
    ${err ? `<div class="err" role="alert">${I.alert(16)}<div><b>${esc(err.title)}</b><p>${esc(err.fix)}</p></div></div>` : ''}
    <ul class="rc-lines">${lines.map(([cls, txt]) => `<li class="${cls}">${esc(txt)}</li>`).join('')}</ul>
    ${r && outcome !== 'failed' ? `<p class="rc-wait">${esc(outcome === 'pending' ? (zh ? '附件状态待确认：请在目标页面看一眼附件是否上传完成，再自己点发送。' : 'File status unconfirmed: check on the target page that the upload finished, then press send yourself.') : (zh ? '等待你检查并发送。' : 'Review it and press send yourself.'))}</p>` : ''}
    ${problems.length ? fileList : ''}
    <details class="rc-more"><summary>${esc(zh ? '查看详细回执' : 'Full receipt')}</summary>
      <div class="stats">
        ${stat(t(L, 'statMsgs'), `${msgsPlaced} / ${msgsRead}`, msgsPlaced < msgsRead)}
        ${filesTotal ? stat(t(L, 'statFiles'), `${filesOk} / ${filesTotal}`, filesOk < filesTotal) : ''}
        ${stat(t(L, 'statBranches'), `${branches}`)}
        ${stat(t(L, 'statTokens'), fmtTokens(m.tokens, L))}
        ${stat(t(L, 'statSize'), fmtSize(bytes))}
      </div>
      ${stages}
      ${problems.length ? '' : fileList}
      ${fields}
    </details>
  </section>`;
}

function receiptView(s: PopupState): string {
  const L = s.lang;
  const m = s.receipt!;
  const r = m.report;
  const problems = r ? r.target.attachments.some((a) => a.state === 'rejected' || a.state === 'undelivered') : false;
  const failed = r ? reportOutcome(r) === 'failed' : false;
  return `${receiptHtml(m, L)}
    <div class="rc-acts">
      ${problems ? `<button class="btn sm" data-act="dl-missing">${I.save(14)}${esc(t(L, 'downloadMissing'))}</button>` : ''}
      ${r && (problems || failed || reportOutcome(r) === 'pending') ? `<button class="btn sm" data-act="retry-job">${I.retry(14)}${esc(t(L, 'retryUpload'))}</button>` : ''}
      ${r ? `<button class="btn sm ghost" data-act="copy">${I.copy(14)}${esc(t(L, 'copyManual'))}</button>` : ''}
      <button class="btn sm ${r && !problems ? '' : 'ghost'}" data-act="back">${esc(t(L, problems ? 'ignoreContinue' : 'done'))}</button>
    </div>`;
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
  else body = `${errorCard(s)}${currentCard(s)}${targets(s)}<div class="cta-wrap">${primary(s)}</div>${secondary(s)}${recent(s)}`;
  return `<div class="ferry pop" data-theme="${s.theme}" lang="${s.lang === 'zh' ? 'zh-CN' : 'en'}">
    ${header(s)}
    <main class="body" data-view="${s.view}">${body}</main>
    ${s.view === 'home' ? footer(s) : ''}
    ${s.toast ? `<div class="toast ${s.toast.kind === 'bad' ? 'bad' : ''}" role="status">${esc(s.toast.text)}</div>` : ''}
  </div>`;
}

export const RECEIPT_CSS = `
.rcpt{padding:4px 0 0}
.rc-route{display:flex;align-items:center;gap:8px;color:var(--tx2);font-size:12px}
.rc-path{margin-left:2px}
.rc-h{display:flex;align-items:center;gap:10px;font-size:18px;line-height:1.3;font-weight:650;letter-spacing:-.015em;margin:14px 0 2px}
.rc-mark{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;flex:none}
.rc-mark.ok{background:var(--accsoft);color:var(--acc)}.rc-mark.info{background:color-mix(in srgb,var(--info) 14%,transparent);color:var(--info)}
.rc-mark.warn{background:color-mix(in srgb,var(--warn) 16%,transparent);color:var(--warn)}.rc-mark.bad{background:color-mix(in srgb,var(--bad) 14%,transparent);color:var(--bad)}
.rc-sub{margin:0 0 10px 34px;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rc-wait{margin:0 0 12px;font-size:12.5px;color:var(--tx2);line-height:1.55}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(64px,1fr));gap:1px;background:var(--line);border-radius:12px;overflow:hidden;margin:4px 0 14px}
.st{background:var(--card);padding:10px 10px 9px}
.st-v{font-size:15px;font-weight:650;letter-spacing:-.01em;white-space:nowrap}.st.warn .st-v{color:var(--warn)}
.st-l{font-size:11px;color:var(--tx3);margin-top:1px}
.stages{list-style:none;margin:0 0 12px;padding:0;display:grid;gap:10px}
.sg{display:grid;grid-template-columns:20px 1fr;gap:10px;align-items:start}
.sg-n{width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:700;background:var(--hover);color:var(--tx2)}
.sg.done .sg-n{background:var(--accsoft);color:var(--acc)}.sg.warn .sg-n{background:color-mix(in srgb,var(--warn) 16%,transparent);color:var(--warn)}.sg.fail .sg-n{background:color-mix(in srgb,var(--bad) 14%,transparent);color:var(--bad)}
.sg b{font-size:12.5px;font-weight:600}.sg p{margin:1px 0 0;font-size:12.5px;color:var(--tx2);line-height:1.5}
.warn-t{color:var(--warn)}
.files,.tech{border-top:1px solid var(--line);padding:8px 0}
.files summary,.tech summary{cursor:pointer;font-size:12.5px;font-weight:600;list-style:none;display:flex;gap:6px;align-items:center}
.files summary::before,.tech summary::before{content:'';width:6px;height:6px;border-right:1.5px solid var(--tx3);border-bottom:1.5px solid var(--tx3);transform:rotate(-45deg);transition:transform var(--fast)}
.files[open] summary::before,.tech[open] summary::before{transform:rotate(45deg)}
.files ul,.tech ul{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:8px}
.files li,.tech li{display:grid;grid-template-columns:1fr auto;gap:2px 8px;align-items:center;font-size:12.5px}
.f-n{display:flex;gap:6px;align-items:center;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.f-w{grid-column:1/-1;font-size:11.5px;line-height:1.45}
.err{display:flex;gap:10px;padding:12px;border-radius:12px;background:color-mix(in srgb,var(--bad) 9%,var(--card));color:var(--tx);margin:0 0 12px}
.err>.ic{color:var(--bad);margin-top:2px}.err b{font-size:13px}.err p{margin:2px 0 0;color:var(--tx2);font-size:12.5px}
.err details{margin-top:6px;font-size:11.5px;color:var(--tx3)}.err code{word-break:break-all}
.err-acts{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
`;

export const POPUP_CSS = `${BASE_CSS}${ROUTE_CSS}${RECEIPT_CSS}
body{width:392px}
.pop .stats{grid-template-columns:repeat(3,1fr)}
.pop{width:392px;min-height:200px;max-height:600px;display:flex;flex-direction:column;background:var(--bg)}
.hd{display:flex;align-items:center;justify-content:space-between;padding:12px 14px 10px 18px;border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:7px}.brand b{font-size:14.5px;letter-spacing:-.02em}.brand .zh{font-size:13px;color:var(--tx2)}
.ver{font-size:10.5px;color:var(--tx3);margin-left:2px}
.tools{display:flex;gap:2px}.icon-btn.txt{font-size:11.5px;font-weight:700;width:34px}
.body{flex:1;overflow-y:auto;padding:14px 18px 6px;scrollbar-width:thin}
.logo{display:inline-grid;place-items:center;background:var(--tilebg);border-radius:7px;box-shadow:0 0 0 1px var(--line);flex:none}.logo img{border-radius:4px;display:block}
.sep{margin:0 5px;color:var(--tx3)}
.now{padding:2px 0 14px}
.now-row{display:flex;gap:11px;align-items:center;margin-top:7px}
.now-body{min-width:0}.now-t{font-size:14px;font-weight:600;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.now-m{font-size:12px;color:var(--tx2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.now.empty{display:flex;gap:12px;align-items:flex-start;padding:6px 0 16px}.now.empty .now-t{white-space:normal}.now.empty .now-m{white-space:normal;line-height:1.55;margin-top:3px}
.now-ic{width:40px;height:40px;border-radius:12px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line);display:grid;place-items:center;flex:none}
.row-h{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
.link{display:inline-flex;align-items:center;gap:3px;font-size:12px;color:var(--tx2);font-weight:500;padding:2px 4px;border-radius:6px}.link:hover{color:var(--tx);background:var(--hover)}
.tgs{padding-bottom:14px}
.tg-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.tg{position:relative;display:flex;flex-direction:column;align-items:center;gap:8px;padding:12px 4px 10px;border-radius:12px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line);transition:box-shadow var(--fast) var(--ease),background var(--fast),transform var(--fast) var(--ease)}
.tg:hover:not(:disabled){background:var(--hover);transform:translateY(-1px)}
.tg.on{box-shadow:inset 0 0 0 1.5px var(--acc),0 0 0 3px var(--accsoft)}
.tg-n{font-size:11.5px;font-weight:550;white-space:nowrap}.tg-s{font-size:10px;color:var(--tx3);margin-top:-4px}
.tg:disabled{opacity:.5}
.pin{position:absolute;top:4px;right:4px;width:18px;height:18px;border-radius:5px;display:grid;place-items:center;color:var(--tx3);opacity:0;transition:opacity var(--fast)}
.tg:hover .pin,.pin.on,.tg:focus-visible .pin{opacity:1}.pin.on{color:var(--acc)}
.cta-wrap{padding:2px 0 10px;position:sticky;top:-14px;background:linear-gradient(var(--bg) 70%,transparent);z-index:2}
.kbd-hint{text-align:center;font-size:11px;margin-top:6px}
.sec{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:2px 0 4px}
.sec-wrap{position:relative;display:grid}
.sec-b{display:flex;flex-direction:column;align-items:center;gap:5px;padding:9px 2px;border-radius:10px;color:var(--tx2);font-size:11px;font-weight:550;text-align:center;line-height:1.25;transition:background var(--fast),color var(--fast)}
.sec-b:hover:not(:disabled){background:var(--hover);color:var(--tx)}
.place-note{font-size:11px;text-align:center;margin:0 0 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.menu{position:absolute;right:0;top:calc(100% + 4px);min-width:220px;background:var(--card);border-radius:12px;box-shadow:var(--shadow);padding:5px;z-index:20;animation:rise var(--fast) var(--ease)}
.menu button{display:block;width:100%;text-align:left;padding:8px 10px;border-radius:8px;font-size:12.5px}.menu button:hover{background:var(--hover)}
.menu hr{border:0;border-top:1px solid var(--line);margin:4px 2px}
.sec.two{grid-template-columns:1fr 1fr;gap:8px;padding:2px 0 10px}
.sec.two .sec-b{flex-direction:row;justify-content:center;gap:8px;height:38px;padding:0 10px;font-size:12.5px;box-shadow:inset 0 0 0 1px var(--line);white-space:nowrap}
.sec.two .sec-b span{overflow:hidden;text-overflow:ellipsis}
.menu.more{min-width:248px;top:auto;bottom:calc(100% + 6px);left:auto;right:0}
.menu.more>button{display:flex;align-items:center;gap:10px;padding:7px 10px}
.menu.more>button span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.menu.more button:disabled{opacity:.45;cursor:default}
.menu-h{font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--tx3);padding:8px 10px 4px}
.menu-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:3px;padding:0 4px 2px}
.menu-grid button{text-align:center!important;padding:6px 2px!important;font-size:11px!important;box-shadow:inset 0 0 0 1px var(--line)}
.rc-lines{list-style:none;margin:10px 0 8px;padding:0;display:grid;gap:6px}
.rc-lines li{display:flex;gap:8px;align-items:center;font-size:13px}
.rc-lines li::before{content:'';width:6px;height:6px;border-radius:50%;background:var(--ok);flex:none}
.rc-lines li.warn::before{background:var(--warn)}.rc-lines li.info::before{background:var(--acc2)}
.rc-more{margin-top:6px;border-top:1px solid var(--line);padding-top:8px}
.rc-more>summary{cursor:pointer;font-size:12.5px;color:var(--tx2);list-style:none;padding:4px 0 8px}
.rc-more>summary::-webkit-details-marker{display:none}
.rc-more>summary::after{content:' ›';color:var(--tx3)}.rc-more[open]>summary::after{content:' ‹'}
.recent{border-top:1px solid var(--line);padding:12px 0 6px}
.recent ul{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.rc{position:relative;display:flex;align-items:center;border-radius:10px;transition:background var(--fast)}
.rc:hover{background:var(--hover)}
.rc-main{flex:1;min-width:0;display:flex;align-items:center;gap:10px;padding:8px 8px;text-align:left}
.rc-body{flex:1;min-width:0;display:flex;flex-direction:column}
.rc-t{font-size:12.5px;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rc-m{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rc-acts{position:absolute;right:6px;display:flex;gap:1px;opacity:0;background:var(--hover);border-radius:8px;transition:opacity var(--fast)}
.rc:hover .rc-acts,.rc:focus-within .rc-acts{opacity:1}
.icon-btn.sm{width:26px;height:26px}
.rc-empty{font-size:12px;line-height:1.55;padding:6px 0 4px}
.ft{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 18px 11px;border-top:1px solid var(--line);font-size:11px;color:var(--tx3)}
.ft a{color:var(--tx3);display:grid;place-items:center;width:24px;height:24px;border-radius:6px}.ft a:hover{color:var(--tx);background:var(--hover)}
.prog{padding:6px 0 4px;text-align:center}
.prog-t{font-size:15px;font-weight:650;letter-spacing:-.01em}.prog-s{font-size:12px;margin:2px 0 10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.steps{list-style:none;margin:6px auto 10px;padding:0;display:grid;gap:7px;text-align:left;max-width:280px}
.ps{display:flex;align-items:center;gap:10px;font-size:12.5px;color:var(--tx3);transition:color var(--mid)}
.ps-ic{width:18px;height:18px;border-radius:50%;display:grid;place-items:center;box-shadow:inset 0 0 0 1.5px var(--line2);flex:none}
.ps.active{color:var(--tx)}.ps.active .ps-ic{box-shadow:inset 0 0 0 1.5px var(--acc)}
.ps.active .ps-ic::after{content:'';width:6px;height:6px;border-radius:50%;background:var(--acc);animation:pulse 1.2s ease-in-out infinite}
.ps.done{color:var(--tx2)}.ps.done .ps-ic{background:var(--acc);color:var(--onacc);box-shadow:none}
.ps.fail{color:var(--bad)}.ps.fail .ps-ic{background:var(--bad);color:#fff;box-shadow:none}
@keyframes pulse{50%{transform:scale(.6);opacity:.5}}
.prog-acts,.rc-acts{display:flex;gap:6px;justify-content:center;flex-wrap:wrap;padding:6px 0 12px}
.rc-acts{justify-content:flex-start}
.notice,.len{text-align:center;padding:14px 6px 10px;display:grid;gap:10px;justify-items:center}
.notice h2,.len h2{font-size:16px;margin:0;letter-spacing:-.01em}.notice p,.len p{margin:0;font-size:12.5px;line-height:1.6;color:var(--tx2)}
.notice>.ic{color:var(--acc)}.len>.ic{color:var(--warn)}
.len-stats{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;font-size:12px;color:var(--tx2)}
.len-opts{display:grid;grid-template-columns:1fr 1fr;gap:6px;width:100%}
.opt{padding:10px;border-radius:10px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line);font-size:12.5px;font-weight:550;transition:background var(--fast)}.opt:hover{background:var(--hover)}
`;
