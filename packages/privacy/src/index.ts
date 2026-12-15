/**
 * Local sensitive-content check. Runs entirely in the browser before a
 * transfer: finds things that look like secrets or personal data, shows
 * where they are with a masked preview, and builds a redacted copy for the
 * transfer. The stored original is never changed, and nothing found here is
 * logged or sent anywhere.
 *
 * Pattern matching has false positives and false negatives. The UI says so.
 */
import type { Conversation } from '@ferry/core';

export type Category = 'api-key' | 'token' | 'private-key' | 'db-url' | 'cookie' | 'password' | 'email' | 'phone' | 'custom';
export type Risk = 'high' | 'medium' | 'low';

export interface Finding {
  /** Stable within one scan: message id + offset. */
  id: string;
  messageId: string;
  messageIndex: number;
  start: number;
  end: number;
  category: Category;
  risk: Risk;
  /** The match with most of it hidden, safe to show. */
  masked: string;
  /** A few words around it (also masked), for context. */
  context: string;
}

interface Rule { category: Category; risk: Risk; re: RegExp; group?: number }

const RULES: Rule[] = [
  { category: 'private-key', risk: 'high', re: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z]+ )?PRIVATE KEY-----/g },
  { category: 'api-key', risk: 'high', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { category: 'api-key', risk: 'high', re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/g },
  { category: 'api-key', risk: 'high', re: /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}/g },
  { category: 'api-key', risk: 'high', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{40,}/g },
  { category: 'api-key', risk: 'high', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { category: 'api-key', risk: 'high', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { category: 'api-key', risk: 'high', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { category: 'api-key', risk: 'high', re: /\bhf_[A-Za-z0-9]{30,}\b/g },
  { category: 'token', risk: 'high', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}/g },
  { category: 'token', risk: 'high', re: /\bBearer\s+([A-Za-z0-9._~+/-]{16,}=*)/g, group: 1 },
  { category: 'db-url', risk: 'high', re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp|mssql):\/\/[^\s:@/]+:[^\s@/]+@[^\s'"`)]+/g },
  { category: 'cookie', risk: 'medium', re: /^\s*(?:set-)?cookie:\s*(.+)$/gim, group: 1 },
  { category: 'password', risk: 'medium', re: /\b(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|密码|口令)\s*[:=：]\s*["']?([^\s"'，,;]{6,})/gi, group: 1 },
  { category: 'email', risk: 'low', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g },
  { category: 'phone', risk: 'low', re: /(?<![\d.])(?:\+?86[- ]?)?1[3-9]\d[- ]?\d{4}[- ]?\d{4}(?![\d.])/g },
  { category: 'phone', risk: 'low', re: /(?<![\w.])\+\d{1,3}[- ]?\(?\d{2,4}\)?[- ]?\d{3,4}[- ]?\d{3,4}(?![\w.])/g },
];

export function mask(s: string): string {
  const t = s.replace(/\s+/g, ' ');
  if (t.length <= 6) return '•'.repeat(t.length);
  const keep = Math.min(4, Math.floor(t.length / 6));
  return `${t.slice(0, keep)}${'•'.repeat(Math.min(12, t.length - keep * 2))}${t.slice(-keep)}`;
}

export interface ScanOptions {
  /** Words the user always wants caught (names, project codes). Case-insensitive. */
  customWords?: string[];
  /** Skip low-risk categories (emails, phone numbers). */
  highOnly?: boolean;
}

export function scanText(text: string, messageId: string, messageIndex: number, opts: ScanOptions = {}): Finding[] {
  const out: Finding[] = [];
  const taken: Array<[number, number]> = [];
  const overlaps = (s: number, e: number) => taken.some(([a, b]) => s < b && e > a);
  const push = (category: Category, risk: Risk, start: number, end: number) => {
    if (end <= start || overlaps(start, end)) return;
    taken.push([start, end]);
    const raw = text.slice(start, end);
    const before = text.slice(Math.max(0, start - 24), start).replace(/\s+/g, ' ');
    const after = text.slice(end, end + 24).replace(/\s+/g, ' ');
    out.push({ id: `${messageId}@${start}`, messageId, messageIndex, start, end, category, risk, masked: mask(raw), context: `${before}${mask(raw)}${after}` });
  };
  for (const rule of RULES) {
    if (opts.highOnly && rule.risk === 'low') continue;
    rule.re.lastIndex = 0;
    for (let m = rule.re.exec(text); m; m = rule.re.exec(text)) {
      if (m[0].length === 0) { rule.re.lastIndex++; continue; }
      const g = rule.group ? m[rule.group] : m[0];
      if (!g) continue;
      const start = rule.group ? m.index + m[0].indexOf(g) : m.index;
      push(rule.category, rule.risk, start, start + g.length);
    }
  }
  for (const w of opts.customWords ?? []) {
    const word = w.trim();
    if (word.length < 2) continue;
    const re = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    for (let m = re.exec(text); m; m = re.exec(text)) push('custom', 'medium', m.index, m.index + m[0].length);
  }
  return out.sort((a, b) => a.start - b.start);
}

export function scanConversation(conv: Conversation, opts: ScanOptions = {}): Finding[] {
  return conv.messages.flatMap((m, i) => scanText(m.content, m.id, i, opts));
}

export function summarize(findings: Finding[]): Record<Category, number> {
  const out = { 'api-key': 0, token: 0, 'private-key': 0, 'db-url': 0, cookie: 0, password: 0, email: 0, phone: 0, custom: 0 } as Record<Category, number>;
  for (const f of findings) out[f.category]++;
  return out;
}

export type Decision = { action: 'redact' } | { action: 'replace'; with: string } | { action: 'keep' };

export function placeholder(c: Category): string {
  return `[${c.toUpperCase().replace('-', '_')} REDACTED]`;
}

/**
 * A copy of the conversation with each decided finding replaced. Findings
 * without a decision follow `defaultAction` (redact high-risk only by default).
 * Message checksums are left as they were (they describe the source); each
 * changed message gets a conversion note so the receipt shows it changed.
 */
export function applyRedactions(conv: Conversation, findings: Finding[], decisions: Record<string, Decision> = {}, defaultAction: 'redact-high' | 'redact-all' | 'keep' = 'redact-high'): { conv: Conversation; changed: number } {
  const byMsg = new Map<string, Finding[]>();
  for (const f of findings) byMsg.set(f.messageId, [...(byMsg.get(f.messageId) ?? []), f]);
  let changed = 0;
  const messages = conv.messages.map((m) => {
    const list = (byMsg.get(m.id) ?? []).slice().sort((a, b) => b.start - a.start);
    if (!list.length) return m;
    let text = m.content;
    let touched = 0;
    for (const f of list) {
      const d = decisions[f.id] ?? (defaultAction === 'redact-all' || (defaultAction === 'redact-high' && f.risk === 'high') ? { action: 'redact' as const } : { action: 'keep' as const });
      if (d.action === 'keep') continue;
      const rep = d.action === 'replace' ? d.with : placeholder(f.category);
      if (text.slice(f.start, f.end) === m.content.slice(f.start, f.end)) {
        text = text.slice(0, f.start) + rep + text.slice(f.end);
        touched++;
      }
    }
    if (!touched) return m;
    changed += touched;
    return { ...m, content: text, conversionNote: `${touched} sensitive item(s) redacted by the user before transfer` };
  });
  return { conv: { ...conv, messages }, changed };
}
