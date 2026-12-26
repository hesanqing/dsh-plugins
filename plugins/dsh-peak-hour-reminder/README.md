# 峰谷省流提醒 · DeepSeek 高峰时段

在 DeepSeek 高峰时段发送消息时，每天第一次弹出一个小提醒：当前 Token 单价是空闲时段的 2 倍。文案可以自定义，功能也可以一键关闭。

## 使用方式

1. 保持插件启用，在高峰时段正常发送一条对话即可。首次发出的消息被 Harness 接受后，页面顶部会出现一条不抢焦点的小弹窗，默认文案为：

   > 请注意哦，现在是高峰时间 ⏰  
   > 当前 Token 单价是空闲时段的 2 倍。

2. 当天之后的发送不会再次弹出；到了下一个高峰日的第一次发送才会再次提醒。
3. 打开 **设置 → 峰谷省流提醒** 可以：
   - 开启或关闭提醒；
   - 修改并保存弹窗文案（支持换行，最多 500 个字符）；
   - 预览文案或恢复默认文案；
   - 查看今天是否已经提醒过，并在需要时**重置今天**。

小弹窗是非模态的，会保留到点击「知道了」为止。它通过 `shell.overlay` 出现在整个 Harness 窗口上方，不会主动接管输入框焦点；关闭后会把焦点还给打开前的控件。自定义文案较长时也不会自动消失，文本区域可键盘聚焦并滚动查看。

## 提醒时间

- 按 **北京时间（UTC+8）** 计算，不受本机时区影响。
- 高峰：周一至周五 **09:00–12:00、14:00–18:00**。
- 周末、已收录的中国法定节假日全天以及其余时段都不提醒。
- 每日一次按北京时间的自然日计算，设置里的「重置今天」可清除当天记录。

高峰规则与价格口径来自 [DeepSeek 官方《模型 & 价格》](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)：空闲时段价格为高峰时段价格的一半，即高峰时段单价为空闲时段的 2 倍。节假日依据国务院办公厅公布的 [2026 年放假安排](https://www.gov.cn/zhengce/content/202511/content_7047090.htm) 和 [2027 年放假安排](https://www.gov.cn/zhengce/content/202611/content_7085101.htm) 收录；2028 年及以后尚未公布的年度暂按周一至周五判断，届时可更新 `client.js` 中的 `HOLIDAY_RANGES`。

## 行为与数据

- 只监听本浏览器 Client 的 `pendingSubmissions`：消息被 Harness 接受时触发，不依赖模型回复，也不会因为重载历史、Agent 自动生成消息、其他客户端或命令行发出的消息而误弹。
- 只在当前页面运行时提醒；关闭 Harness 或页面断开时不会收到提醒。若高峰时段一直没有发送消息，也不会补弹。
- 文案、开关和「今天是否已提醒」保存在本机浏览器的 `localStorage`（键 `dsh.peak-hour-reminder.settings.v1`、`dsh.peak-hour-reminder.lastShownDate.v1`）。数据不会上传，也不进入模型上下文。
- 不新增工具、模型请求、Session 事件或网络请求。
- 多个标签页会通过浏览器的 `storage` 事件同步已提醒日期与设置。无未保存编辑时会自动采用另一标签页的新文案；正在编辑时若发生外部修改会提示冲突并暂停保存。同一瞬间同时发送的极小竞态仍可能出现两处提醒。
- 如果浏览器存储不可用，设置页和保存后的状态会明确提示「仅在本次页面生效」，不会在没有写入成功时声称已保存。
- 停用或移除插件后，弹窗、设置页和监听器消失；已保存的浏览器文案与日期保留，重新启用后继续生效。

## 实现与验证

- Host 入口 `index.js` 为空，Bundle 通过 `cordis.patch.yml` 插入一个插件行。
- Client 入口 `client.js` 是一个无构建步骤的浏览器模块工厂，只依赖 DSH 提供的 `react`，不导入其它 Harness Client 包。它注册一个 `shell.overlay` 提醒组件和一个 `settings.section` 设置节，并通过 `ctx.sessions` 监听已经接受的本地提交。
- 运行 `node --test test/logic.test.mjs` 可验证北京时间窗口/边界、周末与法定节假日、每日去重、跨日、自定义文案持久化、禁用/重置、存储失败以及 Session 监听生命周期。
- 样式只使用 `--dsw-*` 主题令牌（并对少数可选令牌提供回退）；不写入 DOM 全局样式，不修改其它插件。

## English

**Peak-Hour Saver** shows a small, non-blocking toast at the top of DeepSeek Harness after your first message sent during DeepSeek peak hours each day. The default text is Chinese: “请注意哦，现在是高峰时间 ⏰ / 当前 Token 单价是空闲时段的 2 倍。” In **Settings → Peak-Hour Saver** you can toggle it, edit and preview the text, restore the default, or reset today's reminder.

Peak hours are Beijing time (UTC+8), Monday–Friday 09:00–12:00 and 14:00–18:00, excluding Chinese public holidays listed in the State Council 2026 and 2027 schedules. Weekends and all other hours are off-peak. The toast stays until “Got it” is clicked and restores the previous keyboard focus after closing. The plugin adds no tools, model requests, session events, or network requests.

Settings and the last shown Beijing date live only in this browser origin's local storage. The tracker observes local prompt-submission echoes through the Harness Client Session service, so replayed history, agent-generated messages, and other clients do not trigger it. Official 2028+ holiday schedules are not bundled yet. Run `node --test test/logic.test.mjs` for the logic tests.
