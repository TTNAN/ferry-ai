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
  attachmentCount?: number;
  /** Rough token estimate of the readable transcript. */
  approxTokens?: number;
  /** The last platform this capture was ferried to. */
  ferriedTo?: string;
}

export interface KV {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

interface ConvLike {
  manifest: { conversationId: string; title?: string | null; sourcePlatform: string; messageCount: number; attachmentCount?: number; exportedAt?: string };
}

export async function readHistory(kv: KV): Promise<HistoryEntry[]> {
  const got = await kv.get(HISTORY_KEY);
  const list = got[HISTORY_KEY];
  return Array.isArray(list) ? (list as HistoryEntry[]) : [];
}

/** Save a capture as current and at the head of the history; drop the oldest past the limit. */
export async function saveCapture(kv: KV, conv: ConvLike, limit = HISTORY_LIMIT, approxTokens?: number): Promise<HistoryEntry[]> {
  const m = conv.manifest;
  const entry: HistoryEntry = {
    id: m.conversationId,
    title: m.title ?? null,
    platform: m.sourcePlatform,
    messageCount: m.messageCount,
    attachmentCount: m.attachmentCount ?? 0,
    exportedAt: m.exportedAt ?? new Date().toISOString(),
  };
  if (approxTokens !== undefined) entry.approxTokens = approxTokens;
  const prev = (await readHistory(kv)).filter((e) => e.id !== entry.id);
  const next = [entry, ...prev];
  const kept = next.slice(0, limit);
  const dropped = next.slice(limit).map((e) => convKey(e.id));
  await kv.set({ [CURRENT_KEY]: conv, [convKey(entry.id)]: conv, [HISTORY_KEY]: kept });
  if (dropped.length) await kv.remove(dropped);
  return kept;
}

/** Make an earlier capture the current one, and move it to the top. Returns false when it is gone. */
export async function selectCapture(kv: KV, id: string): Promise<boolean> {
  const got = await kv.get(convKey(id));
  const conv = got[convKey(id)];
  if (!conv) return false;
  const list = await readHistory(kv);
  const hit = list.find((e) => e.id === id);
  const reordered = hit ? [hit, ...list.filter((e) => e.id !== id)] : list;
  await kv.set({ [CURRENT_KEY]: conv, [HISTORY_KEY]: reordered });
  return true;
}

/** Remember where a capture was ferried to (shown in the recent list). */
export async function markFerried(kv: KV, id: string, target: string): Promise<void> {
  const list = await readHistory(kv);
  if (!list.some((e) => e.id === id)) return;
  await kv.set({ [HISTORY_KEY]: list.map((e) => (e.id === id ? { ...e, ferriedTo: target } : e)) });
}

/** Delete one capture. When it was current, the next newest becomes current (or none). */
export async function removeCapture(kv: KV, id: string): Promise<HistoryEntry[]> {
  const list = (await readHistory(kv)).filter((e) => e.id !== id);
  const cur = (await kv.get(CURRENT_KEY))[CURRENT_KEY] as ConvLike | undefined;
  await kv.remove(convKey(id));
  await kv.set({ [HISTORY_KEY]: list });
  if (cur?.manifest?.conversationId === id) {
    const nextId = list[0]?.id;
    const next = nextId ? (await kv.get(convKey(nextId)))[convKey(nextId)] : undefined;
    if (next) await kv.set({ [CURRENT_KEY]: next });
    else await kv.remove(CURRENT_KEY);
  }
  return list;
}

/** Delete every stored capture: the history, each body, and the current one. */
export async function clearHistory(kv: KV): Promise<void> {
  const list = await readHistory(kv);
  await kv.remove([HISTORY_KEY, CURRENT_KEY, ...list.map((e) => convKey(e.id))]);
}
