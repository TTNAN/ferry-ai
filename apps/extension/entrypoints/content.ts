import { defineContentScript } from 'wxt/sandbox';
import { browser } from 'wxt/browser';
import { type AttachmentRef, buildPreservationReport, pickFileInput, type Conversation, type DomSelectors, type FileInputLike, type SimpleMessageInput, createZip, buildArchiveEntries, collectFullHistory, captureWarnings, bytesToBase64, refreshAttachmentCounts, hashBytes } from '@ferry/core';
import { deliver, TransferCancelled, reportCounts, reportOutcome, errorText, toFerryError, conversationTokens, type DeliveryHooks, type UploadOutcome, type VerifyOutcome, type TransferReport } from '@ferry/transfer';
import { parseToContent, type CaptureReply, type DeliverReply } from '../lib/messages';
import { readSettings, resolvedLang } from '../lib/settings';
import { uploadGate } from '../lib/upload-gate';
import { mountMessageButtons } from '../lib/msg-buttons';
import { platformByUrl } from '../lib/platforms';
import type { JobSnapshot } from './background';
import * as chatgpt from '@ferry/adapter-chatgpt';
import * as claude from '@ferry/adapter-claude';
import * as grok from '@ferry/adapter-grok';
import * as deepseek from '@ferry/adapter-deepseek';
import * as kimi from '@ferry/adapter-kimi';
import * as doubao from '@ferry/adapter-doubao';
import * as yuanbao from '@ferry/adapter-yuanbao';
import * as gemini from '@ferry/adapter-gemini';
import { S, langFrom, type Lang } from '../lib/strings';
import { MATCH_PATTERNS, API_CAPABLE, platformById, cleanTitle } from '../lib/platforms';
import { fmtSize } from '../lib/estimate';
import { overlayHtml, OVERLAY_CSS, type OverlayModel } from '../lib/overlay';
import { deliveryLine } from '../lib/strings';
import { t } from '../lib/text';

async function getLang(): Promise<Lang> {
  return resolvedLang(await readSettings(browser.storage.local as never), browser.i18n?.getUILanguage?.());
}

interface Adapter {
  id: string;
  matches: (url: string) => boolean;
  extract: (ctx: never) => Promise<Conversation>;
  domSelectors?: DomSelectors;
  /** For API adapters: where to download an attachment the API only names. */
  resolveAttachmentUrl?: (a: AttachmentRef, fetchFn: typeof fetch) => Promise<string | null>;
}

const adapters = [chatgpt, claude, grok, deepseek, kimi, doubao, yuanbao, gemini] as unknown as Adapter[];



export default defineContentScript({
  matches: MATCH_PATTERNS,
  main() {
    browser.runtime.onMessage.addListener((raw: unknown) => {
      const msg = parseToContent(raw);
      if (!msg) return undefined;
      if (msg.type === 'ferry:take-away') return takeAway(msg.announce);
      if (msg.type === 'ferry:deliver') return deliverJob(msg.jobId, msg.overlay);
      if (msg.type === 'ferry:overlay-fail') return showDeliverFail(msg.overlay, msg.code);
      if (msg.type === 'ferry:ping') return Promise.resolve({ ok: true });
      if (msg.type === 'ferry:abort') { controllers.get(msg.jobId)?.abort(); return Promise.resolve({ ok: true }); }
      return undefined;
    });
    void startMessageButtons();
  },
});

/** Warnings from the most recent page scrape (partial-capture signs), read by takeAway after extract. */
let lastCaptureWarnings: string[] = [];

