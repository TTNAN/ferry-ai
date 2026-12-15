/**
 * Importing conversations the user exported themselves, and handing a coding
 * agent's work over to another agent.
 *
 * Ferry cannot reach desktop apps or CLIs from a browser extension. Instead
 * the user picks an export file (official account exports, Open WebUI's chat
 * export, or any JSON with a messages array) and Ferry turns it into a normal
 * conversation; and for coding agents (Claude Code, Codex, Cursor) Ferry
 * writes a HANDOFF.md the user drops into the repository. No platform access
 * control is bypassed: only files the user chose are read.
 */
import { buildConversation, type Conversation, type SimpleMessageInput } from '@ferry/core';

export type ImportKind = 'chatgpt-export' | 'claude-export' | 'open-webui' | 'generic';

const roleOf = (r: unknown): SimpleMessageInput['role'] => {
  const s = String(r ?? '').toLowerCase();
  if (s === 'user' || s === 'human') return 'user';
  if (s === 'assistant' || s === 'ai' || s === 'bot' || s === 'model') return 'assistant';
  if (s === 'tool') return 'tool_result';
  return 'system';
};

const text = (x: unknown): string => {
  if (typeof x === 'string') return x;
  if (Array.isArray(x)) return x.map(text).filter(Boolean).join('\n');
  if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>;
    if (typeof o.text === 'string') return o.text;
    if (Array.isArray(o.parts)) return text(o.parts);
    if (typeof o.content === 'string') return o.content;
  }
  return '';
};

const iso = (t: unknown): string | null => {
  if (typeof t === 'number') return new Date(t < 1e12 ? t * 1000 : t).toISOString();
  if (typeof t === 'string' && !Number.isNaN(Date.parse(t))) return new Date(t).toISOString();
  return null;
};

interface Parsed { kind: ImportKind; title: string | null; id: string; messages: SimpleMessageInput[] }

function fromChatGPT(c: Record<string, unknown>): Parsed | null {
  const mapping = c.mapping as Record<string, { message?: { author?: { role?: string }; content?: unknown; create_time?: number }; parent?: string | null }> | undefined;
  if (!mapping) return null;
  // Walk back from the current node, so only the branch the user ended on is kept.
  let node = (c.current_node as string | undefined) ?? Object.keys(mapping).find((k) => !Object.values(mapping).some((n) => n.parent === k));
  const chain: SimpleMessageInput[] = [];
  const guard = new Set<string>();
  while (node && mapping[node] && !guard.has(node)) {
    guard.add(node);
    const m = mapping[node].message;
    const body = m ? text(m.content) : '';
    const role = roleOf(m?.author?.role);
    if (m && body.trim() && role !== 'system') chain.unshift({ role, content: body, createdAt: iso(m.create_time) });
    node = mapping[node].parent ?? undefined;
  }
  return { kind: 'chatgpt-export', title: (c.title as string) ?? null, id: String(c.id ?? c.conversation_id ?? 'chatgpt-import'), messages: chain };
}

function fromClaude(c: Record<string, unknown>): Parsed | null {
  const msgs = c.chat_messages as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(msgs)) return null;
  return {
    kind: 'claude-export',
    title: (c.name as string) || null,
    id: String(c.uuid ?? 'claude-import'),
    messages: msgs.map((m) => ({ role: roleOf(m.sender), content: text(m.text) || text(m.content), createdAt: iso(m.created_at) })).filter((m) => m.content.trim()),
  };
}

function fromOpenWebUI(c: Record<string, unknown>): Parsed | null {
  const chat = c.chat as Record<string, unknown> | undefined;
  if (!chat) return null;
  let list = chat.messages as Array<Record<string, unknown>> | undefined;
  const hist = chat.history as { messages?: Record<string, Record<string, unknown>>; currentId?: string } | undefined;
  if ((!Array.isArray(list) || !list.length) && hist?.messages) {
    const chain: Array<Record<string, unknown>> = [];
    let id = hist.currentId;
    while (id && hist.messages[id]) { chain.unshift(hist.messages[id]); id = hist.messages[id].parentId as string | undefined; }
    list = chain;
  }
  if (!Array.isArray(list)) return null;
  return {
    kind: 'open-webui',
    title: ((c.title ?? chat.title) as string) || null,
    id: String(c.id ?? 'open-webui-import'),
    messages: list.map((m) => ({ role: roleOf(m.role), content: text(m.content), createdAt: iso(m.timestamp) })).filter((m) => m.content.trim()),
  };
}

