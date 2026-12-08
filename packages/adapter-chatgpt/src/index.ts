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
 *   a conversation turn: it is left out of the readable layer (receiving AIs
 *   read empty or recap-only turns as broken messages), disclosed on the
 *   receipt as an omission, and kept verbatim in raw. The parent chain is
 *   spliced so kept messages still link up. Other non-text types keep a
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
  const role: Message['role'] = raw.metadata?.is_visually_hidden_from_conversation ? 'system' : roleOf(raw);
  const notes: string[] = [];
  if (contentType !== 'text' && contentType !== 'multimodal_text') {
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

/** True for nodes that are not conversation turns (thinking recaps). */
function isOmittedNode(node: RawNode): boolean {
  return node.message?.content?.content_type === 'reasoning_recap';
}

/**
 * Map a chain of raw nodes to messages, skipping omitted (recap) nodes and
 * splicing parentId links so kept messages still form a connected chain.
 */
async function mapChain(chain: RawNode[], skippedParents: Map<string, string | null>): Promise<Message[]> {
  const out: Message[] = [];
  let lastKeptId: string | null = null;
  for (const n of chain) {
    if (isOmittedNode(n)) {
      skippedParents.set(n.id, n.parent);
      continue;
    }
    const m = await mapNode(n);
    if (!m) continue;
    if (m.parentId && skippedParents.has(m.parentId)) {
      // Walk up through skipped nodes to the nearest kept ancestor.
      let p: string | null = m.parentId;
      while (p && skippedParents.has(p)) p = skippedParents.get(p) ?? null;
      m.parentId = p ?? lastKeptId;
    }
    out.push(m);
    lastKeptId = m.id;
  }
  return out;
}

/** Walk from `current_node` up to the root; returns messages oldest-first. */
async function mainLine(mapping: Record<string, RawNode>, currentNode: string, skippedParents: Map<string, string | null>): Promise<Message[]> {
  const chain: RawNode[] = [];
  let cur: string | null = currentNode;
  while (cur && mapping[cur]) {
    chain.unshift(mapping[cur]);
    cur = mapping[cur].parent;
  }
  return mapChain(chain, skippedParents);
}

/** Every leaf that is not on the main line defines one branch, cut at its fork. */
async function branches(mapping: Record<string, RawNode>, mainIds: Set<string>, skippedParents: Map<string, string | null>): Promise<Branch[]> {
  const leaves = Object.values(mapping).filter((n) => n.message && !isOmittedNode(n) && (n.children ?? []).every((c) => isOmittedNode(mapping[c]) || !mapping[c]?.message));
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
    const msgs = await mapChain(chain, skippedParents);
    if (msgs.length && forkAt) out.push({ forkAtMessageId: forkAt, messages: msgs, kind: 'other' });
  }
  return out;
}

/** Count omitted (non-turn) nodes for the receipt, main line and branches. */
function countOmitted(mapping: Record<string, RawNode>): number {
  return Object.values(mapping).filter((n) => isOmittedNode(n)).length;
}

/** Map a raw backend-api / export conversation JSON to .aictx. */
export async function mapChatGptConversation(raw: RawConversation): Promise<Conversation> {
  const currentNode = raw.current_node ?? Object.keys(raw.mapping).find((k) => (raw.mapping[k].children ?? []).length === 0);
  if (!currentNode) throw new Error('adapter-chatgpt: no current_node in conversation');
  const skippedParents = new Map<string, string | null>();
  const messages = await mainLine(raw.mapping, currentNode, skippedParents);
  const mainIds = new Set(messages.map((m) => m.id));
  const brs = await branches(raw.mapping, mainIds, skippedParents);
  const omittedCount = countOmitted(raw.mapping);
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
  return {
    manifest,
    messages,
    branches: brs,
    ...(omittedCount > 0
      ? {
          omissions: [
            {
              kind: 'reasoning_recap',
              count: omittedCount,
              detail:
                '思考摘要(“想了 N 秒”类节点)不是对话轮次,未收录进可读层;原文在 raw 层保留 / thinking recaps are not conversation turns: excluded from the readable layer, kept verbatim in raw',
            },
          ],
        }
      : {}),
  };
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
  lastSession = { token: session.accessToken, conversationId: idFromUrl };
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

let lastSession: { token: string; conversationId: string } | null = null;

/** The file id inside an attachment reference: "file-service://file-abc", "sediment://file_abc" or a bare "file-abc". */
export function fileIdOf(ref: string): string | null {
  const tail = ref.includes('://') ? ref.slice(ref.indexOf('://') + 3) : ref;
  const m = tail.match(/^(file[-_][A-Za-z0-9_-]+)$/);
  return m ? m[1] : null;
}

/**
 * Where to download an attachment the conversation only names: ask the files
 * API (with the session from the last extract) for its signed download URL.
 */
export async function resolveAttachmentUrl(a: AttachmentRef, fetchFn: typeof fetch = globalThis.fetch): Promise<string | null> {
  const fileId = fileIdOf(a.id);
  if (!fileId || !lastSession) return null;
  const headers = { accept: 'application/json', authorization: `Bearer ${lastSession.token}` };
  const paths = [
    `/backend-api/files/download/${fileId}?conversation_id=${encodeURIComponent(lastSession.conversationId)}&inline=false`,
    `/backend-api/files/${fileId}/download`,
  ];
  for (const path of paths) {
    try {
      const res = await fetchFn(path, { credentials: 'include', headers });
      if (!res.ok) continue;
      const j = (await res.json()) as { download_url?: string; file_name?: string; status?: string };
      if (j.download_url) {
        if (j.file_name && !a.filename.includes('.')) a.filename = j.file_name;
        return new URL(j.download_url, 'https://chatgpt.com').href;
      }
    } catch {
      /* try the next endpoint */
    }
  }
  return null;
}

export async function inject(_conv: Conversation, _ctx: AdapterContext): Promise<InjectReport> {
  // TODO(v0.1 follow-up): composer upload + handoff prompt.
  throw new Error('adapter-chatgpt: inject() not implemented yet');
}
