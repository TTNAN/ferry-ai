# Ferry

**Take this chat to another AI.**

You're mid-conversation with ChatGPT and the answers aren't cutting it. Ferry packs up that exact conversation, messages, attachments, branches, and carries it to Claude, Gemini, DeepSeek, Kimi, or wherever you want to continue. One click to take it away, one click to keep going.

## The user flow

1. **Take away.** On any supported AI chat page, click the Ferry icon in your browser toolbar, then "Take this chat". Ferry reads the conversation through the platform's own web API (the same one the page uses), in your browser, on your login. Nothing is uploaded anywhere.
2. **Check.** Ferry shows a per-field receipt: "42 messages, 3 attachments, 2 branches; 51 fields preserved, 0 converted, 2 lost - and here is exactly what was lost." The verification is a real round-trip check plus a preserved/converted/lost report per field, not a vibes-based claim.
3. **Continue.** Pick a target and click "Open and continue". Ferry opens a new chat there and places your conversation as a structured archive attachment plus a short handoff prompt in the composer; you check it and press send. Already on the target page? "Continue here" does the same in the current tab.
4. **Pick up an earlier one.** Ferry keeps your last 10 captures in the popup, so taking a new chat does not throw away the previous one.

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
site - nothing below has had a full live run yet.

| Platform | Take-away (capture) | Continue (inject) | Tested |
|---|---|---|---|
| ChatGPT | internal API, keeps raw payload | archive + prompt | fixture-tested; live untested |
| Claude | internal API, keeps raw payload | archive + prompt | fixture-tested; live untested |
| Grok | internal API (best-effort) + DOM fallback, keeps raw on the API path | archive + prompt | fixture-tested; live untested |
| DeepSeek | internal API (best-effort) + DOM fallback, keeps raw on the API path | archive + prompt | fixture-tested; live untested |
| Kimi | internal API (best-effort) + DOM fallback, keeps raw on the API path | archive + prompt | fixture-tested; live untested |
| Doubao | DOM scrape only, no branches/attachments | archive + prompt | fixture-tested; live untested |
| Yuanbao | DOM scrape only, no branches/attachments | archive + prompt | extract verified in guest mode; inject live untested |
| Gemini | DOM scrape only, no branches/attachments | archive + prompt | extract verified in guest mode; inject live untested |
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

## Status

Early preview. Not in any store yet; each GitHub release has a Chrome zip you can load unpacked (see `INSTALL_ZH.md`). `npm test` runs the unit tests, `npm run build:extension` builds the extension. See `docs/ARCHITECTURE.md` for where to start contributing an adapter.

## License

GPL-3.0. The `.aictx` format specification may later be split out under a more permissive license so other tools can interoperate freely.
