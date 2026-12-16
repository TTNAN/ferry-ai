"""Screenshot the built site with WebGL (SwiftShader). Usage: shot.py W H URL OUT [wait_ms] [theme] [scroll_selector|bottom]"""
import sys
from playwright.sync_api import sync_playwright
w, h, url, out = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3], sys.argv[4]
wait = int(sys.argv[5]) if len(sys.argv) > 5 else 4000
theme = sys.argv[6] if len(sys.argv) > 6 else ''
scroll = sys.argv[7] if len(sys.argv) > 7 else ''
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': w, 'height': h})
    logs = []
    pg.on('pageerror', lambda e: logs.append('ERR ' + str(e)))
    if theme:
        pg.add_init_script(f"localStorage.setItem('ferry-theme','{theme}')")
    pg.goto(url)
    pg.wait_for_timeout(1200)
    if scroll == 'bottom':
        pg.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)')
    elif scroll:
        pg.evaluate(f"document.querySelector('{scroll}').scrollIntoView({{block:'start'}})")
    pg.wait_for_timeout(wait)
    print(pg.evaluate("document.documentElement.className + ' q=' + (document.documentElement.dataset.quality || '')"), logs[:5])
    pg.screenshot(path=out)
    b.close()
