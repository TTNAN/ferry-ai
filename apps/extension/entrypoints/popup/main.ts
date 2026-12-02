import { browser } from 'wxt/browser';

const app = document.getElementById('app')!;
app.innerHTML = `
  <div style="font:14px system-ui;padding:12px;min-width:220px">
    <strong>Ferry 摆渡口</strong>
    <p style="margin:8px 0">把这段对话带去另一个 AI。</p>
    <button id="take" style="display:block;width:100%;margin:4px 0">带走这段对话 / Take this chat</button>
    <button id="cont" style="display:block;width:100%;margin:4px 0">在这里继续 / Continue here</button>
    <button id="exp" style="display:block;width:100%;margin:4px 0">导出存档 / Export archive</button>
    <button id="expnr" style="display:block;width:100%;margin:4px 0">导出(不含 raw 层)/ Export without raw</button>
    <pre id="out" style="white-space:pre-wrap;font-size:12px"></pre>
  </div>`;

async function send(msg: string | Record<string, unknown>): Promise<any> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { ok: false, error: 'no active tab' };
  return browser.tabs.sendMessage(tab.id, typeof msg === 'string' ? { type: msg } : msg);
}

document.getElementById('take')!.onclick = async () => {
  const r = await send('ferry:take-away');
  const out = document.getElementById('out')!;
  if (!r?.ok) {
    out.textContent = `失败:${r?.error ?? '请先打开一个支持的对话页 / open a supported chat page first'}`;
    return;
  }
  const size = r.archiveBytes ? (r.archiveBytes > 1_000_000 ? `${(r.archiveBytes / 1_000_000).toFixed(1)} MB` : `${Math.ceil(r.archiveBytes / 1000)} KB`) : null;
  const lines = [
    `已捕获并校验(${r.platform}):${r.manifest.messageCount} 条消息、${r.manifest.attachmentCount} 个附件、${r.branchCount} 条分支。`,
  ];
  if (size) lines.push(`存档大小 / archive size: ${size}`);
  if (r.report) {
    const t = r.report.totals;
    lines.push(
      `逐项回执:保留 ${t.preserved} / 转换 ${t.converted} / 丢失 ${t.lost}` +
        (t.rawRetained ? ` / raw 层留存 ${t.rawRetained}` : '')
    );
    const all = [...r.report.fields, ...r.report.messages.flatMap((m: any) => m.fields)];
    const fmt = (f: any) => `  · ${f.field}${f.detail ? ' - ' + f.detail : ''}`;
    const rawRetained = all.filter((f) => f.status === 'raw-retained').map(fmt);
    const lost = all.filter((f) => f.status === 'lost').map(fmt);
    if (rawRetained.length)
      lines.push('可读层未收录(raw 层留存)/ not in the readable layer (retained in raw):', ...rawRetained);
    if (lost.length) lines.push('丢失明细 / lost:', ...lost);
    else if (!rawRetained.length) lines.push('没有丢失项 / nothing lost.');
    if (r.rawIncluded)
      lines.push(
        '存档含 raw/source.json:平台原始响应逐字留存,可能含可读层未显示的字段;上传或分享此存档即一并包含 / The archive includes raw/source.json: the platform\'s verbatim raw responses, which may contain fields not shown in the readable layer. Uploading or sharing this archive includes them.'
      );
  }
  out.textContent = lines.join('\n');
};
document.getElementById('cont')!.onclick = async () => {
  const r = await send('ferry:continue');
  const out = document.getElementById('out')!;
  if (!r?.ok) {
    out.textContent = `失败:${r?.error ?? '未知错误'}`;
    return;
  }
  if (r.formatUsed === 'paste')
    out.textContent = '该站没有可用的文件上传,已把引导语和对话全文直接放进输入框,请检查后自己点发送。 / No usable upload here: prompt and full transcript were placed in the composer. Review and send yourself.';
  else if (r.formatUsed === 'transcript-md' || r.formatUsed === 'transcript-txt')
    out.textContent = '该站不收 zip,已改用单文件对话记录(.md/.txt,不含 raw 层)+引导语,请检查后自己点发送。 / This site rejects zip: a single-file transcript (no raw layer) plus the prompt are ready. Review and send yourself.';
  else
    out.textContent = '存档附件和引导语已就位,请检查后自己点发送。';
};

async function exportZip(includeRaw: boolean) {
  const r = await send({ type: 'ferry:export', includeRaw });
  const out = document.getElementById('out')!;
  out.textContent = r?.ok
    ? `已导出 ${r.filename}(${r.bytes > 1_000_000 ? (r.bytes / 1_000_000).toFixed(1) + ' MB' : Math.ceil(r.bytes / 1000) + ' KB'})${includeRaw ? '' : ',不含 raw 层'}`
    : `失败:${r?.error ?? '请先带走一段对话 / take a chat first'}`;
}
document.getElementById('exp')!.onclick = () => exportZip(true);
document.getElementById('expnr')!.onclick = () => exportZip(false);
