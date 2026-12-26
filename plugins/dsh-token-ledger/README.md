# Token 账本 · 用量、费用与小时曲线

为 DeepSeek Harness 增加本机用量与费用估算的独立插件。所有数据都来自这台电脑上已有的 DSH 会话记录，不调用模型，也不另外发送网络请求。

## 功能

- 左侧栏底部的常驻面板显示 DeepSeek 账号余额、本会话与全部对话的 token 用量、估算费用和本日累计费用。
- 「本日api曲线」打开按北京时间小时汇总的当日 API 费用曲线；橙底标出工作日高峰时段。
- 每条已完成的助手回复底部，在原生「用量 … tok」后追加「费用 ≈ ¥…」，按该轮每条模型回复的实际时间与模型分别计价。
- 费用按本机记录的输入、缓存读取、缓存写入、输出 token 以及记录中的模型估算；未记录的调用不计入，实际扣费以官方账单为准。
- 本日数据在北京时间 00:00 自动切到新一天，无需刷新页面。

## 数据与隐私

- Host 只读取本机 DSH 会话日志（`session.v4.jsonl.zstd`）并以只读方式计算，结果只通过本机 owner 的 RPC 返回当前页面。
- 余额来自 DSH 已有账号摘要接口；本插件不保存、不输出登录凭据或对话正文。
- 不在插件目录写入用量数据，不调用外部 API，不新增持久化配置。
- 费用是估算值，不替代 DeepSeek 官方账单；模型价格、峰谷时段或日志格式改变后可能需要更新。

## 兼容性

- 目标环境：DeepSeek Harness `0.3.0-rc.4` Desktop，Windows 上实测；`engines.dsh` 声明为 `^0.3.0-rc.4`。
- 使用 DSH 的 `sessionProjections`、`connection.rpc`、`sidebar.footer.action`、`conversation.composer.dock` 与 `conversation.chat.turnTail` 接口；每轮费用的展示还依赖原生用量按钮的 DOM，DSH 升级后可能需要适配。
- 仅使用 Node.js 内置模块，无第三方 npm 依赖，无构建步骤。`index.js` 为 Host 入口，`client.js` 为浏览器 Client 入口。

## 文件

`index.js`、`client.js`、`cordis.patch.yml`、`package.json`、`locale/`、`icon.svg`、`README.md`、`LICENSE`。

本插件由 hesanqing（禾三青）编写，以 MIT License 发布。
