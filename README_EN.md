<p align="center">
  <img src="docs/images/banner-en.png" alt="Ferry: take this chat to another AI" width="100%">
</p>

<p align="center">
  <a href="https://github.com/TTNAN/ferry-ai/releases"><img src="https://img.shields.io/github/v/release/TTNAN/ferry-ai?include_prereleases&label=download&color=1f3a6e" alt="Release"></a>
  <img src="https://img.shields.io/badge/Chrome-MV3-0f766e" alt="Chrome MV3">
  <img src="https://img.shields.io/badge/privacy-local--only-5fe3c0" alt="Local-only">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-6b7280" alt="GPL-3.0"></a>
</p>

<p align="center"><a href="README.md">中文</a> · <b>English</b></p>

# Ferry

**Mid-conversation with ChatGPT and the answers aren't cutting it? Take that exact chat to Claude, Gemini, DeepSeek or Kimi in one click.**

No copy-paste, no re-explaining. Ferry packs the current conversation as-is (messages, attachments, branches), places it in the AI you pick, and you press send to keep going.

<p align="center"><img src="docs/images/flow-en.png" alt="Take away → Check → Continue" width="100%"></p>

## Why Ferry

- **One-click handoff** between 8 major AIs, any source to any target.
- **See exactly what was lost**: every capture comes with a per-field receipt (preserved, converted, lost), not a vague "should be fine".
- **Local-only**: no servers, no accounts, no analytics. Your chat stays in your browser and goes only to the AI you choose.
- **You stay in control**: Ferry fills the composer and never presses send for you.
- **Nothing overwritten**: the popup keeps your last 10 captures.

<p align="center"><img src="docs/images/popup-en.png" alt="Ferry popup with a capture receipt and recent captures" width="320"></p>

## Supported platforms

ChatGPT · Claude · Gemini · DeepSeek · Kimi · Doubao · Yuanbao · Grok (any to any)

## Install (1 minute)

1. Download the latest `ferryextension-*-chrome.zip` from [Releases](https://github.com/TTNAN/ferry-ai/releases) and unzip it.
2. Open `chrome://extensions` and turn on Developer mode (top right).
3. Click "Load unpacked" and pick the unzipped folder. The sailboat icon appears in your toolbar.

Not in the Chrome Web Store yet. Detailed steps (Chinese): [INSTALL_ZH.md](INSTALL_ZH.md).

## How it works

1. **Take away.** On any supported chat page, click the Ferry icon, then "Take this chat". Ferry reads the conversation through the page's own web API, in your browser, on your login.
2. **Check.** Read the receipt, e.g. "12 messages, 1 attachment; preserved 46, converted 2, lost 0", with the exact missing fields listed.
3. **Continue.** Pick a target and click "Open & continue". Ferry opens a new chat and places the archive plus a short handoff prompt; if the site rejects the upload, it puts the full text inline instead. You check it and press send. Already on the target page? Click "Continue here".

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
| Doubao | DOM scrape only, no branches/attachments | archive + prompt | fixture-tested; live untested |
| Yuanbao | DOM scrape only, no branches/attachments | archive + prompt | extract verified in guest mode; inject live untested |
| Gemini | DOM scrape only, no branches/attachments | archive + prompt | capture live-tested in guest mode (Gemini → Kimi end to end); inject live untested |
| Meta Muse / Hark | official export route | memory injection | v2, not built |

## Honest limits

- **Web injection is reference material, not real history.** No web AI lets a third party import a conversation as genuine chat turns. Ferry hands the target a complete, verifiable archive of your conversation; the model treats it as context, not memory. True turn-for-turn replay is only possible through API clients, which is a later, separate mode.
- **Muse and Hark are different beasts.** They are persistent-memory agents, not per-conversation chats. Their official exports are account-wide and their terms bar automated scraping, so Ferry's path there is: official export, local parsing, you pick what travels. No exceptions.
- **Platforms change without notice.** Adapters can break when a site updates. The adapter test harness exists so the community catches this fast.

## Privacy stance

Ferry is **local-only**. No servers, no accounts, no telemetry, no analytics, and no "smart" feature that quietly sends your conversation to a third party (no cloud compression APIs, nothing). Ferry never auto-submits: it places the archive and handoff prompt in the composer and you press send yourself. Your conversations never leave your machine unless you click "Continue" and Ferry places them into the target AI you chose. Note that the `.aictx` archive keeps the platform's verbatim raw responses in `raw/source.json`: it can contain fields the readable layer does not show, so Ferry leaves it out when it places an archive into a target AI. "Export archive" keeps it (use "Export without raw" to share a copy without it). Every adapter is open source and auditable.

## Repository layout

- `packages/core` - the `.aictx` interchange format (schema, verifier, preservation report, handoff prompt)
- `packages/adapter-*` - one adapter per platform: chatgpt, claude, gemini, deepseek, kimi, doubao, yuanbao, grok
- `apps/extension` - the browser extension (WXT, Manifest V3); `lib/platforms.ts` is the single list of supported sites
- `docs/ARCHITECTURE.md` - how core, adapters and verification fit together

## Development

Early preview. Not in any store yet; each GitHub release has a Chrome zip you can load unpacked (see `INSTALL_ZH.md`). `npm test` runs the unit tests, `npm run build:extension` builds the extension. See `docs/ARCHITECTURE.md` for where to start contributing an adapter.

## License

GPL-3.0. The `.aictx` format specification may later be split out under a more permissive license so other tools can interoperate freely.
