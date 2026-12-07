/**
 * Pure popup view: markup shell and receipt rendering, no wxt/browser import,
 * so the screenshot harness can bundle it standalone.
 */
import { S, fieldLabel, detailLabel, type Lang } from './strings';
import { PLATFORMS } from './platforms';
import type { HistoryEntry } from './history';

export function shellHtml(lang: Lang): string {
  return `
  <style>
    @font-face {
      font-family: 'Inter';
      src: url('fonts/inter-latin-400-normal.woff2') format('woff2');
      font-weight: 400; font-style: normal; font-display: swap;
    }
    @font-face {
      font-family: 'Inter';
      src: url('fonts/inter-latin-600-normal.woff2') format('woff2');
      font-weight: 600; font-style: normal; font-display: swap;
    }
    @font-face {
      font-family: 'Inter';
      src: url('fonts/inter-latin-700-normal.woff2') format('woff2');
      font-weight: 700; font-style: normal; font-display: swap;
    }
    .ferry {
      font: 14px/1.5 'Inter', -apple-system, 'SF Pro Text', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif;
      width: 300px;
      padding: 16px;
      background: #f7f4ee;
      color: #1c2230;
    }
    .ferry-head { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
    .ferry-head h1 { font-size: 16px; margin: 0; font-weight: 700; letter-spacing: 0.02em; }
    .ferry-head .zh { color: #1f3a6e; }
    .ferry-lang {
      margin-left: auto; padding: 2px 10px !important; width: auto !important;
      font-size: 11px !important; border-radius: 999px !important;
      background: #fff !important; border: 1px solid #d8d2c4 !important; color: #6b7280 !important;
      text-align: center !important;
    }
    .ferry-lang:hover { border-color: #1f3a6e !important; color: #1f3a6e !important; }
    .ferry-sub { margin: 0 0 14px; font-size: 12px; color: #6b7280; }
    .ferry button {
      display: block; width: 100%; margin: 0 0 8px; padding: 9px 12px;
      border-radius: 10px; border: 1px solid transparent; cursor: pointer;
      font: inherit; font-size: 13px; text-align: left;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .ferry button:focus-visible { outline: 2px solid #1f3a6e; outline-offset: 2px; }
    .btn-primary { background: #1f3a6e; color: #fff; font-weight: 600; }
    .btn-primary:hover { background: #182f59; }
    .btn-secondary { background: #fff; border-color: #d8d2c4; color: #1c2230; }
    .btn-secondary:hover { border-color: #1f3a6e; color: #1f3a6e; }
    .ferry-exports { display: flex; gap: 8px; }
    .ferry-exports button { flex: 1; font-size: 12px; padding: 7px 10px; }
    .ferry-out {
      margin: 10px 0 0; padding: 10px 12px; max-height: 220px; overflow: auto;
      background: #faf7f0; border: 1px solid #e4ded0; border-radius: 10px;
      white-space: pre-wrap; word-break: break-word;
      font: 12px/1.6 'Inter', -apple-system, 'SF Pro Text', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif;
      font-feature-settings: 'lnum' 1, 'tnum' 1;
      color: #374151;
    }
    .ferry-out .num { color: #0f766e; font-weight: 600; }
    .ferry-out:empty { display: none; }
    .ferry-target { display: flex; gap: 8px; align-items: center; margin: 0 0 8px; }
    .ferry-target label { font-size: 12px; color: #6b7280; flex: none; }
    .ferry-target select {
      flex: 1; min-width: 0; padding: 7px 8px; border-radius: 10px; border: 1px solid #d8d2c4;
      background: #fff; color: #1c2230; font: inherit; font-size: 13px;
    }
    .ferry-target button { width: auto !important; flex: none; margin: 0 !important; padding: 7px 10px !important; font-size: 12px !important; }
    .ferry-recent { margin: 10px 0 0; }
    .ferry-recent h2 { font-size: 12px; font-weight: 600; color: #6b7280; margin: 0 0 6px; }
    .ferry-recent button { font-size: 12px; padding: 6px 10px; margin: 0 0 4px; }
    .ferry-recent .meta { color: #6b7280; }
    .ferry-recent .cur { color: #0f766e; font-weight: 600; }
  </style>
  <div class="ferry">
    <div class="ferry-head">
      <img src="icon/128.png" alt="" width="28" height="28" style="border-radius:7px;flex:none">
      <h1>Ferry <span class="zh">渡</span></h1>
      <button id="langtoggle" class="ferry-lang" title="">${S.toggle[lang]}</button>
    </div>
    <p class="ferry-sub">${S.subtitle[lang]}</p>
    <button id="take" class="btn-primary">${S.take[lang]}</button>
    <div class="ferry-target">
      <label for="target">${S.continueIn[lang]}</label>
      <select id="target">${PLATFORMS.map((p) => `<option value="${p.id}">${p.name[lang]}</option>`).join('')}</select>
      <button id="opengo" class="btn-secondary">${S.openAndContinue[lang]}</button>
    </div>
    <button id="cont" class="btn-secondary">${S.cont[lang]}</button>
    <div class="ferry-exports">
      <button id="exp" class="btn-secondary">${S.exp[lang]}</button>
      <button id="expnr" class="btn-secondary">${S.expnr[lang]}</button>
    </div>
    <pre id="out" class="ferry-out"></pre>
    <div id="recent" class="ferry-recent"></div>
  </div>`;
}

