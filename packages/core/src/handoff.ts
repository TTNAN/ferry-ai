import type { ArchiveEntry, } from './archive.js';
import type { Conversation } from './index.js';

/** Deterministic list of archive entries for a conversation. */
export function buildArchiveEntries(conv: Conversation): ArchiveEntry[] {
  const entries: ArchiveEntry[] = [
    { path: 'manifest.json', content: JSON.stringify(conv.manifest, null, 2) },
  ];
  conv.messages.forEach((m, i) => {
    entries.push({ path: `messages/${String(i + 1).padStart(4, '0')}.json`, content: JSON.stringify(m, null, 2) });
  });
  conv.branches.forEach((b, bi) => {
    b.messages.forEach((m, mi) => {
      entries.push({ path: `branches/branch-${bi + 1}/${String(mi + 1).padStart(4, '0')}.json`, content: JSON.stringify(m, null, 2) });
    });
  });
  entries.push({
    path: 'attachments/index.json',
    content: JSON.stringify(conv.messages.flatMap((m) => m.attachments), null, 2),
  });
  return entries;
}

/**
 * The handoff prompt placed into the target's composer next to the archive.
 * Honest by design: the target treats the archive as reference, not memory.
 */
export function buildHandoffPrompt(conv: Conversation): string {
  const parts = [
    `The attached file (${conv.manifest.conversationId}.aictx.zip) is a complete archive of a conversation I had with ${conv.manifest.sourcePlatform}.`,
    `It contains ${conv.manifest.messageCount} messages` +
      (conv.manifest.attachmentCount > 0 ? ` and references ${conv.manifest.attachmentCount} attachment(s).` : '.') +
      (conv.branches.length > 0 ? ` It also includes ${conv.branches.length} alternate branch(es) I explored.` : ''),
    'Please read the archive and treat it as reference material I brought over: an accurate record of that conversation, not your own memory of talking to me. Then continue from its last message. Confirm your understanding in one short paragraph before answering my next message.',
  ];
  return parts.join(' ');
}
