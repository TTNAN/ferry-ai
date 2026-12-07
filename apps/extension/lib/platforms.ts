/**
 * The one list of platforms Ferry runs on: content-script match patterns,
 * display names, and the page Ferry opens to start a fresh chat there.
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
}

export const PLATFORMS: Platform[] = [
  { id: 'chatgpt', name: { zh: 'ChatGPT', en: 'ChatGPT' }, patterns: ['https://chatgpt.com/*'], newChatUrl: 'https://chatgpt.com/' },
  { id: 'claude', name: { zh: 'Claude', en: 'Claude' }, patterns: ['https://claude.ai/*'], newChatUrl: 'https://claude.ai/new' },
  { id: 'gemini', name: { zh: 'Gemini', en: 'Gemini' }, patterns: ['https://gemini.google.com/*'], newChatUrl: 'https://gemini.google.com/app' },
  { id: 'deepseek', name: { zh: 'DeepSeek', en: 'DeepSeek' }, patterns: ['https://chat.deepseek.com/*', 'https://www.deepseek.com/*'], newChatUrl: 'https://chat.deepseek.com/' },
  { id: 'kimi', name: { zh: 'Kimi', en: 'Kimi' }, patterns: ['https://kimi.com/*', 'https://www.kimi.com/*', 'https://kimi.moonshot.cn/*'], newChatUrl: 'https://www.kimi.com/' },
  { id: 'grok', name: { zh: 'Grok', en: 'Grok' }, patterns: ['https://grok.com/*'], newChatUrl: 'https://grok.com/' },
  { id: 'doubao', name: { zh: '豆包', en: 'Doubao' }, patterns: ['https://www.doubao.com/*', 'https://doubao.com/*'], newChatUrl: 'https://www.doubao.com/chat/' },
  { id: 'yuanbao', name: { zh: '元宝', en: 'Yuanbao' }, patterns: ['https://yuanbao.tencent.com/*'], newChatUrl: 'https://yuanbao.tencent.com/chat' },
];

export const MATCH_PATTERNS: string[] = PLATFORMS.flatMap((p) => p.patterns);

/** Adapters that read the platform's own API (so branches and tool calls are visible). */
export const API_CAPABLE = ['chatgpt', 'claude', 'grok', 'deepseek', 'kimi'];

export function platformById(id: string): Platform | undefined {
  return PLATFORMS.find((p) => p.id === id);
}

export function supportedNames(lang: 'zh' | 'en'): string {
  return PLATFORMS.map((p) => p.name[lang]).join(lang === 'zh' ? '、' : ', ');
}
