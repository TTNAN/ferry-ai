// Writes the platform table into README.md / README_EN.md between <!-- platforms:start --> and <!-- platforms:end -->,
// from the same capability list the extension and the website use. `--check` fails when a README is out of date.
import { readFileSync, writeFileSync } from 'node:fs';
import { PLATFORMS } from '../../apps/extension/lib/platforms';

const V = { zh: { tested: '真实账号已验证', guest: '访客模式', untested: '未验证' }, en: { tested: 'real account', guest: 'guest only', untested: 'not verified' } } as const;
function table(lang: 'zh' | 'en'): string {
  const zh = lang === 'zh';
  const cap = (c: string) => (c === 'api' ? (zh ? '网页接口' : 'web API') : c === 'hybrid' ? (zh ? '接口 + 页面兜底' : 'API + page fallback') : zh ? '仅页面' : 'page only');
  const yn = (b: boolean | string) => (b === 'one' ? (zh ? '一条可见' : 'one visible') : b ? '✓' : '—');
  const head = zh ? '| 平台 | 读取方式 | 附件 | 分支 | 真实验证（读取 / 放入） | 已知限制 |\n|---|---|---|---|---|---|' : '| Platform | Reads via | Files | Branches | Real-site check (read / place) | Known limits |\n|---|---|---|---|---|---|';
  const rows = PLATFORMS.map((p) => `| ${p.name[lang]} | ${cap(p.caps.capture)} | ${yn(p.caps.attachments)} | ${yn(p.caps.branches)} | ${V[lang][p.caps.verification.capture]} / ${V[lang][p.caps.verification.deliver]} | ${p.caps.limits[lang]} |`);
  return `${head}\n${rows.join('\n')}`;
}
let stale = false;
for (const [file, lang] of [['README.md', 'zh'], ['README_EN.md', 'en']] as const) {
  const path = new URL(`../../${file}`, import.meta.url);
  const src = readFileSync(path, 'utf8');
  const next = src.replace(/<!-- platforms:start -->[\s\S]*?<!-- platforms:end -->/, `<!-- platforms:start -->\n${table(lang)}\n<!-- platforms:end -->`);
  if (next !== src) { stale = true; if (!process.argv.includes('--check')) writeFileSync(path, next); }
}
if (process.argv.includes('--check') && stale) { console.error('README platform tables are out of date: run npm run docs:platforms'); process.exit(1); }
