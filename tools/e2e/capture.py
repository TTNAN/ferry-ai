"""End-to-end capture check against mock chat pages.

Loads the built Chrome extension (apps/extension/.output/chrome-mv3), serves
mock pages at the real platform URLs (Playwright routing), asks the content
script to take the chat away, and checks what came back: message count,
attachments carried as files, receipt totals, and that no real download was
triggered. Run after `npm run build:extension`:

    python3 tools/e2e/capture.py
"""
import base64, json, os, sys, tempfile, struct, zlib
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
EXT = os.path.join(ROOT, 'apps/extension/.output/chrome-mv3')


def png(w=64, h=64):
    raw = b''.join(b'\x00' + b'\xff\x80\x00' * w for _ in range(h))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')


PNG = png()
ZIP_B64 = base64.b64encode(b'PK\x05\x06' + b'\x00' * 18).decode()

GEMINI = """<!doctype html><html><head><title>GitHub 项目改进建议 - Gemini</title></head><body>
<div class="conversation-container" style="height:600px;overflow:auto">
 <user-query><div class="query-text"><p class="query-text-line">帮我把改进点都做完</p><p class="query-text-line">打包给我</p></div></user-query>
 <model-response><div class="model-response-text"><p>我已经把改进点全部写完，打包成了升级压缩包：</p></div>
  <div class="file-card"><span class="name">duetfolio-improvements</span><span class="kind">ZIP</span>
   <button aria-label="下载" id="dl">⬇</button></div>
  <div class="model-response-text"><p>压缩包里有所有修改后的文件和 apply_improvements.py。</p></div>
  <div class="file-card"><div class="name">report.pdf</div><button aria-label="Download" id="dl2">⬇</button></div>
  <img src="https://lh3.googleusercontent.com/gen/chart.png" width="200" height="200" alt="结果图">
 </model-response>
 <user-query><div class="query-text"><p class="query-text-line">谢谢</p></div></user-query>
 <model-response><div class="model-response-text"><p>不客气。</p></div></model-response>
</div>
<script>
document.getElementById('dl').addEventListener('click', () => {
  const bytes = Uint8Array.from(atob('%s'), c => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], {type: 'application/zip'}));
  const a = document.createElement('a'); a.href = url; a.download = 'duetfolio-improvements.zip'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
});
// A plain https link, no download attribute: the server's headers make it a download.
document.getElementById('dl2').addEventListener('click', () => {
  const a = document.createElement('a'); a.href = 'https://contribution.usercontent.google.com/download?c=abc&filename=report.pdf'; a.target = '_blank';
  document.body.appendChild(a); a.click(); a.remove();
});
</script></body></html>""" % ZIP_B64

FIX = os.path.join(ROOT, 'packages/adapter-gemini/test/fixtures')
HNV1 = open(os.path.join(FIX, 'hNvQHb-page1.txt'), encoding='utf-8').read()
HNV2 = open(os.path.join(FIX, 'hNvQHb-page2.txt'), encoding='utf-8').read()
# A signed-in Gemini chat: tokens in WIZ_global_data, history through batchexecute hNvQHb.
# The rendered page shows only one turn and no file cards: the API must not depend on it.
GEMINI_API = """<!doctype html><html><head><title>Duetfolio - Gemini</title>
<script>window.WIZ_global_data = {"cfb2h":"boq_fake_bl","FdrFJe":"-42","SNlM0e":"AT_FAKE:1"};</script></head><body>
<div class="conversation-container" style="height:600px;overflow:auto">
 <user-query><div class="query-text"><p class="query-text-line">画一张架构图</p></div></user-query>
 <model-response><div class="model-response-text"><p>好的</p></div></model-response>
</div></body></html>"""

YUANBAO = """<!doctype html><html><head><title>帮我生成图片:新春贺卡 - 元宝</title></head><body>
<div class="agent-chat__list" style="height:600px;overflow:auto">
 <div class="agent-chat__list__item agent-chat__list__item--human">帮我生成图片：生成一张新春贺卡</div>
 <div class="agent-chat__list__item agent-chat__list__item--ai"><p>图片已生成</p><img src="https://hunyuan-prod.cos.ap-guangzhou.myqcloud.com/hkw40-1.jpg" width="240" height="420"></div>
 <div class="agent-chat__list__item agent-chat__list__item--human">再来一张</div>
 <div class="agent-chat__list__item agent-chat__list__item--ai"><p>好的</p><img src="https://blocked.example-cdn.com/hkw40-2.jpg" width="240" height="420"></div>
</div></body></html>"""


CHATGPT = """<!doctype html><html><head><title>ChatGPT</title></head><body>
<input type="file" id="up" multiple style="display:none">
<div id="prompt-textarea" contenteditable="true"></div>
<script>
window.__got = null;
document.getElementById('up').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  const buf = new Uint8Array(await f.arrayBuffer());
  window.__got = {name: f.name, size: f.size, b64: btoa(Array.from(buf, (c) => String.fromCharCode(c)).join(''))};
  const chip = document.createElement('div'); chip.textContent = f.name; document.body.appendChild(chip);
});
</script></body></html>"""


