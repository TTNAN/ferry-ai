/**
 * @ferry/adapter-chatgpt - ChatGPT web adapter for Ferry.
 *
 * Read path: the page's own backend API (GET /backend-api/conversation/{id}),
 * called from the user's logged-in tab at the user's click. Local only; the
 * data never leaves the browser except into the target the user picks.
 *
 * Mapping notes (from observed export/backend-api shapes):
 * - conversation.mapping is a tree of nodes; the main line is the path you
 *   reach by walking `parent` links from `current_node` to the root.
 * - every other leaf's path, cut at the fork point, is a branch
 *   (regenerations and edit forks).
 * - content.content_type 'text' / 'multimodal_text': parts are strings or
 *   { content_type: 'asset_pointer', asset_pointer } objects.
 * - message.metadata.attachments carries uploaded-file descriptors.
 * - metadata.is_visually_hidden_from_conversation marks injected context.
 * - content_type 'reasoning_recap' (the "thought for N seconds" recap) is not
 *   a conversation turn: it maps to a reasoning-role message with the recap
 *   text, never to an empty assistant ghost. Other non-text types keep a
 *   disclosed placeholder; the original always stays in raw.
 * - the apps serialize render markup into message text (`<text ...>` spans,
 *   `<Cite refs/>` search-citation markers). The readable layer cleans these
 *   to plain text and discloses the cleanup via conversionNote; raw keeps
 *   the verbatim string, including the citation sources.
 */
import {
  hashContent,
  type AttachmentRef,
  type Branch,
  type Conversation,
  type Manifest,
  type Message,
} from '@ferry/core';