function fromGeneric(c: Record<string, unknown>): Parsed | null {
  const list = (c.messages ?? c.conversation ?? c.history) as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(list)) return null;
  const messages = list.map((m) => ({ role: roleOf(m.role ?? m.sender ?? m.author), content: text(m.content ?? m.text ?? m.message), createdAt: iso(m.timestamp ?? m.created_at ?? m.time) })).filter((m) => m.content.trim());
  if (!messages.length) return null;
  return { kind: 'generic', title: ((c.title ?? c.name) as string) || null, id: String(c.id ?? 'import'), messages };
}

/** Every conversation found in an export file's JSON. Unknown shapes return an empty list. */
export async function importConversations(json: unknown, sourcePlatform?: string): Promise<Array<{ kind: ImportKind; conv: Conversation }>> {
  const items = Array.isArray(json) ? json : json && typeof json === 'object' && Array.isArray((json as { chats?: unknown }).chats) ? (json as { chats: unknown[] }).chats : [json];
  const out: Array<{ kind: ImportKind; conv: Conversation }> = [];
  for (const it of items.slice(0, 2000)) {
    if (!it || typeof it !== 'object') continue;
    const o = it as Record<string, unknown>;
    const p = fromChatGPT(o) ?? fromClaude(o) ?? fromOpenWebUI(o) ?? fromGeneric(o);
    if (!p || !p.messages.length) continue;
    const platform = sourcePlatform ?? { 'chatgpt-export': 'chatgpt', 'claude-export': 'claude', 'open-webui': 'open-webui', generic: 'import' }[p.kind];
    const conv = await buildConversation({ sourcePlatform: platform, conversationId: p.id, title: p.title, messages: p.messages });
    conv.manifest.exportedAt = new Date().toISOString();
    out.push({ kind: p.kind, conv });
  }
  return out;
}

// ---------- coding agent handoff ----------

export interface AgentHandoff {
  project: string;
  goal: string;
  done: string;
  files: string;
  changes: string;
  testsRun: string;
  testResults: string;
  openIssues: string;
  next: string;
  conventions: string;
}

export const EMPTY_HANDOFF: AgentHandoff = { project: '', goal: '', done: '', files: '', changes: '', testsRun: '', testResults: '', openIssues: '', next: '', conventions: '' };

/**
 * HANDOFF.md for Claude Code, Codex, Cursor or any agent that reads files in
 * the repository. Empty sections are left out.
 */
export function buildAgentHandoff(h: AgentHandoff, lang: 'zh' | 'en'): string {
  const zh = lang === 'zh';
  const L = zh
    ? { title: '交接说明', goal: '当前目标', done: '已完成', files: '修改的文件', changes: '变更摘要', tests: '已运行的测试', results: '测试结果', open: '未解决的问题', next: '下一步建议', conv: '开发规范', note: '这份交接由上一个助手的工作整理而来。请先阅读，再继续；不确定的地方先问。' }
    : { title: 'Handoff', goal: 'Current goal', done: 'Done so far', files: 'Files changed', changes: 'Summary of changes', tests: 'Tests run', results: 'Test results', open: 'Open issues', next: 'Suggested next steps', conv: 'Conventions', note: 'This handoff summarises the previous agent\'s work. Read it before continuing; ask when something is unclear.' };
  const sec = (t: string, b: string) => (b.trim() ? `## ${t}\n\n${b.trim()}\n` : '');
  return [
    `# ${L.title}${h.project.trim() ? `: ${h.project.trim()}` : ''}`,
    '',
    `> ${L.note}`,
    '',
    sec(L.goal, h.goal), sec(L.done, h.done), sec(L.files, h.files), sec(L.changes, h.changes),
    sec(L.tests, h.testsRun), sec(L.results, h.testResults), sec(L.open, h.openIssues), sec(L.next, h.next), sec(L.conv, h.conventions),
  ].filter(Boolean).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
