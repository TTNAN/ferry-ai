/**
 * Recent captures. The current conversation stays under `ferryConversation`
 * (what Continue and Export use); every capture is also kept under its own
 * key with a small index, so taking a new chat no longer throws the last one
 * away. Pure module over a minimal storage interface, so it is unit-tested
 * without a browser.
 */
export const HISTORY_LIMIT = 10;
export const HISTORY_KEY = 'ferryHistory';
export const CURRENT_KEY = 'ferryConversation';
const convKey = (id: string) => `ferryConv:${id}`;

export interface HistoryEntry {
  id: string;
  title: string | null;
  platform: string;
  messageCount: number;
  exportedAt: string;
}

export interface KV {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

interface ConvLike {
  manifest: { conversationId: string; title?: string | null; sourcePlatform: string; messageCount: number; exportedAt?: string };
}

export async function readHistory(kv: KV): Promise<HistoryEntry[]> {
  const got = await kv.get(HISTORY_KEY);
  const list = got[HISTORY_KEY];
  return Array.isArray(list) ? (list as HistoryEntry[]) : [];
}

/** Save a capture as current and at the head of the history; drop the oldest past the limit. */
export async function saveCapture(kv: KV, conv: ConvLike, limit = HISTORY_LIMIT): Promise<HistoryEntry[]> {
  const m = conv.manifest;
  const entry: HistoryEntry = {
    id: m.conversationId,
    title: m.title ?? null,
    platform: m.sourcePlatform,
    messageCount: m.messageCount,
    exportedAt: m.exportedAt ?? new Date().toISOString(),
  };
  const prev = (await readHistory(kv)).filter((e) => e.id !== entry.id);
  const next = [entry, ...prev];
  const kept = next.slice(0, limit);
  const dropped = next.slice(limit).map((e) => convKey(e.id));
  await kv.set({ [CURRENT_KEY]: conv, [convKey(entry.id)]: conv, [HISTORY_KEY]: kept });
  if (dropped.length) await kv.remove(dropped);
  return kept;
}

/** Make an earlier capture the current one. Returns false when it is gone. */
export async function selectCapture(kv: KV, id: string): Promise<boolean> {
  const got = await kv.get(convKey(id));
  const conv = got[convKey(id)];
  if (!conv) return false;
  await kv.set({ [CURRENT_KEY]: conv });
  return true;
}
