// A 1920×1080 stage for the extension demo video: the popup is the real render code (renderPopup + FerryRoute),
// the AI pages around it are clearly labelled simulated pages with sample data. Driven by the virtual clock.
import { renderPopup, POPUP_CSS, type PopupState } from '../../apps/extension/lib/popup-view';
import { ROUTE_CSS, FerryRoute } from '../../apps/extension/lib/ui/route';

const now = Date.parse('2026-12-16T12:00:00+08:00');
const rec = (id: string, platform: string, title: string, n: number, lastTarget?: string, lastOutcome?: 'done' | 'partial', minsAgo = 3) => ({ id: `${platform}:${id}`, platform, conversationId: id, version: 1, title, messageCount: n, attachmentCount: 1, attachmentBytes: 0, approxTokens: n * 180, capturedAt: '', updatedAt: new Date(now - minsAgo * 60_000).toISOString(), lastTarget, lastOutcome });
const recent = [rec('b', 'gemini', 'GitHub 项目改进建议', 46, 'kimi', 'partial', 90), rec('c', 'deepseek', 'SQL 索引优化', 12, undefined, undefined, 60 * 26)];
const cur = rec('a', 'chatgpt', '落地页文案改写', 28);
const S = (over: Partial<PopupState> = {}): PopupState => ({
  lang: 'zh', theme: 'dark', version: '0.3.0 Preview', view: 'home', page: { platform: 'chatgpt', title: '落地页文案改写' }, pageRecord: null, current: cur as never,
  targets: ['claude', 'gemini', 'kimi', 'deepseek', 'doubao', 'yuanbao', 'grok', 'chatgpt'], target: 'claude', pinned: ['claude'], expanded: false, busy: null, job: null, receipt: null, recent: recent as never,
  toast: null, menu: null, error: null, length: null, firstRun: false, shortcut: 'Alt+Shift+F', now, ...over,
});
const att = (key: string, filename: string, state: string, extra = {}) => ({ key, filename, messageId: key.split('/')[0], read: state !== 'undelivered', saved: state !== 'undelivered', state, via: state === 'undelivered' ? 'none' : 'archive', ...extra });
const report = (atts: unknown[]) => ({ version: 1, source: { platform: 'chatgpt', messages: 28, attachments: atts.length, attachmentsRead: atts.length, branches: 1, partial: false }, archive: { messages: 28, attachmentsSaved: atts.length, bytes: 43_008 },
  target: { platform: 'claude', format: 'zip', fileState: 'accepted', promptPlaced: true, messagesPlaced: 28, draftKept: false, tried: [], attachments: atts } });
const ok = report([att('m2/0', 'pricing-2026.pdf', 'accepted'), att('m4/0', 'logo.png', 'accepted')]);
const part = report([att('m2/0', 'pricing-2026.pdf', 'accepted'), att('m9/0', 'results.xlsx', 'undelivered', { reason: 'not-read', sourceReason: '平台已删除这个文件。' })]);

