import { browser } from 'wxt/browser';
import { continueRetry, type ContinueResult } from '../lib/open-continue';
import { PLATFORMS, MATCH_PATTERNS, DEFAULT_TARGET, platformById, platformByUrl } from '../lib/platforms';
import { markFerried } from '../lib/history';
import { S, langFrom, type Lang } from '../lib/strings';

// Ferry runs entirely in the browser. No backend, no telemetry.
// The popup closes as soon as a new tab takes focus, so "Open and continue"
// is carried out here: open the target, wait for it to load, then ask its
// content script to continue (it shows a progress card on the page). The
// outcome is also kept for the popup to show next time.
// The keyboard shortcut and the right-click menu run the whole
// take-and-go here too, since no popup is open for them.

interface Ferry {
  from: string;
  to: string;
  title?: string | null;
  count?: number;
  /** The capture's conversation id, to note where it went. */
  id?: string;
}

/** A generated file served from another domain (host permission): the bytes as base64, or null. */
async function fetchBytes(url: string): Promise<{ b64: string; type: string } | null> {
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.length || buf.length > 20 * 1024 * 1024) return null;
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { b64: btoa(bin), type: res.headers.get('content-type') ?? '' };
  } catch {
    return null;
  }
}

async function getLang(): Promise<Lang> {
  const { ferryLang } = await browser.storage.local.get('ferryLang');
  return langFrom(browser.i18n?.getUILanguage?.(), ferryLang);
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((msg: any) => {
    if (msg?.type === 'ferry:open-and-continue' && typeof msg.platform === 'string') {
      void openAndContinue(msg.ferry as Ferry);
      return Promise.resolve({ ok: true });
    }
    if (msg?.type === 'ferry:fetch-bytes' && typeof msg.url === 'string' && /^https:\/\/([^/]*(googleusercontent\.com|usercontent\.google\.com)|lh3\.google\.com)\//.test(msg.url)) {
      return fetchBytes(msg.url);
    }
    return undefined;
  });

  browser.runtime.onInstalled.addListener(() => void buildMenus());
  browser.runtime.onStartup?.addListener(() => void buildMenus());
  browser.storage.onChanged.addListener((changes) => {
    if ('ferryLang' in changes) void buildMenus();
  });

  browser.contextMenus?.onClicked.addListener((info, tab) => {
    const id = String(info.menuItemId);
    if (!id.startsWith('ferry-go:') || tab?.id === undefined) return;
    void takeAndGo(tab.id, tab.url ?? '', id.slice('ferry-go:'.length));
  });

  browser.commands?.onCommand.addListener(async (command) => {
    if (command !== 'ferry-go') return;
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined || !platformByUrl(tab.url)) return;
    const { ferryTarget } = await browser.storage.local.get('ferryTarget');
    const to = typeof ferryTarget === 'string' && platformById(ferryTarget) ? ferryTarget : DEFAULT_TARGET;
    await takeAndGo(tab.id, tab.url ?? '', to);
  });
});

/** Right-click on any supported chat page: "Ferry: take this chat to…" with one entry per platform. */
async function buildMenus() {
  if (!browser.contextMenus) return;
  const lang = await getLang();
  await browser.contextMenus.removeAll();
  browser.contextMenus.create({ id: 'ferry-go', title: S.menuParent[lang], contexts: ['page', 'selection'], documentUrlPatterns: MATCH_PATTERNS });
  for (const p of PLATFORMS) {
    browser.contextMenus.create({ id: `ferry-go:${p.id}`, parentId: 'ferry-go', title: p.name[lang], contexts: ['page', 'selection'], documentUrlPatterns: MATCH_PATTERNS });
  }
}

/** Shortcut / menu path: take the chat in this tab (the page shows progress), then open the target. */
async function takeAndGo(tabId: number, url: string, to: string) {
  const from = platformByUrl(url)?.id ?? '';
  let r: any;
  try {
    r = await browser.tabs.sendMessage(tabId, { type: 'ferry:take-away', announce: { to } });
  } catch {
    return; // no content script on this page
  }
  if (!r?.ok) return; // the page already shows why
  await browser.storage.local.set({ ferryTarget: to });
  await openAndContinue({ from, to, title: r.manifest?.title ?? null, count: r.manifest?.messageCount, id: r.manifest?.conversationId });
}

async function openAndContinue(f: Ferry) {
  const p = platformById(f.to);
  if (!p) return;
  const tab = await browser.tabs.create({ url: p.newChatUrl, active: true });
  const tabId = tab.id;
  if (tabId === undefined) return;
  const overlay = { from: f.from, to: f.to, title: f.title ?? null, count: f.count };
  await waitForComplete(tabId);
  const result: ContinueResult = await continueRetry({
    send: () => browser.tabs.sendMessage(tabId, { type: 'ferry:continue', overlay }),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  });
  const nothingPlaced = !result.ok && !result.archiveUploaded && !result.promptPlaced && !result.uploadFailed && !result.fatal;
  if (nothingPlaced) {
    const lang = await getLang();
    try {
      await browser.tabs.sendMessage(tabId, { type: 'ferry:overlay-fail', overlay, error: result.error === 'target page did not respond' ? S.targetNoResponse[lang] : result.error });
    } catch { /* page never answered; the popup shows it next time */ }
  }
  const { ferryConversation } = await browser.storage.local.get('ferryConversation');
  const id = f.id ?? (ferryConversation as any)?.manifest?.conversationId;
  if (id && (result.ok || result.promptPlaced)) await markFerried(browser.storage.local as never, id, f.to);
  await browser.storage.local.set({ ferryLastContinue: { at: Date.now(), platform: f.to, result } });
}

function waitForComplete(tabId: number, timeoutMs = 30_000): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      browser.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve();
    };
    const listener = (id: number, info: { status?: string }) => {
      if (id === tabId && info.status === 'complete') done();
    };
    const timer = setTimeout(done, timeoutMs);
    browser.tabs.onUpdated.addListener(listener);
    browser.tabs.get(tabId).then((t) => { if (t.status === 'complete') done(); }).catch(() => {});
  });
}
