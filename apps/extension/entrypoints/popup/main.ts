import { browser } from 'wxt/browser';

const app = document.getElementById('app')!;
app.innerHTML = `
  <div style="font:14px system-ui;padding:12px;min-width:220px">
    <strong>Ferry 摆渡口</strong>
    <p style="margin:8px 0">把这段对话带去另一个 AI。</p>
    <button id="take" style="display:block;width:100%;margin:4px 0">带走这段对话 / Take this chat</button>
    <button id="cont" style="display:block;width:100%;margin:4px 0">在这里继续 / Continue here</button>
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
    ? `已捕获并校验(${r.platform}):${r.manifest.messageCount} 条消息、${r.manifest.attachmentCount} 个附件、${r.branchCount} 条分支。`
    : `失败:${r?.error ?? '请先打开一个 ChatGPT 或 Claude 对话页'}`;
};
document.getElementById('cont')!.onclick = async () => {
  const r = await send('ferry:continue');
  document.getElementById('out')!.textContent = r?.ok
    ? '存档附件和引导语已就位,请检查后自己点发送。'
    : `失败:${r?.error ?? '未知错误'}`;
};
