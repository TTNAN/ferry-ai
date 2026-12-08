import { defineContentScript } from 'wxt/sandbox';
import { browser } from 'wxt/browser';
import { type AttachmentRef, buildPreservationReport, injectArchive, pickFileInput, type Conversation, type DomSelectors, type FileInputLike, type SimpleMessageInput, chooseUploadPlan, buildHandoffPrompt, buildTranscript, createZip, buildArchiveEntries, collectFullHistory, captureWarnings, bytesToBase64, refreshAttachmentCounts, hashBytes } from '@ferry/core';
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
import { saveCapture } from '../lib/history';
import { conversationTokens, fmtSize } from '../lib/estimate';
import { overlayHtml, OVERLAY_CSS, type OverlayModel } from '../lib/overlay';
import { continueOutcome, carrySummary } from '../lib/strings';

async function getLang(): Promise<Lang> {
  const { ferryLang } = await browser.storage.local.get('ferryLang');
  return langFrom(browser.i18n?.getUILanguage?.(), ferryLang);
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
    browser.runtime.onMessage.addListener((msg: any) => {
      if (msg?.type === 'ferry:take-away') return takeAway(msg.announce);
      if (msg?.type === 'ferry:continue') return continueHere(msg.overlay);
      if (msg?.type === 'ferry:overlay-fail') return showContinueFail(msg.overlay, msg.error);
      if (msg?.type === 'ferry:export') return exportArchive(Boolean(msg.includeRaw));
      return undefined;
    });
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
interface OverlayInfo { from: string; to: string; title?: string | null; count?: number }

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
  root.querySelector<HTMLElement>('[data-act="close"]')!.onclick = hideOverlay;
  clearTimeout(overlayTimer);
  if (autoHideMs > 0) overlayTimer = setTimeout(hideOverlay, autoHideMs);
}
function hideOverlay() {
  clearTimeout(overlayTimer);
  overlayHost?.remove();
  overlayHost = null;
  overlayKey = '';
}
const pIcon = (id: string) => ({ name: platformById(id)?.name.zh ?? id, icon: browser.runtime.getURL(`/${platformById(id)?.icon ?? 'icon/48.png'}` as never) });
const pName = (id: string, lang: Lang) => platformById(id)?.name[lang] ?? id;

