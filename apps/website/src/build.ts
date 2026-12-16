/**
 * Ferry's website generator. Every page is prerendered HTML (English at /,
 * Chinese at /zh/), readable with JavaScript off; scripts only add motion and
 * the interactive demo. Platform facts come from the extension's own
 * capability list, so the site can never claim more than the code does.
 */
import { mkdirSync, writeFileSync, cpSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLATFORMS, type Platform } from '../../extension/lib/platforms';
import { I } from '../../extension/lib/ui/icons';

type Lang = 'en' | 'zh';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const DIST = join(ROOT, 'dist');
const SITE = process.env.SITE_URL ?? 'https://ferry.space.fast';
const REPO = 'https://github.com/TTNAN/ferry-ai';
const VERSION = JSON.parse(readFileSync(join(ROOT, '../../package.json'), 'utf8')).version as string;
/** release.json is the one place download links come from (npm run release:sync refreshes it from GitHub). */
const REL = JSON.parse(readFileSync(join(ROOT, 'release.json'), 'utf8')) as { stable: { version: string; tag: string; date: string; assets: Record<'chrome' | 'edge' | 'firefox', string> }; preview: { version: string; published: boolean; pr: string } };
/** The latest published stable release (what a visitor can actually download today). */
const RELEASE = { tag: REL.stable.tag, date: REL.stable.date, base: `${REPO}/releases/download/${REL.stable.tag}`, ...REL.stable.assets };
/** The version in development: shown as a preview, never given a download link until it is published. */
const PREVIEW = REL.preview;

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

interface Page { path: string; title: string; desc: string; body: string; nav?: string }

