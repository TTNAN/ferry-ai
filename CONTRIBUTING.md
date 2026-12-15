# Contributing to Ferry

Thanks for helping. A few ground rules keep Ferry trustworthy:

- **Honesty over polish.** Never report something as delivered, verified or tested unless the code saw it. Simulated tests are labelled simulated.
- **Local first.** No servers, telemetry, analytics or third-party scripts. Anything that sends data anywhere must be an explicit user action.
- **Never press send** on a user's behalf.
- **Both languages.** Every user-facing string ships in Simplified Chinese and English.

## Setup

```bash
npm ci
npm test
npm run build:extension   # load apps/extension/.output/chrome-mv3 unpacked
```

## Adding or fixing an adapter

1. `packages/adapter-<name>/src/index.ts` exports `id`, `matches(url)`, `extract(ctx)` and optionally `domSelectors`.
2. Add recorded fixtures and tests under `packages/adapter-<name>/test/`.
3. Register the platform in `apps/extension/lib/platforms.ts` with honest capabilities (`verification: 'untested'` until a real-account check), then `npm run docs:platforms`.

## Pull requests

Small, reviewable commits; describe what you tested and where (unit, simulated page, real site). Run `npm test`, the typechecks and, for UI changes, attach screenshots in light and dark.
