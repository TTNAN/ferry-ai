import { browser } from 'wxt/browser';
import { buildHandoffPrompt, buildTranscript, buildArchiveEntries, createZip, type Conversation } from '@ferry/core';

const app = document.getElementById('app')!;
app.innerHTML = `
  <style>
    @font-face {
      font-family: 'Inter';
      src: url('fonts/inter-latin-400-normal.woff2') format('woff2');
      font-weight: 400; font-style: normal; font-display: swap;
    }
    @font-face {
      font-family: 'Inter';
      src: url('fonts/inter-latin-600-normal.woff2') format('woff2');
      font-weight: 600; font-style: normal; font-display: swap;
    }
    @font-face {
      font-family: 'Inter';
      src: url('fonts/inter-latin-700-normal.woff2') format('woff2');
      font-weight: 700; font-style: normal; font-display: swap;
    }
    .ferry {
      font: 14px/1.5 'Inter', -apple-system, 'SF Pro Text', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif;
      width: 300px;
      padding: 16px;
      background: #f7f4ee;
      color: #1c2230;
    }
    .ferry-head { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
    .ferry-head h1 { font-size: 16px; margin: 0; font-weight: 700; letter-spacing: 0.02em; }
    .ferry-head .zh { color: #1f3a6e; }
    .ferry-sub { margin: 0 0 14px; font-size: 12px; color: #6b7280; }
    .ferry button {
      display: block; width: 100%; margin: 0 0 8px; padding: 9px 12px;
      border-radius: 10px; border: 1px solid transparent; cursor: pointer;
      font: inherit; font-size: 13px; text-align: left;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .ferry button:focus-visible { outline: 2px solid #1f3a6e; outline-offset: 2px; }
    .btn-primary { background: #1f3a6e; color: #fff; font-weight: 600; }
    .btn-primary:hover { background: #182f59; }
    .btn-secondary { background: #fff; border-color: #d8d2c4; color: #1c2230; }
    .btn-secondary:hover { border-color: #1f3a6e; color: #1f3a6e; }
    .ferry-exports { display: flex; gap: 8px; }
    .ferry-exports button { flex: 1; font-size: 12px; padding: 7px 10px; }
    .ferry-out {
      margin: 10px 0 0; padding: 10px 12px; max-height: 220px; overflow: auto;
      background: #fff; border: 1px solid #e4ded0; border-radius: 10px;
      white-space: pre-wrap; word-break: break-word;
      font: 12px/1.6 ui-monospace, "SF Mono", Menlo, Consolas, monospace;
      color: #374151;
    }
    .ferry-out:empty { display: none; }
  </style>
  <div class="ferry">
    <div class="ferry-head">
      <img src="icon/128.png" alt="" width="28" height="28" style="border-radius:7px;flex:none">
      <h1>Ferry <span class="zh">渡</span></h1>
    </div>
    <p class="ferry-sub">把这段对话带去另一个 AI。</p>
    <button id="take" class="btn-primary">带走这段对话 / Take this chat</button>
    <button id="cont" class="btn-secondary">在这里继续 / Continue here</button>
    <div class="ferry-exports">
      <button id="exp" class="btn-secondary">导出存档 / Export archive</button>
      <button id="expnr" class="btn-secondary">导出(不含 raw 层)/ Export without raw</button>
    </div>
    <pre id="out" class="ferry-out"></pre>
  </div>`;

const SUPPORTED = 'ChatGPT、Claude、Grok、DeepSeek、Kimi、豆包、元宝、Gemini';

async function send(msg: string | Record<string, unknown>): Promise<any> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { ok: false, error: 'no active tab' };
  try {
    return await browser.tabs.sendMessage(tab.id, typeof msg === 'string' ? { type: msg } : msg);
  } catch {
    // The content script only runs on supported sites, so an unanswered
    // message means this tab is unsupported - never fail silently.
    return { ok: false, unsupported: true };
  }
}

async function loadStored(): Promise<Conversation | undefined> {
  const { ferryConversation } = await browser.storage.local.get('ferryConversation');
  const conv = ferryConversation as Conversation | undefined;
  // An archive with 0 messages is a failed capture: treat it as nothing stored,
  // so export/copy/continue cannot hand an empty archive to anything.
  return conv && conv.messages && conv.messages.length > 0 ? conv : undefined;
}

function downloadZip(conv: Conversation, includeRaw: boolean): { filename: string; bytes: number } {
  const effective = includeRaw ? conv : { ...conv, raw: undefined };
  const zip = createZip(buildArchiveEntries(effective));
  const filename = `${conv.manifest.conversationId}.aictx${includeRaw ? '' : '.no-raw'}.zip`;
  const url = URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { filename, bytes: zip.length };
}

