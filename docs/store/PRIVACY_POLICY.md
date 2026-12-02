# Ferry privacy policy (store listing draft)

English first, 中文在后.

## English

Ferry is local-only software. It has no servers, no accounts, no
telemetry, no analytics, and no third-party SDKs.

**What Ferry reads.** When you click "Take this chat" on a supported AI
chat page, Ferry reads that conversation from the page you are looking
at (via the site's own API as your browser already calls it, or from
the page's visible text) and stores the archive in your browser's local
extension storage. The archive can include the platform's verbatim raw
response (raw/source.json) so nothing is silently dropped.

**What Ferry sends.** Nothing, to anyone, ever. There is no Ferry
server and no third party receives your data. When you click
"Continue here", Ferry places the archive file and a handoff prompt
into the composer of the target AI page you chose; sending them to
that AI is your own action, performed by you pressing the site's send
button. Exporting an archive downloads a file to your own device via
the page itself.

**What Ferry keeps.** The captured archive stays in local extension
storage until you capture another chat or clear the extension's data.
Uninstalling the extension removes it.

**Permissions.** See PERMISSIONS.md for the per-permission
justification. Ferry requests no broad host permissions; its content
script runs only on the AI chat sites it supports.

Contact: open an issue at https://github.com/TTNAN/ferry-ai/issues.

## 中文

Ferry 是纯本地软件:没有服务器、没有账号、没有遥测、没有统计,也没有任何第三方 SDK。

**Ferry 读什么。** 当你在受支持的 AI 聊天页点击"带走这段对话"时,Ferry 读取你正在看的这段对话(通过你浏览器本来就会调用的该站接口,或页面可见文本),并把存档保存在浏览器本地的扩展存储里。存档可以包含平台原始响应(raw/source.json),保证不悄悄丢字段。

**Ferry 发什么。** 什么都不发,对任何人,永远。没有 Ferry 服务器,也没有任何第三方会收到你的数据。当你点击"在这里继续"时,Ferry 只是把存档文件和引导语放进你自己选择的目标 AI 页面的输入框;把它们发给那个 AI 是你自己的动作,由你亲自点那个网站的发送键。导出存档也只是通过页面本身把文件下载到你自己的设备。

**Ferry 留什么。** 捕获的存档留在本地扩展存储里,直到你捕获下一段对话或清除扩展数据。卸载扩展即删除。

**权限。** 逐项说明见 PERMISSIONS.md。Ferry 不申请宽泛的站点权限;它的内容脚本只在它支持的 AI 聊天站点上运行。

联系:请在 https://github.com/TTNAN/ferry-ai/issues 开 issue。
