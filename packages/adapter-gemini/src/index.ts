/**
 * @ferry/adapter-gemini - Gemini (gemini.google.com) adapter.
 *
 * First choice: Gemini's own history RPC (batchexecute `hNvQHb`, see api.ts),
 * called from the user's open tab with their cookies. It gives every turn as
 * Markdown plus each uploaded and generated file with its download link, so
 * attachments no longer depend on what the page happens to render.
 * Fallback: the DOM scrape (verified in guest mode 2026-12-01: user-query
 * .query-text-line + model-response-text, dedupe of the aria-hidden copy),
 * used when the RPC cannot be reached (guest mode, a changed response, no tokens).
 * Inject: shared archive upload + prompt.
 */
import { buildConversation, type Conversation, type DomSelectors, type ExtractContext, type SimpleMessageInput } from '@ferry/core';
import { fetchHistory, readTokens, turnsOf, turnsToMessages, type GeminiTokens } from './api.js';

export { parseBatchexecute, readTokens, turnsToMessages, turnsOf, fileEntryToAttachment, cleanReply, fetchHistory, accountPrefix, REMOVED, DRIVE_DOC, NO_LINK } from './api.js';

export { injectArchive as inject } from '@ferry/core';
export type { InjectHooks, InjectReport } from '@ferry/core';

export const id = 'gemini';

export function matches(url: string): boolean {
  return /^https:\/\/gemini\.google\.com\//.test(url);
}

export function conversationIdFromUrl(url: string): string | null {
  const m = url.match(/\/app\/([0-9a-z-]+)/i) ?? url.match(/\/gem\/[^/]+\/([0-9a-f]{8,})/i);
  return m ? m[1] : null;
}

export const domSelectors: DomSelectors = {
  user: 'user-query .query-text-line, .query-text-line',
  assistant: '.model-response-text, [data-test-id="assistant-message"]',
  // Generated files (zip, pdf…) and uploads render as cards beside the text, inside the turn element.
  turn: 'model-response, user-query, dual-model-response',
};

/**
 * Gemini renders a prompt as one .query-text-line per line, and repeats the
 * lines once more in an aria-hidden copy. So a run of consecutive user rows is
 * one prompt: drop the repeated copy (whole run doubled, or each line doubled)
 * and join the lines back into one message.
 */
export function joinUserLines(raw: SimpleMessageInput[]): SimpleMessageInput[] {
  const out: SimpleMessageInput[] = [];
  for (let i = 0; i < raw.length; ) {
    if (raw[i].role !== 'user') { out.push(raw[i]); i++; continue; }
    let j = i;
    while (j < raw.length && raw[j].role === 'user') j++;
    let run = raw.slice(i, j);
    const half = run.length / 2;
    if (run.length > 1 && run.length % 2 === 0 && run.slice(0, half).every((m, k) => m.content === run[half + k].content)) run = run.slice(0, half);
    run = run.filter((m, k) => k === 0 || m.content !== run[k - 1].content);
    // Every line of one prompt sees the same turn's attachments: keep each once.
    const seen = new Set<string>();
    const attachments = run.flatMap((m) => m.attachments ?? []).filter((a) => !seen.has(a.id) && (seen.add(a.id), true));
    out.push({ ...run[0], content: run.map((m) => m.content).join('\n'), attachments });
    i = j;
  }
  return out;
}

/** Page tokens: from the open page's inline scripts when there is a document, else from the HTML of /app. */
async function pageTokens(origin: string, pathname: string, fetchFn: typeof fetch): Promise<GeminiTokens | null> {
  const doc = (globalThis as { document?: Document }).document;
  if (doc?.scripts) {
    for (const s of Array.from(doc.scripts)) {
      const t = s.textContent ?? '';
      if (t.includes('SNlM0e')) {
        const tok = readTokens(t);
        if (tok) return tok;
      }
    }
  }
  const res = await fetchFn(`${origin}${pathname.match(/^\/u\/\d+(?=\/)/)?.[0] ?? ''}/app`, { credentials: 'include' });
  if (!res.ok) return null;
  return readTokens(await res.text());
}

/** The conversation through Gemini's history RPC, or null when it cannot be read that way. */
export async function extractViaApi(ctx: ExtractContext): Promise<Conversation | null> {
  const cid = conversationIdFromUrl(ctx.url);
  if (!cid || !ctx.fetchFn) return null;
  const u = new URL(ctx.url);
  const tokens = await pageTokens(u.origin, u.pathname, ctx.fetchFn);
  if (!tokens) return null;
  const pages = await fetchHistory({ conversationId: cid, fetchFn: ctx.fetchFn, origin: u.origin, pathname: u.pathname, tokens });
  const msgs = turnsToMessages(turnsOf(pages));
  if (!msgs.length) return null;
  // No raw layer: the pages hold only names and short-lived links, never a file's bytes, and a raw
  // layer would turn every file not carried into "kept in raw" on the receipt, which it is not.
  void pages;
  const conv = await buildConversation({ sourcePlatform: id, conversationId: cid, messages: msgs });
  conv.messages.forEach((m, i) => {
    if (msgs[i].model) m.model = msgs[i].model;
    if (msgs[i].conversionNote) m.conversionNote = msgs[i].conversionNote;
  });
  conv.manifest.exportedAt = new Date().toISOString();
  return conv;
}

/** How the last extract read the chat: 'api' (history RPC) or 'dom' (page fallback). */
export let lastExtractMethod: 'api' | 'dom' | null = null;

export async function extract(ctx: ExtractContext): Promise<Conversation> {
  lastExtractMethod = null;
  try {
    const viaApi = await extractViaApi(ctx);
    if (viaApi) {
      lastExtractMethod = 'api';
      return viaApi;
    }
  } catch {
    /* the RPC changed or is unreachable: read the page instead */
  }
  lastExtractMethod = 'dom';
  if (!ctx.domScrape) throw new Error('adapter-gemini: could not read the history API and no in-page scrape hook was given');
  const raw = await ctx.domScrape(domSelectors);
  const messages = joinUserLines(raw);
  const conv = await buildConversation({
    sourcePlatform: id,
    conversationId: conversationIdFromUrl(ctx.url) ?? 'unknown',
    messages,
  });
  conv.manifest.exportedAt = new Date().toISOString();
  return conv;
}
