/**
 * Export formats besides the .aictx zip: Markdown, JSON, plain text and a
 * self-contained, printable HTML page (print it to PDF from the browser).
 * Message text is always escaped in HTML; nothing from the conversation is
 * ever interpreted as markup or script.
 */
import type { Conversation } from './index.js';
import { buildTranscript } from './transcript.js';

export type ExportFormat = 'md' | 'json' | 'txt' | 'html';

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const roleName = (r: string) => (r === 'user' ? 'User' : r === 'assistant' ? 'Assistant' : r === 'reasoning' ? 'Reasoning' : r === 'tool_call' ? 'Tool call' : r === 'tool_result' ? 'Tool result' : 'System');

export function toPlainText(conv: Conversation): string {
  const m = conv.manifest;
  const head = `${m.title ?? 'Conversation'} (${m.sourcePlatform}) - ${m.messageCount} messages, exported ${m.exportedAt}`;
  const body = conv.messages.map((x, i) => `[${i + 1}] ${roleName(x.role)}${x.createdAt ? ` - ${x.createdAt}` : ''}\n${x.content}${x.attachments.length ? `\n(attachments: ${x.attachments.map((a) => a.filename).join(', ')})` : ''}`);
  return [head, '='.repeat(Math.min(80, head.length)), '', body.join('\n\n')].join('\n') + '\n';
}

export function toJson(conv: Conversation, includeRaw = false): string {
  const { files: _files, raw, ...rest } = conv;
  return JSON.stringify({ ...rest, ...(includeRaw && raw !== undefined ? { raw } : {}) }, null, 2);
}

/** A minimal Markdown-to-HTML for readability: code fences, inline code, line breaks. Everything is escaped first. */
function renderBody(text: string): string {
  const parts = text.split(/(```[\s\S]*?```)/g);
  return parts
    .map((p) => {
      if (p.startsWith('```')) {
        const inner = p.replace(/^```[^\n]*\n?/, '').replace(/```$/, '');
        return `<pre><code>${escapeHtml(inner)}</code></pre>`;
      }
      return escapeHtml(p)
        .replace(/`([^`\n]+)`/g, '<code>$1</code>')
        .split(/\n{2,}/)
        .map((para) => (para.trim() ? `<p>${para.replace(/\n/g, '<br>')}</p>` : ''))
        .join('');
    })
    .join('');
}

export function toHtml(conv: Conversation): string {
  const m = conv.manifest;
  const title = escapeHtml(m.title ?? 'Conversation');
  const msgs = conv.messages
    .map((x, i) => `<article class="msg ${x.role === 'user' ? 'user' : 'ai'}"><header><span class="who">${roleName(x.role)}</span><span class="n">#${i + 1}${x.createdAt ? ` · ${escapeHtml(x.createdAt)}` : ''}${x.model ? ` · ${escapeHtml(x.model)}` : ''}</span></header>${renderBody(x.content)}${x.attachments.length ? `<ul class="att">${x.attachments.map((a) => `<li>${escapeHtml(a.filename)}${a.archivePath ? '' : ' (not carried)'}</li>`).join('')}</ul>` : ''}</article>`)
    .join('\n');
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${title}</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--tx:#101820;--tx2:#64748b;--line:#e5e9ed;--user:#f1f5f4}
@media(prefers-color-scheme:dark){:root{--bg:#0b1016;--tx:#f4f7fa;--tx2:#94a3b8;--line:#1f2a36;--user:#131b24}}
body{margin:0;background:var(--bg);color:var(--tx);font:15px/1.65 -apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif}
main{max-width:760px;margin:0 auto;padding:40px 20px 80px}
h1{font-size:24px;margin:0 0 4px}.meta{color:var(--tx2);font-size:13px;margin-bottom:28px}
.msg{padding:14px 16px;border-radius:12px;margin:0 0 12px;border:1px solid var(--line)}.msg.user{background:var(--user)}
.msg header{display:flex;gap:10px;align-items:baseline;margin-bottom:4px}.who{font-weight:600;font-size:13px}.n{color:var(--tx2);font-size:12px}
.msg p{margin:.4em 0}pre{background:rgba(127,127,127,.12);padding:10px 12px;border-radius:8px;overflow:auto;font-size:13px}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.92em}.att{color:var(--tx2);font-size:13px;margin:6px 0 0;padding-left:18px}
@media print{body{background:#fff;color:#000}.msg{break-inside:avoid;border-color:#ddd}.msg.user{background:#f5f5f5}}
</style></head><body><main>
<h1>${title}</h1>
<div class="meta">${escapeHtml(m.sourcePlatform)} · ${m.messageCount} messages${m.attachmentCount ? ` · ${m.attachmentCount} attachments` : ''} · exported ${escapeHtml(m.exportedAt)} · Ferry</div>
${msgs}
</main></body></html>
`;
}

export function exportAs(conv: Conversation, format: ExportFormat): { filename: string; mime: string; text: string } {
  const id = conv.manifest.conversationId.replace(/[^\w.-]+/g, '_');
  switch (format) {
    case 'md': return { filename: `${id}.md`, mime: 'text/markdown', text: buildTranscript(conv) };
    case 'json': return { filename: `${id}.json`, mime: 'application/json', text: toJson(conv) };
    case 'txt': return { filename: `${id}.txt`, mime: 'text/plain', text: toPlainText(conv) };
    case 'html': return { filename: `${id}.html`, mime: 'text/html', text: toHtml(conv) };
  }
}
