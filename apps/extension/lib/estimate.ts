/**
 * Small pure helpers: token estimate for long-chat warnings, relative time
 * for the recent list, file sizes. No browser imports.
 */
import type { Lang } from './strings';

/**
 * Rough token count: CJK characters ~1 token each, other text ~4 characters
 * per token. Good enough to warn about very long chats, not for billing.
 */
export function estimateTokens(text: string): number {
  let cjk = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if ((c >= 0x3000 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xffef)) cjk++;
  }
  const other = [...text].length - cjk;
  return Math.ceil(cjk + other / 4);
}

export function conversationTokens(conv: { messages: { content: string }[] }): number {
  return conv.messages.reduce((n, m) => n + estimateTokens(m.content ?? ''), 0);
}

/**
 * Above this, many targets (free tiers in particular) cannot read the whole
 * chat at once. A heads-up, not a hard limit: context windows vary by plan.
 */
export const LONG_CHAT_TOKENS = 100_000;

export function fmtTokens(n: number, lang: Lang): string {
  if (lang === 'zh') return n >= 10_000 ? `${(n / 10_000).toFixed(1).replace(/\.0$/, '')} 万` : `${n}`;
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1).replace(/\.0$/, '')}k` : `${n}`;
}

export function fmtSize(bytes: number): string {
  return bytes > 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.ceil(bytes / 1000))} KB`;
}

export function timeAgo(iso: string, now: number, lang: Lang): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  const zh = lang === 'zh';
  if (s < 60) return zh ? '刚刚' : 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return zh ? `${m} 分钟前` : `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return zh ? `${h} 小时前` : `${h}h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return zh ? '昨天' : 'yesterday';
  if (d < 30) return zh ? `${d} 天前` : `${d}d ago`;
  const dt = new Date(t);
  return zh ? `${dt.getMonth() + 1} 月 ${dt.getDate()} 日` : dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