KIMI = CHATGPT.replace('<title>ChatGPT</title>', '<title>Kimi</title>').replace('id="up" multiple', 'id="up" multiple accept=".md,.txt,.pdf,.png,.jpg,.py"').replace(
    "window.__got = {name: f.name", "window.__names = Array.from(e.target.files, (x) => x.name); window.__got = {name: f.name")


def run():
    results = {}
    with tempfile.TemporaryDirectory() as prof, sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(prof, channel='chromium', headless=True, args=[f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'], accept_downloads=True)
        downloads = []
        api_calls = []
        ctx.on('page', lambda pg: pg.on('download', lambda d: downloads.append(d.suggested_filename)))

        def route(r):
            u = r.request.url
            if u.startswith('chrome-extension://'):
                return r.continue_()
            if u.startswith('https://gemini.google.com/_/BardChatUi/data/batchexecute'):
                from urllib.parse import parse_qs
                form = parse_qs(r.request.post_data or '')
                api_calls.append({'url': u, 'at': form.get('at', [''])[0]})
                args = json.loads(json.loads(form['f.req'][0])[0][0][1])
                return r.fulfill(status=200, content_type='application/json; charset=utf-8', body=HNV2 if args[2] == 'PAGE_TOKEN_2' else HNV1)
            if u.startswith('https://gemini.google.com/app/0000000000000abc'):
                return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=GEMINI_API)
            if u.startswith('https://gemini.google.com/app'):
                return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=GEMINI)
            if u.startswith('https://chatgpt.com/'):
                return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=CHATGPT)
            if u.startswith('https://yuanbao.tencent.com/chat'):
                return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=YUANBAO)
            if 'contribution.usercontent.google.com' in u:
                return r.fulfill(status=200, content_type='application/pdf', body=b'%PDF-1.4 mock', headers={'content-disposition': 'attachment; filename="report.pdf"'})
            if u.startswith('https://www.kimi.com/'):
                return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=KIMI)
            if 'blocked.example-cdn.com' in u:
                return r.fulfill(status=403, body='')  # an expired or private link: unreadable
            if 'googleusercontent.com' in u or 'myqcloud.com' in u:
                return r.fulfill(status=200, content_type='image/png', body=PNG, headers={'access-control-allow-origin': '*'})
            return r.fulfill(status=404, body='')
        ctx.route('**/*', route)

        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
        ext_id = sw.url.split('/')[2]
        for name, url in [('gemini_api', 'https://gemini.google.com/app/0000000000000abc'), ('yuanbao', 'https://yuanbao.tencent.com/chat/naQivTmsDa/9d2f-4317'), ('gemini', 'https://gemini.google.com/app/abc123')]:
            page = ctx.new_page()
            page.on('download', lambda d: downloads.append(d.suggested_filename))
            page.goto(url)
            page.wait_for_timeout(800)
            tab_url = page.url
            r = sw.evaluate("""async (u) => {
              const [tab] = await chrome.tabs.query({url: u.split('#')[0] + '*'});
              const r = await chrome.tabs.sendMessage(tab.id, {type: 'ferry:take-away'});
              const {ferryConversation: c} = await chrome.storage.local.get('ferryConversation');
              return {r, conv: c, files: Object.fromEntries(Object.entries(c.files || {}).map(([k, v]) => [k, v.length])),
                      atts: c.messages.flatMap(m => m.attachments), msgs: c.messages.map(m => [m.role, m.content.slice(0, 40)])};
            }""", tab_url)
            results[name] = r
            page.close()
        # Ferry the last capture (Yuanbao) and then the Gemini one into a ChatGPT composer.
        for name in ['gemini']:
            pass
        page = ctx.new_page()
        page.goto('https://chatgpt.com/')
        page.wait_for_timeout(500)
        cont = sw.evaluate("""async () => {
          const [tab] = await chrome.tabs.query({url: 'https://chatgpt.com/*'});
          return await chrome.tabs.sendMessage(tab.id, {type: 'ferry:continue'});
        }""")
        got = page.evaluate('window.__got')
        prompt = page.evaluate("document.getElementById('prompt-textarea').innerText")
        results['continue'] = {'r': cont, 'file': got and {'name': got['name'], 'size': got['size']}, 'prompt': prompt}
        if got:
            import io, zipfile
            z = zipfile.ZipFile(io.BytesIO(base64.b64decode(got['b64'])))
            results['continue']['zip'] = z.namelist()
        page.close()
        # A target that refuses zip (like Kimi): transcript plus the captured files alongside.
        page = ctx.new_page()
        page.goto('https://www.kimi.com/')
        page.wait_for_timeout(500)
        kr = sw.evaluate("""async () => {
          const [tab] = await chrome.tabs.query({url: 'https://www.kimi.com/*'});
          return await chrome.tabs.sendMessage(tab.id, {type: 'ferry:continue'});
        }""")
        results['kimi'] = {'r': kr, 'names': page.evaluate('window.__names'), 'prompt': page.evaluate("document.getElementById('prompt-textarea').innerText")}
        page.close()
        results['downloads'] = downloads
        results['api_calls'] = api_calls
        ctx.close()
    return results


