import { browser } from 'wxt/browser';

const app = document.getElementById('app')!;
app.innerHTML = `
  <div style="font:14px system-ui;padding:12px;min-width:220px">
    <strong>Ferry</strong>
    <p style="margin:8px 0">Take this chat to another AI.</p>
    <button id="take" style="display:block;width:100%;margin:4px 0">Take this chat</button>
    <button id="cont" style="display:block;width:100%;margin:4px 0">Continue here</button>
    <pre id="out" style="white-space:pre-wrap;font-size:12px"></pre>
  </div>`;

async function send(type: string) {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { ok: false, error: 'no active tab' };
  return browser.tabs.sendMessage(tab.id, { type });
}

document.getElementById('take')!.onclick = async () => {
  const r = await send('ferry:take-away');
  document.getElementById('out')!.textContent = r?.ok
    ? `Captured: ${r.manifest.messageCount} messages, ${r.manifest.attachmentCount} attachments, ${r.branchCount} branches. Verified.`
    : `Failed: ${r?.error ?? 'open a ChatGPT or Claude chat first'}`;
};
document.getElementById('cont')!.onclick = async () => {
  const r = await send('ferry:continue');
  document.getElementById('out')!.textContent = r?.ok
    ? 'Archive uploaded and prompt placed. Review and press send.'
    : `Failed: ${r?.error ?? 'unknown'}`;
};
