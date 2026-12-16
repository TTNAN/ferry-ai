# Ferry 0.3 preview · Privacy / 隐私说明

Ferry has no backend account, analytics or Ferry-operated upload server. On supported pages, content scripts can locate messages to show shortcuts. When you start capture, Ferry can read conversation text, branches, source responses and attachments using the page and the source site's services. Imported archives can contain personal data too.

History, settings, projects, memories and presets are stored in the browser profile. Retention controls apply to history. Transfers can require temporary local copies even with history off. Job metadata can remain until cleanup. Clearing history does not delete downloaded files, separate project data or copies held by other services.

When you choose a target, Ferry places content into the site's composer. **The site may upload attachments immediately or synchronize drafts before you press Send.** Ferry does not press Send. Inspect selected content and check the target's data policy before transfer. A receipt reports what Ferry observed, not whether the model read a file.

Optional summaries are disabled by default. Testing the connection queries a local Ollama endpoint for models. Requesting a summary sends conversation text to that service. Choose a local model and check the service configuration for any forwarding. You can disable summaries and the message shortcut in settings.

Uninstalling Ferry removes the data it stored in this browser.

Contact: open an issue at https://github.com/TTNAN/ferry-ai/issues.

## 中文

Ferry 无需注册，没有分析统计，也没有 Ferry 运营的上传服务器。扩展可在支持的网站上定位消息以显示快捷按钮。开始读取后，扩展可通过页面和来源网站的服务获取对话、分支、原始响应及附件。导入的存档也可能包含个人信息。

历史、设置、项目、记忆和预设保存在浏览器配置文件中。保留策略适用于历史。关闭历史后，迁移过程仍可能需要临时副本，任务信息可能保留到下次清理。清空历史不会删除已下载文件、独立项目数据或其他服务持有的副本。

选择目标后，Ferry 将内容放入输入框。**即使你还没点发送，目标网站也可能立即上传附件或同步草稿。** Ferry 不会点击发送。请在迁移前检查内容和目标网站的数据政策。回执只反映页面可观察到的状态，无法证明模型已读取附件。

本地摘要默认关闭。测试连接会向本机 Ollama 查询模型列表，生成摘要时会向该服务提交对话文本。请选用本地模型并检查服务是否转发数据。摘要和消息快捷按钮均可在设置中关闭。

卸载 Ferry 会删除它保存在本浏览器中的数据。

联系：请在 https://github.com/TTNAN/ferry-ai/issues 提 issue。
