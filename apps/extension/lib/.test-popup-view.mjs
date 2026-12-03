// apps/extension/lib/strings.ts
var S = {
  subtitle: { zh: "\u628A\u8FD9\u6BB5\u5BF9\u8BDD\u5E26\u53BB\u53E6\u4E00\u4E2A AI\u3002", en: "Take this chat to another AI." },
  take: { zh: "\u5E26\u8D70\u8FD9\u6BB5\u5BF9\u8BDD", en: "Take this chat" },
  cont: { zh: "\u5728\u8FD9\u91CC\u7EE7\u7EED", en: "Continue here" },
  exp: { zh: "\u5BFC\u51FA\u5B58\u6863", en: "Export archive" },
  expnr: { zh: "\u5BFC\u51FA(\u4E0D\u542B raw \u5C42)", en: "Export without raw" },
  /** The toggle shows the language it switches TO. */
  toggle: { zh: "EN", en: "\u4E2D\u6587" },
  supportedNames: {
    zh: "ChatGPT\u3001Claude\u3001Grok\u3001DeepSeek\u3001Kimi\u3001\u8C46\u5305\u3001\u5143\u5B9D\u3001Gemini",
    en: "ChatGPT, Claude, Grok, DeepSeek, Kimi, Doubao, Yuanbao, Gemini"
  },
  unsupportedTake: {
    zh: "\u8FD9\u4E2A\u7AD9\u70B9\u4E0D\u652F\u6301\u5E26\u8D70\u3002\u76EE\u524D\u652F\u6301:",
    en: "Take-away is not supported on this site. Supported: "
  },
  failedPrefix: { zh: "\u5931\u8D25:", en: "Failed: " },
  openChatFirst: { zh: "\u8BF7\u5148\u6253\u5F00\u4E00\u4E2A\u652F\u6301\u7684\u5BF9\u8BDD\u9875", en: "open a supported chat page first" },
  captured: {
    zh: (r) => `\u5DF2\u6355\u83B7\u5E76\u6821\u9A8C(${r.platform}):${r.manifest.messageCount} \u6761\u6D88\u606F\u3001${r.manifest.attachmentCount} \u4E2A\u9644\u4EF6\u3001${r.branchCount} \u6761\u5206\u652F\u3002`,
    en: (r) => `Captured and verified (${r.platform}): ${r.manifest.messageCount} messages, ${r.manifest.attachmentCount} attachments, ${r.branchCount} branches.`
  },
  archiveSize: { zh: "\u5B58\u6863\u5927\u5C0F: ", en: "archive size: " },
  receiptTotals: {
    zh: (t) => `\u9010\u9879\u56DE\u6267:\u4FDD\u7559 ${t.preserved} / \u8F6C\u6362 ${t.converted} / Ferry \u4E22\u5931 ${t.lost}` + (t.notProvided ? ` / \u6765\u6E90\u672A\u63D0\u4F9B ${t.notProvided}` : "") + (t.rawRetained ? ` / raw \u5C42\u7559\u5B58 ${t.rawRetained}` : ""),
    en: (t) => `Per-field receipt: preserved ${t.preserved} / converted ${t.converted} / lost by Ferry ${t.lost}` + (t.notProvided ? ` / not provided by source ${t.notProvided}` : "") + (t.rawRetained ? ` / retained in raw ${t.rawRetained}` : "")
  },
  rawRetainedHeader: {
    zh: "\u53EF\u8BFB\u5C42\u672A\u6536\u5F55(raw \u5C42\u7559\u5B58):",
    en: "Not in the readable layer (retained in raw):"
  },
  notProvidedHeader: {
    zh: "\u6765\u6E90\u6CA1\u6709\u63D0\u4F9B(\u4E0D\u662F Ferry \u4E22\u7684):",
    en: "Not provided by the source (not lost by Ferry):"
  },
  notProvidedForN: {
    zh: (n) => `:${n} \u6761\u6D88\u606F\u90FD\u6CA1\u6709`,
    en: (n) => `: not provided for ${n} messages`
  },
  lostHeader: { zh: "Ferry \u4E22\u5931\u660E\u7EC6:", en: "Lost by Ferry:" },
  nothingLost: { zh: "Ferry \u6CA1\u6709\u4E22\u5931\u4EFB\u4F55\u5185\u5BB9\u3002", en: "Nothing lost by Ferry." },
  rawIncluded: {
    zh: "\u5B58\u6863\u542B raw/source.json:\u5E73\u53F0\u539F\u59CB\u54CD\u5E94\u9010\u5B57\u7559\u5B58,\u53EF\u80FD\u542B\u53EF\u8BFB\u5C42\u672A\u663E\u793A\u7684\u5B57\u6BB5;\u4E0A\u4F20\u6216\u5206\u4EAB\u6B64\u5B58\u6863\u5373\u4E00\u5E76\u5305\u542B\u3002",
    en: "The archive includes raw/source.json: the platform's verbatim raw responses, which may contain fields not shown in the readable layer. Uploading or sharing this archive includes them."
  },
  warningsHeader: { zh: "\u6CE8\u610F:\u8FD9\u6B21\u8BFB\u53D6\u53EF\u80FD\u4E0D\u5B8C\u6574:", en: "Heads-up: this capture may be incomplete:" },
  unsupportedContinue: {
    zh: "\u8FD9\u4E2A\u7AD9\u70B9\u4E0D\u5728\u652F\u6301\u5217\u8868\u91CC,\u6CA1\u6CD5\u76F4\u63A5\u653E\u8FDB\u8F93\u5165\u6846\u3002\u4F60\u53EF\u4EE5\u6539\u7528\u4E0B\u9762\u4E24\u79CD\u65B9\u5F0F\u5E26\u8FC7\u53BB:",
    en: "This site is not supported yet, so Ferry cannot place the archive here. Use one of these instead:"
  },
  copyPrompt: { zh: "\u590D\u5236\u5168\u6587+\u5F15\u5BFC\u8BED", en: "Copy transcript + prompt" },
  downloadArchive: { zh: "\u4E0B\u8F7D\u5B58\u6863", en: "Download archive" },
  noStored: {
    zh: '\u8FD8\u6CA1\u6709\u5E26\u8D70\u4EFB\u4F55\u5BF9\u8BDD,\u8BF7\u5148\u5728\u652F\u6301\u7684\u7AD9\u70B9\u70B9"\u5E26\u8D70\u8FD9\u6BB5\u5BF9\u8BDD"\u3002',
    en: "No captured conversation - take a chat on a supported site first."
  },
  copied: {
    zh: "\u5DF2\u590D\u5236\u5F15\u5BFC\u8BED\u548C\u5168\u6587(\u53EF\u8BFB\u5C42,\u4E0D\u542B raw)\u3002\u5230\u76EE\u6807\u7AD9\u70B9\u7C98\u8D34,\u68C0\u67E5\u540E\u81EA\u5DF1\u70B9\u53D1\u9001\u3002",
    en: "Copied the prompt and full transcript (readable layer only, no raw). Paste it on the target site, review, and send yourself."
  },
  downloaded: {
    zh: (filename) => `\u5DF2\u4E0B\u8F7D ${filename},\u624B\u52A8\u4E0A\u4F20\u5230\u76EE\u6807\u7AD9\u70B9\u5373\u53EF\u3002`,
    en: (filename) => `Downloaded ${filename} - upload it to the target site manually.`
  },
  pasteDone: {
    zh: "\u8BE5\u7AD9\u6CA1\u6709\u53EF\u7528\u7684\u6587\u4EF6\u4E0A\u4F20,\u5DF2\u628A\u5F15\u5BFC\u8BED\u548C\u5BF9\u8BDD\u5168\u6587\u76F4\u63A5\u653E\u8FDB\u8F93\u5165\u6846,\u8BF7\u68C0\u67E5\u540E\u81EA\u5DF1\u70B9\u53D1\u9001\u3002",
    en: "No usable upload here: prompt and full transcript were placed in the composer. Review and send yourself."
  },
  transcriptDone: {
    zh: "\u8BE5\u7AD9\u4E0D\u6536 zip,\u5DF2\u6539\u7528\u5355\u6587\u4EF6\u5BF9\u8BDD\u8BB0\u5F55(.md/.txt,\u4E0D\u542B raw \u5C42)+\u5F15\u5BFC\u8BED,\u8BF7\u68C0\u67E5\u540E\u81EA\u5DF1\u70B9\u53D1\u9001\u3002",
    en: "This site rejects zip: a single-file transcript (no raw layer) plus the prompt are ready. Review and send yourself."
  },
  archiveReady: { zh: "\u5B58\u6863\u9644\u4EF6\u548C\u5F15\u5BFC\u8BED\u5DF2\u5C31\u4F4D,\u8BF7\u68C0\u67E5\u540E\u81EA\u5DF1\u70B9\u53D1\u9001\u3002", en: "The archive and prompt are in place. Review and send yourself." },
  unknownError: { zh: "\u672A\u77E5\u9519\u8BEF", en: "unknown error" },
  // content.ts messages
  zeroCaptured: {
    zh: "\u6CA1\u6709\u8BFB\u5230\u4EFB\u4F55\u6D88\u606F(0 \u6761),\u4E0D\u4F1A\u751F\u6210\u5B58\u6863\u3002\u8BF7\u6EDA\u52A8\u4E00\u4E0B\u5BF9\u8BDD\u518D\u8BD5\u4E00\u6B21,\u4ECD\u7136\u4E0D\u884C\u8BF7\u622A\u56FE\u53CD\u9988\u3002",
    en: "No messages were captured (0), so no archive was made. Scroll the chat once and retry; if it persists, send a screenshot."
  },
  noStoredContent: { zh: '\u8FD8\u6CA1\u6709\u5E26\u8D70\u7684\u5BF9\u8BDD,\u8BF7\u5148"\u5E26\u8D70\u8FD9\u6BB5\u5BF9\u8BDD"\u3002', en: "No captured conversation - run Take this chat first." },
  storedEmpty: {
    zh: '\u5DF2\u5B58\u7684\u5B58\u6863\u91CC\u6CA1\u6709\u6D88\u606F(0 \u6761),\u4E0D\u80FD\u7EE7\u7EED\u3002\u8BF7\u91CD\u65B0"\u5E26\u8D70\u8FD9\u6BB5\u5BF9\u8BDD"\u3002',
    en: "The stored archive has 0 messages, so Continue is blocked. Take the chat again."
  }
};
function fieldLabel(field, lang) {
  if (lang === "en") return field;
  const fixed = {
    content: "\u5185\u5BB9",
    timestamp: "\u65F6\u95F4\u6233",
    title: "\u6807\u9898",
    branches: "\u5206\u652F",
    toolCalls: "\u5DE5\u5177\u8C03\u7528",
    toolCall: "\u5DE5\u5177\u8C03\u7528"
  };
  if (fixed[field]) return fixed[field];
  if (field.startsWith("attachment:")) return `\u9644\u4EF6:${field.slice("attachment:".length)}`;
  if (field.startsWith("omitted:")) return `\u7701\u7565:${field.slice("omitted:".length)}`;
  return field;
}
var DETAIL_ZH = {
  "empty message body": "\u6D88\u606F\u6B63\u6587\u4E3A\u7A7A",
  "source did not provide a timestamp": "\u6765\u6E90\u6CA1\u6709\u63D0\u4F9B\u65F6\u95F4\u6233",
  "source did not provide a title": "\u6765\u6E90\u6CA1\u6709\u63D0\u4F9B\u6807\u9898",
  "bytes could not be fetched; reference kept": "\u6587\u4EF6\u5185\u5BB9\u6CA1\u6709\u62FF\u5230,\u4FDD\u7559\u4E86\u5F15\u7528",
  "this adapter cannot see branches; the source may have some": "\u8FD9\u4E2A\u9002\u914D\u5668\u770B\u4E0D\u5230\u5206\u652F,\u6765\u6E90\u53EF\u80FD\u6709",
  "this adapter cannot capture tool calls or reasoning": "\u8FD9\u4E2A\u9002\u914D\u5668\u6293\u4E0D\u5230\u5DE5\u5177\u8C03\u7528\u6216\u601D\u8003\u8FC7\u7A0B",
  "none present in source": "\u6765\u6E90\u91CC\u672C\u6765\u5C31\u6CA1\u6709"
};
function detailLabel(detail, lang) {
  if (lang === "en") return detail;
  if (DETAIL_ZH[detail]) return DETAIL_ZH[detail];
  const branch = detail.match(/^(\d+) branch\(es\) archived$/);
  if (branch) return `\u5DF2\u5B58\u6863 ${branch[1]} \u6761\u5206\u652F`;
  const role = detail.match(/^role (.+)$/);
  if (role) return `\u89D2\u8272 ${role[1]}`;
  return detail;
}

