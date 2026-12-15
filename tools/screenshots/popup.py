"""Screenshots of the popup's real render code in each state. npm run build:extension first (for icons)."""
import functools, http.server, os, subprocess, sys, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/popup-shots'
SRV = os.path.join(ROOT, 'apps/extension/.output/chrome-mv3')
subprocess.check_call(['npx', 'esbuild', 'tools/screenshots/popup-states.ts', '--bundle', '--format=iife', f'--outfile={SRV}/__states.js', '--log-level=warning'], cwd=ROOT)
open(f'{SRV}/__shot.html', 'w').write('<!doctype html><meta charset="utf-8"><body><script src="__states.js"></script></body>')
h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=SRV)
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), h)
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{srv.server_address[1]}'
os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 392, 'height': 600}, device_scale_factor=2)
    pg.goto(base + '/__shot.html')
    names = pg.evaluate('__states')
    for n in names:
        pg.goto(base + '/__shot.html')
        pg.evaluate(f'__render({n!r})')
        pg.wait_for_timeout(1400)
        pg.locator('.ferry').screenshot(path=os.path.join(OUT, f'popup-{n}.png'))
    b.close()
os.remove(f'{SRV}/__states.js'); os.remove(f'{SRV}/__shot.html')
srv.shutdown()
print('\n'.join(names))
