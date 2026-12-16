/**
 * Delivering a conversation into a target AI's page, and reporting honestly
 * what happened.
 *
 * Delivery tries, in order: the full .aictx zip, a Markdown transcript, a
 * plain-text transcript, then the transcript as text in the composer. A
 * format the site refuses moves on to the next; a site that refuses files
 * altogether (signed out, plan without uploads) goes straight to text. Ferry
 * never presses send.
 *
 * The report keeps three stages apart: what was read from the source, what
 * was saved in the local archive, and what reached the target page. Each
 * attachment carries its own state. A file sitting in an <input type=file>
 * is only "submitted"; it becomes "accepted" when the page shows it attached
 * without an error. Neither means the target model has read it, and the UI
 * says so.
 */
import {
  buildArchiveEntries,
  buildHandoffPrompt,
  buildTranscript,
  createZip,
  acceptAllowsExt,
  base64ToBytes,
  type AttachmentRef,
  type Conversation,
  type FileInputLike,
  type PromptLang,
} from '@ferry/core';
import type { FerryError } from './errors.js';

export type DeliveryFormat = 'zip' | 'transcript-md' | 'transcript-txt' | 'paste';

/** The state of one attachment (or the archive file itself) on the target page. */
export type AttachmentState =
  | 'accepted' // the page shows it attached, no error
  | 'submitted' // handed to the upload control; the page was still processing when Ferry stopped watching
  | 'unverified' // handed over, but Ferry could not find any sign either way
  | 'rejected' // the page showed an upload error
  | 'undelivered' // never handed to the page (text-only delivery, not read, over a limit)
  | 'excluded'; // the user left it out

export type UndeliveredReason = 'not-read' | 'text-only' | 'not-accepted-type' | 'site-rejected' | 'too-many' | 'excluded' | 'no-upload';

export interface AttachmentDelivery {
  /** Stable per snapshot: message id + position, so two files with one name never get mixed up. */
  key: string;
  filename: string;
  messageId: string;
  /** Bytes were read from the source. */
  read: boolean;
  /** Bytes are in the local archive. */
  saved: boolean;
  state: AttachmentState;
  /** How it travelled: inside the archive zip, as its own file, or not at all. */
  via: 'archive' | 'file' | 'none';
  reason?: UndeliveredReason;
  /** Why the source could not give it (the platform's own reason), when known. */
  sourceReason?: string;
}

export interface DeliveryAttempt {
  format: DeliveryFormat;
  outcome: UploadOutcome | VerifyOutcome | 'placed' | 'not-placed';
}

export interface TransferReport {
  version: 1;
  source: { platform: string; messages: number; attachments: number; attachmentsRead: number; branches: number; partial: boolean };
  archive: { messages: number; attachmentsSaved: number; bytes: number };
  target: {
    platform: string;
    format: DeliveryFormat | null;
    /** The archive or transcript file itself. */
    fileState: AttachmentState | 'none';
    promptPlaced: boolean;
    /** Messages whose text reached the page (inside the file or in the composer). */
    messagesPlaced: number;
    /** The composer already had text; Ferry added below it instead of replacing it. */
    draftKept: boolean;
    attachments: AttachmentDelivery[];
    tried: DeliveryAttempt[];
    error?: FerryError;
  };
}

export type UploadOutcome = 'submitted' | 'no-input' | 'format-rejected' | 'too-large' | 'rejected' | 'not-logged-in';
export type VerifyOutcome = 'accepted' | 'pending' | 'unknown' | 'rejected' | 'format-rejected' | 'too-large' | 'not-logged-in';

export interface OutgoingFile {
  key: string;
  name: string;
  bytes: Uint8Array;
  type: string;
}

export interface DeliveryHooks {
  /** The page's file inputs right now. */
  inputs: () => FileInputLike[];
  /** Hand the main file (and, for a transcript, extra files) to the page. Returns the extra keys that went with it. */
  upload: (file: OutgoingFile, extras: OutgoingFile[]) => Promise<{ outcome: UploadOutcome; extras: string[] }>;
  /** Watch the page for the file's fate. */
  verify: (filename: string) => Promise<VerifyOutcome>;
  /** Put text in the composer, keeping any draft already there. */
  place: (text: string) => Promise<{ placed: boolean; draftKept?: boolean }>;
}

