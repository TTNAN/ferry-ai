"""End-to-end checks of the built Chrome extension against SIMULATED chat pages.

These are mock pages served at the real platform URLs through Playwright
routing. They exercise Ferry's real code paths (content scripts, background
jobs, IndexedDB, delivery and verification), but they are not the real sites:
passing here says nothing about whether ChatGPT, Claude, Gemini... look like
these mocks today. Real-account checks are listed in docs/TESTING.md.

    npm run build:extension && python3 tools/e2e/transfer.py
"""
import base64, io, json, os, struct, sys, tempfile, zipfile, zlib
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
EXT = os.path.join(ROOT, 'apps/extension/.output/chrome-mv3')
FIX = os.path.join(ROOT, 'packages/adapter-gemini/test/fixtures')


DIAG = os.environ.get('FERRY_E2E_DIAG', '/tmp/ferry-e2e-diag')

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
  <div class="file-card"><span class="name">duetfolio-improvements</span><span class="kind">ZIP</span><button aria-label="下载" id="dl">⬇</button></div>
  <div class="file-card"><div class="name">report.pdf</div><button aria-label="Download" id="dl2">⬇</button></div>
  <img src="https://lh3.googleusercontent.com/gen/chart.png" width="200" height="200" alt="结果图">
 </model-response>
 <user-query><div class="query-text"><p class="query-text-line">谢谢 GEMINI-B</p></div></user-query>
 <model-response><div class="model-response-text"><p>不客气。</p></div></model-response>
</div>
<script>
document.getElementById('dl').addEventListener('click', () => {
  const bytes = Uint8Array.from(atob('%s'), c => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], {type: 'application/zip'}));
  const a = document.createElement('a'); a.href = url; a.download = 'duetfolio-improvements.zip'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
});
document.getElementById('dl2').addEventListener('click', () => {
  const a = document.createElement('a'); a.href = 'https://contribution.usercontent.google.com/download?c=abc&filename=report.pdf'; a.target = '_blank';
  document.body.appendChild(a); a.click(); a.remove();
});
</script></body></html>""" % ZIP_B64

HNV1 = open(os.path.join(FIX, 'hNvQHb-page1.txt'), encoding='utf-8').read()
HNV2 = open(os.path.join(FIX, 'hNvQHb-page2.txt'), encoding='utf-8').read()
GEMINI_API = """<!doctype html><html><head><title>Duetfolio - Gemini</title>
<script>window.WIZ_global_data = {"cfb2h":"boq_fake_bl","FdrFJe":"-42","SNlM0e":"AT_FAKE:1"};</script></head><body>
<div class="conversation-container" style="height:600px;overflow:auto">
 <user-query><div class="query-text"><p class="query-text-line">画一张架构图</p></div></user-query>
 <model-response><div class="model-response-text"><p>好的</p></div></model-response>
</div></body></html>"""


def yuanbao(tag, n=2, filler=''):
    items = []
    for i in range(n):
        items.append(f'<div class="agent-chat__list__item agent-chat__list__item--human">{tag} 问题 {i + 1} {filler}</div>')
        img = '<img src="https://hunyuan-prod.cos.ap-guangzhou.myqcloud.com/hkw40-1.jpg" width="240" height="420">' if i == 0 else ''
        items.append(f'<div class="agent-chat__list__item agent-chat__list__item--ai"><p>{tag} 回答 {i + 1} {filler}</p>{img}</div>')
    return f"""<!doctype html><html><head><title>{tag} 对话 - 元宝</title></head><body>
