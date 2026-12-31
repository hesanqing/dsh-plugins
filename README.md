# DSH Plugins by hesanqing · 禾三青

[![License: MIT](https://img.shields.io/badge/license-MIT-2ea44f.svg)](LICENSE)
[![DSH Desktop](https://img.shields.io/badge/DeepSeek%20Harness-0.3.0--rc.4-4d6bfe.svg)](https://github.com/deepseek-ai/deepseek-harness)

**给 DeepSeek Harness 装上四件顺手的小工具：看清每一分 Token 花费、发现 GitHub 好项目、管理桌宠与 Skills、在峰谷价切换前收到提醒。**

原创、开源（MIT）、本地优先。每个插件独立可装，不捆绑第三方运行时，不上传个人数据。

## 四个原创插件

| 插件 | 一句话 | 版本 | 亮点 |
|---|---|---:|---|
| [Token 账本](plugins/dsh-token-ledger) | 把 DeepSeek Harness 的花费看清楚 | 1.3.4 | 侧栏余额 / 本会话与全部对话费用 / 本日费用；本日 API 小时曲线；**每条回复后的估算费用、增量账本、先显缓存后台分批更新、本地运行日志、RPC 延迟注册重试** |
| [GitHub 双星榜](plugins/dsh-github-star-boards) | 在 DSH 里逛 GitHub 高星项目 | 2.3.0 | 「DSH 星榜」发现生态插件，「总榜」浏览全站高星项目；每榜最多 1,000 条、100 条一页，手动刷新后离线可看 |
| [大肥鱼桌宠总控 × Skill 雷达](plugins/dsh-pet-skill-console) | 一个页面管桌宠、找 Skill | 1.1.0 | 一个开关只留一只网页端大肥鱼或全部隐藏；搜索当前会话可调用的 Skills；未装 dsh-pet 也能单独用 Skill 库 |
| [峰谷省流提醒](plugins/dsh-peak-hour-reminder) | 高峰期第一次发消息时提醒你省 Token | 1.1.0 | 每个高峰日只提醒一次：当前单价是空闲时段的 2 倍；文案可改、可预览、可关闭，纯本地运行 |

想先试一个？推荐从 **Token 账本** 开始：装完就能在侧栏看到今天的估算花费，每条已完成回复的「用量 … tok」旁还会多出「费用 ≈ ¥…」；侧栏「日志」可以查看增量读取、缓存和错误诊断。

> 背景库插件已有独立仓库，不在本集合重复发布，避免同一项目出现两个分散版本。

## 安装

环境：**DeepSeek Harness Desktop `0.3.0-rc.4`（Windows 上验证）**。每个插件都是独立 DSH bundle，不需要运行构建脚本，也没有第三方 npm 依赖。

### 在 DSH 插件管理里添加（推荐）

打开 DSH 的插件管理，点「添加插件」，按需粘贴对应的一行 Git 安装地址：

```text
# 1. Token 账本：看用量、费用、小时曲线、每轮回复费用与运行日志
git+https://github.com/hesanqing/dsh-plugins.git#token-ledger-v1.3.4&path:/plugins/dsh-token-ledger

# 2. GitHub 双星榜：DSH 星榜 + 全 GitHub 总榜
git+https://github.com/hesanqing/dsh-plugins.git#github-star-boards-v2.3.0&path:/plugins/dsh-github-star-boards

# 3. 大肥鱼桌宠总控 × Skill 雷达
git+https://github.com/hesanqing/dsh-plugins.git#pet-skill-console-v1.1.0&path:/plugins/dsh-pet-skill-console

# 4. 峰谷省流提醒
git+https://github.com/hesanqing/dsh-plugins.git#peak-hour-reminder-v1.1.0&path:/plugins/dsh-peak-hour-reminder
```

四个插件可以同时安装，也可以只装其中一个；它们没有相互依赖。

### 用 DSH CLI 安装

```powershell
dsh plugin --profile desktop add "git+https://github.com/hesanqing/dsh-plugins.git#token-ledger-v1.3.4&path:/plugins/dsh-token-ledger"
```

其他三个把 `#` 后面的标签和 `path` 换成上面对应的地址即可。PowerShell 里要用双引号包住整段地址，因为里面有 `&`。

### 手动安装

在上面的 Git 地址里下载对应标签的源码，或下载整个仓库后，把 `plugins/<插件目录>` 复制到你的 DSH profile 的 `created-plugins/<目录>`，再在插件管理里启用。每个插件目录都是完整包：`package.json`、`cordis.patch.yml`、Host/Client 入口、locale、图标、README 与 LICENSE 都在里面。

- Git 安装地址固定到发布标签，版本可复现；升级到以后的新版本时，在插件管理里卸载旧版后重新安装新版即可。
- 本仓库不提供自动更新，不启用 GitHub Actions，也不会在后台常驻运行。
- 包名里的 `@hesanqing/...` 是正式公开包名；内部 RPC、存储键和会话投影键保留原有稳定标识用于兼容旧数据，不是密钥或个人数据。

## 每个插件能做什么

### Token 账本 · 用量、费用与小时曲线

- 左侧栏底部常驻显示 DeepSeek 账号余额，以及本会话和全部对话的 Token、估算费用、本日费用。
- 点「本日api曲线」打开按北京时间小时汇总的当日费用曲线，橙色区域标出工作日高峰时段。
- 每条已完成的助手回复底部，在原生「用量 … tok」旁边追加「费用 ≈ ¥…」，按该轮每条模型调用的实际时间与模型（Flash / Pro）估算。
- 本日数据在北京时间 00:00 自动切到新一天。余额不可用时仍显示本地费用。
- **增量账本与持久缓存**：只解压会话日志新增的完整 Zstandard 帧，按会话、轮次和北京时间自然日累计；缓存读取约几十毫秒，后台扫描文件路径不阻塞首屏。
- **先显示缓存，再慢慢补新账**：已有缓存时立即显示上次估算，不同步等待全部历史更新；后台每次最多处理 4 个待更新会话、批间隔 120ms，更新完成后下一次刷新替换成新值。浏览器的费用请求合并为最多每 30 秒一次，首次打开约 250ms 后取缓存。
- **启动自愈**：首次定价请求若遇到 Host RPC 尚未就绪或暂时返回空结果，前端每 5 秒重试并在日志里记录 `ui.ledger.waiting_for_host`；不再永久停在“计算中…”。
- **运行日志**：侧栏「日志」显示最近 80 条运行记录，启动、缓存命中/保存、增量读取、重建、耗时与告警错误；本机 `$DSH_HOME/storages/usage-cost-267890ed.log` 为 JSON Lines 日志，达到 512 KB 自动轮转保留一份 `.log.1`。日志只含事件、计数、耗时和脱敏错误类型，不记录对话正文、余额、凭据或原始会话 ID。
- 读取本机会话日志、写本机缓存和诊断日志；不调用模型、不调用外部 API、不上传数据。费用为估算值，实际以 DeepSeek 账单为准。

### GitHub 双星榜 · DSH 星榜与全站总榜

- 两个独立页面：**GitHub 星榜**检索 DSH 相关仓库，**GitHub 总榜**浏览全 GitHub 高星公共仓库。
- 每榜最多 1,000 条、每页 100 条，按星数降序显示仓库名、星数、更新时间与 GitHub 链接；界面为中文，保留仓库原始简介。
- 公开版从**空快照**起步，不附带第三方抓取结果。打开页面只读本机保存的数据；只有点击「刷新」才调用 GitHub 公开只读 Search API，成功后保存到自己的安装目录，失败保留上一次结果。
- 不登录 GitHub、不点星、不修改仓库、不消耗 DeepSeek Token；未登录搜索接口有频率限制，一次完整刷新读取 10 页，遇到限流时 Host 会等待额度重置并有限重试。

### 大肥鱼桌宠总控 × Skill 雷达

- 上半区检测可选的 `dsh-pet` 桌宠：显示大肥鱼启用数量、位置和运行状态，一个开关只保留一只网页端大肥鱼或全部隐藏。只修改 dsh-pet 的显示设置，不新增、不删除宠物，也不修改其它设置。
- 下半区列出当前会话可调用的 Skill：名称、用途和适用场景，可按名称或用途搜索、手动刷新。只读目录，不加载 Skill 正文，不执行或修改 Skill。
- 未安装或未启用 `dsh-pet` 时上半区显示「未检测到」，下半区 Skill 库仍可使用。本仓库不包含 `dsh-pet` 的源码，也不属于其作者交付。

### 峰谷省流提醒 · DeepSeek 高峰时段

- 每个高峰日第一次发送消息被 Harness 接受后，在页面顶部弹出一次不抢焦点的提醒：当前 Token 单价是空闲时段的 2 倍。
- 高峰按北京时间周一至周五 09:00–12:00、14:00–18:00 计算，排除已收录的 2026–2027 年中国法定节假日；2028 年及以后未公布年度暂按工作日判断。
- 在「设置 → 峰谷省流提醒」可以开启/关闭、修改并预览文案（支持换行，最多 500 个字符）、恢复默认、查看今天是否已提醒或重置今天。
- 文案、开关和今日记录只存在本机浏览器的 localStorage；不联网、不调用模型、不新增工具或后台任务。包含纯逻辑测试：`node --test test/logic.test.mjs`。

## 兼容性与边界

- 当前源码在 **DeepSeek Harness Desktop `0.3.0-rc.4`（Windows）** 上开发或验证；各包 `engines.dsh` 为 `^0.3.0-rc.4`。DSH 仍处于 RC 阶段，内部接口可能变化；更新 DSH 后如果某个插件失效，请先查看对应子目录的 README，不要直接认为账号或数据损坏。
- Token 账本依赖 DSH 会话日志和若干 UI 槽位，每轮费用的追加还依赖原生用量按钮的 DOM；GitHub 双星榜依赖侧栏 RPC 与 GitHub Search API；大肥鱼总控依赖可选的 dsh-pet 路由；峰谷提醒不依赖其它第三方插件。
- 本仓库为公开源码快照，不承诺长期自动维护或对所有 DSH 新版本兼容。各插件只声明对作者原创代码的 MIT 许可；DSH、React、dsh-pet、GitHub 数据等仍归各自权利人。

## 隐私与内容边界

- **公开仓库不包含**本机 Token、Cookie、账号密码、会话正文、私人便签、工作规划、个人配置、实际运行日志、定价缓存或任何凭据。
- 公开的 GitHub 双星榜只附空占位快照，不附带抓取到的第三方仓库清单。你刷新后写入自己安装目录的公开元数据是本地缓存，重新分发源码时请不要把它一起发布。
- 插件不收集遥测。除 Token 账本在本机读取会话日志并写本地缓存/日志、双星榜在手动刷新时请求 GitHub 外，其余功能只使用 DSH 已有接口，不访问外部服务。
- 许可证只覆盖本作者的原创代码；使用、修改、再分发请保留 [MIT License](LICENSE) 和版权声明，软件按「现状」提供、不附带担保。

发布与隐私审核记录：[RELEASE_AUDIT.md](RELEASE_AUDIT.md)；逐文件 SHA-256：[RELEASE_MANIFEST.json](RELEASE_MANIFEST.json)。
