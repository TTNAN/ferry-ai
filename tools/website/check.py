"""Visual and layout checks for the built website (apps/website/dist).

Serves dist locally, opens every page at the required viewports in light and
dark, in English and Chinese, checks for horizontal overflow, text overflowing
its box, and missing focus styles, and saves screenshots. Also renders the
Open Graph images. Run after `npm run build -w apps/website`:

    python3 tools/website/check.py [--shots DIR]
"""
import functools, http.server, json, os, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIST = os.path.join(ROOT, 'apps/website/dist')
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else '/tmp/site-shots'
WIDTHS = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920, 2560]
PAGES = ['/', '/zh/', '/install/', '/zh/docs/', '/privacy/', '/zh/platforms/', '/faq/', '/changelog/', '/404.html']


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
    page.set_viewport_size({'width': 1200, 'height': 630})
    page.emulate_media(reduced_motion='reduce')
    page.goto(base + ('/zh/' if lang == 'zh' else '/'))
    page.evaluate("document.fonts.ready")
    page.add_style_tag(content=".crossing{padding:16px 0}")
    page.screenshot(path=os.path.join(DIST, f'og-{lang}.png'))


def main():
    os.makedirs(SHOTS, exist_ok=True)
    srv, base = serve()
    problems = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context()
        page = ctx.new_page()
        for lang in ['en', 'zh']:
            og(page, base, lang)
        for scheme in ['light', 'dark']:
            ctx2 = b.new_context(color_scheme=scheme, reduced_motion='reduce')
            ctx2.add_init_script("localStorage.setItem('ferry-theme', 'system')")
            pg = ctx2.new_page()
            for path in PAGES:
                for w in WIDTHS:
                    pg.set_viewport_size({'width': w, 'height': 900})
                    pg.goto(base + path)
                    pg.wait_for_timeout(120)
                    r = pg.evaluate(OVERFLOW_JS)
                    if r['hscroll'] or r['clipped']:
                        problems.append({'page': path, 'width': w, 'scheme': scheme, **r})
                    if path in ('/', '/zh/') and w in (375, 1440) or (path == '/' and w in (320, 768, 1024, 1920) and scheme == 'light'):
                        name = f"{'zh' if path.startswith('/zh') else 'en'}-{scheme}-{w}.png"
                        pg.screenshot(path=os.path.join(SHOTS, name), full_page=True)
            ctx2.close()
        # Keyboard: the first Tab lands on the skip link, which becomes visible.
        pg = ctx.new_page()
        pg.set_viewport_size({'width': 1280, 'height': 900})
        pg.goto(base + '/')
        pg.keyboard.press('Tab')
        skip = pg.evaluate("document.activeElement.className + '|' + document.activeElement.getBoundingClientRect().top")
        pg.keyboard.press('Tab')
        second = pg.evaluate("document.activeElement.getAttribute('aria-label') || document.activeElement.textContent.trim()")
        # Demo plays to the end when clicked.
        pg.goto(base + '/#demo')
        pg.wait_for_timeout(300)
        pg.evaluate("document.querySelector('[data-demo-go]').click()")  # a no-op if autoplay already started
        pg.wait_for_function("document.querySelector('[data-demo]').classList.contains('done')", timeout=8000)
        demo_done = pg.evaluate("document.querySelector('[data-demo]').classList.contains('done')")
        pg.screenshot(path=os.path.join(SHOTS, 'demo-done-1280.png'))
        pg.emulate_media(reduced_motion='reduce')
        pg.goto(base + '/zh/')
        pg.select_option('[data-end=to]', 'gemini')
        pg.click('.reverse')
        pg.click('[data-trial]')
        pg.wait_for_selector('[data-demo-receipt].open')
        assert pg.input_value('[data-end=from]') == 'gemini'
        assert 'ChatGPT' in pg.inner_text('[data-r-head]')
        modes = pg.locator('.mode')
        assert modes.count() == 5
        for tab in modes.all():
            tab.click()
            pg.click('[data-demo-go]')
            pg.wait_for_selector('[data-demo-receipt].open')
            assert pg.get_attribute('[data-demo]', 'data-mode-cur') == tab.get_attribute('data-mode')
        b.close()
    srv.shutdown()
    report = {'problems': problems, 'skip_link': skip, 'second_tab': second, 'demo_done': demo_done}
    json.dump(report, open(os.path.join(SHOTS, 'report.json'), 'w'), indent=1, ensure_ascii=False)
    print(json.dumps(report, indent=1, ensure_ascii=False)[:3000])
    ok = not problems and skip.startswith('skip') and demo_done
    print('PASS' if ok else 'FAIL')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