function href(lang: Lang, path: string) {
  const p = path.replace(/^\//, '');
  return lang === 'zh' ? `/zh/${p}` : `/${p}`;
}

function layout(lang: Lang, page: Page): string {
  const T = (zh: string, en: string) => (lang === 'zh' ? zh : en);
  const alt = (l: Lang) => `${SITE}${href(l, page.path)}`;
  const url = alt(lang);
  const navItem = (key: string, path: string, label: string) => `<a href="${href(lang, path)}"${page.nav === key ? ' aria-current="page"' : ''}>${esc(label)}</a>`;
  const navLinks = [
    navItem('features', '#features', T('功能', 'Features')),
    navItem('how', '#demo', T('如何迁移', 'How it works')),
    navItem('platforms', '#platforms', T('支持平台', 'Platforms')),
    navItem('privacy', '#privacy', T('隐私', 'Privacy')),
    navItem('docs', 'docs/', T('文档', 'Docs')),
  ].join('');
  return `<!doctype html>
<html lang="${lang === 'zh' ? 'zh-CN' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.desc)}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="en" href="${alt('en')}">
<link rel="alternate" hreflang="zh-CN" href="${alt('zh')}">
<link rel="alternate" hreflang="x-default" href="${alt('en')}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#F7F9F9" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0B1016" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Ferry">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og-${lang}.png">
<meta property="og:locale" content="${lang === 'zh' ? 'zh_CN' : 'en_US'}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(page.title)}">
<meta name="twitter:description" content="${esc(page.desc)}">
<meta name="twitter:image" content="${SITE}/og-${lang}.png">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="/icon-128.png">
<link rel="preload" href="/assets/inter-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css">
<script src="/early.js"></script>
<script src="/site.js" defer></script>
${page.path === '' ? '<script src="/ocean.js" defer></script><script src="/demo.js" defer></script><script src="/scenes.js" defer></script>' : ''}
</head>
<body${page.path === '' ? ' class="home"' : ''}>
<a class="skip" href="#main">${esc(T('跳到正文', 'Skip to content'))}</a>
<header class="top" data-top>
  <div class="wrap top-in">
    <a class="brand" href="${href(lang, '')}">${I.sail(22)}<b>Ferry</b><span class="zh">渡</span></a>
    <nav class="nav" aria-label="${esc(T('主导航', 'Main'))}">${navLinks}</nav>
    <div class="top-r">
      <a class="ic-link" href="${REPO}" aria-label="GitHub">${I.github(18)}</a>
      <a class="ic-link lang" href="${href(lang === 'zh' ? 'en' : 'zh', page.path)}" hreflang="${lang === 'zh' ? 'en' : 'zh-CN'}" lang="${lang === 'zh' ? 'en' : 'zh-CN'}">${lang === 'zh' ? 'EN' : '中文'}</a>
      <button class="ic-link theme" type="button" data-theme-toggle aria-label="${esc(T('主题：深海', 'Theme: Deep Ocean'))}" data-label-dark="${esc(T('主题：深海（点按切换到清晨）', 'Theme: Deep Ocean (switch to Morning)'))}" data-label-light="${esc(T('主题：清晨（点按切换到跟随系统）', 'Theme: Morning Voyage (switch to system)'))}" data-label-system="${esc(T('主题：跟随系统（点按切换到深海）', 'Theme: system (switch to Deep Ocean)'))}" hidden>${I.moon(17)}</button>
      <a class="btn sm acc dl-top" href="${href(lang, '#download')}">${esc(T('下载扩展', 'Get Ferry'))}</a>
      <details class="menu"><summary aria-label="${esc(T('菜单', 'Menu'))}"><span></span><span></span></summary><nav class="menu-p" aria-label="${esc(T('菜单', 'Menu'))}">${navLinks}<a href="${href(lang, 'install/')}">${esc(T('安装教程', 'Install'))}</a><a href="${href(lang, 'faq/')}">FAQ</a><a href="${REPO}">GitHub</a></nav></details>
    </div>
  </div>
</header>
<main id="main">
${page.body}
</main>
<footer class="foot">
  <div class="wrap foot-in">
    <div class="foot-b">
      <a class="brand" href="${href(lang, '')}">${I.sail(22)}<b>Ferry</b><span class="zh">渡</span></a>
      <p>${esc(T('把 AI 对话带到另一个 AI。本地处理，无 Ferry 服务器，不自动发送。开源，GPL-3.0。', 'Take an AI conversation to another AI. Processed locally, no Ferry servers, you send. Open source, GPL-3.0.'))}</p>
    </div>
    <nav class="foot-l" aria-label="${esc(T('页脚', 'Footer'))}">
      <div><b>${esc(T('产品', 'Product'))}</b><a href="${href(lang, 'install/')}">${esc(T('安装教程', 'Install'))}</a><a href="${href(lang, 'platforms/')}">${esc(T('支持平台', 'Platforms'))}</a><a href="${href(lang, 'changelog/')}">${esc(T('更新日志', 'Changelog'))}</a></div>
      <div><b>${esc(T('帮助', 'Help'))}</b><a href="${href(lang, 'docs/')}">${esc(T('使用文档', 'Docs'))}</a><a href="${href(lang, 'faq/')}">FAQ</a><a href="${REPO}/issues">${esc(T('问题反馈', 'Report an issue'))}</a></div>
      <div><b>${esc(T('开源', 'Open source'))}</b><a href="${REPO}">GitHub</a><a href="${href(lang, 'privacy/')}">${esc(T('隐私政策', 'Privacy'))}</a><a href="${REPO}/blob/main/LICENSE">${esc(T('许可证 GPL-3.0', 'License GPL-3.0'))}</a></div>
    </nav>
  </div>
  <div class="wrap foot-c"><span>© ${new Date().getFullYear()} Ferry contributors</span><a href="${href(lang === 'zh' ? 'en' : 'zh', page.path)}" lang="${lang === 'zh' ? 'en' : 'zh-CN'}">${lang === 'zh' ? 'English' : '简体中文'}</a></div>
</footer>
</body>
</html>`;
}

// ------------------------------------------------------------------ shared bits

const plogo = (id: string, size = 28) => `<span class="pl" style="width:${size}px;height:${size}px"><img src="/platforms/${id}.png" alt="" width="${size - 6}" height="${size - 6}" loading="lazy" decoding="async"></span>`;

const verLabel = (v: string, lang: Lang) => (lang === 'zh' ? { tested: '真实账号已验证', guest: '访客模式验证', untested: '未验证' } : { tested: 'Verified, real account', guest: 'Checked as guest only', untested: 'Not verified' })[v as 'tested'];
const verCls = (v: string) => (v === 'tested' ? 'ok' : v === 'guest' ? 'warn' : 'mute');

function captureLabel(p: Platform, lang: Lang) {
  const zh = lang === 'zh';
  return p.caps.capture === 'api' ? (zh ? '平台自己的网页接口' : "The platform's own web API") : p.caps.capture === 'hybrid' ? (zh ? '网页接口，读不到时退回页面' : 'Web API, page as fallback') : zh ? '读取页面内容' : 'Reads the page';
}

function routeSvg(cls = '') {
  return `<svg class="route-svg ${cls}" viewBox="0 0 320 120" aria-hidden="true"><path class="r-track" d="M46 74 Q160 -18 274 74"/><path class="r-wake" d="M46 74 Q160 -18 274 74" pathLength="1"/><g class="r-boat" transform="translate(160 22)"><path d="M-11 3h22l-4 5h-14z" class="hull"/><path d="M0 2V-17l9 15z" class="sail"/><path d="M-1 1V-13l-7 13z" class="jib"/></g></svg>`;
}

// ------------------------------------------------------------------ home

function demo(lang: Lang) {
  const T = (zh: string, en: string) => (lang === 'zh' ? zh : en);
  const chat = lang === 'zh'
    ? [['u', '帮我把落地页的文案改得更有温度'], ['a', '可以。先说三个方向：讲用户的一天、讲一个具体问题、讲你们为什么做这件事。'], ['u', '第二个。附上定价表和 logo。'], ['a', '好的，我把定价表里最常被问的三项写进了 FAQ 草稿……']]
    : [['u', 'Make our landing page copy feel warmer'], ['a', 'Sure. Three directions: a day in the user\'s life, one concrete problem, or why you built it.'], ['u', 'The second one. Here are the pricing sheet and logo.'], ['a', 'Got it. I worked the three most-asked pricing questions into an FAQ draft…']];
  // Five scenarios, all sample data: the demo never reads the visitor's chats or calls any AI.
  const modes = [
    { id: 'full', label: T('完整迁移', 'Complete'), src: 'chatgpt', dst: 'claude', msgs: 4, earlier: 0, files: [['pricing-2026.pdf', 'ok'], ['logo.png', 'ok']], format: 'zip', placed: ['conversation.aictx.zip'],
      chip: ['ok', T('已放入 · 等你发送', 'Placed · waiting for you')], head: T('已准备好在 {dst} 中继续', 'Ready to continue in {dst}'),
      lines: [T('4 条消息', '4 messages'), T('2 个附件', '2 files'), T('所有选中内容已放入目标页面', 'Everything you picked is on the target page')], note: T('等待你检查并发送。', 'Review it and press send yourself.') },
    { id: 'missing', label: T('一个附件未交付', 'One file missing'), src: 'gemini', dst: 'claude', msgs: 4, earlier: 0, files: [['pricing-2026.pdf', 'ok'], ['report.csv', 'bad']], format: 'zip', placed: ['conversation.aictx.zip'],
      chip: ['warn', T('1 个附件需要手动补充', '1 file needs adding by hand')], head: T('4 条消息已放入 {dst}', '4 messages placed in {dst}'),
      lines: [T('4 条消息', '4 messages'), T('1 个附件已放入', '1 file placed'), T('report.csv 没带上：平台的代码沙盒已删除这个文件', 'report.csv did not make it: the platform\'s code sandbox deleted it')], note: T('引导语里写明了缺少的文件名，目标 AI 不会误以为它存在。', 'The prompt names the missing file, so the target AI does not assume it has it.') },
    { id: 'long', label: T('长对话精简', 'Long chat, compacted'), src: 'chatgpt', dst: 'deepseek', msgs: 128, earlier: 124, files: [['spec-v3.md', 'ok']], format: 'zip', placed: ['conversation.aictx.zip'],
      chip: ['info', T('本地精简 · 约 48k → 12k tokens', 'Compacted locally · ~48k → 12k tokens')], head: T('精简版已放入 {dst}', 'Compacted copy placed in {dst}'),
      lines: [T('最近 40 轮原文保留', 'Last 40 turns kept word for word'), T('更早的 88 条按规则精简（去重、压缩空白，代码原样保留）', 'Older 88 messages compacted by rules (repeats and whitespace trimmed, code untouched)'), T('完整原文仍在本地存档里', 'The full original stays in your local archive')], note: T('精简可能丢失细节；需要时可以改成分段迁移。', 'Compacting can lose detail; you can send it in parts instead.') },
    { id: 'zip', label: T('拒收 ZIP 改用 Markdown', 'ZIP refused → Markdown'), src: 'claude', dst: 'kimi', msgs: 4, earlier: 0, files: [['pricing-2026.pdf', 'ok'], ['logo.png', 'ok']], format: 'md', placed: ['transcript.md', 'pricing-2026.pdf', 'logo.png'],
      chip: ['info', T('格式已转换：ZIP → Markdown', 'Format changed: ZIP → Markdown')], head: T('已准备好在 {dst} 中继续', 'Ready to continue in {dst}'),
      lines: [T('{dst} 不接受 .zip，改为 Markdown 对话记录', '{dst} does not accept .zip, so a Markdown transcript went instead'), T('2 个附件单独放入', '2 files placed alongside'), T('4 条消息', '4 messages')], note: T('回执记录了每一次尝试和原因。', 'The receipt records each attempt and why.') },
    { id: 'text', label: T('纯文本降级', 'Text only'), src: 'deepseek', dst: 'grok', msgs: 4, earlier: 0, files: [['pricing-2026.pdf', 'bad'], ['logo.png', 'bad']], format: 'paste', placed: [],
      chip: ['warn', T('目标页面不能上传：只放入了文字', 'The target cannot take files: text only')], head: T('4 条消息以文字放入 {dst}', '4 messages placed in {dst} as text'),
      lines: [T('对话全文贴进输入框', 'The whole chat is in the message box'), T('2 个附件没有放入', '2 files were not placed'), T('可以在回执里下载缺失的附件，手动补上', 'Download the missing files from the receipt and add them yourself')], note: T('不会把“页面上显示了”说成“AI 已经读懂了”。', '"Shown on the page" is never reported as "the AI has read it".') },
  ];
  const name = (id: string) => PLATFORMS.find((p) => p.id === id)!.name[lang];
  const m0 = modes[0];
  const fileRow = ([n, st]: string[]) => `<div class="file" data-file="${esc(n)}">${I.file(14)}<span>${esc(n)}</span><i class="fs ${st}"></i></div>`;
  const payload = { modes, names: Object.fromEntries(PLATFORMS.map((p) => [p.id, p.name[lang]])), chat, t: {
    read: T('读取 {n} 条消息', 'Read {n} messages'), pack: T('打包 {n} 个附件', 'Pack {n} files'), sail: T('航行到 {dst}', 'Sail to {dst}'), place: T('放入输入框', 'Place in the message box'), check: T('回执', 'Receipt'),
    earlier: T('还有 {n} 条更早的消息', '{n} earlier messages'), prompt: T('附件是我和 {src} 的对话存档（{n} 条消息）。请把它当作参考材料，从最后一条消息继续。', 'The attached file is my chat with {src} ({n} messages). Treat it as reference and continue from its last message.'),
    promptText: T('以下是我和 {src} 的对话记录（{n} 条消息），请从最后一条继续：', 'Here is my chat with {src} ({n} messages). Continue from the last one:'),
    pause: T('暂停', 'Pause'), resume: T('继续', 'Resume'), sent: T('演示环境：没有真的发送任何内容', 'Demo only: nothing was actually sent'),
  } };
  return `<section class="demo scene" id="demo" aria-labelledby="demo-h">
  <div class="wrap">
    <div class="scene-head">
      <p class="kicker">02 · ${esc(T('迁移', 'Transfer'))}</p>
      <h2 id="demo-h">${lang === 'zh' ? '换一个 AI，<br>接着刚才的思路。' : 'One click.<br>A fresh perspective.'}</h2>
      <p class="sub">${esc(T('选一个场景，点“迁移”。这是一段模拟演示：示例对话、示例文件，不读取你的任何数据，也不调用任何 AI。', 'Pick a scenario and press Ferry it. This is a simulation: sample chat, sample files. It reads none of your data and calls no AI.'))}</p>
    </div>
    <div class="modes" role="tablist" aria-label="${esc(T('演示场景', 'Demo scenarios'))}">${modes.map((m, i) => `<button type="button" role="tab" class="mode" data-mode="${m.id}" aria-selected="${i === 0}">${esc(m.label)}</button>`).join('')}</div>
    <div class="stage" data-demo data-mode-cur="full">
      <div class="win src">
        <div class="win-h"><span class="dots"><i></i><i></i><i></i></span><span class="url" data-url-src>${plogo(m0.src, 18)}<span>${esc(PLATFORMS.find((p) => p.id === m0.src)!.newChatUrl.replace('https://', ''))}</span></span></div>
        <div class="win-b" data-src-body>
          ${chat.map(([r, t]) => `<div class="msg ${r}">${esc(t)}</div>`).join('')}
          <div class="files" data-src-files>${m0.files.map(fileRow).join('')}</div>
        </div>
      </div>
      <div class="mid">
        <svg class="d-route" viewBox="0 0 240 120" aria-hidden="true" focusable="false">
          <path class="d-lane" d="M18 92 Q120 6 222 92"/>
          <path class="d-done" pathLength="1" d="M18 92 Q120 6 222 92"/>
          <g class="d-dots">${Array.from({ length: 9 }, () => '<circle r="1.8"/>').join('')}</g>
          <g class="d-boat"><path d="M0 -15 C5 -10 8 -4 8 2 L0 2Z" fill="var(--sail)"/><path d="M-1 -12 C-5 -7 -7 -3 -8 1 L-1 1Z" fill="var(--acc)"/><path d="M-11 3 H11 L8 7 Q0 8 -8 7Z" fill="var(--hull)"/></g>
          <circle class="d-ring" cx="222" cy="92" r="4"/>
        </svg>
        <ol class="d-steps" aria-live="polite">${['read', 'pack', 'sail', 'place', 'check'].map((k) => `<li data-step="${k}"></li>`).join('')}</ol>
        <div class="d-ctl">
          <button class="btn acc" type="button" data-demo-go>${esc(T('迁移', 'Ferry it'))} ${I.arrow(16)}</button>
          <button class="btn ghost sm" type="button" data-demo-pause hidden>${esc(T('暂停', 'Pause'))}</button>
          <button class="btn ghost sm" type="button" data-demo-replay hidden>${I.retry(14)} ${esc(T('重播', 'Replay'))}</button>
        </div>
      </div>
      <div class="win dst">
        <div class="win-h"><span class="dots"><i></i><i></i><i></i></span><span class="url" data-url-dst>${plogo(m0.dst, 18)}<span>${esc(PLATFORMS.find((p) => p.id === m0.dst)!.newChatUrl.replace('https://', ''))}</span></span></div>
        <div class="win-b">
          <div class="empty-chat" data-demo-empty>${esc(T('新对话', 'New chat'))}</div>
          <div class="composer" data-demo-composer>
            <div class="atts" data-demo-atts>${m0.placed.map((n) => `<div class="att">${I.file(14)}<span>${esc(n)}</span></div>`).join('')}</div>
            <p data-demo-prompt>${esc(payload.t.prompt.replace('{src}', name(m0.src)).replace('{n}', '4'))}</p>
            <div class="send"><span>${esc(T('你检查后自己点发送', 'You review and press send'))}</span><button type="button" class="send-b" data-demo-send aria-label="${esc(T('模拟发送（演示）', 'Simulated send (demo)'))}">↑</button></div>
          </div>
        </div>
      </div>
    </div>
    <div class="d-receipt" data-demo-receipt>
      <div class="dr-top"><span class="chip ${m0.chip[0]}" data-r-chip>${esc(m0.chip[1])}</span><b data-r-head>${esc(m0.head.replace('{dst}', name(m0.dst)))}</b></div>
      <ul class="dr-lines" data-r-lines>${m0.lines.map((l) => `<li>${esc(l.replace('{dst}', name(m0.dst)))}</li>`).join('')}</ul>
      <p class="muted" data-r-note>${esc(m0.note)}</p>
    </div>
    <script type="application/json" data-demo-data>${JSON.stringify(payload).replace(/</g, '\\u003c')}</script>
  </div>
</section>`;
}


/** The boat: white main sail, teal jib, deep hull with a waterline highlight. Drawn once; ocean.js floats it. */
function boatSvg(): string {
  return `<svg viewBox="-60 -110 120 130" width="120" height="130" focusable="false">
  <defs>
    <linearGradient id="bs-main" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="var(--sail2)"/><stop offset=".55" stop-color="var(--sail)"/><stop offset="1" stop-color="#ffffff"/></linearGradient>
    <linearGradient id="bs-jib" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#74F4DF"/><stop offset="1" stop-color="#2DD4BF"/></linearGradient>
    <linearGradient id="bs-hull" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1C4A63"/><stop offset="1" stop-color="var(--hull)"/></linearGradient>
    <radialGradient id="bs-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(116,244,223,.35)"/><stop offset="1" stop-color="rgba(116,244,223,0)"/></radialGradient>
  </defs>
  <ellipse cx="0" cy="6" rx="56" ry="9" fill="url(#bs-glow)"/>
  <g class="b-sails">
    <path class="b-main" d="M2 -100 C 26 -70 38 -36 40 -8 L 2 -8 Z" fill="url(#bs-main)"/>
    <path d="M2 -100 C 26 -70 38 -36 40 -8" fill="none" stroke="rgba(255,255,255,.9)" stroke-width="1"/>
    <path class="b-jib" d="M-2 -86 C -18 -60 -30 -34 -34 -10 L -2 -10 Z" fill="url(#bs-jib)" opacity=".95"/>
  </g>
  <rect x="-0.9" y="-104" width="2.4" height="100" rx="1" fill="#E8F3F8"/>
  <path d="M6 -104 l9 3 -9 3z" fill="#42E8CA"/>
  <path d="M-48 -6 H 50 L 40 8 Q 0 12 -38 8 Z" fill="url(#bs-hull)"/>
  <path d="M-46 -5 H 48" stroke="rgba(163,228,245,.55)" stroke-width="1.2"/>
  <path d="M-36 7 Q 0 11 39 7" stroke="rgba(66,232,202,.55)" stroke-width="1"/>
</svg>`;
}

/** What the hero shows without WebGL (or before it starts): a quiet horizon, the lane and the boat. */
function stillSea(): string {
  return `<svg viewBox="0 0 1440 520" preserveAspectRatio="xMidYMax slice" focusable="false">
  <defs><linearGradient id="ss-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--hover)"/><stop offset="1" stop-color="var(--bg)"/></linearGradient></defs>
  <rect y="150" width="1440" height="370" fill="url(#ss-sea)"/>
  <path d="M0 150 H1440" stroke="var(--line2)"/>
  ${Array.from({ length: 9 }, (_, i) => `<path d="M0 ${180 + i * i * 4.4} Q 360 ${172 + i * i * 4.4} 720 ${180 + i * i * 4.4} T 1440 ${180 + i * i * 4.4}" fill="none" stroke="var(--acc)" stroke-opacity="${(0.05 + i * 0.012).toFixed(3)}"/>`).join('')}
  <path d="M380 420 Q 720 250 1060 330" fill="none" stroke="var(--acc)" stroke-width="2" stroke-opacity=".7" stroke-dasharray="2 8"/>
</svg>`;
}


/** What each relay stop shows: the brief, the code, the review. Sample content. */
function relayPane(lang: Lang, i: number): string {
  const T = (zh: string, en: string) => (lang === 'zh' ? zh : en);
  if (i === 0) return `<div class="msg u">${esc(T('我们要做一个本地优先的笔记同步，帮我把需求理清楚。', 'We are building local-first note sync. Help me pin down the requirements.'))}</div><div class="msg a">${esc(T('需求草稿：离线可用；冲突用最后写入 + 手动合并；端到端加密；单文件 ≤ 20 MB。', 'Draft: works offline; last-write-wins plus manual merge for conflicts; end-to-end encrypted; files up to 20 MB.'))}</div>`;
  if (i === 1) return `<div class="msg u">${esc(T('附件是需求讨论，按它写实现方案。', 'The attachment is the requirements chat. Write the implementation plan.'))}</div><pre class="code"><code>export async function sync(local, remote) {\n  const changes = diff(local.log, remote.log);\n  for (const c of changes) {\n    if (c.conflict) queueMerge(c);\n    else await apply(c);\n  }\n}</code></pre>`;
  return `<div class="msg u">${esc(T('附件里是需求和代码，帮我审查。', 'Requirements and code are attached. Please review.'))}</div><ul class="review"><li class="ok">${esc(T('离线写入路径完整', 'Offline write path is complete'))}</li><li class="ok">${esc(T('冲突进入合并队列', 'Conflicts go to the merge queue'))}</li><li class="warn">${esc(T('缺少 20 MB 上限的校验', 'Missing the 20 MB limit check'))}</li></ul>`;
}

/** A small nautical chart: each supported platform is a harbour; picking one opens its details (the list stays the accessible way in). */
function chartMap(lang: Lang): string {
  const pos: Record<string, [number, number]> = { chatgpt: [18, 40], claude: [42, 22], gemini: [66, 36], deepseek: [84, 60], kimi: [58, 70], grok: [30, 74], doubao: [12, 82], yuanbao: [80, 18] };
  return `<div class="chart" aria-label="${esc(lang === 'zh' ? '平台航海图' : 'Platform chart')}" role="group">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      ${Array.from({ length: 9 }, (_, i) => `<path class="c-grid" d="M${i * 12.5} 0 V100"/><path class="c-grid" d="M0 ${i * 12.5} H100"/>`).join('')}
      ${Array.from({ length: 6 }, (_, i) => `<path class="c-iso" d="M0 ${30 + i * 11} C 25 ${22 + i * 11} 45 ${38 + i * 11} 70 ${28 + i * 11} S 100 ${36 + i * 11} 100 ${33 + i * 11}"/>`).join('')}
      ${PLATFORMS.map((p) => PLATFORMS.filter((q) => q.id > p.id).map((q) => `<path class="c-lane" d="M${pos[p.id][0]} ${pos[p.id][1]} L${pos[q.id][0]} ${pos[q.id][1]}"/>`).join('')).join('')}
    </svg>
    ${PLATFORMS.map((p) => `<button type="button" class="c-port" data-port="${p.id}" style="left:${pos[p.id][0]}%;top:${pos[p.id][1]}%" aria-label="${esc(p.name[lang])}">${plogo(p.id, 30)}<span>${esc(p.name[lang])}</span></button>`).join('')}
  </div>`;
}

function home(lang: Lang): Page {
  const T = (zh: string, en: string) => (lang === 'zh' ? zh : en);
  const features = [
    ['sliders', T('选择性迁移', 'Selective transfer'), T('完整对话、最近 N 轮、消息范围或逐条勾选；只发你的消息或只发 AI 回复；包含或排除附件和分支。', 'Whole chat, last N turns, a range or hand-picked messages; only yours or only replies; with or without files and branches.'), 'live'],
    ['clock', T('长对话处理', 'Long chats'), T('统一的长度检查：估算 token、分段迁移、精简模式，短对话从不打断。', 'One length check everywhere: estimated tokens, split into parts, lite mode. Short chats are never interrupted.'), 'live'],
    ['save', T('本地存档', 'Local archive'), T('IndexedDB 存储，相同附件只存一份，九种保留策略，可导入导出。', 'Stored in IndexedDB, identical files kept once, nine retention policies, import and export.'), 'live'],
    ['search', T('历史搜索', 'History search'), T('标题和正文全文搜索，按平台、项目、日期、附件、收藏和标签筛选。', 'Search titles and message text; filter by platform, project, date, files, stars and tags.'), 'live'],
    ['folder', T('项目空间', 'Project spaces'), T('把不同平台的对话归到项目里，一键生成项目上下文带去新的 AI。', 'Group chats from any platform into projects and take a project brief to a new AI.'), 'live'],
    ['shield', T('隐私检查', 'Privacy check'), T('本地扫描 API Key、令牌、私钥、数据库连接等，脱敏只作用于迁移副本。', 'Scans locally for API keys, tokens, private keys, database URLs; redaction applies only to the transfer copy.'), 'live'],
    ['layers', T('迁移预设', 'Presets'), T('把常用的来源、目标、范围、附件规则和记忆组合存成预设。', 'Save your usual source, target, range, file rules and memory set.'), 'live'],
    ['brain', T('记忆组合', 'Memory sets'), T('你自己写的背景信息，选一个组合作为新 AI 的开场上下文。', 'Background you write yourself; pick a set as the new AI\'s opening context.'), 'live'],
    ['terminal', T('编程 Agent 交接', 'Coding agent handoff'), T('为 Claude Code、Codex、Cursor 生成 HANDOFF.md。', 'Writes a HANDOFF.md for Claude Code, Codex or Cursor.'), 'live'],
    ['brain', T('本地智能摘要（预览版）', 'Local summary (preview)'), T('可选：用你电脑上的 Ollama 生成交接摘要，只连本机地址，默认关闭，原文始终保留。', 'Optional: a handoff summary from Ollama on your computer. Local address only, off by default, the original is always kept.'), 'preview'],
  ] as const;
  const workflow = [
    ['chatgpt', 'ChatGPT', T('整理需求和项目背景', 'Shapes the brief and background')],
    ['claude', 'Claude', T('编写实现方案和代码', 'Writes the plan and the code')],
    ['gemini', 'Gemini', T('检查结果并补充分析', 'Reviews and adds analysis')],
  ];
  const receiptRows = [
    ['ok', T('128 条消息', '128 messages'), T('原样保留，按顺序存为 messages/0001.json 起的独立文件。', 'Kept as-is, one file per message from messages/0001.json.')],
    ['ok', T('6 个附件中 5 个已交付', '5 of 6 files delivered'), T('图片、PDF 和代码文件在存档 attachments/ 目录里，目标页面显示了附件。', 'Images, PDFs and code files are inside attachments/; the target page shows the archive attached.')],
    ['ok', T('2 条分支', '2 branches'), T('重新生成和编辑分叉都保存在 branches/ 下，主线之外的思路不会丢。', 'Regenerations and edit forks are kept under branches/, so side paths are not lost.')],
    ['info', T('3 项格式转换', '3 conversions'), T('平台特有的格式（如思考摘要）转换为可读文本，原文保留在原始数据层。', 'Platform-specific formats (like reasoning recaps) became readable text; the original stays in the raw layer.')],
    ['bad', T('1 个附件未能交付', '1 file not delivered'), T('平台已删除这个文件（代码沙盒），Ferry 读不到内容。回执写明原因，引导语也会告诉目标 AI 它的名字。', 'The platform deleted this file (code sandbox), so Ferry could not read it. The receipt says why, and the prompt names it for the target AI.')],
  ];
  const body = `
<section class="hero" id="top" aria-labelledby="hero-h">
  <canvas class="ocean" data-ocean aria-hidden="true"></canvas>
  <div class="ocean-still" aria-hidden="true">${stillSea()}</div>
  <div class="wrap hero-in">
    <p class="eyebrow">${esc(T('开源浏览器扩展 · Chrome · Edge · Firefox', 'Open-source browser extension · Chrome · Edge · Firefox'))}</p>
    <h1 id="hero-h">${lang === 'zh' ? 'AI 可以换，<br><span class="glint">思路</span>不用断。' : 'Switch AI.<br>Keep your <span class="glint">context</span>.'}</h1>
    <p class="lede">${lang === 'zh' ? '带着你的对话、文件和上下文，<br>在不同 AI 之间自由航行。' : 'Take your conversations, files and context across AI platforms.<br>Continue exactly where you left off.'}</p>
    <div class="cta"><a class="btn acc lg" href="#download">${esc(T('免费下载 Ferry', 'Get Ferry for free'))} ${I.arrow(16)}</a><a class="btn lg ghost" href="#demo">${esc(T('观看迁移演示', 'Watch the voyage'))}</a></div>
    <p class="meta">${esc(T('开源 · 本地处理 · 无需注册', 'Open source · Local processing · No account required'))}</p>
  </div>
  <div class="voyage" data-voyage>
    <div class="harbours" role="group" aria-label="${esc(T('选择帆船的下一个目的地', 'Choose where the boat sails next'))}">
      ${PLATFORMS.map((p) => `<button type="button" class="harbour" data-harbour="${p.id}" data-name="${esc(p.name[lang])}" aria-pressed="false"><span class="beacon"></span>${plogo(p.id, 30)}<span class="h-name">${esc(p.name[lang])}</span></button>`).join('')}
    </div>
    <div class="boat" data-boat aria-hidden="true">${boatSvg()}</div>
    <p class="leg" data-leg data-en="Sailing {a} → {b}. Tap a harbour to change course." data-zh="正在从 {a} 驶向 {b} · 点任意港口改变航向" aria-live="polite"></p>
  </div>
</section>
${demo(lang)}
<section class="sec scene" id="workflow" aria-labelledby="wf-h">
  <div class="wrap">
    <div class="scene-head"><p class="kicker">03 · ${esc(T('接力', 'Relay'))}</p>
    <h2 id="wf-h">${lang === 'zh' ? '一个任务，<br>多个 AI 接力完成。' : 'One workflow.<br>Multiple minds.'}</h2>
    <p class="sub">${esc(T('每个 AI 擅长的事不一样。Ferry 让上下文跟着任务往前走，不用每次重新交代。', 'Each AI is good at something different. Ferry moves the context along with the work, so you never re-explain.'))}</p></div>
    <div class="relay" data-relay>
      <svg class="rl-route" viewBox="0 0 900 140" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path class="rl-lane" d="M90 100 C 230 20, 320 20, 450 70 S 690 130, 810 50"/>
        <path class="rl-done" pathLength="1" d="M90 100 C 230 20, 320 20, 450 70 S 690 130, 810 50"/>
      </svg>
      <div class="rl-stops" role="tablist" aria-label="${esc(T('接力步骤', 'Relay steps'))}">${workflow.map(([id, nm, what], i) => `<button type="button" role="tab" class="rl-stop" data-stop="${i}" aria-selected="${i === 0}">${plogo(id, 40)}<b>${esc(nm)}</b><span>${esc(what)}</span></button>`).join('')}</div>
      <div class="rl-win" aria-live="polite">${workflow.map(([id, nm], i) => `<div class="rl-pane${i === 0 ? ' on' : ''}" data-pane="${i}">
        <div class="win-h"><span class="dots"><i></i><i></i><i></i></span><span class="url">${plogo(id, 18)}<span>${esc(nm)}</span></span>${i > 0 ? `<span class="chip ok">${esc(T(`已带上第 ${i} 步的上下文`, `Context from step ${i} attached`))}</span>` : ''}</div>
        <div class="win-b">${relayPane(lang, i)}</div></div>`).join('')}</div>
    </div>
  </div>
</section>
<section class="sec alt scene" id="features" aria-labelledby="rc-h">
  <div class="wrap two">
    <div>
      <p class="kicker">04 · ${esc(T('回执', 'Receipt'))}</p>
      <h2 id="rc-h">${(lang === 'zh' ? '每一次迁移，<br>都有迹可查。' : 'Know exactly what<br>made it across.')}</h2>
      <p class="sub">${esc(T('回执分三段写清楚：从来源读到了什么、本地存下了什么、目标页面收到了什么。没送到的附件，会一个个写明原因。', 'The receipt has three parts: what was read from the source, what was saved locally, what reached the target. Every file that did not arrive is named, with the reason.'))}</p>
      <p class="note">${esc(T('示例回执：数字为演示数据。', 'Sample receipt: the numbers are illustrative.'))}</p>
    </div>
    <div class="receipt" data-gather>
      <div class="r-dots" aria-hidden="true">${[8, 6, 2, 3, 1].map((n, r) => Array.from({ length: n }, (_, k) => `<i class="${r === 4 ? 'bad' : r === 1 && k === 5 ? 'bad' : ''}" style="--r:${r};--k:${k};--x:${((k * 37 + r * 53) % 100) - 50};--y:${((k * 61 + r * 29) % 100) - 120}"></i>`).join('')).join('')}</div>
      <div class="r-head"><span>${plogo('gemini', 22)}<span class="arrow">${I.arrow(14)}</span>${plogo('claude', 22)}</span><span class="chip warn">${esc(T('部分内容未交付', 'Some items did not make it'))}</span></div>
      ${receiptRows.map(([cls, title, why], i) => `<details class="r-row"${i === 4 ? ' open' : ''}><summary><span class="dot ${cls}"></span>${esc(title)}</summary><p>${esc(why)}</p></details>`).join('')}
    </div>
  </div>
</section>
<section class="sec scene" id="privacy" aria-labelledby="pv-h">
  <div class="wrap pv-grid">
    <div><p class="kicker">05 · ${esc(T('隐私', 'Privacy'))}</p>
    <h2 id="pv-h">${lang === 'zh' ? '你的对话，<br>由你掌控。' : 'Your conversations<br>belong to you.'}</h2>
    <p class="sub">${esc(T('读取、整理和打包都发生在你的浏览器里。只有你点“继续”，内容才会离开这个边界，去往你选的 AI。', 'Reading, packing and saving all happen inside your browser. Only when you press Continue does anything cross that line, and only to the AI you chose.'))}</p></div>
    <figure class="boundary" aria-hidden="true">
      <svg viewBox="0 0 420 300" focusable="false">
        <defs><radialGradient id="bd-g" cx=".5" cy=".55" r=".5"><stop offset="0" stop-color="var(--acc)" stop-opacity=".12"/><stop offset="1" stop-color="var(--acc)" stop-opacity="0"/></radialGradient></defs>
        <ellipse cx="190" cy="170" rx="150" ry="104" fill="url(#bd-g)"/>
        <ellipse class="bd-ring" cx="190" cy="170" rx="150" ry="104"/>
        <ellipse class="bd-ring2" cx="190" cy="170" rx="118" ry="80"/>
        ${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${70 + i * 8} ${190 + i * 9} Q 190 ${180 + i * 9} ${310 - i * 8} ${190 + i * 9}" class="bd-wave"/>`).join('')}
        <path class="bd-exit" d="M300 160 Q 350 120 392 96"/>
        <circle cx="398" cy="92" r="5" class="bd-port"/>
        <g transform="translate(190 168)"><path d="M0 -40 C 10 -28 15 -14 16 0 L0 0Z" fill="var(--sail)"/><path d="M-2 -32 C -9 -20 -13 -9 -15 -1 L-2 -1Z" fill="var(--acc)"/><path d="M-22 2 H22 L17 9 Q0 11 -16 9Z" fill="var(--hull)"/></g>
      </svg>
      <figcaption><span class="bd-l1">${esc(T('你的浏览器', 'Your browser'))}</span><span class="bd-l2">${esc(T('你选的 AI · 只在你点继续后', 'The AI you chose · only after you continue'))}</span></figcaption>
    </figure>
  </div>
  <div class="wrap">
    <ol class="flow">${[
      [T('浏览器本地读取', 'Read in your browser'), T('用你已登录的页面读取，不经过任何 Ferry 服务器。', 'Read through the page you are signed in to, never through a Ferry server.')],
      [T('本地整理与打包', 'Packed locally'), T('存档在这台电脑上生成，存在浏览器的本地数据库里。', 'The archive is built on this computer and kept in the browser\'s local database.')],
      [T('你选择目标', 'You pick the target'), T('只有你点继续时，内容才会交给你选的 AI 网站。', 'Only when you continue does it go to the AI site you chose.')],
      [T('目标页面接收', 'The target receives it'), T('注意：目标网站可能在附件放入时立即上传，即使你还没发送。', 'Note: the target site may upload a file the moment it is attached, before you send.')],
      [T('你自己点发送', 'You press send'), T('Ferry 从不替你点发送。', 'Ferry never presses send for you.')],
    ].map(([t, d], i) => `<li><span class="n">${i + 1}</span><b>${esc(t)}</b><p>${esc(d)}</p></li>`).join('')}</ol>
    <ul class="facts">${[T('无需注册', 'No sign-up'), T('没有 Ferry 云端数据库', 'No Ferry cloud database'), T('没有遥测和统计', 'No telemetry or analytics'), T('不自动发送', 'Never auto-sends'), T('开源可审查', 'Open source, auditable'), T('目标平台由你选择', 'You choose the target')].map((f) => `<li>${I.check(15)}${esc(f)}</li>`).join('')}</ul>
  </div>
