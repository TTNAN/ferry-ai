/**
 * Ferry's website generator, built on the design first previewed at ferry-preview.space.fast:
 * near-black page, Instrument Serif / Noto Serif SC headlines, one teal accent, the real popup in the hero.
 *
 * Every page is prerendered HTML (English at /, Chinese at /zh/) and works with JavaScript off;
 * scripts are small and optional (theme, download buttons, hero demo). Download links come only from
 * release.json (npm run release:sync), so the site never offers a version that is not published.
 */
import { mkdirSync, writeFileSync, cpSync, rmSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLATFORMS } from '../../extension/lib/platforms';

type Lang = 'en' | 'zh';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const DIST = join(ROOT, 'dist');
const SITE = process.env.SITE_URL ?? 'https://ferry.lovie.me';
const REPO = 'https://github.com/TTNAN/ferry-ai';
const REL = JSON.parse(readFileSync(join(ROOT, 'release.json'), 'utf8')) as {
  stable: { version: string; tag: string; date: string; assets: Record<'chrome' | 'edge' | 'firefox', string> };
  preview: { version: string; published: boolean; pr: string };
};
const DL = (b: 'chrome' | 'edge' | 'firefox') => `${REPO}/releases/download/${REL.stable.tag}/${REL.stable.assets[b]}`;
const CSS = readFileSync(join(ROOT, 'src/site.css'), 'utf8');

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const ICON = {
  chrome: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="M12 8.5h8.5M9 14l-4.3 7.4M15 14l4.3-7.4" stroke-width="1.6"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
  sun: '<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  replay: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  send: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
};

interface Page { path: string; title: string; desc: string; body: string }
// Chinese is the default language at /, English lives at /en/. Old /zh/ links redirect to /.
const href = (lang: Lang, path: string) => (lang === 'en' ? `/en/${path}` : `/${path}`);

