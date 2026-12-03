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

const MATCH_PATTERNS = [
  'https://chatgpt.com/*', 'https://claude.ai/*', 'https://grok.com/*',
  'https://chat.deepseek.com/*', 'https://www.deepseek.com/*',
  'https://kimi.com/*', 'https://www.kimi.com/*', 'https://kimi.moonshot.cn/*',
  'https://www.doubao.com/*', 'https://doubao.com/*',
  'https://yuanbao.tencent.com/*', 'https://gemini.google.com/*',
];

export default defineContentScript({
  matches: MATCH_PATTERNS,
  main() {
    browser.runtime.onMessage.addListener((msg: any) => {
      if (msg?.type === 'ferry:take-away') return takeAway();
      if (msg?.type === 'ferry:continue') return continueHere();
      if (msg?.type === 'ferry:export') return exportArchive(Boolean(msg.includeRaw));
      return undefined;
    });
  },
});

/** The tab title minus the site's brand suffix; null when it is only the brand. Used when the platform API gave no title. */
function pageTitle(): string | null {
  const brands = /^(kimi|gemini|google gemini|claude|chatgpt|grok|deepseek|豆包|元宝|腾讯元宝|doubao|yuanbao|new chat|新对话|新会话)$/i;
  const parts = document.title.split(/\s+[-|·–—]\s+/).map((x) => x.trim()).filter(Boolean);
  const kept = parts.filter((x) => !brands.test(x));
  const t = kept.join(' - ').trim();
  return t.length > 0 ? t : null;
}

/** Warnings from the most recent page scrape (partial-capture signs), read by takeAway after extract. */
let lastCaptureWarnings: string[] = [];

/** Nearest scrollable ancestor of the message list, or the page itself. */
function findScroller(el: Element | null): HTMLElement {
  let cur: HTMLElement | null = el?.parentElement ?? null;
  while (cur) {
    if (cur.scrollHeight > cur.clientHeight + 40) return cur;
    cur = cur.parentElement;
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement;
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
  try {
    const r = await collectFullHistory({
      snapshot,
      metrics: () => ({ top: scroller.scrollTop, height: scroller.scrollHeight, view: scroller.clientHeight }),
      scrollTo: (top) => {
        scroller.scrollTop = top;
      },
      sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
    });
    lastCaptureWarnings = captureWarnings(r.messages, r, await getLang());
    return r.messages;
  } finally {
    scroller.scrollTop = home;
  }
}

async function takeAway() {
  const url = location.href;
  const adapter = adapters.find((a) => a.matches(url));
  if (!adapter) return { ok: false, error: 'unsupported site' };
  try {
    lastCaptureWarnings = [];
    const conv = await adapter.extract({ url, fetchFn: fetch.bind(window), domScrape } as never);
    conv.manifest.exportedAt = new Date().toISOString();
    if (!conv.manifest.title) conv.manifest.title = pageTitle();
    if (conv.messages.length === 0) {
      // Never store or hand over an empty archive: a 0-message capture means the read failed.
      return { ok: false, error: S.zeroCaptured[await getLang()] };
    }
    await browser.storage.local.set({ ferryConversation: conv });
    // chatgpt/claude use the platform's internal API; grok/deepseek/kimi try it first with DOM fallback;
    // doubao/yuanbao/gemini are DOM-scrape only and cannot see branches or tool calls.
    const apiCapable = ['chatgpt', 'claude', 'grok', 'deepseek', 'kimi'].includes(adapter.id);
    const report = buildPreservationReport(conv, { branchCapable: apiCapable, toolCallsCapable: apiCapable });
    return { ok: true, manifest: conv.manifest, branchCount: conv.branches.length, platform: adapter.id, rawIncluded: conv.raw !== undefined, archiveBytes: createZip(buildArchiveEntries(conv)).length, warnings: lastCaptureWarnings.length ? lastCaptureWarnings : undefined, report: { fields: report.fields, totals: report.totals, messages: report.messages } };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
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

async function continueHere() {
  const url = location.href;
  const adapter = adapters.find((a) => a.matches(url));
  if (!adapter) return { ok: false, error: 'unsupported site' };
  const { ferryConversation } = await browser.storage.local.get('ferryConversation');
  if (!ferryConversation) return { ok: false, error: S.noStoredContent[await getLang()] };
  const conv = ferryConversation as Conversation;
  if (!conv.messages || conv.messages.length === 0) {
    return { ok: false, error: S.storedEmpty[await getLang()] };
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
