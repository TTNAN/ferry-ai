/**
 * @ferry/adapter-gemini - Gemini (gemini.google.com) adapter. DOM-scrape only;
 * extract verified live in guest mode 2026-12-01 (user-query .query-text-line + model-response-text,
 * dedupe of duplicated aria-hidden user lines). Inject path still untested on the live site.
 * These platforms have no documented conversation API usable from the page;
 * extraction reads the rendered chat in the user's own tab at their click.
 * Branches and attachment binaries are not captured by this path (recorded
 * as missing when referenced). Inject: shared archive upload + prompt.
 */
import { buildConversation, type Conversation, type DomSelectors, type ExtractContext } from '@ferry/core';

export { injectArchive as inject } from '@ferry/core';
export type { InjectHooks, InjectReport } from '@ferry/core';

export const id = 'gemini';

export function matches(url: string): boolean {
  return /^https:\/\/gemini\.google\.com\//.test(url);
}

export function conversationIdFromUrl(url: string): string | null {
  const m = url.match(/\/app\/([0-9a-z-]+)/i);
  return m ? m[1] : null;
}

export const domSelectors: DomSelectors = {
  user: 'user-query .query-text-line, .query-text-line',
  assistant: '.model-response-text, [data-test-id="assistant-message"]',
};

export async function extract(ctx: ExtractContext): Promise<Conversation> {
  if (!ctx.domScrape) throw new Error('adapter-gemini: DOM-scrape-only adapter needs the in-page scrape hook');
  const raw = await ctx.domScrape(domSelectors);
  // Gemini renders each user line twice (one aria-hidden copy): drop consecutive duplicates.
  const messages = raw.filter((m, i) => i === 0 || m.content !== raw[i - 1].content || m.role !== raw[i - 1].role);
  const conv = await buildConversation({
    sourcePlatform: id,
    conversationId: conversationIdFromUrl(ctx.url) ?? 'unknown',
    messages,
  });
  conv.manifest.exportedAt = new Date().toISOString();
  return conv;
}
