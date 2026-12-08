<p align="center">
  <img src="docs/images/banner-zh.png" alt="Ferry 渡:把这段对话带去另一个 AI" width="100%">
</p>

<p align="center">
  <a href="https://github.com/TTNAN/ferry-ai/releases"><img src="https://img.shields.io/github/v/release/TTNAN/ferry-ai?include_prereleases&label=%E4%B8%8B%E8%BD%BD&color=0fb89c" alt="Release"></a>
  <img src="https://img.shields.io/badge/Chrome%20%C2%B7%20Edge%20%C2%B7%20Firefox-0f766e" alt="Chrome · Edge · Firefox">
  <img src="https://img.shields.io/badge/隐私-纯本地-5fe3c0" alt="Local-only">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-6b7280" alt="GPL-3.0"></a>
</p>

<p align="center"><b>中文</b> · <a href="README_EN.md">English</a></p>

# Ferry 渡

**和 ChatGPT 聊到一半不满意?一键把这段对话带去 Claude、Gemini、DeepSeek、Kimi 接着聊。**

不用复制粘贴,不用重新交代背景。Ferry 把当前对话原样打包(消息、附件、分支),放进你选的另一个 AI,你检查一眼,点发送,接着聊。

<p align="center"><img src="docs/images/flow-zh.png" alt="一键带走 → 逐项核对 → 放进输入框" width="100%"></p>

## 为什么用 Ferry

- **真正的一键**:打开弹窗自动识别当前对话,点一下目标 AI,带走并在新标签页接着聊。快捷键 `Alt+Shift+F`、右键菜单"把这段对话渡到…"也行。
- **8 个 AI 任意互带**:ChatGPT、Claude、Gemini、DeepSeek、Kimi、豆包、元宝、Grok,不挑来源也不挑去处。
- **看得见丢了什么**:每次带走都有可视化的逐项回执,保留、转换、来源本来没有的、丢失的,一项项列清楚,不是"应该没问题"。
- **过程看得见**:弹窗关掉后,目标页右下角有进度卡片,读取、打包、放入输入框,一步一步显示。
- **长对话提前提醒**:估算对话长度,太长时提醒你挑上下文更大的 AI 或分段发送。
- **纯本地**:没有服务器、没有账号、没有统计。最近 10 次带走的对话只存在你的浏览器里,可以单条删除或一键清空。
- **你说了算**:Ferry 只把内容放进输入框,绝不替你点发送。深色、浅色、跟随系统随你选。

<p align="center"><img src="docs/images/popup-zh.png" alt="Ferry 弹窗:深色主界面和浅色逐项回执" width="100%"></p>

## 支持的平台

ChatGPT · Claude · Gemini · DeepSeek · Kimi · 豆包 · 元宝 · Grok(任意两两互带)

## 安装(1 分钟)

**Chrome / Edge**

