<p align="center">
  <img src="docs/images/banner-en.png" alt="Ferry: take this chat to another AI" width="100%">
</p>

<p align="center">
  <a href="https://github.com/TTNAN/ferry-ai/releases"><img src="https://img.shields.io/github/v/release/TTNAN/ferry-ai?include_prereleases&label=download&color=0fb89c" alt="Release"></a>
  <img src="https://img.shields.io/badge/Chrome%20%C2%B7%20Edge%20%C2%B7%20Firefox-0f766e" alt="Chrome · Edge · Firefox">
  <img src="https://img.shields.io/badge/privacy-local--only-5fe3c0" alt="Local-only">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-6b7280" alt="GPL-3.0"></a>
</p>

<p align="center"><a href="README.md">中文</a> · <b>English</b></p>

# Ferry

**Mid-conversation with ChatGPT and the answers aren't cutting it? Take that exact chat to Claude, Gemini, DeepSeek or Kimi in one click.**

No copy-paste, no re-explaining. Ferry packs the current conversation as-is (messages, attachments, branches), places it in the AI you pick, and you press send to keep going.

<p align="center"><img src="docs/images/flow-en.png" alt="Take it in one click → Check the receipt → Land in the composer" width="100%"></p>

## Why Ferry

- **Truly one click**: open the popup and Ferry already knows which chat you are on. Pick a target AI and it takes the chat and continues it in a new tab. The `Alt+Shift+F` shortcut and the right-click menu "Take this chat to…" work too.
- **8 AIs, any direction**: ChatGPT, Claude, Gemini, DeepSeek, Kimi, Doubao, Yuanbao, Grok.
- **See exactly what was lost**: every capture comes with a visual per-field receipt: preserved, converted, never in the source, lost. Not a vague "should be fine".
- **Progress you can see**: once the popup closes, a card in the corner of the target page shows each step: read, pack, place in the composer.
- **Long-chat heads-up**: Ferry estimates the length and warns when a chat may be too long for some AIs.
- **Local-only**: no servers, no accounts, no analytics. Your last 10 captures stay in your browser; remove one or clear them all.
- **You stay in control**: Ferry fills the composer and never presses send. Dark, light, or match your system.

<p align="center"><img src="docs/images/popup-en.png" alt="Ferry popup: dark home and light receipt" width="100%"></p>

## Supported platforms

ChatGPT · Claude · Gemini · DeepSeek · Kimi · Doubao · Yuanbao · Grok (any to any)

## Install (1 minute)

**Chrome / Edge**

