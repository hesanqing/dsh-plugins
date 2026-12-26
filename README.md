# hesanqing's DSH plugins

由 **hesanqing（禾三青）** 编写并维护的 DeepSeek Harness（DSH）插件公开源码集合。这里只放适合公开分享的原创插件；每个子目录都是可独立安装的 DSH bundle，不包含开发者本机的运行配置、会话、密钥或个人数据。

## 插件

| 目录 | 用途 | 版本 | 许可 |
|---|---|---:|---|
| [`plugins/dsh-token-usage`](plugins/dsh-token-usage) | 侧栏 Token / 费用 / 本日 API 曲线；每条助手回复后追加该轮估算费用 | 1.1.0 | MIT |
| [`plugins/dsh-github-star-boards`](plugins/dsh-github-star-boards) | GitHub 星榜与总榜；空快照起步，只在你点击刷新时联网，并把结果保存到本地 | 2.2.0 | MIT |
| [`plugins/dsh-bigfatfish-skill-console`](plugins/dsh-bigfatfish-skill-console) | 大肥鱼桌宠总控开关 + 当前会话 Skill 库搜索，可独立移除 | 1.0.0 | MIT |
| [`plugins/dsh-peak-hour-reminder`](plugins/dsh-peak-hour-reminder) | 每个高峰日首次发送消息后提醒一次；设置页可改文案/关闭；含纯逻辑测试 | 1.0.0 | MIT |

`dsh-background-library` 已有独立仓库，不在本集合重复发布，避免同一项目出现两个分散版本。

## 安装

每个目录都是完整插件包：`package.json`、`cordis.patch.yml`、Host/Client 入口、locale、图标与 README 均在目录内，不需要运行构建脚本，也没有第三方 npm 运行时依赖。

- 使用 DSH 自带的本地 bundle/插件安装能力，指向需要的插件子目录；或者
- 手动复制某个插件目录到你的 DSH profile 的 `created-plugins/<包标识目录>`，然后在插件管理中启用。

本仓库的包名包含本机生成型标识（如 `@dsh-local/view-…`），这是插件的稳定身份，用于保留 RPC、存储域和恢复路径；**不是密钥或个人数据**。首次在别的机器使用时，建议先在独立 profile/测试环境验证。

## 兼容性

- 当前源码在本机的 **DeepSeek Harness Desktop `0.3.0-rc.4`（Windows）** 上开发或验证；各包 `engines.dsh` 声明 `^0.3.0-rc.4`。
- Token 插件依赖 DSH 会话日志与若干内部 UI 槽位，GitHub 榜依赖 side-panel RPC 与 GitHub Search API；大肥鱼/Skill 总控在未安装或未启用桌宠时仍能显示并使用 Skill 库；高峰提醒不依赖其它第三方插件。
- DSH 仍处于 RC 阶段，内部接口可能变动。更新 DSH 后若某个插件失效，请查看各子目录 README 的边界说明，不要直接认为是你的账号或数据损坏。
- 本仓库是一次公开源码快照，不提供自动更新、后台常驻服务或兼容性保障承诺。

## 隐私与内容边界

- **所有插件均不包含本机 Token、Cookie、账号、会话正文、私人便签、工作规划或用户配置备份。**
- 星榜/总榜插件在公开仓库中只附**空占位快照**，不附带任何第三方仓库列表；运行后抓取并缓存到本地的公开元数据也不应随源码再次分发。
- 大肥鱼/Skill 总控只调用 DSH 已有会话技能目录和可选的 `dsh-pet` 同源接口，不加载其他插件源码、不修改其他插件文件；`dsh-pet` 是独立第三方项目，不在本仓库中，也不属于本作者的交付物。
- 本仓库不包含虚构创作成片、音频素材、安装包、模型、截图或个人笔记。许可证只覆盖本作者的原创代码；依赖的 DSH、第三方插件与 GitHub 数据仍归各自权利人。

## 许可

除各目录另有说明外，本仓库原创代码采用 [MIT License](LICENSE)。你可以使用、修改、合并、发布和再分发，但需保留版权与许可声明；软件按“现状”提供，不附带担保。详见 [LICENSE](LICENSE) 与 [RELEASE_AUDIT.md](RELEASE_AUDIT.md)。
