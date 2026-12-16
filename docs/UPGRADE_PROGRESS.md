# 0.3 preview status

The extension workspace has new navigation and empty states. Preview manifests use 0.3.0 while the source version remains 0.3.0-dev. Stable download metadata is independent.

Record real account results in [TESTING.md](TESTING.md). Simulated transfers and the product recording do not count as signed-in validation. No release or deployment is implied by a preview build.

## Historical notes

# Ferry next (0.2) — upgrade progress

Status keys: ⬜ not started · 🟡 in progress · ✅ implemented · 🧪 tested (unit/e2e on simulated pages) · 🌐 needs real-site check · ⛔ blocked by external conditions

## A. Reliability
| Task | Status | Notes |
|---|---|---|
| Per-transfer jobs with frozen snapshots (`@ferry/transfer` JobStore) | ✅🧪 | claim-once, target tab/platform check, cancel, retry, tab close, timeout, recovery after SW restart, sweep |
| A/B/C concurrent transfers reach the right tab | 🧪 | unit test + `tools/e2e/transfer.py` (simulated pages) |
| Three-stage delivery report, per-attachment state & stable key | ✅🧪 | paste never marks files delivered; input.files = submitted, not accepted |
| Fallback zip → md → txt → text, draft kept, no auto-send | ✅🧪 | 🌐 upload verification heuristics need real sites |
| Privacy wording | ✅ | popup/overlay/settings; README pending |
| Unified length check (button, shortcut, menu, history) | ✅🧪 | heuristic thresholds, labelled estimates |
| Standard error codes zh/en with redacted detail | ✅🧪 | |

## B. Foundations
| IndexedDB store, dedup blobs (SHA-256, refcount) | ✅🧪 | fake-indexeddb + memory backend tests |
| Safe migration from 0.1.x storage | ✅🧪 | old keys removed only after read-back verification |
| Retention settings (9 policies) | ✅🧪 | starred / in-use records exempt |
| Platform capability facts (single source) | ✅ | `apps/extension/lib/platforms.ts` |
| Typed + runtime-checked messages | ✅🧪 | `lib/messages.ts` |

## C. Extension UX
| New popup (tokens, targets, pin, keyboard, recent, export menu) | ✅🧪 | render tests |
| Sailboat route animation bound to job status, reduced motion | ✅ | `lib/ui/route.ts` |
| Receipt (3 stages, files auto-open on problems, tech fields folded) | ✅🧪 | |
| App page: history search/filters/bulk, conversation view, choose content, privacy check, viewer, projects, memory, presets, settings, import, agent handoff | ✅ | |
| Smart (model) summary | ⬜ | planned; shown disabled as "planned" |
| In-page per-message Ferry actions | ⬜ | planned |

## D. Website
| apps/website: home, demo, workflow, receipt, privacy, platform matrix, features, download; install/docs/privacy/platforms/FAQ/changelog/404, zh+en, SEO, sitemap, OG | ✅🧪 | `npm run check:website` (9 viewports × light/dark, en/zh); Lighthouse mobile en 99/100/100/100, zh 98/100/100/100, desktop 99/100/100/100 |

## E. Docs & release
| README zh/en, INSTALL_ZH, ARCHITECTURE, TESTING, CONTRIBUTING, CHANGELOG | ✅ | platform tables generated from platforms.ts |
| CI: zips, docs check, website build, simulated e2e, website checks | ✅ | not yet run on GitHub at time of writing |
| Real-account verification on all 8 platforms | ⛔ | needs signed-in accounts; checklist in docs/TESTING.md |
| Store listings, Release | ⛔ | owner decision |

---

## 0.3 round (started 2026-12-15) — status

Honest state at the end of day one. "Done" means code + tests in this branch; nothing here was checked on real AI accounts.