async function takeAway(announce?: Announce) {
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
      const ok = r as any;
      showOverlay({ tone: 'ok', title: S.ovTaken[lang](pName(announce.to, lang)), sub: ok.manifest?.title ?? undefined, ...route, steps: [
        { label: S.stepRead[lang], state: 'done', right: `${ok.manifest.messageCount}` },
        { label: S.stepPack[lang], state: 'done', right: fmtSize(ok.archiveBytes) },
        { label: S.stepPlace[lang](pName(announce.to, lang)), state: 'active' },
      ] }, lang, 5000);
    } else {
      showOverlay({ tone: 'err', title: S.ovTakeFailed[lang], ...route, steps: [{ label: S.stepRead[lang], state: 'fail' }], foot: (r as any).error }, lang, 15000);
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

async function takeAwayInner() {
  const url = location.href;
  const adapter = adapters.find((a) => a.matches(url));
  if (!adapter) return { ok: false, error: 'unsupported site' };
  try {
    lastCaptureWarnings = [];
    chipButtons.clear();
    const conv = await adapter.extract({ url, fetchFn: fetch.bind(window), domScrape } as never);
    conv.manifest.exportedAt = new Date().toISOString();
    if (!conv.manifest.title) conv.manifest.title = cleanTitle(document.title);
    await attachFiles(conv, adapter);
    if (conv.messages.length === 0) {
      // Never store or hand over an empty archive: a 0-message capture means the read failed.
      return { ok: false, error: S.zeroCaptured[await getLang()] };
    }
    const approxTokens = conversationTokens(conv);
    // Current conversation plus a short history, so a new capture no longer discards the last one.
    await saveCapture(browser.storage.local as never, conv, undefined, approxTokens);
    await browser.storage.local.set({ ferryCaptureNote: { id: conv.manifest.conversationId, partial: lastCaptureWarnings.length > 0 } });
    // chatgpt/claude use the platform's internal API; grok/deepseek/kimi try it first with DOM fallback;
    // doubao/yuanbao are DOM-scrape only and cannot see branches or tool calls; gemini reads its
    // history RPC first (falls back to the page) and does not capture tool calls / thoughts.
    const apiCapable = API_CAPABLE.includes(adapter.id);
    // Gemini read through its history RPC sees the one branch Gemini keeps (Redo replaces the answer).
    const geminiApi = adapter.id === 'gemini' && gemini.lastExtractMethod === 'api';
    const report = buildPreservationReport(conv, { branchCapable: apiCapable || geminiApi, toolCallsCapable: apiCapable });
    return { ok: true, manifest: conv.manifest, branchCount: conv.branches.length, platform: adapter.id, approxTokens, rawIncluded: conv.raw !== undefined, archiveBytes: createZip(buildArchiveEntries(conv)).length, warnings: lastCaptureWarnings.length ? lastCaptureWarnings : undefined, report: { fields: report.fields, totals: report.totals, messages: report.messages } };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

function continueSteps(info: OverlayInfo, lang: Lang, place: 'active' | 'done' | 'fail') {
  return [
    { label: S.stepRead[lang], state: 'done' as const, right: info.count ? `${info.count}` : undefined },
    { label: S.stepPack[lang], state: 'done' as const },
    { label: S.stepPlace[lang](pName(info.to, lang)), state: place },
    { label: S.stepSend[lang], state: place === 'done' ? ('active' as const) : ('wait' as const) },
  ];
}

async function showContinueFail(info: OverlayInfo | undefined, error: string | undefined) {
  if (!info) return { ok: true };
  const lang = await getLang();
  showOverlay({ tone: 'err', title: S.ovFailed[lang](pName(info.to, lang)), sub: info.title ?? undefined, from: pIcon(info.from), to: pIcon(info.to),
    steps: continueSteps(info, lang, 'fail'), foot: error ?? S.targetNoResponse[lang] }, lang);
  return { ok: true };
}

/** What travelled with this continue, for the progress card. */
async function carryLine(r: any, lang: Lang): Promise<string> {
  const { ferryConversation, ferryCaptureNote } = await browser.storage.local.get(['ferryConversation', 'ferryCaptureNote']);
  const conv = ferryConversation as Conversation | undefined;
  if (!conv) return '';
  const note = ferryCaptureNote as { id?: string; partial?: boolean } | undefined;
  const partial = note?.id === conv.manifest.conversationId && Boolean(note?.partial);
  const total = conv.messages.flatMap((m) => m.attachments).length;
  return carrySummary(conv.manifest.messageCount, total, Array.isArray(r?.undeliverableAttachments) ? r.undeliverableAttachments : [], partial, lang);
}

/** Continue, with the progress card when "Open and continue" asked for it. */
async function continueHere(info?: OverlayInfo) {
  const lang = await getLang();
  const base = info ? { sub: info.title ?? undefined, from: pIcon(info.from), to: pIcon(info.to) } : null;
  if (info && base) showOverlay({ tone: 'busy', title: S.ovFerrying[lang](pName(info.to, lang)), ...base, steps: continueSteps(info, lang, 'active'), foot: S.ovNeverSends[lang] }, lang);
  const r: any = await continueInner();
  if (info && base) {
    const placed = r.ok || r.archiveUploaded || r.promptPlaced;
    if (placed && !r.uploadFailed && r.ok) {
      showOverlay({ tone: 'ok', title: S.ovDone[lang](pName(info.to, lang)), ...base, steps: continueSteps(info, lang, 'done'), foot: `${continueOutcome(r, lang)} ${await carryLine(r, lang)}`.trim() }, lang, 15000);
    } else if (r.fatal || r.uploadFailed || placed) {
      showOverlay({ tone: r.uploadFailed && r.promptPlaced ? 'ok' : 'err', title: r.uploadFailed && r.promptPlaced ? S.ovDone[lang](pName(info.to, lang)) : S.ovFailed[lang](pName(info.to, lang)), ...base,
        steps: continueSteps(info, lang, r.promptPlaced ? 'done' : 'fail'), foot: r.promptPlaced ? `${continueOutcome(r, lang)} ${await carryLine(r, lang)}`.trim() : continueOutcome(r, lang) }, lang);
    }
    // Nothing placed and not fatal: the page is still loading; the background retries and keeps the card busy.
  }
  return r;
}

/**
 * Download the archive as a file, with or without the raw layer. A blob
 * anchor keeps this inside the page: no downloads permission, nothing
 * sent anywhere.
 */
async function exportArchive(includeRaw: boolean) {
  const { ferryConversation } = await browser.storage.local.get('ferryConversation');
  if (!ferryConversation) return { ok: false, error: S.noStoredContent[await getLang()] };
  try {
    const conv = ferryConversation as Conversation;
    const effective = includeRaw ? conv : { ...conv, raw: undefined };
    const zip = createZip(buildArchiveEntries(effective));
    const filename = `${conv.manifest.conversationId}.aictx${includeRaw ? '' : '.no-raw'}.zip`;
    const url = URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer], { type: 'application/zip' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return { ok: true, filename, bytes: zip.length, rawIncluded: includeRaw && conv.raw !== undefined };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

/** Whether a file input's accept list takes this file (an empty list takes anything). */
function acceptsFile(accept: string, name: string, type: string): boolean {
  const list = accept.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return true;
  const ext = name.includes('.') ? `.${name.split('.').pop()!.toLowerCase()}` : '';
  const t = type.toLowerCase();
  return list.some((a) => a === ext || a === t || (a.endsWith('/*') && t.startsWith(a.slice(0, -1))));
}

async function continueInner() {
  const url = location.href;
  const adapter = adapters.find((a) => a.matches(url));
  if (!adapter) return { ok: false, error: 'unsupported site' };
  const { ferryConversation } = await browser.storage.local.get('ferryConversation');
  if (!ferryConversation) return { ok: false, fatal: true, error: S.noStoredContent[await getLang()] };
  const conv = ferryConversation as Conversation;
  if (!conv.messages || conv.messages.length === 0) {
    return { ok: false, fatal: true, error: S.storedEmpty[await getLang()] };
  }
  const listInputs = () =>
    Array.from(document.querySelectorAll<HTMLInputElement>('input[type="file"]')).map(
      (i): FileInputLike & { el: HTMLInputElement } => ({
        el: i,
        disabled: i.disabled,
        visible: i.offsetParent !== null,
        accept: i.accept,
      })
    );
  try {
    // Some targets reject .zip uploads: fall back to a single Markdown or
    // plain-text transcript, or paste the transcript when nothing uploads.
    const plan = chooseUploadPlan(listInputs());
    const lang = await getLang();
    if (plan.format === 'paste') {
      const text = `${buildHandoffPrompt(conv, 'inline', undefined, lang)}\n\n${buildTranscript(conv)}`;
      let placed = false;
      try {
        placed = await pasteIntoComposer(text, location.hostname);
      } catch { /* reported below */ }
      return {
        ok: placed,
        formatUsed: 'paste',
        archiveUploaded: false,
        promptPlaced: placed,
        deliveredMessages: conv.manifest.messageCount,
        undeliverableAttachments: conv.messages.flatMap((m) => m.attachments).filter((a) => !a.archivePath).map((a) => a.filename),
      };
    }
    return await injectArchive(
      conv,
      {
        uploadArchive: async (filename, bytes, extras) => {
          try {
            const ext = filename.slice(filename.lastIndexOf('.'));
            const mime = ext === '.zip' ? 'application/zip' : ext === '.txt' ? 'text/plain' : 'text/markdown';
            const file = new File([bytes.buffer as ArrayBuffer], filename, { type: mime });
            // Chat sites usually keep the real upload input hidden, so hidden
            // inputs are eligible; visibility is only a tiebreak. Inputs whose
            // accept excludes this file type (avatar/photo pickers) rank down.
            const input = pickFileInput(listInputs(), ext)?.el;
            if (!input) return false;
            const dt = new DataTransfer();
            dt.items.add(file);
            // A transcript can bring the captured files with it, when the input takes several and their types.
            const sent: string[] = [];
            if (extras?.length && input.multiple) {
              for (const x of extras.slice(0, 20)) {
                if (!acceptsFile(input.accept, x.name, x.type)) continue;
                dt.items.add(new File([x.bytes.buffer as ArrayBuffer], x.name, { type: x.type }));
                sent.push(x.name);
              }
            }
            input.files = dt.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
            return extras ? { ok: true, extras: sent } : true;
          } catch { return false; }
        },
        verifyUpload: (filename) => waitForUploadOutcome(filename),
        pastePrompt: async (text) => {
          try {
            return await pasteIntoComposer(text, location.hostname);
          } catch { return false; }
        },
      },
      plan.format,
      lang
    );
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

const UPLOAD_FAILED = /upload failed|failed to upload|couldn'?t upload|unable to upload|上传失败|无法上传|上传出错|登录后(才能|即可)?上传|请先登录/i;

/**
 * Sites accept the file input change, then upload in the background and mark
 * the attachment chip as failed when they refuse it (Kimi guests see
 * "Upload failed"). Watch the chip for a few seconds; no failure sign = accepted.
 */
async function waitForUploadOutcome(filename: string, timeoutMs = 8000): Promise<boolean> {
  const stem = filename.slice(0, Math.min(12, filename.length));
  const failedNow = (): boolean => {
    const chips = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter(
      (el) => el.children.length === 0 && (el.textContent ?? '').includes(stem)
    );
    for (const chip of chips) {
      let cur: HTMLElement | null = chip;
      for (let i = 0; i < 4 && cur; i++, cur = cur.parentElement) {
        if (UPLOAD_FAILED.test(cur.innerText ?? '')) return true;
      }
    }
    return false;
  };
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (failedNow()) return false;
    await new Promise((r) => setTimeout(r, 500));
  }
  return !failedNow();
}

/**
 * Platform-aware composer insertion. The DeepSeek native-setter + React
 * synthetic-event trick and the Gemini Quill innerHTML + triple-fired event
 * chain are informed by Vineetpandey0/Context-Sync (MIT license,
 * https://github.com/Vineetpandey0/Context-Sync) - thank you.
 * The prompt is placed for review; Ferry never auto-submits.
 */
async function pasteIntoComposer(text: string, host: string): Promise<boolean> {
  const el = document.querySelector<HTMLElement>('div[contenteditable="true"], textarea');
  if (!el) return false;
  el.focus();

  if (el instanceof HTMLTextAreaElement) {
    // React-controlled textareas (DeepSeek, Doubao): setting .value directly
    // is invisible to React. Go through the native prototype setter, then
    // dispatch an input event React's synthetic system picks up.
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    if (setter) setter.call(el, text); else el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return el.value === text;
  }

  // Contenteditable composers.
  if (host.includes('gemini.google.com')) {
    // Gemini's Quill editor: insertText, then triple-fire the event chain so
    // Angular's model updates (Quill can swallow a single input event).
    const ok = document.execCommand('insertText', false, text);
    if (!ok) {
      el.innerHTML = text.split('\n').map((l) => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join('');
    }
    for (const type of ['input', 'keyup', 'change']) {
      el.dispatchEvent(new Event(type, { bubbles: true }));
    }
    return true;
  }
  return document.execCommand('insertText', false, text);
}
