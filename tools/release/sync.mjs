// Updates apps/website/release.json from the repository's published GitHub Releases.
// Only a non-draft, non-prerelease release with chrome/edge/firefox zips becomes "stable".
// Usage: node tools/release/sync.mjs   (GITHUB_TOKEN optional, for rate limits)
import { readFileSync, writeFileSync } from 'node:fs';
const path = new URL('../../apps/website/release.json', import.meta.url);
const cfg = JSON.parse(readFileSync(path, 'utf8'));
const repo = cfg.repo.replace('https://github.com/', '');
const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=20`, { headers: { Accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) } });
if (!res.ok) throw new Error(`GitHub API ${res.status}`);
const list = await res.json();
const pick = (rel, kind) => rel.assets.map((a) => a.name).find((n) => n.endsWith(`-${kind}.zip`));
const stable = list.find((r) => !r.draft && !r.prerelease && ['chrome', 'edge', 'firefox'].every((k) => pick(r, k)));
if (!stable) throw new Error('no published stable release with all three browser zips');
cfg.stable = { version: stable.tag_name.replace(/^v/, ''), tag: stable.tag_name, date: stable.published_at.slice(0, 10), assets: { chrome: pick(stable, 'chrome'), edge: pick(stable, 'edge'), firefox: pick(stable, 'firefox') } };
writeFileSync(path, JSON.stringify(cfg, null, 2) + '\n');
console.log(`stable = ${cfg.stable.tag} (${cfg.stable.date})`);
