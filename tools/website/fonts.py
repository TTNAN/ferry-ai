"""Subset the Chinese web fonts to the characters the built site uses.

Run after changing any Chinese text on the website:
    npm run build:website && python3 tools/website/fonts.py [FONT_DIR] && npm run build:website
FONT_DIR holds NotoSerifSC.ttf and NotoSansSC.ttf (default ~/.fonts). Needs fonttools + brotli.
Latin fonts (Instrument Serif, Inter) are committed whole and are not touched.
"""
import glob, html, os, re, sys
from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIST = os.path.join(ROOT, 'apps/website/dist')
OUT = os.path.join(ROOT, 'apps/website/public/fonts')
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/.fonts')

text = ''
for f in glob.glob(os.path.join(DIST, '**/*.html'), recursive=True):
    s = open(f, encoding='utf-8').read()
    s = re.sub(r'<style>.*?</style>', '', s, flags=re.S)  # inline scripts stay: the download buttons write Chinese labels
    text += html.unescape(re.sub(r'<[^>]+>', ' ', s))
# Chinese the hero demo writes into the page (its zh strings are the first argument of T(...)).
text += ''.join(re.findall(r"T\('([^']*)'", open(os.path.join(ROOT, 'apps/website/src/demo.ts'), encoding='utf-8').read()))
# ASCII + common CJK punctuation, so small edits do not fall back mid-sentence.
chars = set(text) | set(chr(c) for c in range(0x20, 0x7f)) | set('，。、：；？！“”‘’（）《》·…—「」')
chars = ''.join(sorted(c for c in chars if not c.isspace()))
for src, name in (('NotoSerifSC.ttf', 'serif-sc'), ('NotoSansSC.ttf', 'sans-sc')):
    opts = subset.Options(); opts.flavor = 'woff2'; opts.layout_features = ['*']
    font = subset.load_font(os.path.join(SRC, src), opts)
    sub = subset.Subsetter(opts); sub.populate(text=chars); sub.subset(font)
    path = os.path.join(OUT, f'{name}.woff2')
    subset.save_font(font, path, opts)
    print(name, len(chars), 'chars', os.path.getsize(path) // 1024, 'KB')
