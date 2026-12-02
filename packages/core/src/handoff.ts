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
  if (conv.raw !== undefined) {
    entries.push({ path: 'raw/source.json', content: JSON.stringify(conv.raw, null, 2) });
  }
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
export function buildHandoffPrompt(conv: Conversation, kind: 'archive' | 'transcript' | 'inline' = 'archive', filename?: string): string {
  const file = filename ?? `${conv.manifest.conversationId}.aictx.zip`;
  const first =
    kind === 'inline'
      ? `Below is a complete transcript of a conversation I had with ${conv.manifest.sourcePlatform}.`
      : kind === 'transcript'
        ? `The attached file (${file}) is a complete transcript of a conversation I had with ${conv.manifest.sourcePlatform}.`
        : `The attached file (${file}) is a complete archive of a conversation I had with ${conv.manifest.sourcePlatform}.`;
  const parts = [first,
    `It contains ${conv.manifest.messageCount} messages` +
      (conv.manifest.attachmentCount > 0 ? ` and references ${conv.manifest.attachmentCount} attachment(s).` : '.') +
      (conv.branches.length > 0 ? ` It also includes ${conv.branches.length} alternate branch(es) I explored.` : ''),
    'Please read the archive and treat it as reference material I brought over: an accurate record of that conversation, not your own memory of talking to me. Then continue from its last message. Confirm your understanding in one short paragraph before answering my next message.',
    '请阅读存档,把它当作我带来的参考材料:那是那段对话的准确记录,不是你自己和我聊过的记忆。然后从它的最后一条消息继续。先用一段话确认你的理解,再回答我的下一条消息。',
  ];
  return parts.join('\n\n');
}
