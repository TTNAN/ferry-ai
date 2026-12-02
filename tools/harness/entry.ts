import type { Conversation, DomSelectors, SimpleMessageInput } from '@ferry/core';
import * as chatgpt from '@ferry/adapter-chatgpt';
import * as claude from '@ferry/adapter-claude';
import * as grok from '@ferry/adapter-grok';
import * as deepseek from '@ferry/adapter-deepseek';
import * as kimi from '@ferry/adapter-kimi';
import * as doubao from '@ferry/adapter-doubao';
import * as yuanbao from '@ferry/adapter-yuanbao';
import * as gemini from '@ferry/adapter-gemini';

type Adapter = { id: string; matches: (u: string) => boolean; extract: (ctx: never) => Promise<Conversation>; domSelectors?: DomSelectors };
const adapters = [chatgpt, claude, grok, deepseek, kimi, doubao, yuanbao, gemini] as unknown as Adapter[];

function domScrape(selectors: DomSelectors): SimpleMessageInput[] {
  const nodes = Array.from(document.querySelectorAll(`${selectors.user}, ${selectors.assistant}`));
  return nodes
    .map((el) => ({ role: (el.matches(selectors.user) ? 'user' : 'assistant') as 'user' | 'assistant', content: (el.textContent ?? '').trim() }))
    .filter((m) => m.content.length > 0);
}

function sanitize(conv: Conversation) {
  return {
    ok: true as const,
    manifest: conv.manifest,
    messages: conv.messages.map((m) => ({
      id: m.id, parentId: m.parentId, role: m.role, contentLen: m.content.length,
      model: m.model ?? null, attachments: m.attachments, checksum8: m.checksumSha256.slice(0, 8),
    })),
    branches: conv.branches.map((b) => ({ forkAt: b.forkAtMessageId, count: b.messages.length })),
  };
}

(window as unknown as { __ferryTest: unknown }).__ferryTest = {
  platform: () => adapters.find((a) => a.matches(location.href))?.id ?? null,
  takeAway: async () => {
    const a = adapters.find((x) => x.matches(location.href));
    if (!a) return { ok: false, error: 'unsupported site: ' + location.host };
    try {
      const conv = await a.extract({ url: location.href, fetchFn: fetch.bind(window), domScrape } as never);
      return sanitize(conv);
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  },
};
