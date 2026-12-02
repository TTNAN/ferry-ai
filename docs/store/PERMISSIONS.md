# Ferry permission justifications (store review draft)

## English

- **activeTab** - To read the conversation on the AI chat page only
  after you click the toolbar button, and to place the archive and
  handoff prompt into the target page's composer only when you click
  "Continue here". Nothing happens without a click.
- **tabs** - To find which tab is active so the take-away and continue
  actions reach the page you are looking at.
- **storage** - To keep the captured archive in local extension storage
  between "Take this chat" and "Continue here" (which usually happen in
  different tabs).
- **unlimitedStorage** - Long conversations with many messages can
  exceed the default storage quota; the archive must fit locally.
- **Content script site access** - The content script declares only the
  AI chat sites Ferry supports (chatgpt.com, claude.ai, grok.com,
  chat.deepseek.com, kimi.com / kimi.moonshot.cn, doubao.com, yuanbao.tencent.com, gemini.google.com).
  It reads the conversation and fills the composer on your click;
  it never auto-submits and never sends data anywhere.
- **Not requested: downloads, clipboardWrite** - Archive export uses an
  in-page blob download, and no clipboard access is needed; both were
  removed from the manifest.

## 中文

- **activeTab**——只有当你点击工具栏按钮后,才读取当前 AI 聊天页的对话;只有当你点击"在这里继续"时,才把存档和引导语放进目标页输入框。不点击,什么都不发生。
- **tabs**——用于找到你正在看的那个标签页,让"带走"和"继续"作用在正确的页面上。
- **storage**——把捕获的存档保存在本地扩展存储里,以便在"带走这段对话"和"在这里继续"(通常在不同标签页)之间传递。
- **unlimitedStorage**——消息很多的长对话可能超出默认存储配额,存档必须能完整放在本地。
- **内容脚本站点范围**——只声明 Ferry 支持的 AI 聊天站(chatgpt.com、claude.ai、grok.com、chat.deepseek.com、kimi.com / kimi.moonshot.cn、doubao.com、yuanbao.tencent.com、gemini.google.com)。脚本在你点击时读取对话、填充输入框;绝不自动发送,也绝不把数据发往任何地方。
- **不再申请:downloads、clipboardWrite**——存档导出用页面内 blob 下载即可,也不需要读写剪贴板,两项已从清单中移除。
