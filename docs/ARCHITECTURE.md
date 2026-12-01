# Ferry Architecture

## Overview

Ferry is a monorepo with three kinds of packages:

- **`packages/core`** - the heart. The `.aictx` interchange format (schema + verifier). No browser APIs, no platform knowledge. Pure TypeScript, fully unit-testable.
- **`packages/adapter-*`** - one small plugin per platform. Each adapter knows how to do exactly two things: `extract()` a conversation from that platform and `inject()` a conversation into it.
- **`apps/extension`** - the browser extension shell (WXT, Manifest V3). Thin UI over core + adapters. No product logic lives here.

## The .aictx format (sketch)

An `.aictx` archive is a zip:

```
manifest.json          # version, source platform, counts, checksums
messages/*.json        # one file per message, ordered, with role/timestamp/parentId
branches/*.json        # non-mainline branches (regenerations, edit forks)
attachments/*          # original files where downloadable
attachments/index.json # every attachment, including ones that could NOT be fetched (marked missing, never silently dropped)
```

`manifest.json` carries counts and per-message checksums so the verifier can prove nothing was lost.

Users never see this format. It exists so that (a) adapters stay small, N platforms need N adapters, not N*N converters, and (b) the community can build other tools on the same format.

## Verification badge

The "42 messages, 3 attachments, verified" receipt is computed, not asserted:

1. At extract time, record every message id, content hash, and attachment manifest.
2. At inject time (or in the test harness, at re-extract time), read back what landed and diff.
3. The badge shows the diff result. Anything that could not cross (e.g. an attachment type the target rejects) is listed explicitly. Nothing fails silently.

## Adapter contract

```ts
interface Adapter {
  id: string;                    // 'chatgpt'
  matches(url: string): boolean; // is this adapter responsible for this tab?
  extract(ctx): Promise<Conversation>;   // via platform web API, DOM fallback
  inject(conv: Conversation, ctx): Promise<InjectReport>; // upload archive + handoff prompt
}
```

Site-specific details (URL patterns, internal endpoints, DOM selectors) live in a declarative config per adapter so most community contributions touch no core code.

## Test harness

- **Fixtures**: sanitized real exports and recorded API responses per adapter, committed under `packages/adapter-*/fixtures/`.
- **Extract tests**: fixture in, golden `.aictx` out.
- **Round-trip tests**: extract from fixture, inject into a local mock page, re-extract, diff. This is the same code path that produces the verification badge.

## Privacy boundary

Core and adapters run entirely in the user's browser. There is no Ferry backend. The only network calls an adapter makes are to the platform itself, using the user's own session, at the user's click.

## Honest limits (product-level, repeated on purpose)

Web injection delivers the conversation as a structured attachment the target model reads as reference material. True turn-for-turn replay is only possible against API clients and is a separate, later mode. Agent platforms (Meta Muse, Hark) are handled through their official exports plus memory injection, not live scraping.
