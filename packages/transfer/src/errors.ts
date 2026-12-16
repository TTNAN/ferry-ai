/**
 * Standard Ferry errors. Every failure the user can see maps to one code with
 * a plain explanation in both languages, whether a retry can help, and what
 * to do next. Raw exception text never reaches the UI as-is: it is reduced to
 * a short, redacted diagnostic line (see sanitizeDetail).
 */

export type FerryErrorCode =
  | 'UNSUPPORTED_PLATFORM'
  | 'NOT_LOGGED_IN'
  | 'CAPTURE_FAILED'
  | 'EMPTY_CONVERSATION'
  | 'ATTACHMENT_UNAVAILABLE'
  | 'UPLOAD_REJECTED'
  | 'UPLOAD_TIMEOUT'
  | 'FILE_TOO_LARGE'
  | 'FORMAT_UNSUPPORTED'
  | 'COMPOSER_NOT_FOUND'
  | 'TARGET_NOT_READY'
  | 'TARGET_MISMATCH'
  | 'STORAGE_FULL'
  | 'TRANSFER_CANCELLED'
  | 'TRANSFER_TIMEOUT'
  | 'SNAPSHOT_MISSING'
  | 'ALREADY_DELIVERED'
  | 'VERIFICATION_UNKNOWN'
  | 'NETWORK'
  | 'UNKNOWN';

type Lang = 'zh' | 'en';
interface Text { title: string; fix: string }

export interface ErrorInfo {
  retryable: boolean;
  zh: Text;
  en: Text;
}

export const ERRORS: Record<FerryErrorCode, ErrorInfo> = {
  UNSUPPORTED_PLATFORM: {
    retryable: false,
    zh: { title: '这个页面不是 Ferry 支持的 AI 对话页', fix: '打开 ChatGPT、Claude、Gemini 等支持的平台上的一段对话再试。' },
    en: { title: 'This page is not a supported AI chat', fix: 'Open a conversation on ChatGPT, Claude, Gemini or another supported platform.' },
  },
  NOT_LOGGED_IN: {
    retryable: true,
    zh: { title: '目标平台好像没有登录', fix: '在那个标签页登录后，点“重试”。' },
    en: { title: 'You seem to be signed out of the target', fix: 'Sign in on that tab, then press Retry.' },
  },
  CAPTURE_FAILED: {
    retryable: true,
    zh: { title: '没能读取这段对话', fix: '刷新页面、滚动一下对话后重试。平台改版时也会这样，可以到 GitHub 反馈。' },
    en: { title: 'Could not read this conversation', fix: 'Reload the page, scroll the chat once and retry. A site redesign can also cause this; report it on GitHub.' },
  },
  EMPTY_CONVERSATION: {
    retryable: true,
    zh: { title: '没有读到任何消息', fix: '确认这一页打开的是一段已有消息的对话，滚动一下再试。' },
    en: { title: 'No messages were found', fix: 'Make sure this tab shows a conversation with messages, scroll once and retry.' },
  },
  ATTACHMENT_UNAVAILABLE: {
    retryable: true,
    zh: { title: '有附件读不到', fix: '可以在原页面手动下载这些文件，再自己拖到目标对话里。' },
    en: { title: 'Some files could not be read', fix: 'Download them from the original page and drop them into the target chat yourself.' },
  },
  UPLOAD_REJECTED: {
    retryable: true,
    zh: { title: '目标网站拒收了文件', fix: '常见原因是未登录或免费版不收文件。Ferry 已改用文本；也可以下载存档后手动上传。' },
    en: { title: 'The target site rejected the file', fix: 'Often because you are signed out or on a plan without uploads. Ferry fell back to text; you can also download the archive and upload it yourself.' },
  },
  UPLOAD_TIMEOUT: {
    retryable: true,
    zh: { title: '上传太久没有结果', fix: '看一眼目标页面的附件是否还在转圈。卡住的话删掉它再点“重试”。' },
    en: { title: 'The upload did not finish in time', fix: 'Check whether the attachment is still spinning on the target page. If it is stuck, remove it and press Retry.' },
  },
  FILE_TOO_LARGE: {
    retryable: false,
    zh: { title: '文件超过目标网站的大小限制', fix: '只迁移最近几轮，或使用精简存档。' },
    en: { title: 'The file is larger than the target allows', fix: 'Transfer only the latest turns, or use the lite archive.' },
  },
  FORMAT_UNSUPPORTED: {
    retryable: true,
    zh: { title: '目标网站不收这种文件格式', fix: 'Ferry 会自动换成 Markdown、TXT 或文本。' },
    en: { title: 'The target does not accept this file type', fix: 'Ferry switches to Markdown, TXT or plain text automatically.' },
  },
  COMPOSER_NOT_FOUND: {
    retryable: true,
    zh: { title: '找不到目标网站的输入框', fix: '等页面加载完再点“重试”，或复制文本手动粘贴。' },
    en: { title: 'Could not find the message box on the target', fix: 'Wait for the page to finish loading and press Retry, or copy the text and paste it yourself.' },
  },
  TARGET_NOT_READY: {
    retryable: true,
    zh: { title: '目标页面还没准备好', fix: '页面可能还在加载或需要登录。准备好后点“重试”。' },
    en: { title: 'The target page is not ready yet', fix: 'It may still be loading or need a sign-in. Press Retry when it is ready.' },
  },
  TARGET_MISMATCH: {
    retryable: false,
    zh: { title: '目标页面和这次迁移选的平台不一致', fix: 'Ferry 没有放入任何内容。请从 Ferry 重新发起。' },
    en: { title: 'This page is not the platform this transfer was for', fix: 'Nothing was placed. Start the transfer again from Ferry.' },
  },
  STORAGE_FULL: {
    retryable: false,
    zh: { title: '浏览器本地空间不够了', fix: '在“历史”里删掉一些旧记录或附件，再试一次。' },
    en: { title: 'The browser is out of local storage', fix: 'Delete some old records or files in History and try again.' },
  },
  TRANSFER_CANCELLED: {
    retryable: true,
    zh: { title: '迁移已取消', fix: '需要的话可以重新开始。' },
    en: { title: 'Transfer cancelled', fix: 'You can start it again any time.' },
  },
  TRANSFER_TIMEOUT: {
    retryable: true,
    zh: { title: '迁移超时', fix: '目标页面可能卡住了。点“重试”或复制文本手动粘贴。' },
    en: { title: 'The transfer timed out', fix: 'The target page may be stuck. Press Retry, or copy the text and paste it yourself.' },
  },
  SNAPSHOT_MISSING: {
    retryable: false,
    zh: { title: '这次迁移的数据已被清理', fix: '回到原对话重新迁移。' },
    en: { title: 'The data for this transfer has been cleared', fix: 'Go back to the original chat and transfer it again.' },
  },
  ALREADY_DELIVERED: {
    retryable: false,
    zh: { title: '这次迁移已经放入过一次', fix: 'Ferry 没有重复上传。需要再放一次请点“重试”。' },
    en: { title: 'This transfer was already placed once', fix: 'Ferry did not upload it twice. Press Retry to place it again.' },
  },
  VERIFICATION_UNKNOWN: {
    retryable: false,
    zh: { title: '无法确认目标网站是否收到', fix: '看一眼目标页面：附件显示正常就可以发送。' },
    en: { title: 'Could not confirm the target received it', fix: 'Check the target page: if the attachment looks fine, you can send.' },
  },
  NETWORK: {
    retryable: true,
    zh: { title: '网络出错了', fix: '检查网络后重试。' },
    en: { title: 'A network error occurred', fix: 'Check your connection and retry.' },
  },
  UNKNOWN: {
    retryable: true,
    zh: { title: '出了点意外', fix: '重试一次；仍不行的话，到 GitHub 提 issue 并附上诊断信息。' },
    en: { title: 'Something unexpected happened', fix: 'Retry once. If it keeps happening, open a GitHub issue with the diagnostic line.' },
  },
};

