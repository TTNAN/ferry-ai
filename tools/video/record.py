"""Frame-exact recorder: real Chromium rendering at fixed time steps (virtual clock), screenshots → frames.

  record.py STORY.json OUTDIR [start_frame] [end_frame]

STORY.json: {url, width, height, scale, fps, seconds, theme?, extension?: path, events: [[t, "js"]...],
             scroll: [[t, "selector"|"bottom"|"top"|px] ...]}  scroll keyframes are eased between.
"""
import json, os, sys, math
from playwright.sync_api import sync_playwright
story = json.load(open(sys.argv[1])); out = sys.argv[2]
os.makedirs(out, exist_ok=True)
fps = story.get('fps', 60); total = int(story['seconds'] * fps)
start = int(sys.argv[3]) if len(sys.argv) > 3 else 0
end = int(sys.argv[4]) if len(sys.argv) > 4 else total
clock = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'clock.js')).read()
ease = lambda x: 4 * x ** 3 if x < .5 else 1 - (-2 * x + 2) ** 3 / 2
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars'])
    pg = b.new_page(viewport={'width': story['width'], 'height': story['height']}, device_scale_factor=story.get('scale', 1), is_mobile=story.get('mobile', False), has_touch=story.get('mobile', False))
    if story.get('theme'): pg.add_init_script(f"localStorage.setItem('ferry-theme','{story['theme']}')")
    pg.add_init_script(clock)
    pg.goto(story['url'], wait_until='load')
    pg.evaluate('document.fonts.ready')
    # resolve scroll keyframes to pixel positions once
    keys = []
    for t, target in story.get('scroll', []):
        if isinstance(target, (int, float)): y = target
        elif target == 'top': y = 0
        elif target == 'bottom': y = pg.evaluate('document.documentElement.scrollHeight - innerHeight')
        else: y = pg.evaluate(f"(() => {{ const e = document.querySelector('{target}'); return e.getBoundingClientRect().top + scrollY - 64; }})()")
        keys.append((t, y))
    def scroll_at(t):
        if not keys: return None
        prev = (0, 0)
        for k in keys:
            if t < k[0]:
                # hold at prev until 1.4 s before the next key, then ease over 1.4 s
                d = 1.4; s0 = max(prev[0], k[0] - d)
                if t <= s0: return prev[1]
                return prev[1] + (k[1] - prev[1]) * ease((t - s0) / (k[0] - s0))
            prev = k
        return prev[1]
    events = sorted(story.get('events', []), key=lambda e: e[0]); ei = 0
    step = 1000 / fps
    for f in range(end):
        t = f / fps
        while ei < len(events) and events[ei][0] <= t:
            try: pg.evaluate(events[ei][1])
            except Exception as e: print('event failed', events[ei][0], e, flush=True)
            ei += 1
        y = scroll_at(t)
        if y is not None: pg.evaluate(f'window.scrollTo(0, {y:.1f})')
        pg.evaluate(f'window.__ferrySkipDraw = {"true" if f < start - 2 else "false"}; __clock.step({step})')
        if f >= start:
            pg.screenshot(path=os.path.join(out, f'f{f:05d}.jpg'), type='jpeg', quality=93, timeout=120000)
            if f % 120 == 0: print('frame', f, flush=True)
    b.close()
print('done', start, end)
