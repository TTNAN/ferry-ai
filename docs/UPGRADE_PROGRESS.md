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
| apps/website | ⬜ | next |

## E. Docs & release
| README zh/en, INSTALL_ZH, ARCHITECTURE, TESTING, CHANGELOG | ⬜ | |
| CI: website build, e2e | ⬜ | |
