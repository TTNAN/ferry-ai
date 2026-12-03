/**
 * @ferry/adapter-deepseek - DeepSeek (chat.deepseek.com) adapter. UNTESTED.
 * Extract: GET /api/v0/chat_session/fetch_page?chat_session_id={id}
 * (best-effort shape), DOM scrape as fallback. Inject: shared archive flow.
 */
import { buildConversation, type Conversation, type DomSelectors, type ExtractContext } from '@ferry/core';

export { injectArchive as inject } from '@ferry/core';
export type { InjectHooks, InjectReport } from '@ferry/core';

export const id = 'deepseek';

export function matches(url: string): boolean {
  return /^https:\/\/(chat\.)?deepseek\.com\//.test(url);
}

export function conversationIdFromUrl(url: string): string | null {
  const m = url.match(/\/a\/chat\/s\/([0-9a-z-]+)/i) ?? url.match(/\/chat\/([0-9a-z-]+)/i);
  return m ? m[1] : null;
}

export const domSelectors: DomSelectors = {
  user: '.message-item-user, [class*="user-message"]',
  assistant: '.message-item-assistant, [class*="assistant-message"], .markdown-body',
};

interface RawMsg { message_id?: string; role?: string; content?: string; inserted_at?: number; files?: Array<{ file_name?: string; file_size?: number }> }

export async function mapDeepSeekConversation(raw: { data?: { biz_data?: { chat_messages?: RawMsg[] } } }, conversationId: string): Promise<Conversation> {
  const msgs = (raw.data?.biz_data?.chat_messages ?? []).map((m, i) => ({
    id: m.message_id ?? `m${i + 1}`,
    role: m.role === 'USER' ? ('user' as const) : ('assistant' as const),
    content: m.content ?? '',
    createdAt: m.inserted_at ? new Date(m.inserted_at * 1000).toISOString() : null,
    attachments: (m.files ?? []).map((f) => ({ id: f.file_name ?? 'file', filename: f.file_name ?? 'file', mimeType: 'application/octet-stream', byteSize: f.file_size ?? null })),
  }));
  return buildConversation({ sourcePlatform: id, conversationId, messages: msgs });
}

export async function extract(ctx: ExtractContext): Promise<Conversation> {
  const convId = conversationIdFromUrl(ctx.url) ?? 'unknown';
  const fetchFn = ctx.fetchFn ?? globalThis.fetch;
  if (fetchFn) {
    try {
      const res = await fetchFn(`/api/v0/chat_session/fetch_page?chat_session_id=${convId}`, { credentials: 'include', headers: { accept: 'application/json' } });
      if (res.ok) {
        const rawPayload = await res.json();
        const conv = await mapDeepSeekConversation(rawPayload, convId);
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
  throw new Error('adapter-deepseek: no messages could be read (API returned none and the page scrape found none). Scroll the chat once and retry.');
}
