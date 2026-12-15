/**
 * Reading .aictx archives back, for the local viewer and for import.
 * Archives are untrusted input: entry count, per-entry size and total size
 * are capped (zip bombs), paths are checked, deflated entries are inflated
 * with the platform's DecompressionStream under the same caps, and the JSON
 * is validated into a Conversation. Nothing in an archive is ever executed.
 */
import type { Conversation, Message, Manifest } from './index.js';
import { bytesToBase64 } from './index.js';

export interface ReadLimits {
  maxEntries: number;
  maxEntryBytes: number;
  maxTotalBytes: number;
}

export const DEFAULT_LIMITS: ReadLimits = { maxEntries: 5000, maxEntryBytes: 50 * 1024 * 1024, maxTotalBytes: 200 * 1024 * 1024 };

export class ArchiveError extends Error {}

export interface ZipEntry { path: string; bytes: Uint8Array }

async function inflateRaw(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const DS = (globalThis as { DecompressionStream?: new (f: string) => TransformStream<Uint8Array, Uint8Array> }).DecompressionStream;
  if (!DS) throw new ArchiveError('This browser cannot read compressed archives');
  const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(new DS('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > limit) { await reader.cancel(); throw new ArchiveError('An entry is larger than allowed'); }
    chunks.push(value);
  }
  const out = new Uint8Array(n);
  let p = 0;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  return out;
}

export async function readZip(buf: Uint8Array, limits: ReadLimits = DEFAULT_LIMITS): Promise<ZipEntry[]> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // End of central directory: search the last 64 KB.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ArchiveError('Not a zip archive');
  const count = dv.getUint16(eocd + 10, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  if (count > limits.maxEntries) throw new ArchiveError('Too many files in the archive');
  const dec = new TextDecoder();
  const out: ZipEntry[] = [];
  let p = cdOffset;
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || dv.getUint32(p, true) !== 0x02014b50) throw new ArchiveError('Damaged archive directory');
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true);
    const xlen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const path = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (path.endsWith('/')) continue;
    if (path.startsWith('/') || path.split('/').includes('..') || /^[a-zA-Z]:/.test(path)) throw new ArchiveError(`Unsafe path in archive: ${path.slice(0, 80)}`);
    if (usize > limits.maxEntryBytes) throw new ArchiveError('An entry is larger than allowed');
    total += usize;
    if (total > limits.maxTotalBytes) throw new ArchiveError('The archive expands to more than allowed');
    if (dv.getUint32(local, true) !== 0x04034b50) throw new ArchiveError('Damaged archive entry');
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const raw = buf.subarray(start, start + csize);
    if (method === 0) out.push({ path, bytes: raw.slice() });
    else if (method === 8) out.push({ path, bytes: await inflateRaw(raw, Math.min(limits.maxEntryBytes, usize || limits.maxEntryBytes)) });
    else throw new ArchiveError(`Unsupported compression in ${path.slice(0, 80)}`);
  }
  return out;
}

const str = (x: unknown, d = '') => (typeof x === 'string' ? x : d);
const ROLES = new Set(['user', 'assistant', 'system', 'tool_call', 'tool_result', 'reasoning']);

function cleanMessage(x: unknown, i: number): Message {
  const o = (x ?? {}) as Record<string, unknown>;
  const atts = Array.isArray(o.attachments) ? o.attachments : [];
  return {
    id: str(o.id, `m${i + 1}`),
    parentId: typeof o.parentId === 'string' ? o.parentId : null,
    role: (ROLES.has(str(o.role)) ? o.role : 'system') as Message['role'],
    content: str(o.content),
    createdAt: typeof o.createdAt === 'string' ? o.createdAt : null,
    ...(typeof o.model === 'string' ? { model: o.model } : {}),
    ...(typeof o.conversionNote === 'string' ? { conversionNote: o.conversionNote } : {}),
    attachments: atts.map((a) => {
      const r = (a ?? {}) as Record<string, unknown>;
      return {
        id: str(r.id),
        filename: str(r.filename, 'file'),
        mimeType: str(r.mimeType, 'application/octet-stream'),
        byteSize: typeof r.byteSize === 'number' ? r.byteSize : null,
        ...(typeof r.archivePath === 'string' ? { archivePath: r.archivePath } : {}),
        ...(typeof r.checksumSha256 === 'string' ? { checksumSha256: r.checksumSha256 } : {}),
        ...(typeof r.missingReason === 'string' ? { missingReason: r.missingReason } : {}),
      };
    }),
    checksumSha256: str(o.checksumSha256),
  };
}

/** Turn archive entries into a validated Conversation. Unknown fields are dropped; text stays text. */
export function parseArchive(entries: ZipEntry[]): Conversation {
  const dec = new TextDecoder();
  const byPath = new Map(entries.map((e) => [e.path, e.bytes]));
  const json = (p: string) => {
    const b = byPath.get(p);
    if (!b) return undefined;
    try { return JSON.parse(dec.decode(b)); } catch { throw new ArchiveError(`${p} is not valid JSON`); }
  };
  const man = json('manifest.json') as Partial<Manifest> | undefined;
  if (!man || man.format !== 'aictx') throw new ArchiveError('Not a Ferry .aictx archive (manifest.json missing)');
  const msgPaths = entries.map((e) => e.path).filter((p) => /^messages\/\d+\.json$/.test(p)).sort();
  const messages = msgPaths.map((p, i) => cleanMessage(json(p), i));
  const branchMap = new Map<string, Message[]>();
  for (const e of entries) {
    const m = e.path.match(/^branches\/(branch-\d+)\/\d+\.json$/);
    if (m) branchMap.set(m[1], [...(branchMap.get(m[1]) ?? []), cleanMessage(json(e.path), 0)]);
  }
  const files: Record<string, string> = {};
  for (const e of entries) if (e.path.startsWith('attachments/') && e.path !== 'attachments/index.json') files[e.path] = bytesToBase64(e.bytes);
  const raw = json('raw/source.json');
  const all = messages.flatMap((m) => m.attachments);
  return {
    manifest: {
      format: 'aictx',
      formatVersion: 1,
      sourcePlatform: str(man.sourcePlatform, 'unknown'),
      conversationId: str(man.conversationId, 'imported'),
      title: typeof man.title === 'string' ? man.title : null,
      messageCount: messages.length,
      attachmentCount: all.length,
      missingAttachmentCount: all.filter((a) => !a.archivePath || !files[a.archivePath]).length,
      exportedAt: str(man.exportedAt, new Date(0).toISOString()),
    },
    messages,
    branches: [...branchMap.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([, msgs]) => ({ forkAtMessageId: msgs[0]?.parentId ?? '', messages: msgs, kind: 'other' as const })),
    ...(raw !== undefined ? { raw } : {}),
    ...(Object.keys(files).length ? { files } : {}),
  };
}

export async function readArchive(buf: Uint8Array, limits?: ReadLimits): Promise<{ conv: Conversation; declared: Partial<Manifest> }> {
  const entries = await readZip(buf, limits);
  const conv = parseArchive(entries);
  const dec = new TextDecoder();
  const declared = JSON.parse(dec.decode(entries.find((e) => e.path === 'manifest.json')!.bytes)) as Partial<Manifest>;
  return { conv, declared };
}
