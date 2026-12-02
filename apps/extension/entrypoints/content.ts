import { defineContentScript } from 'wxt/sandbox';
import { browser } from 'wxt/browser';
import { extract as extractChatGpt, matches as isChatGpt } from '@ferry/adapter-chatgpt';
import { extract as extractClaude, inject as injectClaude, matches as isClaude } from '@ferry/adapter-claude';

export default defineContentScript({
  matches: ['https://chatgpt.com/*', 'https://claude.ai/*'],
  main() {
    browser.runtime.onMessage.addListener((msg: { type?: string }) => {
      if (msg?.type === 'ferry:take-away') return takeAway();
      if (msg?.type === 'ferry:continue') return continueHere();
      return undefined;
    });
  },
});

async function takeAway() {
  const url = location.href;
  const conv = isChatGpt(url) ? await extractChatGpt({ url, fetchFn: fetch.bind(window) })
    : isClaude(url) ? await extractClaude({ url, fetchFn: fetch.bind(window) })
    : null;
  if (!conv) return { ok: false, error: 'unsupported site' };
  await browser.storage.local.set({ ferryConversation: conv });
  return { ok: true, manifest: conv.manifest, branchCount: conv.branches.length };
}

async function continueHere() {
  if (!isClaude(location.href)) return { ok: false, error: 'not a Claude tab' };
  const { ferryConversation } = await browser.storage.local.get('ferryConversation');
  if (!ferryConversation) return { ok: false, error: 'nothing captured yet' };
  return injectClaude(ferryConversation, {
    uploadArchive: async (filename, bytes) => {
      try {
        const file = new File([bytes.buffer as ArrayBuffer], filename, { type: 'application/zip' });
        const input = document.querySelector<HTMLInputElement>('input[type="file"]');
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
        const el = document.querySelector<HTMLElement>('div[contenteditable="true"]');
        if (!el) return false;
        el.focus();
        document.execCommand('insertText', false, text);
        return true;
      } catch { return false; }
    },
  });
}
