import type { ArchiveEntry, } from './archive.js';
import { base64ToBytes, type Conversation } from './index.js';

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
  for (const [path, b64] of Object.entries(conv.files ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    entries.push({ path, content: base64ToBytes(b64) });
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
export type PromptLang = 'zh' | 'en' | 'bi';

export function buildHandoffPrompt(conv: Conversation, kind: 'archive' | 'transcript' | 'inline' = 'archive', filename?: string, lang: PromptLang = 'bi', alongside: string[] = []): string {
  const file = filename ?? `${conv.manifest.conversationId}.aictx.zip`;
  const firstEn =
    kind === 'inline'
      ? `Below is a complete transcript of a conversation I had with ${conv.manifest.sourcePlatform}.`
      : kind === 'transcript'
        ? `The attached file (${file}) is a complete transcript of a conversation I had with ${conv.manifest.sourcePlatform}.`
        : `The attached file (${file}) is a complete archive of a conversation I had with ${conv.manifest.sourcePlatform}.`;
  const atts = conv.messages.flatMap((m) => m.attachments);
  const packed = kind === 'archive' ? atts.filter((a) => a.archivePath) : kind === 'transcript' ? atts.filter((a) => alongside.includes(a.filename)) : [];
  const where = kind === 'archive';
  const notPacked = atts.filter((a) => !packed.includes(a)).map((a) => a.filename);
  const attEn =
    atts.length === 0
      ? '.'
      : `, with ${atts.length} attachment(s).` +
        (packed.length ? ` ${packed.length === atts.length ? (atts.length === 1 ? 'It is' : 'All of them are') : `${packed.length} ${packed.length === 1 ? 'is' : 'are'}`} ${where ? 'inside the archive under attachments/ (listed in attachments/index.json)' : 'attached alongside as separate files'}.` : '') +
        (notPacked.length ? ` ${notPacked.length === 1 ? 'This one' : 'These'} could not be carried over, only by name: ${notPacked.join(', ')}. Ask me for them if you need them.` : '');
  const attZh =
    atts.length === 0
      ? '。'
      : `,共 ${atts.length} 个附件。` +
        (packed.length ? (where ? `其中 ${packed.length} 个已放在存档的 attachments/ 目录里(清单见 attachments/index.json)。` : `其中 ${packed.length} 个作为单独文件一起附上了。`) : '') +
        (notPacked.length ? `这些没能带过来,只有名字:${notPacked.join('、')}。需要的话请向我要。` : '');
  const containsEn =
    `It contains ${conv.manifest.messageCount} messages` + attEn +
    (conv.branches.length > 0 ? ` It also includes ${conv.branches.length} alternate branch(es) I explored.` : '');
  const pleaseEn =
    'Please read the archive and treat it as reference material I brought over: an accurate record of that conversation, not your own memory of talking to me. Then continue from its last message. Confirm your understanding in one short paragraph before answering my next message.';
  const firstZh =
    kind === 'inline'
      ? `下面是我和 ${conv.manifest.sourcePlatform} 的一段完整对话记录。`
      : kind === 'transcript'
        ? `附件(${file})是我和 ${conv.manifest.sourcePlatform} 的一段完整对话记录。`
        : `附件(${file})是我和 ${conv.manifest.sourcePlatform} 的一段完整对话存档。`;
  const containsZh =
    `里面有 ${conv.manifest.messageCount} 条消息` + attZh +
    (conv.branches.length > 0 ? `另外还有我探索过的 ${conv.branches.length} 条分支。` : '');
  const pleaseZh =
    '请阅读存档,把它当作我带来的参考材料:那是那段对话的准确记录,不是你自己和我聊过的记忆。然后从它的最后一条消息继续。先用一段话确认你的理解,再回答我的下一条消息。';
  const zhShort = '请把以上内容当作我带来的参考对话记录,从它的最后一条消息继续。';
  const enShort = 'Treat the above as a reference record of a past conversation and continue from its last message.';
  // One full language plus one short line in the other, so any AI can follow.
  if (lang === 'en') return [firstEn, containsEn, pleaseEn, zhShort].join('\n\n');
  if (lang === 'zh') return [firstZh, containsZh, pleaseZh, enShort].join('\n\n');
  return [firstEn, containsEn, pleaseEn, pleaseZh].join('\n\n');
}
