/**
 * First-upload confirmation, shared by every entry point.
 *
 * A target AI site may upload an attached file the moment it is attached,
 * before the user presses send. So the first time Ferry would place a file
 * on a target site, the user is asked and Ferry waits for an explicit OK.
 * Cancel aborts with nothing placed; OK stores `uploadNoticeSeen` so later
 * transfers do not ask again.
 *
 * The popup asks up front (it closes as soon as the target tab opens), and
 * the target page asks right before delivery for every other path
 * (shortcut, right-click menu, in-page Ferry buttons, the app pages,
 * retries). Both go through `uploadGate`, and the target page check runs on
 * every delivery, so no entry point can skip it.
 * Pure module over the settings KV so it is unit-tested without a browser.
 */
import { readSettings, writeSettings, type KV } from './settings';

/** Has the user already confirmed the first-upload notice? */
export async function uploadAcknowledged(kv: KV): Promise<boolean> {
  return (await readSettings(kv)).uploadNoticeSeen;
}

/** Remember the user's OK so later transfers do not ask again. */
export async function acknowledgeUpload(kv: KV): Promise<void> {
  await writeSettings(kv, { uploadNoticeSeen: true });
}

/**
 * Resolve true when delivery may place files: already acknowledged, or the
 * user pressed OK now (the flag is then stored). Resolve false on cancel or
 * when the transfer was aborted while the question was open; nothing is
 * stored then, so the next transfer asks again.
 */
export async function uploadGate(kv: KV, ask: () => Promise<boolean>, signal?: AbortSignal): Promise<boolean> {
  if (await uploadAcknowledged(kv)) return true;
  if (signal?.aborted) return false;
  let ok = false;
  try {
    ok = await ask();
  } catch {
    ok = false;
  }
  if (!ok || signal?.aborted) return false;
  await acknowledgeUpload(kv);
  return true;
}
