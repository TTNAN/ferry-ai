/**
 * The one list of platforms Ferry runs on: content-script match patterns,
 * display names, icons, and the page Ferry opens to start a fresh chat there.
 * Pure module: no wxt/browser import, so wxt.config, tests and the popup
 * can all read it.
 */
export interface Platform {
  id: string;
  name: { zh: string; en: string };
  /** Content-script match patterns for this platform's chat pages. */
  patterns: string[];
  /** Where "Continue in ..." opens a new chat. */
  newChatUrl: string;
  /** Extension-relative icon path (public/platforms). */
  icon: string;
}

const p = (id: string, zh: string, en: string, patterns: string[], newChatUrl: string): Platform => ({
  id,
  name: { zh, en },
  patterns,
  newChatUrl,
  icon: `platforms/${id}.png`,
});

export const PLATFORMS: Platform[] = [
  p('chatgpt', 'ChatGPT', 'ChatGPT', ['https://chatgpt.com/*'], 'https://chatgpt.com/'),
  p('claude', 'Claude', 'Claude', ['https://claude.ai/*'], 'https://claude.ai/new'),
  p('gemini', 'Gemini', 'Gemini', ['https://gemini.google.com/*'], 'https://gemini.google.com/app'),
  p('deepseek', 'DeepSeek', 'DeepSeek', ['https://chat.deepseek.com/*', 'https://www.deepseek.com/*'], 'https://chat.deepseek.com/'),
  p('kimi', 'Kimi', 'Kimi', ['https://kimi.com/*', 'https://www.kimi.com/*', 'https://kimi.moonshot.cn/*'], 'https://www.kimi.com/'),
  p('doubao', '豆包', 'Doubao', ['https://www.doubao.com/*', 'https://doubao.com/*'], 'https://www.doubao.com/chat/'),
  p('yuanbao', '元宝', 'Yuanbao', ['https://yuanbao.tencent.com/*'], 'https://yuanbao.tencent.com/chat'),
  p('grok', 'Grok', 'Grok', ['https://grok.com/*'], 'https://grok.com/'),
];

export const MATCH_PATTERNS: string[] = PLATFORMS.flatMap((x) => x.patterns);

/** Adapters that read the platform's own API (so branches and tool calls are visible). */
export const API_CAPABLE = ['chatgpt', 'claude', 'grok', 'deepseek', 'kimi'];

export const DEFAULT_TARGET = 'claude';

export function platformById(id: string | null | undefined): Platform | undefined {
  return PLATFORMS.find((x) => x.id === id);
}

function patternToRegExp(pattern: string): RegExp {
  const esc = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${esc}$`);
}

/** The platform whose chat pages include this URL, if any. */
export function platformByUrl(url: string | null | undefined): Platform | undefined {
  if (!url) return undefined;
  return PLATFORMS.find((x) => x.patterns.some((pat) => patternToRegExp(pat).test(url)));
}

export function supportedNames(lang: 'zh' | 'en'): string {
  return PLATFORMS.map((x) => x.name[lang]).join(lang === 'zh' ? '、' : ', ');
}

const BRANDS = /^(kimi|kimi\.ai|gemini|google gemini|claude|chatgpt|grok|deepseek|豆包|元宝|腾讯元宝|doubao|yuanbao|new chat|新对话|新会话|新建对话)$/i;

/** A tab title minus the site's brand suffix; null when it is only the brand. */
export function cleanTitle(title: string | null | undefined): string | null {
  if (!title) return null;
  const parts = title.split(/\s+[-|·–—]\s+/).map((x) => x.trim()).filter(Boolean);
  const kept = parts.filter((x) => !BRANDS.test(x));
  const t = kept.join(' - ').trim();
  return t.length > 0 ? t : null;
}
