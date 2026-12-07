import { browser } from 'wxt/browser';
import { buildHandoffPrompt, buildTranscript, buildArchiveEntries, createZip, type Conversation } from '@ferry/core';
import { S, langFrom, type Lang } from '../../lib/strings';
import { shellHtml, receiptLines, fmtSize, renderOutHtml, recentHtml } from '../../lib/popup-view';
import { platformById } from '../../lib/platforms';
import { readHistory, selectCapture } from '../../lib/history';

const app = document.getElementById('app')!;
let lang: Lang = 'en';

/** Render text into the receipt panel: escaped, with digits in teal Inter spans. */
function setOut(out: HTMLElement, text: string) {
  out.innerHTML = renderOutHtml(text);
}

async function send(msg: string | Record<string, unknown>): Promise<any> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { ok: false, unsupported: true };
  return browser.tabs.sendMessage(tab.id, typeof msg === 'string' ? { type: msg } : msg);
}

async function loadStored(): Promise<Conversation | undefined> {
  const { ferryConversation } = await browser.storage.local.get('ferryConversation');
  const conv = ferryConversation as Conversation | undefined;
  // An archive with 0 messages is a failed capture: treat it as nothing stored,
  // so export/copy/continue cannot hand an empty archive to anything.
  return conv && conv.messages && conv.messages.length > 0 ? conv : undefined;
}

function downloadZip(conv: Conversation, includeRaw: boolean): { filename: string; bytes: number } {
  const effective = includeRaw ? conv : { ...conv, raw: undefined };
  const zip = createZip(buildArchiveEntries(effective));
  const filename = `${conv.manifest.conversationId}.aictx${includeRaw ? '' : '.no-raw'}.zip`;
  const url = URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { filename, bytes: zip.length };
}

/** Fallback panel for sites with no Ferry adapter: copy or download, never silence. */
function showUnsupportedContinue(out: HTMLElement) {
  setOut(out, `${S.unsupportedContinue[lang]} ${S.supportedNames[lang]}.`);
  const bar = document.createElement('div');
  bar.className = 'ferry-exports';
  const copy = document.createElement('button');
  copy.className = 'btn-secondary';
  copy.textContent = S.copyPrompt[lang];
  copy.onclick = async () => {
    const conv = await loadStored();
    if (!conv) {
      setOut(out, S.noStored[lang]);
      return;
    }
    const text = `${buildHandoffPrompt(conv, 'inline', undefined, lang)}\n\n${buildTranscript(conv)}`;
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
    setOut(out, S.copied[lang]);
  };
  const dl = document.createElement('button');
  dl.className = 'btn-secondary';
  dl.textContent = S.downloadArchive[lang];
  dl.onclick = async () => {
    const conv = await loadStored();
    if (!conv) {
      setOut(out, S.noStored[lang]);
      return;
    }
    const { filename } = downloadZip(conv, true);
    setOut(out, S.downloaded[lang](filename));
  };
  bar.append(copy, dl);
  out.after(bar);
  bar.scrollIntoView({ block: 'nearest' });
}

