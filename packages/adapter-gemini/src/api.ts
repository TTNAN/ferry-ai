/**
 * Gemini's own conversation API, read from the user's open gemini.google.com
 * tab with the user's cookies: the batchexecute RPC `hNvQHb` returns the
 * history (newest turn first, 10 per page) with each prompt's uploaded files
 * and each reply's generated files, and their download links.
 *
 * Shapes follow nikolaylosev/ai-chat-exporter docs/platforms-gemini.md (MIT,
 * https://github.com/nikolaylosev/ai-chat-exporter), observed there on
 * 2026-10-13/14. Paths used:
 *   turn[2][0][0]        the prompt
 *   turn[2][0][4]        the prompt's uploaded files (file entries at [0][3])
 *   turn[3][0]           reply candidates [ "rc_…", ["<Markdown>"], … ]
 *   turn[3][3]           chosen candidate id
 *   turn[3][21]          model name
 *   turn[4]              [seconds, nanos]
 * A file entry: [1] kind, [2] name, [3] lh3 image URL, [5] token,
 * [7] [thumbnail, download, viewer] for documents, [11] mime.
 * A file Gemini removed keeps its entry with no link.
 * The session token `at` is never stored or logged.
 */
import type { AttachmentRef, SimpleMessageInput } from '@ferry/core';

export const HISTORY_RPC = 'hNvQHb';

export interface GeminiTokens {
  at: string;
  bl?: string;
  fsid?: string;
}

/** The page tokens batchexecute needs, from the HTML of /app (WIZ_global_data). */
export function readTokens(html: string): GeminiTokens | null {
  const pick = (k: string) => html.match(new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`))?.[1];
  const at = pick('SNlM0e');
  if (!at) return null;
  return { at, bl: pick('cfb2h'), fsid: pick('FdrFJe') };
}

/**
 * The `wrb.fr` result for one RPC from a batchexecute response:
 * `)]}'` then length-prefixed chunks, each a JSON array of envelopes.
 * Throws with Gemini's status code when the RPC answered with an error.
 */
export function parseBatchexecute(text: string, rpcId: string): unknown {
  const body = text.replace(/^\)\]\}'\s*/, '');
  const chunks: unknown[] = [];
  for (const line of body.split('\n')) {
    const t = line.trim();
    if (!t.startsWith('[')) continue;
    try { chunks.push(JSON.parse(t)); } catch { /* a length line or a split chunk */ }
  }
  if (!chunks.length) {
    // One chunk spread over several lines: drop the length prefixes and read it whole.
    try { chunks.push(JSON.parse(body.replace(/^\d+\s*$/gm, ''))); } catch { /* nothing readable */ }
  }
  for (const chunk of chunks) {
    if (!Array.isArray(chunk)) continue;
    for (const env of chunk) {
      if (!Array.isArray(env) || env[0] !== 'wrb.fr' || env[1] !== rpcId) continue;
      if (typeof env[2] === 'string') return JSON.parse(env[2]);
      const status = Array.isArray(env[5]) ? env[5][0] : env[5];
      throw new Error(`gemini ${rpcId}: no data${status != null ? ` (status ${status})` : ''}`);
    }
  }
  throw new Error(`gemini ${rpcId}: no result in response`);
}

const at = (v: unknown, ...path: number[]): any => {
  let cur: any = v;
  for (const i of path) {
    if (!Array.isArray(cur)) return undefined;
    cur = cur[i];
  }
  return cur;
};

