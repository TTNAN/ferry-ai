# Testing

## What runs where

| Command | What it covers | Real sites? |
|---|---|---|
| `npm test` | Unit tests for every package (core format, reader limits, exporters, adapters on recorded data, jobs and concurrency, delivery fallback and states, selection/compaction/length, errors, storage with fake IndexedDB, migration, retention, search, privacy scan, imports) and extension libs (settings, messages, i18n, popup and receipt rendering) | no |
| `npm run typecheck` + `npx tsc --noEmit -p apps/extension/.wxt/tsconfig.json` | Types for packages and the extension | no |
| `npm run e2e` (`tools/e2e/transfer.py`) | The built Chrome extension in Chromium against **simulated** pages at the real URLs: A/B/C concurrent transfers reach the right tabs, draft kept, zip refused → Markdown + files, rejected upload → text, long chat → length check, retry, claim-once, IndexedDB history, no stray downloads | **no — simulated pages** |
| `tools/e2e/capture.py` | Older capture-only checks (Gemini history RPC on recorded responses, file cards) | no |
| `npm run check:website` | Website at 320–2560 px, light/dark, en/zh: horizontal overflow, clipped text, skip link, route reversal and all five demo outcomes | n/a |
| Lighthouse (manual, see PR) | Website performance, accessibility, best practices, SEO | n/a |

Simulated-page results never count as real-site verification. The platform table marks real checks separately.

## Real-account checklist (not done yet)

For each platform as **source**: signed in, a chat with an uploaded file, an image and (where possible) a regenerated answer → capture → receipt counts match the page.

For each platform as **target**: signed in → transfer from another platform → archive attached without error, prompt in the box, draft kept, nothing sent; then signed out → falls back to text, files reported as not delivered.

| Platform | Source, signed in | Target, signed in | Target, signed out |
|---|---|---|---|
| ChatGPT | ☐ | ☐ | ☐ |
| Claude | ☐ | ☐ | ☐ |
| Gemini | ☐ (guest read done 2026-12-08) | ☐ | ☐ |
| DeepSeek | ☐ | ☐ | ☐ |
| Kimi | ☐ | ☐ | ☑ guest (2026-12-08, 0.1.x) |
| Doubao | ☐ | ☐ | ☐ |
| Yuanbao | ☐ (guest read done) | ☐ | ☐ |
| Grok | ☐ | ☐ | ☐ |

Browsers: Chrome and Edge share the build; Firefox uses the WXT Firefox build (Manifest V2 with an event-page background, Firefox 115+). The page hook that catches file-card downloads is Chrome/Edge only.
