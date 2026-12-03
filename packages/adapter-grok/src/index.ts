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

async function getJson(fetchFn: typeof fetch, url: string, init?: RequestInit): Promise<any | null> {
  try {
    const res = await fetchFn(url, { credentials: 'include', headers: { accept: 'application/json', ...(init?.body ? { 'content-type': 'application/json' } : {}) }, ...init });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Grok's conversation endpoint returns metadata only (title, timestamps) and
 * no messages. The messages come from two more calls, the same ones Grok's
 * own page and community export tools use:
 *   GET  /rest/app-chat/conversations/{id}/response-node?includeThreads=true
 *        -> { responseNodes: [{ responseId, ... }] }
 *   POST /rest/app-chat/conversations/{id}/load-responses { responseIds }
 *        -> { responses: [{ responseId, sender, message, createTime, ... }] }
 * Shapes are from public export scripts, not from Grok docs: still best-effort.
 */
export async function extract(ctx: ExtractContext): Promise<Conversation> {
  const convId = conversationIdFromUrl(ctx.url) ?? 'unknown';
  const fetchFn = ctx.fetchFn ?? globalThis.fetch;
  if (fetchFn) {
    const base = `/rest/app-chat/conversations/${convId}`;
    const meta = await getJson(fetchFn, base);
    const nodesPayload = await getJson(fetchFn, `${base}/response-node?includeThreads=true`);
    const ids: string[] = ((nodesPayload?.responseNodes ?? []) as Array<{ responseId?: string }>)
      .map((n) => n.responseId)
      .filter((x): x is string => typeof x === 'string');
    let responses: RawResp[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      const batch = await getJson(fetchFn, `${base}/load-responses`, { method: 'POST', body: JSON.stringify({ responseIds: ids.slice(i, i + 50) }) });
      responses.push(...((batch?.responses ?? []) as RawResp[]));
    }
    let raw: unknown = { conversation: meta, responseNodes: nodesPayload, responses };
    if (responses.length === 0 && Array.isArray(meta?.responses)) {
      // older/alternate shape: messages inline on the conversation payload
      responses = meta.responses as RawResp[];
      raw = meta;
    }
    const seen = new Set<string>();
    responses = responses.filter((r) => !r.responseId || (seen.has(r.responseId) ? false : (seen.add(r.responseId), true)));
    if (responses.length > 0 && responses.every((r) => r.createTime)) {
      responses = [...responses].sort((a, b) => String(a.createTime).localeCompare(String(b.createTime)));
    }
    if (responses.length > 0) {
      const conv = await mapGrokConversation({ responses }, convId);
      conv.manifest.title = meta?.title ?? meta?.conversation?.title ?? null;
      conv.raw = raw; // keep the platform's original payload; mapping may not know every field
      conv.manifest.exportedAt = new Date().toISOString();
      return conv;
    }
  }
  if (ctx.domScrape) {
    const conv = await buildConversation({ sourcePlatform: id, conversationId: convId, messages: await ctx.domScrape(domSelectors) });
    conv.manifest.exportedAt = new Date().toISOString();
    if (conv.messages.length > 0) return conv;
  }
  throw new Error('adapter-grok: no messages could be read from this Grok conversation (API returned none and the page scrape found none). Scroll the chat once and retry; if it persists, send a screenshot.');
}
