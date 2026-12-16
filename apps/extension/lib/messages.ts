/**
 * Every message that crosses between the popup, the extension pages, the
 * background and the content scripts, typed and checked at runtime. A
 * message that does not match its shape is dropped, never half-handled.
 */
import type { SelectionSpec, TransferReport, FerryError } from '@ferry/transfer';

export type ToBackground =
  /** Read the chat in a tab and start a transfer to `target` (main button, shortcut, menu). */
  | { type: 'ferry:start'; sourceTabId: number; target: string; selection?: SelectionSpec; skipLengthCheck?: boolean }
  /** Start a transfer from a saved record (history, selection screen, retry from popup). */
  | { type: 'ferry:start-record'; recordId: string; target: string; selection?: SelectionSpec; redact?: Record<string, unknown>; targetTabId?: number; memorySetId?: string | null; intro?: string }
  /** Read the chat in a tab and only save it (no transfer). */
  | { type: 'ferry:capture'; sourceTabId: number; select?: boolean }
  | { type: 'ferry:retention' }
  | { type: 'ferry:cancel'; jobId: string }
  | { type: 'ferry:retry'; jobId: string }
  /** From a target page: ask for the job's data (only the tab that job opened gets it, once). */
  | { type: 'ferry:claim'; jobId: string; platform: string }
  /** From a target page: what happened. */
  | { type: 'ferry:report'; jobId: string; report?: TransferReport; error?: FerryError }
  | { type: 'ferry:fetch-bytes'; url: string }
  /** From a target page, before each step: may this job still act? */
  | { type: 'ferry:alive'; jobId: string }
  /**
   * Delete data. 'history': every history record, its text, files and search entries, and every
   * transfer copy (running transfers are cancelled). 'records': only those records and the transfer
   * copies made from them. 'all': history plus projects, memory sets, presets and settings.
   */
  | { type: 'ferry:purge'; scope: 'history' | 'records' | 'all'; ids?: string[] }
  /** Count what 'all' would delete, for the confirmation. */
  | { type: 'ferry:inventory' }
  /** Transfers whose outcome is unknown after a restart: the user checks the tab and says what happened. */
  | { type: 'ferry:uncertain' }
  | { type: 'ferry:resolve'; jobId: string; arrived: boolean }
  /** From a per-message button: open the transfer page on this tab with that message preselected. */
  | { type: 'ferry:msg-action'; action: 'from' | 'only' | 'pick-go' | 'project'; index: number; picked: number[] };

export type ToContent =
  | { type: 'ferry:take-away'; announce?: { to: string }; jobId?: string }
  | { type: 'ferry:deliver'; jobId: string; overlay?: { from: string; to: string; title: string | null; count: number } }
  | { type: 'ferry:overlay-fail'; overlay?: { from: string; to: string; title: string | null; count: number }; code: string }
  | { type: 'ferry:ping' }
  /** The job was cancelled: stop before the next upload or typing. */
  | { type: 'ferry:abort'; jobId: string };

const isStr = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length < 400;
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

export function parseToBackground(m: unknown): ToBackground | null {
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  switch (o.type) {
    case 'ferry:start':
      return isNum(o.sourceTabId) && isStr(o.target) ? (o as ToBackground) : null;
    case 'ferry:start-record':
      return isStr(o.recordId) && isStr(o.target) && (o.targetTabId === undefined || isNum(o.targetTabId)) ? (o as ToBackground) : null;
    case 'ferry:capture':
      return isNum(o.sourceTabId) ? (o as ToBackground) : null;
    case 'ferry:cancel':
    case 'ferry:retry':
    case 'ferry:alive':
      return isStr(o.jobId) ? (o as ToBackground) : null;
    case 'ferry:claim':
      return isStr(o.jobId) && isStr(o.platform) ? (o as ToBackground) : null;
    case 'ferry:report':
      return isStr(o.jobId) && (o.report === undefined || (typeof o.report === 'object' && o.report !== null && (o.report as { version?: unknown }).version === 1)) ? (o as ToBackground) : null;
    case 'ferry:fetch-bytes':
      return typeof o.url === 'string' && /^https:\/\/([^/]*(googleusercontent\.com|usercontent\.google\.com)|lh3\.google\.com)\//.test(o.url) ? (o as ToBackground) : null;
    case 'ferry:purge':
      return (o.scope === 'history' || o.scope === 'all' || (o.scope === 'records' && Array.isArray(o.ids) && o.ids.length > 0 && o.ids.every(isStr))) ? (o as ToBackground) : null;
    case 'ferry:retention':
    case 'ferry:inventory':
    case 'ferry:uncertain':
      return o as ToBackground;
    case 'ferry:msg-action':
      return (o.action === 'from' || o.action === 'only' || o.action === 'pick-go' || o.action === 'project') && isNum(o.index) && Array.isArray(o.picked) && o.picked.every(isNum) ? (o as ToBackground) : null;
    case 'ferry:resolve':
      return isStr(o.jobId) && typeof o.arrived === 'boolean' ? (o as ToBackground) : null;
    default:
      return null;
  }
}

export function parseToContent(m: unknown): ToContent | null {
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  switch (o.type) {
    case 'ferry:take-away':
      return o.announce === undefined || (typeof o.announce === 'object' && isStr((o.announce as { to?: unknown }).to)) ? (o as ToContent) : null;
    case 'ferry:deliver':
    case 'ferry:abort':
      return isStr(o.jobId) ? (o as ToContent) : null;
    case 'ferry:overlay-fail':
      return isStr(o.code) ? (o as ToContent) : null;
    case 'ferry:ping':
      return o as ToContent;
    default:
      return null;
  }
}

/** What a content script answers to ferry:take-away. */
export interface CaptureReply {
  ok: boolean;
  /** storage.local key holding the captured conversation until the background stores it. */
  stageKey?: string;
  platform?: string;
  title?: string | null;
  messageCount?: number;
  attachmentCount?: number;
  attachmentsRead?: number;
  branchCount?: number;
  approxTokens?: number;
  archiveBytes?: number;
  partial?: boolean;
  warnings?: string[];
  error?: FerryError;
  /** Preservation report fields (per-field receipt). */
  receipt?: unknown;
}

/** What a content script answers to ferry:deliver. */
export type DeliverReply =
  | { status: 'not-ready'; reason: 'loading' | 'composer' | 'signed-out' }
  | { status: 'busy' }
  | { status: 'refused'; code: string }
  | { status: 'done'; report: TransferReport }
  | { status: 'error'; error: FerryError };