<div class="agent-chat__list" style="height:600px;overflow:auto">{''.join(items)}</div></body></html>"""


def target(title, accept=None, multiple=True, composer='div', reject=None, draft=''):
    acc = f' accept="{accept}"' if accept else ''
    mul = ' multiple' if multiple else ''
    comp = (f'<div id="composer" contenteditable="true" style="min-height:40px">{draft}</div>' if composer == 'div'
            else f'<textarea id="composer" style="width:400px;height:80px">{draft}</textarea>')
    file_input = '' if accept == 'NONE' else f'<input type="file" id="up"{mul}{acc} style="display:none">'
    react = (f"const chip = document.createElement('div'); chip.className='chip'; chip.textContent = files[0].name + (\"{reject}\" ? ' {reject}' : ''); document.body.appendChild(chip);")
    return f"""<!doctype html><html><head><title>{title}</title></head><body>
{file_input}{comp}
<script>
window.__files = [];
const up = document.getElementById('up');
if (up) up.addEventListener('change', async (e) => {{
  const files = Array.from(e.target.files);
  for (const f of files) {{ const b = new Uint8Array(await f.arrayBuffer()); window.__files.push({{name: f.name, size: f.size, b64: btoa(Array.from(b, c => String.fromCharCode(c)).join(''))}}); }}
  {react}
}});
</script></body></html>"""


PAGES = {
    'https://chatgpt.com/': target('ChatGPT'),
    'https://claude.ai/new': target('Claude', draft='MY OWN DRAFT'),
    'https://chat.deepseek.com/': target('DeepSeek', accept='NONE', composer='textarea'),
    'https://www.kimi.com/': target('Kimi', accept='.md,.txt,.pdf,.png,.jpg,.py'),
    'https://www.doubao.com/chat/': target('豆包', reject='上传失败'),
}


def run():
    R = {}
    with tempfile.TemporaryDirectory() as prof, sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(prof, channel='chromium', headless=True, args=[f'--disable-extensions-except={EXT}', f'--load-extension={EXT}',
            # No real network, ever: a tab the extension opens before Playwright's routes attach must not
            # reach the real chatgpt.com/claude.ai (CI has internet; this sandbox does not, which is why the
            # bug only showed in CI). It gets an error page instead, which fix_tabs() reloads through the mocks.
            '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'], accept_downloads=True, viewport={'width': 1200, 'height': 800})
        downloads = []
        ctx.on('page', lambda pg: pg.on('download', lambda d: downloads.append(d.suggested_filename)))

        def route(r):
            u = r.request.url
            if u.startswith('chrome-extension://'):
                return r.continue_()
            if u.startswith('https://gemini.google.com/_/BardChatUi/data/batchexecute'):
                from urllib.parse import parse_qs
                form = parse_qs(r.request.post_data or '')
                args = json.loads(json.loads(form['f.req'][0])[0][0][1])
                return r.fulfill(status=200, content_type='application/json; charset=utf-8', body=HNV2 if args[2] == 'PAGE_TOKEN_2' else HNV1)
            if u.startswith('https://gemini.google.com/app/0000000000000abc'):
                return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=GEMINI_API)
            if u.startswith('https://gemini.google.com/app'):
                return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=GEMINI)
            if u.startswith('https://yuanbao.tencent.com/chat/long'):
                return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=yuanbao('LONG', 4, 'x' * 40_000))
            if u.startswith('https://yuanbao.tencent.com/chat/a'):
                return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=yuanbao('ALPHA', 2))
            if u.startswith('https://yuanbao.tencent.com/chat/c'):
                return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=yuanbao('CHARLIE', 3))
            for k, v in PAGES.items():
                if u.startswith(k):
                    return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=v)
            if 'contribution.usercontent.google.com' in u:
                return r.fulfill(status=200, content_type='application/pdf', body=b'%PDF-1.4 mock', headers={'content-disposition': 'attachment; filename="report.pdf"'})
            if 'googleusercontent.com' in u or 'myqcloud.com' in u:
                return r.fulfill(status=200, content_type='image/png', body=PNG, headers={'access-control-allow-origin': '*'})
            return r.fulfill(status=404, body='')
        ctx.route('**/*', route)

        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
        ext = sw.url.split('/')[2]
        # An extension page to send messages from (what the popup does).
        ctl = ctx.new_page()
        ctl.goto(f'chrome-extension://{ext}/app.html#/settings')
        ctl.wait_for_timeout(500)

        def open_src(url):
            pg = ctx.new_page()
            pg.goto(url)
            pg.wait_for_timeout(700)
            return pg

        def tab_id(url_prefix):
            return sw.evaluate("async (u) => (await chrome.tabs.query({url: u + '*'}))[0]?.id", url_prefix)

        def fix_tabs():
            # Tabs the extension opens are created before Playwright attaches its routing, so their
            # first load goes to the (blocked) network and shows Chrome's error page. Reloading the
            # error page retries the same tab's own URL, now through the routes. (An earlier version
            # re-navigated broken pages to "missing" URLs in list order, which could load one job's
            # target URL into another job's tab when three tabs opened at once.)
            for pg in [pg for pg in ctx.pages if pg.url.startswith('chrome-error://')]:
                try:
                    pg.reload(wait_until='domcontentloaded')
                except Exception:
                    pass

        def wait_job(job_id, ms=40_000):
            import time
            end = time.time() + ms / 1000
            while time.time() < end:
                fix_tabs()
                j = ctl.evaluate("async (id) => (await chrome.storage.local.get('ferryJob:' + id))['ferryJob:' + id]", job_id)
                if j and j['status'] in ('ready', 'failed', 'cancelled'):
                    return j
                ctl.wait_for_timeout(400)
            return ctl.evaluate("async (id) => (await chrome.storage.local.get('ferryJob:' + id))['ferryJob:' + id]", job_id)

        def diag(name, pg, job, why):
            # Save what a failing check saw: screenshot, URL, job state (no conversation text).
            os.makedirs(DIAG, exist_ok=True)
            info = {'why': why, 'job': job and {k: job.get(k) for k in ('id', 'status', 'error', 'targetPlatform', 'targetTabId')},
                    'pages': [x.url for x in ctx.pages]}
            if pg:
                info['url'] = pg.url
                try:
                    pg.screenshot(path=f'{DIAG}/{name}.png')
                    info['composer_present'] = pg.evaluate("!!document.getElementById('composer')")
                    info['ready_state'] = pg.evaluate('document.readyState')
                except Exception as e:
                    info['screenshot_error'] = str(e)[:200]
            json.dump(info, open(f'{DIAG}/{name}.json', 'w'), indent=1)
            return info

        def read_target(name, url, job, tries=2):
            # Wait for the target tab's page and its composer explicitly; on failure keep diagnostics
            # and retry once after re-running the tab fix (a controlled retry, not a skip).
            for attempt in range(tries):
                fix_tabs()
                pg = next((x for x in ctx.pages if x.url.startswith(url)), None)
                if pg:
                    try:
                        pg.wait_for_selector('#composer', state='attached', timeout=10_000)
                        pg.wait_for_function("() => Array.isArray(window.__files)", timeout=5_000)
                        comp = pg.evaluate("(() => { const c = document.getElementById('composer'); return c.tagName === 'TEXTAREA' ? c.value : c.innerText; })()")
                        files = pg.evaluate('window.__files')
                        entry = {'composer': comp, 'files': [f['name'] for f in files]}
                        zips = [f for f in files if f['name'].endswith('.zip')]
                        if zips:
                            z = zipfile.ZipFile(io.BytesIO(base64.b64decode(zips[0]['b64'])))
                            entry['zip'] = z.namelist()
                            entry['zip_text'] = ' '.join(z.read(n).decode('utf-8', 'ignore') for n in z.namelist() if n.startswith('messages/'))
                        pg.screenshot(path=f'/tmp/ferry-e2e-{name}.png')
                        return entry
                    except Exception as e:
                        info = diag(f'{name}-attempt{attempt}', pg, job, f'composer not readable: {str(e)[:160]}')
                else:
                    info = diag(f'{name}-attempt{attempt}', None, job, 'no tab with the target URL')
                print(f'[e2e] {name}: {info["why"]} (url={info.get("url")}, job={info["job"]}); retrying' if attempt + 1 < tries else f'[e2e] {name}: giving up', flush=True)
                ctl.wait_for_timeout(1500)
            return {'error': info}

        def send(msg):
            return ctl.evaluate('(m) => chrome.runtime.sendMessage(m)', msg)

        print('[e2e] section 1', flush=True)
        # 1. Three transfers at once: A (Yuanbao) -> ChatGPT, B (Gemini page) -> Claude, C (Yuanbao) -> DeepSeek.
        srcs = [('https://yuanbao.tencent.com/chat/a1', 'chatgpt'), ('https://gemini.google.com/app/abc123', 'claude'), ('https://yuanbao.tencent.com/chat/c1', 'deepseek')]
        pages = [open_src(u) for u, _ in srcs]
        tids = [tab_id(u) for u, _ in srcs]
        starts = ctl.evaluate("""async (list) => Promise.all(list.map(([tab, target]) => chrome.runtime.sendMessage({type: 'ferry:start', sourceTabId: tab, target})))""", [[t, tg] for t, (_, tg) in zip(tids, srcs)])
        R['concurrent_starts'] = starts
        jobs = [wait_job(s.get('jobId')) if s.get('jobId') else None for s in starts]
        R['concurrent_jobs'] = [{'status': j and j['status'], 'error': j and j.get('error'), 'title': j and j['title'], 'target': j and j['targetPlatform'], 'format': j and (j.get('report') or {}).get('target', {}).get('format')} for j in jobs]
        got = {}
        for (name, url), job in zip([('chatgpt', 'https://chatgpt.com/'), ('claude', 'https://claude.ai/'), ('deepseek', 'https://chat.deepseek.com/')], jobs):
            got[name] = read_target(name, url, job)
        R['targets'] = got
        for pg in pages:
            pg.close()

        print('[e2e] section 2', flush=True)
        # 2. Zip refused by type: Kimi gets a Markdown transcript plus files alongside.
        g = open_src('https://gemini.google.com/app/0000000000000abc')
        s = send({'type': 'ferry:start', 'sourceTabId': tab_id('https://gemini.google.com/app/0000000000000abc'), 'target': 'kimi'})
        j = wait_job(s.get('jobId'))
        kp = next((x for x in ctx.pages if x.url.startswith('https://www.kimi.com/')), None)
        R['kimi'] = {'start': s, 'status': j and j['status'], 'report': j and j.get('report'), 'files': kp and [f['name'] for f in kp.evaluate('window.__files')]}
        g.close()

        print('[e2e] section 3', flush=True)
        # 3. The site rejects the upload (Doubao mock shows 上传失败): text fallback, files undelivered.
        a = open_src('https://yuanbao.tencent.com/chat/a2')
        s = send({'type': 'ferry:start', 'sourceTabId': tab_id('https://yuanbao.tencent.com/chat/a2'), 'target': 'doubao'})
        j = wait_job(s.get('jobId'))
        dp = next((x for x in ctx.pages if x.url.startswith('https://www.doubao.com/')), None)
        R['doubao'] = {'status': j and j['status'], 'report': j and j.get('report'), 'composer': dp and dp.evaluate("document.getElementById('composer').innerText")}
        a.close()

        print('[e2e] section 4', flush=True)
        # 4. A long chat stops at the length check (a window opens), nothing is delivered.
        l = open_src('https://yuanbao.tencent.com/chat/long')
        before = len(ctx.pages)
        s = send({'type': 'ferry:start', 'sourceTabId': tab_id('https://yuanbao.tencent.com/chat/long'), 'target': 'chatgpt'})
        ctl.wait_for_timeout(1200)
        check_page = next((x for x in ctx.pages if '#/transfer' in x.url), None)
        R['long'] = {'start': s, 'opened_check': bool(check_page)}
        if check_page:
            check_page.set_viewport_size({'width': 1100, 'height': 900})
            check_page.wait_for_timeout(800)
            check_page.screenshot(path='/tmp/ferry-e2e-length.png', full_page=True)
            R['long']['banner'] = check_page.evaluate("document.querySelector('.banner') ? document.querySelector('.banner').innerText : ''")
            check_page.close()
        l.close()

        print('[e2e] section 5', flush=True)
        # 5. Retry a finished job reuses its frozen snapshot; claim twice is refused.
        first = R['concurrent_starts'][0].get('jobId')
        r = send({'type': 'ferry:retry', 'jobId': first})
        R['retry'] = {'r': r}
        if r.get('jobId'):
            jj = wait_job(r['jobId'])
            R['retry']['status'] = jj and jj['status']
            R['retry']['retryOf'] = jj and jj.get('retryOf')
        R['claim_again'] = send({'type': 'ferry:claim', 'jobId': first, 'platform': 'chatgpt'})

        print('[e2e] section 6', flush=True)
        # 6. History in IndexedDB.
        R['history'] = ctl.evaluate("""async () => new Promise((ok) => { const o = indexedDB.open('ferry'); o.onsuccess = () => { const tx = o.result.transaction(['records', 'blobs'], 'readonly'); const a = tx.objectStore('records').getAll(); const b = tx.objectStore('blobs').count(); tx.oncomplete = () => ok({records: a.result.map(r => ({id: r.id, msgs: r.messageCount, lastTarget: r.lastTarget, outcome: r.lastOutcome})), blobs: b.result}); }; })""")
        R['downloads'] = downloads

        print('[e2e] section 6b', flush=True)
        # 6b. Cancel right after start: the job stays cancelled, the page is refused, a late report changes nothing.
        cx = open_src('https://yuanbao.tencent.com/chat/a1')
        s = send({'type': 'ferry:start', 'sourceTabId': tab_id('https://yuanbao.tencent.com/chat/a1'), 'target': 'claude'})
        cancel = send({'type': 'ferry:cancel', 'jobId': s.get('jobId')}) if s.get('jobId') else None
        ctl.wait_for_timeout(5000)
        fix_tabs()
        ctl.wait_for_timeout(3000)
        jc = ctl.evaluate("async (id) => (await chrome.storage.local.get('ferryJob:' + id))['ferryJob:' + id]", s.get('jobId'))
        late = send({'type': 'ferry:report', 'jobId': s.get('jobId'), 'report': {'version': 1, 'source': {}, 'archive': {}, 'target': {'platform': 'claude', 'attachments': [], 'tried': [], 'fileState': 'none', 'promptPlaced': True, 'format': 'paste'}}})
        jc2 = ctl.evaluate("async (id) => (await chrome.storage.local.get('ferryJob:' + id))['ferryJob:' + id]", s.get('jobId'))
        R['cancel'] = {'start': s, 'cancel': cancel, 'status': jc and jc['status'], 'claimed': jc and jc.get('claimedAt'), 'after_late_report': jc2 and jc2['status'], 'claim': send({'type': 'ferry:claim', 'jobId': s.get('jobId'), 'platform': 'claude'})}
        cx.close()

        print('[e2e] section 6c', flush=True)
        # 6c. "Keep no history": the transfer works, then no conversation copy is left anywhere.
        sw.evaluate("async () => { const k = 'ferrySettings'; const cur = (await chrome.storage.local.get(k))[k] || {}; await chrome.storage.local.set({[k]: {...cur, retention: 'none'}}); }")
        send({'type':'ferry:retention'})
        R['no_retries'] = ctl.evaluate("async () => !Object.keys(await chrome.storage.local.get(null)).some(k => k.startsWith('ferrySnap:'))")
        big = open_src('https://yuanbao.tencent.com/chat/long')
        pending = send({'type':'ferry:start', 'sourceTabId':tab_id(big.url), 'target':'chatgpt'})
        key = pending['recordId']
        check_window = next(x for x in ctx.pages if '#/transfer' in x.url)
        check_window.locator('.banner').first.wait_for(timeout=12000)
        check_window.close()
        ctl.wait_for_function("""async key => {
          const db = await new Promise(ok => { const o = indexedDB.open('ferry'); o.onsuccess = () => ok(o.result) });
          const missing = await new Promise(ok => { const q = db.transaction('snapshots').objectStore('snapshots').get(key); q.onsuccess = () => ok(!q.result) });
          db.close(); return missing;
        }""", arg=key, timeout=8000)
        R['draft_clean'] = key.startswith('draft/')
        big.close()
        nh = open_src('https://yuanbao.tencent.com/chat/c1')
        s = send({'type': 'ferry:start', 'sourceTabId': tab_id('https://yuanbao.tencent.com/chat/c1'), 'target': 'deepseek'})
        jn = wait_job(s.get('jobId'))
        left = ctl.evaluate("async (id) => { const all = await chrome.storage.local.get(null); return {snap: ('ferrySnap:' + id) in all, stages: Object.keys(all).filter(k => k.startsWith('ferryStage:')).length}; }", s.get('jobId'))
        rec = ctl.evaluate("""async () => new Promise((ok) => { const o = indexedDB.open('ferry'); o.onsuccess = () => { const r = o.result.transaction('records').objectStore('records').get('yuanbao:c1'); r.onsuccess = () => ok(!!r.result); }; })""")
        R['no_history'] = {'status': jn and jn['status'], 'snapshot_left': left['snap'], 'stages_left': left['stages'], 'record_left': rec}
        sw.evaluate("async () => { const k = 'ferrySettings'; const cur = (await chrome.storage.local.get(k))[k] || {}; await chrome.storage.local.set({[k]: {...cur, retention: '30d'}}); }")
        nh.close()

        print('[e2e] section 6d', flush=True)
        # 6d. "Clear transfer history": no record, text, file, search entry or transfer copy is left; projects stay.
        ctl.evaluate("""async () => new Promise((ok) => { const o = indexedDB.open('ferry'); o.onsuccess = () => { const tx = o.result.transaction('projects', 'readwrite'); tx.objectStore('projects').put({id: 'p-e2e', name: 'Keep me', recordIds: []}, 'p-e2e'); tx.oncomplete = () => ok(true); }; })""")
        R['purge'] = send({'type': 'ferry:purge', 'scope': 'history'})
        R['after_purge'] = ctl.evaluate("""async () => { const all = await chrome.storage.local.get(null);
          const db = await new Promise((ok) => { const o = indexedDB.open('ferry'); o.onsuccess = () => ok(o.result); });
          const count = (st) => new Promise((ok) => { const r = db.transaction(st).objectStore(st).count(); r.onsuccess = () => ok(r.result); });
          return { snapshots: Object.keys(all).filter(k => k.startsWith('ferrySnap:')).length, records: await count('records'), idbSnapshots: await count('snapshots'), blobs: await count('blobs'), search: await count('search'), projects: await count('projects') }; }""")

        print('[e2e] section 7', flush=True)
        # 7. Screenshots of the extension pages.
        for route, name in [('#/history', 'history'), ('#/settings', 'settings'), ('#/projects', 'projects'), ('#/viewer', 'viewer'), ('#/tools', 'tools'), ('#/memory', 'memory')]:
            pg = ctx.new_page()
            pg.set_viewport_size({'width': 1280, 'height': 860})
            pg.goto(f'chrome-extension://{ext}/app.html{route}')
            pg.wait_for_timeout(700)
            pg.screenshot(path=f'/tmp/ferry-app-{name}.png')
            pg.close()
        rec_id = (R['history']['records'] or [{}])[0].get('id')
        if rec_id:
            pg = ctx.new_page()
            pg.set_viewport_size({'width': 1280, 'height': 860})
            pg.goto(f'chrome-extension://{ext}/app.html#/view?record={rec_id}')
            pg.wait_for_timeout(700)
            pg.screenshot(path='/tmp/ferry-app-view.png')
            pg.close()
        ctx.close()
    return R


if __name__ == '__main__':
    out = run()
    json.dump(out, open('/tmp/ferry-e2e-transfer.json', 'w'), ensure_ascii=False, indent=1, default=str)
    ok = True

    def check(cond, what):
        global ok
        print(('PASS ' if cond else 'FAIL ') + what)
        ok = ok and bool(cond)

    t = out['targets']
    check(all(s.get('ok') and s.get('jobId') for s in out['concurrent_starts']), 'three transfers started at once, each with its own job')
    check([j['status'] for j in out['concurrent_jobs']] == ['ready', 'ready', 'ready'], 'all three jobs finished (%s)' % [j['status'] for j in out['concurrent_jobs']])
    check(t['chatgpt'] and 'ALPHA' in t['chatgpt'].get('zip_text', '') and 'CHARLIE' not in t['chatgpt'].get('zip_text', '') and 'GEMINI-B' not in t['chatgpt'].get('zip_text', ''), 'ChatGPT got A and only A')
    check(t['claude'] and 'GEMINI-B' in t['claude'].get('zip_text', '') and 'ALPHA' not in t['claude'].get('zip_text', ''), 'Claude got B and only B')
    check(t['deepseek'] and 'CHARLIE' in t['deepseek']['composer'] and 'ALPHA' not in t['deepseek']['composer'], 'DeepSeek got C and only C (as text: no upload control)')
    check(t['claude'] and t['claude']['composer'].startswith('MY OWN DRAFT'), 'an existing draft in the composer was kept above Ferry\'s text')
    check(t['claude'] and any(n.endswith('duetfolio-improvements.zip') for n in t['claude'].get('zip', [])), 'the Gemini-generated zip travelled inside the archive')
    dj = next(j for j in out['concurrent_jobs'] if j['target'] == 'deepseek')
    check(dj['format'] == 'paste', 'DeepSeek mock without an upload control received text')
    k = out['kimi']
    kr = (k['report'] or {}).get('target', {})
    check(kr.get('format') == 'transcript-md' and any(f.endswith('.md') for f in (k['files'] or [])), 'Kimi mock refusing zip got a Markdown transcript')
    check(any(a['state'] == 'undelivered' and a['reason'] == 'not-accepted-type' for a in kr.get('attachments', [])), 'a file type the target refuses is reported as not delivered, with the reason')
    d = (out['doubao']['report'] or {}).get('target', {})
    check(d.get('format') == 'paste' and (d.get('error') or {}).get('code') == 'UPLOAD_REJECTED', 'a rejected upload falls back to text and says why')
    check(all(a['state'] == 'undelivered' for a in d.get('attachments', [])) and len(d.get('attachments', [])) > 0, 'after a rejected upload no attachment is reported as delivered')
    check(out['long']['start'].get('needsConfirm') and out['long']['opened_check'], 'a long chat stops at the length check before anything is sent')
    check(out['retry'].get('status') == 'ready' and out['retry'].get('retryOf'), 'retry runs a new job on the same frozen snapshot')
    check(out['claim_again'] == {'ok': False, 'code': 'ALREADY_DELIVERED'}, 'a second claim on a delivered job is refused')
    recs = out['history']['records']
    check(len(recs) >= 5 and any(r['lastTarget'] == 'claude' for r in recs), 'history is stored in IndexedDB with where each chat went (%d records)' % len(recs))
    check(out['downloads'] == [], 'no real download was triggered while reading Gemini file cards')
    c = out['cancel']
    check(c['status'] == 'cancelled' and c['after_late_report'] == 'cancelled' and c['claim'].get('code') == 'TRANSFER_CANCELLED', 'a cancelled transfer stays cancelled: the page is refused and a late report changes nothing')
    nh = out['no_history']
    check(nh['status'] == 'ready' and not nh['snapshot_left'] and nh['stages_left'] == 0 and not nh['record_left'], 'with "keep no history" the transfer works and no copy of the chat is left behind')
    check(out['no_retries'], 'no history disables retries of older transfers')
    check(out['draft_clean'], 'closing the length check deletes the temporary unindexed conversation')
    ap = out['after_purge']
    check(out['purge'].get('ok') and ap['snapshots'] == 0 and ap['records'] == 0 and ap['idbSnapshots'] == 0 and ap['blobs'] == 0 and ap['search'] == 0 and ap['projects'] >= 1, 'clearing history leaves no record, text, file, search entry or transfer copy, and keeps projects (%s)' % ap)
    sys.exit(0 if ok else 1)
