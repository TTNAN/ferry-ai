import { browser } from 'wxt/browser';
import { buildHandoffPrompt, buildTranscript, buildArchiveEntries, createZip, type Conversation } from '@ferry/core';
import { S, langFrom, continueOutcome, carrySummary } from '../../lib/strings';
import { renderPopup, POPUP_CSS, type PopupState, type NoticeKind } from '../../lib/popup-view';
import { platformById, platformByUrl, cleanTitle, DEFAULT_TARGET } from '../../lib/platforms';
import { readHistory, selectCapture, removeCapture, clearHistory, markFerried } from '../../lib/history';
import { conversationTokens, fmtSize } from '../../lib/estimate';
import { themeFrom, nextTheme } from '../../lib/theme';

const app = document.getElementById('app')!;
const kv = browser.storage.local as never;

const style = document.createElement('style');
style.textContent = POPUP_CSS;
document.head.appendChild(style);

const state: PopupState = {
  lang: 'en',
  theme: 'auto',
  version: browser.runtime.getManifest().version,
  view: 'home',
  page: null,
  current: null,
  target: DEFAULT_TARGET,
  lastTarget: null,
  busy: null,
  receipt: null,
  recent: [],
  notice: null,
  menuOpen: false,
  confirmClear: false,
  shortcut: null,
  now: Date.now(),
};

let activeTabId: number | undefined;

/** Ferrying a chat to the platform it came from makes no sense: keep the target elsewhere. */
function sourcePlatform(): string | undefined {
  return state.view === 'receipt' ? state.current?.platform ?? state.page?.platform : state.page?.platform;
}
function keepTargetAway() {
  const src = sourcePlatform();
  if (!src || state.target !== src) return;
  state.target = state.lastTarget && state.lastTarget !== src ? state.lastTarget : src === DEFAULT_TARGET ? 'chatgpt' : DEFAULT_TARGET;
}

function render() {
  state.now = Date.now();
  keepTargetAway();
  app.innerHTML = renderPopup(state);
}

function say(kind: NoticeKind, text: string) {
  state.notice = { kind, text };
  render();
}

async function loadStored(): Promise<Conversation | undefined> {
  const { ferryConversation } = await browser.storage.local.get('ferryConversation');
  const conv = ferryConversation as Conversation | undefined;
  // An archive with 0 messages is a failed capture: treat it as nothing stored.
  return conv && conv.messages && conv.messages.length > 0 ? conv : undefined;
}

async function refreshStored() {
  const conv = await loadStored();
  state.current = conv
    ? {
        id: conv.manifest.conversationId,
        title: conv.manifest.title ?? null,
        platform: conv.manifest.sourcePlatform,
        messageCount: conv.manifest.messageCount,
        approxTokens: conversationTokens(conv),
      }
    : null;
  state.recent = await readHistory(kv);
}

async function sendToTab(msg: Record<string, unknown>): Promise<any> {
  if (activeTabId === undefined) return { ok: false, unsupported: true };
  try {
    return await browser.tabs.sendMessage(activeTabId, msg);
  } catch (e) {
    // Usually: the tab was open before Ferry was installed, so no content script yet.
    return { ok: false, error: state.lang === 'zh' ? '页面还没准备好，刷新这个标签页后再试。' : 'The page is not ready. Reload this tab and try again.' };
  }
}

function downloadZip(conv: Conversation, includeRaw: boolean): string {
  const effective = includeRaw ? conv : { ...conv, raw: undefined };
  const zip = createZip(buildArchiveEntries(effective));
  const filename = `${conv.manifest.conversationId}.aictx${includeRaw ? '' : '.lite'}.zip`;
  const url = URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return `${filename} (${fmtSize(zip.length)})`;
}

async function take(): Promise<any | null> {
  state.busy = 'take';
  state.notice = null;
  state.menuOpen = false;
  render();
  const r = await sendToTab({ type: 'ferry:take-away' });
  state.busy = null;
  if (r?.unsupported || !r?.ok) {
    render();
    say('err', r?.unsupported ? `${S.unsupportedTake[state.lang]}${S.supportedNames[state.lang]}` : `${S.failedPrefix[state.lang]}${r?.error ?? S.unknownError[state.lang]}`);
    return null;
  }
  await refreshStored();
  return r;
}

async function openTarget() {
  const p = platformById(state.target);
  if (!p || !state.current) return;
  await browser.storage.local.set({ ferryTarget: p.id });
  state.busy = 'go';
  render();
  // The popup closes when the new tab opens; the background and the target page take it from here.
  await browser.runtime.sendMessage({
    type: 'ferry:open-and-continue',
    platform: p.id,
    ferry: { from: state.current.platform, to: p.id, title: state.current.title, count: state.current.messageCount, id: state.current.id },
  });
}

