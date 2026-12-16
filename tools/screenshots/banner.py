"""README banners (docs/images/banner-{zh,en}.png) in the website's style.
Run tools/screenshots/popup.py first (writes /tmp/popup-shots). Fonts: ~/.fonts (Instrument Serif, Noto Serif SC, Inter, Noto Sans SC).
"""
import base64, os, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else '/tmp/popup-shots'
FONTS = os.path.expanduser('~/.fonts')
PLATS = ['chatgpt', 'claude', 'gemini', 'deepseek', 'kimi', 'doubao', 'yuanbao', 'grok']

def b64(p):
    return 'data:image/png;base64,' + base64.b64encode(open(p, 'rb').read()).decode()

def page(lang):
    zh = lang == 'zh'
    face = lambda fam, f, style='normal': f"@font-face{{font-family:{fam};src:url('file://{FONTS}/{f}');font-style:{style}}}"
    css = ''.join([face('Instrument', 'InstrumentSerif-Regular.ttf'), face('Instrument', 'InstrumentSerif-Italic.ttf', 'italic'),
                   face('SerifSC', 'NotoSerifSC.ttf'), face('SansSC', 'NotoSansSC.ttf'), face('InterF', 'Inter.ttf')])
    h1 = '把这段对话<br><em>渡</em>到另一个 AI' if zh else 'Take this chat<br>to <em>another AI.</em>'
    eyebrow = 'FERRY <b>渡</b> · 开源浏览器插件 · 0.3 预览' if zh else 'FERRY <b>渡</b> · OPEN-SOURCE BROWSER EXTENSION · 0.3 PREVIEW'
    sub = '连同消息、附件和分支一起打包，放进另一个 AI 的输入框。<br>逐项回执，本地处理，你自己按发送。' if zh else 'Messages, files and branches, packed and placed in another AI’s composer.<br>Itemised receipt, processed locally, you press send.'
    chips = ['无服务器', '无账号', '不自动发送', 'GPL-3.0'] if zh else ['No servers', 'No accounts', 'Never auto-sends', 'GPL-3.0']
    icons = ''.join(f'<img src="{b64(f"{ROOT}/apps/extension/public/platforms/{p}.png")}">' for p in PLATS)
    home, rec = b64(f'{SHOTS}/popup-home-dark-{lang}.png'), b64(f'{SHOTS}/popup-receipt-success-dark-{lang}.png')
    logo = b64(f'{ROOT}/apps/extension/public/icon/128.png')
    h1css = "font-family:SerifSC,serif;font-weight:700;font-size:118px;line-height:1.12;letter-spacing:.02em" if zh else "font-family:Instrument,serif;font-weight:400;font-size:150px;line-height:.95;letter-spacing:-.01em"
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{css}
*{{box-sizing:border-box;margin:0}}
body{{width:2400px;height:1080px;overflow:hidden;background:#07090c;color:#ece8e1;font-family:InterF,SansSC,sans-serif;position:relative}}
body:before{{content:'';position:absolute;inset:0;background:radial-gradient(900px 520px at 78% 40%,rgba(58,214,184,.13),transparent 70%),radial-gradient(700px 500px at 10% 110%,rgba(58,214,184,.06),transparent 70%)}}
.l{{position:absolute;left:150px;top:150px;width:1100px}}
.brand{{display:flex;align-items:center;gap:18px;font-size:34px;font-weight:600}}.brand img{{width:64px;height:64px;border-radius:14px}}.brand span{{font-family:SerifSC,serif;color:#3ad6b8}}
.eb{{margin-top:70px;font-size:21px;letter-spacing:.22em;color:#8d9097}}.eb b{{color:#3ad6b8;font-weight:600}}
h1{{margin-top:26px;{h1css}}}em{{font-style:italic;color:#3ad6b8}}
p{{margin-top:34px;font-size:29px;line-height:1.65;color:#8d9097}}
.ic{{display:flex;gap:16px;margin-top:46px}}.ic img{{width:60px;height:60px;border-radius:14px;background:#fff;padding:7px}}
.ch{{display:flex;gap:14px;margin-top:30px}}.ch span{{font-size:21px;color:#c9c5bf;border:1px solid rgba(236,232,225,.14);border-radius:999px;padding:9px 20px}}
.r{{position:absolute;right:120px;top:90px;width:900px;height:900px}}
.r img{{position:absolute;border-radius:28px;box-shadow:0 50px 120px -30px rgba(0,0,0,.9),0 0 0 1px rgba(236,232,225,.08)}}
.home{{width:460px;left:60px;top:40px}}.rec{{width:460px;left:400px;top:330px}}
</style></head><body><div class="l"><div class="brand"><img src="{logo}">Ferry <span>渡</span></div>
<div class="eb">{eyebrow}</div><h1>{h1}</h1><p>{sub}</p><div class="ic">{icons}</div>
<div class="ch">{''.join(f'<span>{c}</span>' for c in chips)}</div></div>
<div class="r"><img class="home" src="{home}"><img class="rec" src="{rec}"></div></body></html>"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 2400, 'height': 1080})
    for lang in ('zh', 'en'):
        pg.set_content(page(lang), wait_until='load')
        pg.wait_for_timeout(400)
        pg.screenshot(path=f'{ROOT}/docs/images/banner-{lang}.png')
        print('banner', lang)
    b.close()
