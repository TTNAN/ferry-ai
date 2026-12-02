/**
 * @ferry/adapter-grok - Grok (grok.com) adapter. UNTESTED against live API.
 * Extract: GET /rest/app-chat/conversations/{id} (best-effort shape),
 * DOM scrape as fallback. Inject: shared archive upload + prompt.
 */
import { buildConversation, type Conversation, type DomSelectors, type ExtractContext } from '@ferry/core';

export { injectArchive as inject } from '@ferry/core';
export type { InjectHooks, InjectReport } from '@ferry/core';

export const id = 'grok';

export function matches(url: string): boolean {
  return /^https:\/\/(grok\.com|x\.ai)\//.test(url);
}

export function conversationIdFromUrl(url: string): string | null {
  const m = url.match(/\/c\/([0-9a-z-]+)/i);
  return m ? m[1] : null;
}

export const domSelectors: DomSelectors = {
  user: '[data-testid="user-message"], .user-message',
  assistant: '[data-testid="assistant-message"], .assistant-message, .response-content',
};

interface RawResp { responseId?: string; sender?: string; message?: string; createTime?: string; parentResponseId?: string | null; fileAttachments?: Array<{ fileName?: string }> }

export async function mapGrokConversation(raw: { responses?: RawResp[] }, conversationId: string): Promise<Conversation> {
  const msgs = (raw.responses ?? []).map((r) => ({
    id: r.responseId,
    parentId: r.parentResponseId ?? null,
    role: r.sender === 'human' ? ('user' as const) : ('assistant' as const),
    content: r.message ?? '',
    createdAt: r.createTime ?? null,
    attachments: (r.fileAttachments ?? []).map((f) => ({ id: f.fileName ?? 'file', filename: f.fileName ?? 'file', mimeType: 'application/octet-stream', byteSize: null })),
  }));
  return buildConversation({ sourcePlatform: id, conversationId, messages: msgs });
}

export async function extract(ctx: ExtractContext): Promise<Conversation> {
  const convId = conversationIdFromUrl(ctx.url) ?? 'unknown';
  const fetchFn = ctx.fetchFn ?? globalThis.fetch;
  if (fetchFn) {
    try {
      const res = await fetchFn(`/rest/app-chat/conversations/${convId}`, { credentials: 'include', headers: { accept: 'application/json' } });
      if (res.ok) {
        const rawPayload = await res.json();
        const conv = await mapGrokConversation(rawPayload, convId);
        conv.raw = rawPayload; // keep the platform's original payload; mapping may not know every field
        conv.manifest.exportedAt = new Date().toISOString();
        return conv;
      }
    } catch { /* fall through to DOM */ }
  }
  if (ctx.domScrape) {
    const conv = await buildConversation({ sourcePlatform: id, conversationId: convId, messages: ctx.domScrape(domSelectors) });
    conv.manifest.exportedAt = new Date().toISOString();
    return conv;
  }
  throw new Error('adapter-grok: API failed and no DOM scrape hook available');
}