const MIME_BY_EXT: Record<string, string> = {
  zip: 'application/zip', pdf: 'application/pdf', json: 'application/json', csv: 'text/csv', txt: 'text/plain', md: 'text/markdown',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', py: 'text/x-python', yml: 'application/yaml', yaml: 'application/yaml',
};
const mimeFromName = (n: string) => MIME_BY_EXT[n.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';

const isDownloadUrl = (u: unknown): u is string => typeof u === 'string' && /^https:\/\/[^/]*usercontent\.google\.com\/download\b/.test(u);
const isImageUrl = (u: unknown): u is string => typeof u === 'string' && /^https:\/\/lh3\.(googleusercontent|google)\.com\//.test(u);

/**
 * Whether an array is one of Gemini's file entries: a kind number at [1], a
 * file-like name at [2], and a link (image at [3], download in [7]) or the
 * "removed" marker / opaque token that such an entry keeps without one.
 */
function isFileEntry(a: unknown): a is any[] {
  if (!Array.isArray(a) || a.length < 6) return false;
  if (typeof a[1] !== 'number' || typeof a[2] !== 'string' || !a[2] || a[2].length > 260 || /[\n\r]/.test(a[2])) return false;
  if (isImageUrl(a[3])) return true;
  if (Array.isArray(a[7]) && a[7].some(isDownloadUrl)) return true;
  // No link: an entry with a token or the removed marker ([4] = [n, null, id]) and a dotted name.
  return /\.[A-Za-z0-9]{1,8}$/.test(a[2]) && (typeof a[5] === 'string' || Array.isArray(a[4]));
}

/** Every file entry anywhere under a node, in order. */
function collectFileEntries(node: unknown, out: any[][] = [], depth = 0): any[][] {
  const n = node as unknown[];
  if (!Array.isArray(node) || depth > 40) return out;
  if (isFileEntry(node)) {
    out.push(node);
    return out;
  }
  for (const child of n) collectFileEntries(child, out, depth + 1);
  return out;
}

export const REMOVED = 'Gemini removed this file (code-execution sandbox); it has no download link';
export const DRIVE_DOC = 'a Google Docs document in Drive; only its link is kept';
export const NO_LINK = 'Gemini gave no download link for this file';

/** One Gemini file entry as an attachment reference: the link to fetch, or why there is none. */
export function fileEntryToAttachment(e: any[], generated: boolean): AttachmentRef | null {
  const name: string = e[2];
  if (/^thought_signature_.*\.pb$/i.test(name)) return null; // internal, not a file the user sees
  const mime = typeof e[11] === 'string' && e[11] ? e[11] : mimeFromName(name);
  const sizeBytes = Array.isArray(e[15]) && typeof e[15][2] === 'number' ? e[15][2] : null;
  const download = Array.isArray(e[7]) ? e[7].find(isDownloadUrl) : undefined;
  const token = typeof e[5] === 'string' ? e[5] : '';
  const ref: AttachmentRef = { id: `gemini:${token || download || e[3] || name}`, filename: name, mimeType: mime, byteSize: sizeBytes };
  if (download) ref.url = download;
  // Images: the generated ones in full size (=s0); uploads as served (re-encoded by Google).
  else if (isImageUrl(e[3])) ref.url = generated && !/=[sdw]\d*$/.test(e[3]) ? `${e[3]}=s0` : e[3];
  else if (mime === 'application/vnd.google-apps.document' || /docs\.google\.com\/document/.test(JSON.stringify(e[7] ?? ''))) ref.missingReason = DRIVE_DOC;
  else if (Array.isArray(e[4])) ref.missingReason = REMOVED;
  else ref.missingReason = NO_LINK;
  return ref;
}

function attachmentsUnder(node: unknown, generated: boolean): AttachmentRef[] {
  const out: AttachmentRef[] = [];
  const seen = new Set<string>();
  for (const e of collectFileEntries(node)) {
    const a = fileEntryToAttachment(e, generated);
    if (!a) continue;
    // Gemini lists each upload twice in the prompt (shown and sent): keep it once.
    const key = `${a.filename}\u0000${a.url ?? a.id}`;
    if (seen.has(key) || seen.has(a.id)) continue;
    seen.add(key);
    seen.add(a.id);
    out.push(a);
  }
  return out;
}

/** The candidate the user sees: the one named at [3][3], else the first with text. */
function chosenCandidate(turn: unknown): any[] | undefined {
  const cands = at(turn, 3, 0);
  if (!Array.isArray(cands)) return undefined;
  const chosen = at(turn, 3, 3);
  return cands.find((c: any) => Array.isArray(c) && c[0] === chosen) ?? cands.find((c: any) => Array.isArray(c) && typeof at(c, 1, 0) === 'string');
}

const IMAGE_PLACEHOLDER = /https?:\/\/googleusercontent\.com\/image_generation_content\/\d+(?:_\d+)?/g;

/** Reply Markdown, cleaned of `[cite: N]` markers and generated-image placeholders. */
export function cleanReply(md: string, files: AttachmentRef[]): { text: string; changed: boolean } {
  const images = files.filter((f) => f.mimeType.startsWith('image/'));
  let k = 0;
  let text = md.replace(IMAGE_PLACEHOLDER, () => {
    const f = images[k++];
    return f ? `[image: ${f.filename}]` : '[image]';
  });
  text = text.replace(/\s?\[cite(?:_start|_end)?(?::\s*[\d,\s]+)?\]/g, '');
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return { text, changed: text !== md.trim() };
}

const iso = (ts: unknown): string | null => (Array.isArray(ts) && typeof ts[0] === 'number' ? new Date(ts[0] * 1000 + Math.floor((ts[1] ?? 0) / 1e6)).toISOString() : null);

export interface ApiMessage extends SimpleMessageInput {
  model?: string;
  conversionNote?: string;
}

/** Turns (any order Gemini sent them) to messages, oldest first: a prompt and a reply per turn. */
export function turnsToMessages(turns: unknown[]): ApiMessage[] {
  const sorted = turns.filter(Array.isArray).map((t, i) => ({ t, i, ts: at(t, 4, 0) as number | undefined }));
  // Pages come newest first; sort by time when every turn has one, else reverse.
  if (sorted.every((x) => typeof x.ts === 'number')) sorted.sort((a, b) => (a.ts! - b.ts!) || (b.i - a.i));
  else sorted.reverse();
  const out: ApiMessage[] = [];
  for (const { t } of sorted) {
    const rid = at(t, 0, 1);
    const createdAt = iso(at(t, 4));
    const prompt = at(t, 2, 0, 0);
    const uploads = attachmentsUnder(at(t, 2), false);
    if (typeof prompt === 'string' || uploads.length) {
      out.push({ id: rid ? `${rid}:user` : undefined, role: 'user', content: typeof prompt === 'string' ? prompt : '', createdAt, attachments: uploads });
    }
    const cand = chosenCandidate(t);
    if (cand) {
      const generated = attachmentsUnder(cand, true);
      const md = typeof at(cand, 1, 0) === 'string' ? (at(cand, 1, 0) as string) : '';
      const { text, changed } = cleanReply(md, generated);
      const model = at(t, 3, 21);
      out.push({
        id: rid ? `${rid}:model` : undefined,
        role: 'assistant',
        content: text,
        createdAt,
        attachments: generated,
        ...(typeof model === 'string' ? { model } : {}),
        ...(changed ? { conversionNote: 'citation markers / image placeholders removed' } : {}),
      });
    }
  }
  // Chain parents along the single visible branch.
  out.forEach((m, i) => { m.parentId = i === 0 ? null : out[i - 1].id ?? null; });
  return out;
}

export interface FetchHistoryOpts {
  /** Conversation id as in the page URL (16 hex) or with its c_ prefix. */
  conversationId: string;
  fetchFn: typeof fetch;
  /** Page origin and path the request is made from (e.g. https://gemini.google.com, /u/1/app/abc). */
  origin: string;
  pathname: string;
  tokens: GeminiTokens;
  maxPages?: number;
  lang?: string;
}

/** Account prefix of a multi-account path: "/u/1" in /u/1/app/…, else "". */
export function accountPrefix(pathname: string): string {
  return pathname.match(/^\/u\/\d+(?=\/)/)?.[0] ?? '';
}

/** All history pages of one conversation through hNvQHb (raw payloads, newest page first). */
export async function fetchHistory(o: FetchHistoryOpts): Promise<unknown[]> {
  const cid = o.conversationId.startsWith('c_') ? o.conversationId : `c_${o.conversationId}`;
  const url = `${o.origin}${accountPrefix(o.pathname)}/_/BardChatUi/data/batchexecute`;
  const pages: unknown[] = [];
  let token: unknown = null;
  for (let page = 0; page < (o.maxPages ?? 60); page++) {
    const q = new URLSearchParams({ rpcids: HISTORY_RPC, 'source-path': o.pathname, hl: o.lang ?? 'en', _reqid: String(100000 + Math.floor(Math.random() * 800000)), rt: 'c' });
    if (o.tokens.bl) q.set('bl', o.tokens.bl);
    if (o.tokens.fsid) q.set('f.sid', o.tokens.fsid);
    const args = JSON.stringify([cid, 10, token, 1, [1], [4], null, 1]);
    const body = new URLSearchParams({ 'f.req': JSON.stringify([[[HISTORY_RPC, args, null, 'generic']]]), at: o.tokens.at });
    const res = await o.fetchFn(`${url}?${q}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8', 'x-same-domain': '1' },
      body: body.toString(),
    });
    if (!res.ok) throw new Error(`gemini ${HISTORY_RPC}: HTTP ${res.status}`);
    const payload = parseBatchexecute(await res.text(), HISTORY_RPC);
    pages.push(payload);
    const turns = at(payload, 0);
    token = at(payload, 1);
    if (!Array.isArray(turns) || turns.length === 0 || typeof token !== 'string' || !token) break;
  }
  return pages;
}

/** Turns of every page, flattened. */
export function turnsOf(pages: unknown[]): unknown[] {
  return pages.flatMap((p) => (Array.isArray(at(p, 0)) ? (at(p, 0) as unknown[]) : []));
}
