# Ferry 0.3 preview · Permission rationale / 权限用途

| Permission | English | 中文 |
|---|---|---|
| activeTab, tabs | Identify the active conversation and bind a transfer to its target tab. Track closure or navigation to clean up tasks. | 识别当前对话，将任务绑定到指定标签页，在关闭或离开页面时清理任务。 |
| contextMenus | Start a transfer from the browser menu. | 通过右键菜单发起迁移。 |
| storage, unlimitedStorage | Keep preferences, local archives and temporary transfer data, including large attachments. Device space still limits storage. | 保存设置、存档和临时任务，支持较大的附件，仍受磁盘空间限制。 |
| Content scripts | Locate messages and place selected content on ChatGPT, Claude, Gemini, DeepSeek, Kimi, Doubao, Yuanbao and Grok. See packaged manifest for domains. | 在所列八个平台定位消息和放入所选内容，具体域名见安装包清单。 |
| *.googleusercontent.com, *.usercontent.google.com, lh3.google.com | Retrieve media linked from Google conversations. | 读取 Google 对话引用的媒体。 |
| Optional HTTP localhost and 127.0.0.1 | List models and request summaries from the local Ollama service when configured. | 配置本机 Ollama 后查询模型并请求摘要。 |
