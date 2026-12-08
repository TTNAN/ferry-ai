import { defineContentScript } from 'wxt/sandbox';
import { browser } from 'wxt/browser';
import { buildPreservationReport, injectArchive, pickFileInput, type Conversation, type DomSelectors, type FileInputLike, type SimpleMessageInput, chooseUploadPlan, buildHandoffPrompt, buildTranscript, createZip, buildArchiveEntries, collectFullHistory, captureWarnings } from '@ferry/core';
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
import { continueOutcome } from '../lib/strings';

async function getLang(): Promise<Lang> {
  const { ferryLang } = await browser.storage.local.get('ferryLang');
  return langFrom(browser.i18n?.getUILanguage?.(), ferryLang);
}

interface Adapter {
  id: string;
  matches: (url: string) => boolean;
  extract: (ctx: never) => Promise<Conversation>;
  domSelectors?: DomSelectors;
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

/** Image/video elements inside a message row that look like content (not avatars/icons), as attachment references. */
function mediaAttachments(el: Element): { id: string; filename: string; mimeType: string; byteSize: null }[] {
  const out: { id: string; filename: string; mimeType: string; byteSize: null }[] = [];
  const push = (src: string, alt: string, i: number, kind: 'image' | 'video') => {
    const base = src.split('?')[0].split('/').pop() ?? '';
    const filename = alt ? `${alt}.${kind === 'image' ? 'png' : 'mp4'}` : /\.(png|jpe?g|webp|gif|mp4|webm|mov)$/i.test(base) ? base : `${kind}-${i + 1}.${kind === 'image' ? 'png' : 'mp4'}`;
    out.push({ id: src, filename, mimeType: `${kind}/*`, byteSize: null });
  };
  Array.from(el.querySelectorAll('img')).forEach((img, i) => {
    const src = img.currentSrc || img.src || '';
    if (!src || src.startsWith('data:')) return;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w > 0 && h > 0 && w < 48 && h < 48) return; // avatars/icons
    if (/avatar|emoji|icon/i.test(src) || /avatar|emoji|icon/i.test(img.className)) return;
    push(src, (img.getAttribute('alt') ?? '').trim(), i, 'image');
  });
  Array.from(el.querySelectorAll('video')).forEach((v, i) => {
    const src = v.currentSrc || v.src || v.querySelector('source')?.src || '';
    if (!src || src.startsWith('data:') || src.startsWith('blob:')) return;
    push(src, '', i, 'video');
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
  const snapshot = (): SimpleMessageInput[] =>
    Array.from(document.querySelectorAll(`${selectors.user}, ${selectors.assistant}`))
      .map((el) => ({
        role: (el.matches(selectors.user) ? 'user' : 'assistant') as 'user' | 'assistant',
        content: (el.textContent ?? '').trim(),
        attachments: mediaAttachments(el),
      }))
      .filter((m) => m.content.length > 0 || m.attachments.length > 0);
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

async function takeAwayInner() {
  const url = location.href;
  const adapter = adapters.find((a) => a.matches(url));
  if (!adapter) return { ok: false, error: 'unsupported site' };
  try {
    lastCaptureWarnings = [];
    const conv = await adapter.extract({ url, fetchFn: fetch.bind(window), domScrape } as never);
    conv.manifest.exportedAt = new Date().toISOString();
    if (!conv.manifest.title) conv.manifest.title = cleanTitle(document.title);
    if (conv.messages.length === 0) {
      // Never store or hand over an empty archive: a 0-message capture means the read failed.
      return { ok: false, error: S.zeroCaptured[await getLang()] };
    }
    const approxTokens = conversationTokens(conv);
    // Current conversation plus a short history, so a new capture no longer discards the last one.
    await saveCapture(browser.storage.local as never, conv, undefined, approxTokens);
    // chatgpt/claude use the platform's internal API; grok/deepseek/kimi try it first with DOM fallback;
    // doubao/yuanbao/gemini are DOM-scrape only and cannot see branches or tool calls.
    const apiCapable = API_CAPABLE.includes(adapter.id);
    const report = buildPreservationReport(conv, { branchCapable: apiCapable, toolCallsCapable: apiCapable });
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

/** Continue, with the progress card when "Open and continue" asked for it. */
async function continueHere(info?: OverlayInfo) {
  const lang = await getLang();
  const base = info ? { sub: info.title ?? undefined, from: pIcon(info.from), to: pIcon(info.to) } : null;
  if (info && base) showOverlay({ tone: 'busy', title: S.ovFerrying[lang](pName(info.to, lang)), ...base, steps: continueSteps(info, lang, 'active'), foot: S.ovNeverSends[lang] }, lang);
  const r: any = await continueInner();
  if (info && base) {
    const placed = r.ok || r.archiveUploaded || r.promptPlaced;
    if (placed && !r.uploadFailed && r.ok) {
      showOverlay({ tone: 'ok', title: S.ovDone[lang](pName(info.to, lang)), ...base, steps: continueSteps(info, lang, 'done'), foot: continueOutcome(r, lang) }, lang, 15000);
    } else if (r.fatal || r.uploadFailed || placed) {
      showOverlay({ tone: r.uploadFailed && r.promptPlaced ? 'ok' : 'err', title: r.uploadFailed && r.promptPlaced ? S.ovDone[lang](pName(info.to, lang)) : S.ovFailed[lang](pName(info.to, lang)), ...base,
        steps: continueSteps(info, lang, r.promptPlaced ? 'done' : 'fail'), foot: continueOutcome(r, lang) }, lang);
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
        uploadArchive: async (filename, bytes) => {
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
            input.files = dt.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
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