export interface DeliveryOptions {
  lang?: PromptLang;
  includeRaw?: boolean;
  /** Extra files offered next to a transcript, at most. */
  maxExtras?: number;
  /** Skip straight to text (e.g. the user picked "paste as text"). */
  textOnly?: boolean;
  /** Read-stage facts the snapshot cannot tell (the capture looked partial). */
  partial?: boolean;
  /** Messages and attachments the source had before the user's selection. */
  sourceTotals?: { messages: number; attachments: number; attachmentsRead: number; branches: number };
  /** Cancels the delivery at its next step. */
  signal?: AbortSignal;
  /** Asked before each step: is the job still running? */
  alive?: () => Promise<boolean>;
}

const EXT: Record<Exclude<DeliveryFormat, 'paste'>, string> = { zip: '.zip', 'transcript-md': '.md', 'transcript-txt': '.txt' };
const MIME: Record<Exclude<DeliveryFormat, 'paste'>, string> = { zip: 'application/zip', 'transcript-md': 'text/markdown', 'transcript-txt': 'text/plain' };

export function attachmentKey(messageId: string, index: number): string {
  return `${messageId}/${index}`;
}

interface Located { a: AttachmentRef & { excluded?: boolean }; key: string; messageId: string }

export function locateAttachments(conv: Conversation): Located[] {
  return conv.messages.flatMap((m) => m.attachments.map((a, i) => ({ a: a as Located['a'], key: attachmentKey(m.id, i), messageId: m.id })));
}

/** Give same-named files distinct names ("a.png", "a (2).png"), keyed by attachment key. */
export function uniqueNames(items: Array<{ key: string; name: string }>): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const { key, name } of items) {
    let n = name;
    let i = 2;
    while (used.has(n.toLowerCase())) {
      const dot = name.lastIndexOf('.');
      n = dot > 0 ? `${name.slice(0, dot)} (${i})${name.slice(dot)}` : `${name} (${i})`;
      i++;
    }
    used.add(n.toLowerCase());
    out.set(key, n);
  }
  return out;
}

function fileFor(conv: Conversation, format: Exclude<DeliveryFormat, 'paste'>): OutgoingFile {
  if (format === 'zip') {
    const name = `${conv.manifest.conversationId}.aictx.zip`;
    return { key: 'main', name, bytes: createZip(buildArchiveEntries(conv)), type: MIME.zip };
  }
  const name = `${conv.manifest.conversationId}.transcript${EXT[format]}`;
  return { key: 'main', name, bytes: new TextEncoder().encode(buildTranscript(conv)), type: MIME[format] };
}

function verifyToState(v: VerifyOutcome): AttachmentState {
  if (v === 'accepted') return 'accepted';
  if (v === 'pending') return 'submitted';
  if (v === 'unknown') return 'unverified';
  return 'rejected';
}

/** Formats worth trying on this page, best first. With no usable input at all, only text is left. */
export function candidateFormats(inputs: FileInputLike[]): DeliveryFormat[] {
  const usable = inputs.filter((i) => !i.disabled);
  const out: DeliveryFormat[] = [];
  if (usable.some((i) => acceptAllowsExt(i.accept, '.zip'))) out.push('zip');
  if (usable.some((i) => acceptAllowsExt(i.accept, '.md'))) out.push('transcript-md');
  if (usable.some((i) => acceptAllowsExt(i.accept, '.txt'))) out.push('transcript-txt');
  out.push('paste');
  return out;
}

/** Thrown at the next checkpoint once a transfer was cancelled. Carries what already reached the page. */
export class TransferCancelled extends Error {
  readonly code = 'TRANSFER_CANCELLED' as const;
  constructor(public readonly progress: { filesSubmitted: string[]; textPlaced: boolean }) {
    super('transfer cancelled');
  }
}

/**
 * Wrap page hooks so every step that touches the page first checks the signal (and, when given, asks
 * whether the job is still alive). Once cancelled nothing more is uploaded or typed; files the page
 * already received stay there and are listed in the error, never reported as taken back.
 */