export interface AdapterContext {
  url: string;
  /** Injected fetch so tests never touch the network. Defaults to global fetch. */
  fetchFn?: typeof fetch;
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

export function conversationIdFromUrl(url: string): string | null {
  const m = url.match(/\/c\/([0-9a-f-]{36})/i) ?? url.match(/\/c\/([0-9a-z-]+)/i);
  return m ? m[1] : null;
}

interface RawNode {
  id: string;
  parent: string | null;
  children: string[];
  message: {
    id: string;
    author?: { role?: string };
    create_time?: number | null;
    content?: {
      content_type?: string;
      parts?: Array<string | { content_type?: string; asset_pointer?: string }>;
      /** reasoning_recap and some other types carry a plain string here. */
      content?: string;
    };
    metadata?: {
      model_slug?: string;
      is_visually_hidden_from_conversation?: boolean;
      attachments?: Array<{ id?: string; name?: string; mime_type?: string; size?: number }>;
    };
  } | null;
}

interface RawConversation {
  title?: string;
  conversation_id?: string;
  current_node?: string;
  mapping: Record<string, RawNode>;
}

/**
 * Clean the apps' render markup out of message text for the readable layer:
 * `<text color=...>...</text>` spans unwrap to their inner text and
 * `<Cite refs={...}/>` search-citation markers are removed (the sources they
 * point to live only in the raw payload). Counts are returned so the caller
 * can disclose exactly what changed.
 */
export function cleanAppMarkup(text: string): { text: string; textTags: number; citeMarkers: number } {
  let textTags = 0;
  let citeMarkers = 0;
  let out = text.replace(/<Cite\b[^>]*?(?:\/>|>[\s\S]*?<\/Cite>)/g, () => {
    citeMarkers++;
    return '';
  });
  let prev: string;
  do {
    prev = out;
    out = out.replace(/<text\b[^>]*>([\s\S]*?)<\/text>/g, (_m, inner: string) => {
      textTags++;
      return inner;
    });
  } while (out !== prev);
  return { text: out, textTags, citeMarkers };
}

function roleOf(raw: RawNode['message']): Message['role'] {
  const r = raw?.author?.role;
  if (r === 'user' || r === 'assistant' || r === 'system') return r;
  if (r === 'tool') return 'tool_result';
  return 'assistant';
}

async function mapNode(node: RawNode): Promise<Message | null> {
  const raw = node.message;
  if (!raw || !raw.content) return null; // structural node (root)
  const contentType = raw.content.content_type ?? 'text';
  const parts = raw.content.parts ?? [];
  const textParts: string[] = [];
  const attachments: AttachmentRef[] = [];
  for (const p of parts) {
    if (typeof p === 'string') textParts.push(p);
    else if (p && typeof p === 'object' && p.content_type === 'asset_pointer' && p.asset_pointer) {
      attachments.push({
        id: p.asset_pointer,
        filename: p.asset_pointer.replace(/^.*\//, ''),
        mimeType: 'application/octet-stream',
        byteSize: null,
      });
    }
  }
  for (const a of raw.metadata?.attachments ?? []) {
    attachments.push({
      id: a.id ?? a.name ?? 'unknown',
      filename: a.name ?? 'attachment',
      mimeType: a.mime_type ?? 'application/octet-stream',
      byteSize: a.size ?? null,
    });
  }
  let content = textParts.join('\n');
  if (content.length === 0 && typeof raw.content.content === 'string') {
    content = raw.content.content;
  }
  let role: Message['role'] = raw.metadata?.is_visually_hidden_from_conversation ? 'system' : roleOf(raw);
  const notes: string[] = [];
  if (contentType === 'reasoning_recap') {
    // The "thought for N seconds" recap is not a conversation turn. Keep it
    // as a reasoning-role message with its real text so the archive never
    // gains an empty assistant ghost; the receipt reports it as converted.
    role = 'reasoning';
    notes.push(
      '思考摘要(reasoning_recap)已转为 reasoning 角色消息 / reasoning recap converted to a reasoning message; original kept in raw layer',
    );
  } else if (contentType !== 'text' && contentType !== 'multimodal_text') {
    if (content.length === 0) {
      content = `[Ferry: 未转换的内容类型 ${contentType} / content type not converted; original kept in raw layer]`;
    }
    notes.push(
      `内容类型 ${contentType} 不是普通文本 / non-text content type; original kept in raw layer`,
    );
  }
  const cleaned = cleanAppMarkup(content);
  if (cleaned.textTags > 0) {
    notes.push('界面渲染标签已清理为纯文本 / app render markup cleaned to plain text');
  }
  if (cleaned.citeMarkers > 0) {
    notes.push(
      `${cleaned.citeMarkers} 处搜索引用标记已移除,引用来源仅保留在 raw 层 / search citation marker(s) removed; cited sources kept only in raw layer`,
    );
  }
  if (notes.length > 0) content = cleaned.text;
  const checksumSha256 = await hashContent(content);
  return {
    id: raw.id ?? node.id,
    parentId: node.parent,
    role,
    content,
    createdAt: raw.create_time ? new Date(raw.create_time * 1000).toISOString() : null,
    model: raw.metadata?.model_slug,
    attachments,
    checksumSha256,
    ...(notes.length > 0 ? { conversionNote: notes.join('; ') } : {}),
  };
}

/** Walk from `current_node` up to the root; returns messages oldest-first. */
async function mainLine(mapping: Record<string, RawNode>, currentNode: string): Promise<Message[]> {
  const chain: RawNode[] = [];
  let cur: string | null = currentNode;
  while (cur && mapping[cur]) {
    chain.unshift(mapping[cur]);
    cur = mapping[cur].parent;
  }
  const out: Message[] = [];
  for (const n of chain) {
    const m = await mapNode(n);
    if (m) out.push(m);
  }
  return out;
}

/** Every leaf that is not on the main line defines one branch, cut at its fork. */
async function branches(mapping: Record<string, RawNode>, mainIds: Set<string>): Promise<Branch[]> {
  const leaves = Object.values(mapping).filter((n) => n.message && (n.children ?? []).length === 0);
  const out: Branch[] = [];
  for (const leaf of leaves) {
    if (mainIds.has(leaf.id)) continue;
    const chain: RawNode[] = [];
    let cur: RawNode | undefined = leaf;
    let forkAt: string | null = null;
    while (cur) {
      if (mainIds.has(cur.id)) {
        forkAt = cur.id;
        break;
      }
      chain.unshift(cur);
      cur = cur.parent ? mapping[cur.parent] : undefined;
    }
    const msgs: Message[] = [];
    for (const n of chain) {
      const m = await mapNode(n);
      if (m) msgs.push(m);
    }
    if (msgs.length && forkAt) out.push({ forkAtMessageId: forkAt, messages: msgs, kind: 'other' });
  }
  return out;
}

/** Map a raw backend-api / export conversation JSON to .aictx. */
export async function mapChatGptConversation(raw: RawConversation): Promise<Conversation> {
  const currentNode = raw.current_node ?? Object.keys(raw.mapping).find((k) => (raw.mapping[k].children ?? []).length === 0);
  if (!currentNode) throw new Error('adapter-chatgpt: no current_node in conversation');
  const messages = await mainLine(raw.mapping, currentNode);
  const mainIds = new Set(messages.map((m) => m.id));
  const brs = await branches(raw.mapping, mainIds);
  const attachments = messages.flatMap((m) => m.attachments);
  const manifest: Manifest = {
    format: 'aictx',
    formatVersion: 1,
    sourcePlatform: 'chatgpt',
    conversationId: raw.conversation_id ?? currentNode,
    title: raw.title ?? null,
    messageCount: messages.length,
    attachmentCount: attachments.length,
    missingAttachmentCount: attachments.filter((a) => !a.archivePath).length,
    exportedAt: new Date(0).toISOString(), // caller overrides; deterministic for tests
  };
  return { manifest, messages, branches: brs };
}

/**
 * Extract the currently open conversation in a ChatGPT tab.
 * Runs in the page context with the user's own session (credentials: include).
 */
export async function extract(ctx: AdapterContext): Promise<Conversation> {
  const idFromUrl = conversationIdFromUrl(ctx.url);
  if (!idFromUrl) throw new Error('adapter-chatgpt: no conversation id in URL (open a chat first)');
  const fetchFn = ctx.fetchFn ?? globalThis.fetch;
  if (!fetchFn) throw new Error('adapter-chatgpt: fetch is unavailable in this context');
  // ChatGPT's backend-api requires the session access token as a Bearer
  // header; cookies alone get a 401. Fetch it the same way the page does.
  const sessionRes = await fetchFn('/api/auth/session', {
    credentials: 'include',
    headers: { accept: 'application/json' },
  });
  if (!sessionRes.ok) throw new Error(`adapter-chatgpt: /api/auth/session returned ${sessionRes.status} (logged in?)`);
  const session = (await sessionRes.json()) as { accessToken?: string };
  if (!session.accessToken) throw new Error('adapter-chatgpt: no accessToken in session (logged in?)');
  const res = await fetchFn(`/backend-api/conversation/${idFromUrl}`, {
    credentials: 'include',
    headers: { accept: 'application/json', authorization: `Bearer ${session.accessToken}` },
  });
  if (!res.ok) throw new Error(`adapter-chatgpt: backend-api returned ${res.status}`);
  const raw = (await res.json()) as RawConversation;
  const conv = await mapChatGptConversation(raw);
  conv.raw = raw; // keep the platform's original payload; mapping may not know every field
  conv.manifest.exportedAt = new Date().toISOString();
  return conv;
}

export async function inject(_conv: Conversation, _ctx: AdapterContext): Promise<InjectReport> {
  // TODO(v0.1 follow-up): composer upload + handoff prompt.
  throw new Error('adapter-chatgpt: inject() not implemented yet');
}
