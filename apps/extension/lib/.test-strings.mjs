// apps/extension/lib/strings.ts
function langFrom(ui, stored) {
  if (stored === "zh" || stored === "en") return stored;
  return (ui ?? "en").toLowerCase().startsWith("zh") ? "zh" : "en";
}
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
export {
  S,
  detailLabel,
  fieldLabel,
  langFrom
};
