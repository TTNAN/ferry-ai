"""Compose README images (banner, flow, popup) from the popup shots and the real overlay.
Run after shoot.py: python3 tools/screenshots/compose.py"""
import asyncio, os, threading, http.server, functools, json
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(ROOT, '..', '..'))
IMG = os.path.join(REPO, 'docs', 'images')

T = {
  'zh': {
    'h1': '把这段对话<br>带去另一个 AI', 'sub': '8 个 AI 任意互带 · 一键渡过去 · 逐项回执 · 纯本地',
    'chips': ['无服务器', '无账号', '无追踪', '绝不替你点发送'],
    'f1': '一键带走', 'f1d': '自动识别当前对话，点一下目标 AI，带走并打开。也可以用快捷键或右键菜单。',
    'f2': '逐项核对', 'f2d': '消息、附件、分支逐项回执：保留了什么、转换了什么、来源本来没有什么，一目了然。',
    'f3': '放进输入框', 'f3d': '新对话里自动放好存档和引导语，页面右下角实时显示进度。你检查一眼，自己点发送。',
    'compose': '附件是我和 ChatGPT 的一段完整对话存档，里面有 28 条消息，提到 2 个附件。请阅读存档，把它当作我带来的参考材料…',
    'place': 'Claude', 'pop1': '深色 · 主界面', 'pop2': '浅色 · 逐项回执',
  },
  'en': {
    'h1': 'Take this chat<br>to another AI', 'sub': '8 AIs, any direction · one click · per-field receipt · local only',
    'chips': ['No server', 'No account', 'No tracking', 'Never presses send'],
    'f1': 'Take it in one click', 'f1d': 'Ferry detects the chat you are on. Pick a target AI and it takes the chat and opens it there. Shortcut and right-click work too.',
    'f2': 'Check the receipt', 'f2d': 'Messages, files and branches, field by field: what was kept, what was converted, what the source never had.',
    'f3': 'Land in the composer', 'f3d': 'The new chat gets the archive and a handoff prompt, with live progress in the corner. You review and press send.',
    'compose': 'The attached file is a complete archive of a conversation I had with ChatGPT. It contains 28 messages and references 2 attachments. Please read the archive and treat it as reference material…',
    'place': 'Claude', 'pop1': 'Dark · Home', 'pop2': 'Light · Receipt',
  },
}

BASE_CSS = """
*{margin:0;box-sizing:border-box}
body{font-family:Inter,'Noto Sans SC',sans-serif;-webkit-font-smoothing:antialiased;color:#eef2fb}
.zh{font-family:'Noto Serif SC',serif;font-weight:700;background:linear-gradient(120deg,#35e0c2,#3aa0ff);-webkit-background-clip:text;background-clip:text;color:transparent}
.bg{background:radial-gradient(60% 70% at 85% 10%,rgba(58,160,255,.25),transparent 70%),radial-gradient(50% 60% at 5% 0%,rgba(53,224,194,.18),transparent 70%),linear-gradient(180deg,#0a1328,#050a16)}
.pop{border-radius:18px;box-shadow:0 40px 90px -30px rgba(0,0,0,.75),0 0 0 1px rgba(255,255,255,.07)}
"""

def page_banner(lang):
    t = T[lang]
    icons = ''.join(f'<img src="/apps/extension/public/platforms/{p}.png">' for p in ['chatgpt','claude','gemini','deepseek','kimi','doubao','yuanbao','grok'])
    chips = ''.join(f'<span>{c}</span>' for c in t['chips'])
    return f"""<html><head><meta charset="utf-8"><style>{BASE_CSS}
    body{{width:1600px;height:720px;overflow:hidden}}
    .w{{position:relative;width:1600px;height:720px;padding:96px 100px}}
    .brand{{display:flex;align-items:center;gap:18px;font-size:30px;font-weight:700}}
    .brand img{{width:64px;height:64px;border-radius:16px;box-shadow:0 10px 30px -8px rgba(0,0,0,.6)}}
    h1{{font-size:{'64' if lang=='zh' else '62'}px;line-height:1.18;font-weight:800;letter-spacing:-.02em;margin-top:40px}}
    p{{font-size:22px;color:#9aa6c0;margin-top:22px}}
    .ic{{display:flex;gap:12px;margin-top:38px}}
    .ic img{{width:46px;height:46px;border-radius:12px;background:#fff;box-shadow:0 0 0 1px rgba(255,255,255,.1)}}
    .chips{{display:flex;gap:10px;margin-top:22px}}
    .chips span{{font-size:15px;padding:6px 13px;border-radius:99px;border:1px solid rgba(255,255,255,.12);color:#c9d3e8;background:rgba(255,255,255,.04)}}
    .p1{{position:absolute;right:300px;top:70px;width:360px;transform:rotate(-3deg)}}
    .p2{{position:absolute;right:70px;top:150px;width:320px;transform:rotate(4deg);opacity:.97}}
    </style></head><body><div class="w bg">
    <div class="brand"><img src="/docs/images/logo.png">Ferry <span class="zh">渡</span></div>
    <h1>{t['h1']}</h1><p>{t['sub']}</p><div class="ic">{icons}</div><div class="chips">{chips}</div>
    <img class="pop p2" src="/tools/screenshots/.shots/receipt-light-{lang}.png">
    <img class="pop p1" src="/tools/screenshots/.shots/home-dark-{lang}.png">
    </div></body></html>"""

