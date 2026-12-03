/**
 * @ferry/adapter-doubao - Doubao (doubao.com) adapter.
 * Extract: POST /im/chain/single (the page's own IM history API), paginated
 * back to the first message; DOM fallback with the page's real row selectors
 * (the chat list is virtualized, so the in-page scrape hook scrolls and
 * merges windows). The API shape is informed by these public sources -
 * thank you: yangzh.cn "不和虚拟列表较劲,也能导出豆包长对话" (2026-05-30),
 * greasyfork 601619 豆包会话文件下载器 (request/response envelope), and
 * github.com/5201213/doubao-free-api (message schema in exporter.py).
 * Branches and attachment binaries are not captured (recorded as missing
 * when referenced). Inject: shared archive upload + prompt.
 */
import { buildConversation, type AttachmentRef, type Conversation, type DomSelectors, type ExtractContext, type SimpleMessageInput } from '@ferry/core';

export { injectArchive as inject } from '@ferry/core';
export type { InjectHooks, InjectReport } from '@ferry/core';

export const id = 'doubao';

export function matches(url: string): boolean {
  return /^https:\/\/(www\.)?doubao\.com\//.test(url);
}

export function conversationIdFromUrl(url: string): string | null {
  const m = url.match(/\/chat\/([0-9a-z-]+)/i);
  return m ? m[1] : null;
}

/** Real rows/markers as of 2026-12 (greasyfork 578102). The list is virtualized. */
export const domSelectors: DomSelectors = {
  user: 'div.v_list_row:has([data-target-id*="message-box-target-id"])',
  assistant: 'div.v_list_row:has([data-copy-telemetry="right_click_copy"])',
};

interface RawBlock {
  block_type?: number;
  content?: Record<string, any>;
}

interface RawMessage {
  message_id?: string;
  user_type?: number;
  content_type?: number;
  content?: string;
  create_time?: string | number;
  index_in_conv?: string | number;
  content_block?: RawBlock[];
}

/** Text + attachment refs out of one raw IM message. Thinking blocks and
 *  image URLs stay in the raw layer only. */
export function mapDoubaoMessage(msg: RawMessage, n: number): SimpleMessageInput | null {
  const texts: string[] = [];
  const attachments: AttachmentRef[] = [];
  if (Array.isArray(msg.content_block)) {
    for (const block of msg.content_block) {
      const c = block?.content ?? {};
      if (block?.block_type === 10000) {
        const t = c.text_block?.text;
        if (typeof t === 'string' && t.trim()) texts.push(t);
      } else if (block?.block_type === 10052) {
        for (const att of c.attachment_block?.attachments ?? []) {
          if (att?.type === 3 && att?.file?.name) {
            attachments.push({ id: att.file.uri ?? att.file.name, filename: att.file.name, mimeType: 'application/octet-stream', byteSize: null });
          } else if (att?.type === 1 && att?.image) {
            const url = att.image?.image_ori?.url;
            const name = url ? (url.split('?')[0].split('/').pop() ?? 'image') : 'image';
            attachments.push({ id: url ?? name, filename: name, mimeType: 'image/*', byteSize: null });
          }
        }
      } else if (block?.block_type === 10056) {
        const f = c.reference_block?.file;
        if (f?.name) attachments.push({ id: f.uri ?? f.name, filename: f.name, mimeType: 'application/octet-stream', byteSize: null });
      }
    }
  }
  if (!texts.length && typeof msg.content === 'string' && msg.content.trim()) {
    try {
      const parsed = JSON.parse(msg.content);
      if (typeof parsed?.text === 'string' && parsed.text.trim()) texts.push(parsed.text);
      else texts.push(msg.content);
    } catch {
      texts.push(msg.content);
    }
  }
  const content = texts.join('\n').trim();
  if (!content && attachments.length === 0) return null;
  const ct = Number(msg.create_time ?? 0);
  return {
    id: msg.message_id ?? `m${n}`,
    role: msg.user_type === 1 ? 'user' : 'assistant',
    content,
    createdAt: ct > 0 ? new Date(ct * 1000).toISOString() : null,
    attachments,
  };
}

const IM_QUERY =
  'version_code=20800&language=zh&device_platform=web&doubao_device_platform=web&aid=497858&real_aid=497858&pkg_type=release_version&region=CN&sys_region=CN&samantha_web=1&web_platform=browser&use-olympus-account=1';

function chainBody(conversationId: string, anchor: number) {
  return {
    cmd: 3100,
    sequence_id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random().toString(16).slice(2)}`,
    channel: 2,
    version: '1',
    uplink_body: {
      pull_singe_chain_uplink_body: {
        conversation_id: conversationId,
        anchor_index: anchor,
        conversation_type: 3,
        direction: 1,
        limit: 50,
        ext: {},
        filter: { index_list: [] },
        evaluate_ab_params: '',
        evaluate_common_params: '',
        option: { lazy_load_strategy: 0 },
      },
    },
  };
}

/** Fetch the whole history, oldest page last, via the page's own IM API. */
export async function fetchAllMessages(fetchFn: typeof fetch, conversationId: string): Promise<RawMessage[]> {
  const all: RawMessage[] = [];
  let anchor = Number.MAX_SAFE_INTEGER;
  let minSeen = Infinity;
  for (let page = 0; page < 200; page++) {
    const res = await fetchFn(`/im/chain/single?${IM_QUERY}`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'content-type': 'application/json; encoding=utf-8',
        accept: 'application/json, text/plain, */*',
        'agw-js-conv': 'str',
      },
      body: JSON.stringify(chainBody(conversationId, anchor)),
    });
    if (!res.ok) throw new Error(`doubao IM API HTTP ${res.status}`);
    const data = await res.json();
    const msgs: RawMessage[] = data?.downlink_body?.pull_singe_chain_downlink_body?.messages ?? [];
    if (!msgs.length) break;
    all.push(...msgs);
    const idx = msgs.map((m) => Number(m.index_in_conv ?? 0)).filter((x) => x > 0);
    const mn = idx.length ? Math.min(...idx) : 0;
    if (!mn || mn >= minSeen || mn <= 1) break;
    minSeen = mn;
    anchor = mn - 1;
  }
  return all.sort((a, b) => Number(a.index_in_conv ?? 0) - Number(b.index_in_conv ?? 0));
}

export async function extract(ctx: ExtractContext): Promise<Conversation> {
  const convId = conversationIdFromUrl(ctx.url);
  const fetchFn = ctx.fetchFn ?? globalThis.fetch;
  if (convId && fetchFn) {
    try {
      const raw = await fetchAllMessages(fetchFn, convId);
      const messages = raw.map((m, i) => mapDoubaoMessage(m, i + 1)).filter((m): m is SimpleMessageInput => m !== null);
      // A 200 with no mappable messages means the shape changed: fall through to the page scrape.
      if (messages.length > 0) {
        const conv = await buildConversation({ sourcePlatform: id, conversationId: convId, messages });
        conv.raw = raw; // keep the platform's original messages verbatim
        conv.manifest.exportedAt = new Date().toISOString();
        return conv;
      }
    } catch { /* fall through */ }
  }
  if (ctx.domScrape) {
    const conv = await buildConversation({
      sourcePlatform: id,
      conversationId: convId ?? 'unknown',
      messages: await ctx.domScrape(domSelectors),
    });
    conv.manifest.exportedAt = new Date().toISOString();
    if (conv.messages.length > 0) return conv;
  }
  throw new Error('adapter-doubao: no messages could be read (API returned none and the page scrape found none). Scroll the chat once and retry.');
}