1. 到 [Releases](https://github.com/TTNAN/ferry-ai/releases) 下载最新的 `ferryextension-*-chrome.zip`(Edge 用 `*-edge.zip`),解压。
2. 打开 `chrome://extensions`(Edge 是 `edge://extensions`),打开"开发者模式"。
3. 点"加载已解压的扩展程序",选刚解压的文件夹。工具栏出现帆船图标就装好了。

**Firefox**:下载 `*-firefox.zip`,打开 `about:debugging#/runtime/this-firefox` →"临时载入附加组件",选 zip 里的 `manifest.json`。

详细步骤和实测清单见 [INSTALL_ZH.md](INSTALL_ZH.md)。正式版发布后会上架 Chrome / Edge 商店。

## 怎么用

1. **一键渡过去**:在任一支持的 AI 聊天页点 Ferry 图标,弹窗会自动认出这段对话。在"渡到"里点目标 AI,再点"带走,在 X 继续"。Ferry 通过页面自己用的网页接口读取对话,全程在你的浏览器、你的登录态下完成。
2. **看进度、自己发送**:Ferry 新开目标 AI 的对话,放好存档附件和一段引导语,右下角卡片显示每一步。目标站拒收附件时,会自动改为把全文放进输入框。你检查后自己点发送。
3. **想先核对?** 点"只带走",看逐项回执,例如"28 条消息、2 个附件、1 条分支;保留 57、转换 2、Ferry 丢失 0",再决定渡到哪里。

更多用法:

- **快捷键** `Alt+Shift+F`(Mac 是 `⌥⇧F`):直接渡到上次选的 AI,在 `chrome://extensions/shortcuts` 里可以改。
- **右键菜单**:在聊天页右键 →"Ferry 渡:把这段对话渡到…"→ 选目标。
- **放进这里**:已经在目标 AI 的页面上了?点"放进这里"。
- **导出**:复制全文 + 引导语、下载完整存档,或下载不含平台原始响应的精简版(适合分享)。
- **最近带走**:点一条旧的就切换过去,悬停可删除,"清空"会删掉所有本地存档。

带上长期记忆(自定义指令、已存记忆)在计划中,还没做。

## 路线图

| 阶段 | 平台 | 状态 |
|---|---|---|
| 网页聊天 | ChatGPT、Claude、Gemini、DeepSeek、Kimi、豆包、元宝、Grok | 适配器已完成,实测进行中(见下表) |
| 下一批网页聊天 | Qwen、文小言、灵光;本地客户端导入(Cherry Studio、Chatbox) | 计划中 |
| 记忆迁移 | 自定义指令、已存记忆 | 计划中 |
| Agent 类 | Meta Muse、Hark | 走官方导出 + 记忆注入(见"诚实的限制") |
| Pro 线 | Antigravity、Claude Code、Codex(本地会话文件) | 后续 |

## 适配器现状

每个平台一行。"固件测试"指适配器用录制的数据跑过单元测试;"实测"指真实账号真实网站——只有 Gemini 和 Kimi 做过访客模式实测,其余待登录账号实测。

| 平台 | 带走(捕获) | 继续(注入) | 测试情况 |
|---|---|---|---|
| ChatGPT | 内部 API,保留原始 payload | 存档 + 引导语 | 固件测试;实测未做 |
| Claude | 内部 API,保留原始 payload | 存档 + 引导语 | 固件测试;实测未做 |
| Grok | 内部 API(尽力)+ DOM 兜底,API 路径保留 raw | 存档 + 引导语 | 固件测试;实测未做 |
| DeepSeek | 内部 API(尽力)+ DOM 兜底,API 路径保留 raw | 存档 + 引导语 | 固件测试;实测未做 |
| Kimi | 内部 API(尽力)+ DOM 兜底,API 路径保留 raw | 存档 + 引导语 | 注入已在访客模式实测(上传被拒时自动改为内联全文);带走需登录,未实测 |
| 豆包 | 仅 DOM 抓取,无分支;页面图片/文件打包进存档 | 存档 + 引导语 | 固件测试;实测未做 |
| 元宝 | 仅 DOM 抓取,无分支;页面图片/文件打包进存档 | 存档 + 引导语 | 抓取已在访客模式验证;注入实测未做 |
| Gemini | 登录后走 Gemini 自己的历史接口(batchexecute hNvQHb),拿全部消息和每个上传/生成文件的下载链接;读不到时退回 DOM 抓取;只有一条可见分支 | 存档 + 引导语 | 带走已在访客模式实测(Gemini → Kimi 全流程跑通);历史接口按公开文档和录制数据实现,登录账号实测待做;注入实测未做 |
| Meta Muse / Hark | 官方导出路径 | 记忆注入 | v2,未实现 |

## 诚实的限制

- **网页注入是参考资料,不是真历史。** 没有任何网页 AI 允许第三方把对话导入成真实聊天轮次。Ferry 交给目标方的是完整、可校验的对话存档,模型把它当上下文,而不是"自己的记忆"。真正逐轮回放只能通过 API 客户端实现,那是之后的独立模式。
- **Muse 和 Hark 是另一类东西。** 它们是"持久记忆 Agent",不是按会话组织的聊天。官方导出是账号级的,服务条款禁止自动化抓取,所以 Ferry 在那里的路径是:官方导出、本地解析、你来挑选要带走的内容。没有例外。
- **附件尽量带上,带不上的会写明。** 页面上的图片、生成的文件(如 Gemini 生成的 zip)会下载进存档的 attachments/ 目录;链接过期、跨域读不到的,回执标为“没带上”,引导语也会把文件名告诉目标 AI。Firefox 版暂时读不到没有直链的文件卡片。
- **平台说改就改。** 网站更新可能让适配器失效,适配器测试桩就是为了让社区尽快发现和修复。

## 隐私立场

Ferry **纯本地**。没有服务器、没有账号、没有遥测、没有统计,也没有任何会把你的对话悄悄发给第三方的"智能"功能(不做云端压缩,不调外部 API)。Ferry 绝不自动点发送:它只把存档和引导语放进输入框,由你自己检查后发送。除非你点"继续"把对话交给你自己选的目标 AI,否则数据不离开你的机器。注意:.aictx 存档会在 raw/source.json 里逐字留存平台的原始响应,其中可能包含可读层未显示的字段;所以 Ferry 把存档放进目标 AI 时默认不带这一层。"下载完整存档"会保留它,想分享给别人请用"下载精简版"。所有适配器开源可审。

## 仓库结构

- `packages/core` - `.aictx` 交换格式(schema、校验器、保留报告、引导语)
- `packages/adapter-*` - 每个平台一个适配器:chatgpt、claude、gemini、deepseek、kimi、doubao、yuanbao、grok
- `apps/extension` - 浏览器插件(WXT,Manifest V3);`lib/platforms.ts` 是支持站点的唯一清单
- `docs/ARCHITECTURE.md` - 核心、适配器与校验机制如何组合

## 开发

早期预览版,还没上架商店;每个 GitHub Release 都附带 Chrome、Edge、Firefox 安装包。`npm test` 跑单元测试,`npm run build:extension` 构建 Chrome 版,`npm run zip:all` 一次打出三个浏览器的包。README 里的截图由真实弹窗渲染:`npm run build:extension && python3 tools/screenshots/shoot.py && python3 tools/screenshots/compose.py`。想贡献适配器,从 `docs/ARCHITECTURE.md` 开始。

## 许可证

GPL-3.0。`.aictx` 格式规范之后可能单独以更宽松的许可证发布,方便其他工具互通。