function esc(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** The recent-captures list; the first entry is the current one. Empty string when there is nothing. */
export function recentHtml(list: HistoryEntry[], currentId: string | null, lang: Lang): string {
  if (list.length === 0) return '';
  const name = (id: string) => PLATFORMS.find((p) => p.id === id)?.name[lang] ?? id;
  const rows = list
    .map((e) => {
      const title = e.title ? esc(e.title.length > 28 ? e.title.slice(0, 27) + '…' : e.title) : esc(name(e.platform));
      const cur = e.id === currentId ? ` <span class="cur">· ${S.current[lang]}</span>` : '';
      return `<button class="btn-secondary" data-id="${esc(e.id)}">${title}<br><span class="meta">${esc(name(e.platform))} · ${e.messageCount} ${S.msgs[lang]}</span>${cur}</button>`;
    })
    .join('');
  return `<h2>${S.recent[lang]}</h2>${rows}`;
}

export function fmtSize(bytes: number): string {
  return bytes > 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.ceil(bytes / 1000)} KB`;
}

/** Escape text for HTML and wrap digit runs in teal number spans (receipt typography). */
export function renderOutHtml(text: string): string {
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/(\d[\d,./%]*)/g, '<span class="num">$1</span>');
}

/** The take-away receipt, single language. */
export function receiptLines(r: any, lang: Lang): string[] {
  const lines = [S.captured[lang](r)];
  if (r.archiveBytes) lines.push(`${S.archiveSize[lang]}${fmtSize(r.archiveBytes)}`);
  if (r.report) {
    const t = r.report.totals;
    lines.push(S.receiptTotals[lang](t));
    const all = [...r.report.fields, ...r.report.messages.flatMap((m: any) => m.fields)];
    const fmt = (f: any) => `  · ${fieldLabel(f.field, lang)}${f.detail ? ' - ' + detailLabel(f.detail, lang) : ''}`;
    const rawRetained = all.filter((f) => f.status === 'raw-retained').map(fmt);
    const lost = all.filter((f) => f.status === 'lost').map(fmt);
    if (rawRetained.length) lines.push(S.rawRetainedHeader[lang], ...rawRetained);
    // "Not provided" = the source never exposed it; collapse repeats per field.
    const np = new Map<string, number>();
    for (const f of all.filter((x) => x.status === 'not-provided')) np.set(f.field, (np.get(f.field) ?? 0) + 1);
    if (np.size)
      lines.push(
        S.notProvidedHeader[lang],
        ...[...np].map(([field, n]) => `  · ${fieldLabel(field, lang)}${n > 1 ? S.notProvidedForN[lang](n) : ''}`)
      );
    if (lost.length) lines.push(S.lostHeader[lang], ...lost);
    else if (!rawRetained.length) lines.push(S.nothingLost[lang]);
    const unobservable = all.filter((f) => f.status === 'unobservable').map(fmt);
    if (unobservable.length) lines.push(S.unobservableHeader[lang], ...unobservable);
    if (r.rawIncluded) lines.push(S.rawIncluded[lang]);
  }
  if (r.warnings?.length)
    lines.push(S.warningsHeader[lang], ...r.warnings.map((w: string) => `  · ${w}`));
  return lines;
}
