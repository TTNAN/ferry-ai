/**
 * What to send: message selection, local "lite" compaction, length checks
 * and splitting a long chat into parts. Every function returns a new
 * conversation; the stored original is never changed.
 */
import type { Conversation, Message } from '@ferry/core';
import { locateAttachments } from './delivery.js';

// ---------- token estimate ----------

/**
 * Rough token count: CJK characters ~1 token each, other text ~4 characters
 * per token. An estimate for warnings, never a promise: real tokenizers differ.
 */
export function estimateTokens(text: string): number {
  let cjk = 0;
  let total = 0;
  for (const ch of text) {
    total++;
    const c = ch.codePointAt(0)!;
    if ((c >= 0x3000 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xffef)) cjk++;
  }
  return Math.ceil(cjk + (total - cjk) / 4);
}

export function conversationTokens(conv: { messages: { content: string }[] }): number {
  return conv.messages.reduce((n, m) => n + estimateTokens(m.content ?? ''), 0);
}

// ---------- turns ----------

/** Group messages into turns: a user message and everything after it until the next user message. */
export function turnsOf(messages: Message[]): Message[][] {
  const out: Message[][] = [];
  for (const m of messages) {
    if (m.role === 'user' || out.length === 0) out.push([m]);
    else out[out.length - 1].push(m);
  }
  return out;
}

// ---------- selection ----------

export interface SelectionSpec {
  /** all; the last N turns; a 1-based inclusive message range; from one message on; a hand-picked set. */
  mode: 'all' | 'last' | 'range' | 'from' | 'pick';
  lastTurns?: number;
  from?: number;
  to?: number;
  fromId?: string;
  pick?: string[];
  roles?: 'both' | 'user' | 'assistant';
  attachments?: boolean;
  branches?: boolean;
  exclude?: string[];
  compact?: 'full' | 'lite';
}

export const FULL: SelectionSpec = { mode: 'all' };

export function isFull(spec: SelectionSpec | undefined): boolean {
  if (!spec) return true;
  return spec.mode === 'all' && (spec.roles ?? 'both') === 'both' && spec.attachments !== false && spec.branches !== false && !(spec.exclude?.length) && (spec.compact ?? 'full') === 'full';
}

export interface Selected {
  conv: Conversation;
  /** How many messages the compaction dropped or shortened. */
  compacted: { dropped: number; shortened: number };
}

export function selectMessages(conv: Conversation, spec: SelectionSpec): Message[] {
  let msgs = conv.messages;
  switch (spec.mode) {
    case 'last': {
      const n = Math.max(1, Math.floor(spec.lastTurns ?? 10));
      msgs = turnsOf(msgs).slice(-n).flat();
      break;
    }
    case 'range': {
      const from = Math.max(1, Math.floor(spec.from ?? 1));
      const to = Math.min(msgs.length, Math.floor(spec.to ?? msgs.length));
      msgs = msgs.slice(from - 1, Math.max(from - 1, to));
      break;
    }
    case 'from': {
      const i = spec.fromId ? msgs.findIndex((m) => m.id === spec.fromId) : Math.max(0, (spec.from ?? 1) - 1);
      msgs = i >= 0 ? msgs.slice(i) : msgs;
      break;
    }
    case 'pick': {
      const set = new Set(spec.pick ?? []);
      msgs = msgs.filter((m) => set.has(m.id));
      break;
    }
  }
  const roles = spec.roles ?? 'both';
  if (roles !== 'both') msgs = msgs.filter((m) => m.role === roles);
  if (spec.exclude?.length) {
    const ex = new Set(spec.exclude);
    msgs = msgs.filter((m) => !ex.has(m.id));
  }
  return msgs;
}

/** A new conversation holding only what the spec keeps. Excluded attachments stay listed, marked excluded, without bytes. */
export function applySelection(conv: Conversation, spec: SelectionSpec = FULL): Selected {
  const keep = selectMessages(conv, spec);
  const keepIds = new Set(keep.map((m) => m.id));
  let messages: Message[] = conv.messages
    .filter((m) => keepIds.has(m.id))
    .map((m) => ({
      ...m,
      // Re-link the chain over the gaps so the archive stays a valid line.
      attachments: m.attachments.map((a) => (spec.attachments === false ? { ...a, archivePath: undefined, checksumSha256: undefined, excluded: true } : { ...a })),
    }));
  messages = messages.map((m, i) => ({ ...m, parentId: i === 0 ? null : messages[i - 1].id }));
  let compacted = { dropped: 0, shortened: 0 };
  if (spec.compact === 'lite') {
    const r = compactLite(messages);
    messages = r.messages;
    compacted = { dropped: r.dropped, shortened: r.shortened };
  }
  const branches = spec.branches === false ? [] : conv.branches.filter((b) => keepIds.has(b.forkAtMessageId));
  const usedPaths = new Set(messages.flatMap((m) => m.attachments.map((a) => a.archivePath)).filter(Boolean) as string[]);
  const files = conv.files ? Object.fromEntries(Object.entries(conv.files).filter(([p]) => usedPaths.has(p))) : undefined;
  const all = messages.flatMap((m) => m.attachments);
  const next: Conversation = {
    ...conv,
    manifest: {
      ...conv.manifest,
      messageCount: messages.length,
      attachmentCount: all.length,
      missingAttachmentCount: all.filter((a) => !a.archivePath).length,
    },
    messages,
    branches,
    ...(files && Object.keys(files).length ? { files } : { files: undefined }),
  };
  return { conv: next, compacted };
}