</section>
<section class="sec alt scene" id="platforms" aria-labelledby="pf-h">
  <div class="wrap">
    <p class="kicker">06 · ${esc(T('航海图', 'Chart'))}</p>
    <h2 id="pf-h">${esc(T('8 个港口，任意互通。', 'Eight harbours, any to any.'))}</h2>
    <p class="sub">${esc(T('8 个平台任意两两互带。下面每一项都来自扩展代码里的同一份能力声明；没有做过真实账号测试的，就标“未验证”。', 'Any of 8 platforms to any other. Each fact below comes from the same capability list the extension uses; anything without a real-account check says "Not verified".'))}</p>
    <div class="chart-wrap">${chartMap(lang)}${platformMatrix(lang)}</div>
    <p class="more"><a href="${href(lang, 'platforms/')}">${esc(T('查看完整能力表', 'See the full capability table'))} ${I.chevron(12)}</a></p>
  </div>
</section>
<section class="sec" aria-labelledby="ft-h">
  <div class="wrap">
    <h2 id="ft-h">${esc(T('不只是迁移', 'More than a move'))}</h2>
    <ul class="feat">${features.map(([icon, t, d, st]) => `<li>${(I as Record<string, (s?: number) => string>)[icon](20)}<b>${esc(t)}${st === 'planned' ? ` <span class="chip mute">${esc(T('计划中', 'Planned'))}</span>` : ''}</b><p>${esc(d)}</p></li>`).join('')}</ul>
  </div>
