import { browser } from 'wxt/browser';
import { buildHandoffPrompt, buildTranscript, buildArchiveEntries, createZip, type Conversation } from '@ferry/core';
import { S, langFrom, type Lang } from '../../lib/strings';
import { shellHtml, receiptLines, fmtSize, renderOutHtml } from '../../lib/popup-view';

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
    if (r.formatUsed === 'paste') setOut(out, S.pasteDone[lang]);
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
}

function render() {
  app.innerHTML = shellHtml(lang);
  bind();
}

async function init() {
  const { ferryLang } = await browser.storage.local.get('ferryLang');
  lang = langFrom(browser.i18n?.getUILanguage?.(), ferryLang);
  render();
}
init();