export interface FerryError {
  code: FerryErrorCode;
  /** Short redacted diagnostic, safe to show in "details" and to paste into an issue. */
  detail?: string;
}

export function isErrorCode(x: unknown): x is FerryErrorCode {
  return typeof x === 'string' && x in ERRORS;
}

const SECRETISH: RegExp[] = [
  /\b(sk|pk|rk|ghp|gho|ghs|github_pat|xox[abpr]|AKIA|AIza)[-_A-Za-z0-9]{8,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g, // JWT
  /\bBearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  /([?&](token|key|sig|signature|auth|session|code)=)[^&\s]+/gi,
];

/** Strip anything secret-looking and cap the length, so a diagnostic is safe to show and share. */
export function sanitizeDetail(text: unknown, max = 200): string {
  let s = typeof text === 'string' ? text : text instanceof Error ? `${text.name}: ${text.message}` : String(text ?? '');
  s = s.split('\n')[0];
  for (const re of SECRETISH) s = s.replace(re, (m, p1) => (typeof p1 === 'string' && m.startsWith(p1) && /[?&]/.test(p1) ? `${p1}[redacted]` : '[redacted]'));
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** Map a thrown value to a Ferry error. Quota errors become STORAGE_FULL; network failures NETWORK. */
export function toFerryError(e: unknown, fallback: FerryErrorCode = 'UNKNOWN'): FerryError {
  if (e && typeof e === 'object' && 'code' in e && isErrorCode((e as { code: unknown }).code)) {
    const fe = e as FerryError;
    return { code: fe.code, detail: fe.detail ? sanitizeDetail(fe.detail) : undefined };
  }
  const text = sanitizeDetail(e);
  if (/quota|QUOTA_BYTES|exceeded the quota|NS_ERROR_DOM_QUOTA/i.test(text)) return { code: 'STORAGE_FULL', detail: text };
  if (/Failed to fetch|NetworkError|ERR_NETWORK|net::/i.test(text)) return { code: 'NETWORK', detail: text };
  if (/Receiving end does not exist|Could not establish connection/i.test(text)) return { code: 'TARGET_NOT_READY', detail: text };
  return { code: fallback, detail: text || undefined };
}

export function errorText(err: FerryError, lang: Lang): { title: string; fix: string; retryable: boolean; detail?: string } {
  const info = ERRORS[err.code] ?? ERRORS.UNKNOWN;
  return { ...info[lang], retryable: info.retryable, detail: err.detail };
}

/** A throwable carrying a Ferry code. */
export class FerryFailure extends Error {
  code: FerryErrorCode;
  detail?: string;
  constructor(code: FerryErrorCode, detail?: string) {
    super(`${code}${detail ? `: ${detail}` : ''}`);
    this.code = code;
    this.detail = detail;
  }
}