</section>
<section class="sec end scene" id="download" aria-labelledby="dl-h">
  <div class="wrap">
    <p class="kicker">07 · ${esc(T('抵达', 'Arrival'))}</p>
    <h2 id="dl-h">${(lang === 'zh' ? '带上你的思考，<br>去任何你想去的地方。' : 'Take your context<br>wherever you go.')}</h2>
    <p class="sub">${esc(T(`稳定版 ${RELEASE.tag}（${RELEASE.date} 发布）。还没上架商店，下载后按安装教程加载即可（约 1 分钟）。本页介绍的部分功能属于开发中的 ${PREVIEW.version} 预览版，尚未发布，暂无下载。`, `Stable ${RELEASE.tag} (released ${RELEASE.date}). Not in the stores yet: download, then load it as the install guide shows (about a minute). Some features on this page belong to the ${PREVIEW.version} preview, which is not released yet and has no download.`))}</p>
    <div class="dl" data-downloads>
      ${[['chrome', 'Chrome', RELEASE.chrome], ['edge', 'Edge', RELEASE.edge], ['firefox', 'Firefox', RELEASE.firefox]].map(([id, name, file]) => `<a class="dl-c" data-browser="${id}" href="${RELEASE.base}/${file}"><b>${esc(name)}</b><span>${esc(file)}</span><span class="dl-go">${I.save(16)} ${esc(T('下载', 'Download'))}</span><span class="rec">${esc(T('推荐你的浏览器', 'For your browser'))}</span></a>`).join('')}
    </div>
    <div class="mobile-dl" data-mobile-dl>
      <p><b>${esc(T('Ferry 是桌面浏览器扩展', 'Ferry is a desktop browser extension'))}</b><br>${esc(T('手机浏览器装不了。把链接发到电脑上，在 Chrome、Edge 或 Firefox 里安装。', 'Phone browsers cannot install it. Send the link to your computer and install it in Chrome, Edge or Firefox.'))}</p>
      <div class="m-acts">
        <button type="button" class="btn sm" data-share data-share-url="${SITE}${href(lang, 'install/')}" data-share-title="Ferry" hidden>${esc(T('发送到电脑', 'Send to my computer'))}</button>
        <button type="button" class="btn sm ghost" data-copy="${SITE}${href(lang, 'install/')}">${esc(T('复制安装页地址', 'Copy install link'))}</button>
        <button type="button" class="btn sm ghost" data-copy="${REPO}">${esc(T('复制 GitHub 地址', 'Copy GitHub link'))}</button>
        <a class="btn sm ghost" href="${href(lang, 'install/')}">${esc(T('查看桌面安装教程', 'Desktop install guide'))}</a>
      </div>
    </div>
    <p class="dl-l"><a href="${href(lang, 'install/')}">${esc(T('安装教程', 'Install guide'))}</a> · <a href="${REPO}/releases">${esc(T('全部 GitHub Releases', 'All GitHub releases'))}</a></p>
  </div>