const actions: Record<string, (el: HTMLElement) => void | Promise<void>> = {
  async lang() {
    state.lang = state.lang === 'zh' ? 'en' : 'zh';
    await browser.storage.local.set({ ferryLang: state.lang });
    render();
  },
  async theme() {
    state.theme = nextTheme(state.theme);
    await browser.storage.local.set({ ferryTheme: state.theme });
    render();
  },
  back() {
    state.view = 'home';
    state.notice = null;
    state.menuOpen = false;
    render();
  },
  async target(el) {
    if (el.dataset.id === sourcePlatform()) return;
    state.target = el.dataset.id!;
    state.menuOpen = false;
    await browser.storage.local.set({ ferryTarget: state.target });
    render();
  },
  async go() {
    const r = await take();
    if (r) await openTarget();
  },
  async open() {
    await openTarget();
  },
  async take() {
    const r = await take();
    if (!r) return;
    state.receipt = r;
    state.view = 'receipt';
    render();
  },
  async place() {
    state.menuOpen = false;
    const r = await sendToTab({ type: 'ferry:continue' });
    if (r?.ok && state.current && state.page) await markFerried(kv, state.current.id, state.page.platform);
    await refreshStored();
    const conv = await loadStored();
    const carried = r?.promptPlaced && conv ? `\n${carrySummary(conv.manifest.messageCount, conv.messages.flatMap((m) => m.attachments).length, r.undeliverableAttachments ?? [], false, state.lang)}` : '';
    say(r?.ok ? 'ok' : r?.uploadFailed ? 'warn' : 'err', continueOutcome(r, state.lang) + carried);
  },
  menu() {
    state.menuOpen = !state.menuOpen;
    render();
  },
  async copy() {
    state.menuOpen = false;
    const conv = await loadStored();
    if (!conv) return say('err', S.noStored[state.lang]);
    const text = `${buildHandoffPrompt(conv, 'inline', undefined, state.lang)}\n\n${buildTranscript(conv)}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    say('ok', S.copied[state.lang]);
  },
  async 'export-full'() {
    state.menuOpen = false;
    const conv = await loadStored();
    if (!conv) return say('err', S.noStored[state.lang]);
    say('ok', S.downloaded[state.lang](downloadZip(conv, true)));
  },
  async 'export-lite'() {
    state.menuOpen = false;
    const conv = await loadStored();
    if (!conv) return say('err', S.noStored[state.lang]);
    say('ok', S.downloaded[state.lang](downloadZip(conv, false)));
  },
  async pick(el) {
    const ok = await selectCapture(kv, el.dataset.id!);
    await refreshStored();
    say(ok ? 'info' : 'warn', ok ? S.recentPicked[state.lang] : S.recentGone[state.lang]);
  },
  async remove(el) {
    await removeCapture(kv, el.dataset.id!);
    await refreshStored();
    render();
  },
  async clear() {
    if (!state.confirmClear) {
      state.confirmClear = true;
      render();
      setTimeout(() => {
        if (state.confirmClear) {
          state.confirmClear = false;
          render();
        }
      }, 3000);
      return;
    }
    state.confirmClear = false;
    await clearHistory(kv);
    await refreshStored();
    say('info', S.cleared[state.lang]);
  },
};

app.addEventListener('click', (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el || (el as HTMLButtonElement).disabled) {
    if (state.menuOpen && !(ev.target as HTMLElement).closest('.menu')) {
      state.menuOpen = false;
      render();
    }
    return;
  }
  if (el.tagName === 'A') return;
  const act = actions[el.dataset.act!];
  if (act) void act(el);
});

/** Show the outcome of the last "Open and continue" once, if it is recent. */
async function showLastContinue() {
  const { ferryLastContinue } = await browser.storage.local.get('ferryLastContinue');
  const last = ferryLastContinue as { at: number; platform: string; result: any } | undefined;
  if (!last || Date.now() - last.at > 10 * 60_000) return;
  await browser.storage.local.remove('ferryLastContinue');
  const name = platformById(last.platform)?.name[state.lang] ?? last.platform;
  const r = last.result ?? {};
  if (r.ok) say(r.uploadFailed ? 'warn' : 'ok', S.lastContinueOk[state.lang](name) + (r.uploadFailed ? `\n${S.uploadFailedPaste[state.lang]}` : ''));
  else say('err', S.lastContinueFail[state.lang](name, r.error ?? S.unknownError[state.lang]));
}

async function shortcutLabel(): Promise<string | null> {
  try {
    const cmds = await browser.commands.getAll();
    const k = cmds.find((c) => c.name === 'ferry-go')?.shortcut;
    if (!k) return null;
    const mac = /Mac/i.test(navigator.platform);
    return mac ? k.replace(/Alt\+|⌥/g, '⌥').replace(/Shift\+/g, '⇧').replace(/Command\+|Ctrl\+/g, '⌘').replace(/MacCtrl\+/g, '⌃') : k;
  } catch {
    return null;
  }
}

async function init() {
  const { ferryLang, ferryTheme, ferryTarget } = await browser.storage.local.get(['ferryLang', 'ferryTheme', 'ferryTarget']);
  state.lang = langFrom(browser.i18n?.getUILanguage?.(), ferryLang);
  state.theme = themeFrom(ferryTheme);
  if (typeof ferryTarget === 'string' && platformById(ferryTarget)) {
    state.target = ferryTarget;
    state.lastTarget = ferryTarget;
  }
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id;
  const p = platformByUrl(tab?.url);
  state.page = p ? { platform: p.id, title: cleanTitle(tab?.title) } : null;
  state.shortcut = await shortcutLabel();
  await refreshStored();
  render();
  await showLastContinue();
}
void init();
