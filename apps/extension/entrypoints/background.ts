import { browser } from 'wxt/browser';
import { continueRetry } from '../lib/open-continue';

// Ferry runs entirely in the browser. No backend, no telemetry.
// The popup closes as soon as a new tab takes focus, so "Open and continue"
// is carried out here: open the target, wait for it to load, then ask its
// content script to continue. The outcome is kept for the popup to show.
export default defineBackground(() => {
  browser.runtime.onMessage.addListener((msg: any) => {
    if (msg?.type === 'ferry:open-and-continue' && typeof msg.url === 'string') {
      void openAndContinue(msg.url, msg.platform ?? '');
      return Promise.resolve({ ok: true });
    }
    return undefined;
  });
});

async function openAndContinue(url: string, platform: string) {
  const tab = await browser.tabs.create({ url, active: true });
  const tabId = tab.id;
  if (tabId === undefined) return;
  await waitForComplete(tabId);
  const result = await continueRetry({
    send: () => browser.tabs.sendMessage(tabId, { type: 'ferry:continue' }),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  });
  await browser.storage.local.set({ ferryLastContinue: { at: Date.now(), platform, result } });
}

function waitForComplete(tabId: number, timeoutMs = 30_000): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      browser.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve();
    };
    const listener = (id: number, info: { status?: string }) => {
      if (id === tabId && info.status === 'complete') done();
    };
    const timer = setTimeout(done, timeoutMs);
    browser.tabs.onUpdated.addListener(listener);
    browser.tabs.get(tabId).then((t) => { if (t.status === 'complete') done(); }).catch(() => {});
  });
}
