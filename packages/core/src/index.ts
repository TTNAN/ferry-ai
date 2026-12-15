/**
 * @ferry/core - the .aictx interchange format.
 *
 * An .aictx archive is a zip:
 *   manifest.json          - version, source platform, counts, checksums
 *   messages/*.json        - one file per message (role, timestamp, parentId)
 *   branches/*.json        - non-mainline branches (regenerations, edit forks)
 *   attachments/*          - original files where downloadable
 *   attachments/index.json - every attachment, including ones that failed to
 *                            download (marked missing, never silently dropped)
 *   raw/source.json        - the platform's original payload, verbatim, when
 *                            the adapter can capture it: the guarantee that
 *                            mapping never silently drops an unknown field
 */

import { createZip } from './archive.js';
import { buildArchiveEntries, buildHandoffPrompt, type PromptLang } from './handoff.js';
import { buildTranscript } from './transcript.js';
export * from './archive.js';
export * from './handoff.js';
export * from './transcript.js';
export * from './preservation.js';
export * from './pick-file-input.js';
export * from './scroll-collect.js';
export * from './exporters.js';
export * from './reader.js';

export interface AttachmentRef {
  id: string;
  filename: string;
  mimeType: string;
  byteSize: number | null;
  /** Present when the bytes were captured; absent means the attachment is
   *  recorded but its content could not be fetched. Never silently dropped. */
  archivePath?: string;
  checksumSha256?: string;
  /** Where the page serves the file, when known (image src, download link).
   *  The extension uses it to fetch the bytes at capture time. */
  url?: string;
  /** Why the bytes cannot be carried, when the source itself says so (e.g. the
   *  platform removed the file). Shown in the receipt instead of the generic note. */
  missingReason?: string;
  /** The user left this file out of this transfer (selection). Listed, never sent. */
  excluded?: boolean;
}

export interface Message {
  id: string;
  parentId: string | null;
  role: 'user' | 'assistant' | 'system' | 'tool_call' | 'tool_result' | 'reasoning';
  content: string;
  /** Set when the readable layer had to change the source content (recap
   *  folding, markup cleanup, unsupported content type). The receipt reports
   *  the field as converted with this note; the original stays in raw. */
  conversionNote?: string;
  createdAt: string | null;
  model?: string;
  attachments: AttachmentRef[];
  checksumSha256: string;
}

export interface Branch {
  /** Message id where this branch forks from the main line. */
  forkAtMessageId: string;
  messages: Message[];
  kind: 'regeneration' | 'edit_fork' | 'other';
}

export interface Manifest {
  format: 'aictx';
  formatVersion: 1;
  sourcePlatform: string;
  conversationId: string;
  title: string | null;
  messageCount: number;
  attachmentCount: number;
  missingAttachmentCount: number;
  exportedAt: string;
}

export interface ConversationOmission {
  /** What was deliberately left out of the readable layer, e.g. reasoning_recap. */
  kind: string;
  count: number;
  /** Bilingual why/where, shown on the receipt. */
  detail: string;
}

export interface Conversation {
  manifest: Manifest;
  messages: Message[];
  branches: Branch[];
  /** Source items deliberately excluded from the readable layer (e.g.
   *  thinking-recap nodes). Never silent: the receipt lists every omission,
   *  and the items stay in raw when a raw layer exists. */
  omissions?: ConversationOmission[];
  /** The source platform's original payload, kept verbatim when the adapter
   *  can capture it. Mapping can drop fields a schema does not know yet;
   *  raw is the guarantee that nothing is silently lost. Archived as
   *  raw/source.json. */
  raw?: unknown;
  /** Attachment files captured from the page, base64 by their archivePath
   *  (kept as text so the conversation survives JSON storage). Archived as
   *  attachments/<file>. */
  files?: Record<string, string>;
}

export interface VerifyReport {
  ok: boolean;
  expectedMessages: number;
  foundMessages: number;
  expectedAttachments: number;
  foundAttachments: number;
  mismatches: string[];
}

/**
 * Verify that a (re-)extracted conversation matches its manifest.
 * This is the code path behind the "42 messages, 3 attachments, verified"
 * badge: the diff is computed, never asserted.
 */
