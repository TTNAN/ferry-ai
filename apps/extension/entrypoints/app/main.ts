import { browser } from 'wxt/browser';
import { buildArchiveEntries, createZip, exportAs, base64ToBytes, readArchive, buildHandoffPrompt, buildTranscript, type Conversation } from '@ferry/core';
import { FerryStore, IdbBackend, newProject, projectContext, memoryContext, MEMORY_CATEGORIES, memoryCategoryLabel, RETENTION_POLICIES, type HistoryRecord, type Project, type MemorySet, type MemoryItem, type Preset, type RetentionPolicy, type SearchFilters } from '@ferry/storage';
import { lengthInfo, splitRanges, selectionStats, turnsOf, importConversations, buildAgentHandoff, EMPTY_HANDOFF, errorText, jobKey, type SelectionSpec, type AgentHandoff, type TransferJob, type FerryError } from '@ferry/transfer';
import { scanConversation, type Finding } from '@ferry/privacy';
import { BASE_CSS, esc } from '../../lib/ui/base';
import { I } from '../../lib/ui/icons';
import { ROUTE_CSS } from '../../lib/ui/route';
import { RECEIPT_CSS, receiptHtml, type ReceiptModel } from '../../lib/popup-view';
import { APP_CSS } from '../../lib/app-css';
import { nav, pageHead, hitRow, platformOptions, conversationView, metaTable, findingsList, projectCard, memorySetCard, presetCard, tx, pname, logo, type Route } from '../../lib/app-view';
import { readSettings, writeSettings, orderTargets, defaultTarget, resolvedLang, type Settings } from '../../lib/settings';
import { platformById } from '../../lib/platforms';
import { fmtSize, fmtTokens } from '../../lib/estimate';
import type { Lang } from '../../lib/strings';
import { FerryRoute } from '../../lib/ui/route';
import { LOCAL_ORIGINS, localEndpoint, listModels, summarise, summaryPrompt } from '../../lib/summary';

const root = document.getElementById('app')!;
const kv = browser.storage.local as never;
const store = new FerryStore(new IdbBackend());
const style = document.createElement('style');
style.textContent = BASE_CSS + ROUTE_CSS + RECEIPT_CSS + APP_CSS;
document.head.appendChild(style);

let lang: Lang = 'en';
let settings: Settings;
const version = ((browser.runtime.getManifest() as { version_name?: string }).version_name ?? browser.runtime.getManifest().version);
let L = tx('en');

/** Per-route working state, reset when the route changes. */
let ui: Record<string, any> = {};
let routeKey = '';

function parseRoute(): { route: Route; q: URLSearchParams } {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, query] = h.split('?');
  const route = (['history', 'transfer', 'view', 'viewer', 'projects', 'memory', 'presets', 'settings', 'tools', 'welcome'].includes(path) ? path : 'history') as Route;
  return { route, q: new URLSearchParams(query ?? '') };
}

