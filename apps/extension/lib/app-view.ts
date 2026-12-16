/**
 * Pure render helpers for the extension pages (history, projects, memory,
 * presets, settings, viewer, transfer check). No browser imports.
 */
import type { Conversation } from '@ferry/core';
import type { HistoryRecord, Project, MemorySet, Preset, SearchHit } from '@ferry/storage';
import type { Finding } from '@ferry/privacy';
import { esc } from './ui/base';
import { I } from './ui/icons';
import { platformById, PLATFORMS } from './platforms';
import type { Lang } from './strings';
import { fmtSize, fmtTokens, timeAgo } from './estimate';
import { outcomeChip } from './popup-view';

export const tx = (lang: Lang) => (zh: string, en: string) => (lang === 'zh' ? zh : en);
export const pname = (id: string | undefined | null, lang: Lang) => (id ? platformById(id)?.name[lang] ?? id : '');
export const logo = (id: string, size = 20) => `<span class="logo" style="width:${size}px;height:${size}px"><img src="/${esc(platformById(id)?.icon ?? 'icon/48.png')}" alt="" width="${size - 4}" height="${size - 4}"></span>`;

export type Route = 'history' | 'transfer' | 'view' | 'viewer' | 'projects' | 'memory' | 'presets' | 'settings' | 'tools' | 'welcome';

export function nav(route: Route, lang: Lang, version: string): string {
  const L = tx(lang);
  const item = (r: Route, icon: string, label: string) => `<a class="nav-i${route === r || (r === 'history' && route === 'view') ? ' on' : ''}" href="#/${r}" ${route === r ? 'aria-current="page"' : ''}>${icon}<span>${esc(label)}</span></a>`;
  return `<aside class="side">
    <a class="side-brand" href="#/history">${I.sail(22)}<b>Ferry</b><span class="zh">渡</span></a>
    <nav aria-label="${esc(L('页面', 'Pages'))}">
      <span class="nav-group">${L('工作空间','Workspace')}</span>
      ${item('history', I.history(), L('历史', 'History'))}
      ${item('projects', I.folder(), L('项目空间', 'Projects'))}
      ${item('memory', I.brain(), L('记忆', 'Memory'))}
      ${item('presets', I.layers(), L('迁移预设', 'Presets'))}
      <span class="nav-group">${L('工具','Tools')}</span>
      ${item('viewer', I.file(), L('存档阅读器', 'Archive viewer'))}
      ${item('tools', I.terminal(), L('导入与交接', 'Import & handoff'))}
      ${item('settings', I.settings(), L('设置', 'Settings'))}
    </nav>
    <div class="side-ft faint"><a class="nav-i" href="#/welcome">${I.sail(16)}${L("使用指南","Quick tour")}</a><br>${esc(L('本地处理 · 无 Ferry 服务器', 'Processed locally · No Ferry servers'))}<br>v${esc(version)}</div>
  </aside>`;
}

export function pageHead(title: string, sub: string, actions = ''): string {
  return `<header class="ph"><div><h1>${esc(title)}</h1>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}</div><div class="ph-acts">${actions}</div></header>`;
}

