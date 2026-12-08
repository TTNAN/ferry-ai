import type { SimpleMessageInput } from './index.js';

/**
 * Page-scrape capture that survives lazy-loaded and virtualized chat lists.
 * A plain querySelectorAll only sees what is rendered right now: long chats
 * load older turns when you scroll up, and virtualized lists unmount turns
 * that scroll out of view. So we (1) scroll to the top until the list stops
 * growing, then (2) walk down one viewport at a time, merging each snapshot
 * into the running list, twice, and compare the two passes.
 * DOM access is injected so this logic is testable without a browser.
 */
export interface ScrollHooks {
  /** Messages currently rendered, in DOM order. */
  snapshot(): SimpleMessageInput[];
  /** Scroll position of the chat container. */
  metrics(): { top: number; height: number; view: number };
  scrollTo(top: number): void;
  sleep(ms: number): Promise<void>;
}

export interface ScrollOptions {
  settleMs?: number;
  stableNeeded?: number;
  maxUpPasses?: number;
  maxDownSteps?: number;
  /** Overall time budget; the result is flagged truncated when exceeded. */
  deadlineMs?: number;
  now?: () => number;
}

export interface ScrollResult {
  messages: SimpleMessageInput[];
  /** Reached the top and the list stopped growing. */
  reachedTop: boolean;
  /** A pass scrolled all the way to the newest message. */
  reachedBottom?: boolean;
  /** Two full passes produced the same list. */
  stable: boolean;
  truncatedByTime: boolean;
}

const keyOf = (m: SimpleMessageInput) => `${m.role}\u0000${m.content}`;

/**
 * Append a snapshot taken further down the page to the running list. Windows
 * overlap, so find the longest run where the end of `acc` equals the start of
 * `snap` and append only what follows. Identical messages that really repeat
 * (e.g. "continue" twice) survive because only the overlap is dropped.
 */
export function mergeSnapshot(acc: SimpleMessageInput[], snap: SimpleMessageInput[]): SimpleMessageInput[] {
  if (snap.length === 0) return acc;
  if (acc.length === 0) return [...snap];
  const max = Math.min(acc.length, snap.length);
  for (let k = max; k >= 1; k--) {
    let same = true;
    for (let i = 0; i < k; i++) {
      if (keyOf(acc[acc.length - k + i]) !== keyOf(snap[i])) { same = false; break; }
    }
    if (same) return [...acc, ...snap.slice(k)];
  }
  // No overlap: the window jumped. Align on the last place the first item appeared, else append.
  const first = keyOf(snap[0]);
  for (let j = acc.length - 1; j >= 0; j--) {
    if (keyOf(acc[j]) === first) return [...acc.slice(0, j), ...snap];
  }
  return [...acc, ...snap];
}

async function downPass(h: ScrollHooks, o: Required<Omit<ScrollOptions, 'now'>>, expired: () => boolean): Promise<{ acc: SimpleMessageInput[]; bottom: boolean }> {
  let acc: SimpleMessageInput[] = [];
  let bottom = false;
  h.scrollTo(0);
  await h.sleep(o.settleMs);
  let stuck = 0;
  for (let step = 0; step < o.maxDownSteps && !expired(); step++) {
    acc = mergeSnapshot(acc, h.snapshot());
    const m = h.metrics();
    if (m.top + m.view >= m.height - 2) { bottom = true; break; }
    h.scrollTo(Math.min(m.top + Math.max(80, Math.floor(m.view * 0.8)), m.height - m.view));
    await h.sleep(o.settleMs);
    // The container refused to move (wrong element, or the page pins it): one
    // more settle for slow pages, then stop instead of spinning until the deadline.
    if (Math.abs(h.metrics().top - m.top) < 1) {
      if (++stuck >= 2) { acc = mergeSnapshot(acc, h.snapshot()); break; }
    } else stuck = 0;
  }
  return { acc, bottom };
}

export async function collectFullHistory(h: ScrollHooks, opts: ScrollOptions = {}): Promise<ScrollResult> {
  const o = {
    settleMs: opts.settleMs ?? 350,
    stableNeeded: opts.stableNeeded ?? 3,
    maxUpPasses: opts.maxUpPasses ?? 80,
    maxDownSteps: opts.maxDownSteps ?? 400,
    deadlineMs: opts.deadlineMs ?? 60_000,
  };
  const now = opts.now ?? Date.now;
  const t0 = now();
  const expired = () => now() - t0 > o.deadlineMs;

  // Phase 1: load older history until nothing new appears.
  let stableRuns = 0;
  let lastHeight = -1;
  let lastCount = -1;
  for (let i = 0; i < o.maxUpPasses && !expired(); i++) {
    h.scrollTo(0);
    await h.sleep(o.settleMs);
    const height = h.metrics().height;
    const count = h.snapshot().length;
    if (height === lastHeight && count === lastCount) stableRuns++;
    else stableRuns = 0;
    lastHeight = height;
    lastCount = count;
    if (stableRuns >= o.stableNeeded) break;
  }
  const reachedTop = stableRuns >= o.stableNeeded && h.metrics().top <= 2;

  // Phase 2: two full top-to-bottom passes.
  const pa = await downPass(h, o, expired);
  const pb = await downPass(h, o, expired);
  const a = pa.acc;
  const b = pb.acc;
  const stable = a.length === b.length && a.every((m, i) => keyOf(m) === keyOf(b[i]));
  const messages = b.length >= a.length ? b : a;
  return { messages, reachedTop, reachedBottom: pa.bottom || pb.bottom, stable, truncatedByTime: expired() };
}

/** Plain-language warnings about a possibly incomplete page capture. */
export function captureWarnings(
  messages: Array<{ role: string }>,
  r?: Pick<ScrollResult, 'reachedTop' | 'reachedBottom' | 'stable' | 'truncatedByTime'>,
  lang: 'zh' | 'en' | 'bi' = 'bi',
): string[] {
  const pick = (zh: string, en: string) => (lang === 'zh' ? zh : lang === 'en' ? en : `${zh} / ${en}`);
  const w: string[] = [];
  if (r && !r.reachedTop) w.push(pick('没能滚到对话最顶部，更早的消息可能没读到', 'could not reach the top of the chat; older messages may be missing'));
  if (r && r.reachedBottom === false && !r.truncatedByTime) w.push(pick('没能滚到对话最底部，后面的消息可能没读到', 'could not reach the bottom of the chat; newer messages may be missing'));
  if (r && !r.stable) w.push(pick('两次读取的内容不一致，页面可能还在加载', 'two passes disagreed; the page may still be loading'));
  if (r?.truncatedByTime) w.push(pick('读取超时，只读到一部分', 'timed out; only part of the chat was read'));
  const users = messages.filter((m) => m.role === 'user').length;
  const assistants = messages.filter((m) => m.role === 'assistant').length;
  if (users > 0 && Math.abs(users - assistants) > 1) {
    w.push(pick(`用户 ${users} 条、助手 ${assistants} 条，数量对不上，可能漏读`, `${users} user vs ${assistants} assistant messages; some may be missing`));
  }
  return w;
}
