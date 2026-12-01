# Ferry 本地测试安装指南(Chrome)

1. 打开 `chrome://extensions`,右上角打开"开发者模式"。
2. 点"加载已解压的扩展程序",选择本仓库 `apps/extension/.output/chrome-mv3` 文件夹(或用我们发你的 zip 解压后的同名文件夹)。
3. 在已登录的 ChatGPT 网页里随便打开一条对话,点工具栏的 Ferry 图标 → "Take this chat"。
   预期:显示 "Captured: N messages, M attachments, K branches. Verified."
4. 打开一个已登录的 Claude.ai 对话(新聊天即可),点 Ferry 图标 → "Continue here"。
   预期:Claude 输入框出现一段英文引导语,并附带一个 .aictx.zip 附件;**由你自己检查后再点发送**。

注意:
- 这是早期测试版。抓取依赖 ChatGPT/Claude 的网页内部接口,接口变动会导致抓取失败,失败时把报错截图发回。
- 所有处理都在本地浏览器内,没有服务器、没有遥测。
- 注入到 Claude 的历史是"参考资料",Claude 不会真的以为那是它和你说的话,这是目前所有迁移工具的硬限制。