/** Fallback panel for sites with no Ferry adapter: copy or download, never silence. */
function showUnsupportedContinue(out: HTMLElement) {
  out.textContent = `这个站点不在支持列表里,没法直接放进输入框。你可以改用下面两种方式带过去 / This site is not supported yet (${SUPPORTED}). Use one of these instead:`;
  const bar = document.createElement('div');
  bar.className = 'ferry-exports';
  const copy = document.createElement('button');
  copy.className = 'btn-secondary';
  copy.textContent = '复制全文+引导语 / Copy transcript + prompt';
  copy.onclick = async () => {
    const conv = await loadStored();
    if (!conv) {
      out.textContent = '还没有带走任何对话,请先在支持的站点点"带走这段对话"。 / No captured conversation - take a chat on a supported site first.';
      return;
    }
    const text = `${buildHandoffPrompt(conv, 'inline')}\n\n${buildTranscript(conv)}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    out.textContent = '已复制引导语和全文(可读层,不含 raw)。到目标站点粘贴,检查后自己点发送。 / Copied the prompt and full transcript (readable layer only, no raw). Paste it on the target site, review, and send yourself.';
  };
  const dl = document.createElement('button');
  dl.className = 'btn-secondary';
  dl.textContent = '下载存档 / Download archive';
  dl.onclick = async () => {
    const conv = await loadStored();
    if (!conv) {
      out.textContent = '还没有带走任何对话,请先在支持的站点点"带走这段对话"。 / No captured conversation - take a chat on a supported site first.';
      return;
    }
    const { filename } = downloadZip(conv, true);
    out.textContent = `已下载 ${filename},手动上传到目标站点即可。 / Downloaded ${filename} - upload it to the target site manually.`;
  };
  bar.append(copy, dl);
  out.after(bar);
  bar.scrollIntoView({ block: 'nearest' });
}

document.getElementById('take')!.onclick = async () => {
  const r = await send('ferry:take-away');
  const out = document.getElementById('out')!;
  if (r?.unsupported) {
    out.textContent = `这个站点不支持带走。目前支持:${SUPPORTED}。 / Take-away is not supported on this site. Supported: ChatGPT, Claude, Grok, DeepSeek, Kimi, Doubao, Yuanbao, Gemini.`;
    return;
  }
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
      `逐项回执:保留 ${t.preserved} / 转换 ${t.converted} / Ferry 丢失 ${t.lost}` +
        (t.notProvided ? ` / 来源未提供 ${t.notProvided}` : '') +
        (t.rawRetained ? ` / raw 层留存 ${t.rawRetained}` : '')
    );
    const all = [...r.report.fields, ...r.report.messages.flatMap((m: any) => m.fields)];
    const fmt = (f: any) => `  · ${f.field}${f.detail ? ' - ' + f.detail : ''}`;
    const rawRetained = all.filter((f) => f.status === 'raw-retained').map(fmt);
    const lost = all.filter((f) => f.status === 'lost').map(fmt);
    if (rawRetained.length)
      lines.push('可读层未收录(raw 层留存)/ not in the readable layer (retained in raw):', ...rawRetained);
    // "Not provided" = the source never exposed it; collapse repeats per field.
    const np = new Map<string, number>();
    for (const f of all.filter((x) => x.status === 'not-provided')) np.set(f.field, (np.get(f.field) ?? 0) + 1);
    if (np.size)
      lines.push(
        '来源没有提供(不是 Ferry 丢的)/ not provided by the source (not lost by Ferry):',
        ...[...np].map(([field, n]) => `  · ${field}${n > 1 ? `:${n} 条消息都没有 / not provided for ${n} messages` : ''}`)
      );
    if (lost.length) lines.push('Ferry 丢失明细 / lost by Ferry:', ...lost);
    else if (!rawRetained.length) lines.push('Ferry 没有丢失任何内容 / nothing lost by Ferry.');
    if (r.rawIncluded)
      lines.push(
        '存档含 raw/source.json:平台原始响应逐字留存,可能含可读层未显示的字段;上传或分享此存档即一并包含 / The archive includes raw/source.json: the platform\'s verbatim raw responses, which may contain fields not shown in the readable layer. Uploading or sharing this archive includes them.'
      );
  }
  if (r.warnings?.length)
    lines.push('注意:这次读取可能不完整 / this capture may be incomplete:', ...r.warnings.map((w: string) => `  · ${w}`));
  out.textContent = lines.join('\n');
};
document.getElementById('cont')!.onclick = async () => {
  const r = await send('ferry:continue');
  const out = document.getElementById('out')!;
  if (r?.unsupported) {
    showUnsupportedContinue(out);
    return;
  }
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
  const out = document.getElementById('out')!;
  // Built in the popup from local storage: works on any tab, supported or not.
  const conv = await loadStored();
  if (!conv) {
    out.textContent = '失败:请先带走一段对话 / take a chat first (没有可导出的内容:上次带走为 0 条消息或还没带走 / nothing to export: the last take captured 0 messages or none was taken)';
    return;
  }
  const { filename, bytes } = downloadZip(conv, includeRaw);
  const size = bytes > 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.ceil(bytes / 1000)} KB`;
  out.textContent = `已导出 ${filename}(${size})${includeRaw ? '' : ',不含 raw 层'}`;
}
document.getElementById('exp')!.onclick = () => exportZip(true);
document.getElementById('expnr')!.onclick = () => exportZip(false);
