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

export const S = {
  subtitle: { zh: '把这段对话带去另一个 AI。', en: 'Take this chat to another AI.' },
  take: { zh: '带走这段对话', en: 'Take this chat' },
  cont: { zh: '在这里继续', en: 'Continue here' },
  exp: { zh: '导出存档', en: 'Export archive' },
  expnr: { zh: '导出(不含 raw 层)', en: 'Export without raw' },
  /** The toggle shows the language it switches TO. */
  toggle: { zh: 'EN', en: '中文' },
  supportedNames: { zh: supportedNames('zh'), en: supportedNames('en') },
  continueIn: { zh: '去这里继续:', en: 'Go to:' },
  openAndContinue: { zh: '打开并继续', en: 'Open & continue' },
  opening: {
    zh: '正在打开目标平台,页面加载好后 Ferry 会把存档和引导语放进输入框。回到那个标签页检查后自己点发送。',
    en: 'Opening the target. Once it loads, Ferry places the archive and prompt in the composer. Check it in that tab and send yourself.',
  },
  lastContinueOk: { zh: '上次"打开并继续"已完成:', en: 'Last "Open and continue" finished:' },
  lastContinueFail: { zh: '上次"打开并继续"没成功:', en: 'Last "Open and continue" did not finish:' },
  recent: { zh: '最近带走的对话', en: 'Recent captures' },
  recentPicked: { zh: '已切换到这段对话,继续和导出都会用它。', en: 'Switched to this capture. Continue and Export now use it.' },
  recentGone: { zh: '这段对话的存档已被清理,请重新带走。', en: 'That capture was cleared. Take the chat again.' },
  current: { zh: '当前', en: 'current' },
  msgs: { zh: '条消息', en: 'msgs' },
  unsupportedTake: {
    zh: '这个站点不支持带走。目前支持:',
    en: 'Take-away is not supported on this site. Supported: ',
  },
  failedPrefix: { zh: '失败:', en: 'Failed: ' },
  openChatFirst: { zh: '请先打开一个支持的对话页', en: 'open a supported chat page first' },
  captured: {
    zh: (r: any) => `已捕获并校验(${r.platform}):${r.manifest.messageCount} 条消息、${r.manifest.attachmentCount} 个附件、${r.branchCount} 条分支。`,
    en: (r: any) => `Captured and verified (${r.platform}): ${r.manifest.messageCount} messages, ${r.manifest.attachmentCount} attachments, ${r.branchCount} branches.`,
  },
  archiveSize: { zh: '存档大小: ', en: 'archive size: ' },
  receiptTotals: {
    zh: (t: any) =>
      `逐项回执:保留 ${t.preserved} / 转换 ${t.converted} / Ferry 丢失 ${t.lost}` +
      (t.notProvided ? ` / 来源未提供 ${t.notProvided}` : '') +
      (t.unobservable ? ` / 适配器看不到 ${t.unobservable}` : '') +
      (t.rawRetained ? ` / raw 层留存 ${t.rawRetained}` : ''),
    en: (t: any) =>
      `Per-field receipt: preserved ${t.preserved} / converted ${t.converted} / lost by Ferry ${t.lost}` +
      (t.notProvided ? ` / not provided by source ${t.notProvided}` : '') +
      (t.unobservable ? ` / not observable by this adapter ${t.unobservable}` : '') +
      (t.rawRetained ? ` / retained in raw ${t.rawRetained}` : ''),
  },
  unobservableHeader: {
    zh: '适配器看不到(不确定来源有没有,不是 Ferry 丢的):',
    en: 'Not observable by this adapter (the source may have them; not lost by Ferry):',
  },
  rawRetainedHeader: {
    zh: '可读层未收录(raw 层留存):',
    en: 'Not in the readable layer (retained in raw):',
  },
  notProvidedHeader: {
    zh: '来源没有提供(不是 Ferry 丢的):',
    en: 'Not provided by the source (not lost by Ferry):',
  },
  notProvidedForN: {
    zh: (n: number) => `:${n} 条消息都没有`,
    en: (n: number) => `: not provided for ${n} messages`,
  },
  lostHeader: { zh: 'Ferry 丢失明细:', en: 'Lost by Ferry:' },
  nothingLost: { zh: 'Ferry 没有丢失任何内容。', en: 'Nothing lost by Ferry.' },
  rawIncluded: {
    zh: '存档含 raw/source.json:平台原始响应逐字留存,可能含可读层未显示的字段;上传或分享此存档即一并包含。',
    en: "The archive includes raw/source.json: the platform's verbatim raw responses, which may contain fields not shown in the readable layer. Uploading or sharing this archive includes them.",
  },
  warningsHeader: { zh: '注意:这次读取可能不完整:', en: 'Heads-up: this capture may be incomplete:' },
  unsupportedContinue: {
    zh: '这个站点不在支持列表里,没法直接放进输入框。你可以改用下面两种方式带过去:',
    en: 'This site is not supported yet, so Ferry cannot place the archive here. Use one of these instead:',
  },
  copyPrompt: { zh: '复制全文+引导语', en: 'Copy transcript + prompt' },
  downloadArchive: { zh: '下载存档', en: 'Download archive' },
  noStored: {
    zh: '还没有带走任何对话,请先在支持的站点点"带走这段对话"。',
    en: 'No captured conversation - take a chat on a supported site first.',
  },
  copied: {
    zh: '已复制引导语和全文(可读层,不含 raw)。到目标站点粘贴,检查后自己点发送。',
    en: 'Copied the prompt and full transcript (readable layer only, no raw). Paste it on the target site, review, and send yourself.',
  },
  downloaded: {
    zh: (filename: string) => `已下载 ${filename},手动上传到目标站点即可。`,
    en: (filename: string) => `Downloaded ${filename} - upload it to the target site manually.`,
  },
  pasteDone: {
    zh: '该站没有可用的文件上传,已把引导语和对话全文直接放进输入框,请检查后自己点发送。',
    en: 'No usable upload here: prompt and full transcript were placed in the composer. Review and send yourself.',
  },
  uploadFailedPaste: {
    zh: '目标站拒收了附件(常见于未登录),已改为把引导语和对话全文放进输入框;失败的附件可以删掉,检查后自己点发送。',
    en: 'The site rejected the attachment (often when signed out): prompt and full transcript were placed in the composer instead. Remove the failed file, review and send yourself.',
  },
  transcriptDone: {
    zh: '该站不收 zip,已改用单文件对话记录(.md/.txt,不含 raw 层)+引导语,请检查后自己点发送。',
    en: 'This site rejects zip: a single-file transcript (no raw layer) plus the prompt are ready. Review and send yourself.',
  },
  archiveReady: { zh: '存档附件和引导语已就位,请检查后自己点发送。', en: 'The archive and prompt are in place. Review and send yourself.' },
  unknownError: { zh: '未知错误', en: 'unknown error' },
  // content.ts messages
  zeroCaptured: {
    zh: '没有读到任何消息(0 条),不会生成存档。请滚动一下对话再试一次,仍然不行请截图反馈。',
    en: 'No messages were captured (0), so no archive was made. Scroll the chat once and retry; if it persists, send a screenshot.',
  },
  noStoredContent: { zh: '还没有带走的对话,请先"带走这段对话"。', en: 'No captured conversation - run Take this chat first.' },
  storedEmpty: {
    zh: '已存的存档里没有消息(0 条),不能继续。请重新"带走这段对话"。',
    en: 'The stored archive has 0 messages, so Continue is blocked. Take the chat again.',
  },
} satisfies Record<string, Pair | Record<'zh' | 'en', (...args: any[]) => string>>;

/** Field names from the core preservation report, translated for the receipt. */
export function fieldLabel(field: string, lang: Lang): string {
  if (lang === 'en') return field;
  const fixed: Record<string, string> = {
    content: '内容', timestamp: '时间戳', title: '标题', branches: '分支',
    toolCalls: '工具调用', toolCall: '工具调用',
  };
  if (fixed[field]) return fixed[field];
  if (field.startsWith('attachment:')) return `附件:${field.slice('attachment:'.length)}`;
  if (field.startsWith('omitted:')) return `省略:${field.slice('omitted:'.length)}`;
  return field;
}

const DETAIL_ZH: Record<string, string> = {
  'empty message body': '消息正文为空',
  'source did not provide a timestamp': '来源没有提供时间戳',
  'source did not provide a title': '来源没有提供标题',
  'bytes could not be fetched; reference kept': '文件内容没有拿到,保留了引用',
  'this adapter cannot see branches; the source may have some': '这个适配器看不到分支,来源可能有',
  'this adapter cannot capture tool calls or reasoning': '这个适配器抓不到工具调用或思考过程',
  'none present in source': '来源里本来就没有',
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