/** Nearest ancestor that really scrolls (overflow auto/scroll and taller than its box), or the page itself. */
function findScroller(el: Element | null): HTMLElement {
  let cur: HTMLElement | null = el?.parentElement ?? null;
  while (cur) {
    const oy = getComputedStyle(cur).overflowY;
    if (/(auto|scroll|overlay)/.test(oy) && cur.scrollHeight > cur.clientHeight + 40) return cur;
    cur = cur.parentElement;
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement;
}

/**
 * Some chat lists (column-reverse) count scrollTop from the bottom: 0 is the
 * newest message and older ones sit at negative offsets. Map that to the usual
 * 0 = oldest scale so the collector works the same either way.
 */
function scrollAxis(sc: HTMLElement) {
  const was = sc.scrollTop;
  sc.scrollTop = -1;
  const reversed = sc.scrollTop < 0 || was < 0;
  sc.scrollTop = was;
  const span = () => Math.max(0, sc.scrollHeight - sc.clientHeight);
  return {
    top: () => (reversed ? sc.scrollTop + span() : sc.scrollTop),
    set: (t: number) => {
      sc.scrollTop = reversed ? t - span() : t;
    },
  };
}

type PageAttachment = { id: string; filename: string; mimeType: string; byteSize: null; url?: string };

const FILE_EXT = /\.(zip|7z|rar|tar|gz|tgz|pdf|docx?|xlsx?|pptx?|csv|tsv|txt|md|json|ya?ml|xml|html?|css|js|ts|tsx|py|ipynb|java|go|rs|c|cpp|h|sh|sql|png|jpe?g|webp|gif|svg|bmp|mp4|webm|mov|mp3|wav|m4a)$/i;
const MIME_BY_EXT: Record<string, string> = {
  zip: 'application/zip', pdf: 'application/pdf', json: 'application/json', csv: 'text/csv', txt: 'text/plain', md: 'text/markdown',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', html: 'text/html', py: 'text/x-python',
};
const mimeOf = (name: string) => MIME_BY_EXT[name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';
const DOWNLOAD_RE = /download|下载|下載|ダウンロード/i;

/** File cards with no link: the download button to press for each, by attachment id. */
const chipButtons = new Map<string, HTMLElement>();

function visibleText(el: Element): string {
  return ((el as HTMLElement).innerText ?? el.textContent ?? '').trim();
}

/** A file card's name: a line that looks like a file name, else its first line plus a type tag (e.g. "report" + "ZIP"). */
function chipName(chip: Element, button: Element): string | null {
  // The card's separate text pieces (name, type tag…), leaving out the button's own label.
  const lines: string[] = [];
  const walker = document.createTreeWalker(chip, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (button !== chip && button.contains(n)) continue;
    const t = (n.textContent ?? '').trim();
    if (t && t.length < 120) lines.push(t);
  }
  const named = lines.find((l) => FILE_EXT.test(l));
  if (named) return named;
  const tag = lines.find((l) => /^[A-Za-z0-9]{2,5}$/.test(l) && FILE_EXT.test(`x.${l}`));
  const stem = lines.find((l) => l !== tag);
  if (stem && tag) return `${stem}.${tag.toLowerCase()}`;
  return null;
}

/** Media, links to files, and file cards inside one turn, as attachment references. */
function pageAttachments(el: Element): PageAttachment[] {
  const out: PageAttachment[] = [];
  const seen = new Set<string>();
  const add = (a: PageAttachment) => {
    if (seen.has(a.id)) return;
    seen.add(a.id);
    out.push(a);
  };
  const imgs = Array.from(el.querySelectorAll('img')).filter((img) => {
    const src = img.currentSrc || img.src || '';
    if (!src || src.startsWith('data:')) return false;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w > 0 && h > 0 && w < 48 && h < 48) return false; // avatars/icons
    return !(/avatar|emoji|icon|favicon/i.test(src) || /avatar|emoji|icon/i.test(img.className));
  });
  imgs.forEach((img, i) => {
    const src = img.currentSrc || img.src;
    const base = decodeURIComponent(src.split(/[?#]/)[0].split('/').pop() ?? '');
    const alt = (img.getAttribute('alt') ?? '').trim().replace(/[\\/:*?"<>|\n]+/g, ' ').slice(0, 60);
    const filename = FILE_EXT.test(base) ? base : alt ? `${alt}.png` : `image-${i + 1}.png`;
    add({ id: src, url: src, filename, mimeType: 'image/*', byteSize: null });
  });
  Array.from(el.querySelectorAll('video')).forEach((v, i) => {
    const src = v.currentSrc || v.src || v.querySelector('source')?.src || '';
    if (!src || src.startsWith('data:')) return;
    const base = src.split(/[?#]/)[0].split('/').pop() ?? '';
    add({ id: src, url: src, filename: FILE_EXT.test(base) ? base : `video-${i + 1}.mp4`, mimeType: 'video/*', byteSize: null });
  });
  // Links to files: a download attribute, a blob, or a path ending in a file extension.
  Array.from(el.querySelectorAll<HTMLAnchorElement>('a[href]')).forEach((a) => {
    const href = a.href;
    if (!/^(https?:|blob:)/.test(href)) return;
    let path = '';
    try { path = decodeURIComponent(new URL(href).pathname); } catch { /* keep empty */ }
    const dl = a.getAttribute('download');
    const looksDownload = /\/download\b|[?&](download|export)=/i.test(href) || /usercontent/.test(new URL(href, location.href).hostname);
    if (dl === null && !href.startsWith('blob:') && !FILE_EXT.test(path) && !looksDownload) return;
    if (imgs.some((img) => a.contains(img))) return; // an image link: the image itself is already listed
    const filename = (dl && dl.trim()) || (FILE_EXT.test(path) ? path.split('/').pop()! : '') || chipName(a, a) || visibleText(a).split('\n')[0].slice(0, 60) || 'file';
    add({ id: href, url: href, filename, mimeType: mimeOf(filename), byteSize: null });
  });
  // File cards with only a download button (e.g. a zip Gemini generated): name from the card, bytes by pressing it later.
  Array.from(el.querySelectorAll<HTMLElement>('button, [role="button"]')).forEach((b) => {
    const label = [b.getAttribute('aria-label'), b.getAttribute('title'), b.getAttribute('mattooltip'), b.getAttribute('data-test-id'), b.getAttribute('data-testid'), visibleText(b)].join(' ');
    if (!DOWNLOAD_RE.test(label) || b.closest('a[href]')) return;
    let chip: Element = b;
    let name: string | null = null;
    for (let cur = b.parentElement; cur && el.contains(cur); cur = cur.parentElement) {
      if (visibleText(cur).length > 240) break;
      name = chipName(cur, b);
      if (name) { chip = cur; break; }
    }
    if (!name) return;
    if (imgs.some((img) => chip.contains(img))) return; // a download button on an image: the image is already listed
    const id = `file-card:${name}`;
    chipButtons.set(id, b);
    add({ id, filename: name, mimeType: mimeOf(name), byteSize: null });
  });
  return out;
}

/**
 * Chat lists lazy-load older turns when scrolled to the top, and virtualized
 * lists unmount turns that leave the viewport, so a plain querySelectorAll
 * reads only the rendered window. Load the full history first
 * (collectFullHistory), then read; restore the user's scroll position after.
 */
async function domScrape(selectors: DomSelectors): Promise<SimpleMessageInput[]> {
  const snapshot = (): SimpleMessageInput[] => {
    const out: SimpleMessageInput[] = [];
    let lastTurn: Element | null = null;
    for (const el of Array.from(document.querySelectorAll(`${selectors.user}, ${selectors.assistant}`))) {
      const role = (el.matches(selectors.user) ? 'user' : 'assistant') as 'user' | 'assistant';
      const turn = (selectors.turn && el.closest(selectors.turn)) || null;
      const content = (el.textContent ?? '').trim();
      const prev = out[out.length - 1];
      // (Prompt lines stay separate: the adapter joins them and drops their screen-reader copy.)
      if (turn && turn === lastTurn && prev && prev.role === role && role === 'assistant') {
        // Several text blocks of one turn (text, a file card, more text): one message, attachments once.
        if (content) prev.content = prev.content ? `${prev.content}\n\n${content}` : content;
        continue;
      }
      lastTurn = turn;
      out.push({ role, content, attachments: pageAttachments(turn ?? el) });
    }
    return out.filter((m) => m.content.length > 0 || (m.attachments?.length ?? 0) > 0);
  };
  const scroller = findScroller(document.querySelector(`${selectors.user}, ${selectors.assistant}`));
  const home = scroller.scrollTop;
  // Smooth scrolling would make every jump an animation the reads race against.
  const behavior = scroller.style.scrollBehavior;
  scroller.style.scrollBehavior = 'auto';
  const axis = scrollAxis(scroller);
  try {
    const r = await collectFullHistory({
      snapshot,
      metrics: () => ({ top: axis.top(), height: scroller.scrollHeight, view: scroller.clientHeight }),
      scrollTo: (top) => axis.set(top),
      sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
    });
    lastCaptureWarnings = captureWarnings(r.messages, r, await getLang());
    return r.messages;
  } finally {
    scroller.scrollTop = home;
    scroller.style.scrollBehavior = behavior;
  }
}

interface Announce { to: string }

/** Mount (or update) Ferry's progress card in a shadow root, so page styles never leak in or out. */
let overlayHost: HTMLElement | null = null;
let overlayTimer: ReturnType<typeof setTimeout> | undefined;
let overlayKey = '';
function showOverlay(m: Omit<OverlayModel, 'closeLabel' | 'brandIcon'>, lang: Lang, autoHideMs = 0) {
  const key = JSON.stringify(m);
  if (overlayHost?.isConnected && key === overlayKey) return; // retries re-send the same state
  overlayKey = key;
  if (!overlayHost || !overlayHost.isConnected) {
    overlayHost = document.createElement('ferry-overlay');
    overlayHost.attachShadow({ mode: 'open' });
    document.documentElement.appendChild(overlayHost);
  }
  const root = overlayHost.shadowRoot!;
  root.innerHTML = `<style>${OVERLAY_CSS}</style>${overlayHtml({ ...m, closeLabel: S.ovClose[lang], brandIcon: browser.runtime.getURL('/icon/48.png' as never) })}`;
  root.querySelector<HTMLElement>('[data-act="close"]')!.onclick = () => { answerAsk(false); hideOverlay(); };
  const okBtn = root.querySelector<HTMLElement>('[data-act="ask-ok"]');
  if (okBtn) {
    okBtn.onclick = () => answerAsk(true);
    root.querySelector<HTMLElement>('[data-act="ask-cancel"]')!.onclick = () => answerAsk(false);
    okBtn.focus();
  }
  clearTimeout(overlayTimer);
  if (autoHideMs > 0) overlayTimer = setTimeout(hideOverlay, autoHideMs);
}
/** The open question on the card (first-upload confirmation), answered by its buttons, the close button, or an abort. */
let askResolve: ((ok: boolean) => void) | null = null;
function answerAsk(ok: boolean) {
  const r = askResolve;
  askResolve = null;
  r?.(ok);
}
function hideOverlay() {
  answerAsk(false);
  clearTimeout(overlayTimer);
  overlayHost?.remove();
  overlayHost = null;
  overlayKey = '';
}
const pIcon = (id: string) => ({ name: platformById(id)?.name.zh ?? id, icon: browser.runtime.getURL(`/${platformById(id)?.icon ?? 'icon/48.png'}` as never) });
const pName = (id: string, lang: Lang) => platformById(id)?.name[lang] ?? id;

async function takeAway(announce?: Announce): Promise<CaptureReply> {
  const lang = await getLang();
  const here = adapters.find((a) => a.matches(location.href))?.id ?? '';
  const route = announce ? { from: pIcon(here), to: pIcon(announce.to) } : {};
  if (announce) {
    showOverlay({ tone: 'busy', title: S.ovTaking[lang], sub: cleanTitle(document.title) ?? undefined, ...route, steps: [
      { label: S.stepRead[lang], state: 'active' }, { label: S.stepPack[lang], state: 'wait' }, { label: S.stepPlace[lang](pName(announce.to, lang)), state: 'wait' },
    ] }, lang);
  }
  const r = await takeAwayInner();
  if (announce) {
    if (r.ok) {
      showOverlay({ tone: 'ok', title: S.ovTaken[lang](pName(announce.to, lang)), sub: r.title ?? undefined, ...route, steps: [
        { label: S.stepRead[lang], state: 'done', right: `${r.messageCount}` },
        { label: S.stepPack[lang], state: 'done', right: fmtSize(r.archiveBytes ?? 0) },
        { label: S.stepPlace[lang](pName(announce.to, lang)), state: 'active' },
      ] }, lang, 5000);
    } else {
      const t = errorText(r.error ?? { code: 'CAPTURE_FAILED' }, lang);
      showOverlay({ tone: 'err', title: S.ovTakeFailed[lang], ...route, steps: [{ label: S.stepRead[lang], state: 'fail' }], foot: `${t.title}. ${t.fix}` }, lang, 15000);
    }
  }
  return r;
}

const FILE_LIMIT = 20 * 1024 * 1024;
const FILES_TOTAL_LIMIT = 60 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** The bytes behind a URL the page shows: a direct read first, then (for images) a CORS redraw. */
async function readUrl(src: string, filename = ''): Promise<{ bytes: Uint8Array; type: string } | null> {
  // A sign-in page answered in place of the file (an expired session or a redirect): not the file.
  const signInPage = (type: string) => /^text\/html\b/i.test(type) && !/\.html?$/i.test(filename);
  for (const init of [{ credentials: 'include' }, { credentials: 'omit' }] as RequestInit[]) {
    try {
      const res = await fetch(src, init);
      if (!res.ok) continue;
      if (signInPage(res.headers.get('content-type') ?? '')) continue;
      const blob = await res.blob();
      if (!blob.size || blob.size > FILE_LIMIT) return null;
      return { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type };
    } catch {
      /* CORS or network: try the next way */
    }
    if (src.startsWith('blob:')) break;
  }
  if (/^https:/.test(src)) {
    try {
      const r = (await browser.runtime.sendMessage({ type: 'ferry:fetch-bytes', url: src })) as { b64: string; type: string } | null;
      if (r?.b64 && !signInPage(r.type)) return { bytes: base64ToBytes(r.b64), type: r.type };
    } catch {
      /* no permission for that host */
    }
  }
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d')!.drawImage(img, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
    if (!blob || blob.size > FILE_LIMIT) return null;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'image/png' };
  } catch {
    return null;
  }
}

/**
 * A file card with no link: press its download button while the page hook
 * (hook.content.ts, page world) is armed to catch the download and hand the
 * bytes back instead of saving a file. Gives up after a few seconds.
 */
function readFileCard(button: HTMLElement): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (!document.documentElement.hasAttribute('data-ferry-hook')) return Promise.resolve(null);
  const token = Math.random().toString(36).slice(2);
  return new Promise((done) => {
    const finish = (v: { bytes: Uint8Array; type: string } | null) => {
      window.removeEventListener('message', onMsg);
      clearTimeout(timer);
      window.postMessage({ ferryHook: 'disarm', token }, '*');
      done(v);
    };
    const onMsg = (e: MessageEvent) => {
      const d = e.data;
      if (e.source !== window || !d || d.token !== token) return;
      if (d.ferryHook === 'armed') {
        button.click(); // the hook is listening now: press download
        return;
      }
      if (d.ferryHook === 'file' && d.buf instanceof ArrayBuffer && d.buf.byteLength > 0 && d.buf.byteLength <= FILE_LIMIT) finish({ bytes: new Uint8Array(d.buf), type: d.type ?? '' });
      else if (d.ferryHook === 'fail' && typeof d.href === 'string') {
        // The page could not read it (another domain): try the extension, which may hold permission for that host.
        void readUrl(d.href).then(finish, () => finish(null));
      } else if (d.ferryHook === 'fail' || d.ferryHook === 'file') finish(null);
    };
    const timer = setTimeout(() => finish(null), 12_000);
    window.addEventListener('message', onMsg);
    window.postMessage({ ferryHook: 'arm', token }, '*');
  });
}

/**
 * Attachments arrive as references. Fetch each file the page lets us read so
 * it travels inside the archive; whatever cannot be read stays a reference and
 * the receipt reports it as not carried.
 */
async function attachFiles(conv: Conversation, adapter: Adapter) {
  const files: Record<string, string> = { ...(conv.files ?? {}) };
  let total = Object.values(files).reduce((n, b) => n + Math.floor((b.length * 3) / 4), 0);
  let n = Object.keys(files).length;
  for (const m of conv.messages) {
    for (const a of m.attachments) {
      if (a.archivePath) continue;
      let got: { bytes: Uint8Array; type: string } | null = null;
      try {
        let card = chipButtons.get(a.id);
        if (card && !card.isConnected) {
          // A virtualized list may have unmounted the card since the read: look for it again.
          pageAttachments(document.body);
          card = chipButtons.get(a.id);
        }
        if (card && !card.isConnected) card = undefined;
        let url = a.url ?? (/^(https?:|blob:)/.test(a.id) ? a.id : undefined);
        if (!url && !card && adapter.resolveAttachmentUrl) url = (await adapter.resolveAttachmentUrl(a, fetch.bind(window))) ?? undefined;
        got = card ? await readFileCard(card) : url ? await readUrl(url, a.filename) : null;
      } catch {
        got = null;
      }
      if (!got || total + got.bytes.length > FILES_TOTAL_LIMIT) continue;
      total += got.bytes.length;
      n += 1;
      const type = got.type.split(';')[0];
      const known = a.filename.includes('.') && !/^(image|video)\/\*$/.test(a.mimeType);
      const ext = known ? a.filename.split('.').pop()! : EXT[type] ?? a.filename.split('.').pop() ?? 'bin';
      const stem = a.filename.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) || `file-${n}`;
      a.filename = `${stem}.${ext}`;
      a.mimeType = type && type !== 'application/octet-stream' ? type : mimeOf(a.filename);
      a.byteSize = got.bytes.length;
      a.archivePath = `attachments/${String(n).padStart(3, '0')}-${a.filename}`;
      a.checksumSha256 = await hashBytes(got.bytes);
      files[a.archivePath] = bytesToBase64(got.bytes);
    }
  }
  if (Object.keys(files).length) conv.files = files;
  refreshAttachmentCounts(conv);
}

async function takeAwayInner(): Promise<CaptureReply> {
  const url = location.href;
  const adapter = adapters.find((a) => a.matches(url));
  if (!adapter) return { ok: false, error: { code: 'UNSUPPORTED_PLATFORM' } };
  try {
    lastCaptureWarnings = [];
    chipButtons.clear();
    const conv = await adapter.extract({ url, fetchFn: fetch.bind(window), domScrape } as never);
    conv.manifest.exportedAt = new Date().toISOString();
    if (!conv.manifest.title) conv.manifest.title = cleanTitle(document.title);
    await attachFiles(conv, adapter);
    if (conv.messages.length === 0) {
      // Never store or hand over an empty archive: a 0-message capture means the read failed.
      return { ok: false, error: { code: 'EMPTY_CONVERSATION' } };
    }
    // The background moves this into IndexedDB (the extension's own storage, not this page's) and deletes the stage.
    const stageKey = `ferryStage:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    try {
      await browser.storage.local.set({ [stageKey]: conv });
    } catch (e) {
      return { ok: false, error: toFerryError(e, 'STORAGE_FULL') };
    }
    // chatgpt/claude use the platform's internal API; grok/deepseek/kimi try it first with DOM fallback;
    // doubao/yuanbao are DOM-scrape only and cannot see branches or tool calls; gemini reads its
    // history RPC first (falls back to the page) and does not capture tool calls / thoughts.
    const apiCapable = API_CAPABLE.includes(adapter.id);
    const geminiApi = adapter.id === 'gemini' && gemini.lastExtractMethod === 'api';
    const report = buildPreservationReport(conv, { branchCapable: apiCapable || geminiApi, toolCallsCapable: apiCapable });
    const all = conv.messages.flatMap((m) => m.attachments);
    return {
      ok: true,
      stageKey,
      platform: adapter.id,
      title: conv.manifest.title,
      messageCount: conv.messages.length,
      attachmentCount: all.length,
      attachmentsRead: all.filter((a) => a.archivePath).length,
      branchCount: conv.branches.length,
      approxTokens: conversationTokens(conv),
      archiveBytes: createZip(buildArchiveEntries({ ...conv, raw: undefined })).length,
      partial: lastCaptureWarnings.length > 0,
      warnings: lastCaptureWarnings.length ? lastCaptureWarnings : undefined,
      receipt: { fields: report.fields, totals: report.totals, messages: report.messages },
    };
  } catch (e) {
    return { ok: false, error: toFerryError(e, 'CAPTURE_FAILED') };
  }
}

// ---------- delivering a job on the target page ----------

type OverlayInfo = { from: string; to: string; title: string | null; count: number };

function deliverSteps(info: OverlayInfo, lang: Lang, place: 'active' | 'done' | 'fail') {
  return [
    { label: S.stepRead[lang], state: 'done' as const, right: info.count ? `${info.count}` : undefined },
    { label: S.stepPack[lang], state: 'done' as const },
    { label: S.stepPlace[lang](pName(info.to, lang)), state: place },
    { label: S.stepSend[lang], state: place === 'done' ? ('active' as const) : ('wait' as const) },
  ];
}

async function showDeliverFail(info: OverlayInfo | undefined, code: string) {
  if (!info) return { ok: true };
  const lang = await getLang();
  if (code === 'TRANSFER_CANCELLED_PARTIAL') {
    const foot = lang === 'zh' ? '已取消，没有继续上传或填入。取消前已放进这个页面的附件或文字还在，Ferry 无法替你撤回，不需要的话请手动移除。' : 'Cancelled: nothing more was uploaded or typed. Files or text already placed on this page before you cancelled are still here; Ferry cannot take them back, so remove them if you do not want them.';
    showOverlay({ tone: 'err', title: lang === 'zh' ? '迁移已取消' : 'Transfer cancelled', sub: info.title ?? undefined, from: pIcon(info.from), to: pIcon(info.to), steps: deliverSteps(info, lang, 'fail'), foot }, lang);
    return { ok: true };
  }
  const t = errorText({ code: code as never }, lang);
  showOverlay({ tone: 'err', title: code === 'TRANSFER_CANCELLED' ? (lang === 'zh' ? '迁移已取消' : 'Transfer cancelled') : S.ovFailed[lang](pName(info.to, lang)), sub: info.title ?? undefined, from: pIcon(info.from), to: pIcon(info.to),
    steps: deliverSteps(info, lang, 'fail'), foot: `${t.title}. ${t.fix}` }, lang);
  return { ok: true };
}

const COMPOSER = 'div[contenteditable="true"], textarea:not([readonly]):not([disabled])';
function findComposer(): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>(COMPOSER)).filter((el) => el.offsetParent !== null || el === document.activeElement);
  // The chat box is usually the largest visible editable near the bottom of the page.
  return all.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0] ?? null;
}

const SIGN_IN = /^(log ?in|sign ?in|登录|登入|注册|登录\/注册|sign up)$/i;
function looksSignedOut(): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>('button, a')).some((b) => b.offsetParent !== null && SIGN_IN.test((b.innerText ?? '').trim()));
}

/** The first-upload question on the in-page card; resolves on OK / Cancel / close, or false when the job is aborted. */
function askOnPage(info: OverlayInfo | undefined, lang: Lang, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    answerAsk(false);
    askResolve = resolve;
    signal.addEventListener('abort', () => answerAsk(false), { once: true });
    const route = info ? { sub: info.title ?? undefined, from: pIcon(info.from), to: pIcon(info.to) } : {};
    const steps = info ? deliverSteps(info, lang, 'active').map((st, i) => (i === 2 ? { ...st, state: 'wait' as const } : st)) : [];
    showOverlay({ tone: 'busy', title: S.ovConfirmTitle[lang], ...route, steps, ask: { body: S.uploadNotice[lang], ok: t(lang, 'noticeOk'), cancel: t(lang, 'cancel') }, foot: S.ovConfirmWaiting[lang] }, lang);
  });
}

/** Jobs this page is already working on, so a retry message racing the first never uploads twice. */
const delivering = new Set<string>();
/** One abort controller per job this page works on; ferry:abort (Cancel in the popup) fires it. */
const controllers = new Map<string, AbortController>();

async function deliverJob(jobId: string, info?: OverlayInfo): Promise<DeliverReply> {
  if (delivering.has(jobId)) return { status: 'busy' };
  const here = adapters.find((a) => a.matches(location.href))?.id ?? '';
  if (document.readyState !== 'complete') return { status: 'not-ready', reason: 'loading' };
  if (!findComposer()) return { status: 'not-ready', reason: looksSignedOut() ? 'signed-out' : 'composer' };
  delivering.add(jobId);
  const lang = await getLang();
  const base = info ? { sub: info.title ?? undefined, from: pIcon(info.from), to: pIcon(info.to) } : null;
  const ctl = new AbortController();
  controllers.set(jobId, ctl);
  try {
    // First-upload confirmation (lib/upload-gate), before the job is claimed and before anything is placed.
    // Every entry point (popup, shortcut, right-click menu, in-page buttons, app pages, retries) delivers here.
    const allowed = await uploadGate(browser.storage.local as never, () => askOnPage(info, lang, ctl.signal), ctl.signal);
    if (!allowed) {
      try { await browser.runtime.sendMessage({ type: 'ferry:cancel', jobId }); } catch { /* background gone; the job times out */ }
      if (info && base) showOverlay({ tone: 'err', title: lang === 'zh' ? '迁移已取消' : 'Transfer cancelled', ...base, steps: deliverSteps(info, lang, 'fail'), foot: S.ovDeclined[lang] }, lang, 8000);
      return { status: 'refused', code: 'TRANSFER_CANCELLED' };
    }
    const claim = (await browser.runtime.sendMessage({ type: 'ferry:claim', jobId, platform: here })) as { ok: true; snapshot: JobSnapshot } | { ok: false; code: string };
    if (!claim?.ok) {
      const code = (claim as { code?: string })?.code ?? 'UNKNOWN';
      if (info && code !== 'ALREADY_DELIVERED') await showDeliverFail(info, code);
      return { status: 'refused', code };
    }
    if (info && base) showOverlay({ tone: 'busy', title: S.ovFerrying[lang](pName(info.to, lang)), ...base, steps: deliverSteps(info, lang, 'active'), foot: S.ovNeverSends[lang] }, lang);
    const snap = claim.snapshot;
    const alive = async () => {
      try { return ((await browser.runtime.sendMessage({ type: 'ferry:alive', jobId })) as { alive?: boolean })?.alive !== false; } catch { return true; }
    };
    const report: TransferReport = await deliver(snap.conv, pageHooks(snap.preface), { lang, includeRaw: snap.includeRaw, partial: snap.partial, sourceTotals: snap.sourceTotals, signal: ctl.signal, alive });
    if (ctl.signal.aborted) throw new TransferCancelled({ filesSubmitted: [], textPlaced: report.target.promptPlaced });
    report.target.platform = here;
    await browser.runtime.sendMessage({ type: 'ferry:report', jobId, report });
    if (info && base) {
      const outcome = reportOutcome(report);
      // 'done' only when nothing is pending or lost; a pending upload is never shown as arrived.
      const tone = outcome === 'done' ? 'ok' : outcome === 'pending' || outcome === 'partial' ? 'warn' : 'err';
      const title = outcome === 'failed' ? S.ovFailed[lang](pName(info.to, lang)) : outcome === 'partial' ? S.ovPartial[lang](pName(info.to, lang)) : outcome === 'pending' ? S.ovPending[lang](pName(info.to, lang)) : S.ovDone[lang](pName(info.to, lang));
      showOverlay({ tone, title, ...base, steps: deliverSteps(info, lang, outcome === 'failed' ? 'fail' : 'done'), foot: deliveryLine(reportCounts(report), report, lang) }, lang, outcome === 'done' ? 15000 : 0);
    }
    return { status: 'done', report };
  } catch (e) {
    if (e instanceof TransferCancelled) {
      // Say plainly what already happened: files the page took stay there; Ferry cannot take them back.
      const p = e.progress;
      const detail = p.filesSubmitted.length ? `files already attached here: ${p.filesSubmitted.length}` : p.textPlaced ? 'text already placed' : 'nothing placed';
      try { await browser.runtime.sendMessage({ type: 'ferry:report', jobId, error: { code: 'TRANSFER_CANCELLED', detail } }); } catch { /* already cancelled */ }
      if (info) await showDeliverFail(info, p.filesSubmitted.length || p.textPlaced ? 'TRANSFER_CANCELLED_PARTIAL' : 'TRANSFER_CANCELLED');
      return { status: 'error', error: { code: 'TRANSFER_CANCELLED', detail } };
    }
    const error = toFerryError(e);
    try { await browser.runtime.sendMessage({ type: 'ferry:report', jobId, error }); } catch { /* background gone; the job times out */ }
    if (info) await showDeliverFail(info, error.code);
    return { status: 'error', error };
  } finally {
    delivering.delete(jobId);
    controllers.delete(jobId);
  }
}

/** Whether a file input's accept list takes this file (an empty list takes anything). */
function acceptsFile(accept: string, name: string, type: string): boolean {
  const list = accept.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return true;
  const ext = name.includes('.') ? `.${name.split('.').pop()!.toLowerCase()}` : '';
  const t = type.toLowerCase();
  return list.some((a) => a === ext || a === t || a === '*/*' || (a.endsWith('/*') && t.startsWith(a.slice(0, -1))));
}

const UPLOAD_FAILED = /upload failed|failed to upload|couldn'?t upload|unable to upload|上传失败|无法上传|上传出错/i;
const UPLOAD_FORMAT = /unsupported file|file type (is )?not supported|not a supported|不支持(该|此)?(文件)?(格式|类型)|格式不支持|无法识别的文件/i;
const UPLOAD_SIZE = /too large|exceeds? (the )?(maximum|limit|size)|file size limit|文件过大|超过(大小|.*限制)|超出大小/i;
const UPLOAD_LOGIN = /log ?in to upload|sign ?in to upload|登录后(才能|即可)?上传|请先登录/i;
const BUSY_SEL = '[role="progressbar"], [aria-busy="true"], progress, .spinner, [class*="spinner" i], [class*="loading" i], [class*="uploading" i]';

/** The hooks @ferry/transfer's deliver() uses on this page. */
function pageHooks(preface?: string): DeliveryHooks {
  const listInputs = () =>
    Array.from(document.querySelectorAll<HTMLInputElement>('input[type="file"]')).map((i): FileInputLike & { el: HTMLInputElement } => ({ el: i, disabled: i.disabled, visible: i.offsetParent !== null, accept: i.accept }));
  return {
    inputs: () => listInputs(),
    async upload(file, extras) {
      const ext = file.name.slice(file.name.lastIndexOf('.'));
      const input = pickFileInput(listInputs(), ext)?.el;
      if (!input) return { outcome: 'no-input' as UploadOutcome, extras: [] };
      if (input.accept && !acceptsFile(input.accept, file.name, file.type)) return { outcome: 'format-rejected' as UploadOutcome, extras: [] };
      const dt = new DataTransfer();
      dt.items.add(new File([file.bytes.buffer as ArrayBuffer], file.name, { type: file.type }));
      const sent: string[] = [];
      if (input.multiple) {
        for (const x of extras) {
          if (!acceptsFile(input.accept, x.name, x.type)) continue;
          dt.items.add(new File([x.bytes.buffer as ArrayBuffer], x.name, { type: x.type }));
          sent.push(x.key);
        }
      }
      try {
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      } catch {
        return { outcome: 'rejected' as UploadOutcome, extras: [] };
      }
      return { outcome: 'submitted' as UploadOutcome, extras: sent };
    },
    verify: (filename) => watchUpload(filename),
    place: (text) => placeText(preface ? `${preface}\n\n${text}` : text),
  };
}

/**
 * Watch the page after a file was handed over. A failure message near the
 * file's chip is a rejection (by kind: type, size, sign-in, other); the chip
 * showing with no progress indicator for a moment counts as accepted by the
 * page. Still spinning when time is up is "pending"; no chip found at all is
 * "unknown". None of these means the target model has read the file.
 */
async function watchUpload(filename: string, timeoutMs = 12_000): Promise<VerifyOutcome> {
  const stem = filename.slice(0, Math.min(14, filename.length));
  const chipFor = (): HTMLElement | null => {
    const leaves = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter((el) => el.children.length === 0 && (el.textContent ?? '').includes(stem) && !el.closest('ferry-overlay'));
    return leaves[0] ?? null;
  };
  const classify = (txt: string): VerifyOutcome | null => {
    if (UPLOAD_LOGIN.test(txt)) return 'not-logged-in';
    if (UPLOAD_FORMAT.test(txt)) return 'format-rejected';
    if (UPLOAD_SIZE.test(txt)) return 'too-large';
    if (UPLOAD_FAILED.test(txt)) return 'rejected';
    return null;
  };
  const start = Date.now();
  let calmSince = 0;
  let seen = false;
  while (Date.now() - start < timeoutMs) {
    const chip = chipFor();
    // Toasts and banners anywhere on the page.
    const toasts = Array.from(document.querySelectorAll<HTMLElement>('[role="alert"], [role="status"], [class*="toast" i], [class*="error" i]')).map((t) => t.innerText ?? '').join('\n');
    const fromToast = classify(toasts);
    if (fromToast && (toasts.includes(stem) || fromToast !== 'rejected' || seen)) return fromToast;
    if (chip) {
      seen = true;
      let box: HTMLElement | null = chip;
      let busy = false;
      for (let i = 0; i < 5 && box; i++, box = box.parentElement) {
        const c = classify(box.innerText ?? '');
        if (c) return c;
        if (box.querySelector(BUSY_SEL)) busy = true;
      }
      if (!busy) {
        calmSince ||= Date.now();
        if (Date.now() - calmSince > 1500) return 'accepted';
      } else calmSince = 0;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return seen ? 'pending' : 'unknown';
}

/**
 * Put text in the chat box without pressing send, and without wiping a
 * draft that is already there: the text goes after it. The DeepSeek
 * native-setter + React event trick and the Gemini Quill event chain are
 * informed by Vineetpandey0/Context-Sync (MIT license,
 * https://github.com/Vineetpandey0/Context-Sync) - thank you.
 */
async function placeText(text: string): Promise<{ placed: boolean; draftKept?: boolean }> {
  const el = findComposer();
  if (!el) return { placed: false };
  el.focus();
  if (el instanceof HTMLTextAreaElement) {
    const draft = el.value.trim();
    const next = draft ? `${el.value.replace(/\s+$/, '')}\n\n${text}` : text;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    if (setter) setter.call(el, next); else el.value = next;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { placed: el.value === next, draftKept: Boolean(draft) };
  }
  const draft = (el.innerText ?? '').trim();
  // Caret to the end, so a draft stays above what Ferry adds.
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  sel?.removeAllRanges();
  sel?.addRange(range);
  const payload = draft ? `\n\n${text}` : text;
  let ok = document.execCommand('insertText', false, payload);
  if (!ok && location.hostname.includes('gemini.google.com')) {
    el.insertAdjacentHTML('beforeend', payload.split('\n').map((l) => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;') || '<br>'}</p>`).join(''));
    ok = true;
  }
  if (location.hostname.includes('gemini.google.com')) for (const type of ['input', 'keyup', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }));
  const after = (el.innerText ?? '').replace(/\s+/g, ' ');
  const probe = text.slice(0, 40).replace(/\s+/g, ' ');
  return { placed: ok && after.includes(probe.trim()), draftKept: Boolean(draft) };
}


/** Per-message buttons (Settings → "Ferry buttons on the page"); top frame only, supported chat pages only. */
async function startMessageButtons() {
  if (window.top !== window) return;
  const p = platformByUrl(location.href);
  if (!p) return;
  const settings = await readSettings(browser.storage.local as never);
  if (!settings.messageButtons) return;
  const zh = resolvedLang(settings, browser.i18n?.getUILanguage?.()) === 'zh';
  mountMessageButtons(p.id, {
    button: 'Ferry',
    from: zh ? '从这里开始迁移' : 'Transfer from here',
    only: zh ? '仅迁移此条消息' : 'Transfer only this message',
    add: zh ? '添加到选择列表' : 'Add to selection',
    added: (n) => (zh ? `从选择列表移除（已选 ${n}）` : `Remove from selection (${n} picked)`),
    go: (n) => (zh ? `迁移已选的 ${n} 条` : `Transfer the ${n} picked`),
    project: zh ? '添加到项目' : 'Add to a project',
  }, (action, index, picked) => {
    void browser.runtime.sendMessage({ type: 'ferry:msg-action', action, index, picked }).catch(() => undefined);
  });
}
