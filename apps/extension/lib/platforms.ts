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
  caps: AdapterCapabilities;
}

/**
 * What each adapter can do, and how well that is verified. This is the one
 * source of truth: the popup, the history page, the website's platform
 * matrix and the README table are all generated from it. "tested" means a
 * real signed-in account on the real site; recorded fixtures and simulated
 * pages count as "partial" at most, and never as tested.
 */
export interface AdapterCapabilities {
  /** How the chat is read: the platform's own web API, the page DOM, or API with DOM fallback. */
  capture: 'api' | 'dom' | 'hybrid';
  /** The raw platform payload is kept in the archive (raw/source.json). */
  raw: boolean;
  attachments: boolean;
  branches: boolean | 'one';
  toolCalls: boolean;
  /** Ferry offers files to the upload control when the page has one (decided on the page at delivery). */
  fileUpload: boolean;
  inlineFallback: boolean;
  /** Real-account verification of reading (capture) and placing (deliver). */
  verification: { capture: Verification; deliver: Verification };
  /** Automated tests that exist for this adapter. */
  automated: Array<'fixtures' | 'simulated-page'>;
  /** Date of the last real-site check, if any (YYYY-MM-DD). */
  lastVerifiedAt?: string;
  /** Plain-language limits, both languages. */
  limits: { zh: string; en: string };
}

export type Verification = 'tested' | 'guest' | 'untested';

const p = (id: string, zh: string, en: string, patterns: string[], newChatUrl: string, caps: AdapterCapabilities): Platform => ({
  id,
  name: { zh, en },
  patterns,
  newChatUrl,
  icon: `platforms/${id}.png`,
  caps,
});

const base = { fileUpload: true, inlineFallback: true } as const;

export const PLATFORMS: Platform[] = [
  p('chatgpt', 'ChatGPT', 'ChatGPT', ['https://chatgpt.com/*'], 'https://chatgpt.com/', {
    ...base, capture: 'api', raw: true, attachments: true, branches: true, toolCalls: true,
    verification: { capture: 'untested', deliver: 'untested' }, automated: ['fixtures', 'simulated-page'],
    limits: { zh: '附件经 ChatGPT 的文件接口下载，过期的文件读不到。', en: 'Files come through ChatGPT\'s files API; expired files cannot be read.' },
  }),
  p('claude', 'Claude', 'Claude', ['https://claude.ai/*'], 'https://claude.ai/new', {
    ...base, capture: 'api', raw: true, attachments: true, branches: true, toolCalls: true,
    verification: { capture: 'untested', deliver: 'untested' }, automated: ['fixtures'],
    limits: { zh: '上传的文档以 Claude 提取的文本保存，不一定是原文件。', en: 'Uploaded documents are kept as the text Claude extracted, not always the original file.' },
  }),
  p('gemini', 'Gemini', 'Gemini', ['https://gemini.google.com/*'], 'https://gemini.google.com/app', {
    ...base, capture: 'hybrid', raw: true, attachments: true, branches: 'one', toolCalls: false,
    verification: { capture: 'guest', deliver: 'untested' }, automated: ['fixtures', 'simulated-page'], lastVerifiedAt: '2026-12-08',
    limits: { zh: 'Gemini 只保留一条可见分支；代码沙盒里已删除的文件拿不到；Firefox 读不到没有直链的文件卡片。', en: 'Gemini keeps one visible branch; files its code sandbox deleted are gone; Firefox cannot read file cards without a link.' },
  }),
  p('deepseek', 'DeepSeek', 'DeepSeek', ['https://chat.deepseek.com/*', 'https://www.deepseek.com/*'], 'https://chat.deepseek.com/', {
    ...base, capture: 'hybrid', raw: true, attachments: true, branches: true, toolCalls: true,
    verification: { capture: 'untested', deliver: 'untested' }, automated: ['fixtures'],
    limits: { zh: '接口读不到时退回页面抓取，此时看不到分支。', en: 'Falls back to reading the page when the API fails; branches are not visible then.' },
  }),
  p('kimi', 'Kimi', 'Kimi', ['https://kimi.com/*', 'https://www.kimi.com/*', 'https://kimi.moonshot.cn/*'], 'https://www.kimi.com/', {
    ...base, capture: 'hybrid', raw: true, attachments: true, branches: true, toolCalls: true,
    verification: { capture: 'untested', deliver: 'guest' }, automated: ['fixtures', 'simulated-page'], lastVerifiedAt: '2026-12-08',
    limits: { zh: '未登录时 Kimi 拒收文件，Ferry 改为文本。', en: 'Kimi refuses files when signed out; Ferry falls back to text.' },
  }),
  p('doubao', '豆包', 'Doubao', ['https://www.doubao.com/*', 'https://doubao.com/*'], 'https://www.doubao.com/chat/', {
    ...base, capture: 'dom', raw: false, attachments: true, branches: false, toolCalls: false,
    verification: { capture: 'untested', deliver: 'untested' }, automated: ['fixtures'],
    limits: { zh: '只读页面内容：看不到分支和工具调用，也没有时间戳。', en: 'Reads the page only: no branches, tool calls or timestamps.' },
  }),
  p('yuanbao', '元宝', 'Yuanbao', ['https://yuanbao.tencent.com/*'], 'https://yuanbao.tencent.com/chat', {
    ...base, capture: 'dom', raw: false, attachments: true, branches: false, toolCalls: false,
    verification: { capture: 'guest', deliver: 'untested' }, automated: ['fixtures', 'simulated-page'],
    limits: { zh: '只读页面内容：看不到分支和工具调用。', en: 'Reads the page only: no branches or tool calls.' },
  }),
  p('grok', 'Grok', 'Grok', ['https://grok.com/*'], 'https://grok.com/', {
    ...base, capture: 'hybrid', raw: true, attachments: true, branches: true, toolCalls: true,
    verification: { capture: 'untested', deliver: 'untested' }, automated: ['fixtures'],
    limits: { zh: '接口为尽力实现，页面改版可能失效。', en: 'The API path is best-effort and may break when the site changes.' },
  }),
];

export const MATCH_PATTERNS: string[] = PLATFORMS.flatMap((x) => x.patterns);

/** Adapters that read the platform's own API (so branches and tool calls are visible). */
export const API_CAPABLE = PLATFORMS.filter((x) => x.caps.capture !== 'dom' && x.id !== 'gemini').map((x) => x.id);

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
