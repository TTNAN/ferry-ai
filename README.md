# Ferry

**Take this chat to another AI.**

You're mid-conversation with ChatGPT and the answers aren't cutting it. Ferry packs up that exact conversation, messages, attachments, branches, and carries it to Claude, Gemini, DeepSeek, Kimi, or wherever you want to continue. One click to take it away, one click to keep going.

## The user flow

1. **Take away.** On any supported AI chat page, click the Ferry icon in your browser toolbar, then "Take this chat". Ferry reads the conversation through the platform's own web API (the same one the page uses), in your browser, on your login. Nothing is uploaded anywhere.
2. **Check.** Ferry shows a per-field receipt: "42 messages, 3 attachments, 2 branches; 51 fields preserved, 0 converted, 2 lost - and here is exactly what was lost." The verification is a real round-trip check plus a preserved/converted/lost report per field, not a vibes-based claim.
3. **Continue.** Pick a target. Ferry opens it and injects your conversation as a structured archive attachment plus a short handoff prompt. The new AI picks up where you left off.
4. **Optional: bring memory.** A checkbox adds your long-term memory (custom instructions, saved memories) to the transfer.

## Platform tiers and rollout

| Tier | Platforms | Status |
|---|---|---|
| v0.1 | ChatGPT, Claude, Gemini | planned |
| v0.2 | DeepSeek, Kimi, Doubao, Yuanbao | planned |
| v0.3 | Grok, Qwen, ERNIE (Wenxiaoyan), Lingguang; local-client imports (Cherry Studio, Chatbox) | planned |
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

Ferry is **local-only**. No servers, no accounts, no telemetry, no analytics, and no "smart" feature that quietly sends your conversation to a third party (no cloud compression APIs, nothing). Ferry never auto-submits: it places the archive and handoff prompt in the composer and you press send yourself. Your conversations never leave your machine unless you click "Continue" and Ferry places them into the target AI you chose. Note that the `.aictx` archive keeps the platform's verbatim raw responses in `raw/source.json`: it can contain fields the readable layer does not show, so when you inject or share an archive, that raw layer travels with it. Every adapter is open source and auditable.

## Repository layout

- `packages/core` - the `.aictx` interchange format (schema + verifier)
- `packages/adapter-chatgpt` - the first adapter (capture + inject)
- `apps/extension` - the browser extension shell (WXT)
- `docs/ARCHITECTURE.md` - how core, adapters and verification fit together

## Status

Early scaffold. Nothing is published to any store. See `docs/ARCHITECTURE.md` for where to start contributing an adapter.

## License

GPL-3.0. The `.aictx` format specification may later be split out under a more permissive license so other tools can interoperate freely.