if __name__ == '__main__':
    out = run()
    with open('/tmp/ferry-e2e.json', 'w') as f:
        json.dump(out, f, ensure_ascii=False)
    ok = True
    def check(cond, what):
        global ok
        print(('PASS ' if cond else 'FAIL ') + what)
        ok = ok and cond
    g, y = out['gemini'], out['yuanbao']
    print(json.dumps({k: {'msgs': v['msgs'], 'atts': v['atts'], 'files': v['files'], 'totals': v['r'].get('report', {}).get('totals'), 'warnings': v['r'].get('warnings')} for k, v in out.items() if k in ('gemini', 'yuanbao')}, ensure_ascii=False, indent=1))
    check(g['r']['ok'], 'gemini: capture ok')
    check(len(g['msgs']) == 4, 'gemini: 4 messages (multi-line prompt joined)')
    check(any(a['filename'] == 'duetfolio-improvements.zip' and a.get('archivePath') for a in g['atts']), 'gemini: generated zip carried as a file')
    check(any(a['filename'] == 'chart.png' and a.get('archivePath') for a in g['atts']), 'gemini: image carried as a file')
    check(any(a['filename'] == 'report.pdf' and a.get('archivePath') for a in g['atts']), 'gemini: file behind a plain https link carried')
    check(g['r']['report']['totals']['lost'] == 0, 'gemini: nothing lost')
    check(y['r']['ok'] and any(a.get('archivePath') for a in y['atts']), 'yuanbao: generated image carried as a file')
    check(y['r']['report']['totals']['lost'] == 1 and any(a['filename'] == 'hkw40-2.jpg' and not a.get('archivePath') for a in y['atts']), 'yuanbao: an unreadable image is reported as not carried, by name')
    a = out['gemini_api']
    print(json.dumps({'msgs': a['msgs'], 'atts': [(x['filename'], bool(x.get('archivePath')), x.get('missingReason')) for x in a['atts']], 'totals': a['r'].get('report', {}).get('totals'), 'api_calls': len(out['api_calls'])}, ensure_ascii=False, indent=1))
    check(a['r']['ok'] and len(a['msgs']) == 6, 'gemini api: all 6 messages from hNvQHb (page shows only 2)')
    check(len(out['api_calls']) == 2 and all(c['at'] == 'AT_FAKE:1' for c in out['api_calls']), 'gemini api: two history pages, with the page token')
    carried = sorted(x['filename'] for x in a['atts'] if x.get('archivePath'))
    check(carried == sorted(['README.md', 'docker-compose.yml', 'portfolio.py', 'test.yml', 'duetfolio-improvements.zip', 'diagram.png', 'watermarked_img_1.jpg']), 'gemini api: every upload and generated file carried as a file (%s)' % carried)
    check([x['filename'] for x in a['atts'] if not x.get('archivePath')] == ['results.xlsx'], 'gemini api: only the file Gemini removed is not carried')
    lost = [f for m in a['r']['report']['messages'] for f in m['fields'] if f['status'] == 'lost']
    check(len(lost) == 1 and 'removed' in lost[0].get('detail', ''), 'gemini api: receipt says why the removed file is missing')
    check('AT_FAKE' not in json.dumps(a['conv']), 'gemini api: the session token is not stored')
    check(out['downloads'] == [], 'no real download was triggered')
    c = out['continue']
    print(json.dumps({k: v for k, v in c.items()}, ensure_ascii=False, indent=1))
    check(bool(c['file']) and c['file']['name'].endswith('.aictx.zip'), 'chatgpt: archive placed in the upload input')
    check(any(n.startswith('attachments/') and not n.endswith('index.json') for n in c.get('zip', [])), 'chatgpt: archive carries the attachment file')
    check('attachments/' in (c['prompt'] or ''), 'chatgpt: prompt tells the AI where the files are')
    check(any(n.endswith('duetfolio-improvements.zip') for n in c.get('zip', [])), 'chatgpt: the Gemini zip travels inside the archive')
    k = out['kimi']
    print(json.dumps(k, ensure_ascii=False, indent=1))
    check(k['r']['formatUsed'] == 'transcript-md' and 'report.pdf' in (k['names'] or []), 'kimi: transcript plus the captured files uploaded together')
    check('duetfolio-improvements.zip' in k['r']['undeliverableAttachments'], 'kimi: a file type the site refuses is reported as not delivered')
    sys.exit(0 if ok else 1)
