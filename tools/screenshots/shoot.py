"""Render README screenshots from the real built popup (apps/extension/.output/chrome-mv3)
with a chrome.* stub. Usage: npm run build:extension && python3 tools/screenshots/shoot.py
Needs: pip install playwright && python3 -m playwright install chromium; CJK fonts installed."""
import asyncio, json, os, sys, time, threading, http.server, functools, datetime as dt
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(ROOT, '..', '..'))
OUT_EXT = os.path.join(REPO, 'apps', 'extension', '.output', 'chrome-mv3')
IMG = os.path.join(REPO, 'docs', 'images')
WORK = os.path.join(ROOT, '.shots')
os.makedirs(WORK, exist_ok=True)

def iso(mins_ago):
    return (dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=mins_ago)).isoformat()

def conv(cid, title, platform, n, zh=True):
    msgs = []
    for i in range(n):
        body = ('请帮我把英伟达 Q3 财报的数据中心收入、毛利率和指引整理成表格。' if zh else 'Summarise the data-center revenue, gross margin and guidance in a table. ') * 6
        msgs.append({'id': f'm{i}', 'parentId': None, 'role': 'user' if i % 2 == 0 else 'assistant', 'content': body, 'createdAt': None, 'attachments': [], 'checksumSha256': '0' * 64})
    return {'manifest': {'conversationId': cid, 'title': title, 'sourcePlatform': platform, 'messageCount': n, 'attachmentCount': 2 if platform == 'chatgpt' else 0, 'exportedAt': iso(0)}, 'messages': msgs, 'branches': []}

def history(zh):
    t = (lambda a, b: a if zh else b)
    return [
        {'id': 'g-west', 'title': t('西湖简介及景点', 'West Lake: a quick guide'), 'platform': 'gemini', 'messageCount': 12, 'exportedAt': iso(125), 'ferriedTo': 'kimi'},
        {'id': 'd-rust', 'title': t('Rust 生命周期报错排查', 'Fixing a Rust lifetime error'), 'platform': 'deepseek', 'messageCount': 9, 'exportedAt': iso(60 * 26)},
    ]

def receipt(zh, title):
    fields = [{'field': 'title', 'status': 'preserved'}, {'field': 'branches', 'status': 'preserved', 'detail': '1 branch(es) archived'}]
    msgs = []
    for i in range(28):
        f = [{'field': 'content', 'status': 'preserved'}, {'field': 'timestamp', 'status': 'preserved'}]
        if i == 3: f = [{'field': 'content', 'status': 'converted', 'detail': 'code_interpreter → text' if not zh else 'code_interpreter → 文本'}, {'field': 'timestamp', 'status': 'not-provided', 'detail': 'source did not provide a timestamp'}]
        if i == 5: f.append({'field': 'attachment:Q3-earnings.png', 'status': 'converted', 'detail': 'image → reference' if not zh else '图片 → 引用'})
        if i == 9: f.append({'field': 'attachment:10-Q.pdf', 'status': 'preserved'})
        msgs.append({'messageId': f'm{i}', 'fields': f})
    totals = {'preserved': 0, 'converted': 0, 'lost': 0, 'rawRetained': 0, 'notProvided': 0, 'unobservable': 0}
    for x in fields + [y for m in msgs for y in m['fields']]:
        k = {'raw-retained': 'rawRetained', 'not-provided': 'notProvided'}.get(x['status'], x['status'])
        totals[k] += 1
    return {'ok': True, 'platform': 'chatgpt', 'branchCount': 1, 'archiveBytes': 42_000, 'approxTokens': 9800, 'rawIncluded': True,
            'manifest': {'conversationId': 'c-nvda', 'title': title, 'messageCount': 28, 'attachmentCount': 2},
            'report': {'fields': fields, 'messages': msgs, 'totals': totals}}

def cfg(lang, theme):
    zh = lang == 'zh'
    title = '帮我梳理英伟达 Q3 财报' if zh else 'Break down NVIDIA’s Q3 earnings'
    hist = history(zh)
    store = {'ferryLang': lang, 'ferryTheme': theme, 'ferryTarget': 'claude', 'ferryHistory': hist,
             'ferryConversation': conv('g-west', hist[0]['title'], 'gemini', 12, zh)}
    taken = conv('c-nvda', title, 'chatgpt', 28, zh)
    after = {'ferryConversation': taken, 'ferryHistory': [{'id': 'c-nvda', 'title': title, 'platform': 'chatgpt', 'messageCount': 28, 'exportedAt': iso(0)}] + hist}
    return {'lang': lang, 'uiLang': 'zh-CN' if zh else 'en-US', 'tab': {'url': 'https://chatgpt.com/c/6751a3', 'title': f'{title} - ChatGPT'},
            'storage': store, 'takeAway': receipt(zh, title), 'afterTake': after, 'shortcut': 'Alt+Shift+F'}

def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=OUT_EXT)
    h.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv.server_address[1]

async def popup_shot(b, port, name, c, scheme, action=None):
    pg = await b.new_page(device_scale_factor=2, viewport={'width': 420, 'height': 900}, color_scheme=scheme)
    stub = open(os.path.join(ROOT, 'stub.js')).read()
    await pg.add_init_script(f'window.__FERRY_STUB = {json.dumps(c)};\n' + stub)
    await pg.goto(f'http://127.0.0.1:{port}/popup.html')
    await pg.wait_for_selector('.ferry')
    await pg.wait_for_timeout(400)
    if action == 'take':
        await pg.evaluate("Object.assign(window.__store, window.__FERRY_STUB.afterTake)")
        await pg.click('[data-act="take"]')
        await pg.wait_for_selector('.ok-hd')
        await pg.wait_for_timeout(300)
    await pg.evaluate("document.body.style.background='transparent'")
    await pg.locator('.ferry').screenshot(path=os.path.join(WORK, name), omit_background=True)
    errs = await pg.evaluate("window.__errs || []")
    await pg.close()

async def main():
    port = serve()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for lang in ('zh', 'en'):
            await popup_shot(b, port, f'home-dark-{lang}.png', cfg(lang, 'dark'), 'dark')
            await popup_shot(b, port, f'home-light-{lang}.png', cfg(lang, 'light'), 'light')
            await popup_shot(b, port, f'receipt-dark-{lang}.png', cfg(lang, 'dark'), 'dark', 'take')
            await popup_shot(b, port, f'receipt-light-{lang}.png', cfg(lang, 'light'), 'light', 'take')
        await b.close()
    print('shots in', WORK)

asyncio.run(main())
