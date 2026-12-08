/**
 * @ferry/adapter-gemini - Gemini (gemini.google.com) adapter. DOM-scrape only;
 * extract verified live in guest mode 2026-12-01 (user-query .query-text-line + model-response-text,
 * dedupe of duplicated aria-hidden user lines). Inject path still untested on the live site.
 * These platforms have no documented conversation API usable from the page;
 * extraction reads the rendered chat in the user's own tab at their click.
 * Branches and attachment binaries are not captured by this path (recorded
 * as missing when referenced). Inject: shared archive upload + prompt.
 */
import { buildConversation, type Conversation, type DomSelectors, type ExtractContext, type SimpleMessageInput } from '@ferry/core';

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

export async function extract(ctx: ExtractContext): Promise<Conversation> {
  if (!ctx.domScrape) throw new Error('adapter-gemini: DOM-scrape-only adapter needs the in-page scrape hook');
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
