/**
 * @ferry/adapter-chatgpt - placeholder adapter for ChatGPT web.
 *
 * Read path: the page's own backend API (backend-api/conversation/{id}),
 * called from the user's logged-in tab at the user's click. DOM scraping is
 * only a fallback. Attachments are fetched via their file-service references;
 * anything unfetchable is recorded as missing, never dropped silently.
 *
 * Inject path: structured archive attachment + short handoff prompt into the
 * composer. Web injection is reference material, not real chat history.
 */
import type { Conversation } from '@ferry/core';

export interface AdapterContext {
  url: string;
  tabId?: number;
}

export interface InjectReport {
  ok: boolean;
  deliveredMessages: number;
  undeliverableAttachments: string[];
}

export const id = 'chatgpt';

export function matches(url: string): boolean {
  return /^https:\/\/(chatgpt\.com|chat\.openai\.com)\//.test(url);
}

export async function extract(_ctx: AdapterContext): Promise<Conversation> {
  // TODO: implement via backend-api with DOM fallback; see docs/ARCHITECTURE.md
  throw new Error('adapter-chatgpt: extract() not implemented yet');
}

export async function inject(_conv: Conversation, _ctx: AdapterContext): Promise<InjectReport> {
  // TODO: implement composer upload + handoff prompt; see docs/ARCHITECTURE.md
  throw new Error('adapter-chatgpt: inject() not implemented yet');
}
