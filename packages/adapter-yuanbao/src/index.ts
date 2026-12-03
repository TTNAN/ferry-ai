/**
 * @ferry/adapter-yuanbao - Yuanbao (yuanbao.tencent.com) adapter. DOM-scrape only;
 * extract verified live in guest mode 2026-12-01 (user/assistant selectors on agent-chat__list__item).
 * Inject path still untested on the live site.
 * These platforms have no documented conversation API usable from the page;
 * extraction reads the rendered chat in the user's own tab at their click.
 * Branches and attachment binaries are not captured by this path (recorded
 * as missing when referenced). Inject: shared archive upload + prompt.
 */
import { buildConversation, type Conversation, type DomSelectors, type ExtractContext } from '@ferry/core';

export { injectArchive as inject } from '@ferry/core';
export type { InjectHooks, InjectReport } from '@ferry/core';

export const id = 'yuanbao';

export function matches(url: string): boolean {
  return /^https:\/\/yuanbao\.tencent\.com\//.test(url);
}

export function conversationIdFromUrl(url: string): string | null {
  const m = url.match(/\/chat\/([0-9a-z-]+)/i);
  return m ? m[1] : null;
}

export const domSelectors: DomSelectors = {
  user: '.agent-chat__list__item--human:not(.agent-chat__list__item--human_placeholder)',
  assistant: '.agent-chat__list__item--ai',
};

export async function extract(ctx: ExtractContext): Promise<Conversation> {
  if (!ctx.domScrape) throw new Error('adapter-yuanbao: DOM-scrape-only adapter needs the in-page scrape hook');
  const conv = await buildConversation({
    sourcePlatform: id,
    conversationId: conversationIdFromUrl(ctx.url) ?? 'unknown',
    messages: await ctx.domScrape(domSelectors),
  });
  conv.manifest.exportedAt = new Date().toISOString();
  return conv;
}