function layout(lang: Lang, page: Page): string {
  const T = (zh: string, en: string) => (lang === 'zh' ? zh : en);
  const other: Lang = lang === 'zh' ? 'en' : 'zh';
  const home = href(lang, '');
  return `<!doctype html>
<html lang="${lang === 'zh' ? 'zh-CN' : 'en'}" data-theme="light">
<head>
<script>try{var t=localStorage.getItem("ferry-site-theme");if(t==="dark")document.documentElement.dataset.theme="dark"}catch(e){}document.documentElement.classList.add("js")</script>
${lang === 'zh' && page.path === '' ? '<script>if(location.hash==="#en")location.replace("/en/")</script>\n' : ''}<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.desc)}">
<link rel="canonical" href="${SITE}${href(lang, page.path)}">
<link rel="alternate" hreflang="en" href="${SITE}${href('en', page.path)}">
<link rel="alternate" hreflang="zh-CN" href="${SITE}${href('zh', page.path)}">
<link rel="alternate" hreflang="x-default" href="${SITE}${href('zh', page.path)}">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png">
<link rel="apple-touch-icon" href="/icon-180.png">
<meta name="theme-color" content="#edf3f5">
<meta name="color-scheme" content="light dark">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Ferry 渡">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.desc)}">
<meta property="og:url" content="${SITE}${href(lang, page.path)}">
<meta property="og:image" content="${SITE}/og-${lang}.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="/img/home-light-${lang}.webp" as="image" fetchpriority="high">
<link rel="preload" href="/fonts/${lang === 'zh' ? 'serif-sc' : 'is-r'}.woff2" as="font" type="font/woff2" crossorigin>
<style>${CSS}</style>
</head>
<body>
<a class="skip" href="#main">${T('跳到正文', 'Skip to content')}</a>
<nav aria-label="${T('主导航', 'Main')}"><div class="wrap">
  <a class="brand" href="${home}"><img src="/img/logo.png" alt="" width="30" height="30">Ferry <span class="du">渡</span></a>
  <div class="links"><a href="${home}#how">${T('怎么用', 'How it works')}</a><a href="${home}#platforms">${T('支持平台', 'Platforms')}</a><a href="${home}#privacy">${T('隐私', 'Privacy')}</a><a href="${href(lang, 'install/')}">${T('安装', 'Install')}</a></div>
  <div class="right"><button class="theme" type="button" data-theme-toggle aria-label="${T('切换浅色/深色', 'Toggle light/dark')}" title="${T('切换浅色/深色', 'Light / dark')}">${ICON.sun}${ICON.moon}</button><a class="lang" href="${href(other, page.path)}" hreflang="${other === 'zh' ? 'zh-CN' : 'en'}" lang="${other === 'zh' ? 'zh-CN' : 'en'}">${other === 'zh' ? '中文' : 'English'}</a><a class="btn ghost sm gh" href="${REPO}">GitHub</a><a class="btn solid sm" data-dl href="${DL('chrome')}"><span class="lg">${T('下载 Chrome 版', 'Download for Chrome')}</span><span class="sh">${T('下载', 'Download')}</span></a></div>
</div></nav>
<main id="main">
${page.body}
</main>${page.path === '' && page.body.includes('data-demo') ? '\n<script src="/demo.js" defer></script>' : ''}
<footer><div class="wrap"><span>${T('Ferry 渡 · 与各 AI 平台无关联 · © 2026', 'Ferry 渡 · not affiliated with any AI platform · © 2026')}</span><span class="f"><a href="${REPO}">GitHub</a><a href="${href(lang, 'install/')}">${T('安装说明', 'Install guide')}</a><a href="${REPO}/blob/main/docs/store/PRIVACY_POLICY.md">${T('隐私说明', 'Privacy policy')}</a><a href="${REPO}/issues">${T('反馈', 'Feedback')}</a></span></div></footer>
<script>(function(){var D=${JSON.stringify({ chrome: DL('chrome'), edge: DL('edge'), firefox: DL('firefox') })},N={chrome:'Chrome',edge:'Edge',firefox:'Firefox'},L=${JSON.stringify(lang)},I=${JSON.stringify({ chrome: ICON.chrome, other: ICON.down, share: ICON.share })},u=navigator.userAgent,
b=u.indexOf('Edg/')>-1?'edge':u.indexOf('Firefox/')>-1?'firefox':'chrome',m=/Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(u)||(navigator.maxTouchPoints>1&&/Macintosh/.test(u)),
alt=['chrome','edge','firefox'].filter(function(x){return x!==b}),de=document.documentElement,url=location.origin+${JSON.stringify(href(lang, 'install/'))};
var T=function(z,e){return L==='zh'?z:e};de.classList.add(m?'mobile':'desk-'+b);
document.querySelectorAll('[data-dl]').forEach(function(a){var lg=a.querySelector('.lg'),sv=a.querySelector('svg');
 if(!m){a.href=D[b];if(lg)lg.textContent=T('下载 '+N[b]+' 版','Download for '+N[b]);if(sv)sv.outerHTML=b==='chrome'?I.chrome:I.other;return}
 var share=!!navigator.share;if(lg)lg.textContent=share?T('发送到电脑','Send to my computer'):T('复制下载链接','Copy download link');if(sv)sv.outerHTML=I.share;a.href=url;
 a.addEventListener('click',function(e){e.preventDefault();if(share){navigator.share({title:'Ferry 渡',text:T('在电脑上打开，安装 Ferry 浏览器插件','Open on a computer to install the Ferry extension'),url:url}).catch(function(){});return}
  (navigator.clipboard?navigator.clipboard.writeText(url):Promise.reject()).then(function(){if(lg)lg.textContent=T('已复制，去电脑上打开','Copied. Open it on a computer')},function(){prompt(T('复制这个链接，在电脑上打开：','Copy this link and open it on a computer:'),url)})})});
document.querySelectorAll('[data-alt]').forEach(function(a){var x=alt[+a.dataset.alt];a.href=D[x];a.textContent=N[x]})})()</script>
<script>document.querySelector('[data-theme-toggle]').addEventListener('click',function(){var d=document.documentElement,n=d.dataset.theme==='dark'?'light':'dark';d.dataset.theme=n;try{localStorage.setItem('ferry-site-theme',n)}catch(e){}})</script>
</body>
</html>
`;
}

