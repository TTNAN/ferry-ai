import { defineContentScript } from 'wxt/sandbox';
import { browser } from 'wxt/browser';
import { injectArchive, type Conversation, type DomSelectors, type SimpleMessageInput } from '@ferry/core';
import * as chatgpt from '@ferry/adapter-chatgpt';
import * as claude from '@ferry/adapter-claude';
import * as grok from '@ferry/adapter-grok';
import * as deepseek from '@ferry/adapter-deepseek';
import * as kimi from '@ferry/adapter-kimi';
import * as doubao from '@ferry/adapter-doubao';
import * as yuanbao from '@ferry/adapter-yuanbao';
import * as gemini from '@ferry/adapter-gemini';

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
    browser.runtime.onMessage.addListener((msg: { type?: string }) => {
      if (msg?.type === 'ferry:take-away') return takeAway();
      if (msg?.type === 'ferry:continue') return continueHere();
      return undefined;
    });
  },
});

function domScrape(selectors: DomSelectors): SimpleMessageInput[] {
  const nodes = Array.from(document.querySelectorAll(`${selectors.user}, ${selectors.assistant}`));
  return nodes
    .map((el) => ({
      role: (el.matches(selectors.user) ? 'user' : 'assistant') as 'user' | 'assistant',
      content: (el.textContent ?? '').trim(),
    }))
    .filter((m) => m.content.length > 0);
}

async function takeAway() {
  const url = location.href;
  const adapter = adapters.find((a) => a.matches(url));
  if (!adapter) return { ok: false, error: 'unsupported site' };
  try {
    const conv = await adapter.extract({ url, fetchFn: fetch.bind(window), domScrape } as never);
    conv.manifest.exportedAt = new Date().toISOString();
    await browser.storage.local.set({ ferryConversation: conv });
    return { ok: true, manifest: conv.manifest, branchCount: conv.branches.length, platform: adapter.id };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

async function continueHere() {
  const url = location.href;
  const adapter = adapters.find((a) => a.matches(url));
  if (!adapter) return { ok: false, error: 'unsupported site' };
  const { ferryConversation } = await browser.storage.local.get('ferryConversation');
  if (!ferryConversation) return { ok: false, error: 'no captured conversation - run Take this chat first' };
  try {
    return await injectArchive(ferryConversation as Conversation, {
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
          const el = document.querySelector<HTMLElement>('div[contenteditable="true"], textarea');
          if (!el) return false;
          el.focus();
          if (el instanceof HTMLTextAreaElement) {
            el.value = text;
            el.dispatchEvent(new Event('input', { bubbles: true }));
          } else {
            document.execCommand('insertText', false, text);
          }
          return true;
        } catch { return false; }
      },
    });
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}