| Item | State | Notes / tests |
|---|---|---|
| 3.1 CI e2e failure | **Fixed** | Cause: `fix_tabs()` re-navigated broken tabs to "missing" URLs in list order, so with three tabs opening at once one job's target URL could load in another job's tab, leaving a page without `#composer`. Now the error page is reloaded in place (same tab, same URL). Target reads wait for `#composer` explicitly, save screenshot + URL + job state to `FERRY_E2E_DIAG` on failure (uploaded as a CI artifact) and retry once. Local: 20/20 on simulated pages. |
| 3.2 data lifecycle | **Done** | `keepSnapshot:false` when history is off: the frozen copy is deleted the moment the job ends. `ferry:purge` (records / history / all) clears IndexedDB records, text, files (ref-counted), search index, transfer jobs and copies, staged captures, legacy keys and `storage.session`; running transfers are cancelled with a tombstone. Settings: "Clear transfer history" vs "Delete all Ferry data" (shows counts, typed confirmation). Stale `ferryStage:*` removed at boot. Unit + e2e tests. |
| 3.3 cancellation | **Done** | Per-job `AbortController` in the content script, `ferry:abort` from the background, `guardHooks` checks signal + `ferry:alive` before every upload/verify/place; late reports after cancel are ignored. Overlay says what already reached the page (never claims files were taken back). Unit + e2e tests. Still not interruptible: an upload the target site already started. |
| 3.4 recovery | **Done** | `recover()` → resumable (unclaimed, snapshot present: re-run), uncertain (claimed: failed + `VERIFICATION_UNKNOWN` + `uncertain`, never re-run), timed out. Unit test. UI entry for "check the tab" uses the existing failed-receipt view; a dedicated button is still to do. |
| 3.5 release config | **Done** | `apps/website/release.json` is the single source; `npm run release:sync` refreshes it from GitHub Releases (stable = non-prerelease with all three zips). Site shows stable v0.1.0 and labels 0.3.0-dev as an unreleased preview with no download. |
| Website: Deep Ocean hero | **First version** | `apps/website/public/ocean.js`: native WebGL shader sea (6 summed waves, normals, Fresnel, moon glint, fog), contour lines + chart grid following wave height, route with travelled/dashed parts, context particles, wake, arrival ripples, harbour lights; SVG boat placed on the same wave function (heave/roll/pitch); clickable harbours (buttons); auto voyage ChatGPT→Claude→Gemini→DeepSeek→ChatGPT; scroll moves camera and brings dawn at the end; light theme "Morning Voyage"; 3 quality tiers + auto downgrade; reduced-motion still frame; context-lost handling; no-WebGL static art. |
| Website: scenes 02–07 | **Done (day 2)** | 02 demo rebuilt: 5 scenarios (complete / one file missing / long chat compacted / ZIP refused → Markdown / text only), pause, replay, simulated send, scan highlight, packing states, boat + context dots, receipt per scenario; mobile stacks vertically. 03 relay (route, three stops, window content changes, auto-advance, keyboard). 04 receipt dots gather into rows. 05 privacy boundary figure. 06 platform chart (clickable harbours open the accessible list). 07 arrival with dawn + mobile download panel (share / copy install link / copy GitHub / desktop guide). Nav marks the section in view. |
| Mobile hero composition | **Done (day 2)** | Phones use a closer harbour layout; only the active pair and nearby harbours show. |
| Extension UI round 2 | **Mostly done (day 2)** | Popup: two secondary actions (Choose content, More); More holds save / place / open archive / share compact copy / export formats / copy. Receipt first screen in plain words (ready / N need adding by hand / unconfirmed), details folded. Crossing: water contours, brand boat, more context dots. Settings target-order logo bug fixed. Not done: a full visual redesign of every management page (history/projects/memory/presets keep the 0.2 layout). |
| Message-level buttons, Ollama summary, onboarding | **Done (day 2)** | One floating button in its own shadow root (no markup inserted; can be turned off). Selectors per platform are unverified on real sites. Local summary: loopback-only endpoint, optional host permission, connection test lists models, enable only after success, editable result, never claims to be available when it is not. Welcome: 3 steps, skippable, pins default targets, local simulated crossing. Uncertain transfers after restart: confirm "it arrived" or "retry" on the History page. |
| Videos (3 × MP4) | **Not done** | Plan: `window.__ferryOcean.at(t)` (manual clock, `?clock=manual`) for frame-exact capture, then ffmpeg H.264/yuv420p/faststart. |
| Lighthouse rerun | **Not done** | |

## 2026-12-16 afternoon: merge and website v2

- PR #26 reviewed (including another AI's four commits), follow-ups fixed, squash-merged to main as fbafd01. No tag, no release.
- Website rebuilt on the ferry-preview design (`apps/website/src/build.ts` + `src/site.css`, no JavaScript): /, /zh/, /install/, /zh/install/, 404. Fixed: language switch was plain text and hidden on phones; nav, GitHub, CTA and footer links were empty; no favicon (Spacefast showed its default). Chinese fonts are subset with `tools/website/fonts.py` after text changes. `tools/website/check.py` checks widths 320–2560, empty/broken links, the language switch, skip link and favicon, and renders og-en/og-zh.png.
- To be published to Space `ferry` (ferry.lovie.me), replacing the old site, as he asked.
- The Deep Ocean storyboards (tools/video/deep-ocean.json, mobile.json) were removed with that site; the extension demo storyboard remains.