</section>`;
  return { path: '', title: T('Ferry 渡 · AI 可以换，思路不用断', 'Ferry · Switch AI. Keep your context.'), desc: T('把正在进行的 AI 对话带到另一个 AI：保留消息、附件和上下文。本地处理，无 Ferry 服务器，不自动发送。开源浏览器扩展。', 'Take an AI conversation to another AI with its messages, files and context. Processed locally, no Ferry servers, you send. Open-source browser extension.'), body, nav: 'home' };
}

function platformMatrix(lang: Lang, full = false) {
  const T = (zh: string, en: string) => (lang === 'zh' ? zh : en);
  const yes = (b: boolean | string) => (b === 'one' ? T('仅一条可见分支', 'One visible branch') : b ? T('支持', 'Yes') : T('不支持', 'No'));
  return `<div class="pm">${PLATFORMS.map((p, i) => `<details class="pm-i" id="pm-${p.id}" data-pm="${p.id}"${i === 0 && !full ? ' open' : full ? ' open' : ''}>
    <summary>${plogo(p.id, 32)}<b>${esc(p.name[lang])}</b><span class="chip ${verCls(p.caps.verification.capture)}">${esc(verLabel(p.caps.verification.capture, lang))}</span></summary>
    <dl>
      <div><dt>${esc(T('读取方式', 'How it reads'))}</dt><dd>${esc(captureLabel(p, lang))}</dd></div>
      <div><dt>${esc(T('迁移方式', 'How it delivers'))}</dt><dd>${esc(T('存档附件 → Markdown → TXT → 文本，按页面能力自动选择', 'Archive file → Markdown → TXT → text, chosen from what the page accepts'))}</dd></div>
      <div><dt>${esc(T('附件', 'Files'))}</dt><dd>${esc(yes(p.caps.attachments))}</dd></div>
      <div><dt>${esc(T('分支', 'Branches'))}</dt><dd>${esc(yes(p.caps.branches))}</dd></div>
      <div><dt>${esc(T('工具调用', 'Tool calls'))}</dt><dd>${esc(yes(p.caps.toolCalls))}</dd></div>
      <div><dt>${esc(T('真实账号验证', 'Real-account check'))}</dt><dd>${esc(T('读取', 'Read'))}: ${esc(verLabel(p.caps.verification.capture, lang))} · ${esc(T('放入', 'Place'))}: ${esc(verLabel(p.caps.verification.deliver, lang))}</dd></div>
      <div><dt>${esc(T('最近验证', 'Last checked'))}</dt><dd>${esc(p.caps.lastVerifiedAt ?? T('未验证', 'Not verified'))}</dd></div>
      <div><dt>${esc(T('自动化测试', 'Automated tests'))}</dt><dd>${esc(p.caps.automated.map((a) => (a === 'fixtures' ? T('录制数据单元测试', 'Recorded-data unit tests') : T('模拟页面端到端', 'Simulated-page end-to-end'))).join(' · '))}</dd></div>
      <div class="wide"><dt>${esc(T('已知限制', 'Known limits'))}</dt><dd>${esc(p.caps.limits[lang])}</dd></div>
    </dl></details>`).join('')}</div>`;
}

// ------------------------------------------------------------------ other pages

function article(lang: Lang, path: string, nav: string, title: string, desc: string, html: string): Page {
  return { path, title: `${title} · Ferry`, desc, nav, body: `<article class="doc wrap"><h1>${esc(title)}</h1>${html}</article>` };
}

function install(lang: Lang): Page {
  const zh = lang === 'zh';
  return article(lang, 'install/', 'docs', zh ? '安装教程' : 'Install Ferry', zh ? '在 Chrome、Edge、Firefox 上安装 Ferry。' : 'Install Ferry on Chrome, Edge or Firefox.', zh ? `