// apps/extension/lib/popup-view.ts
function shellHtml(lang) {
  return `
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
    .ferry-lang {
      margin-left: auto; padding: 2px 10px !important; width: auto !important;
      font-size: 11px !important; border-radius: 999px !important;
      background: #fff !important; border: 1px solid #d8d2c4 !important; color: #6b7280 !important;
      text-align: center !important;
    }
    .ferry-lang:hover { border-color: #1f3a6e !important; color: #1f3a6e !important; }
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
      <h1>Ferry <span class="zh">\u6E21</span></h1>
      <button id="langtoggle" class="ferry-lang" title="">${S.toggle[lang]}</button>
    </div>
    <p class="ferry-sub">${S.subtitle[lang]}</p>
    <button id="take" class="btn-primary">${S.take[lang]}</button>
    <button id="cont" class="btn-secondary">${S.cont[lang]}</button>
    <div class="ferry-exports">
      <button id="exp" class="btn-secondary">${S.exp[lang]}</button>
      <button id="expnr" class="btn-secondary">${S.expnr[lang]}</button>
    </div>
    <pre id="out" class="ferry-out"></pre>
  </div>`;
}
function fmtSize(bytes) {
  return bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.ceil(bytes / 1e3)} KB`;
}
function receiptLines(r, lang) {
  const lines = [S.captured[lang](r)];
  if (r.archiveBytes) lines.push(`${S.archiveSize[lang]}${fmtSize(r.archiveBytes)}`);
  if (r.report) {
    const t = r.report.totals;
    lines.push(S.receiptTotals[lang](t));
    const all = [...r.report.fields, ...r.report.messages.flatMap((m) => m.fields)];
    const fmt = (f) => `  \xB7 ${fieldLabel(f.field, lang)}${f.detail ? " - " + detailLabel(f.detail, lang) : ""}`;
    const rawRetained = all.filter((f) => f.status === "raw-retained").map(fmt);
    const lost = all.filter((f) => f.status === "lost").map(fmt);
    if (rawRetained.length) lines.push(S.rawRetainedHeader[lang], ...rawRetained);
    const np = /* @__PURE__ */ new Map();
    for (const f of all.filter((x) => x.status === "not-provided")) np.set(f.field, (np.get(f.field) ?? 0) + 1);
    if (np.size)
      lines.push(
        S.notProvidedHeader[lang],
        ...[...np].map(([field, n]) => `  \xB7 ${fieldLabel(field, lang)}${n > 1 ? S.notProvidedForN[lang](n) : ""}`)
      );
    if (lost.length) lines.push(S.lostHeader[lang], ...lost);
    else if (!rawRetained.length) lines.push(S.nothingLost[lang]);
    if (r.rawIncluded) lines.push(S.rawIncluded[lang]);
  }
  if (r.warnings?.length)
    lines.push(S.warningsHeader[lang], ...r.warnings.map((w) => `  \xB7 ${w}`));
  return lines;
}
export {
  fmtSize,
  receiptLines,
  shellHtml
};
