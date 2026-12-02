import type { Conversation } from './index.js';

/**
 * A single-file Markdown transcript of the conversation, for targets that
 * reject .zip uploads. Lossy by design: structure the readable layer knows
 * (roles, models, timestamps, branches, attachment names) is written out;
 * anything only raw/source.json carried is not here. The header says so.
 */
export function buildTranscript(conv: Conversation): string {
  const m = conv.manifest;
  const lines: string[] = [
    `# Conversation transcript - ${m.sourcePlatform}`,
    '',
    `Exported by Ferry at ${m.exportedAt}. ${m.messageCount} message(s)` +
      (m.attachmentCount > 0 ? `, ${m.attachmentCount} attachment(s) referenced` : '') +
      (conv.branches.length > 0 ? `, ${conv.branches.length} alternate branch(es)` : '') +
      '.',
    '',
    '> This is the readable layer only. If the archive this transcript came',
    '> from had a raw/source.json, fields kept there are not in this file.',
    '',
  ];
  const writeMessage = (msg: Conversation['messages'][number], i: number) => {
    const who = msg.role === 'user' ? 'User' : msg.role === 'assistant' ? 'Assistant' : 'System';
    const meta = [msg.model, msg.createdAt].filter(Boolean).join(', ');
    lines.push(`## ${i + 1}. ${who}${meta ? ` (${meta})` : ''}`, '', msg.content, '');
    for (const a of msg.attachments) {
      lines.push(`_[attachment: ${a.filename} - not included in this transcript]_`, '');
    }
  };
  conv.messages.forEach(writeMessage);
  conv.branches.forEach((b, bi) => {
    lines.push('---', '', `# Alternate branch ${bi + 1}`, '');
    b.messages.forEach(writeMessage);
  });
  return lines.join('\n');
}