export function verifyAgainstManifest(conv: Conversation): VerifyReport {
  const mismatches: string[] = [];
  if (conv.messages.length !== conv.manifest.messageCount) {
    mismatches.push(
      `message count: expected ${conv.manifest.messageCount}, found ${conv.messages.length}`,
    );
  }
  const attachments = conv.messages.flatMap((m) => m.attachments);
  if (attachments.length !== conv.manifest.attachmentCount) {
    mismatches.push(
      `attachment count: expected ${conv.manifest.attachmentCount}, found ${attachments.length}`,
    );
  }
  for (const m of conv.messages) {
    if (!m.id) mismatches.push('message without id');
  }
  return {
    ok: mismatches.length === 0,
    expectedMessages: conv.manifest.messageCount,
    foundMessages: conv.messages.length,
    expectedAttachments: conv.manifest.attachmentCount,
    foundAttachments: attachments.length,
    mismatches,
  };
}

/** Stable SHA-256 over a message's content, used for round-trip diffs. */
export async function hashContent(content: string): Promise<string> {
  return hashBytes(new TextEncoder().encode(content));
}

/** SHA-256 hex of raw bytes (attachment files). */
export async function hashBytes(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data as unknown as ArrayBuffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Minimal input a DOM scrape or simple API mapping produces. */
export interface SimpleMessageInput {
  id?: string;
  parentId?: string | null;
  role: Message['role'];
  content: string;
  createdAt?: string | null;
  attachments?: AttachmentRef[];
}

/** Build a single-mainline .aictx conversation (no branches). */
export async function buildConversation(opts: {
  sourcePlatform: string;
  conversationId: string;
  title?: string | null;
  messages: SimpleMessageInput[];
  raw?: unknown;
}): Promise<Conversation> {
  const messages: Message[] = [];
  for (let i = 0; i < opts.messages.length; i++) {
    const m = opts.messages[i];
    messages.push({
      id: m.id ?? `m${i + 1}`,
      parentId: m.parentId !== undefined ? m.parentId : i === 0 ? null : `m${i}`,
      role: m.role,
      content: m.content,
      createdAt: m.createdAt ?? null,
      attachments: m.attachments ?? [],
      checksumSha256: await hashContent(m.content),
    });
  }
  const attachments = messages.flatMap((m) => m.attachments);
  return {
    manifest: {
      format: 'aictx',
      formatVersion: 1,
      sourcePlatform: opts.sourcePlatform,
      conversationId: opts.conversationId,
      title: opts.title ?? null,
      messageCount: messages.length,
      attachmentCount: attachments.length,
      missingAttachmentCount: attachments.filter((a) => !a.archivePath).length,
      exportedAt: new Date(0).toISOString(),
    },
    messages,
    branches: [],
    ...(opts.raw !== undefined ? { raw: opts.raw } : {}),
  };
}

export interface InjectHooks {
  /**
   * Hand the file to the page. With a transcript, `extras` are the captured
   * attachment files: upload them alongside when the site takes several files,
   * and return the names that went (true alone means none of them did).
   */
  uploadArchive?: (filename: string, bytes: Uint8Array, extras?: Array<{ name: string; bytes: Uint8Array; type: string }>) => Promise<boolean | { ok: boolean; extras: string[] }>;
  pastePrompt?: (text: string) => Promise<boolean>;
  /**
   * After a file is handed to the page, check whether the site accepted it.
   * false = the site showed an upload failure (e.g. guest users cannot upload);
   * Ferry then places the full transcript inline instead of reporting success.
   */
  verifyUpload?: (filename: string) => Promise<boolean>;
}

export interface InjectReport {
  ok: boolean;
  /** Which payload was handed over: the zip archive or a transcript file. */
  formatUsed: 'zip' | 'transcript-md' | 'transcript-txt' | 'paste';
  archiveUploaded: boolean;
  /** The file was handed over but the site rejected it (or no upload input took it); the transcript went inline. */
  uploadFailed?: boolean;
  promptPlaced: boolean;
  deliveredMessages: number;
  undeliverableAttachments: string[];
}

/**
 * Shared web-target inject: upload the .aictx archive as a file, then place
 * the handoff prompt in the composer. The user presses send themselves.
 */
export type InjectFormat = 'zip' | 'transcript-md' | 'transcript-txt';

/**
 * Place the archive (or transcript) and the handoff prompt into a target
 * composer. The raw layer stays out unless includeRaw is set: it can hold
 * fields the readable layer never shows, and the target AI does not need it.
 */
export async function injectArchive(conv: Conversation, hooks: InjectHooks, format: InjectFormat = 'zip', lang: PromptLang = 'bi', includeRaw = false): Promise<InjectReport> {
  if (!includeRaw) conv = { ...conv, raw: undefined };
  let filename: string;
  let bytes: Uint8Array;
  let prompt: string;
  const all = conv.messages.flatMap((m) => m.attachments);
  let extras: Array<{ name: string; bytes: Uint8Array; type: string }> = [];
  if (format === 'zip') {
    filename = `${conv.manifest.conversationId}.aictx.zip`;
    bytes = createZip(buildArchiveEntries(conv));
  } else {
    const ext = format === 'transcript-txt' ? '.txt' : '.md';
    filename = `${conv.manifest.conversationId}.transcript${ext}`;
    bytes = new TextEncoder().encode(buildTranscript(conv));
    // The site will not take the zip: offer the captured files on their own, next to the transcript.
    extras = all
      .filter((a) => a.archivePath && conv.files?.[a.archivePath])
      .map((a) => ({ name: a.filename, bytes: base64ToBytes(conv.files![a.archivePath!]), type: a.mimeType }));
  }
  const up = hooks.uploadArchive ? await hooks.uploadArchive(filename, bytes, extras.length ? extras : undefined) : false;
  let archiveUploaded = typeof up === 'boolean' ? up : up.ok;
  const sentAlongside = typeof up === 'object' && up.ok ? up.extras : [];
  // A zip carries every captured file; a transcript carries those uploaded alongside; a paste carries names alone.
  const delivered = (a: AttachmentRef) => (format === 'zip' ? Boolean(a.archivePath) : sentAlongside.includes(a.filename));
  const undeliverableAttachments = all.filter((a) => !delivered(a)).map((a) => a.filename);
  prompt = format === 'zip' ? buildHandoffPrompt(conv, 'archive', filename, lang) : buildHandoffPrompt(conv, 'transcript', filename, lang, sentAlongside);
  if (archiveUploaded && hooks.verifyUpload) archiveUploaded = await hooks.verifyUpload(filename);
  if (!archiveUploaded) {
    // The file never reached the target AI: never report success with a prompt
    // that points at a missing attachment. Put the whole transcript inline.
    const text = `${buildHandoffPrompt(conv, 'inline', undefined, lang)}\n\n${buildTranscript(conv)}`;
    const placed = hooks.pastePrompt ? await hooks.pastePrompt(text) : false;
    return { ok: placed, formatUsed: 'paste', archiveUploaded: false, uploadFailed: true, promptPlaced: placed, deliveredMessages: conv.manifest.messageCount, undeliverableAttachments: conv.messages.flatMap((m) => m.attachments).map((a) => a.filename) };
  }
  const promptPlaced = hooks.pastePrompt ? await hooks.pastePrompt(prompt) : false;
  return {
    ok: archiveUploaded && promptPlaced,
    formatUsed: format,
    archiveUploaded,
    promptPlaced,
    deliveredMessages: conv.manifest.messageCount,
    undeliverableAttachments,
  };
}

export interface DomSelectors {
  user: string;
  assistant: string;
  /** Element that holds a whole turn (text plus file cards), when the text
   *  selectors match only part of it. Attachments are looked for there. */
  turn?: string;
}

export interface ExtractContext {
  url: string;
  fetchFn?: typeof fetch;
  /** In-page DOM scrape hook (extension content script supplies this). */
  domScrape?: (selectors: DomSelectors) => SimpleMessageInput[] | Promise<SimpleMessageInput[]>;
}

/** Base64 <-> bytes, for attachment files kept inside a stored conversation. */
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Recount the manifest after attachments gained or lost their files. */
export function refreshAttachmentCounts(conv: Conversation): void {
  const all = conv.messages.flatMap((m) => m.attachments);
  conv.manifest.attachmentCount = all.length;
  conv.manifest.missingAttachmentCount = all.filter((a) => !a.archivePath).length;
}