<p class="lede">Ferry 还没有上架商店。从 GitHub Releases 下载对应浏览器的 zip，约 1 分钟装好。</p>
<h2>Chrome / Edge</h2><ol><li>下载 <a href="${RELEASE.base}/${RELEASE.chrome}">${RELEASE.chrome}</a>（Edge 用 <a href="${RELEASE.base}/${RELEASE.edge}">${RELEASE.edge}</a>），解压。</li><li>打开 <code>chrome://extensions</code>（Edge：<code>edge://extensions</code>），打开“开发者模式”。</li><li>点“加载已解压的扩展程序”，选择解压出的文件夹。工具栏出现帆船图标即完成。</li></ol>
<h2>Firefox</h2><ol><li>下载 <a href="${RELEASE.base}/${RELEASE.firefox}">${RELEASE.firefox}</a>。</li><li>打开 <code>about:debugging#/runtime/this-firefox</code>，点“临时载入附加组件”，选择 zip 里的 <code>manifest.json</code>。</li><li>临时附加组件在重启 Firefox 后需要重新载入。</li></ol>
<h2>装好之后</h2><p>打开任一支持的 AI 对话页，点帆船图标，选目标，点“在 X 中继续”。快捷键 <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd>。</p>` : `
<p class="lede">Ferry is not in the stores yet. Download the zip for your browser from GitHub Releases; it takes about a minute.</p>
<h2>Chrome / Edge</h2><ol><li>Download <a href="${RELEASE.base}/${RELEASE.chrome}">${RELEASE.chrome}</a> (Edge: <a href="${RELEASE.base}/${RELEASE.edge}">${RELEASE.edge}</a>) and unzip it.</li><li>Open <code>chrome://extensions</code> (Edge: <code>edge://extensions</code>) and turn on Developer mode.</li><li>Click "Load unpacked" and pick the unzipped folder. The sailboat appears in the toolbar.</li></ol>
<h2>Firefox</h2><ol><li>Download <a href="${RELEASE.base}/${RELEASE.firefox}">${RELEASE.firefox}</a>.</li><li>Open <code>about:debugging#/runtime/this-firefox</code>, click "Load Temporary Add-on" and pick <code>manifest.json</code> inside the zip.</li><li>Temporary add-ons need loading again after Firefox restarts.</li></ol>
<h2>Then</h2><p>Open a chat on any supported AI, click the sailboat, pick a target, press "Continue in …". Shortcut <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd>.</p>`);
}

function docs(lang: Lang): Page {
  const zh = lang === 'zh';
  const s = (h: string, b: string) => `<h2>${esc(h)}</h2>${b}`;
  return article(lang, 'docs/', 'docs', zh ? '使用文档' : 'Docs', zh ? 'Ferry 的使用方法：迁移、回执、历史、项目、记忆、隐私检查。' : 'How to use Ferry: transfers, receipts, history, projects, memory, privacy check.', zh ? [
    s('一键迁移', '<p>在 AI 对话页点帆船图标，弹窗会显示当前对话。选目标 AI，点“在 X 中继续”。Ferry 读取完整对话，打开目标网站的新对话，放入存档附件和一段引导语。你检查后自己点发送。</p><p>也可以用快捷键 <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd>（迁移到最近用过的目标），或在页面上右键“Ferry 渡：把这段对话渡到…”。</p>'),
    s('看懂回执', '<p>回执分三段：<b>来源读取</b>（读到多少消息、多少附件有内容）、<b>本地存档</b>（存下了什么、多大）、<b>目标交付</b>（放入了多少消息、用了哪种方式）。附件状态：<b>目标页已显示</b>（页面显示了附件且没有报错）、<b>待确认</b>（已交给页面，但没看到结果）、<b>被拒收</b>、<b>未交付</b>（例如只能粘贴文本时）、<b>已排除</b>。这些都不代表目标 AI 已经读懂了附件。</p>'),
    s('目标网站不收文件时', '<p>Ferry 依次尝试：完整存档 zip → Markdown 文件 → TXT 文件 → 直接把全文放进输入框。网站拒收（常见于未登录）时直接改用文本，不会反复上传。输入框里原有的草稿会保留在上方。</p>'),
    s('长对话', '<p>对话较长时，Ferry 会先停下让你选择：完整迁移、只迁移最近几轮、分段迁移、精简模式，或下载完整存档。token 数是估算值；Ferry 不知道你在目标平台的套餐，所以不会假装知道上限。</p>'),
    s('选择内容和隐私检查', '<p>弹窗里的“选择内容”打开完整页面：按轮数或范围挑选消息、只要你的消息或只要 AI 回复、包含或排除附件和分支、精简模式。可以开启本地隐私检查，逐项选择脱敏、保留或替换；只影响这次迁移的副本，原存档不变。检测基于规则，可能误报或漏报。</p>'),
    s('历史、项目和记忆', '<p>“全部历史”里可以全文搜索、筛选、收藏、打标签、批量删除和导出。项目空间把不同平台的对话放在一起，并能生成项目上下文带去新的 AI。记忆组合是你自己写的背景信息，迁移时可以选一个作为开场上下文；标记为敏感的条目不会被附加。</p>'),
    s('存档阅读器和导出', '<p>可以导出完整存档、精简存档（不含平台原始响应）、Markdown、JSON、TXT、HTML（用浏览器打印成 PDF）。存档阅读器能打开 .aictx 文件查看消息、附件、分支和元数据；存档里的脚本和 HTML 不会执行。</p>'),
    s('导入与编程交接', '<p>可以导入 ChatGPT、Claude 官方数据导出里的 conversations.json、Open WebUI 的聊天导出，或任何带 messages 数组的 JSON。浏览器扩展读不到桌面应用，所以 Cherry Studio、Chatbox 等请先用它们的导出功能。为 Claude Code、Codex、Cursor 可以生成 HANDOFF.md 交接文件。</p>'),
  ].join('') : [
    s('One-click transfer', '<p>On an AI chat page, click the sailboat. The popup shows the chat. Pick a target and press "Continue in …". Ferry reads the whole chat, opens a new chat on the target, and places the archive file plus a short prompt. You review and press send.</p><p>Or press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> (goes to your most recent target), or right-click the page: "Ferry: take this chat to…".</p>'),
    s('Reading the receipt', '<p>Three parts: <b>read from source</b> (messages, files with content), <b>saved locally</b> (what was archived, how big), <b>delivered to target</b> (messages placed and how). File states: <b>shown on page</b> (attached, no error), <b>pending</b> (handed over, no result seen), <b>rejected</b>, <b>not delivered</b> (e.g. text-only delivery), <b>left out</b>. None of these means the target AI has read the file.</p>'),
    s('When the target refuses files', '<p>Ferry tries the full zip archive, then a Markdown file, then a TXT file, then the whole transcript as text. If the site refuses files (often when signed out) it goes straight to text and never keeps re-uploading. A draft already in the box is kept above Ferry\'s text.</p>'),
    s('Long chats', '<p>For long chats Ferry stops first and lets you choose: everything, the last few turns, split into parts, lite mode, or download the archive. Token counts are estimates; Ferry does not know your plan on the target, so it never pretends to know the limit.</p>'),
    s('Choosing content and the privacy check', '<p>"Choose content" in the popup opens a full page: pick turns or a range, only your messages or only replies, with or without files and branches, lite mode. Turn on the local privacy check and decide per item: redact, keep or replace. It changes only this transfer\'s copy. Rule-based detection can miss things or flag harmless ones.</p>'),
    s('History, projects and memory', '<p>All history: full-text search, filters, stars, tags, bulk delete and export. Projects group chats from any platform and write a project brief you can take to a new AI. Memory sets are background you write; pick one as opening context. Items marked sensitive are never attached.</p>'),
    s('Viewer and export', '<p>Export the full archive, a lite archive (no raw platform responses), Markdown, JSON, TXT or HTML (print it to PDF). The archive viewer opens .aictx files to read messages, files, branches and metadata; scripts and HTML inside an archive never run.</p>'),
    s('Import and coding handoff', '<p>Import conversations.json from ChatGPT or Claude account exports, Open WebUI chat exports, or any JSON with a messages array. A browser extension cannot read desktop apps, so for Cherry Studio or Chatbox use their export first. For Claude Code, Codex or Cursor, Ferry writes a HANDOFF.md.</p>'),
  ].join(''));
}

function privacy(lang: Lang): Page {
  const zh = lang === 'zh';
  return article(lang, 'privacy/', 'privacy', zh ? '隐私政策' : 'Privacy', zh ? 'Ferry 如何处理你的数据：本地处理，无 Ferry 服务器，不自动发送。' : 'How Ferry handles your data: processed locally, no Ferry servers, you send.', zh ? `