function home(lang: Lang): Page {
  const T = (zh: string, en: string) => (lang === 'zh' ? zh : en);
  const name = (id: string) => PLATFORMS.find((x) => x.id === id)!.name[lang];
  const plats = PLATFORMS.map((p) => `<li class="plat"><img src="/img/p/${p.id}.png" alt="" width="46" height="46" loading="lazy">${esc(name(p.id))}</li>`).join('');
  const steps = [
    ['01', T('带走', 'Take'), T('在支持的对话页打开 Ferry，它已经认出你在哪段对话。', 'On any supported chat, open Ferry. It already knows which chat you are in.')],
    ['02', T('核对', 'Check'), T('回执逐项告诉你：哪些原样保留，哪些转换了，哪些没带上，为什么。', 'A receipt shows what was kept, what was converted and what did not make it, and why.')],
    ['03', T('继续', 'Continue'), T('选一个 AI，Ferry 打开它并放好存档和交接说明，你自己按发送。', 'Pick an AI. Ferry opens it and places the archive and a short handoff. You press send.')],
  ].map(([n, h, p]) => `<li class="step"><div class="n">${n}</div><div><h3>${h}</h3><p>${p}</p></div></li>`).join('');
  const next = [
    [T('只带走需要的', 'Take only what you need'), T('按轮数、范围或逐条挑选消息；迁移前可在本地扫描密钥、令牌、邮箱和手机号。', 'Pick turns, a range or single messages, and scan locally for keys, tokens, emails and phone numbers first.')],
    [T('从某一条开始', 'Start from any message'), T('消息旁的帆船按钮：从这一条起带走，或只带这一条。', 'The sail next to a message takes the chat from that point, or just that message.')],
    [T('历史与项目', 'History and projects'), T('迁移过的对话存在本机，可搜索；把不同平台的对话归进一个项目。', 'Transferred chats stay on this computer, searchable, and can be grouped into projects across platforms.')],
    [T('本地摘要', 'Local summary'), T('可选：用你电脑上的 Ollama 写交接摘要，Ferry 只连本机地址。', 'Optional: write a handoff summary with Ollama on your own computer. Ferry only talks to the local address.')],
  ].map(([h, p]) => `<li class="nx"><h3>${h}</h3><p>${p}</p></li>`).join('');
  const body = `<header class="hero">
  <div class="wrap">
    <p class="kicker">Ferry <b>渡</b> · ${T('开源浏览器插件', 'open-source browser extension')}</p>
    <h1 class="serif">${T('把这段对话<br><em>渡</em>到另一个 AI', 'Take this chat<br>to <em>another AI.</em>')}</h1>
    <p class="lede">${T('Ferry 把你正在聊的这段对话，连同消息、附件和分支一起打包，放进另一个 AI 的输入框。点一下，你自己按发送。', 'Ferry packs up the conversation you are in, messages, files and branches, and lays it in another AI’s composer. One click. You press send.')}</p>
    <div class="ctas"><a class="btn solid" data-dl href="${DL('chrome')}">${ICON.chrome}<span class="lg">${T('下载 Chrome 版', 'Download for Chrome')}</span></a><a class="btn ghost" href="#how">${T('看看怎么用', 'See how it works')}${ICON.arrow}</a></div>
    <p class="meta"><span class="desk">${T(`也支持 <a data-alt="0" href="${DL('edge')}">Edge</a> 和 <a data-alt="1" href="${DL('firefox')}">Firefox</a> · 免费 · 任意对话里按 <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>F</kbd>`, `Also for <a data-alt="0" href="${DL('edge')}">Edge</a> and <a data-alt="1" href="${DL('firefox')}">Firefox</a> · free · <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>F</kbd> from any chat`)}</span><span class="mob">${T('Ferry 是电脑浏览器插件，请在电脑上的 Chrome、Edge 或 Firefox 里安装。', 'Ferry is a desktop browser extension. Install it in Chrome, Edge or Firefox on a computer.')}</span></p>
  </div>
  <div class="stage" data-demo>
    <div class="glow"></div>
    <div class="win l">
      <div class="bar"><img src="/img/p/chatgpt.png" alt="" width="20" height="20"><span class="host">chatgpt.com</span><span class="srcs" role="group" aria-label="${T('选择来源', 'Pick a source')}">${(['chatgpt', 'gemini', 'deepseek', 'kimi'] as const).map((k) => `<button type="button" data-src="${k}" aria-pressed="${k === 'chatgpt'}" title="${name(k)}" aria-label="${name(k)}"><img src="/img/p/${k}.png" alt="" width="18" height="18"></button>`).join('')}</span></div>
      <div class="body" aria-hidden="true"><div class="b u">${T('帮我把英伟达 Q3 财报整理成表格。', 'Break down NVIDIA’s Q3 earnings into a table.')}</div><div class="b">${T('数据中心收入是主角，同比大幅增长，毛利率维持在七成以上……', 'Data-center revenue was the story: up sharply year on year, with margins holding in the mid-70s…')}</div><div class="b u">${T('再和上个季度的指引对比一下。', 'Now compare guidance with last quarter.')}</div><div class="b s" style="width:70%"></div><div class="b s" style="width:50%"></div></div>
    </div>
    <div class="win r" aria-hidden="true"><span class="sendtip">${T('你自己按发送', 'You press send')}</span>
      <div class="bar"><img src="/img/p/claude.png" alt="" width="20" height="20">claude.ai</div>
      <div class="body"><div class="b s" style="width:55%"></div><div class="b s" style="width:38%;align-self:flex-end"></div></div>
      <div class="compose"><span class="ph">${T('回复 Claude…', 'Reply to Claude…')}</span><span class="chip"><i></i><span class="f">nvidia-q3.aictx.zip · ${T('28 条消息', '28 messages')}</span></span><div class="t">${T('这是从 ChatGPT 带来的对话，存档已附上，请接着……', 'Continuing a conversation from ChatGPT. The archive is attached…')}</div><div class="send">${ICON.send}</div></div>
    </div>
    <svg class="river" viewBox="0 0 1180 620" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stop-color="#3ad6b8" stop-opacity="0"/><stop offset=".25" stop-color="#3ad6b8" stop-opacity=".7"/><stop offset=".75" stop-color="#3ad6b8" stop-opacity=".7"/><stop offset="1" stop-color="#3ad6b8" stop-opacity="0"/></linearGradient></defs>
      <path d="M300 520 C 470 600, 710 600, 880 520" stroke="url(#rg)" stroke-width="1.5" fill="none" stroke-dasharray="2 7" stroke-linecap="round"/>
    </svg>
    <span class="tag tl" aria-hidden="true">${T('从', 'FROM')} · CHATGPT</span>
    <span class="tag tr" aria-hidden="true">${T('到', 'TO')} · CLAUDE</span>
    ${['light', 'dark'].map((th) => `<img class="popup th-${th}" ${th === 'light' ? 'fetchpriority="high"' : 'loading="lazy"'} src="/img/home-${th}-${lang}.webp" width="360" height="691" alt="${T('Ferry 弹窗：当前对话、目标平台和“带到 Claude”按钮', 'The Ferry popup: the current chat, target platforms and the Take it to Claude button')}">`).join('')}
    <div class="demo-ctl"><span class="hint">${T("左边换来源，点弹窗里的按钮试试", "Switch the source on the left, then press the button")}</span><span class="hint-m">${T("点弹窗里的按钮试试", "Press the button to try it")}</span><button type="button" class="replay" data-replay>${ICON.replay}${T('重新播放', 'Play again')}</button></div>
  </div>
</header>

<section id="how"><div class="wrap split">
  <div>
    <p class="eyebrow">${T('怎么用', 'How it works')}</p>
    <h2 class="serif">${T('三步，<br><em>不用复制粘贴。</em>', 'Three moves.<br><em>No copy-paste.</em>')}</h2>
    <p class="sub">${T('全部在你的浏览器里完成，用的是你自己的登录。', 'Everything runs in your browser, under your own login.')}</p>
    <ol class="steps">${steps}</ol>
  </div>
  ${['light', 'dark'].map((th) => `<img class="shot th-${th}" src="/img/receipt-${th}-${lang}.webp" width="360" height="559" loading="lazy" alt="${T('迁移回执：100% 已放入 Claude，逐项列出消息和附件', 'Transfer receipt: 100% placed in Claude, messages and files listed item by item')}">`).join('')}
</div></section>

<section><div class="wrap">
  <p class="eyebrow">${T('前后对比', 'Before and after')}</p>
  <h2 class="serif">${T('别再从头<br><em>解释一遍。</em>', 'Stop re-explaining<br><em>yourself.</em>')}</h2>
  <div class="ba"><div class="no"><h3>${T('复制、粘贴、碰运气', 'Copy, paste, hope')}</h3><ul>${[T('手动拖选一长串对话', 'Select a long thread by hand'), T('格式乱掉，分支消失', 'Formatting breaks, branches vanish'), T('附件丢在半路', 'Attachments left behind'), T('不知道新 AI 到底收到了什么', 'No idea what the new AI got')].map((x) => `<li>${x}</li>`).join('')}</ul></div><div class="yes"><h3>${T('带走、核对、继续', 'Take, check, continue')}</h3><ul>${[T('一键打包整段对话', 'One click packs the whole conversation'), T('消息和分支保持结构', 'Messages and branches stay structured'), T('附件随存档一起带过去', 'Attachments travel inside the archive'), T('回执写清楚每一项送到没有', 'A receipt says what arrived, item by item')].map((x) => `<li>${x}</li>`).join('')}</ul></div></div>
</div></section>

<section id="platforms"><div class="wrap">
  <p class="eyebrow">${T('支持平台', 'Platforms')}</p>
  <h2 class="serif">${T('八个 AI 之间，<br><em>任意互渡。</em>', 'Any of eight AIs,<br><em>to any other.</em>')}</h2>
  <ul class="plats">${plats}</ul>
  <p class="note">${T(`网站会改版。每个平台的读取方式和实测状态写在 <a href="${REPO}#支持平台">GitHub</a> 上。`, `Sites change. Each adapter’s capture method and real-account status is listed on <a href="${REPO}/blob/main/README_EN.md#supported-platforms">GitHub</a>.`)}</p>
</div></section>

<section id="next"><div class="wrap">
  <p class="eyebrow">${T('还能做什么', 'What else')}</p>
  <h2 class="serif">${T('不止带走，<br><em>还能挑着带。</em>', 'More than a move.<br><em>Choose what goes.</em>')}</h2>
  <p class="sub">${T(`代码在 <a href="${REPO}">GitHub</a> 上，下载按钮会自动更新到最新正式版。`, `All of it is on <a href="${REPO}">GitHub</a>; the download buttons always point to the latest release.`)}</p>
  <ul class="nxs">${next}</ul>
</div></section>

<section id="privacy"><div class="wrap">
  <p class="eyebrow">${T('隐私', 'Privacy')}</p>
  <h2 class="serif">${T('只在本地。<br><em>限制也写明白。</em>', 'Local only.<br><em>Limits stated plainly.</em>')}</h2>
  <ul class="promises"><li class="promise"><h3>${T('没有服务器。', 'No servers.')}</h3><p>${T('没有 Ferry 服务器，不收集数据，不做统计。它只和你打开的 AI 网站打交道。', 'No Ferry server, no telemetry, no analytics. It only deals with the AI sites you open.')}</p></li><li class="promise"><h3>${T('不用注册。', 'No accounts.')}</h3><p>${T('Ferry 用你已经登录的账号读页面。', 'Ferry reads the page with the login you already have.')}</p></li><li class="promise"><h3>${T('你自己按发送。', 'You press send.')}</h3><p>${T('Ferry 从不替你提交，最后一下永远是你点。', 'Ferry never submits for you. The last click is always yours.')}</p></li></ul>
  <ul class="limits"><li><b>${T('是参考，不是记忆。', 'Reference, not memory.')}</b>${T('新 AI 把存档当背景材料读。', 'The new AI reads the archive as background.')}</li><li><b>${T('目标网站可能先上传。', 'The target may upload first.')}</b>${T('附件放进输入框后，有的网站在你按发送前就会上传。', 'Some sites upload a file as soon as it is placed, before you press send.')}</li><li><b>${T('网站改版时', 'Adapters can break')}</b>${T('适配器可能失效。', ' when a site updates.')}</li></ul>
</div></section>

<section class="end"><div class="wrap">
  <h2 class="serif">${T('你的对话，<br><em>值得被带走。</em>', 'Your conversation<br><em>deserves to travel.</em>')}</h2>
  <div class="ctas"><a class="btn solid" data-dl href="${DL('chrome')}">${ICON.chrome}<span class="lg">${T('下载 Chrome 版', 'Download for Chrome')}</span></a><a class="btn ghost" data-alt="0" href="${DL('edge')}">Edge</a><a class="btn ghost" data-alt="1" href="${DL('firefox')}">Firefox</a></div>
  <p class="meta">${T(`免费 · GPL-3.0 开源 · <a href="${href(lang, 'install/')}">安装说明</a>`, `Free · open source under GPL-3.0 · <a href="${href(lang, 'install/')}">Install guide</a>`)}</p>
</div></section>`;
  return { path: '', title: T('Ferry 渡 · 把这段对话渡到另一个 AI', 'Ferry — Take this chat to another AI'), desc: T('开源浏览器插件：把 AI 对话连同消息、附件和分支带到另一个 AI，本地处理，你自己按发送。', 'Open-source browser extension that takes an AI conversation, with its messages, files and branches, to another AI. Local only; you press send.'), body };
}

