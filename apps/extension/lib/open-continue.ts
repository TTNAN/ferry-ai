/**
 * Retry policy for "Open and continue". A freshly opened chat page needs a
 * moment: the content script may not be listening yet, and single-page apps
 * render the composer after the load event. Retry only while nothing has
 * been placed, so a half-finished attempt never uploads the archive twice.
 * Pure module so it is unit-tested without a browser.
 */
export interface ContinueResult {
  ok: boolean;
  error?: string;
  archiveUploaded?: boolean;
  promptPlaced?: boolean;
  formatUsed?: string;
  /** A file was handed over and the site rejected it: retrying would attach it again. */
  uploadFailed?: boolean;
  /** Retrying cannot help (nothing captured yet, empty archive). */
  fatal?: boolean;
}

export async function continueRetry(
  io: { send: () => Promise<ContinueResult | undefined>; sleep: (ms: number) => Promise<void> },
  attempts = 8,
  firstDelayMs = 2500,
  gapMs = 1500
): Promise<ContinueResult> {
  let last: ContinueResult = { ok: false, error: 'target page did not respond' };
  await io.sleep(firstDelayMs);
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await io.send();
      if (r) {
        last = r;
        const nothingPlaced = !r.ok && !r.archiveUploaded && !r.promptPlaced;
        if (r.fatal || r.uploadFailed || !nothingPlaced) return r;
      }
    } catch (e) {
      last = { ok: false, error: String(e) };
    }
    if (i < attempts - 1) await io.sleep(gapMs);
  }
  return last;
}