export function guardHooks(hooks: DeliveryHooks, signal: AbortSignal, alive?: () => Promise<boolean>): DeliveryHooks & { progress: { filesSubmitted: string[]; textPlaced: boolean } } {
  const progress = { filesSubmitted: [] as string[], textPlaced: false };
  const check = async () => {
    if (signal.aborted) throw new TransferCancelled(progress);
    if (alive && !(await alive())) throw new TransferCancelled(progress);
    if (signal.aborted) throw new TransferCancelled(progress);
  };
  return {
    progress,
    inputs: () => hooks.inputs(),
    async upload(file, extras) {
      await check();
      const r = await hooks.upload(file, extras);
      if (r.outcome === 'submitted') progress.filesSubmitted.push(file.name, ...r.extras);
      return r;
    },
    async verify(name) {
      await check();
      return hooks.verify(name);
    },
    async place(text) {
      await check();
      const r = await hooks.place(text);
      if (r.placed) progress.textPlaced = true;
      return r;
    },
  };
}

export async function deliver(conv: Conversation, hooks: DeliveryHooks, opts: DeliveryOptions = {}): Promise<TransferReport> {
  if (opts.signal) {
    hooks = guardHooks(hooks, opts.signal, opts.alive);
    if (opts.signal.aborted) throw new TransferCancelled({ filesSubmitted: [], textPlaced: false });
  }
  const lang = opts.lang ?? 'bi';
  const sendable: Conversation = opts.includeRaw ? conv : { ...conv, raw: undefined };
  const located = locateAttachments(conv);
  const tried: DeliveryAttempt[] = [];
  const formats = opts.textOnly ? (['paste'] as DeliveryFormat[]) : candidateFormats(hooks.inputs());

  let format: DeliveryFormat | null = null;
  let fileState: AttachmentState | 'none' = 'none';
  let promptPlaced = false;
  let draftKept = false;
  let extrasSent: string[] = [];
  let sawSiteRejection = false;
  let error: FerryError | undefined;

  for (const f of formats) {
    if (f === 'paste') break;
    const file = fileFor(sendable, f);
    // A transcript cannot hold files: offer the captured ones alongside it, each under a unique name.
    const extras: OutgoingFile[] = [];
    if (f !== 'zip') {
      const withBytes = located.filter((l) => !l.a.excluded && l.a.archivePath && conv.files?.[l.a.archivePath]);
      const names = uniqueNames(withBytes.map((l) => ({ key: l.key, name: l.a.filename })));
      for (const l of withBytes.slice(0, opts.maxExtras ?? 10)) {
        extras.push({ key: l.key, name: names.get(l.key)!, bytes: base64ToBytes(conv.files![l.a.archivePath!]), type: l.a.mimeType });
      }
    }
    const up = await hooks.upload(file, extras);
    if (up.outcome !== 'submitted') {
      tried.push({ format: f, outcome: up.outcome });
      if (up.outcome === 'format-rejected' || up.outcome === 'no-input') continue; // try the next format
      if (up.outcome === 'too-large') { error = { code: 'FILE_TOO_LARGE' }; continue; }
      sawSiteRejection = true;
      error = { code: up.outcome === 'not-logged-in' ? 'NOT_LOGGED_IN' : 'UPLOAD_REJECTED' };
      break; // the site refuses files: do not keep attaching more
    }
    const v = await hooks.verify(file.name);
    tried.push({ format: f, outcome: v });
    if (v === 'format-rejected') continue;
    if (v === 'too-large') { error = { code: 'FILE_TOO_LARGE' }; continue; }
    if (v === 'rejected' || v === 'not-logged-in') {
      sawSiteRejection = true;
      error = { code: v === 'not-logged-in' ? 'NOT_LOGGED_IN' : 'UPLOAD_REJECTED' };
      break;
    }
    format = f;
    fileState = verifyToState(v);
    extrasSent = up.extras;
    if (v === 'pending' || v === 'unknown') error = { code: 'VERIFICATION_UNKNOWN' };
    break;
  }

  const placedText = async (text: string) => {
    const r = await hooks.place(text);
    draftKept = Boolean(r.draftKept);
    return r.placed;
  };

  if (format) {
    const kind = format === 'zip' ? 'archive' : 'transcript';
    const file = fileFor(sendable, format);
    const alongsideNames = located.filter((l) => extrasSent.includes(l.key)).map((l) => l.a.filename);
    promptPlaced = await placedText(buildHandoffPrompt(sendable, kind, file.name, lang, alongsideNames));
    tried.push({ format, outcome: promptPlaced ? 'placed' : 'not-placed' });
  } else {
    format = 'paste';
    const text = `${buildHandoffPrompt(sendable, 'inline', undefined, lang)}\n\n${buildTranscript(sendable)}`;
    promptPlaced = await placedText(text);
    tried.push({ format: 'paste', outcome: promptPlaced ? 'placed' : 'not-placed' });
    if (!promptPlaced) error = { code: 'COMPOSER_NOT_FOUND' };
  }

  const attachments: AttachmentDelivery[] = located.map(({ a, key, messageId }) => {
    const read = Boolean(a.archivePath);
    const saved = read && Boolean(conv.files?.[a.archivePath!]);
    const base = { key, filename: a.filename, messageId, read, saved, ...(a.missingReason ? { sourceReason: a.missingReason } : {}) };
    if (a.excluded) return { ...base, state: 'excluded' as const, via: 'none' as const, reason: 'excluded' as const };
    if (!saved) return { ...base, state: 'undelivered' as const, via: 'none' as const, reason: 'not-read' as const };
    if (format === 'zip') return { ...base, state: fileState as AttachmentState, via: 'archive' as const };
    if (format !== 'paste' && extrasSent.includes(key)) return { ...base, state: fileState as AttachmentState, via: 'file' as const };
    const reason: UndeliveredReason = format === 'paste' ? (sawSiteRejection ? 'site-rejected' : 'text-only') : 'not-accepted-type';
    return { ...base, state: 'undelivered' as const, via: 'none' as const, reason };
  });

  const src = opts.sourceTotals;
  const all = located.length;
  const readCount = located.filter((l) => l.a.archivePath).length;
  return {
    version: 1,
    source: {
      platform: conv.manifest.sourcePlatform,
      messages: src?.messages ?? conv.messages.length,
      attachments: src?.attachments ?? all,
      attachmentsRead: src?.attachmentsRead ?? readCount,
      branches: src?.branches ?? conv.branches.length,
      partial: Boolean(opts.partial),
    },
    archive: {
      messages: conv.messages.length,
      attachmentsSaved: located.filter((l) => l.a.archivePath && conv.files?.[l.a.archivePath]).length,
      bytes: createZip(buildArchiveEntries(sendable)).length,
    },
    target: {
      platform: '',
      format,
      fileState: format === 'paste' ? 'none' : fileState,
      promptPlaced,
      messagesPlaced: promptPlaced || (format !== 'paste' && fileState !== 'none') ? conv.messages.length : 0,
      draftKept,
      attachments,
      tried,
      ...(error ? { error } : {}),
    },
  };
}