<p class="lede">本地处理 · 无 Ferry 服务器 · 不自动发送。</p>
<h2>Ferry 做什么</h2><ul><li>在你打开的 AI 页面里，用你的登录状态读取对话。</li><li>在你的电脑上生成存档，保存在浏览器的本地数据库（IndexedDB）。偏好设置保存在浏览器扩展存储里。</li><li>只有你点“继续”时，才把存档或文本放进你选的 AI 网站的输入框。</li></ul>
<h2>Ferry 不做什么</h2><ul><li>没有 Ferry 服务器、账号或云端数据库。</li><li>没有遥测、统计、广告或第三方追踪。</li><li>从不替你点发送。</li><li>默认不调用任何外部模型。</li></ul>
<h2>你需要知道的</h2><ul><li><b>目标网站的行为：</b>附件放进目标 AI 网站后，网站可能立即上传它，即使你还没点发送。那是目标网站的行为，受它自己的隐私政策约束。</li><li><b>原始数据层：</b>完整存档里的 raw/source.json 保存平台原始响应，可能包含界面上没显示的字段。放入目标时默认不带这一层；分享存档请用精简版。</li><li><b>文件读取：</b>为了带上 Gemini 等平台托管在其他域名上的文件，扩展申请了 googleusercontent.com 等少数域名的权限，只用于下载你这段对话里的文件。</li></ul>
<h2>删除数据</h2><p>在“设置”里可以选择历史保存策略（包括不保存）、删除单条记录或一键清空。卸载扩展会删除它的全部本地数据。</p>
<h2>本网站</h2><p>这个网站是静态页面，不使用 Cookie、统计或第三方脚本，字体托管在本站。</p>` : `
<p class="lede">Processed locally. No Ferry servers. You control sending.</p>
<h2>What Ferry does</h2><ul><li>Reads the chat in the AI page you have open, with your existing sign-in.</li><li>Builds the archive on your computer and keeps it in the browser's local database (IndexedDB). Preferences live in extension storage.</li><li>Only when you press Continue does it place the archive or text into the AI site you chose.</li></ul>
<h2>What Ferry does not do</h2><ul><li>No Ferry servers, accounts or cloud database.</li><li>No telemetry, analytics, ads or third-party trackers.</li><li>Never presses send for you.</li><li>Calls no external model by default.</li></ul>
<h2>Worth knowing</h2><ul><li><b>The target site:</b> once a file is attached on the target AI site, that site may upload it right away, before you press send. That is the target site's behaviour, under its own privacy policy.</li><li><b>Raw layer:</b> the full archive keeps the platform's raw responses (raw/source.json), which may contain fields the chat never showed. It is left out when placing into a target; use the lite archive to share.</li><li><b>File access:</b> to carry files that Gemini and others host on other domains, the extension asks for a few host permissions (such as googleusercontent.com), used only to download files from your chat.</li></ul>
<h2>Deleting data</h2><p>In Settings choose how long history is kept (including not at all), delete single records or clear everything. Uninstalling removes all of the extension's local data.</p>
<h2>This website</h2><p>A static site: no cookies, analytics or third-party scripts; fonts are self-hosted.</p>`);
}

function platformsPage(lang: Lang): Page {
  const zh = lang === 'zh';
  return article(lang, 'platforms/', 'platforms', zh ? '支持平台' : 'Supported platforms', zh ? 'Ferry 支持的 8 个 AI 平台及其读取方式、附件、分支、已知限制和验证状态。' : 'The 8 AI platforms Ferry supports, how each is read, files, branches, known limits and verification status.',
    `<p class="lede">${esc(zh ? '“访客模式验证”只说明未登录时在真实网站上跑通过；“未验证”表示还没有在真实账号上测试，只有录制数据或模拟页面的自动化测试。' : '"Checked as guest only" means it worked on the real site while signed out; "Not verified" means only recorded-data or simulated-page tests exist so far.')}</p>${platformMatrix(lang, true)}`);
}

function faq(lang: Lang): Page {
  const zh = lang === 'zh';
  const qa = zh ? [
    ['目标 AI 会把迁移过去的内容当成它自己的记忆吗？', '不会。没有任何网页 AI 允许第三方导入真实的聊天轮次。Ferry 交给目标的是一份完整、可核对的对话存档和一段引导语，模型把它当参考资料读。'],
    ['Ferry 会把我的对话上传到哪里？', '不会上传到 Ferry——Ferry 没有服务器。内容只会在你点继续时进入你选的 AI 网站；该网站可能在附件放入时就上传它。'],
    ['为什么有的附件显示“未交付”？', '常见原因：目标只能接收文本（文件无法随文本交付）、目标上传控件不接受这种文件类型、网站拒收（如未登录），或 Ferry 从一开始就没读到这个文件。回执会写明是哪一种。'],
    ['“目标页已显示”是不是代表 AI 读懂了？', '不是。它只说明目标页面显示了附件、没有报错。AI 是否读懂要看它的回复。'],
    ['对话很长怎么办？', 'Ferry 会先提醒，并给出只迁移最近几轮、分段迁移、精简模式或下载完整存档等选择。'],
    ['支持手机浏览器吗？', '目前只支持桌面版 Chrome、Edge 和 Firefox。'],
    ['平台改版后不能用了怎么办？', '到 GitHub 提 issue，附上回执里的诊断信息（已脱敏）。适配器开源，社区可以很快修复。'],
  ] : [
    ['Will the target AI treat the transfer as its own memory?', 'No. No web AI lets a third party import real chat turns. Ferry gives the target a complete, checkable archive and a short prompt; the model reads it as reference.'],
    ['Where does Ferry upload my chats?', 'Not to Ferry — there are no Ferry servers. Content goes to the AI site you chose only when you continue, and that site may upload a file as soon as it is attached.'],
    ['Why does a file say "not delivered"?', 'Usually: the target took text only (files cannot travel as text), its upload does not accept that file type, the site refused files (e.g. signed out), or Ferry never got the file. The receipt says which.'],
    ['Does "shown on page" mean the AI read it?', 'No. It only means the target page shows the file without an error. Whether the AI read it shows in its reply.'],
    ['What about very long chats?', 'Ferry warns first and offers the last few turns, split parts, lite mode, or a full archive download.'],
    ['Does it work on mobile browsers?', 'Not yet: desktop Chrome, Edge and Firefox only.'],
    ['A site changed and Ferry broke. Now what?', 'Open a GitHub issue with the (redacted) diagnostic line from the receipt. Adapters are open source, so fixes can land quickly.'],
  ];
  return article(lang, 'faq/', 'docs', zh ? '常见问题' : 'FAQ', zh ? '关于 Ferry 的常见问题。' : 'Frequently asked questions about Ferry.', `<div class="faq">${qa.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>`);
}

function changelog(lang: Lang): Page {
  const zh = lang === 'zh';
  const path = join(ROOT, '../../CHANGELOG.md');
  const md = existsSync(path) ? readFileSync(path, 'utf8') : '';
  // Tiny Markdown subset: headings and bullet lists (the changelog uses nothing else).
  const out: string[] = [];
  let inList = false;
  const inline = (x: string) => esc(x).replace(/`([^`]+)`/g, '<code>$1</code>');
  for (const l of md.split('\n')) {
    const li = l.startsWith('- ');
    if (inList && !li) { out.push('</ul>'); inList = false; }
    if (li) { if (!inList) { out.push('<ul>'); inList = true; } out.push(`<li>${inline(l.slice(2))}</li>`); }
    else if (l.startsWith('### ')) out.push(`<h3>${inline(l.slice(4))}</h3>`);
    else if (l.startsWith('## ')) out.push(`<h2>${inline(l.slice(3))}</h2>`);
    else if (l.startsWith('# ')) continue;
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  if (inList) out.push('</ul>');
  const html = out.join('\n');
  return article(lang, 'changelog/', 'changelog', zh ? '更新日志' : 'Changelog', zh ? 'Ferry 每个版本的变化。' : 'What changed in each Ferry version.', `<p class="lede">${esc(zh ? '更新日志以英文维护，与仓库中的 CHANGELOG.md 一致。' : 'Kept in sync with CHANGELOG.md in the repository.')}</p>${html}`);
}

function notFound(lang: Lang): Page {
  const zh = lang === 'zh';
  return { path: '404.html', nav: '', title: zh ? '找不到页面 · Ferry' : 'Page not found · Ferry', desc: zh ? '找不到这个页面。' : 'This page does not exist.', body: `<section class="nf wrap">${routeSvg('nf-svg')}<h1>${zh ? '这条航线到不了。' : 'This route goes nowhere.'}</h1><p class="lede">${zh ? '页面不存在或已经移动。' : 'The page does not exist or has moved.'}</p><a class="btn acc" href="${href(lang, '')}">${zh ? '回到首页' : 'Back home'}</a></section>` };
}

// ------------------------------------------------------------------ write

function write(path: string, content: string) {
  const file = join(DIST, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function build() {
  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });
  cpSync(join(ROOT, 'public'), DIST, { recursive: true });
  const urls: string[] = [];
  for (const lang of ['en', 'zh'] as Lang[]) {
    for (const make of [home, install, docs, privacy, platformsPage, faq, changelog, notFound]) {
      const page = make(lang);
      const out = page.path.endsWith('.html') ? (lang === 'zh' ? `zh/${page.path}` : page.path) : `${href(lang, page.path).replace(/^\//, '')}index.html`;
      write(out, layout(lang, page));
      if (!page.path.endsWith('.html')) urls.push(`${SITE}${href(lang, page.path)}`);
    }
  }
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`);
  write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
  write('favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2.5v15" stroke="#101820" stroke-width="1.6" stroke-linecap="round"/><path d="M13 3.5 20 16h-7z" fill="#0F9F91"/><path d="M11 6 5.5 16H11z" fill="#2563EB"/><path d="M3.5 18.5h17l-2.6 3H6.1z" fill="#101820"/><style>@media(prefers-color-scheme:dark){path:first-child,path:last-child{fill:#F4F7FA;stroke:#F4F7FA}path:nth-child(2){fill:#2DD4BF}path:nth-child(3){fill:#60A5FA}}</style></svg>`);
  console.log(`built ${urls.length} pages + 404s into ${DIST}`);
}

build();