export function hitRow(h: SearchHit, lang: Lang, now: number, selected: boolean, projects: Project[]): string {
  const L = tx(lang);
  const r = h.record;
  const proj = projects.find((p) => p.id === r.projectId);
  const snip = h.snippets.slice(0, 2).map((s) => `<span class="snip">…${esc(s.before)}<mark>${esc(s.match)}</mark>${esc(s.after)}…</span>`).join('');
  return `<li class="hr${selected ? ' sel' : ''}">
    <input type="checkbox" class="hr-ck" data-act="select" data-id="${esc(r.id)}" ${selected ? 'checked' : ''} aria-label="${esc(L('选择', 'Select'))}">
    <button class="hr-star${r.starred ? ' on' : ''}" data-act="star" data-id="${esc(r.id)}" aria-pressed="${Boolean(r.starred)}" aria-label="${esc(L('收藏', 'Star'))}">${I.star(15, r.starred)}</button>
    <a class="hr-main" href="#/view?record=${encodeURIComponent(r.id)}">
      ${logo(r.platform, 26)}
      <span class="hr-body"><span class="hr-t">${esc(r.title ?? L('未命名对话', 'Untitled chat'))}</span>
      <span class="hr-m faint">${esc(pname(r.platform, lang))}${r.lastTarget ? ` → ${esc(pname(r.lastTarget, lang))}` : ''} · ${r.messageCount} ${esc(L('条', 'msgs'))}${r.attachmentCount ? ` · ${r.attachmentCount} ${esc(L('附件', 'files'))}` : ''} · ${esc(timeAgo(r.updatedAt, now, lang))}${proj ? ` · <span class="pj" style="--pc:${esc(proj.color)}">${esc(proj.name)}</span>` : ''}${(r.tags ?? []).map((tg) => ` <span class="tag">#${esc(tg)}</span>`).join('')}</span>
      ${snip ? `<span class="hr-snips">${snip}</span>` : ''}</span>
    </a>
    ${outcomeChip(r, lang)}
    <span class="hr-acts">
      <button class="icon-btn sm" data-act="again" data-id="${esc(r.id)}" title="${esc(L('再次迁移', 'Transfer again'))}" aria-label="${esc(L('再次迁移', 'Transfer again'))}">${I.retry(14)}</button>
      <button class="icon-btn sm" data-act="export-one" data-id="${esc(r.id)}" title="${esc(L('导出', 'Export'))}" aria-label="${esc(L('导出', 'Export'))}">${I.export(14)}</button>
      <button class="icon-btn sm" data-act="del-one" data-id="${esc(r.id)}" title="${esc(L('删除', 'Delete'))}" aria-label="${esc(L('删除', 'Delete'))}">${I.trash(14)}</button>
    </span>
  </li>`;
}

export function platformOptions(lang: Lang, selected?: string, withAll = true, allLabel?: string): string {
  return `${withAll ? `<option value="">${esc(allLabel ?? (lang === 'zh' ? '全部平台' : 'All platforms'))}</option>` : ''}${PLATFORMS.map((p) => `<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${esc(p.name[lang])}</option>`).join('')}`;
}

/** A conversation, read-only and fully escaped: never renders archive content as HTML. */
export function conversationView(conv: Conversation, lang: Lang, opts: { query?: string } = {}): string {
  const L = tx(lang);
  const q = opts.query?.trim().toLowerCase();
  const hl = (text: string) => {
    const e = esc(text);
    if (!q) return e;
    const qe = esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return e.replace(new RegExp(qe, 'gi'), (m) => `<mark>${m}</mark>`);
  };
  const msg = (m: Conversation['messages'][number], i: number) => {
    const hide = q && !m.content.toLowerCase().includes(q);
    return `<article class="cm ${m.role === 'user' ? 'u' : 'a'}${hide ? ' dim' : ''}" id="msg-${i + 1}">
      <header><b>${esc(m.role === 'user' ? L('你', 'You') : m.role === 'assistant' ? L('助手', 'Assistant') : m.role)}</b><span class="faint">#${i + 1}${m.createdAt ? ` · ${esc(new Date(m.createdAt).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US'))}` : ''}${m.model ? ` · ${esc(m.model)}` : ''}</span></header>
      <div class="cm-b">${hl(m.content)}</div>
      ${m.attachments.length ? `<ul class="cm-att">${m.attachments.map((a, k) => `<li>${I.file(13)}<span>${esc(a.filename)}</span>${a.archivePath && conv.files?.[a.archivePath] ? `<button class="btn sm ghost" data-act="dl-att" data-path="${esc(a.archivePath)}" data-name="${esc(a.filename)}">${esc(L('下载', 'Download'))}</button>` : `<span class="chip ${a.excluded ? 'mute' : 'bad'}">${esc(a.excluded ? L('已排除', 'Left out') : L('未带上', 'Not carried'))}</span>`}<span class="faint">${a.byteSize ? fmtSize(a.byteSize) : ''}</span><span class="sr">${k}</span></li>`).join('')}</ul>` : ''}
    </article>`;
  };
  return `<div class="conv">${conv.messages.map(msg).join('')}
    ${conv.branches.map((b, bi) => `<details class="branch"><summary>${esc(L(`分支 ${bi + 1}`, `Branch ${bi + 1}`))} · ${b.messages.length} ${esc(L('条', 'msgs'))}</summary>${b.messages.map(msg).join('')}</details>`).join('')}
  </div>`;
}

export function metaTable(conv: Conversation, lang: Lang, rec?: HistoryRecord): string {
  const L = tx(lang);
  const m = conv.manifest;
  const rows: Array<[string, string]> = [
    [L('来源平台', 'Source'), pname(m.sourcePlatform, lang)],
    [L('对话 ID', 'Conversation id'), m.conversationId],
    [L('消息', 'Messages'), String(conv.messages.length)],
    [L('附件', 'Files'), `${m.attachmentCount - m.missingAttachmentCount} / ${m.attachmentCount}`],
    [L('分支', 'Branches'), String(conv.branches.length)],
    [L('导出时间', 'Exported'), m.exportedAt],
    [L('原始数据层', 'Raw layer'), conv.raw !== undefined ? L('包含', 'included') : L('不含', 'not included')],
  ];
  if (rec) rows.push([L('快照版本', 'Snapshot version'), String(rec.version)], [L('预计 tokens', 'Est. tokens'), fmtTokens(rec.approxTokens, lang)]);
  return `<dl class="meta">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
}

