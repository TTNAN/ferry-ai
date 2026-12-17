"""Visual and layout checks for the built website (apps/website/dist).

Serves dist locally, opens every page at widths 320-2560 in English and
Chinese, checks for horizontal overflow, text overflowing its box, empty or
broken internal links, the plain-link language switch (Chinese at /, English at /en/), the skip link and the
favicon, and saves screenshots. Also renders the Open Graph images into
apps/website/public (rebuild afterwards to copy them into dist). Run after `npm run build -w apps/website`:

    python3 tools/website/check.py [--shots DIR] [--no-og]   (CHROME_PATH=... to use a specific browser)
"""
import functools, http.server, json, os, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIST = os.path.join(ROOT, 'apps/website/dist')
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else '/tmp/site-shots'
WIDTHS = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920, 2560]
PAGES = ['/', '/en/', '/install/', '/en/install/', '/404.html']


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=DIST)
    handler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_address[1]}'


OVERFLOW_JS = """() => {
  const doc = document.documentElement;
  const out = { hscroll: doc.scrollWidth > doc.clientWidth + 1, clipped: [] };
  for (const el of document.querySelectorAll('h1,h2,h3,p,a,button,summary,li,dd,b,span')) {
    if (!el.offsetParent || el.closest('.sr,.skip')) continue;
    const r = el.getBoundingClientRect();
    if (r.right > innerWidth + 1 && getComputedStyle(el).position !== 'fixed') out.clipped.push((el.className || el.tagName) + ': ' + (el.textContent || '').trim().slice(0, 40));
  }
  out.clipped = out.clipped.slice(0, 5);
  return out;
}"""


def og(page, base, lang):
    """Open Graph image: the real hero, rendered at 1200x630, committed under public/."""
    page.set_viewport_size({'width': 1200, 'height': 630})
    page.goto(base + ('/en/' if lang == 'en' else '/'))
    page.add_style_tag(content='nav{display:none}.hero{padding-top:70px}.hero .ctas,.hero .meta{display:none}')
    page.wait_for_timeout(500)
    page.screenshot(path=os.path.join(ROOT, f'apps/website/public/og-{lang}.png'))


LINKS_JS = """() => [...document.querySelectorAll('a')].map(a => ({href: a.getAttribute('href'), text: a.textContent.trim().slice(0, 30)}))"""


def main():
    import urllib.request
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    os.makedirs(SHOTS, exist_ok=True)
    srv, base = serve()
    problems, links = [], []
    with sync_playwright() as p:
        exe = os.environ.get('CHROME_PATH')
        b = p.chromium.launch(executable_path=exe, args=['--no-sandbox']) if exe else p.chromium.launch()
        ctx = b.new_context(color_scheme='dark', reduced_motion='reduce')
        page = ctx.new_page()
        if '--no-og' not in sys.argv:
            for lang in ['en', 'zh']:
                og(page, base, lang)
        pg = ctx.new_page()
        for path in PAGES:
            for w in WIDTHS:
                pg.set_viewport_size({'width': w, 'height': 900})
                pg.goto(base + path)
                pg.wait_for_timeout(120)
                r = pg.evaluate(OVERFLOW_JS)
                if r['hscroll'] or r['clipped']:
                    problems.append({'page': path, 'width': w, **r})
                if path in ('/', '/en/') and w in (375, 1024, 1440):
                    pg.screenshot(path=os.path.join(SHOTS, f"{'en' if path.startswith('/en') else 'zh'}-{w}.png"), full_page=True)
            for l in pg.evaluate(LINKS_JS):
                h = l['href'] or ''
                if not h or h == '#':
                    problems.append({'page': path, 'empty_link': l['text']})
                elif h.startswith('/') and '#' not in h.split('/')[-1][:1]:
                    target = h.split('#')[0]
                    try:
                        opener.open(base + target).read(1)
                    except Exception as e:
                        problems.append({'page': path, 'broken': h, 'error': str(e)})
                links.append(h)
        # Language switch works by plain links, with or without JavaScript: Chinese at /, English at /en/.
        pg.set_viewport_size({'width': 390, 'height': 844})
        pg.goto(base + '/')
        pg.click('a.lang')
        to_en = pg.url.endswith('/en/')
        pg.click('a.lang')
        to_zh = pg.url == base + '/'
        # Keyboard: the first Tab lands on the skip link, which becomes visible.
        pg.set_viewport_size({'width': 1280, 'height': 900})
        pg.goto(base + '/')
        pg.keyboard.press('Tab')
        skip = pg.evaluate("document.activeElement.className + '|' + document.activeElement.getBoundingClientRect().top")
        icon = pg.evaluate("document.querySelector('link[rel=icon]')?.getAttribute('href') || ''")
        b.close()
    srv.shutdown()
    downloads = sorted({h for h in links if '/releases/download/' in h})
    report = {'problems': problems, 'lang_switch': [to_zh, to_en], 'skip_link': skip, 'favicon': icon, 'downloads': downloads}
    json.dump(report, open(os.path.join(SHOTS, 'report.json'), 'w'), indent=1, ensure_ascii=False)
    print(json.dumps(report, indent=1, ensure_ascii=False)[:3000])
    ok = not problems and to_zh and to_en and skip.startswith('skip') and icon
    print('PASS' if ok else 'FAIL')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
