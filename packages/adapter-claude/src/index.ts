/**
 * @ferry/adapter-claude - Claude.ai web adapter for Ferry.
 *
 * Extract: GET /api/organizations then
 *   /api/organizations/{org}/chat_conversations/{id}?tree=True,
 * in the page context with the user's own session (credentials: include).
 * chat_messages carry parent_message_uuid; the main line is the chain from
 * current_leaf_message_uuid (or the last message) up to the root, every
 * other leaf is a branch. content blocks: text / thinking / tool_use /
 * tool_result; uploaded files live on message.attachments / message.files.
 *
 * Inject: build the .aictx zip + handoff prompt, upload the archive as a
 * file and place the prompt in the composer. Web injection is reference
 * material, not real chat history. DOM/upload mechanics are injected so
 * tests never touch a page.
 */
import {
  buildArchiveEntries,
  buildHandoffPrompt,
  createZip,
  hashContent,
  type AttachmentRef,
  type Branch,
  type Conversation,
  type Manifest,
  type Message,
} from '@ferry/core';

export interface AdapterContext {
  url: string;
  fetchFn?: typeof fetch;
}

export interface InjectHooks {
  uploadArchive?: (filename: string, bytes: Uint8Array) => Promise<boolean>;
  pastePrompt?: (text: string) => Promise<boolean>;
}

export interface InjectReport {
  ok: boolean;
  archiveUploaded: boolean;
  promptPlaced: boolean;
  deliveredMessages: number;
  undeliverableAttachments: string[];
}

export const id = 'claude';

export function matches(url: string): boolean {
  return /^https:\/\/claude\.ai\//.test(url);
}

export function conversationIdFromUrl(url: string): string | null {
  const m = url.match(/\/chat\/([0-9a-f-]{36})/i) ?? url.match(/\/chat\/([0-9a-z-]+)/i);
  return m ? m[1] : null;
}

interface RawBlock { type?: string; text?: string }
interface RawMessage {
  uuid: string;
  sender?: string;
  text?: string;
  content?: RawBlock[];
  created_at?: string | null;
  parent_message_uuid?: string | null;
  attachments?: Array<{ id?: string; file_name?: string; file_type?: string; file_size?: number }>;
  files?: Array<{ uuid?: string; file_name?: string }>;
}
interface RawConversation {
  uuid?: string;
  name?: string;
  current_leaf_message_uuid?: string;
  chat_messages: RawMessage[];
}

const ROOT_PARENT = '00000000-0000-0000-0000-000000000000';

function roleOf(sender?: string): Message['role'] {
  if (sender === 'human') return 'user';
  if (sender === 'assistant') return 'assistant';
  if (sender === 'tool') return 'tool_result';
  return 'assistant';
}

async function mapMessage(raw: RawMessage): Promise<Message> {
  let content = raw.text ?? '';
  if (!content && raw.content) {
    content = raw.content.filter((b) => b.type === 'text' && b.text).map((b) => b.text as string).join('\n');
  }
  const attachments: AttachmentRef[] = [];
  for (const a of raw.attachments ?? []) {
    attachments.push({ id: a.id ?? a.file_name ?? 'unknown', filename: a.file_name ?? 'attachment', mimeType: a.file_type ?? 'application/octet-stream', byteSize: a.file_size ?? null });
  }
  for (const f of raw.files ?? []) {
    attachments.push({ id: f.uuid ?? f.file_name ?? 'unknown', filename: f.file_name ?? 'file', mimeType: 'application/octet-stream', byteSize: null });
  }
  return {
    id: raw.uuid,
    parentId: raw.parent_message_uuid && raw.parent_message_uuid !== ROOT_PARENT ? raw.parent_message_uuid : null,
    role: roleOf(raw.sender),
    content,
    createdAt: raw.created_at ?? null,
    attachments,
    checksumSha256: await hashContent(content),
  };
}

