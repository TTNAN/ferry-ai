"""Screenshots of the extension's own pages (welcome, history, projects, settings) with the real build. npm run build:extension first."""
import os, sys, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
EXT = os.path.join(ROOT, 'apps/extension/.output/chrome-mv3')
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/app-shots'
os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel='chromium', headless=True,
        args=[f'--disable-extensions-except={EXT}', f'--load-extension={EXT}', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
        viewport={'width': 1280, 'height': 820}, device_scale_factor=1)
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
    eid = sw.url.split('/')[2]
    base = f'chrome-extension://{eid}/app.html'
    pg = ctx.new_page()
    def shot(name, hash_, theme='dark', lang='zh', prep=None, wait=900):
        pg.goto(base + '#/history'); pg.wait_for_timeout(300)
        pg.evaluate("([t,l]) => chrome.storage.local.get('ferrySettings').then(g => chrome.storage.local.set({ferrySettings: {...(g.ferrySettings||{}), theme: t, lang: l, onboarded: true}}))", [theme, lang])
        pg.goto(base + hash_); pg.reload(); pg.wait_for_timeout(wait)
        if prep: prep(); pg.wait_for_timeout(500)
        pg.screenshot(path=os.path.join(OUT, name + '.png'))
    # some sample history so the pages are not empty
    pg.goto(base + '#/history'); pg.wait_for_timeout(500)
    shot('welcome-1-dark-zh', '#/welcome')
    shot('welcome-2-dark-zh', '#/welcome', prep=lambda: pg.click('[data-act="wl-next"]'))
    def step3():
        pg.click('[data-act="wl-next"]'); pg.wait_for_timeout(300); pg.click('[data-act="wl-next"]'); pg.wait_for_timeout(300); pg.click('[data-act="wl-play"]'); pg.wait_for_timeout(2600)
    shot('welcome-3-light-en', '#/welcome', theme='light', lang='en', prep=step3)
    shot('history-dark-zh', '#/history')
    shot('projects-light-zh', '#/projects', theme='light')
    shot('settings-dark-zh', '#/settings')
    ctx.close()
print('ok')