def overlay_mock(lang, scheme):
    t = T[lang]
    dark = scheme == 'dark'
    return f"""
    <div class="mock {'dk' if dark else ''}">
      <div class="bar"><i></i><i></i><i></i><span>claude.ai/new</span></div>
      <div class="cv">
        <div class="hello">{'下午好，今天想聊点什么？' if lang=='zh' else 'Good afternoon. How can I help?'}</div>
        <div class="comp"><div class="file"><b>ZIP</b><span>c-nvda.aictx.zip<br><small>42 KB</small></span></div>
        <div class="txt">{t['compose']}</div><div class="send">↑</div></div>
      </div>
      <div id="ov"></div>
    </div>"""

MOCK_CSS = """
.mock{position:relative;width:760px;height:560px;border-radius:16px;overflow:hidden;background:#f5f4ef;color:#1f1e1d;box-shadow:0 40px 90px -30px rgba(0,0,0,.75),0 0 0 1px rgba(255,255,255,.07);transform:translateZ(0)}
.mock.dk{background:#262624;color:#eee}
.bar{height:38px;display:flex;align-items:center;gap:7px;padding:0 14px;background:rgba(0,0,0,.06);font-size:12px;color:#8a877f}
.bar i{width:11px;height:11px;border-radius:50%;background:#d9d6cc}.bar span{margin-left:14px;background:rgba(0,0,0,.05);padding:3px 12px;border-radius:7px}
.dk .bar{background:rgba(255,255,255,.04)}.dk .bar i{background:#4a4945}.dk .bar span{background:rgba(255,255,255,.06)}
.cv{padding:60px 50px 0}
.hello{font-family:'Noto Serif SC',serif;font-size:28px;text-align:center;margin-bottom:28px;opacity:.85}
.comp{position:relative;background:#fff;border-radius:18px;padding:14px 16px 46px;box-shadow:0 4px 20px rgba(0,0,0,.06),0 0 0 1px rgba(0,0,0,.06);width:500px}
.dk .comp{background:#30302e;box-shadow:0 0 0 1px rgba(255,255,255,.08)}
.file{display:inline-flex;align-items:center;gap:9px;border:1px solid rgba(0,0,0,.1);border-radius:10px;padding:7px 12px 7px 7px;font-size:12.5px;margin-bottom:10px}
.dk .file{border-color:rgba(255,255,255,.12)}
.file b{font-size:10px;background:#d97757;color:#fff;border-radius:6px;padding:8px 5px}
.file small{color:#8a877f}
.txt{font-size:13.5px;line-height:1.55;color:inherit;opacity:.9}
.send{position:absolute;right:12px;bottom:10px;width:30px;height:30px;border-radius:9px;background:#d97757;color:#fff;display:grid;place-items:center;font-weight:700}
#ov .card{position:absolute!important}
"""

OV_JS = """
(lang, scheme) => {
  const {overlayHtml, OVERLAY_CSS, S} = window.__ferryOverlay;
  const host = document.getElementById('ov');
  const root = host.attachShadow({mode:'open'});
  const to = {name:'Claude', icon:'/apps/extension/public/platforms/claude.png'};
  const from = {name:'ChatGPT', icon:'/apps/extension/public/platforms/chatgpt.png'};
  const title = lang === 'zh' ? '帮我梳理英伟达 Q3 财报' : 'Break down NVIDIA’s Q3 earnings';
  const m = {tone:'ok', title:S.ovDone[lang]('Claude'), sub:title, from, to, steps:[
    {label:S.stepRead[lang], state:'done', right:'28'}, {label:S.stepPack[lang], state:'done', right:'42 KB'},
    {label:S.stepPlace[lang]('Claude'), state:'done'}, {label:S.stepSend[lang], state:'active'}],
    foot:S.archiveReady[lang], closeLabel:'x', brandIcon:'/apps/extension/public/icon/48.png'};
  root.innerHTML = '<style>'+OVERLAY_CSS.replace(':host{all:initial}',':host{all:initial;position:absolute;inset:0}').replace('position:fixed','position:absolute')+'</style>'+overlayHtml(m);
}"""

