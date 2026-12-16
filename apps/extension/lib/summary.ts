/**
 * Optional local summary through a model running on this computer (Ollama).
 * Off by default. Nothing here talks to any server but the endpoint the user typed,
 * which must be on this machine (localhost / 127.0.0.1). The original conversation is never changed.
 */
import type { Conversation } from '@ferry/core';
import { toPlainText } from '@ferry/core';

export const LOCAL_ORIGINS = ['http://localhost/*', 'http://127.0.0.1/*'];

/** Only loopback endpoints are accepted, so "local" stays true. */
export function localEndpoint(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1' && u.hostname !== '[::1]') return null;
    return u.origin;
  } catch { return null; }
}

export function summaryPrompt(conv: Conversation, lang: 'zh' | 'en', maxChars = 24_000): string {
  let text = toPlainText(conv);
  if (text.length > maxChars) text = `${text.slice(0, maxChars / 4)}\n…\n${text.slice(-maxChars * 3 / 4)}`;
  return lang === 'zh'
    ? `请把下面这段 AI 对话整理成交接摘要，供另一个 AI 接着工作：目标、已做的决定、关键事实与数字、未解决的问题、下一步。不要编造对话里没有的内容。\n\n${text}`
    : `Summarise this AI conversation as a handoff for another AI to continue the work: goal, decisions made, key facts and numbers, open questions, next step. Do not invent anything that is not in the conversation.\n\n${text}`;
}

export async function listModels(endpoint: string, f: typeof fetch = fetch): Promise<string[]> {
  const origin = localEndpoint(endpoint);
  if (!origin) throw new Error('Local endpoint required');
  const r = await f(`${origin}/api/tags`, { redirect: 'error', credentials: 'omit' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as { models?: Array<{ name?: string }> };
  return (j.models ?? []).map((m) => m.name ?? '').filter(Boolean);
}

export async function summarise(endpoint: string, model: string, prompt: string, signal?: AbortSignal, f: typeof fetch = fetch): Promise<string> {
  const origin = localEndpoint(endpoint);
  if (!origin) throw new Error('Local endpoint required');
  const r = await f(`${origin}/api/generate`, { redirect: 'error', credentials: 'omit', method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, prompt, stream: false }), signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as { response?: string };
  return (j.response ?? '').trim();
}