function install(lang: Lang): Page {
  const T = (zh: string, en: string) => (lang === 'zh' ? zh : en);
  const card = (b: 'chrome' | 'edge' | 'firefox', title: string, steps: string[]) =>
    `<li class="inst"><h3>${title}</h3><ol>${steps.map((s) => `<li>${s}</li>`).join('')}</ol><a class="btn solid sm" href="${DL(b)}">${ICON.down}${T('下载', 'Download')} ${title}</a></li>`;
  const body = `<section class="page"><div class="wrap">
  <p class="eyebrow">${T('安装', 'Install')}</p>
  <h2 class="serif">${T('一分钟，<br><em>装好就能渡。</em>', 'One minute,<br><em>then you are ready.</em>')}</h2>
  <p class="sub">${T('下载对应浏览器的 zip，按下面几步加载。', 'Download the zip for your browser and load it in a few steps.')}</p>
  <ul class="insts">
    ${card('chrome', 'Chrome', [T('下载并解压 zip。', 'Download and unzip.'), T('打开 <code>chrome://extensions</code>，打开右上角“开发者模式”。', 'Open <code>chrome://extensions</code> and turn on Developer mode.'), T('点“加载已解压的扩展程序”，选择解压出的文件夹。', 'Click “Load unpacked” and choose the unzipped folder.')])}
    ${card('edge', 'Edge', [T('下载并解压 zip。', 'Download and unzip.'), T('打开 <code>edge://extensions</code>，打开“开发人员模式”。', 'Open <code>edge://extensions</code> and turn on Developer mode.'), T('点“加载解压缩的扩展”，选择解压出的文件夹。', 'Click “Load unpacked” and choose the unzipped folder.')])}
    ${card('firefox', 'Firefox', [T('下载并解压 zip。', 'Download and unzip.'), T('打开 <code>about:debugging#/runtime/this-firefox</code>。', 'Open <code>about:debugging#/runtime/this-firefox</code>.'), T('点“临时载入附加组件”，选择 <code>manifest.json</code>。重启 Firefox 后需要重新载入。', 'Click “Load Temporary Add-on” and pick <code>manifest.json</code>. Reload it after restarting Firefox.')])}
  </ul>
  <p class="note">${T(`装好后，已经打开的 AI 页面需要刷新一次。遇到问题请到 <a href="${REPO}/issues">GitHub</a> 反馈。`, `After installing, refresh any AI tab that was already open. Problems? Tell us on <a href="${REPO}/issues">GitHub</a>.`)}</p>
</div></section>`;
  return { path: 'install/', title: T('安装 Ferry 渡', 'Install Ferry'), desc: T('在 Chrome、Edge 或 Firefox 里加载 Ferry。', 'Load Ferry in Chrome, Edge or Firefox.'), body };
}

