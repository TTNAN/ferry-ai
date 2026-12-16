# Ferry Architecture

## Packages

| Package | What it owns | Browser APIs |
|---|---|---|
| `packages/core` | The `.aictx` format: schema, archive writer and safe reader, preservation report, handoff prompt, transcript, Markdown/JSON/TXT/HTML export | none |
| `packages/adapter-*` | One per platform: `extract()` a conversation (web API, page DOM, or both) | none (gets `fetch`/`domScrape` injected) |
| `packages/transfer` | Transfer jobs (state machine, frozen snapshots, claim-once, cancel/retry/timeout/recovery), delivery with fallback (zip → md → txt → text) and the three-stage report, selection / lite compaction / length checks, error codes, import of exported chats, coding-agent handoff | none (works over a small KV and page hooks) |
| `packages/storage` | IndexedDB store: history records, snapshots, content-addressed reference-counted file blobs, search text, projects, memory sets, presets; retention; import/export; migration from 0.1.x | IndexedDB (memory backend for tests) |
| `packages/privacy` | Local sensitive-content scan and redaction on a copy | none |
| `apps/extension` | WXT MV3 extension: background (jobs), content scripts (capture, delivery, page hook), popup, `app.html` pages | yes |
| `apps/website` | Static bilingual website generated from TypeScript, platform facts read from the extension | build-time Node only |

`packages/ui` and `packages/i18n` were not split out: the design tokens (`apps/extension/lib/theme.ts`, `lib/ui/*`) and the text dictionaries (`lib/text.ts`, `lib/strings.ts`, inline zh/en pairs in `lib/app-view.ts`) are used by one app. The website keeps its own CSS with the same token values.

## A transfer, end to end

1. **Start**: the popup, the shortcut or the context menu sends `ferry:start {sourceTabId, target}` to the background. Every message between contexts is typed and checked at runtime (`lib/messages.ts`).
2. **Capture**: the background asks the source tab's content script to read the chat (`ferry:take-away`). The content script runs the adapter, reads attachment bytes it can reach, and stages the conversation under a one-time `ferryStage:*` key. The background moves it into IndexedDB (`FerryStore.saveCapture`) and deletes the stage.
3. **Length check**: one place for every entry point. Long chats open `app.html#/transfer` instead of transferring.
4. **Job**: `JobStore.create` freezes a copy of the (selected, optionally redacted) conversation under `ferrySnap:<jobId>`. Nothing later reads "the current conversation": history selection only changes the UI, and history eviction cannot touch a job's copy.
5. **Open and claim**: the background opens the target tab, binds it to the job and asks it to deliver (`ferry:deliver {jobId}`), retrying while the page is loading. The page claims the job (`ferry:claim`); only the bound tab on the right platform gets the snapshot, and only once.
6. **Deliver**: `deliver()` tries zip, Markdown, TXT, then text, using page hooks for the upload control, the upload watch and the composer. The composer's existing draft is kept. Ferry never presses send.
7. **Report**: the page sends the three-stage `TransferReport` back (`ferry:report`); the job finishes and the history record keeps the report. The popup and the in-page card render it.

Jobs survive a service-worker restart (they live in `chrome.storage.local`): on boot, jobs that stopped moving are failed with `TRANSFER_TIMEOUT`, finished ones are swept after a day, closing a target tab cancels its job.

## Honest states

- File in the upload control = **submitted**, not delivered. **Accepted** needs the page to show the file with no error and no spinner. Still processing when the watch ends = **pending**; nothing seen = **unverified**. Errors are classified as type, size, sign-in or generic.
- Text-only delivery marks every file **undelivered**.
- Platform capabilities and verification status live in `apps/extension/lib/platforms.ts`; README tables (`npm run docs:platforms`) and the website are generated from it.

## Storage layout

- `chrome.storage.local`: settings (`ferrySettings`), current record id, jobs (`ferryJob:*`, `ferrySnap:*`, `ferryJobs`), transient stages.
- IndexedDB `ferry` (v1 stores): `records`, `snapshots`, `blobs` (by SHA-256, with `refs`), `search`, `projects`, `memory`, `presets`, `meta` (`schemaVersion`, migration status).

## The .aictx format

```
manifest.json          version, source platform, counts
messages/0001.json …   one file per message (role, timestamp, parentId, checksum)
branches/branch-N/…    non-mainline branches
attachments/…          files that were read; attachments/index.json lists every one, including missing ones
raw/source.json        the platform's original payload, when available (left out when placing into a target)
```