function toast(text: string, bad = false) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = `toast${bad ? ' bad' : ''}`;
  el.setAttribute('role', 'status');
  el.textContent = text;
  root.querySelector('.ferry')?.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function download(name: string, data: Uint8Array | string, mime: string) {
  const blob = new Blob([typeof data === 'string' ? data : (data.buffer as ArrayBuffer)], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
  toast(L('已复制', 'Copied'));
}

const frame = (route: Route, body: string) => route === 'welcome'
  ? `<div class="ferry app welcome-app" data-theme="${settings.theme}" lang="${lang === 'zh' ? 'zh-CN' : 'en'}"><main class="main wl-main" id="main" tabindex="-1">${body}</main></div>`
  : `<div class="ferry app" data-theme="${settings.theme}" lang="${lang === 'zh' ? 'zh-CN' : 'en'}">${nav(route, lang, version)}<main class="main" id="main" tabindex="-1">${body}</main></div>`;

async function render() {
  const { route, q } = parseRoute();
  const key = `${route}?${q.toString()}`;
  if (key !== routeKey) { ui = {}; routeKey = key; }
  document.title = `Ferry · ${({ history: L('历史', 'History'), transfer: L('迁移', 'Transfer'), view: L('对话', 'Conversation'), viewer: L('存档阅读器', 'Archive viewer'), projects: L('项目空间', 'Projects'), memory: L('记忆', 'Memory'), presets: L('迁移预设', 'Presets'), settings: L('设置', 'Settings'), tools: L('导入与交接', 'Import & handoff'), welcome: L('欢迎', 'Welcome') } as Record<Route, string>)[route]}`;
  let body = '';
  try {
    body = await ({ history: renderHistory, transfer: renderTransfer, view: renderView, viewer: renderViewer, projects: renderProjects, memory: renderMemory, presets: renderPresets, settings: renderSettings, tools: renderTools, welcome: renderWelcome } as Record<Route, (q: URLSearchParams) => Promise<string>>)[route](q);
  } catch (e) {
    const fe = errorText({ code: 'UNKNOWN', detail: String(e) }, lang);
    body = `<div class="err">${I.alert(16)}<div><b>${esc(fe.title)}</b><p>${esc(fe.fix)}</p><code>${esc(fe.detail ?? '')}</code></div></div>`;
  }
  const focused = (document.activeElement as HTMLElement | null)?.dataset?.input;
  const caret = (document.activeElement as HTMLInputElement | null)?.selectionStart ?? null;
  root.innerHTML = frame(route, body);
  if (focused) {
    const el = root.querySelector<HTMLInputElement>(`[data-input="${focused}"]`);
    if (el) { el.focus(); if (caret !== null && 'setSelectionRange' in el) try { el.setSelectionRange(caret, caret); } catch { /* not a text input */ } }
  }
  afterRender(route);
}

function afterRender(route: Route) {
  if (route === 'transfer' && ui.job) mountRoute();
  if (route === 'welcome') mountWelcome();
}

// ---------------------------------------------------------------- first run (3 steps, skippable)

let wlRoute: FerryRoute | null = null;
let wlTimers: ReturnType<typeof setTimeout>[] = [];
async function renderWelcome(): Promise<string> {
  ui.step ??= 0;
  const step = ui.step as number;
  const dots = `<ol class="wl-dots" aria-label="${esc(L('步骤', 'Steps'))}">${[0, 1, 2].map((i) => `<li class="${i === step ? 'on' : i < step ? 'past' : ''}" aria-current="${i === step ? 'step' : 'false'}"></li>`).join('')}</ol>`;
  const skip = `<button class="link" data-act="wl-skip">${esc(L('跳过', 'Skip'))}</button>`;
  const order = orderTargets(settings);
  let body = '';
  if (step === 0) body = `<div class="wl-sail" aria-hidden="true">${I.sail(54)}</div>
    <h1>${esc(L('欢迎使用 Ferry 渡', 'Welcome to Ferry'))}</h1>
    <p class="wl-lede">${esc(L('把正在进行的 AI 对话带到另一个 AI：消息、附件和上下文一起走，接着刚才的思路继续。', 'Take a conversation to another AI with its messages, files and context, and pick up where you left off.'))}</p>
    <ul class="wl-points"><li>${esc(L('在你的浏览器里本地处理，没有 Ferry 服务器和账号', 'Processed in your browser: no Ferry servers, no account'))}</li><li>${esc(L('每次迁移都有回执，写清楚什么带到了、什么没带到', 'Every transfer comes with a receipt of what made it and what did not'))}</li><li>${esc(L('Ferry 从不替你点发送', 'Ferry never presses send for you'))}</li></ul>`;
  else if (step === 1) body = `<h1>${esc(L('你常用哪些 AI？', 'Which AIs do you use?'))}</h1>
    <p class="wl-lede">${esc(L('选中的会固定在弹窗最前面，第一个是默认目标。之后可以在设置里改。', 'The ones you pick are pinned first in the popup; the first is the default target. Change it any time in Settings.'))}</p>
    <div class="wl-grid">${order.map((id) => { const on = settings.pinned.includes(id); return `<button class="wl-pf${on ? ' on' : ''}" data-act="wl-pin" data-id="${id}" aria-pressed="${on}">${logo(id, 28)}<span>${esc(pname(id, lang))}</span>${on && settings.pinned[0] === id ? `<span class="chip ok">${esc(L('默认', 'Default'))}</span>` : ''}</button>`; }).join('')}</div>`;
  else body = `<h1>${esc(L('试一次迁移', 'Try a transfer'))}</h1>
    <p class="wl-lede">${esc(L('这是本地模拟，不打开任何网站。真实迁移时，进度和这里一样跟着真实步骤走。', 'This is a local simulation; no site is opened. In a real transfer the progress follows the real steps, just like here.'))}</p>
    <div class="wl-demo"><div data-wl-route></div><ol class="wl-steps" data-wl-steps>${[L('读取对话', 'Read the chat'), L('打包存档和附件', 'Pack the archive and files'), L('打开目标页面', 'Open the target'), L('放入附件和引导语', 'Place the file and prompt'), L('等你检查后自己发送', 'Wait for you to review and send')].map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
    <button class="btn" data-act="wl-play">${esc(L('播放演示', 'Play the demo'))}</button></div>
    <ul class="wl-points small"><li>${esc(L('目标网站可能在附件放入的那一刻就开始上传，即使你还没发送。', 'A target site may start uploading a file the moment it is attached, before you send.'))}</li><li>${esc(L('“页面上显示了附件”不等于“AI 已经读懂了”，看它的回复才知道。', '"The page shows the file" is not "the AI has read it"; its reply tells you.'))}</li></ul>`;
  return `<section class="wl" aria-labelledby="wl-h">${dots}<div class="wl-card" id="wl-h">${body}</div>
    <div class="wl-acts">${step > 0 ? `<button class="btn ghost" data-act="wl-back">${esc(L('上一步', 'Back'))}</button>` : skip}<button class="btn primary" data-act="wl-next">${esc(step === 2 ? L('开始使用', 'Start using Ferry') : L('下一步', 'Next'))}</button></div></section>`;
}
function mountWelcome() {
  const host = root.querySelector('[data-wl-route]');
  if (!host) { wlRoute?.destroy(); wlRoute = null; return; }
  const pins = settings.pinned.length ? settings.pinned : orderTargets(settings);
  const to = pins[0] === 'chatgpt' ? (pins[1] ?? 'claude') : pins[0];
  wlRoute?.destroy();
  wlRoute = new FerryRoute({ icon: '/platforms/chatgpt.png', name: 'ChatGPT' }, { icon: `/platforms/${to}.png`, name: pname(to, lang) });
  host.appendChild(wlRoute.el);
}
async function finishWelcome() {
  wlTimers.forEach(clearTimeout); wlTimers = [];
  settings = await writeSettings(kv, { onboarded: true });
  location.hash = '#/history';
}

// ---------------------------------------------------------------- uncertain transfers after a restart

async function uncertainBanner(): Promise<string> {
  const list = (await browser.runtime.sendMessage({ type: 'ferry:uncertain' }).catch(() => [])) as Array<{ id: string; from: string; to: string; title: string | null }>;
  if (!Array.isArray(list) || !list.length) return '';
  return `<section class="uncertain rise" role="status"><b>${esc(L('需要你确认的迁移', 'Transfers to confirm'))}</b>
    <p class="faint">${esc(L('浏览器在迁移途中重启了，Ferry 不知道这些内容有没有放进目标页面。为避免重复上传，不会自动重试。请看一眼目标标签页再选。', 'The browser restarted mid-transfer, so Ferry cannot tell whether these reached the target page. To avoid uploading twice it will not retry by itself. Check the target tab, then choose.'))}</p>
    <ul>${list.map((j) => `<li>${logo(j.from, 18)}<span class="faint">→</span>${logo(j.to, 18)}<span class="u-t">${esc(j.title ?? L('未命名对话', 'Untitled chat'))}</span>
      <button class="btn sm" data-act="u-arrived" data-id="${esc(j.id)}">${esc(L('已经放进去了', 'It arrived'))}</button>
      <button class="btn sm ghost" data-act="u-retry" data-id="${esc(j.id)}">${esc(L('没有，重新迁移', 'It did not, retry'))}</button></li>`).join('')}</ul></section>`;
}

// ---------------------------------------------------------------- history

function firstSteps(kind: 'history' | 'projects' | 'memory' | 'presets') {
  const entries = {
    history: [L('带走第一段对话', 'Bring your first chat'), L('打开一个 AI 对话页，点工具栏里的帆船，选择保存或迁移。你也可以在这里打开已有的存档。','Open an AI conversation and use the sail in your toolbar to save or transfer it. Already have an archive? Read it here.'), L('打开存档阅读器','Read an archive'), ''],
    projects: [L('把一个项目的讨论放在一起','Bring related chats together'), L('先新建项目，再从历史中加入对话。生成项目简介后，换一个 AI 也能接着做。','Create a project, add conversations from History, then take the brief to another AI.'), L('创建第一个项目','Create a project'), 'proj-new'],
    memory: [L('让新对话记得你的偏好','Start with your preferences'), L('把常用语言、工作方式和背景写成一组。迁移时可以选择带上哪一组。','Group your language, work style and background. Choose which set to bring on each transfer.'),L('从示例组合开始','Start from examples'), 'mem-template'],
    presets: [L('保存常走的路线','Save a frequent route'), L('例如，把最近十轮对话带到 Claude 审查代码。你可以随时修改平台和消息范围。','For example, send the last ten turns to Claude for code review. You can edit the route and range later.'),L('添加示例预设','Add example presets'),'pre-template'],
  };
  const [title, detail, label, action] = entries[kind];
  return `<section class="first-steps">
    <div class="illustration" aria-hidden="true">
      <svg viewBox="0 0 260 160" fill="none"><circle cx="155" cy="72" r="53" style="fill:var(--acc);opacity:.85"/>
      <path d="M126 14L69 107H126Z" fill="currentColor"/><path d="M131 33V106L176 96Z" style="fill:var(--tx2)"/>
      <path d="M52 110Q122 122 190 103L173 124H67Z" style="fill:var(--tx)"/>
      <path d="M10 129q26 -5 53 0t51 0 53 0 51 0M41 138q27 -5 54 0t54 0 55 0M74 148h75" stroke="currentColor" stroke-width="2"/>
      <path d="M23 55l11 5 9 -8M50 37l10 4 9 -7" style="stroke:var(--tx)" stroke-width="2"/></svg>
    </div>
    <div><h2>${title}</h2><p>${detail}</p>
    ${action ? `<button class="btn launch" data-act="${action}">${label}${I.arrow()}</button>` : `<a class="btn launch" href="#/viewer">${label}${I.arrow()}</a>`}
    </div></section>`;
}

async function renderHistory(): Promise<string> {
  ui.query ??= '';
  ui.filters ??= {} as SearchFilters;
  ui.selected ??= new Set<string>();
  const projects = await store.list<Project>('projects');
  const hits = await store.search(ui.query, ui.filters);
  const usage = await store.usage();
  const f = ui.filters as SearchFilters;
  const sel = ui.selected as Set<string>;
  const list = hits.length
    ? `<ul class="hits">${hits.map((h) => hitRow(h, lang, Date.now(), sel.has(h.record.id), projects)).join('')}</ul>`
    : usage.records ? `<div class="empty">${I.search(28)}<p>${L('没有匹配的记录。','No matching records.')}</p><button class="btn" data-act="reset-search">${L('清除筛选','Clear filters')}</button></div>` : firstSteps('history');
  if (!usage.records) return `${pageHead(L('对话历史','Chat history'),L('对话和文件保存在当前浏览器中。','Your chats and files stay in this browser.'),`<label class="btn sm">${I.upload(14)}${L('导入历史','Import history')}<input type="file" accept=".json" data-act="hist-import" hidden></label>`)}${await uncertainBanner()}${list}
    <div class="launchpad">${[['projects',I.folder(),L('项目空间','Projects'),L('汇总相关对话','Collect related chats')],['memory',I.brain(),L('记忆','Memory'),L('管理背景和偏好','Manage preferences')],['presets',I.layers(),L('迁移预设','Presets'),L('保存常用的迁移方式','Save transfer settings')]].map(([route,icon,name,desc])=>`<a href="#/${route}">${icon}<b>${name}</b><span>${desc}</span></a>`).join('')}</div>`;
  return `${pageHead(L('历史', 'History'), L(`${usage.records} 条记录 · ${usage.files} 个附件 ${fmtSize(usage.fileBytes)}`, `${usage.records} records · ${usage.files} files ${fmtSize(usage.fileBytes)}`),
    `<button class="btn sm" data-act="hist-export-all">${I.export(14)}${esc(L('导出全部', 'Export all'))}</button><label class="btn sm">${I.upload(14)}${esc(L('导入', 'Import'))}<input type="file" accept=".json,application/json" data-act="hist-import" hidden></label>`)}
    <div class="search">${I.search(16)}<input class="input" type="search" data-input="q" placeholder="${esc(L('搜索标题和消息正文…（/ 聚焦）', 'Search titles and messages… (press /)'))}" value="${esc(ui.query)}" aria-label="${esc(L('搜索', 'Search'))}"></div>
    <div class="filters">
      <select data-input="f-platform" aria-label="${esc(L('来源平台', 'Source'))}">${platformOptions(lang, f.platform, true, L('全部来源', 'All sources'))}</select>
      <select data-input="f-target" aria-label="${esc(L('目标平台', 'Target'))}">${platformOptions(lang, f.target, true, L('全部目标', 'All targets'))}</select>
      <select data-input="f-project" aria-label="${esc(L('项目', 'Project'))}"><option value="">${esc(L('全部项目', 'All projects'))}</option>${projects.map((p) => `<option value="${esc(p.id)}" ${f.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      <input class="input" type="date" data-input="f-from" value="${f.from ? new Date(f.from).toISOString().slice(0, 10) : ''}" aria-label="${esc(L('开始日期', 'From'))}">
      <input class="input" type="date" data-input="f-to" value="${f.to ? new Date(f.to).toISOString().slice(0, 10) : ''}" aria-label="${esc(L('结束日期', 'To'))}">
      <label class="ck"><input type="checkbox" data-input="f-att" ${f.hasAttachments ? 'checked' : ''}>${esc(L('有附件', 'Has files'))}</label>
      <label class="ck"><input type="checkbox" data-input="f-star" ${f.starred ? 'checked' : ''}>${esc(L('已收藏', 'Starred'))}</label>
      <input class="input tag-in" data-input="f-tag" placeholder="${esc(L('标签', 'Tag'))}" value="${esc(f.tag ?? '')}">
    </div>
    ${await uncertainBanner()}
    ${sel.size ? `<div class="bulk rise"><span>${esc(L(`已选 ${sel.size} 条`, `${sel.size} selected`))}</span>
      <select data-input="bulk-project"><option value="">${esc(L('加入项目…', 'Add to project…'))}</option>${projects.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select>
      <button class="btn sm" data-act="bulk-tag">${esc(L('加标签', 'Tag'))}</button>
      <button class="btn sm" data-act="bulk-export">${I.export(14)}${esc(L('导出', 'Export'))}</button>
      <button class="btn sm danger" data-act="bulk-delete">${I.trash(14)}${esc(ui.confirmBulk ? L('再点一次永久删除', 'Click again to delete forever') : L('删除', 'Delete'))}</button>
      <button class="btn sm ghost" data-act="bulk-clear">${esc(L('取消选择', 'Clear'))}</button></div>` : ''}
    ${list}`;
}

// ---------------------------------------------------------------- one conversation

async function renderView(q: URLSearchParams): Promise<string> {
  const id = q.get('record') ?? '';
  const rec = await store.record(id);
  const conv = await store.load(id);
  if (!rec || !conv) return `<div class="empty">${I.alert(28)}<p>${esc(L('这条记录已被删除。', 'This record has been deleted.'))}</p><a class="btn" href="#/history">${esc(L('返回历史', 'Back to history'))}</a></div>`;
  ui.conv = conv;
  ui.vq ??= '';
  const projects = await store.list<Project>('projects');
  const report = rec.lastReport as ReceiptModel['report'];
  const receipt = report?.version === 1 ? receiptHtml({ from: rec.platform, to: rec.lastTarget ?? null, title: rec.title, report, tokens: rec.approxTokens, fields: [] }, lang) : '';
  return `${pageHead(rec.title ?? L('未命名对话', 'Untitled chat'), `${pname(rec.platform, lang)} · ${rec.messageCount} ${L('条消息', 'messages')}`,
    `<button class="btn sm" data-act="again" data-id="${esc(rec.id)}">${I.retry(14)}${esc(L('再次迁移', 'Transfer again'))}</button>
     <a class="btn sm" href="#/transfer?record=${encodeURIComponent(rec.id)}">${I.sliders(14)}${esc(L('选择内容迁移', 'Choose & transfer'))}</a>
     <button class="btn sm" data-act="export-one" data-id="${esc(rec.id)}">${I.export(14)}${esc(L('导出', 'Export'))}</button>`)}
    <div class="two">
      <div>
        <div class="search">${I.search(16)}<input class="input" type="search" data-input="vq" placeholder="${esc(L('在这段对话里搜索', 'Search in this conversation'))}" value="${esc(ui.vq)}"></div>
        ${conversationView(conv, lang, { query: ui.vq })}
      </div>
      <aside class="aside">
        <h3>${esc(L('信息', 'Details'))}</h3>${metaTable(conv, lang, rec)}
        <h3>${esc(L('整理', 'Organise'))}</h3>
        <label class="fld">${esc(L('项目', 'Project'))}<select data-input="rec-project" data-id="${esc(rec.id)}"><option value="">${esc(L('无', 'None'))}</option>${projects.map((p) => `<option value="${esc(p.id)}" ${rec.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <label class="fld">${esc(L('标签（逗号分隔）', 'Tags (comma separated)'))}<input class="input" data-input="rec-tags" data-id="${esc(rec.id)}" value="${esc((rec.tags ?? []).join(', '))}"></label>
        <h3>${esc(L('导出为', 'Export as'))}</h3>
        <div class="chips">${['zip', 'lite', 'md', 'json', 'txt', 'html'].map((f) => `<button class="btn sm" data-act="export-fmt" data-id="${esc(rec.id)}" data-fmt="${f}">${f === 'lite' ? esc(L('精简 zip', 'Lite zip')) : f.toUpperCase()}</button>`).join('')}</div>
        ${settings.localSummary.enabled ? `<h3>${esc(L('本地摘要', 'Local summary'))}</h3>
          <p class="hint faint">${esc(L(`由本机的 ${settings.localSummary.model} 生成，只发往 ${settings.localSummary.endpoint}。摘要可能遗漏细节，原对话不变。`, `Written by ${settings.localSummary.model} on this computer; sent only to ${settings.localSummary.endpoint}. It can miss details; the original is unchanged.`))}</p>
          ${ui.sumText !== undefined ? `<textarea class="input sum-t" data-input="sum-text" rows="10">${esc(ui.sumText)}</textarea><div class="chips"><button class="btn sm" data-act="sum-copy">${I.copy(14)}${esc(L('复制', 'Copy'))}</button><button class="btn sm ghost" data-act="sum-run" data-id="${esc(rec.id)}">${esc(L('重新生成', 'Write again'))}</button></div>` : `<button class="btn sm" data-act="sum-run" data-id="${esc(rec.id)}" ${ui.sumBusy ? 'disabled' : ''}>${esc(ui.sumBusy ? L('正在本机生成…', 'Writing locally…') : L('生成交接摘要', 'Write a handoff summary'))}</button>`}
          ${ui.sumErr ? `<p class="hint bad-t">${esc(L('生成失败：', 'Failed: '))}${esc(ui.sumErr)}</p>` : ''}` : ''}
        ${receipt ? `<h3>${esc(L('上次迁移回执', 'Last transfer receipt'))}</h3>${receipt}` : ''}
      </aside>
    </div>`;
}

// ---------------------------------------------------------------- transfer check (selection, length, privacy)

/** A per-message button opens this page with ?from=N, ?only=N or ?pick=a,b (1-based, in the page's order). */
function specFromQuery(q: URLSearchParams, conv: Conversation): SelectionSpec {
  const base = { roles: 'both', attachments: true, branches: true, compact: 'full' } as const;
  const n = conv.messages.length;
  const num = (v: string | null) => { const x = Number(v); return Number.isInteger(x) && x >= 1 && x <= n ? x : null; };
  const from = num(q.get('from')), only = num(q.get('only'));
  if (from) return { ...base, mode: 'from', from } as SelectionSpec;
  if (only) return { ...base, mode: 'range', from: only, to: only } as SelectionSpec;
  const pick = (q.get('pick') ?? '').split(',').map(num).filter((x): x is number => x !== null);
  if (pick.length) return { ...base, mode: 'pick', pick: pick.map((i) => conv.messages[i - 1].id) } as SelectionSpec;
  return { ...base, mode: 'all' } as SelectionSpec;
}

async function renderTransfer(q: URLSearchParams): Promise<string> {
  if (ui.job) return transferProgress();
  if (!ui.recordId) {
    const tab = q.get('tab');
    if (q.get('record')) ui.recordId = q.get('record');
    else if (tab && !ui.capturing) {
      ui.capturing = true;
      const r = (await browser.runtime.sendMessage({ type: 'ferry:capture', sourceTabId: Number(tab), select: true })) as { ok: boolean; record?: HistoryRecord; error?: FerryError };
      if (!r?.ok || !r.record) {
        const e = errorText(r?.error ?? { code: 'CAPTURE_FAILED' }, lang);
        return `<div class="err">${I.alert(16)}<div><b>${esc(e.title)}</b><p>${esc(e.fix)}</p></div></div>`;
      }
      ui.recordId = r.record.id;
    }
  }
  const rec = await store.record(ui.recordId ?? '');
  // A temporary draft is removed when you leave this page; coming back (e.g. with Back) reads the chat again.
  if (!rec && String(ui.recordId ?? '').startsWith('draft/') && q.get('tab')) {
    ui.recordId = null; ui.conv = undefined; ui.capturing = false; ui.spec = undefined;
    return renderTransfer(q);
  }
  const conv: Conversation | undefined = ui.conv ?? (rec ? await store.load(rec.id) : undefined);
  if (!rec || !conv) return `<div class="empty">${I.alert(28)}<p>${esc(L('找不到这段对话。回到 AI 页面重新打开 Ferry。', 'Could not find this chat. Go back to the AI page and open Ferry again.'))}</p></div>`;
  ui.conv = conv;
  ui.target ??= q.get('target') && platformById(q.get('target')) ? q.get('target') : defaultTarget(settings, rec.platform);
  ui.spec ??= specFromQuery(q, conv);
  ui.decisions ??= {};
  ui.scan ??= settings.scanBeforeTransfer;
  ui.memorySetId ??= settings.defaultMemorySet;
  ui.intro ??= '';

  const spec = ui.spec as SelectionSpec;
  const info = lengthInfo(conv);
  const stats = selectionStats(conv, spec);
  const parts = splitRanges(conv);
  const turns = turnsOf(conv.messages).length;
  const findings: Finding[] = ui.scan ? scanConversation(conv, { customWords: settings.customSensitiveWords }) : [];
  ui.findings = findings;
  const memSets = await store.list<MemorySet>('memory');
  const presets = await store.list<Preset>('presets');
  const lenBanner = info.level !== 'ok'
    ? `<div class="banner warn">${I.alert(16)}<div><b>${esc(info.level === 'very-long' ? L('这段对话非常长', 'This chat is very long') : L('这段对话比较长', 'This chat is long'))}</b><p>${esc(L(`约 ${fmtTokens(info.tokens, lang)} tokens（估算值）。部分 AI 可能读不全。可以只迁移最近几轮、分段迁移或用精简模式；也可以照常完整迁移。`, `About ${fmtTokens(info.tokens, lang)} tokens (estimate). Some AIs may not read all of it. Send only the latest turns, split it, or use lite mode — or transfer it all anyway.`))}</p>
       <div class="chips">${[5, 10, 20, 30].filter((n) => n < turns).map((n) => `<button class="btn sm" data-act="quick-last" data-n="${n}">${esc(L(`最近 ${n} 轮`, `Last ${n} turns`))}</button>`).join('')}<button class="btn sm" data-act="quick-lite">${esc(L('精简模式', 'Lite mode'))}</button><button class="btn sm" data-act="export-fmt" data-id="${esc(rec.id)}" data-fmt="zip">${esc(L('下载完整存档', 'Download full archive'))}</button></div></div></div>`
    : '';
  const rangeOpt = (mode: string, label: string, extra = '') => `<label class="radio"><input type="radio" name="mode" data-input="mode" value="${mode}" ${spec.mode === mode ? 'checked' : ''}>${esc(label)}${extra}</label>`;
  const picking = spec.mode === 'pick' || spec.mode === 'from';
  const msgList = picking
    ? `<ol class="picks">${conv.messages.map((m, i) => `<li><label><input type="${spec.mode === 'from' ? 'radio' : 'checkbox'}" name="pickmsg" data-act="pickmsg" data-id="${esc(m.id)}" ${spec.mode === 'from' ? (spec.fromId === m.id ? 'checked' : '') : (spec.pick ?? []).includes(m.id) ? 'checked' : ''}><span class="faint num">#${i + 1}</span><b>${esc(m.role === 'user' ? L('你', 'You') : L('助手', 'AI'))}</b><span class="pk-t">${esc(m.content.slice(0, 140))}</span></label></li>`).join('')}</ol>`
    : '';
  return `${pageHead(L('选择要迁移的内容', 'Choose what to transfer'), `${rec.title ?? L('未命名对话', 'Untitled chat')} · ${pname(rec.platform, lang)}`)}
    ${lenBanner}
    <div class="two">
      <div class="panel-stack">
        <section class="panel"><h3>${esc(L('范围', 'Range'))}</h3>
          <div class="radios">
            ${rangeOpt('all', L('完整对话', 'Whole chat'))}
            ${rangeOpt('last', L('最近', 'Last'), ` <select data-input="lastTurns" ${spec.mode === 'last' ? '' : 'disabled'}>${[5, 10, 20, 30].map((n) => `<option value="${n}" ${spec.lastTurns === n ? 'selected' : ''}>${n}</option>`).join('')}</select> ${esc(L('轮', 'turns'))}`)}
            ${rangeOpt('range', L('消息范围', 'Messages'), ` <input class="input num-in" type="number" min="1" max="${conv.messages.length}" data-input="from" value="${spec.from ?? 1}" ${spec.mode === 'range' ? '' : 'disabled'}> – <input class="input num-in" type="number" min="1" max="${conv.messages.length}" data-input="to" value="${spec.to ?? conv.messages.length}" ${spec.mode === 'range' ? '' : 'disabled'}>`)}
            ${rangeOpt('from', L('从指定消息开始', 'From a message on'))}
            ${rangeOpt('pick', L('逐条勾选', 'Pick messages'))}
          </div>
          ${parts.length > 1 ? `<div class="parts"><span class="faint">${esc(L('分段迁移：', 'Split transfer:'))}</span>${parts.map((p, i) => `<button class="btn sm" data-act="part" data-from="${p.from}" data-to="${p.to}">${esc(L(`第 ${i + 1} 段`, `Part ${i + 1}`))} <span class="faint">#${p.from}–${p.to}</span></button>`).join('')}</div>` : ''}
          ${msgList}
        </section>
        <section class="panel"><h3>${esc(L('内容', 'Content'))}</h3>
          <div class="radios inline">
            <label class="radio"><input type="radio" name="roles" data-input="roles" value="both" ${spec.roles === 'both' ? 'checked' : ''}>${esc(L('全部消息', 'All messages'))}</label>
            <label class="radio"><input type="radio" name="roles" data-input="roles" value="user" ${spec.roles === 'user' ? 'checked' : ''}>${esc(L('仅我的消息', 'Only mine'))}</label>
            <label class="radio"><input type="radio" name="roles" data-input="roles" value="assistant" ${spec.roles === 'assistant' ? 'checked' : ''}>${esc(L('仅 AI 回复', 'Only AI replies'))}</label>
          </div>
          <label class="ck"><input type="checkbox" data-input="atts" ${spec.attachments !== false ? 'checked' : ''}>${esc(L('包含附件', 'Include files'))}</label>
          <label class="ck"><input type="checkbox" data-input="branches" ${spec.branches !== false ? 'checked' : ''}>${esc(L('包含分支', 'Include branches'))}</label>
          <div class="radios inline">
            <label class="radio"><input type="radio" name="compact" data-input="compact" value="full" ${spec.compact !== 'lite' ? 'checked' : ''}>${esc(L('完整模式', 'Full'))}</label>
            <label class="radio"><input type="radio" name="compact" data-input="compact" value="lite" ${spec.compact === 'lite' ? 'checked' : ''}>${esc(L('精简模式（本地规则）', 'Lite (local rules)'))}</label>
          </div>
          <p class="hint faint">${esc(L('精简模式只删除空白、重复消息和重复引用，不改写内容；原始存档保持不变。', 'Lite only removes blank space, repeated messages and repeated quotes; it never rewrites. The saved original stays untouched.'))}</p>
        </section>
        <section class="panel"><h3>${I.shield(15)} ${esc(L('隐私检查', 'Privacy check'))}</h3>
          <label class="ck"><input type="checkbox" data-input="scan" ${ui.scan ? 'checked' : ''}>${esc(L('迁移前在本地扫描疑似敏感内容', 'Scan locally for sensitive content before transfer'))}</label>
          ${ui.scan ? `<p class="hint faint">${esc(L('只在这台电脑上运行。规则检测会有误报和漏报；脱敏只作用于这次迁移的副本，原始存档不变。', 'Runs on this computer only. Rule-based: expect false positives and misses. Redaction applies to this transfer\'s copy; the saved original is unchanged.'))}</p>${findingsList(findings, ui.decisions, lang)}${findings.length ? `<div class="chips"><button class="btn sm" data-act="redact-all">${esc(L('全部脱敏', 'Redact all'))}</button><button class="btn sm ghost" data-act="redact-reset">${esc(L('恢复默认', 'Reset'))}</button></div>` : ''}` : ''}
        </section>
        <section class="panel"><h3>${I.brain(15)} ${esc(L('附加上下文', 'Extra context'))}</h3>
          <label class="fld">${esc(L('记忆组合', 'Memory set'))}<select data-input="memset"><option value="">${esc(L('不附加', 'None'))}</option>${memSets.map((m) => `<option value="${esc(m.id)}" ${ui.memorySetId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
          ${ui.memorySetId ? `<pre class="preview">${esc(memoryContext(memSets.find((m) => m.id === ui.memorySetId)?.items ?? [], lang) || L('（这个组合里没有可附加的记忆）', '(nothing to add from this set)'))}</pre>` : ''}
          <label class="fld">${esc(L('自定义引导语（放在 Ferry 的引导语之前）', 'Your own intro (placed before Ferry\'s prompt)'))}<textarea data-input="intro" rows="3">${esc(ui.intro)}</textarea></label>
        </section>
      </div>
      <aside class="aside sticky">
        <h3>${esc(L('将要迁移', 'Will transfer'))}</h3>
        <div class="stats">
          <div class="st"><div class="st-v num">${stats.messages}</div><div class="st-l">${esc(L('消息', 'Messages'))}</div></div>
          <div class="st"><div class="st-v num">${stats.attachments}</div><div class="st-l">${esc(L('附件', 'Files'))}</div></div>
          <div class="st"><div class="st-v num">${fmtTokens(stats.tokens, lang)}</div><div class="st-l">${esc(L('预计 tokens', 'Est. tokens'))}</div></div>
          <div class="st"><div class="st-v num">${fmtSize(stats.bytes)}</div><div class="st-l">${esc(L('预计大小', 'Est. size'))}</div></div>
        </div>
        ${presets.length ? `<label class="fld">${esc(L('迁移预设', 'Preset'))}<select data-input="preset"><option value="">${esc(L('不使用', 'None'))}</option>${presets.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label>` : ''}
        <label class="fld">${esc(L('迁移到', 'Transfer to'))}</label>
        <div class="tg-mini" role="radiogroup">${orderTargets(settings, rec.platform).map((id) => `<button role="radio" aria-checked="${ui.target === id}" class="tgm${ui.target === id ? ' on' : ''}" data-act="t-target" data-id="${id}" ${id === rec.platform ? `disabled title="${esc(L('来源平台', 'Source'))}"` : ''}>${logo(id, 22)}<span>${esc(pname(id, lang))}</span></button>`).join('')}</div>
        <button class="btn primary" data-act="t-start" ${stats.messages ? '' : 'disabled'}>${esc(L(`在 ${pname(ui.target, lang)} 中继续`, `Continue in ${pname(ui.target, lang)}`))}${I.arrow(16)}</button>
        <div class="chips center"><button class="btn sm ghost" data-act="t-copy">${I.copy(14)}${esc(L('复制文本', 'Copy text'))}</button><button class="btn sm ghost" data-act="t-download">${I.save(14)}${esc(L('下载所选', 'Download selection'))}</button></div>
        <p class="hint faint center">${esc(L('Ferry 只把内容放进输入框，由你检查后发送。', 'Ferry fills the message box. You review and send.'))}</p>
      </aside>
    </div>`;
}

function transferProgress(): string {
  const j = ui.job as { id: string; status: string; error?: FerryError; report?: unknown; from: string; to: string; title: string | null };
  const done = j.status === 'ready' || (j.status === 'failed' && j.report);
  if (done) {
    return `${pageHead(L('迁移回执', 'Transfer receipt'), '')}<div class="narrow">${receiptHtml({ from: j.from, to: j.to, title: j.title, report: j.report as never, tokens: 0, fields: [] }, lang)}
      <div class="chips"><button class="btn" data-act="t-back">${esc(L('返回', 'Back'))}</button><button class="btn ghost" data-act="close-window">${esc(L('关闭', 'Close'))}</button></div></div>`;
  }
  const e = j.error ? errorText(j.error, lang) : null;
  const label: Record<string, string> = { packing: L('打包存档', 'Packing'), opening: L(`打开 ${pname(j.to, lang)}`, `Opening ${pname(j.to, lang)}`), uploading: L('放入附件和引导语', 'Placing file and prompt'), verifying: L('确认目标页面收到', 'Checking the page'), failed: L('迁移失败', 'Failed'), cancelled: L('已取消', 'Cancelled') };
  return `${pageHead(`${pname(j.from, lang)} → ${pname(j.to, lang)}`, j.title ?? '')}<div class="narrow center"><div class="route-host" data-route></div>
    <p class="muted" aria-live="polite">${esc(label[j.status] ?? j.status)}</p>
    ${e ? `<div class="err">${I.alert(16)}<div><b>${esc(e.title)}</b><p>${esc(e.fix)}</p></div></div><button class="btn" data-act="t-back">${esc(L('返回', 'Back'))}</button>` : `<button class="btn ghost" data-act="t-cancel">${esc(L('取消', 'Cancel'))}</button>`}</div>`;
}

let routeAnim: import('../../lib/ui/route').FerryRoute | null = null;
async function mountRoute() {
  const host = root.querySelector('[data-route]');
  if (!host) { routeAnim?.destroy(); routeAnim = null; return; }
  const { FerryRoute } = await import('../../lib/ui/route');
  if (!routeAnim || (routeAnim as unknown as { _id?: string })._id !== ui.job.id) {
    routeAnim?.destroy();
    routeAnim = new FerryRoute({ icon: `/platforms/${ui.job.from}.png`, name: ui.job.from }, { icon: `/platforms/${ui.job.to}.png`, name: ui.job.to });
    (routeAnim as unknown as { _id?: string })._id = ui.job.id;
  }
  host.appendChild(routeAnim.el);
  routeAnim.setStage(ui.job.status);
}

async function startTransfer(spec: SelectionSpec) {
  const rec = await store.record(ui.recordId);
  if (!rec) return;
  const redact: Record<string, unknown> = {};
  if (ui.scan) for (const f of ui.findings as Finding[]) redact[f.id] = ui.decisions[f.id] ?? (f.risk === 'high' ? { action: 'redact' } : { action: 'keep' });
  const r = (await browser.runtime.sendMessage({ type: 'ferry:start-record', recordId: rec.id, target: ui.target, selection: spec, redact, memorySetId: ui.memorySetId || null, intro: ui.intro })) as { ok: boolean; jobId?: string; error?: FerryError };
  if (!r?.ok) return toast(errorText(r?.error ?? { code: 'UNKNOWN' }, lang).title, true);
  ui.job = { id: r.jobId, status: 'packing', from: rec.platform, to: ui.target, title: rec.title };
  await render();
  const apply = async (j?: TransferJob) => {
    if (!j || ui.job?.id !== j.id) return;
    ui.job = { ...ui.job, status: j.status, error: j.error, report: j.report };
    await render();
  };
  browser.storage.onChanged.addListener((ch) => { const c = ch[jobKey(r.jobId!)]; if (c) void apply(c.newValue as TransferJob); });
}

// ---------------------------------------------------------------- viewer

async function renderViewer(): Promise<string> {
  const head = pageHead(L('存档阅读器', 'Archive viewer'), L('打开 .aictx 存档查看对话、附件、分支和元数据。只在本地读取，存档里的脚本和 HTML 一律不会执行。', 'Open an .aictx archive to read its messages, files, branches and metadata. Read locally; scripts and HTML inside an archive never run.'));
  if (ui.viewError) return `${head}<div class="err">${I.alert(16)}<div><b>${esc(L('无法打开这个存档', 'Could not open this archive'))}</b><p>${esc(ui.viewError)}</p></div></div>${dropZone()}`;
  if (!ui.viewConv) return `${head}${dropZone()}`;
  const conv = ui.viewConv as Conversation;
  ui.conv = conv;
  ui.vq ??= '';
  const declared = ui.declared ?? {};
  const mismatch = declared.messageCount !== undefined && declared.messageCount !== conv.messages.length;
  return `${head}
    ${mismatch ? `<div class="banner warn">${I.alert(16)}<div><b>${esc(L('清单和内容不一致', 'Manifest and content disagree'))}</b><p>${esc(L(`清单写 ${declared.messageCount} 条消息，实际读到 ${conv.messages.length} 条。`, `The manifest says ${declared.messageCount} messages; ${conv.messages.length} were found.`))}</p></div></div>` : ''}
    <div class="chips"><button class="btn sm" data-act="viewer-save">${I.save(14)}${esc(L('存入历史', 'Save to history'))}</button>${['zip', 'md', 'json', 'txt', 'html'].map((f) => `<button class="btn sm" data-act="viewer-export" data-fmt="${f}">${f.toUpperCase()}</button>`).join('')}<button class="btn sm ghost" data-act="viewer-close">${esc(L('打开另一个', 'Open another'))}</button></div>
    <div class="two"><div><div class="search">${I.search(16)}<input class="input" type="search" data-input="vq" placeholder="${esc(L('搜索消息', 'Search messages'))}" value="${esc(ui.vq)}"></div>${conversationView(conv, lang, { query: ui.vq })}</div>
    <aside class="aside"><h3>${esc(L('元数据', 'Metadata'))}</h3>${metaTable(conv, lang)}</aside></div>`;
}

function dropZone(): string {
  return `<label class="drop" data-drop>${I.upload(28)}<b>${esc(L('拖入 .aictx / .zip 文件，或点击选择', 'Drop an .aictx / .zip file, or click to choose'))}</b><span class="faint">${esc(L('上限 200 MB，最多 5000 个文件', 'Up to 200 MB and 5,000 files'))}</span><input type="file" accept=".zip,.aictx,application/zip" data-act="viewer-file" hidden></label>`;
}

async function openArchive(file: File) {
  try {
    if (file.size > 250 * 1024 * 1024) throw new Error(L('文件太大', 'File too large'));
    const { conv, declared } = await readArchive(new Uint8Array(await file.arrayBuffer()));
    ui.viewConv = conv; ui.declared = declared; ui.viewError = null;
  } catch (e) {
    ui.viewError = e instanceof Error ? e.message : String(e);
    ui.viewConv = null;
  }
  await render();
}

// ---------------------------------------------------------------- projects

async function renderProjects(q: URLSearchParams): Promise<string> {
  const projects = await store.list<Project>('projects');
  const records = await store.records();
  const id = q.get('id');
  if (!id) {
    ui.pq ??= '';
    const shown = projects.filter((p) => !ui.pq || `${p.name} ${p.description} ${p.background} ${p.stack} ${p.memory} ${p.decisions} ${p.nextSteps}`.toLowerCase().includes(ui.pq.toLowerCase()));
    const active = shown.filter((p) => !p.archived);
    const arch = shown.filter((p) => p.archived);
    return `${pageHead(L('项目空间', 'Projects'), L('把不同平台的对话按项目归在一起，随时生成项目上下文带去新的 AI。', 'Group chats from any platform by project, and take a project brief to a new AI any time.'), `<button class="btn sm" data-act="proj-new">${I.plus(14)}${esc(L('新建项目', 'New project'))}</button>`)}
      <div class="search">${I.search(16)}<input class="input" type="search" data-input="pq" placeholder="${esc(L('搜索项目内容', 'Search projects'))}" value="${esc(ui.pq)}"></div>
      ${active.length ? `<div class="grid">${active.map((p) => projectCard(p, records.filter((r) => r.projectId === p.id).length, lang)).join('')}</div>` : ui.pq ? `<div class="empty">${L('没有匹配的项目','No matching projects')}</div>` : firstSteps('projects')}
      ${arch.length ? `<details class="arch-list"><summary>${esc(L(`已归档 ${arch.length}`, `Archived ${arch.length}`))}</summary><div class="grid">${arch.map((p) => projectCard(p, records.filter((r) => r.projectId === p.id).length, lang)).join('')}</div></details>` : ''}`;
  }
  const p = projects.find((x) => x.id === id);
  if (!p) return `<div class="empty"><p>${esc(L('项目不存在。', 'Project not found.'))}</p><a class="btn" href="#/projects">${esc(L('返回', 'Back'))}</a></div>`;
  ui.edit ??= { ...p };
  const e = ui.edit as Project;
  const linked = records.filter((r) => r.projectId === p.id);
  const field = (k: keyof Project, label: string, rows = 3) => `<label class="fld">${esc(label)}<textarea rows="${rows}" data-input="pf" data-k="${String(k)}">${esc(String(e[k] ?? ''))}</textarea></label>`;
  return `${pageHead(e.name || L('未命名项目', 'Untitled project'), '', `<button class="btn sm" data-act="proj-context">${I.copy(14)}${esc(L('复制项目上下文', 'Copy project brief'))}</button><button class="btn sm" data-act="proj-transfer">${I.arrow(14)}${esc(L('带去新的 AI', 'Take to a new AI'))}</button>`)}
    <div class="two">
      <div class="panel-stack"><section class="panel">
        <div class="row2"><label class="fld">${esc(L('名称', 'Name'))}<input class="input" data-input="pf" data-k="name" value="${esc(e.name)}"></label>
        <label class="fld">${esc(L('颜色', 'Colour'))}<input class="input color" type="color" data-input="pf" data-k="color" value="${esc(e.color)}"></label></div>
        ${field('description', L('项目描述', 'Description'), 2)}${field('background', L('项目背景', 'Background'))}${field('stack', L('技术栈', 'Tech stack'), 2)}${field('conventions', L('开发规范', 'Conventions'))}${field('memory', L('项目记忆', 'Project memory'))}${field('decisions', L('关键决策', 'Key decisions'))}${field('nextSteps', L('下一步任务', 'Next steps'))}
        <div class="chips"><button class="btn" data-act="proj-save">${esc(L('保存', 'Save'))}</button><button class="btn ghost" data-act="proj-archive">${esc(p.archived ? L('取消归档', 'Unarchive') : L('归档', 'Archive'))}</button><button class="btn ghost danger" data-act="proj-delete">${esc(ui.confirmDel ? L('再点一次删除（对话会保留）', 'Click again to delete (chats are kept)') : L('删除项目', 'Delete project'))}</button></div>
      </section></div>
      <aside class="aside"><h3>${esc(L(`关联对话 ${linked.length}`, `Linked chats ${linked.length}`))}</h3>
        <ul class="mini">${linked.map((r) => `<li>${logo(r.platform, 18)}<a href="#/view?record=${encodeURIComponent(r.id)}">${esc(r.title ?? L('未命名', 'Untitled'))}</a><button class="icon-btn sm" data-act="proj-unlink" data-id="${esc(r.id)}" aria-label="${esc(L('移出项目', 'Remove from project'))}">${I.x(12)}</button></li>`).join('') || `<li class="faint">${esc(L('在历史里勾选对话，选“加入项目”。', 'In History, select chats and pick "Add to project".'))}</li>`}</ul>
        <label class="fld">${esc(L('加入对话', 'Add a chat'))}<select data-input="proj-link"><option value="">${esc(L('选择…', 'Choose…'))}</option>${records.filter((r) => r.projectId !== p.id).map((r) => `<option value="${esc(r.id)}">${esc(`${pname(r.platform, lang)} · ${r.title ?? L('未命名', 'Untitled')}`)}</option>`).join('')}</select></label>
      </aside>
    </div>`;
}

// ---------------------------------------------------------------- memory

async function renderMemory(q: URLSearchParams): Promise<string> {
  const sets = await store.list<MemorySet>('memory');
  const id = q.get('id');
  if (!id) {
    return `${pageHead(L('记忆', 'Memory'), L('你自己维护的背景信息，只存在本地。迁移时可以选一个组合作为新 AI 的开场上下文；不会自动读取或发送。', 'Background you write yourself, kept locally. Pick a set as opening context when you transfer; nothing is read or sent automatically.'),
      `<button class="btn sm" data-act="mem-new">${I.plus(14)}${esc(L('新建组合', 'New set'))}</button><button class="btn sm" data-act="mem-export">${I.export(14)}${esc(L('导出', 'Export'))}</button><label class="btn sm">${I.upload(14)}${esc(L('导入', 'Import'))}<input type="file" accept=".json" data-act="mem-import" hidden></label>`)}
      ${ui.memImport ? memImportPreview(sets) : ''}
      ${sets.length ? `<div class="grid">${sets.map((m) => memorySetCard(m, settings.defaultMemorySet === m.id, lang)).join('')}</div>` : firstSteps('memory')}`;
  }
  const set = sets.find((s) => s.id === id);
  if (!set) return `<div class="empty"><p>${esc(L('组合不存在。', 'Set not found.'))}</p></div>`;
  ui.mset ??= structuredClone(set);
  const m = ui.mset as MemorySet;
  return `${pageHead(m.name, L(`${m.items.length} 条记忆`, `${m.items.length} items`), `<button class="btn sm" data-act="mem-default">${esc(settings.defaultMemorySet === m.id ? L('取消默认', 'Unset default') : L('设为默认', 'Make default'))}</button>`)}
    <div class="two"><div class="panel-stack"><section class="panel">
      <label class="fld">${esc(L('组合名称', 'Set name'))}<input class="input" data-input="mset-name" value="${esc(m.name)}"></label>
      <ul class="mem-items">${m.items.map((it, i) => `<li class="mi">
        <div class="row2"><select data-input="mi-cat" data-i="${i}">${MEMORY_CATEGORIES.map((c) => `<option value="${c}" ${it.category === c ? 'selected' : ''}>${esc(memoryCategoryLabel(c, lang))}</option>`).join('')}</select>
        ${it.category === 'other' ? `<input class="input" data-input="mi-label" data-i="${i}" value="${esc(it.label ?? '')}" placeholder="${esc(L('分类名称', 'Category name'))}">` : '<span></span>'}</div>
        <textarea rows="2" data-input="mi-text" data-i="${i}">${esc(it.text)}</textarea>
        <div class="mi-f"><label class="ck"><input type="checkbox" data-input="mi-sens" data-i="${i}" ${it.sensitive ? 'checked' : ''}>${esc(L('敏感：迁移时不附加', 'Sensitive: never attached'))}</label><button class="icon-btn sm" data-act="mi-del" data-i="${i}" aria-label="${esc(L('删除', 'Delete'))}">${I.trash(14)}</button></div>
      </li>`).join('')}</ul>
      <div class="chips"><button class="btn sm" data-act="mi-add">${I.plus(14)}${esc(L('添加一条', 'Add item'))}</button><button class="btn" data-act="mem-save">${esc(L('保存', 'Save'))}</button><button class="btn ghost danger" data-act="mem-delete">${esc(ui.confirmDel ? L('再点一次删除', 'Click again to delete') : L('删除组合', 'Delete set'))}</button></div>
    </section></div>
    <aside class="aside"><h3>${esc(L('迁移时会附加的内容', 'What a transfer would add'))}</h3><pre class="preview">${esc(memoryContext(m.items, lang) || L('（空）', '(empty)'))}</pre></aside></div>`;
}

function memImportPreview(sets: MemorySet[]): string {
  const incoming = ui.memImport as MemorySet[];
  const rows = incoming.map((s) => {
    const cur = sets.find((x) => x.id === s.id);
    const status = !cur ? L('新增', 'New') : JSON.stringify(cur.items) === JSON.stringify(s.items) ? L('相同', 'Same') : L('有冲突：将覆盖本地版本', 'Conflict: will replace the local one');
    return `<li><b>${esc(s.name)}</b> <span class="faint">${s.items.length}</span> <span class="chip ${!cur ? 'ok' : status.includes('Same') || status === '相同' ? 'mute' : 'warn'}">${esc(status)}</span></li>`;
  }).join('');
  return `<div class="banner info"><div><b>${esc(L('导入预览', 'Import preview'))}</b><ul class="mini">${rows}</ul><div class="chips"><button class="btn sm" data-act="mem-import-ok">${esc(L('确认导入', 'Import'))}</button><button class="btn sm ghost" data-act="mem-import-cancel">${esc(L('取消', 'Cancel'))}</button></div></div></div>`;
}

// ---------------------------------------------------------------- presets

async function renderPresets(q: URLSearchParams): Promise<string> {
  const presets = await store.list<Preset>('presets');
  const sets = await store.list<MemorySet>('memory');
  const id = q.get('id');
  if (!id) {
    return `${pageHead(L('迁移预设', 'Transfer presets'), L('把常用的迁移方式存下来：来源、目标、范围、附件、精简和记忆。', 'Save how you usually transfer: source, target, range, files, lite mode and memory.'), `<button class="btn sm" data-act="pre-new">${I.plus(14)}${esc(L('新建预设', 'New preset'))}</button>`)}
      ${presets.length ? `<div class="grid">${presets.map((p) => presetCard(p, lang)).join('')}</div>` : firstSteps('presets')}`;
  }
  const p0 = presets.find((x) => x.id === id);
  if (!p0) return `<div class="empty"><p>${esc(L('预设不存在。', 'Preset not found.'))}</p></div>`;
  ui.pre ??= structuredClone(p0);
  const p = ui.pre as Preset;
  return `${pageHead(p.name, '')}<div class="narrow"><section class="panel">
    <label class="fld">${esc(L('名称', 'Name'))}<input class="input" data-input="pre" data-k="name" value="${esc(p.name)}"></label>
    <div class="row2"><label class="fld">${esc(L('来源', 'Source'))}<select data-input="pre" data-k="source"><option value="*" ${p.source === '*' ? 'selected' : ''}>${esc(L('任意平台', 'Any platform'))}</option>${platformOptions(lang, p.source, false)}</select></label>
    <label class="fld">${esc(L('目标', 'Target'))}<select data-input="pre" data-k="target"><option value="local" ${p.target === 'local' ? 'selected' : ''}>${esc(L('仅保存/导出到本地', 'Save / export locally'))}</option>${platformOptions(lang, p.target, false)}</select></label></div>
    <div class="row2"><label class="fld">${esc(L('范围', 'Range'))}<select data-input="pre" data-k="range"><option value="all" ${p.range.mode === 'all' ? 'selected' : ''}>${esc(L('完整对话', 'Whole chat'))}</option>${[5, 10, 20, 30].map((n) => `<option value="${n}" ${p.range.mode === 'last' && p.range.lastTurns === n ? 'selected' : ''}>${esc(L(`最近 ${n} 轮`, `Last ${n} turns`))}</option>`).join('')}</select></label>
    <label class="fld">${esc(L('导出格式（目标为本地时）', 'Export format (local target)'))}<select data-input="pre" data-k="exportFormat">${['zip', 'md', 'json', 'txt', 'html'].map((f) => `<option value="${f}" ${p.exportFormat === f ? 'selected' : ''}>${f.toUpperCase()}</option>`).join('')}</select></label></div>
    <label class="ck"><input type="checkbox" data-input="pre" data-k="attachments" ${p.attachments ? 'checked' : ''}>${esc(L('包含附件', 'Include files'))}</label>
    <label class="ck"><input type="checkbox" data-input="pre" data-k="compact" ${p.compact === 'lite' ? 'checked' : ''}>${esc(L('精简模式', 'Lite mode'))}</label>
    <label class="fld">${esc(L('记忆组合', 'Memory set'))}<select data-input="pre" data-k="memorySetId"><option value="">${esc(L('不附加', 'None'))}</option>${sets.map((m) => `<option value="${esc(m.id)}" ${p.memorySetId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
    <label class="fld">${esc(L('自定义引导语', 'Custom intro'))}<textarea rows="3" data-input="pre" data-k="intro">${esc(p.intro ?? '')}</textarea></label>
    <div class="chips"><button class="btn" data-act="pre-save">${esc(L('保存', 'Save'))}</button><button class="btn ghost danger" data-act="pre-delete">${esc(ui.confirmDel ? L('再点一次删除', 'Click again to delete') : L('删除', 'Delete'))}</button></div>
  </section></div>`;
}

// ---------------------------------------------------------------- settings

async function renderSettings(): Promise<string> {
  const usage = await store.usage();
  const s = settings;
  const ret: Record<RetentionPolicy, string> = { none: L('不保存历史', 'Keep no history'), session: L('浏览器关闭后清除', 'Clear when the browser closes'), '24h': L('24 小时后清除', 'Clear after 24 hours'), '7d': L('7 天后清除', 'Clear after 7 days'), '30d': L('30 天后清除', 'Clear after 30 days'), last10: L('保留最近 10 条', 'Keep the latest 10'), last30: L('保留最近 30 条', 'Keep the latest 30'), last100: L('保留最近 100 条', 'Keep the latest 100'), manual: L('手动管理', 'Manage manually') };
  const order = orderTargets(s);
  const pct = usage.browser && usage.browser.quota ? Math.min(100, (usage.browser.usage / usage.browser.quota) * 100) : 0;
  return `${pageHead(L('设置', 'Settings'), '')}<div class="narrow panel-stack">
    <section class="panel"><h3>${esc(L('外观', 'Appearance'))}</h3>
      <div class="row2"><label class="fld">${esc(L('语言', 'Language'))}<select data-input="s-lang"><option value="auto" ${s.lang === 'auto' ? 'selected' : ''}>${esc(L('跟随浏览器', 'Match browser'))}</option><option value="zh" ${s.lang === 'zh' ? 'selected' : ''}>简体中文</option><option value="en" ${s.lang === 'en' ? 'selected' : ''}>English</option></select></label>
      <label class="fld">${esc(L('主题', 'Theme'))}<select data-input="s-theme"><option value="auto" ${s.theme === 'auto' ? 'selected' : ''}>${esc(L('跟随系统', 'Match system'))}</option><option value="light" ${s.theme === 'light' ? 'selected' : ''}>${esc(L('浅色', 'Light'))}</option><option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>${esc(L('深色', 'Dark'))}</option></select></label></div>
    </section>
    <section class="panel"><h3>${esc(L('目标平台顺序', 'Target order'))}</h3><p class="hint faint">${esc(L('固定的平台排在弹窗最前面。', 'Pinned platforms come first in the popup.'))}</p>
      <ol class="order">${order.map((id, i) => `<li>${logo(id, 20)}<span>${esc(pname(id, lang))}</span>
        <button class="icon-btn sm pinb${s.pinned.includes(id) ? ' on' : ''}" data-act="s-pin" data-id="${id}" aria-pressed="${s.pinned.includes(id)}" aria-label="${esc(L('固定', 'Pin'))}">${I.pin(13)}</button>
        <button class="icon-btn sm" data-act="s-up" data-id="${id}" ${i === 0 ? 'disabled' : ''} aria-label="${esc(L('上移', 'Move up'))}">↑</button>
        <button class="icon-btn sm" data-act="s-down" data-id="${id}" ${i === order.length - 1 ? 'disabled' : ''} aria-label="${esc(L('下移', 'Move down'))}">↓</button></li>`).join('')}</ol>
    </section>
    <section class="panel"><h3>${esc(L('迁移', 'Transfers'))}</h3>
      <label class="ck"><input type="checkbox" data-input="s-length" ${s.lengthCheck ? 'checked' : ''}>${esc(L('长对话迁移前先确认（短对话不打断）', 'Check long chats before transfer (short ones are never interrupted)'))}</label>
      <label class="ck"><input type="checkbox" data-input="s-scan" ${s.scanBeforeTransfer ? 'checked' : ''}>${esc(L('在“选择内容”页默认开启隐私检查', 'Turn on the privacy check by default on "Choose content"'))}</label>
      <label class="fld">${esc(L('自定义敏感词（逗号分隔）', 'Custom sensitive words (comma separated)'))}<input class="input" data-input="s-words" value="${esc(s.customSensitiveWords.join(', '))}"></label>
      <label class="ck"><input type="checkbox" data-input="s-raw" ${s.includeRawOnPlace ? 'checked' : ''}>${esc(L('放入目标时附带平台原始响应（默认关闭：可能含界面上没显示的字段）', 'Include the platform\'s raw responses when placing (off by default: they may hold fields the chat never showed)'))}</label>
    </section>
    <section class="panel"><h3>${esc(L('页面上的 Ferry 按钮', 'Ferry buttons on the page'))}</h3>
      <label class="ck"><input type="checkbox" data-input="s-msgbtn" ${s.messageButtons ? 'checked' : ''}>${esc(L('鼠标停在一条消息上时显示小帆船按钮：从这里开始迁移、只迁移这一条、加入选择、加入项目', 'Show a small sailboat on a message when you hover it: transfer from here, only this message, add to selection, add to project'))}</label>
      <p class="hint faint">${esc(L('按钮不改动网站布局，也不拦截输入框的快捷键；关掉后刷新页面即消失。', 'The button does not change the site\'s layout or take over its shortcuts; turn it off and it is gone after a reload.'))}</p>
    </section>
    <section class="panel"><h3>${esc(L('本地智能摘要（可选）', 'Local summary (optional)'))}</h3>
      <p class="hint">${esc(L('用你电脑上运行的模型（Ollama）生成交接摘要。Ferry 仅连接本机地址。请确认所选模型在本地运行，本机服务也可能转发数据。默认关闭；摘要可能遗漏细节，原始对话始终保留。', 'Write a handoff summary with a model running on your computer (Ollama). Ferry connects only to the local endpoint. Check that the service runs your model locally, as it could forward data. Off by default; a summary can miss details, and the original chat is always kept.'))}</p>
      <div class="row2"><label class="fld">${esc(L('本机地址', 'Local address'))}<input class="input" data-input="s-sum-endpoint" value="${esc(s.localSummary.endpoint)}"></label>
      <label class="fld">${esc(L('模型', 'Model'))}${ui.models?.length ? `<select data-input="s-sum-model"><option value="">${esc(L('选择模型', 'Pick a model'))}</option>${(ui.models as string[]).map((m) => `<option ${m === s.localSummary.model ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>` : `<input class="input" data-input="s-sum-model" value="${esc(s.localSummary.model)}" placeholder="llama3.1">`}</label></div>
      <div class="chips"><button class="btn sm" data-act="s-sum-test">${esc(L('连接并读取模型', 'Connect and list models'))}</button>
      <label class="ck"><input type="checkbox" data-input="s-sum-enabled" ${s.localSummary.enabled ? 'checked' : ''} ${s.localSummary.model && ui.sumOk ? '' : (s.localSummary.enabled ? '' : 'disabled')}>${esc(L('启用（需先连接成功并选好模型）', 'Enable (connect and pick a model first)'))}</label></div>
      <p class="hint ${ui.sumOk === false ? 'bad-t' : 'faint'}">${esc(ui.sumMsg ?? (s.localSummary.enabled ? L(`已启用 · ${s.localSummary.model}`, `On · ${s.localSummary.model}`) : L('未设置', 'Not set up')))}</p>
    </section>
    <section class="panel"><h3>${esc(L('历史与存储', 'History & storage'))}</h3>
      <label class="fld">${esc(L('历史保存', 'Keep history'))}<select data-input="s-retention">${RETENTION_POLICIES.map((r) => `<option value="${r}" ${s.retention === r ? 'selected' : ''}>${esc(ret[r])}</option>`).join('')}</select></label>
      <p class="hint faint">${esc(L('已收藏的记录和正在迁移的记录不会被自动清除。', 'Starred records and records in an ongoing transfer are never removed automatically.'))}</p>
      <div class="usage"><div class="bar"><span style="width:${pct.toFixed(1)}%"></span></div>
      <p class="faint num">${esc(L(`${usage.records} 条记录 · ${usage.files} 个附件（${fmtSize(usage.fileBytes)}，相同文件只存一份）· 对话 ${fmtSize(usage.snapshotBytes)}`, `${usage.records} records · ${usage.files} files (${fmtSize(usage.fileBytes)}, identical files stored once) · chats ${fmtSize(usage.snapshotBytes)}`))}${usage.browser ? ` · ${esc(L(`浏览器已用 ${fmtSize(usage.browser.usage)}`, `browser uses ${fmtSize(usage.browser.usage)}`))}` : ''}</p></div>
      <div class="chips"><button class="btn sm" data-act="hist-export-all">${I.export(14)}${esc(L('导出全部数据', 'Export all data'))}</button><label class="btn sm">${I.upload(14)}${esc(L('导入', 'Import'))}<input type="file" accept=".json" data-act="hist-import" hidden></label></div>
      <p class="hint faint">${esc(L('每次迁移会保存一份对话副本，供“重试”使用：选“不保存历史”时，迁移结束即删除；否则保留到下一次清理（最多 24 小时、最近 30 次）。', 'Each transfer keeps a copy of the chat so Retry works. With "Keep nothing" it is deleted as soon as the transfer ends; otherwise it is kept until the next clean-up (at most 24 hours, the last 30 transfers).'))}</p>
      <div class="danger-zone"><b>${esc(L('清空迁移历史', 'Clear transfer history'))}</b><p class="faint">${esc(L('永久删除所有对话记录、正文、附件、搜索索引和迁移副本；进行中的迁移会被取消。项目、记忆、预设和设置保留。输入“清空”确认。', 'Deletes every chat record, its text, files, search entries and transfer copies for good; running transfers are cancelled. Projects, memory sets, presets and settings stay. Type CLEAR to confirm.'))}</p>
        <div class="row2"><input class="input" data-input="s-confirm" placeholder="${esc(L('清空', 'CLEAR'))}" value="${esc(ui.confirmText ?? '')}"><button class="btn danger" data-act="s-clear" ${(ui.confirmText ?? '').trim() === L('清空', 'CLEAR') ? '' : 'disabled'}>${I.trash(14)}${esc(L('清空历史', 'Clear history'))}</button></div></div>
      <div class="danger-zone"><b>${esc(L('删除全部 Ferry 本地数据', 'Delete all Ferry data'))}</b>
        ${ui.inventory ? `<p class="faint">${esc(L(`将删除：${ui.inventory.records} 条记录、${ui.inventory.files} 个附件（${fmtSize(ui.inventory.fileBytes)}）、${ui.inventory.transfers} 个迁移任务（${ui.inventory.running} 个进行中会被取消）、${ui.inventory.projects} 个项目、${ui.inventory.memory} 组记忆、${ui.inventory.presets} 个预设，以及全部设置。不能恢复。输入“全部删除”确认。`, `This deletes ${ui.inventory.records} records, ${ui.inventory.files} files (${fmtSize(ui.inventory.fileBytes)}), ${ui.inventory.transfers} transfers (${ui.inventory.running} running will be cancelled), ${ui.inventory.projects} projects, ${ui.inventory.memory} memory sets, ${ui.inventory.presets} presets and all settings. It cannot be undone. Type DELETE ALL to confirm.`))}</p>
        <div class="row2"><input class="input" data-input="s-confirm-all" placeholder="${esc(L('全部删除', 'DELETE ALL'))}" value="${esc(ui.confirmAll ?? '')}"><button class="btn danger" data-act="s-wipe" ${(ui.confirmAll ?? '').trim() === L('全部删除', 'DELETE ALL') ? '' : 'disabled'}>${I.trash(14)}${esc(L('全部删除', 'Delete everything'))}</button><button class="btn sm ghost" data-act="s-wipe-cancel">${esc(L('取消', 'Cancel'))}</button></div>`
        : `<p class="faint">${esc(L('包括项目、记忆、预设和设置。先看清会删除哪些内容。', 'Includes projects, memory sets, presets and settings. See exactly what goes first.'))}</p><button class="btn sm danger" data-act="s-wipe-show">${esc(L('查看将删除的内容', 'Show what will be deleted'))}</button>`}</div>
    </section>
    <section class="panel"><h3>${esc(L('隐私', 'Privacy'))}</h3><p class="hint">${esc(L('Ferry 在你的浏览器里读取和整理对话；没有 Ferry 服务器、账号或遥测，也不会替你点发送。你选的目标 AI 网站在附件放入时可能立即上传文件——那是目标网站的行为。', 'Ferry reads and packs chats in your browser. There are no Ferry servers, accounts or telemetry, and Ferry never presses send. The target AI site you pick may upload a file the moment it is attached — that is the target site\'s behaviour.'))}</p></section>
  </div>`;
}

// ---------------------------------------------------------------- tools: import + agent handoff

async function renderTools(): Promise<string> {
  ui.handoff ??= { ...EMPTY_HANDOFF } as AgentHandoff;
  const h = ui.handoff as AgentHandoff;
  const f = (k: keyof AgentHandoff, label: string, rows = 3) => `<label class="fld">${esc(label)}<textarea rows="${rows}" data-input="ho" data-k="${k}">${esc(h[k])}</textarea></label>`;
  return `${pageHead(L('导入与交接', 'Import & handoff'), '')}
    <div class="two">
      <div class="panel-stack">
        <section class="panel"><h3>${I.upload(15)} ${esc(L('导入你导出的对话', 'Import chats you exported'))}</h3>
          <p class="hint">${esc(L('支持 ChatGPT 和 Claude 官方数据导出里的 conversations.json、Open WebUI 的聊天导出，以及任何带 messages 数组的 JSON。只读取你选择的文件。', 'Reads conversations.json from ChatGPT and Claude account exports, Open WebUI chat exports, and any JSON with a messages array. Only the file you pick is read.'))}</p>
          <label class="btn">${I.file(14)}${esc(L('选择 JSON 文件', 'Choose a JSON file'))}<input type="file" accept=".json,application/json" data-act="tool-import" hidden></label>
          ${ui.importResult ? `<p class="ok-t">${esc(ui.importResult)}</p>` : ''}
          <details class="hint"><summary>${esc(L('其他工具', 'Other tools'))}</summary><p>${esc(L('Cherry Studio、Chatbox 可以把对话导出为 Markdown / JSON 后在这里导入（JSON 需含 messages 数组）。Ollama 命令行不保存对话历史，Open WebUI 请用其导出功能。浏览器扩展无法直接读取本地应用的数据，Ferry 不会绕过任何权限。', 'Cherry Studio and Chatbox can export chats as JSON with a messages array; import them here. The Ollama CLI keeps no chat history; for Open WebUI use its export. A browser extension cannot read desktop apps directly, and Ferry does not bypass any permission.'))}</p></details>
        </section>
        <section class="panel"><h3>${I.terminal(15)} ${esc(L('编程 Agent 交接（Claude Code · Codex · Cursor）', 'Coding agent handoff (Claude Code · Codex · Cursor)'))}</h3>
          <p class="hint">${esc(L('填好后下载 HANDOFF.md 放进仓库根目录，让下一个 Agent 先读它。可以从一段历史对话预填。', 'Fill it in, download HANDOFF.md into the repository root, and have the next agent read it first. You can prefill from a saved chat.'))}</p>
          <label class="fld">${esc(L('从历史对话预填', 'Prefill from a saved chat'))}<select data-input="ho-from"><option value="">${esc(L('选择…', 'Choose…'))}</option>${(await store.records()).slice(0, 50).map((r) => `<option value="${esc(r.id)}">${esc(`${pname(r.platform, lang)} · ${r.title ?? L('未命名', 'Untitled')}`)}</option>`).join('')}</select></label>
          ${f('project', L('项目', 'Project'), 1)}${f('goal', L('当前目标', 'Current goal'))}${f('done', L('已完成工作', 'Done so far'))}${f('files', L('修改文件清单', 'Files changed'))}${f('changes', L('代码变更摘要', 'Summary of changes'))}${f('testsRun', L('已运行测试', 'Tests run'), 2)}${f('testResults', L('测试结果', 'Test results'), 2)}${f('openIssues', L('未解决问题', 'Open issues'))}${f('next', L('下一步建议', 'Next steps'))}${f('conventions', L('开发规范', 'Conventions'))}
        </section>
      </div>
      <aside class="aside sticky"><h3>HANDOFF.md</h3><pre class="preview tall">${esc(buildAgentHandoff(h, lang))}</pre>
        <div class="chips"><button class="btn sm" data-act="ho-download">${I.save(14)}${esc(L('下载', 'Download'))}</button><button class="btn sm ghost" data-act="ho-copy">${I.copy(14)}${esc(L('复制', 'Copy'))}</button></div></aside>
    </div>`;
}

// ---------------------------------------------------------------- events

async function exportRecord(id: string, fmt: string) {
  const conv = await store.load(id);
  if (!conv) return;
  if (fmt === 'zip' || fmt === 'lite') return download(`${conv.manifest.conversationId}.aictx${fmt === 'lite' ? '.lite' : ''}.zip`, createZip(buildArchiveEntries(fmt === 'lite' ? { ...conv, raw: undefined } : conv)), 'application/zip');
  const f = exportAs(conv, fmt as never);
  download(f.filename, f.text, f.mime);
}

async function transferAgain(id: string) {
  const rec = await store.record(id);
  if (!rec) return;
  const target = defaultTarget(settings, rec.platform);
  const r = (await browser.runtime.sendMessage({ type: 'ferry:start-record', recordId: id, target })) as { ok: boolean; error?: FerryError };
  if (!r?.ok) toast(errorText(r?.error ?? { code: 'UNKNOWN' }, lang).title, true);
}

const acts: Record<string, (el: HTMLElement, ev: Event) => unknown> = {
  async 'wl-next'() { if ((ui.step ?? 0) >= 2) return finishWelcome(); ui.step = (ui.step ?? 0) + 1; void render(); },
  'wl-back'() { ui.step = Math.max(0, (ui.step ?? 0) - 1); void render(); },
  'wl-skip'() { return finishWelcome(); },
  async 'wl-pin'(el) {
    const id = el.dataset.id!;
    const pinned = settings.pinned.includes(id) ? settings.pinned.filter((x) => x !== id) : [...settings.pinned, id];
    settings = await writeSettings(kv, { pinned });
    void render();
  },
  'wl-play'() {
    if (!wlRoute) return;
    wlTimers.forEach(clearTimeout); wlTimers = [];
    const items = Array.from(root.querySelectorAll('[data-wl-steps] li'));
    const stages = ['capturing', 'packing', 'opening', 'uploading', 'ready'] as const;
    items.forEach((li) => li.classList.remove('on', 'done'));
    wlRoute.setStage('pending');
    stages.forEach((st, i) => wlTimers.push(setTimeout(() => {
      wlRoute?.setStage(st);
      items.forEach((li, k) => { li.classList.toggle('done', k < i || st === 'ready'); li.classList.toggle('on', k === i && st !== 'ready'); });
    }, 300 + i * 900)));
  },
  async 'u-arrived'(el) { await browser.runtime.sendMessage({ type: 'ferry:resolve', jobId: el.dataset.id!, arrived: true }); toast(L('已记录：内容已放入，等你发送', 'Noted: it arrived and waits for you to send')); void render(); },
  async 'u-retry'(el) {
    const id = el.dataset.id!;
    await browser.runtime.sendMessage({ type: 'ferry:resolve', jobId: id, arrived: false });
    await browser.runtime.sendMessage({ type: 'ferry:retry', jobId: id });
    toast(L('已重新开始迁移', 'Started the transfer again'));
    void render();
  },
  async 's-sum-test'() {
    const ep = localEndpoint(settings.localSummary.endpoint);
    if (!ep) { ui.sumOk = false; ui.sumMsg = L('只能填写本机地址（localhost 或 127.0.0.1）。', 'Only a local address works (localhost or 127.0.0.1).'); return render(); }
    const granted = await browser.permissions.request({ origins: LOCAL_ORIGINS }).catch(() => false);
    if (!granted) { ui.sumOk = false; ui.sumMsg = L('需要允许 Ferry 访问本机地址才能连接。', 'Ferry needs permission to reach the local address.'); return render(); }
    try {
      const models = await listModels(ep);
      ui.models = models; ui.sumOk = models.length > 0;
      ui.sumMsg = models.length ? L(`已连接 · 找到 ${models.length} 个模型`, `Connected · ${models.length} models found`) : L('已连接，但还没有下载任何模型（ollama pull 一个模型后再试）。', 'Connected, but no model is installed yet (ollama pull one, then try again).');
    } catch (e) {
      ui.sumOk = false; ui.models = undefined;
      ui.sumMsg = L(`连不上：${String((e as Error).message ?? e)}。确认 Ollama 正在运行，并允许扩展来源（OLLAMA_ORIGINS=chrome-extension://*）。`, `Could not connect: ${String((e as Error).message ?? e)}. Check Ollama is running and allows extension origins (OLLAMA_ORIGINS=chrome-extension://*).`);
    }
    void render();
  },
  async 'sum-run'(el) {
    const conv = await store.load(el.dataset.id!);
    const ep = localEndpoint(settings.localSummary.endpoint);
    if (!conv || !ep || !settings.localSummary.enabled) return;
    ui.sumBusy = true; ui.sumText = undefined; ui.sumErr = undefined; void render();
    try { ui.sumText = await summarise(ep, settings.localSummary.model, summaryPrompt(conv, lang)); }
    catch (e) { ui.sumErr = String((e as Error).message ?? e); }
    ui.sumBusy = false; void render();
  },
  async 'sum-copy'() { const t = root.querySelector<HTMLTextAreaElement>('[data-input="sum-text"]')?.value ?? ''; await copy(t); },
  select(el) { const s = ui.selected as Set<string>; const id = el.dataset.id!; s.has(id) ? s.delete(id) : s.add(id); void render(); },
  async star(el) { const r = await store.record(el.dataset.id!); if (r) await store.update(r.id, { starred: !r.starred }); void render(); },
  again: (el) => transferAgain(el.dataset.id!),
  'export-one': (el) => exportRecord(el.dataset.id!, 'zip'),
  'export-fmt': (el) => exportRecord(el.dataset.id!, el.dataset.fmt!),
  'reset-search'() { ui.filters = {}; ui.query = ''; void render(); },
  async 'del-one'(el) { await browser.runtime.sendMessage({ type: 'ferry:purge', scope: 'records', ids: [el.dataset.id!] }); toast(L('已永久删除', 'Deleted')); if (parseRoute().route === 'view') location.hash = '#/history'; else void render(); },
  'bulk-clear'() { ui.selected = new Set(); ui.confirmBulk = false; void render(); },
  async 'bulk-delete'() {
    if (!ui.confirmBulk) { ui.confirmBulk = true; return render(); }
    await browser.runtime.sendMessage({ type: 'ferry:purge', scope: 'records', ids: [...ui.selected] }); ui.selected = new Set(); ui.confirmBulk = false; toast(L('已永久删除', 'Deleted')); void render();
  },
  async 'bulk-export'() { const d = await store.exportAll([...ui.selected]); download(`ferry-history-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(d), 'application/json'); },
  async 'bulk-tag'() {
    const tag = prompt(L('标签名', 'Tag name'))?.trim();
    if (!tag) return;
    for (const id of ui.selected) { const r = await store.record(id); if (r) await store.update(id, { tags: [...new Set([...(r.tags ?? []), tag])] }); }
    void render();
  },
  async 'hist-export-all'() { const d = await store.exportAll(); download(`ferry-history-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(d), 'application/json'); },
  async 'dl-att'(el) { const b64 = (ui.conv as Conversation)?.files?.[el.dataset.path!]; if (b64) download(el.dataset.name!, base64ToBytes(b64), 'application/octet-stream'); },
  // transfer page
  'quick-last'(el) { ui.spec = { ...ui.spec, mode: 'last', lastTurns: Number(el.dataset.n) }; void render(); },
  'quick-lite'() { ui.spec = { ...ui.spec, compact: 'lite' }; void render(); },
  pickmsg(el) {
    const spec = ui.spec as SelectionSpec;
    if (spec.mode === 'from') spec.fromId = el.dataset.id;
    else { const set = new Set(spec.pick ?? []); set.has(el.dataset.id!) ? set.delete(el.dataset.id!) : set.add(el.dataset.id!); spec.pick = [...set]; }
    void render();
  },
  part(el) { void startTransfer({ ...(ui.spec as SelectionSpec), mode: 'range', from: Number(el.dataset.from), to: Number(el.dataset.to) }); },
  decide(el) { ui.decisions[el.dataset.id!] = { action: el.dataset.do, with: ui.decisions[el.dataset.id!]?.with }; void render(); },
  'redact-all'() { for (const f of ui.findings as Finding[]) ui.decisions[f.id] = { action: 'redact' }; void render(); },
  'redact-reset'() { ui.decisions = {}; void render(); },
  't-target'(el) { ui.target = el.dataset.id; void render(); },
  't-start'() { void startTransfer(ui.spec); },
  async 't-copy'() {
    const { applySelection } = await import('@ferry/transfer');
    const conv = applySelection(ui.conv, ui.spec).conv;
    await copy(`${buildHandoffPrompt(conv, 'inline', undefined, lang)}\n\n${buildTranscript(conv)}`);
  },
  async 't-download'() {
    const { applySelection } = await import('@ferry/transfer');
    const conv = applySelection(ui.conv, ui.spec).conv;
    download(`${conv.manifest.conversationId}.selection.aictx.zip`, createZip(buildArchiveEntries({ ...conv, raw: undefined })), 'application/zip');
  },
  async 't-cancel'() { if (ui.job?.id) await browser.runtime.sendMessage({ type: 'ferry:cancel', jobId: ui.job.id }); },
  't-back'() { ui.job = null; void render(); },
  'close-window'() { window.close(); },
  // viewer
  async 'viewer-save'() { const conv = ui.viewConv as Conversation; await store.saveCapture(conv); toast(L('已存入历史', 'Saved to history')); },
  'viewer-export'(el) {
    const conv = ui.viewConv as Conversation; const fmt = el.dataset.fmt!;
    if (fmt === 'zip') return download(`${conv.manifest.conversationId}.aictx.zip`, createZip(buildArchiveEntries(conv)), 'application/zip');
    const f = exportAs(conv, fmt as never); download(f.filename, f.text, f.mime);
  },
  'viewer-close'() { ui.viewConv = null; ui.viewError = null; void render(); },
  // projects
  async 'proj-new'() { const p = newProject(L('新项目', 'New project')); await store.put('projects', p); location.hash = `#/projects?id=${p.id}`; },
  async 'proj-save'() { await store.put('projects', ui.edit); toast(L('已保存', 'Saved')); void render(); },
  async 'proj-archive'() { ui.edit.archived = !ui.edit.archived; await store.put('projects', ui.edit); void render(); },
  async 'proj-delete'() { if (!ui.confirmDel) { ui.confirmDel = true; return render(); } await store.del('projects', ui.edit.id); location.hash = '#/projects'; },
  async 'proj-unlink'(el) { await store.update(el.dataset.id!, { projectId: null }); void render(); },
  async 'proj-context'() { await copy(await projectBrief()); },
  async 'proj-transfer'() {
    const p = ui.edit as Project;
    const text = await projectBrief();
    const { buildConversation } = await import('@ferry/core');
    const conv = await buildConversation({ sourcePlatform: 'ferry', conversationId: `project-${p.id}`, title: p.name, messages: [{ role: 'user', content: text }] });
    conv.manifest.exportedAt = new Date().toISOString();
    const rec = await store.saveCapture(conv);
    await store.update(rec.id, { projectId: p.id });
    location.hash = `#/transfer?record=${encodeURIComponent(rec.id)}`;
  },
  // memory
  async 'mem-new'() { const m: MemorySet = { id: `m_${Date.now().toString(36)}`, name: L('新组合', 'New set'), items: [] }; await store.put('memory', m); location.hash = `#/memory?id=${m.id}`; },
  async 'mem-template'() {
    const mk = (name: string, items: Array<[MemoryItem['category'], string]>): MemorySet => ({ id: `m_${Math.random().toString(36).slice(2, 9)}`, name, items: items.map(([category, text], i) => ({ id: `i${i}`, category, text })) });
    await store.put('memory', mk(L('开发模式', 'Dev mode'), [['language', L('用中文回答，代码注释用英文', 'Answer in English')], ['coding', L('TypeScript 严格模式，小步提交，先写测试', 'Strict TypeScript, small commits, tests first')], ['style', L('先给结论，再解释', 'Lead with the answer, then explain')]]));
    await store.put('memory', mk(L('写作模式', 'Writing mode'), [['style', L('简洁、具体，避免套话', 'Plain, specific, no filler')], ['about', L('（写一句关于你的介绍）', '(one line about you)')]]));
    void render();
  },
  async 'mem-save'() { await store.put('memory', ui.mset); toast(L('已保存', 'Saved')); void render(); },
  async 'mem-delete'() { if (!ui.confirmDel) { ui.confirmDel = true; return render(); } await store.del('memory', ui.mset.id); if (settings.defaultMemorySet === ui.mset.id) settings = await writeSettings(kv, { defaultMemorySet: null }); location.hash = '#/memory'; },
  async 'mem-default'() { settings = await writeSettings(kv, { defaultMemorySet: settings.defaultMemorySet === ui.mset.id ? null : ui.mset.id }); void render(); },
  'mi-add'() { (ui.mset as MemorySet).items.push({ id: `i${Date.now().toString(36)}`, category: 'instructions', text: '' }); void render(); },
  'mi-del'(el) { (ui.mset as MemorySet).items.splice(Number(el.dataset.i), 1); void render(); },
  async 'mem-export'() { download('ferry-memory.json', JSON.stringify({ format: 'ferry-memory', version: 1, sets: await store.list('memory') }, null, 2), 'application/json'); },
  async 'mem-import-ok'() { for (const s of ui.memImport as MemorySet[]) await store.put('memory', s); ui.memImport = null; toast(L('已导入', 'Imported')); void render(); },
  'mem-import-cancel'() { ui.memImport = null; void render(); },
  // presets
  async 'pre-new'() { const p: Preset = { id: `pre_${Date.now().toString(36)}`, name: L('新预设', 'New preset'), source: '*', target: 'claude', range: { mode: 'all' }, attachments: true, compact: 'full' }; await store.put('presets', p); location.hash = `#/presets?id=${p.id}`; },
  async 'pre-template'() {
    await store.put('presets', { id: 'pre_review', name: L('代码审查', 'Code review'), source: 'chatgpt', target: 'claude', range: { mode: 'last', lastTurns: 20 }, attachments: false, compact: 'full', intro: L('请审查以下对话里的代码，指出问题和改进。', 'Please review the code in this conversation and point out issues.') } satisfies Preset);
    await store.put('presets', { id: 'pre_design', name: L('设计评估', 'Design review'), source: 'claude', target: 'gemini', range: { mode: 'all' }, attachments: true, compact: 'full' } satisfies Preset);
    await store.put('presets', { id: 'pre_archive', name: L('日常归档', 'Daily archive'), source: '*', target: 'local', range: { mode: 'all' }, attachments: true, compact: 'full', exportFormat: 'md' } satisfies Preset);
    void render();
  },
  async 'pre-save'() { await store.put('presets', ui.pre); toast(L('已保存', 'Saved')); void render(); },
  async 'pre-delete'() { if (!ui.confirmDel) { ui.confirmDel = true; return render(); } await store.del('presets', ui.pre.id); location.hash = '#/presets'; },
  // settings
  async 's-pin'(el) { const id = el.dataset.id!; settings = await writeSettings(kv, { pinned: settings.pinned.includes(id) ? settings.pinned.filter((x) => x !== id) : [...settings.pinned, id] }); void render(); },
  async 's-up'(el) { await moveTarget(el.dataset.id!, -1); },
  async 's-down'(el) { await moveTarget(el.dataset.id!, 1); },
  async 's-clear'() { await browser.runtime.sendMessage({ type: 'ferry:purge', scope: 'history' }); ui.confirmText = ''; toast(L('已清空迁移历史', 'Transfer history cleared')); void render(); },
  async 's-wipe-show'() { ui.inventory = await browser.runtime.sendMessage({ type: 'ferry:inventory' }); ui.confirmAll = ''; void render(); },
  's-wipe-cancel'() { ui.inventory = null; ui.confirmAll = ''; void render(); },
  async 's-wipe'() { await browser.runtime.sendMessage({ type: 'ferry:purge', scope: 'all' }); ui.inventory = null; ui.confirmAll = ''; toast(L('已删除全部 Ferry 本地数据', 'All Ferry data deleted')); void render(); },
  // tools
  'ho-download'() { download('HANDOFF.md', buildAgentHandoff(ui.handoff, lang), 'text/markdown'); },
  async 'ho-copy'() { await copy(buildAgentHandoff(ui.handoff, lang)); },
};

/** Explicit order = pinned (in order) then the rest; moving makes the list explicit by pinning all above. */
async function moveTarget(id: string, dir: number) {
  const order = orderTargets(settings);
  const i = order.indexOf(id);
  const j = i + dir;
  if (j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  const keepPinned = new Set(settings.pinned);
  settings = await writeSettings(kv, { pinned: order.filter((x) => keepPinned.has(x)), recentTargets: order.filter((x) => !keepPinned.has(x)) });
  void render();
}

async function projectBrief(): Promise<string> {
  const p = ui.edit as Project;
  const recs = (await store.records()).filter((r) => r.projectId === p.id);
  const chats = [];
  for (const r of recs.slice(0, 10)) chats.push({ title: r.title, platform: r.platform, conv: await store.load(r.id) });
  return projectContext(p, chats, lang);
}

root.addEventListener('click', (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el || (el as HTMLButtonElement).disabled) return;
  if (el instanceof HTMLInputElement && el.type === 'file') return;
  const fn = acts[el.dataset.act!];
  if (fn) { if (el.tagName !== 'INPUT') ev.preventDefault(); void fn(el, ev); }
});

let typing: ReturnType<typeof setTimeout> | undefined;
root.addEventListener('input', (ev) => {
  const el = ev.target as HTMLInputElement;
  const k = el.dataset.input;
  if (!k) return;
  const v = el.value;
  const later = (fn: () => void, ms = 180) => { clearTimeout(typing); typing = setTimeout(fn, ms); };
  switch (k) {
    case 'q': ui.query = v; later(() => void render()); break;
    case 'vq': ui.vq = v; later(() => void render()); break;
    case 'pq': ui.pq = v; later(() => void render()); break;
    case 'f-tag': ui.filters.tag = v.trim() || undefined; later(() => void render()); break;
    case 'from': ui.spec.from = Number(v); later(() => void render(), 300); break;
    case 'to': ui.spec.to = Number(v); later(() => void render(), 300); break;
    case 'intro': ui.intro = v; break;
    case 'replace': ui.decisions[el.dataset.id!] = { action: 'replace', with: v }; break;
    case 'pf': (ui.edit as Record<string, unknown>)[el.dataset.k!] = v; break;
    case 'mset-name': ui.mset.name = v; break;
    case 'mi-text': ui.mset.items[Number(el.dataset.i)].text = v; later(() => void render(), 500); break;
    case 'mi-label': ui.mset.items[Number(el.dataset.i)].label = v; break;
    case 'ho': (ui.handoff as Record<string, string>)[el.dataset.k!] = v; later(() => void render(), 400); break;
    case 's-confirm': ui.confirmText = v; later(() => void render(), 80); break;
    case 's-confirm-all': ui.confirmAll = v; later(() => void render(), 80); break;
    case 'pre': if (el.tagName === 'TEXTAREA' || el.type === 'text') (ui.pre as Record<string, unknown>)[el.dataset.k!] = v; break;
  }
});

root.addEventListener('change', async (ev) => {
  const el = ev.target as HTMLInputElement;
  const k = el.dataset.input ?? el.dataset.act;
  if (!k) return;
  const v = el.value;
  const checked = el.checked;
  switch (k) {
    case 'f-platform': ui.filters.platform = v || undefined; break;
    case 'f-target': ui.filters.target = v || undefined; break;
    case 'f-project': ui.filters.projectId = v || undefined; break;
    case 'f-from': ui.filters.from = v ? Date.parse(v) : undefined; break;
    case 'f-to': ui.filters.to = v ? Date.parse(v) + 864e5 - 1 : undefined; break;
    case 'f-att': ui.filters.hasAttachments = checked || undefined; break;
    case 'f-star': ui.filters.starred = checked || undefined; break;
    case 'bulk-project': if (v) { for (const id of ui.selected) await store.update(id, { projectId: v }); toast(L('已加入项目', 'Added to project')); } break;
    case 'rec-project': await store.update(el.dataset.id!, { projectId: v || null }); break;
    case 'rec-tags': await store.update(el.dataset.id!, { tags: v.split(/[,，]/).map((x) => x.trim()).filter(Boolean) }); break;
    case 'mode': ui.spec.mode = v; if (v === 'last') ui.spec.lastTurns ??= 10; break;
    case 'lastTurns': ui.spec.lastTurns = Number(v); break;
    case 'roles': ui.spec.roles = v; break;
    case 'atts': ui.spec.attachments = checked; break;
    case 'branches': ui.spec.branches = checked; break;
    case 'compact': ui.spec.compact = v; break;
    case 'scan': ui.scan = checked; break;
    case 'memset': ui.memorySetId = v || null; break;
    case 'preset': {
      const p = (await store.list<Preset>('presets')).find((x) => x.id === v);
      if (p) {
        ui.spec = { mode: p.range.mode, lastTurns: p.range.lastTurns, roles: 'both', attachments: p.attachments, branches: true, compact: p.compact };
        if (p.target !== 'local' && platformById(p.target)) ui.target = p.target;
        ui.memorySetId = p.memorySetId ?? null;
        ui.intro = p.intro ?? '';
      }
      break;
    }
    case 'proj-link': if (v) await store.update(v, { projectId: ui.edit.id }); break;
    case 'mi-cat': ui.mset.items[Number(el.dataset.i)].category = v; break;
    case 'mi-sens': ui.mset.items[Number(el.dataset.i)].sensitive = checked; break;
    case 'pre': {
      const p = ui.pre as Preset; const key = el.dataset.k!;
      if (key === 'range') p.range = v === 'all' ? { mode: 'all' } : { mode: 'last', lastTurns: Number(v) };
      else if (key === 'attachments') p.attachments = checked;
      else if (key === 'compact') p.compact = checked ? 'lite' : 'full';
      else if (key === 'memorySetId') p.memorySetId = v || null;
      else (p as unknown as Record<string, unknown>)[key] = v;
      break;
    }
    case 's-lang': settings = await writeSettings(kv, { lang: v as Settings['lang'] }); setLang(); break;
    case 's-theme': settings = await writeSettings(kv, { theme: v as Settings['theme'] }); break;
    case 's-length': settings = await writeSettings(kv, { lengthCheck: checked }); break;
    case 's-scan': settings = await writeSettings(kv, { scanBeforeTransfer: checked }); break;
    case 's-raw': settings = await writeSettings(kv, { includeRawOnPlace: checked }); break;
    case 's-msgbtn': settings = await writeSettings(kv, { messageButtons: checked }); break;
    case 's-sum-endpoint': settings = await writeSettings(kv, { localSummary: { ...settings.localSummary, endpoint: v.trim(), enabled: false } }); ui.sumOk = undefined; ui.models = undefined; ui.sumMsg = undefined; break;
    case 's-sum-model': settings = await writeSettings(kv, { localSummary: { ...settings.localSummary, model: v.trim() } }); break;
    case 's-sum-enabled': settings = await writeSettings(kv, { localSummary: { ...settings.localSummary, enabled: checked && !!settings.localSummary.model } }); break;
    case 's-words': settings = await writeSettings(kv, { customSensitiveWords: v.split(/[,，]/).map((x) => x.trim()).filter(Boolean) }); break;
    case 's-retention': {
      settings = await writeSettings(kv, { retention: v as RetentionPolicy });
      const result = await browser.runtime.sendMessage({type: 'ferry:retention'}) as {ok: boolean; count: number};
      if (!result.ok) return toast(L('清理未完成，请重试', 'Cleanup failed. Try again.'), true);
      const removed = result.count;
      if (removed) toast(L(`已按新设置清除 ${removed} 条`, `Removed ${removed} under the new setting`));
      break;
    }
    case 'ho-from': if (v) await prefillHandoff(v); break;
    case 'hist-import': case 'mem-import': case 'tool-import': case 'viewer-file': {
      const file = el.files?.[0];
      if (!file) return;
      if (k === 'viewer-file') return openArchive(file);
      try {
        const json = JSON.parse(await file.text());
        if (k === 'hist-import') { const r = await store.importAll(json); toast(L(`导入 ${r.imported} 条，跳过 ${r.skipped} 条`, `Imported ${r.imported}, skipped ${r.skipped}`)); }
        else if (k === 'mem-import') { if (json?.format !== 'ferry-memory' || !Array.isArray(json.sets)) throw new Error('format'); ui.memImport = json.sets; }
        else { const found = await importConversations(json); for (const it of found) await store.saveCapture(it.conv); ui.importResult = L(`导入 ${found.length} 段对话到历史。`, `Imported ${found.length} chats into History.`); }
      } catch {
        toast(L('无法读取这个文件', 'Could not read this file'), true);
      }
      break;
    }
    default: return;
  }
  void render();
});

async function prefillHandoff(id: string) {
  const conv = await store.load(id);
  if (!conv) return;
  const h = ui.handoff as AgentHandoff;
  const lastUser = [...conv.messages].reverse().find((m) => m.role === 'user');
  const lastAi = [...conv.messages].reverse().find((m) => m.role === 'assistant');
  h.project ||= conv.manifest.title ?? '';
  h.goal ||= lastUser?.content.slice(0, 600) ?? '';
  h.done ||= lastAi?.content.slice(0, 1500) ?? '';
  const files = new Set<string>();
  for (const m of conv.messages) for (const f of m.content.match(/[\w./-]+\.(ts|tsx|js|py|go|rs|md|json|css|html|java|kt|swift|yml|yaml)\b/g) ?? []) files.add(f);
  h.files ||= [...files].slice(0, 40).map((f) => `- ${f}`).join('\n');
}

// Drag and drop for the viewer.
root.addEventListener('dragover', (ev) => { if ((ev.target as HTMLElement).closest('[data-drop]')) { ev.preventDefault(); (ev.target as HTMLElement).closest('[data-drop]')!.classList.add('over'); } });
root.addEventListener('dragleave', (ev) => (ev.target as HTMLElement).closest('[data-drop]')?.classList.remove('over'));
root.addEventListener('drop', (ev) => {
  const zone = (ev.target as HTMLElement).closest('[data-drop]');
  if (!zone) return;
  ev.preventDefault();
  const file = ev.dataTransfer?.files?.[0];
  if (file) void openArchive(file);
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === '/' && !(ev.target as HTMLElement).closest('input,textarea,select')) {
    const s = root.querySelector<HTMLInputElement>('input[type="search"]');
    if (s) { ev.preventDefault(); s.focus(); }
  }
});

function setLang() {
  lang = resolvedLang(settings, browser.i18n?.getUILanguage?.());
  L = tx(lang);
}

window.addEventListener('hashchange', () => void render());
browser.storage.onChanged.addListener(async (ch) => {
  if (ch.ferrySettings) { settings = await readSettings(kv); setLang(); if (parseRoute().route !== 'transfer') void render(); }
});

(async () => {
  settings = await readSettings(kv);
  setLang();
  await render();
})();