export function findingsList(findings: Finding[], decisions: Record<string, { action: string; with?: string }>, lang: Lang): string {
  const L = tx(lang);
  if (!findings.length) return `<p class="muted">${esc(L('没有发现疑似敏感内容。检测基于规则，可能有漏报。', 'Nothing that looks sensitive. Detection is rule-based and can miss things.'))}</p>`;
  const cat: Record<string, string> = { 'api-key': L('API Key', 'API key'), token: L('访问令牌', 'Access token'), 'private-key': L('私钥', 'Private key'), 'db-url': L('数据库连接', 'Database URL'), cookie: 'Cookie', password: L('密码/密钥', 'Password/secret'), email: L('邮箱', 'Email'), phone: L('手机号', 'Phone'), custom: L('自定义敏感词', 'Custom word') };
  return `<ul class="finds">${findings.map((f) => {
    const d = decisions[f.id]?.action ?? (f.risk === 'high' ? 'redact' : 'keep');
    return `<li class="fd ${f.risk}"><div class="fd-h"><span class="chip ${f.risk === 'high' ? 'bad' : f.risk === 'medium' ? 'warn' : 'mute'}">${esc(cat[f.category])}</span><span class="faint">${esc(L(`第 ${f.messageIndex + 1} 条`, `Message ${f.messageIndex + 1}`))}</span></div>
      <code class="fd-c">${esc(f.context)}</code>
      <div class="seg" role="radiogroup">
        <button role="radio" aria-checked="${d === 'redact'}" class="${d === 'redact' ? 'on' : ''}" data-act="decide" data-id="${esc(f.id)}" data-do="redact">${esc(L('脱敏', 'Redact'))}</button>
        <button role="radio" aria-checked="${d === 'keep'}" class="${d === 'keep' ? 'on' : ''}" data-act="decide" data-id="${esc(f.id)}" data-do="keep">${esc(L('保留原文', 'Keep'))}</button>
        <button role="radio" aria-checked="${d === 'replace'}" class="${d === 'replace' ? 'on' : ''}" data-act="decide" data-id="${esc(f.id)}" data-do="replace">${esc(L('替换为…', 'Replace…'))}</button>
      </div>
      ${d === 'replace' ? `<input class="input" data-input="replace" data-id="${esc(f.id)}" value="${esc(decisions[f.id]?.with ?? '')}" placeholder="${esc(L('替换文本', 'Replacement'))}">` : ''}
    </li>`;
  }).join('')}</ul>`;
}

export function projectCard(p: Project, count: number, lang: Lang): string {
  const L = tx(lang);
  return `<a class="pc${p.archived ? ' arch' : ''}" href="#/projects?id=${encodeURIComponent(p.id)}" style="--pc:${esc(p.color)}">
    <span class="pc-dot"></span><span class="pc-n">${esc(p.name)}</span>
    <span class="pc-d muted">${esc(p.description || L('还没有描述', 'No description yet'))}</span>
    <span class="pc-m faint">${count} ${esc(L('个关联对话', 'linked chats'))}${p.archived ? ` · ${esc(L('已归档', 'Archived'))}` : ''}</span>
  </a>`;
}

export function memorySetCard(m: MemorySet, isDefault: boolean, lang: Lang): string {
  const L = tx(lang);
  return `<a class="pc" href="#/memory?id=${encodeURIComponent(m.id)}"><span class="pc-n">${esc(m.name)}${isDefault ? ` <span class="chip ok">${esc(L('默认', 'Default'))}</span>` : ''}</span><span class="pc-m faint">${m.items.length} ${esc(L('条记忆', 'items'))}</span></a>`;
}

export function presetCard(p: Preset, lang: Lang): string {
  const L = tx(lang);
  const src = p.source === '*' ? L('任意平台', 'Any platform') : pname(p.source, lang);
  const dst = p.target === 'local' ? L('本地', 'Local') : pname(p.target, lang);
  return `<a class="pc" href="#/presets?id=${encodeURIComponent(p.id)}"><span class="pc-n">${esc(p.name)}</span>
    <span class="pc-d muted">${esc(src)} → ${esc(dst)} · ${esc(p.range.mode === 'all' ? L('完整对话', 'Whole chat') : L(`最近 ${p.range.lastTurns} 轮`, `Last ${p.range.lastTurns} turns`))} · ${esc(p.attachments ? L('含附件', 'With files') : L('不含附件', 'No files'))}${p.compact === 'lite' ? ` · ${esc(L('精简', 'Lite'))}` : ''}</span></a>`;
}