export async function mapClaudeConversation(raw: RawConversation): Promise<Conversation> {
  const byId = new Map(raw.chat_messages.map((m) => [m.uuid, m]));
  const childCount = new Map<string, number>();
  for (const m of raw.chat_messages) {
    const p = m.parent_message_uuid;
    if (p && p !== ROOT_PARENT) childCount.set(p, (childCount.get(p) ?? 0) + 1);
  }
  const leafId = raw.current_leaf_message_uuid ?? raw.chat_messages[raw.chat_messages.length - 1]?.uuid;
  if (!leafId) throw new Error('adapter-claude: empty conversation');
  const chain: RawMessage[] = [];
  let cur: RawMessage | undefined = byId.get(leafId);
  while (cur) {
    chain.unshift(cur);
    const p: string | null | undefined = cur.parent_message_uuid;
    cur = p && p !== ROOT_PARENT ? byId.get(p) : undefined;
  }
  const messages: Message[] = [];
  for (const m of chain) messages.push(await mapMessage(m));
  const mainIds = new Set(messages.map((m) => m.id));
  const branches: Branch[] = [];
  for (const m of raw.chat_messages) {
    if ((childCount.get(m.uuid) ?? 0) > 0 || mainIds.has(m.uuid)) continue;
    const bchain: RawMessage[] = [];
    let forkAt: string | null = null;
    let c: RawMessage | undefined = m;
    while (c) {
      if (mainIds.has(c.uuid)) { forkAt = c.uuid; break; }
      bchain.unshift(c);
      const p: string | null | undefined = c.parent_message_uuid;
      c = p && p !== ROOT_PARENT ? byId.get(p) : undefined;
    }
    const bmsgs: Message[] = [];
    for (const bm of bchain) bmsgs.push(await mapMessage(bm));
    if (bmsgs.length && forkAt) branches.push({ forkAtMessageId: forkAt, messages: bmsgs, kind: 'other' });
  }
  const attachments = messages.flatMap((m) => m.attachments);
  const manifest: Manifest = {
    format: 'aictx',
    formatVersion: 1,
    sourcePlatform: 'claude',
    conversationId: raw.uuid ?? leafId,
    title: raw.name ?? null,
    messageCount: messages.length,
    attachmentCount: attachments.length,
    missingAttachmentCount: attachments.filter((a) => !a.archivePath).length,
    exportedAt: new Date(0).toISOString(),
  };
  return { manifest, messages, branches };
}

export async function extract(ctx: AdapterContext): Promise<Conversation> {
  const convId = conversationIdFromUrl(ctx.url);
  if (!convId) throw new Error('adapter-claude: no conversation id in URL (open a chat first)');
  const fetchFn = ctx.fetchFn ?? globalThis.fetch;
  if (!fetchFn) throw new Error('adapter-claude: fetch is unavailable in this context');
  const orgsRes = await fetchFn('/api/organizations', { credentials: 'include', headers: { accept: 'application/json' } });
  if (!orgsRes.ok) throw new Error(`adapter-claude: /api/organizations returned ${orgsRes.status}`);
  const orgs = (await orgsRes.json()) as Array<{ uuid: string }>;
  if (!orgs.length) throw new Error('adapter-claude: no organizations on this account');
  const res = await fetchFn(`/api/organizations/${orgs[0].uuid}/chat_conversations/${convId}?tree=True`, {
    credentials: 'include',
    headers: { accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`adapter-claude: chat_conversations returned ${res.status}`);
  const raw = (await res.json()) as RawConversation;
  const conv = await mapClaudeConversation(raw);
  conv.manifest.exportedAt = new Date().toISOString();
  return conv;
}

/**
 * Inject a conversation into the open Claude chat: upload the .aictx archive
 * as a file, then place the handoff prompt in the composer. The user presses
 * send themselves. Reference material, not real history.
 */
export async function inject(conv: Conversation, hooks: InjectHooks): Promise<InjectReport> {
  const zip = createZip(buildArchiveEntries(conv));
  const prompt = buildHandoffPrompt(conv);
  const filename = `${conv.manifest.conversationId}.aictx.zip`;
  const archiveUploaded = hooks.uploadArchive ? await hooks.uploadArchive(filename, zip) : false;
  const promptPlaced = hooks.pastePrompt ? await hooks.pastePrompt(prompt) : false;
  return {
    ok: archiveUploaded && promptPlaced,
    archiveUploaded,
    promptPlaced,
    deliveredMessages: conv.manifest.messageCount,
    undeliverableAttachments: conv.messages
      .flatMap((m) => m.attachments)
      .filter((a) => !a.archivePath)
      .map((a) => a.filename),
  };
}