const CSS = `
html,body{margin:0;height:100%;background:#03080F;font-family:Inter,'Noto Sans SC',system-ui,sans-serif;color:#F2F7FA;overflow:hidden}
.desk{position:absolute;inset:-10%;animation:drift 23s linear both;background:radial-gradient(70% 60% at 30% 10%,rgba(66,232,202,.08),transparent 60%),radial-gradient(60% 50% at 90% 100%,rgba(102,199,237,.06),transparent 60%),#03080F}
@keyframes drift{from{transform:translate3d(-2%,-1%,0) scale(1.02)}to{transform:translate3d(2%,1%,0) scale(1.06)}}
.brw{position:absolute;left:90px;top:70px;width:1740px;height:900px;border-radius:16px;background:#0b1118;box-shadow:0 40px 90px -40px #000,0 0 0 1px rgba(163,228,245,.10);overflow:hidden}
.bar{height:46px;display:flex;align-items:center;gap:10px;padding:0 14px;background:#0f1720;border-bottom:1px solid rgba(163,228,245,.08)}
.dots{display:flex;gap:7px}.dots i{width:11px;height:11px;border-radius:50%;background:#2a3542}
.tabs{display:flex;gap:6px;margin-left:12px}.tab{display:flex;align-items:center;gap:8px;height:30px;padding:0 14px;border-radius:9px;font-size:13px;color:#a2b5c6;background:transparent;transition:background .3s,color .3s}.tab img{width:14px;height:14px}.tab.on{background:#18222d;color:#f2f7fa}
.addr{flex:1;margin-left:16px;height:30px;border-radius:9px;background:#18222d;display:flex;align-items:center;padding:0 12px;font-size:13px;color:#a2b5c6;gap:8px}
.sim{font-size:11px;padding:2px 8px;border-radius:99px;background:rgba(251,191,36,.14);color:#FBBF24}
.ext{width:34px;height:34px;border-radius:9px;display:grid;place-items:center;transition:background .2s}.ext.on{background:#22303d}
.page{position:absolute;top:46px;left:0;right:0;bottom:0;padding:40px 260px;transition:opacity .4s}
.page .msg{max-width:720px;margin:0 0 18px;padding:14px 18px;border-radius:16px;font-size:15.5px;line-height:1.6}
.page .u{margin-left:auto;background:#1c2733;border-bottom-right-radius:5px}.page .a{background:transparent;box-shadow:inset 0 0 0 1px rgba(163,228,245,.10)}
.page .file{display:inline-flex;gap:8px;align-items:center;padding:8px 12px;border-radius:10px;background:#16202a;font-size:13px;margin-top:8px}
.cmp{position:absolute;left:260px;right:260px;bottom:36px;border-radius:18px;box-shadow:inset 0 0 0 1px rgba(163,228,245,.16);padding:14px 16px;min-height:60px;background:#0d151d}
.cmp .chip{display:none;gap:8px;align-items:center;padding:7px 11px;border-radius:10px;background:#18222d;font-size:13px;margin-bottom:10px}
.cmp.has .chip{display:inline-flex}
.cmp p{margin:0;color:#a2b5c6;font-size:14px;min-height:20px}
.empty{position:absolute;inset:0;display:grid;place-items:center;color:#5d6e80;font-size:22px}
.popwrap{position:absolute;top:122px;right:120px;width:392px;transform-origin:top right;scale:1.38;border-radius:14px;overflow:hidden;box-shadow:0 30px 70px -20px rgba(0,0,0,.85),0 0 0 1px rgba(163,228,245,.14);opacity:0;transform:translateY(-8px);transition:opacity .25s,transform .25s}
.popwrap.on{opacity:1;transform:none}
.brw .page{padding-right:700px}.cmp{right:700px!important}
.cursor{position:absolute;width:22px;height:22px;left:0;top:0;transition:transform .7s cubic-bezier(.3,.8,.3,1);z-index:50;pointer-events:none}
.cap{position:absolute;left:50%;bottom:28px;transform:translateX(-50%);padding:9px 16px;border-radius:99px;background:rgba(5,12,22,.86);box-shadow:0 0 0 1px rgba(163,228,245,.14);font-size:15px;color:#a2b5c6;white-space:nowrap;z-index:60}
.cap b{color:#42E8CA;font-weight:600}
.click{position:absolute;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;border:2px solid #42E8CA;animation:ck .5s ease-out forwards;z-index:49}
@keyframes ck{from{transform:scale(.3);opacity:.9}to{transform:scale(1.4);opacity:0}}
`;
const icon = (id: string) => `<img src="/platforms/${id}.png" alt="">`;
const sail = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#42E8CA" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3v13M12 4l6 11h-6M11 6l-5 9h5M4 18h16l-2 3H6z"/></svg>`;
const srcPage = `<div class="msg u">帮我把落地页的文案改得更有温度</div><div class="msg a">可以。先说三个方向：讲用户的一天、讲一个具体问题、讲你们为什么做这件事。</div><div class="msg u">第二个。附上定价表和 logo。<br><span class="file">📄 pricing-2026.pdf</span> <span class="file">🖼 logo.png</span></div><div class="msg a">好的，我把定价表里最常被问的三项写进了 FAQ 草稿……</div>`;

