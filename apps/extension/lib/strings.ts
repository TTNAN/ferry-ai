/**
 * Popup/content UI strings: one language at a time, chosen by the user
 * (stored in ferryLang) or the browser UI language. The handoff prompt that
 * goes into the target AI's composer is separate: it follows the UI language
 * plus one short line in the other (see buildHandoffPrompt in @ferry/core).
 * Pure module: no wxt/browser import, so tests and the screenshot harness
 * can bundle it standalone.
 */
import { supportedNames } from './platforms';

export type Lang = 'zh' | 'en';

export function langFrom(ui: string | undefined, stored: unknown): Lang {
  if (stored === 'zh' || stored === 'en') return stored;
  return (ui ?? 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

type Pair = { zh: string; en: string };
type Fn = Record<'zh' | 'en', (...args: any[]) => string>;

export const S = {
  /** The toggle shows both, the active one first. */
  toggle: { zh: '中 / EN', en: 'EN / 中' },
  themeAuto: { zh: '跟随系统', en: 'Match system' },
  themeDark: { zh: '深色', en: 'Dark' },
  themeLight: { zh: '浅色', en: 'Light' },
  back: { zh: '返回', en: 'Back' },

  currentChat: { zh: '当前对话', en: 'This chat' },
  autoDetected: { zh: '自动识别', en: 'Auto-detected' },
  untitled: { zh: '未命名对话', en: 'Untitled chat' },
  canTake: { zh: '可带走', en: 'Ready' },
  thisPage: { zh: '当前页面', en: 'Open in this tab' },
  notSupportedTitle: { zh: '这个页面不能带走', en: 'Nothing to take on this page' },
  notSupportedMeta: { zh: '打开任一支持的 AI 对话页再点 Ferry', en: 'Open a chat on a supported AI, then click Ferry' },
  usingCapture: { zh: '将使用最近带走的对话', en: 'Will use your latest capture' },

  ferryTo: { zh: '渡到', en: 'Ferry to' },
  lastTarget: { zh: (n: string) => `上次：${n}`, en: (n: string) => `Last: ${n}` },
  takeAndGo: { zh: (n: string) => `带走，在 ${n} 继续`, en: (n: string) => `Take it to ${n}` },
  goWithCapture: { zh: (n: string) => `打开 ${n} 继续`, en: (n: string) => `Continue in ${n}` },
  openChatFirst: { zh: '先打开一个 AI 对话页', en: 'Open an AI chat first' },
  reading: { zh: '正在读取完整对话…', en: 'Reading the whole chat…' },
  takeOnly: { zh: '只带走', en: 'Take only' },
  placeHere: { zh: '放进这里', en: 'Place here' },
  export: { zh: '导出', en: 'Export' },
  copyAll: { zh: '复制全文 + 引导语', en: 'Copy transcript + prompt' },
  exportFull: { zh: '下载完整存档 (.aictx.zip)', en: 'Download full archive (.aictx.zip)' },
  exportLite: { zh: '下载精简版（不含平台原始响应）', en: 'Download lite archive (no raw responses)' },
  shortcutHint: { zh: (k: string) => `快捷键 ${k}`, en: (k: string) => `Shortcut ${k}` },

  recent: { zh: '最近带走', en: 'Recent' },
  clearAll: { zh: '清空', en: 'Clear' },
  confirmClear: { zh: '再点一次清空全部', en: 'Click again to clear all' },
  cleared: { zh: '已清空所有本地存档。', en: 'All local captures cleared.' },
  removeOne: { zh: '删除这条', en: 'Remove' },
  msgs: { zh: (n: number) => `${n} 条`, en: (n: number) => `${n} msgs` },
  ferriedTo: { zh: (n: string) => `已渡到 ${n}`, en: (n: string) => `→ ${n}` },
  current: { zh: '当前', en: 'current' },
  recentPicked: { zh: '已切换到这段对话，继续和导出都会用它。', en: 'Switched to this capture. Continue and Export now use it.' },
  recentGone: { zh: '这段对话的存档已被清理，请重新带走。', en: 'That capture was cleared. Take the chat again.' },
  localOnly: { zh: '本地处理 · 无 Ferry 服务器 · 不自动发送', en: 'Local only · no Ferry servers · you send' },
  uploadNotice: {
    zh: '提醒：目标 AI 网站可能在附件放进来时就立即上传，即使你还没点发送。Ferry 不会替你点发送，也不会把对话传到 Ferry 自己的服务器（Ferry 没有服务器）。',
    en: 'Heads-up: the target AI site may upload a file as soon as it is attached, even before you press send. Ferry never presses send and never sends your chat to a Ferry server (there is none).',
  },
  ovPartial: { zh: (n: string) => `已放进 ${n}，有内容没带上`, en: (n: string) => `Placed in ${n}, some items did not make it` },

  // receipt
  verified: { zh: '已捕获并校验', en: 'Captured & verified' },
  noLoss: { zh: '无丢失', en: 'no loss' },
  someLoss: { zh: '有丢失', en: 'some loss' },
  maybeIncomplete: { zh: '可能不全', en: 'may be partial' },
  capturedPartial: { zh: '已捕获，可能不完整', en: 'Captured, may be partial' },
  capturedLost: { zh: (n: number) => `已捕获，${n} 项没带上`, en: (n: number) => `Captured, ${n} not carried` },
  statMsgs: { zh: '消息', en: 'Messages' },
  statAtt: { zh: '附件', en: 'Files' },
  statBranches: { zh: '分支', en: 'Branches' },
  statSize: { zh: '存档', en: 'Archive' },
  receipt: { zh: '逐项回执', en: 'Per-field receipt' },
  itemsTotal: { zh: (n: number) => `共 ${n} 项`, en: (n: number) => `${n} fields` },
  lgPreserved: { zh: '原样保留', en: 'Preserved' },
  lgConverted: { zh: '格式转换', en: 'Converted' },
  lgRaw: { zh: '原始层留存', en: 'Kept in raw' },
  lgMissing: { zh: '来源未提供', en: 'Not in source' },
  lgLost: { zh: 'Ferry 丢失', en: 'Lost by Ferry' },
  chipConverted: { zh: '转换', en: 'Converted' },
  chipRaw: { zh: '原始层', en: 'Raw' },
  chipKept: { zh: '已带上', en: 'Packed' },
  chipMissing: { zh: '未提供', en: 'Missing' },
  chipUnseen: { zh: '看不到', en: 'Unseen' },
  chipLost: { zh: '丢失', en: 'Lost' },
  nMessages: { zh: (n: number) => `${n} 条消息`, en: (n: number) => (n === 1 ? '1 message' : `${n} messages`) },
  moreItems: { zh: (n: number) => `还有 ${n} 项`, en: (n: number) => `${n} more` },
  allPreserved: { zh: '每一项都原样保留了。', en: 'Every field was preserved as-is.' },
  rawNote: {
    zh: '存档含平台原始响应，可能有界面上没显示的字段。分享给别人前，可以导出精简版。',
    en: 'The archive includes the platform’s raw responses, which may hold fields not shown in the chat. Export the lite version before sharing it.',
  },
  longNote: {
    zh: (t: string) => `这段对话很长（约 ${t} tokens），部分 AI（尤其免费版）可能读不全。可以挑上下文更大的 AI，或导出后分段发送。`,
    en: (t: string) => `This chat is long (~${t} tokens). Some AIs, free tiers especially, may not read all of it. Pick one with a larger context, or export and send it in parts.`,
  },
  warningsHeader: { zh: '这次读取可能不完整：', en: 'This capture may be incomplete:' },
  tokensMeta: { zh: (t: string) => `约 ${t} tokens`, en: (t: string) => `~${t} tokens` },

  // notices
  failedPrefix: { zh: '没成功：', en: 'Failed: ' },
  unknownError: { zh: '未知错误', en: 'unknown error' },
  unsupportedTake: { zh: '这个站点不支持带走。目前支持：', en: 'Take-away is not supported on this site. Supported: ' },
  supportedNames: { zh: supportedNames('zh'), en: supportedNames('en') },
  noStored: { zh: '还没有带走任何对话，先在支持的 AI 对话页点「带走」。', en: 'Nothing captured yet. Take a chat on a supported AI first.' },
  copied: {
    zh: '已复制引导语和全文（不含原始响应）。到目标站点粘贴，检查后自己点发送。',
    en: 'Copied the prompt and full transcript (no raw responses). Paste it on the target site, review, and send yourself.',
  },
  downloaded: { zh: (f: string) => `已下载 ${f}，手动上传到目标站点即可。`, en: (f: string) => `Downloaded ${f}. Upload it to the target site yourself.` },
  pasteDone: {
    zh: '该站没有可用的文件上传，已把引导语和对话全文放进输入框，检查后自己点发送。',
    en: 'No usable upload here: the prompt and full transcript are in the composer. Review and send yourself.',
  },
  uploadFailedPaste: {
    zh: '目标站拒收了附件（常见于未登录），已改为把全文放进输入框；删掉失败的附件，检查后自己点发送。',
    en: 'The site rejected the attachment (often when signed out), so the full transcript went into the composer instead. Remove the failed file, review and send yourself.',
  },
  transcriptDone: {
    zh: '该站不收 zip，已改用单文件对话记录 + 引导语，检查后自己点发送。',
    en: 'This site rejects zip: a single-file transcript plus the prompt are in place. Review and send yourself.',
  },
  archiveReady: { zh: '存档附件和引导语已就位，检查后自己点发送。', en: 'The archive and prompt are in place. Review and send yourself.' },
  lastContinueOk: { zh: (n: string) => `上次已渡到 ${n}，内容在输入框里等你发送。`, en: (n: string) => `Last ferry to ${n} finished. It is waiting in the composer.` },
  lastContinueFail: { zh: (n: string, e: string) => `上次渡到 ${n} 没成功：${e}`, en: (n: string, e: string) => `Last ferry to ${n} did not finish: ${e}` },

  // in-page overlay
  ovFerrying: { zh: (n: string) => `正在渡到 ${n}…`, en: (n: string) => `Ferrying to ${n}…` },
  ovDone: { zh: (n: string) => `已渡到 ${n}`, en: (n: string) => `Arrived in ${n}` },
  ovFailed: { zh: (n: string) => `没能放进 ${n}`, en: (n: string) => `Could not place it in ${n}` },
  ovPending: { zh: (n: string) => `已放进 ${n}，附件待确认`, en: (n: string) => `Placed in ${n}, files unconfirmed` },
  ovConfirmTitle: { zh: '放入文件前，请确认', en: 'Confirm before files are placed' },
  ovConfirmWaiting: { zh: '等你确认后才会放入任何文件。', en: 'Nothing is placed until you confirm.' },
  ovDeclined: { zh: '已取消，没有放入任何文件或文字。', en: 'Cancelled. No file or text was placed.' },
  ovTaking: { zh: '正在带走这段对话…', en: 'Taking this chat…' },
  ovTaken: { zh: (n: string) => `已带走，正在打开 ${n}`, en: (n: string) => `Taken. Opening ${n}` },
  ovTakeFailed: { zh: '没能带走这段对话', en: 'Could not take this chat' },
  stepRead: { zh: '读取完整对话', en: 'Read the whole chat' },
  stepPack: { zh: '打包并校验存档', en: 'Pack and verify the archive' },
  stepPlace: { zh: (n: string) => `打开 ${n}，放入输入框`, en: (n: string) => `Open ${n}, place in composer` },
  stepSend: { zh: '你检查一眼，自己点发送', en: 'You review and press send' },
  ovNeverSends: { zh: 'Ferry 只放进输入框，绝不替你点发送。', en: 'Ferry only fills the composer. It never presses send.' },
  ovClose: { zh: '关闭', en: 'Close' },
  menuParent: { zh: 'Ferry 渡：把这段对话渡到…', en: 'Ferry: take this chat to…' },

  // content.ts messages
  zeroCaptured: {
    zh: '没有读到任何消息（0 条），不会生成存档。滚动一下对话再试；仍然不行请截图反馈。',
    en: 'No messages were captured (0), so no archive was made. Scroll the chat once and retry; if it persists, send a screenshot.',
  },
  noStoredContent: { zh: '还没有带走的对话，请先「带走」。', en: 'No captured conversation. Take a chat first.' },
  storedEmpty: {
    zh: '已存的存档里没有消息（0 条），不能继续。请重新带走。',
    en: 'The stored archive has 0 messages, so Continue is blocked. Take the chat again.',
  },
  targetNoResponse: { zh: '目标页面没有响应，可能没登录或页面没加载完。', en: 'The target page did not respond. It may be signed out or still loading.' },
} satisfies Record<string, Pair | Fn>;

/** Field names from the core preservation report, translated for the receipt. */
export function fieldLabel(field: string, lang: Lang): string {
  const zh = lang === 'zh';
  const fixed: Record<string, [string, string]> = {
    content: ['内容', 'content'], timestamp: ['时间戳', 'timestamp'], title: ['标题', 'title'], branches: ['分支', 'branches'],
    toolCalls: ['工具调用', 'tool calls'], toolCall: ['工具调用', 'tool call'],
  };
  if (fixed[field]) return fixed[field][zh ? 0 : 1];
  if (field.startsWith('attachment:')) return `${zh ? '附件' : 'file'} · ${field.slice('attachment:'.length)}`;
  if (field.startsWith('omitted:')) return `${zh ? '省略' : 'omitted'} · ${field.slice('omitted:'.length)}`;
  return field;
}

const DETAIL_ZH: Record<string, string> = {
  'empty message body': '消息正文为空',
  'source did not provide a timestamp': '来源没有提供时间戳',
  'source did not provide a title': '来源没有提供标题',
  'bytes could not be fetched; reference kept': '下载不了，只记了名字',
  'this adapter cannot see branches; the source may have some': '这个适配器看不到分支，来源可能有',
  'this adapter cannot capture tool calls or reasoning': '这个适配器抓不到工具调用或思考过程',
  'none present in source': '来源里本来就没有',
  'Gemini removed this file (code-execution sandbox); it has no download link': 'Gemini 已删除这个文件（代码执行沙盒），没有下载链接',
  'a Google Docs document in Drive; only its link is kept': '是 Drive 里的 Google 文档，只保留了链接',
  'Gemini gave no download link for this file': 'Gemini 没给这个文件下载链接',
};

/** Detail strings from the core report, translated when known. */
export function detailLabel(detail: string, lang: Lang): string {
  if (lang === 'en') return detail;
  if (DETAIL_ZH[detail]) return DETAIL_ZH[detail];
  const branch = detail.match(/^(\d+) branch\(es\) archived$/);
  if (branch) return `已存档 ${branch[1]} 条分支`;
  const role = detail.match(/^role (.+)$/);
  if (role) return `角色 ${role[1]}`;
  return detail;
}

/** One sentence for the outcome of a Continue (popup notice and overlay footer). */
/** One line on what travelled: messages, files, and what did not make it. */
export function carrySummary(messages: number, attachments: number, notCarried: string[], partial: boolean, lang: Lang): string {
  const carried = attachments - notCarried.length;
  const names = notCarried.slice(0, 3).join(lang === 'zh' ? '、' : ', ') + (notCarried.length > 3 ? (lang === 'zh' ? ` 等 ${notCarried.length} 个` : ` and ${notCarried.length - 3} more`) : '');
  if (lang === 'zh') {
    const head = `带了 ${messages} 条消息${attachments ? `、${carried}/${attachments} 个附件` : ''}。`;
    return head + (notCarried.length ? `没带上：${names}。` : partial ? '读取可能不完整，建议回原页核对。' : '没有丢失。');
  }
  const head = `Carried ${messages} messages${attachments ? ` and ${carried}/${attachments} attachments` : ''}.`;
  return head + (notCarried.length ? ` Not carried: ${names}.` : partial ? ' The read may be incomplete; check the original page.' : ' Nothing lost.');
}

export function continueOutcome(r: { ok?: boolean; uploadFailed?: boolean; formatUsed?: string; error?: string } | undefined, lang: Lang): string {
  if (!r) return S.targetNoResponse[lang];
  if (r.uploadFailed) return S.uploadFailedPaste[lang];
  if (!r.ok) return `${S.failedPrefix[lang]}${r.error ?? S.unknownError[lang]}`;
  if (r.formatUsed === 'paste') return S.pasteDone[lang];
  if (r.formatUsed === 'transcript-md' || r.formatUsed === 'transcript-txt') return S.transcriptDone[lang];
  return S.archiveReady[lang];
}

/** One line on what reached the target page, for the in-page card. */
export function deliveryLine(
  c: { messagesRead: number; messagesPlaced: number; attachmentsTotal: number; attachmentsSaved: number; delivered: number; pending: number; failed: number; excluded: number },
  r: { target: { format: string | null; draftKept: boolean; promptPlaced: boolean } },
  lang: Lang,
): string {
  const zh = lang === 'zh';
  const parts: string[] = [];
  parts.push(zh ? `已读取 ${c.messagesRead} 条消息，放入 ${c.messagesPlaced} 条。` : `Read ${c.messagesRead} messages, placed ${c.messagesPlaced}.`);
  if (c.attachmentsTotal) {
    parts.push(zh ? `附件 ${c.attachmentsTotal} 个：已保存 ${c.attachmentsSaved}，目标页已显示 ${c.delivered}` : `${c.attachmentsTotal} file(s): ${c.attachmentsSaved} saved, ${c.delivered} shown on the page`);
    if (c.pending) parts[parts.length - 1] += zh ? `，待确认 ${c.pending}` : `, ${c.pending} pending`;
    if (c.failed) parts[parts.length - 1] += zh ? `，未交付 ${c.failed}` : `, ${c.failed} not delivered`;
    if (c.excluded) parts[parts.length - 1] += zh ? `，已排除 ${c.excluded}` : `, ${c.excluded} left out`;
    parts[parts.length - 1] += zh ? '。' : '.';
  }
  if (r.target.format === 'paste') parts.push(zh ? '以文本放入输入框（附件无法随文本交付）。' : 'Placed as text (files cannot travel as text).');
  if (r.target.draftKept) parts.push(zh ? '输入框原有草稿已保留在上方。' : 'Your existing draft was kept above it.');
  parts.push(zh ? '检查后自己点发送。' : 'Review it and press send yourself.');
  return parts.join(' ');
}