def page_flow(lang):
    t = T[lang]
    def col(n, h, d, inner):
        return f"""<div class="col"><div class="hd"><span class="n">{n}</span><b>{h}</b></div><p>{d}</p><div class="shot">{inner}</div></div>"""
    return f"""<html><head><meta charset="utf-8"><style>{BASE_CSS}{MOCK_CSS}
    body{{width:1800px}}
    .w{{padding:70px 70px 80px}}
    .row{{display:flex;gap:46px;align-items:flex-start}}
    .col{{width:{(1800-140-92)//3}px}}
    .hd{{display:flex;align-items:center;gap:12px;font-size:26px;font-weight:700}}
    .n{{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-size:17px;color:#04121a;background:linear-gradient(120deg,#35e0c2,#3aa0ff)}}
    p{{font-size:16.5px;line-height:1.6;color:#9aa6c0;margin:12px 0 28px;min-height:54px}}
    .shot{{display:flex;justify-content:center}}
    .shot img{{width:360px}}
    .mock{{width:500px;height:560px}} .cv{{padding:46px 26px 0}} .comp{{width:448px}} .hello{{font-size:23px}}
    </style><script src="/tools/screenshots/.shots/overlay.js"></script></head><body><div class="w bg"><div class="row">
    {col(1, t['f1'], t['f1d'], f'<img class="pop" src="/tools/screenshots/.shots/home-dark-{lang}.png">')}
    {col(2, t['f2'], t['f2d'], f'<img class="pop" src="/tools/screenshots/.shots/receipt-dark-{lang}.png">')}
    {col(3, t['f3'], t['f3d'], overlay_mock(lang, 'light'))}
    </div></div></body></html>"""

def page_popup(lang):
    t = T[lang]
    return f"""<html><head><meta charset="utf-8"><style>{BASE_CSS}
    body{{width:960px}}
    .w{{padding:56px 60px 60px;display:flex;gap:56px;justify-content:center;align-items:flex-start}}
    .c{{display:flex;flex-direction:column;gap:16px;align-items:center}}
    .c span{{font-size:15px;color:#9aa6c0;font-weight:600}}
    img{{width:360px}}
    </style></head><body><div class="w bg">
    <div class="c"><img class="pop" src="/tools/screenshots/.shots/home-dark-{lang}.png"><span>{t['pop1']}</span></div>
    <div class="c"><img class="pop" src="/tools/screenshots/.shots/receipt-light-{lang}.png"><span>{t['pop2']}</span></div>
    </div></body></html>"""

def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=REPO)
    class Q(h.func):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=REPO))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv.server_address[1]

async def render(b, port, html, out, w, h=None, js=None, args=None):
    path = os.path.join(ROOT, '.shots', '_page.html')
    open(path, 'w', encoding='utf-8').write(html)
    pg = await b.new_page(device_scale_factor=2, viewport={'width': w, 'height': h or 800}, color_scheme='light')
    await pg.goto(f'http://127.0.0.1:{port}/tools/screenshots/.shots/_page.html')
    await pg.wait_for_load_state('networkidle')
    if js: await pg.evaluate(js, args)
    await pg.evaluate('document.fonts.ready')
    await pg.wait_for_timeout(500)
    await pg.screenshot(path=out, full_page=h is None)
    await pg.close()

async def main():
    port = serve()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for lang in ('zh', 'en'):
            await render(b, port, page_banner(lang), os.path.join(IMG, f'banner-{lang}.png'), 1600, 720)
            await render(b, port, page_flow(lang), os.path.join(IMG, f'flow-{lang}.png'), 1800, None, OV_JS.replace('(lang, scheme) =>', '([lang, scheme]) =>'), [lang, 'light'])
            await render(b, port, page_popup(lang), os.path.join(IMG, f'popup-{lang}.png'), 960)
        await b.close()

asyncio.run(main())
