<p align="center">
  <img src="docs/images/banner-en.png" alt="Ferry: Take this chat to another AI" width="100%">
</p>

<p align="center">
  <a href="https://github.com/TTNAN/ferry-ai/releases"><img src="https://img.shields.io/github/v/release/TTNAN/ferry-ai?label=download&color=0f9f91" alt="Release"></a>
  <img src="https://img.shields.io/badge/Chrome%20%C2%B7%20Edge%20%C2%B7%20Firefox-0b7f74" alt="Chrome · Edge · Firefox">
  <img src="https://img.shields.io/badge/processed%20locally-no%20Ferry%20servers-2dd4bf" alt="Processed locally · No Ferry servers">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-6b7280" alt="GPL-3.0"></a>
</p>

<p align="center"><a href="README.md">中文</a> · <b>English</b></p>

# Ferry

**Take this chat to another AI.**

> Latest version: **v0.3.0**. Download the Chrome, Edge and Firefox packages from [Releases](https://github.com/TTNAN/ferry-ai/releases/latest). The receipt is the source of truth for attachments.

Take an ongoing conversation to another AI with its messages, files and context, and continue where you left off. Ferry is an open-source browser extension for ChatGPT, Claude, Gemini, DeepSeek, Kimi, Doubao, Yuanbao and Grok.

Processed locally · No Ferry servers · You press send · Website [ferry.lovie.me](https://ferry.lovie.me/)

<p align="center"><img src="docs/images/preview.webp" alt="The Ferry popup: pick a target, progress, receipt" width="100%"></p>

<p align="center"><img src="docs/images/transfer-en.gif" alt="Ferry transfer animation: read, pack, open the target, place files, confirm, then the receipt" width="360"></p>

## What it does

- **One-click transfer**: on an AI chat, click the sailboat, pick a target, press "Continue in …". Ferry reads the whole chat, opens a new chat on the target, and places the archive file plus a short prompt. You review and send. Also on `Alt+Shift+F` and the right-click menu.
- **Every transfer stands alone**: each one is a job with its own frozen snapshot, so several transfers at once never mix. Cancel, retry; closing the target tab cancels it.
- **See what arrived**: the receipt has three parts — read from source, saved locally, delivered to target — and every file is marked shown on page / pending / rejected / not delivered / left out, with the reason. A text-only delivery always marks files as not delivered.
- **Gets through when files are refused**: tries the zip archive, then Markdown, then TXT, then text. If the site refuses files (e.g. signed out) it goes straight to text and does not keep re-uploading. A draft already in the box is kept.
- **Long chats get one question**: long chats stop first so you can send everything, the last N turns, parts, lite mode, or download the archive. Short chats are never interrupted. Token counts are estimates.
- **Selective transfer and privacy check**: pick turns, a range or single messages, only yours or only replies, with or without files and branches. Optionally scan locally for API keys, tokens, private keys, database URLs, emails and phone numbers; redaction applies only to the transfer copy.
- **History, projects, memory, presets**: IndexedDB storage (identical files stored once), full-text search and filters; projects group chats across platforms and write a project brief; memory sets become opening context; save your usual transfers as presets.
- **Export and viewer**: full / lite zip, Markdown, JSON, TXT, HTML (print to PDF); a safe .aictx archive viewer.
- **Start from any message**: the sail next to a message transfers from that point, or just that message (can be turned off in Settings; placement depends on the site layout).
- **Local summary (optional)**: connect Ollama on your computer to write a handoff summary of an archive. Off by default; Ferry only talks to the local address.
- **Import and coding handoff**: import ChatGPT and Claude account exports and Open WebUI exports; write a HANDOFF.md for Claude Code, Codex or Cursor.

## Install

Ferry is not in the stores yet. Download the zip for your browser from [Releases](https://github.com/TTNAN/ferry-ai/releases):

- **Chrome / Edge**: unzip → open `chrome://extensions` (or `edge://extensions`) → turn on Developer mode → "Load unpacked" and pick the folder.
- **Firefox**: open `about:debugging#/runtime/this-firefox` → "Load Temporary Add-on" and pick `manifest.json` inside the zip (load it again after a restart).

## Supported platforms

Generated from `apps/extension/lib/platforms.ts`, the same data the extension and the website use. "not verified" means only recorded-data or simulated-page tests exist so far.

<!-- platforms:start -->
| Platform | Reads via | Files | Branches | Real-site check (read / place) | Known limits |
|---|---|---|---|---|---|
| ChatGPT | web API | ✓ | ✓ | not verified / not verified | Files come through ChatGPT's files API; expired files cannot be read. |
| Claude | web API | ✓ | ✓ | not verified / not verified | Uploaded documents are kept as the text Claude extracted, not always the original file. |
| Gemini | API + page fallback | ✓ | one visible | guest only / not verified | Gemini keeps one visible branch; files its code sandbox deleted are gone; Firefox cannot read file cards without a link. |
| DeepSeek | API + page fallback | ✓ | ✓ | not verified / not verified | Falls back to reading the page when the API fails; branches are not visible then. |
| Kimi | API + page fallback | ✓ | ✓ | not verified / guest only | Kimi refuses files when signed out; Ferry falls back to text. |
| Doubao | page only | ✓ | — | not verified / not verified | Reads the page only: no branches, tool calls or timestamps. |
| Yuanbao | page only | ✓ | — | guest only / not verified | Reads the page only: no branches or tool calls. |
| Grok | API + page fallback | ✓ | ✓ | not verified / not verified | The API path is best-effort and may break when the site changes. |
<!-- platforms:end -->

## Privacy and data

- Ferry reads the chat in the AI page you have open, with your sign-in; the archive is built on your computer and kept in the browser's IndexedDB; preferences live in extension storage.
- No Ferry servers, accounts, cloud database, telemetry or analytics; it never presses send; no external model is called by default.
- **The target site**: once a file is attached on the target AI site, that site may upload it right away, before you send. Ferry says so before your first file transfer.
- The full archive's `raw/source.json` keeps the platform's raw responses, which may contain fields the chat never showed. It is left out when placing into a target; share the lite archive.
- History retention: none, until the browser closes, 24 hours / 7 / 30 days, latest 10 / 30 / 100, or manual. Starred records and records in an ongoing transfer are never removed automatically.

## Known limits

- Web delivery is reference material, not real chat turns: the target AI reads the archive as reference, not as its own memory.
- "Shown on page" means the page shows the file without an error, not that the AI read it.
- Upload results are judged by watching the page (file chips, error messages); site layouts differ, so some results show as pending.
- Site redesigns can break adapters; Firefox cannot read file cards that have no direct link.
- A local summary can miss details, so check it before use. The message sail’s placement has not been checked on every live site yet.

## Troubleshooting

- **"The page is not ready"**: tabs opened before installing need one reload.
- **Target says you are signed out**: sign in, then press Retry on the receipt.
- **A file "not delivered"**: check the reason on the receipt; "Download missing files" lets you drop them in yourself.
- **Incomplete read**: scroll the original chat once and retry; if it persists, open an issue with the (redacted) diagnostic line.

## Development

```bash
npm ci
npm test                 # build packages and run every unit test
npm run typecheck
npm run build:extension  # Chrome build in apps/extension/.output/chrome-mv3
npm run zip:all          # Chrome, Edge and Firefox zips
npm run build:website    # static website in apps/website/dist
npm run e2e              # end-to-end transfers on simulated pages (needs playwright)
npm run check:website    # website viewports, themes and accessibility checks
```

Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Testing and the real-account checklist: [docs/TESTING.md](docs/TESTING.md) · Progress: [docs/UPGRADE_PROGRESS.md](docs/UPGRADE_PROGRESS.md) · [CHANGELOG.md](CHANGELOG.md) · [CONTRIBUTING.md](CONTRIBUTING.md)

## License

GPL-3.0.