function bind() {
  document.getElementById('langtoggle')!.onclick = async () => {
    lang = lang === 'zh' ? 'en' : 'zh';
    await browser.storage.local.set({ ferryLang: lang });
    render();
  };

  document.getElementById('take')!.onclick = async () => {
    const r = await send('ferry:take-away');
    const out = document.getElementById('out')!;
    if (r?.unsupported) {
      setOut(out, `${S.unsupportedTake[lang]} ${S.supportedNames[lang]}.`);
      return;
    }
    if (!r?.ok) {
      setOut(out, `${S.failedPrefix[lang]}${r?.error ?? S.openChatFirst[lang]}`);
      return;
    }
    setOut(out, receiptLines(r, lang).join('\n'));
    void renderRecent();
  };

  document.getElementById('cont')!.onclick = async () => {
    const r = await send('ferry:continue');
    const out = document.getElementById('out')!;
    if (r?.unsupported) {
      showUnsupportedContinue(out);
      return;
    }
    if (!r?.ok) {
      setOut(out, `${S.failedPrefix[lang]}${r?.error ?? S.unknownError[lang]}`);
      return;
    }
    if (r.uploadFailed) setOut(out, S.uploadFailedPaste[lang]);
    else if (r.formatUsed === 'paste') setOut(out, S.pasteDone[lang]);
    else if (r.formatUsed === 'transcript-md' || r.formatUsed === 'transcript-txt') setOut(out, S.transcriptDone[lang]);
    else setOut(out, S.archiveReady[lang]);
  };

  const exportZip = async (includeRaw: boolean) => {
    const out = document.getElementById('out')!;
    // Built in the popup from local storage: works on any tab, supported or not.
    const conv = await loadStored();
    if (!conv) {
      setOut(out, S.noStored[lang]);
      return;
    }
    const { filename, bytes } = downloadZip(conv, includeRaw);
    setOut(out, S.downloaded[lang](`${filename} (${fmtSize(bytes)})${includeRaw ? '' : lang === 'zh' ? ',不含 raw 层' : ', without raw'}`));
  };
  document.getElementById('exp')!.onclick = () => exportZip(true);
  document.getElementById('expnr')!.onclick = () => exportZip(false);

  // Open the chosen platform in a new tab and continue there. The popup
  // closes when the tab opens, so the background script carries it out.
  const target = document.getElementById('target') as HTMLSelectElement;
  void browser.storage.local.get('ferryTarget').then(({ ferryTarget }) => {
    if (typeof ferryTarget === 'string' && platformById(ferryTarget)) target.value = ferryTarget;
  });
  target.onchange = () => browser.storage.local.set({ ferryTarget: target.value });
  document.getElementById('opengo')!.onclick = async () => {
    const out = document.getElementById('out')!;
    if (!(await loadStored())) {
      setOut(out, S.noStored[lang]);
      return;
    }
    const p = platformById(target.value);
    if (!p) return;
    await browser.storage.local.set({ ferryTarget: p.id });
    setOut(out, S.opening[lang]);
    await browser.runtime.sendMessage({ type: 'ferry:open-and-continue', url: p.newChatUrl, platform: p.id });
  };
}

async function renderRecent() {
  const box = document.getElementById('recent');
  if (!box) return;
  const kv = browser.storage.local as never;
  const list = await readHistory(kv);
  const current = await loadStored();
  box.innerHTML = recentHtml(list, current?.manifest.conversationId ?? null, lang);
  box.querySelectorAll<HTMLButtonElement>('button[data-id]').forEach((b) => {
    b.onclick = async () => {
      const ok = await selectCapture(kv, b.dataset.id!);
      setOut(document.getElementById('out')!, ok ? S.recentPicked[lang] : S.recentGone[lang]);
      await renderRecent();
    };
  });
}

/** Show the outcome of the last "Open and continue" once, if it is recent. */
async function showLastContinue() {
  const { ferryLastContinue } = await browser.storage.local.get('ferryLastContinue');
  const last = ferryLastContinue as { at: number; platform: string; result: any } | undefined;
  if (!last || Date.now() - last.at > 10 * 60_000) return;
  await browser.storage.local.remove('ferryLastContinue');
  const name = platformById(last.platform)?.name[lang] ?? last.platform;
  const r = last.result ?? {};
  setOut(
    document.getElementById('out')!,
    r.ok
      ? `${S.lastContinueOk[lang]} ${name}${r.uploadFailed ? `\n${S.uploadFailedPaste[lang]}` : ''}`
      : `${S.lastContinueFail[lang]} ${name} - ${r.error ?? S.unknownError[lang]}`
  );
}

function render() {
  app.innerHTML = shellHtml(lang);
  bind();
  void renderRecent();
}

async function init() {
  const { ferryLang } = await browser.storage.local.get('ferryLang');
  lang = langFrom(browser.i18n?.getUILanguage?.(), ferryLang);
  render();
  await showLastContinue();
}
init();