// ---------- lite compaction ----------

/**
 * Local, rule-based trimming that never rewrites meaning: collapse runs of
 * blank lines and trailing spaces, drop empty messages without files, drop a
 * message that repeats the one right before it word for word, and remove
 * quote blocks that only repeat an earlier message. Code blocks are left alone.
 */
export function compactLite(messages: Message[]): { messages: Message[]; dropped: number; shortened: number } {
  let dropped = 0;
  let shortened = 0;
  const out: Message[] = [];
  const seenBodies = new Set<string>();
  for (const m of messages) {
    const original = m.content;
    // Quote lines that only repeat earlier content go; code blocks are never touched.
    const text = tidy(original, (line) => {
      const q = line.match(/^\s*>\s?(.*)$/);
      if (!q || !q[1].trim()) return true;
      return ![...seenBodies].some((b) => b.includes(q[1].trim()));
    });
    const prev = out[out.length - 1];
    if (!text && m.attachments.length === 0) { dropped++; continue; }
    if (prev && prev.role === m.role && prev.content === text && m.attachments.length === 0) { dropped++; continue; }
    if (text !== original) shortened++;
    seenBodies.add(text);
    out.push(text === original ? m : { ...m, content: text, conversionNote: m.conversionNote ?? 'lite: whitespace and repeated quotes removed' });
  }
  const relinked = out.map((m, i) => ({ ...m, parentId: i === 0 ? null : out[i - 1].id }));
  return { messages: relinked, dropped, shortened };
}

function tidy(s: string, keepLine: (line: string) => boolean = () => true): string {
  // Keep fenced code blocks byte for byte.
  const parts = s.split(/(```[\s\S]*?```)/g);
  return parts
    .map((p) => (p.startsWith('```') ? p : p.split('\n').filter(keepLine).join('\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')))
    .join('')
    .trim();
}

// ---------- length check ----------

export type LengthLevel = 'ok' | 'long' | 'very-long';

export interface LengthInfo {
  messages: number;
  turns: number;
  attachments: number;
  attachmentBytes: number;
  tokens: number;
  level: LengthLevel;
}

/**
 * Heuristic thresholds, not model limits: Ferry does not know which plan or
 * model the user has on the target, so it only says "long" (some AIs may not
 * read all of it) and "very long" (many will not).
 */
export const LONG_TOKENS = 32_000;
export const VERY_LONG_TOKENS = 120_000;
export const LONG_BYTES = 20 * 1024 * 1024;

export function lengthInfo(conv: Conversation): LengthInfo {
  const tokens = conversationTokens(conv);
  const located = locateAttachments(conv);
  const attachmentBytes = located.reduce((n, l) => n + (l.a.byteSize ?? 0), 0);
  const level: LengthLevel = tokens >= VERY_LONG_TOKENS ? 'very-long' : tokens >= LONG_TOKENS || attachmentBytes >= LONG_BYTES ? 'long' : 'ok';
  return { messages: conv.messages.length, turns: turnsOf(conv.messages).length, attachments: located.length, attachmentBytes, tokens, level };
}

/** Split into consecutive parts of at most ~maxTokens each, cutting only between turns. Returns 1-based message ranges. */
export function splitRanges(conv: Conversation, maxTokens = LONG_TOKENS): Array<{ from: number; to: number; tokens: number }> {
  const out: Array<{ from: number; to: number; tokens: number }> = [];
  let start = 1;
  let pos = 0;
  let acc = 0;
  for (const turn of turnsOf(conv.messages)) {
    const t = turn.reduce((n, m) => n + estimateTokens(m.content), 0);
    if (acc > 0 && acc + t > maxTokens) {
      out.push({ from: start, to: pos, tokens: acc });
      start = pos + 1;
      acc = 0;
    }
    pos += turn.length;
    acc += t;
  }
  if (pos >= start) out.push({ from: start, to: pos, tokens: acc });
  return out;
}

/** What the selection would send, for the live counters on the selection screen. */
export function selectionStats(conv: Conversation, spec: SelectionSpec) {
  const { conv: sel } = applySelection(conv, spec);
  const located = locateAttachments(sel);
  return {
    messages: sel.messages.length,
    attachments: located.filter((l) => !(l.a as { excluded?: boolean }).excluded).length,
    tokens: conversationTokens(sel),
    // Text plus files: close to the archive size (zip is stored, not compressed).
    bytes: new TextEncoder().encode(sel.messages.map((m) => m.content).join('')).length + located.reduce((n, l) => n + ((l.a as { excluded?: boolean }).excluded ? 0 : l.a.byteSize ?? 0), 0),
  };
}
