# Token 账本 · 用量、费用与小时曲线

为 DeepSeek Harness 增加本机用量与费用估算的独立插件。所有数据都来自这台电脑上已有的 DSH 会话记录，不调用模型，也不另外发送网络请求。

## 功能

- 左侧栏底部的常驻面板显示 DeepSeek 账号余额、本会话与全部对话的 token 用量、估算费用和本日累计费用。
- 「本日api曲线」打开按北京时间小时汇总的当日 API 费用曲线；橙底标出工作日高峰时段。
- 每条已完成的助手回复底部，在原生「用量 … tok」后追加「费用 ≈ ¥…」，按该轮每条模型回复的实际时间与模型分别计价。
- 费用按本机记录的输入、缓存读取、缓存写入、输出 token 以及记录中的模型估算；未记录的调用不计入，实际扣费以官方账单为准。
- 本日数据在北京时间 00:00 自动切到新一天，无需刷新页面。
- **增量账本**：只读取并解压会话日志中新增的完整 Zstandard 帧；按会话、轮次和北京时间自然日累计，并在本机保存定价缓存，重启后只需校验文件状态，不再每次从头读取全部历史。
- **运行日志**：侧栏「日志」可查看最近的本机运行记录，包括启动、账本加载、读取/重建/缓存命中、保存和耗时；同时写入本机 JSON Lines 日志文件，达到 512 KB 后轮转保留一份旧日志。只记录事件、计数、耗时和脱敏后的错误类型，不记录对话正文、账号余额、凭据或原始会话 ID。

## 数据与隐私

- Host 读取本机 DSH 会话日志（`session.v4.jsonl.zstd`）并以只读方式计算，结果只通过本机 owner 的 RPC 返回当前页面；日志文件本身只读，不会修改会话记录。
- 余额来自 DSH 已有账号摘要接口；本插件不保存、不输出登录凭据或对话正文。
- 本机持久化只发生在 DSH 数据目录：`$DSH_HOME/storages/`（默认 `~/.dsh/storages/`）下保存 `usage-cost-267890ed.cache.json` 增量定价缓存与 `usage-cost-267890ed.log` 运行日志；轮转旧日志为同目录的 `.log.1`。缓存包含本机会话 ID、累计费用、小时/轮次统计与读取偏移，只适合留在本机，不要提交到 Git 或发给他人。日志字段会清除本机绝对路径，并限制为标量和固定上限。
- 不调用外部 API，不向任何服务器上传用量或日志，不新增需要编辑的配置项；日志与缓存删除后会自动重建。
- 费用是估算值，不替代 DeepSeek 官方账单；模型价格、峰谷时段或日志格式改变后可能需要更新。

## 兼容性

- 目标环境：DeepSeek Harness `0.3.0-rc.4` Desktop，Windows 上实测；`engines.dsh` 声明为 `^0.3.0-rc.4`。
- 使用 DSH 的 `sessionProjections`、`connection.rpc`、`sidebar.footer.action`、`conversation.composer.dock` 与 `conversation.chat.turnTail` 接口；每轮费用的展示还依赖原生用量按钮的 DOM，DSH 升级后可能需要适配。
- 仅使用 Node.js 内置模块，无第三方 npm 依赖，无构建步骤。`index.js` 为 Host 入口，`usage-ledger.js` 负责增量解析、计价与缓存，`usage-log.js` 负责本机日志与脱敏，`client.js` 为浏览器 Client 入口。

## 文件

`index.js`、`usage-ledger.js`、`usage-log.js`、`client.js`、`cordis.patch.yml`、`package.json`、`locale/`、`icon.svg`、`README.md`、`LICENSE`。

本插件由 hesanqing（禾三青）编写，以 MIT License 发布。
