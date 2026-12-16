/**
 * Project spaces, memory sets and transfer presets: the user's own notes,
 * kept locally and only ever sent when the user picks them for a transfer.
 */
import type { Conversation } from '@ferry/core';

export interface Project {
  id: string;
  name: string;
  /** One emoji or short glyph, optional. */
  icon?: string;
  color: string;
  description: string;
  background: string;
  stack: string;
  conventions: string;
  memory: string;
  decisions: string;
  nextSteps: string;
  archived?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export const PROJECT_COLORS = ['#2DD4BF', '#60A5FA', '#F59E0B', '#F472B6', '#A78BFA', '#34D399', '#F87171', '#94A3B8'];

export function newProject(name: string, id = `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`): Project {
  return { id, name: name.trim() || 'Untitled', color: PROJECT_COLORS[Math.abs(hashCode(name)) % PROJECT_COLORS.length], description: '', background: '', stack: '', conventions: '', memory: '', decisions: '', nextSteps: '', createdAt: new Date().toISOString() };
}

function hashCode(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h;
}

export type MemoryCategory = 'about' | 'language' | 'style' | 'coding' | 'stack' | 'work' | 'project' | 'instructions' | 'other';
export const MEMORY_CATEGORIES: MemoryCategory[] = ['about', 'language', 'style', 'coding', 'stack', 'work', 'project', 'instructions', 'other'];

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  /** User-defined label when category is 'other'. */
  label?: string;
  text: string;
  /** Marked sensitive: never included unless picked explicitly each time. */
  sensitive?: boolean;
}

/** A named combination of memory items (Dev mode, Writing mode…). */
export interface MemorySet {
  id: string;
  name: string;
  items: MemoryItem[];
  updatedAt?: string;
}

export interface Preset {
  id: string;
  name: string;
  /** '*' = any platform. */
  source: string;
  /** A platform id, or 'local' = save/export only. */
  target: string;
  range: { mode: 'all' | 'last'; lastTurns?: number };
  attachments: boolean;
  compact: 'full' | 'lite';
  memorySetId?: string | null;
  /** Extra guidance placed before Ferry's own handoff prompt. */
  intro?: string;
  exportFormat?: 'zip' | 'md' | 'json' | 'txt' | 'html';
  updatedAt?: string;
}

const CAT_LABEL: Record<MemoryCategory, { zh: string; en: string }> = {
  about: { zh: '关于我', en: 'About me' },
  language: { zh: '语言偏好', en: 'Language' },
  style: { zh: '回答风格', en: 'Answer style' },
  coding: { zh: '编程规范', en: 'Coding conventions' },
  stack: { zh: '技术栈', en: 'Tech stack' },
  work: { zh: '工作背景', en: 'Work' },
  project: { zh: '项目背景', en: 'Project' },
  instructions: { zh: '自定义指令', en: 'Instructions' },
  other: { zh: '其他', en: 'Other' },
};

export function memoryCategoryLabel(c: MemoryCategory, lang: 'zh' | 'en'): string {
  return CAT_LABEL[c][lang];
}

/** The memory text placed before a transfer. Only the items passed in; sensitive ones only when `includeSensitive`. */
export function memoryContext(items: MemoryItem[], lang: 'zh' | 'en', includeSensitive = false): string {
  const kept = items.filter((i) => i.text.trim() && (includeSensitive || !i.sensitive));
  if (!kept.length) return '';
  const head = lang === 'zh' ? '以下是我希望你了解的背景（由我本人提供）：' : 'Some context about me (provided by me):';
  const groups = new Map<string, string[]>();
  for (const i of kept) {
    const label = i.category === 'other' && i.label ? i.label : memoryCategoryLabel(i.category, lang);
    groups.set(label, [...(groups.get(label) ?? []), i.text.trim()]);
  }
  return [head, ...[...groups].map(([k, v]) => `- ${k}: ${v.join('; ')}`)].join('\n');
}

/** A Markdown brief of a project, optionally with recaps of its chats, for "take this project to a new AI". */
export function projectContext(p: Project, chats: Array<{ title: string | null; platform: string; conv?: Conversation }>, lang: 'zh' | 'en', maxCharsPerChat = 4000): string {
  const zh = lang === 'zh';
  const sec = (title: string, body: string) => (body.trim() ? `## ${title}\n\n${body.trim()}\n` : '');
  const lines = [
    `# ${zh ? '项目' : 'Project'}: ${p.name}`,
    '',
    p.description.trim(),
    '',
    sec(zh ? '背景' : 'Background', p.background),
    sec(zh ? '技术栈' : 'Tech stack', p.stack),
    sec(zh ? '开发规范' : 'Conventions', p.conventions),
    sec(zh ? '项目记忆' : 'Project memory', p.memory),
    sec(zh ? '关键决策' : 'Key decisions', p.decisions),
    sec(zh ? '下一步' : 'Next steps', p.nextSteps),
  ];
  if (chats.length) {
    lines.push(`## ${zh ? '关联对话' : 'Linked conversations'}`, '');
    for (const c of chats) {
      lines.push(`### ${c.title ?? (zh ? '未命名对话' : 'Untitled')} (${c.platform})`, '');
      if (c.conv) {
        const tail = c.conv.messages.slice(-6).map((m) => `**${m.role}**: ${m.content}`).join('\n\n');
        lines.push(tail.length > maxCharsPerChat ? `…${tail.slice(-maxCharsPerChat)}` : tail, '');
      }
    }
  }
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim() + '\n';
}
