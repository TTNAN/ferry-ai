<p align="center">
  <img src="docs/images/banner-zh.png" alt="Ferry 渡：把这段对话渡到另一个 AI" width="100%">
</p>

<p align="center">
  <a href="https://github.com/TTNAN/ferry-ai/releases"><img src="https://img.shields.io/github/v/release/TTNAN/ferry-ai?label=%E4%B8%8B%E8%BD%BD&color=0f9f91" alt="Release"></a>
  <img src="https://img.shields.io/badge/Chrome%20%C2%B7%20Edge%20%C2%B7%20Firefox-0b7f74" alt="Chrome · Edge · Firefox">
  <img src="https://img.shields.io/badge/%E6%9C%AC%E5%9C%B0%E5%A4%84%E7%90%86-%E6%97%A0%20Ferry%20%E6%9C%8D%E5%8A%A1%E5%99%A8-2dd4bf" alt="本地处理 · 无 Ferry 服务器">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-6b7280" alt="GPL-3.0"></a>
</p>

<p align="center"><b>中文</b> · <a href="README_EN.md">English</a></p>

# Ferry 渡

**把这段对话，渡到另一个 AI。**

> 最新版本 **v0.3.0**，在 [Releases](https://github.com/TTNAN/ferry-ai/releases/latest) 下载 Chrome、Edge、Firefox 安装包。附件是否送到以回执为准。

把正在进行的对话带到另一个 AI：保留消息、附件和上下文，接着刚才的思路继续。Ferry 是一个开源浏览器扩展，支持 ChatGPT、Claude、Gemini、DeepSeek、Kimi、豆包、元宝、Grok 等平台。

本地处理 · 无 Ferry 服务器 · 不自动发送 · 官网 [ferry.lovie.me](https://ferry.lovie.me/)

<p align="center"><img src="docs/images/preview.webp" alt="Ferry 弹窗：选择目标、迁移进度、回执" width="100%"></p>

<p align="center"><img src="docs/images/transfer-zh.gif" alt="Ferry 迁移动画：读取、打包、打开目标、放入附件、确认，最后给出回执" width="360"></p>

## 它能做什么

- **一键迁移**：在 AI 对话页点帆船图标，选目标，点“在 X 中继续”。Ferry 读取完整对话，打开目标网站的新对话，放入存档附件和一段引导语，由你检查后发送。也可以用快捷键 `Alt+Shift+F` 或右键菜单。
- **每次迁移独立**：每一次迁移都有自己的任务和冻结的对话快照，同时迁移多段对话也不会串。可以取消、重试；关闭目标标签页会自动取消。
- **看得见送到了什么**：回执分三段——来源读取、本地存档、目标交付——每个附件单独标明“目标页已显示 / 待确认 / 被拒收 / 未交付 / 已排除”和原因。纯文本粘贴时，附件一律标记为未交付。
- **目标不收文件也能送到**：依次尝试完整存档 zip → Markdown → TXT → 文本；网站拒收（如未登录）时直接改文本，不反复上传；输入框原有草稿会保留。
- **长对话先问一句**：较长的对话会先停下，可选完整迁移、最近 N 轮、分段、精简模式或下载存档；短对话不打断。token 数为估算值。
- **选择性迁移与隐私检查**：按轮数、范围或逐条挑选消息，只要你的或只要 AI 的，包含或排除附件和分支。可以先在本地扫描 API Key、令牌、私钥、数据库连接、邮箱、手机号等，脱敏只作用于这次迁移的副本。
- **历史、项目、记忆、预设**：IndexedDB 本地存储（相同附件只存一份），全文搜索和筛选；项目空间把不同平台的对话归在一起并生成项目上下文；记忆组合作为新 AI 的开场上下文；常用迁移方式存成预设。
- **导出与阅读器**：完整 / 精简 zip、Markdown、JSON、TXT、HTML（可打印为 PDF）；存档阅读器安全打开 .aictx 文件。
- **从某一条开始带走**：消息旁的帆船按钮可以从那一条开始迁移，或只带走一条（可在设置里关闭，位置取决于平台页面结构）。
- **本地摘要（可选）**：连接你电脑上的 Ollama，为存档生成交接摘要；默认关闭，Ferry 只连本机地址。
- **导入与编程交接**：导入 ChatGPT、Claude 官方数据导出和 Open WebUI 导出；为 Claude Code、Codex、Cursor 生成 HANDOFF.md。

## 安装

Ferry 还没有上架商店。到 [Releases](https://github.com/TTNAN/ferry-ai/releases) 下载对应浏览器的 zip：

- **Chrome / Edge**：解压 → 打开 `chrome://extensions`（或 `edge://extensions`）→ 打开“开发者模式” → “加载已解压的扩展程序”，选择解压出的文件夹。
- **Firefox**：打开 `about:debugging#/runtime/this-firefox` → “临时载入附加组件”，选择 zip 里的 `manifest.json`（重启后需重新载入）。

详细步骤见 [INSTALL_ZH.md](INSTALL_ZH.md)。

## 支持平台

下表由 `apps/extension/lib/platforms.ts` 生成，扩展、官网和 README 用同一份数据。“未验证”表示只有录制数据或模拟页面的自动化测试，还没有在真实账号上测过。

<!-- platforms:start -->
| 平台 | 读取方式 | 附件 | 分支 | 真实验证（读取 / 放入） | 已知限制 |
|---|---|---|---|---|---|
| ChatGPT | 网页接口 | ✓ | ✓ | 未验证 / 未验证 | 附件经 ChatGPT 的文件接口下载，过期的文件读不到。 |
| Claude | 网页接口 | ✓ | ✓ | 未验证 / 未验证 | 上传的文档以 Claude 提取的文本保存，不一定是原文件。 |
| Gemini | 接口 + 页面兜底 | ✓ | 一条可见 | 访客模式 / 未验证 | Gemini 只保留一条可见分支；代码沙盒里已删除的文件拿不到；Firefox 读不到没有直链的文件卡片。 |
| DeepSeek | 接口 + 页面兜底 | ✓ | ✓ | 未验证 / 未验证 | 接口读不到时退回页面抓取，此时看不到分支。 |
| Kimi | 接口 + 页面兜底 | ✓ | ✓ | 未验证 / 访客模式 | 未登录时 Kimi 拒收文件，Ferry 改为文本。 |
| 豆包 | 仅页面 | ✓ | — | 未验证 / 未验证 | 只读页面内容：看不到分支和工具调用，也没有时间戳。 |
| 元宝 | 仅页面 | ✓ | — | 访客模式 / 未验证 | 只读页面内容：看不到分支和工具调用。 |
| Grok | 接口 + 页面兜底 | ✓ | ✓ | 未验证 / 未验证 | 接口为尽力实现，页面改版可能失效。 |
<!-- platforms:end -->

## 隐私与数据

- Ferry 在你打开的 AI 页面里、用你的登录状态读取对话；存档在你的电脑上生成，保存在浏览器的 IndexedDB 里；偏好设置在扩展存储里。
- 没有 Ferry 服务器、账号、云端数据库、遥测或统计；不会替你点发送；默认不调用任何外部模型。
- **注意目标网站的行为**：附件放进目标 AI 网站后，网站可能立即上传它，即使你还没点发送。第一次迁移文件前，Ferry 会提示这一点。
- 完整存档的 `raw/source.json` 保存平台原始响应，可能含界面上没显示的字段；放入目标时默认不带，分享请用精简存档。
- 历史保存策略可选：不保存、浏览器关闭后、24 小时 / 7 天 / 30 天、最近 10 / 30 / 100 条、手动管理。收藏的记录和进行中的迁移不会被自动清除。

## 已知限制

- 网页注入是参考资料，不是真实聊天轮次：目标 AI 把存档当参考读，不是“自己的记忆”。
- “目标页已显示”只说明页面显示了附件且没报错，不代表 AI 读懂了。
- 上传结果靠观察页面判断（附件卡片、报错提示），各网站样式不同，可能显示为“待确认”。
- 平台改版可能让适配器失效；Firefox 读不到没有直链的文件卡片。
- 本地摘要可能遗漏细节，使用前请核对；消息旁的帆船按钮在真实网站上的位置还没逐一验证。

## 故障排除

- **“页面还没准备好”**：扩展安装前打开的标签页需要刷新一次。
- **目标网站显示未登录**：先登录，再点回执里的“重试”。
- **附件“未交付”**：看回执里的原因；可以用“下载缺失附件”，手动拖进目标对话。
- **读取不完整**：滚动一下原对话再试；仍不行请提 issue，附上回执里的诊断信息（已脱敏）。

## 开发

```bash
npm ci
npm test                 # 构建各包并运行全部单元测试
npm run typecheck
npm run build:extension  # Chrome 版到 apps/extension/.output/chrome-mv3
npm run zip:all          # Chrome、Edge、Firefox 三个 zip
npm run build:website    # 官网静态文件到 apps/website/dist
npm run e2e              # 模拟页面上的端到端迁移测试（需要 playwright）
npm run check:website    # 官网多视口、深浅色和可访问性检查
```

- 架构：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- 测试与真实账号测试清单：[docs/TESTING.md](docs/TESTING.md)
- 升级进度：[docs/UPGRADE_PROGRESS.md](docs/UPGRADE_PROGRESS.md)
- 更新日志：[CHANGELOG.md](CHANGELOG.md)
- 贡献：[CONTRIBUTING.md](CONTRIBUTING.md)

## 许可证

GPL-3.0。