/** Counts the UI shows, from a report. "Pending" covers submitted and unverified. */
export function reportCounts(r: TransferReport) {
  const att = r.target.attachments;
  const count = (s: AttachmentState) => att.filter((a) => a.state === s).length;
  const pending = count('submitted') + count('unverified');
  const delivered = count('accepted');
  const failed = count('rejected') + count('undelivered');
  return {
    messagesRead: r.source.messages,
    messagesPlaced: r.target.messagesPlaced,
    attachmentsTotal: att.length,
    attachmentsRead: att.filter((a) => a.read).length,
    attachmentsSaved: att.filter((a) => a.saved).length,
    delivered,
    pending,
    failed,
    excluded: count('excluded'),
  };
}

/** The overall outcome, for titles and colors. */
export type Outcome = 'done' | 'pending' | 'partial' | 'failed';

export function reportOutcome(r: TransferReport): Outcome {
  if (!r.target.promptPlaced && r.target.fileState === 'none') return 'failed';
  if (!r.target.promptPlaced && (r.target.fileState === 'rejected')) return 'failed';
  const c = reportCounts(r);
  if (c.failed > 0 || r.source.partial || !r.target.promptPlaced) return 'partial';
  if (c.pending > 0 || r.target.fileState === 'submitted' || r.target.fileState === 'unverified') return 'pending';
  return 'done';
}