1. Download the latest `ferryextension-*-chrome.zip` (or `*-edge.zip`) from [Releases](https://github.com/TTNAN/ferry-ai/releases) and unzip it.
2. Open `chrome://extensions` (`edge://extensions` on Edge) and turn on Developer mode.
3. Click "Load unpacked" and pick the unzipped folder. The sailboat icon appears in your toolbar.

**Firefox**: download `*-firefox.zip`, open `about:debugging#/runtime/this-firefox`, click "Load Temporary Add-on" and pick `manifest.json` from the zip.

Detailed steps (Chinese): [INSTALL_ZH.md](INSTALL_ZH.md). Store listings (Chrome, Edge) come with the first stable release.

## How it works

1. **Ferry it in one click.** On any supported chat page, click the Ferry icon. The popup recognises the chat. Pick a target under "Ferry to" and click "Take it to X". Ferry reads the conversation through the page's own web API, in your browser, on your login.
2. **Watch it land, then send.** Ferry opens a new chat on the target and places the archive plus a short handoff prompt, with each step shown in a card in the corner. If the site rejects the upload, the full text goes inline instead. You check it and press send.
3. **Want to check first?** Click "Take only" to read the receipt, e.g. "28 messages, 2 files, 1 branch; preserved 57, converted 2, lost by Ferry 0", then decide where to go.

More:

- **Shortcut** `Alt+Shift+F` (`⌥⇧F` on Mac) ferries to the AI you picked last. Change it at `chrome://extensions/shortcuts`.
- **Right-click** on a chat page → "Ferry: take this chat to…" → pick a target.
- **Place here**: already on the target AI? Click "Place here".
- **Export**: copy the transcript plus prompt, download the full archive, or download a lite archive without the platform's raw responses (for sharing).
- **Recent**: click an earlier capture to switch to it; hover to remove one; "Clear" deletes every local capture.

Bringing long-term memory (custom instructions, saved memories) along is planned, not built yet.

## Roadmap

| Stage | Platforms | Status |
|---|---|---|
| Web chats | ChatGPT, Claude, Gemini, DeepSeek, Kimi, Doubao, Yuanbao, Grok | adapters built, live testing in progress (see below) |
| Next web chats | Qwen, ERNIE (Wenxiaoyan), Lingguang; local-client imports (Cherry Studio, Chatbox) | planned |
| Memory transfer | custom instructions and saved memories | planned |
| Agent platforms | Meta Muse, Hark | via official export + memory injection (see Honest limits) |
| Pro track | Antigravity, Claude Code, Codex (local session files) | later |

## Adapter status

One row per platform. "Fixture-tested" means the adapter's mapping has unit
tests against recorded payloads; "live" means a real account on the real
site - only Gemini and Kimi have had guest-mode live runs; the rest wait on logged-in testing.

| Platform | Take-away (capture) | Continue (inject) | Tested |
|---|---|---|---|
| ChatGPT | internal API, keeps raw payload | archive + prompt | fixture-tested; live untested |
| Claude | internal API, keeps raw payload | archive + prompt | fixture-tested; live untested |
| Grok | internal API (best-effort) + DOM fallback, keeps raw on the API path | archive + prompt | fixture-tested; live untested |
| DeepSeek | internal API (best-effort) + DOM fallback, keeps raw on the API path | archive + prompt | fixture-tested; live untested |
| Kimi | internal API (best-effort) + DOM fallback, keeps raw on the API path | archive + prompt | inject live-tested in guest mode (falls back to inline text when the upload is rejected); capture needs login, untested |
| Doubao | DOM scrape only, no branches; page images/files packed into the archive | archive + prompt | fixture-tested; live untested |
| Yuanbao | DOM scrape only, no branches; page images/files packed into the archive | archive + prompt | extract verified in guest mode; inject live untested |
| Gemini | signed in: Gemini's own history RPC (batchexecute hNvQHb) for every message and the download link of each uploaded/generated file; DOM scrape as fallback; one visible branch | archive + prompt | capture live-tested in guest mode (Gemini → Kimi end to end); history RPC built from public notes and recorded data, logged-in live test pending; inject live untested |
| Meta Muse / Hark | official export route | memory injection | v2, not built |

## Honest limits

- **Web injection is reference material, not real history.** No web AI lets a third party import a conversation as genuine chat turns. Ferry hands the target a complete, verifiable archive of your conversation; the model treats it as context, not memory. True turn-for-turn replay is only possible through API clients, which is a later, separate mode.
- **Attachments travel when they can, and say so when they can't.** Images and generated files on the page (such as a zip Gemini made) are downloaded into the archive's attachments/ folder; anything expired or unreadable is marked "not carried" on the receipt and named in the prompt to the target AI. The Firefox build cannot yet read file cards that have no direct link.
- **Muse and Hark are different beasts.** They are persistent-memory agents, not per-conversation chats. Their official exports are account-wide and their terms bar automated scraping, so Ferry's path there is: official export, local parsing, you pick what travels. No exceptions.
- **Platforms change without notice.** Adapters can break when a site updates. The adapter test harness exists so the community catches this fast.

## Privacy stance

Ferry is **local-only**. No servers, no accounts, no telemetry, no analytics, and no "smart" feature that quietly sends your conversation to a third party (no cloud compression APIs, nothing). Ferry never auto-submits: it places the archive and handoff prompt in the composer and you press send yourself. Your conversations never leave your machine unless you click "Continue" and Ferry places them into the target AI you chose. Note that the `.aictx` archive keeps the platform's verbatim raw responses in `raw/source.json`: it can contain fields the readable layer does not show, so Ferry leaves it out when it places an archive into a target AI. "Download full archive" keeps it; use "Download lite archive" to share a copy without it. Every adapter is open source and auditable.

## Repository layout

- `packages/core` - the `.aictx` interchange format (schema, verifier, preservation report, handoff prompt)
- `packages/adapter-*` - one adapter per platform: chatgpt, claude, gemini, deepseek, kimi, doubao, yuanbao, grok
- `apps/extension` - the browser extension (WXT, Manifest V3); `lib/platforms.ts` is the single list of supported sites
- `docs/ARCHITECTURE.md` - how core, adapters and verification fit together

## Development

Early preview, not in any store yet. Each GitHub release has Chrome, Edge and Firefox packages. `npm test` runs the unit tests, `npm run build:extension` builds the Chrome version, `npm run zip:all` packs all three browsers. The README screenshots are rendered from the real popup: `npm run build:extension && python3 tools/screenshots/shoot.py && python3 tools/screenshots/compose.py`. See `docs/ARCHITECTURE.md` for where to start contributing an adapter.

## License

GPL-3.0. The `.aictx` format specification may later be split out under a more permissive license so other tools can interoperate freely.