(globalThis as any).__demo = () => {
  document.head.insertAdjacentHTML('beforeend', `<style>${POPUP_CSS}${ROUTE_CSS}${CSS}</style>`);
  document.body.innerHTML = `<div class="desk"></div>
  <div class="brw"><div class="bar"><span class="dots"><i></i><i></i><i></i></span>
    <div class="tabs"><span class="tab on" data-t="a">${icon('chatgpt')}落地页文案改写</span><span class="tab" data-t="b" style="display:none">${icon('claude')}新对话</span></div>
    <div class="addr"><span data-addr>chatgpt.com/c/landing-copy</span><span class="sim">模拟页面 · Simulated</span></div><span class="ext" data-ext>${sail}</span></div>
    <div class="page" data-pa>${srcPage}</div>
    <div class="page" data-pb style="opacity:0"><div class="empty" data-empty>Claude · 新对话（模拟）</div><div class="cmp" data-cmp><span class="chip">📦 conversation.aictx.zip</span><p data-prompt></p></div></div>
  </div>
  <div class="popwrap" data-pop></div>
  <svg class="cursor" data-cursor viewBox="0 0 24 24"><path d="M4 2l15 10-7 1.5L8.5 21z" fill="#fff" stroke="#03080F" stroke-width="1.2"/></svg>
  <div class="cap" data-cap>模拟环境：示例页面和示例数据，界面为 Ferry 扩展的真实渲染代码</div>`;
  const $ = (s: string) => document.querySelector(s) as HTMLElement;
  let route: FerryRoute | null = null;
  const pop = (s: PopupState) => {
    route?.destroy(); route = null;
    $('[data-pop]').innerHTML = renderPopup(s);
    if (s.view === 'progress' && s.job) {
      route = new FerryRoute({ icon: `/platforms/${s.job.from}.png`, name: s.job.from }, { icon: `/platforms/${s.job.to}.png`, name: s.job.to });
      $('[data-pop] [data-route]').appendChild(route.el);
      route.setStage(s.job.status as never);
    }
  };
  const move = (x: number, y: number) => { $('[data-cursor]').style.transform = `translate(${x}px,${y}px)`; };
  const click = (x: number, y: number) => { const c = document.createElement('div'); c.className = 'click'; c.style.left = `${x}px`; c.style.top = `${y}px`; document.body.appendChild(c); setTimeout(() => c.remove(), 600); };
  const cap = (h: string) => { $('[data-cap]').innerHTML = h; };
  const at = (sec: number, fn: () => void) => setTimeout(fn, sec * 1000);
  const job = (status: string) => ({ id: 'j', status, from: 'chatgpt', to: 'claude', title: '落地页文案改写' }) as never;
  const prog = (status: string) => { pop(S({ view: 'progress', job: job(status) })); };
  const centre = (sel: string) => { const r = document.querySelector(sel)!.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] as const; };
  const goTo = (sel: string) => { const [x, y] = centre(sel); move(x - 4, y - 2); };
  const tap = (sel: string) => { const [x, y] = centre(sel); click(x, y); };
  move(1500, 760);
  at(0.6, () => goTo('[data-ext]'));
  at(1.4, () => { tap('[data-ext]'); $('[data-ext]').classList.add('on'); pop(S()); $('[data-pop]').classList.add('on'); cap('<b>打开 Ferry</b>：识别当前对话，选目标 AI'); });
  at(2.6, () => goTo('[data-pop] [data-act="target"][data-id="gemini"]'));
  at(3.3, () => { tap('[data-pop] [data-act="target"][data-id="gemini"]'); pop(S({ target: 'gemini' })); });
  at(4.2, () => goTo('[data-pop] [data-act="target"][data-id="claude"]'));
  at(4.9, () => { tap('[data-pop] [data-act="target"][data-id="claude"]'); pop(S()); });
  at(5.6, () => goTo('[data-pop] [data-act="menu"]'));
  at(6.3, () => { tap('[data-pop] [data-act="menu"]'); pop(S({ menu: 'more' as never })); cap('<b>更多操作</b>：保存到本地、放入当前对话、查看存档、分享精简副本、导出'); });
  at(8.4, () => { pop(S()); goTo('[data-pop] [data-act="go"]'); });
  at(9.2, () => { tap('[data-pop] [data-act="go"]'); prog('capturing'); cap('<b>在 Claude 中继续</b>：进度只跟着真实步骤走'); });
  at(10.2, () => route?.setStage('packing'));
  at(11.0, () => { route?.setStage('opening'); ($('[data-t="b"]')).style.display = 'flex'; $('[data-t="a"]').classList.remove('on'); $('[data-t="b"]').classList.add('on'); $('[data-addr]').textContent = 'claude.ai/new'; $('[data-pa]').style.opacity = '0'; $('[data-pb]').style.opacity = '1'; });
  at(12.0, () => { route?.setStage('uploading'); $('[data-cmp]').classList.add('has'); $('[data-empty]').style.opacity = '0'; });
  at(12.6, () => { const p = $('[data-prompt]'); const t = '附件是我和 ChatGPT 的完整对话存档（28 条消息、2 个附件）。请把它当作参考材料，从最后一条消息继续。'; let i = 0; const ty = () => { i += 3; p.textContent = t.slice(0, i); if (i < t.length) setTimeout(ty, 40); }; ty(); });
  at(13.4, () => route?.setStage('verifying'));
  at(14.4, () => route?.setStage('ready'));
  at(15.6, () => { pop(S({ view: 'receipt', receipt: { from: 'chatgpt', to: 'claude', title: '落地页文案改写', report: ok as never, tokens: 5040, fields: [] } })); cap('<b>回执</b>：已放入目标页面，等你检查后自己点发送'); });
  at(19.0, () => { pop(S({ view: 'receipt', receipt: { from: 'chatgpt', to: 'claude', title: '落地页文案改写', report: part as never, tokens: 5040, fields: [] } })); cap('另一种情况：<b>1 个附件没带上</b>，回执写明原因，可下载后手动补上'); });
};
