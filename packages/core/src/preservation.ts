/**
 * Per-field preservation report: the receipt behind Ferry's honesty claim.
 *
 * Counts alone ("42 messages, 3 attachments") cannot show WHAT was lost.
 * This report walks every message and every field and marks each one
 * preserved, converted or lost, inspired by dsh-chat-import's practice of
 * reporting unknownEvents / orphanResults instead of dropping them.
 */

import type { Conversation, Message } from './index.js';

/** 'not-provided': the source never exposed this field, so nothing was dropped by Ferry. 'lost': Ferry could not carry something the source had. 'unobservable': the adapter cannot see this kind of data at all, so whether the source had it is unknown. */
export type FieldStatus = 'preserved' | 'converted' | 'lost' | 'raw-retained' | 'not-provided' | 'unobservable';

export interface FieldReport {
  field: string;
  status: FieldStatus;
  detail?: string;
}

export interface MessageReport {
  messageId: string;
  fields: FieldReport[];
}

export interface PreservationReport {
  fields: FieldReport[];
  messages: MessageReport[];
  totals: { preserved: number; converted: number; lost: number; rawRetained: number; notProvided: number; unobservable: number };
}

export interface PreservationOptions {
  /** True when the source adapter can capture branches at all. DOM-scrape
   *  adapters cannot, so "no branches found" is reported as a possible loss
   *  instead of looking like a clean bill. */
  branchCapable?: boolean;
  /** True when the source adapter can capture tool calls / reasoning. */
  toolCallsCapable?: boolean;
}

function messageFields(m: Message): FieldReport[] {
  const fields: FieldReport[] = [];
  if (m.conversionNote) {
    fields.push({ field: 'content', status: 'converted', detail: m.conversionNote });
  } else {
    fields.push(m.content.length > 0
      ? { field: 'content', status: 'preserved' }
      : { field: 'content', status: 'lost', detail: 'empty message body' });
  }
  fields.push(m.createdAt !== null
    ? { field: 'timestamp', status: 'preserved' }
    : { field: 'timestamp', status: 'not-provided', detail: 'source did not provide a timestamp' });
  for (const a of m.attachments) {
    fields.push(a.archivePath
      ? { field: `attachment:${a.filename}`, status: 'preserved' }
      : { field: `attachment:${a.filename}`, status: 'lost', detail: a.missingReason ?? 'bytes could not be fetched; reference kept' });
  }
  if (m.role === 'tool_call' || m.role === 'tool_result' || m.role === 'reasoning') {
    fields.push({ field: 'toolCall', status: 'preserved', detail: `role ${m.role}` });
  }
  return fields;
}

export function buildPreservationReport(conv: Conversation, opts: PreservationOptions = {}): PreservationReport {
  const fields: FieldReport[] = [];
  fields.push(conv.manifest.title !== null
    ? { field: 'title', status: 'preserved' }
    : { field: 'title', status: 'not-provided', detail: 'source did not provide a title' });

  if (conv.branches.length > 0) {
    fields.push({ field: 'branches', status: 'preserved', detail: `${conv.branches.length} branch(es) archived` });
  } else if (opts.branchCapable === false) {
    fields.push({ field: 'branches', status: 'unobservable', detail: 'this adapter cannot see branches; the source may have some' });
  } else {
    fields.push({ field: 'branches', status: 'preserved', detail: 'none present in source' });
  }

  const hasToolRoles = conv.messages.some((m) => m.role === 'tool_call' || m.role === 'tool_result' || m.role === 'reasoning');
  if (!hasToolRoles && opts.toolCallsCapable === false) {
    fields.push({ field: 'toolCalls', status: 'unobservable', detail: 'this adapter cannot capture tool calls or reasoning' });
  }

  for (const o of conv.omissions ?? []) {
    fields.push({ field: `omitted:${o.kind}`, status: 'lost', detail: `${o.count} 条/项 - ${o.detail}` });
  }

  const messages: MessageReport[] = conv.messages.map((m) => ({ messageId: m.id, fields: messageFields(m) }));

  // When the archive keeps the platform's raw payload, nothing the readable
  // mapping dropped is truly lost: it is retained in raw/source.json. Say so
  // instead of scaring the user with "lost".
  if (conv.raw !== undefined) {
    for (const f of [...fields, ...messages.flatMap((r) => r.fields)]) {
      if (f.status === 'lost') f.status = 'raw-retained';
    }
  }

  const totals = { preserved: 0, converted: 0, lost: 0, rawRetained: 0, notProvided: 0, unobservable: 0 };
  for (const f of [...fields, ...messages.flatMap((r) => r.fields)]) {
    totals[f.status === 'raw-retained' ? 'rawRetained' : f.status === 'not-provided' ? 'notProvided' : f.status]++;
  }
  return { fields, messages, totals };
}

/** One-line bilingual summary for the popup badge. */
export function summarizeReport(r: PreservationReport): string {
  const base = `保留 ${r.totals.preserved} 项 / 转换 ${r.totals.converted} 项 / 丢失 ${r.totals.lost} 项`;
  const np = r.totals.notProvided > 0 ? ` / 来源未提供 ${r.totals.notProvided} 项(非 Ferry 丢失)` : '';
  const uo = r.totals.unobservable > 0 ? ` / 适配器看不到 ${r.totals.unobservable} 项(来源可能有)` : '';
  const withNp = base + np + uo;
  return r.totals.rawRetained > 0 ? `${withNp}(另有 ${r.totals.rawRetained} 项留存于 raw 层)` : withNp;
}
