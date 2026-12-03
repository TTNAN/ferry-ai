/**
 * @ferry/adapter-kimi - Kimi (kimi.com / kimi.moonshot.cn) adapter. UNTESTED.
 * Extract: GET /api/chat/{id}/segment/scroll (best-effort shape), DOM fallback.
 */
import { buildConversation, type Conversation, type DomSelectors, type ExtractContext } from '@ferry/core';

export { injectArchive as inject } from '@ferry/core';
export type { InjectHooks, InjectReport } from '@ferry/core';

export const id = 'kimi';

export function matches(url: string): boolean {
  return /^https:\/\/(www\.)?(kimi\.com|kimi\.moonshot\.cn)\//.test(url);
}

export function conversationIdFromUrl(url: string): string | null {
  const m = url.match(/\/chat\/([0-9a-z-]+)/i);
  return m ? m[1] : null;
}

export const domSelectors: DomSelectors = {
  user: '[class*="user-message"], .chat-item-user',
  assistant: '[class*="assistant-message"], .chat-item-assistant, .markdown',
};

interface RawItem { role?: string; content?: string; blocks?: Array<{ text?: string }>; files?: Array<{ name?: string; size?: number }> }

export async function mapKimiConversation(raw: { items?: RawItem[] }, conversationId: string): Promise<Conversation> {
  const msgs = (raw.items ?? []).map((it, i) => ({
    id: `m${i + 1}`,
    role: it.role === 'user' ? ('user' as const) : ('assistant' as const),
    content: it.content ?? (it.blocks ?? []).map((b) => b.text ?? '').join('\n'),
    attachments: (it.files ?? []).map((f) => ({ id: f.name ?? 'file', filename: f.name ?? 'file', mimeType: 'application/octet-stream', byteSize: f.size ?? null })),
  }));
  return buildConversation({ sourcePlatform: id, conversationId, messages: msgs });
}

export async function extract(ctx: ExtractContext): Promise<Conversation> {
  const convId = conversationIdFromUrl(ctx.url) ?? 'unknown';
  const fetchFn = ctx.fetchFn ?? globalThis.fetch;
  if (fetchFn) {
    try {
      const res = await fetchFn(`/api/chat/${convId}/segment/scroll`, { credentials: 'include', headers: { accept: 'application/json' } });
      if (res.ok) {
        const rawPayload = await res.json();
        const conv = await mapKimiConversation(rawPayload, convId);
        conv.raw = rawPayload; // keep the platform's original payload; mapping may not know every field
        conv.manifest.exportedAt = new Date().toISOString();
        // A 200 with no messages means the guessed shape was wrong: fall through to the page scrape.
        if (conv.messages.length > 0) return conv;
      }
    } catch { /* fall through */ }
  }
  if (ctx.domScrape) {
    const conv = await buildConversation({ sourcePlatform: id, conversationId: convId, messages: await ctx.domScrape(domSelectors) });
    conv.manifest.exportedAt = new Date().toISOString();
    if (conv.messages.length > 0) return conv;
  }
  throw new Error('adapter-kimi: no messages could be read (API returned none and the page scrape found none). Scroll the chat once and retry.');
}