function notFound(): string {
  const body = `<section class="page end"><div class="wrap"><h2 class="serif">404 · <em>${'这页渡丢了。'}</em></h2><p class="sub c">This page drifted away.</p><div class="ctas"><a class="btn solid" href="/">回到首页</a><a class="btn ghost" href="/en/">English</a></div></div></section>`;
  return layout('en', { path: '', title: 'Ferry · 404', desc: 'Page not found.', body }).replace('<link rel="canonical"', '<meta name="robots" content="noindex">\n<link rel="canonical"');
}

function write(file: string, content: string) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

rmSync(DIST, { recursive: true, force: true });
cpSync(join(ROOT, 'public'), DIST, { recursive: true });
for (const lang of ['en', 'zh'] as Lang[]) {
  for (const page of [home(lang), install(lang)]) write(join(DIST, lang === 'en' ? 'en' : '', page.path, 'index.html'), layout(lang, page));
}
write(join(DIST, '404.html'), notFound());
// Old Chinese URLs (/zh/, /zh/install/) now live at the root.
for (const p of ['', 'install/']) write(join(DIST, 'zh', p, 'index.html'), `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><link rel="canonical" href="${SITE}/${p}"><meta http-equiv="refresh" content="0;url=/${p}"><script>location.replace('/${p}'+location.hash)</script><a href="/${p}">Ferry 渡</a>`);
write(join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
write(join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['', 'install/'].flatMap((p) => [`/${p}`, `/en/${p}`]).map((u) => `<url><loc>${SITE}${u}</loc></url>`).join('')}</urlset>\n`);
console.log('website: 4 pages + 404 ->', DIST);
