# v1.6.16 验收记录

- 包：`dsh-remote-deck@1.6.16`
- 类型：**功能版**（隐藏暂时不用的远程工作区；按用户要求只递增 1.6 的小版本）
- 结论：通过（隔离 DSH 0.4.0-rc.1 与 0.3.0-rc.5 真实 Web 实例；单元测试 100 / 100）
- 日期：2026-12-28（Asia/Shanghai）

## 实现摘要

- 默认隐藏集合为空，升级后侧栏与工作台完全照常显示。
- 只有 Remote Deck 已注册的远程工作区会得到“隐藏工作区”动作；本地/其他插件的工作区不受影响。
- 两个隐藏入口：DSH 原生工作区右键/`…`菜单（官方 `contextMenus` 扩展，DSH 0.4+），以及 RemoteDeck 控制台的工作区卡片眼睛按钮。
- 恢复入口统一在控制台“已隐藏工作区”区域：显示标题、远端路径、保留的活跃/已归档会话数，并提供“恢复显示”。
- 点击隐藏立即从侧栏收起；带“文件与会话已保留”的可撤销 Toast。原生菜单触发的 Toast 也可见，因为 Toast 宿主已移到常驻的侧栏底栏并以 fixed 定位显示。
- 隐藏状态保存在 Remote Deck 自己的 `<DSH_HOME>/remote-deck/workspace-visibility.json`，以 DSH 稳定 `workspaceId` 为键；不修改 `workspace.json`、`.dsh-remote.json`、会话、远端目录或凭据，也不调用删除/归档。
- 侧栏过滤为显示层：隐藏工作区头、其直属会话行与 overflow 行；`flat` 模式按 `sessionIds` 隐藏会话；只有在分组内没有其他可见工作区时才隐藏空分组 wrapper。`workspace-tree` 下隐藏父工作区不会误伤嵌套的可见子工作区。
- 控制台卡片、顶部计数、工作区统计、会话统计、最近会话与快捷面板计数都基于同一可见集合；已隐藏区域仍展示被隐藏项。
- 失败安全：未知/陈旧 ID、缺失 DSH/Remote Deck 快照、损坏文件、非法请求或 DSH 行键变化都不会删除数据或让页面崩溃；过滤失配时工作区重新显示。
- 本次只改 Host 可见性存储/API 与客户端显示层，不碰 SSH、终端、文件传输、端口转发或记忆核心。

## 自动检查

| 检查 | 结果 |
|---|---|
| `npm run check` | 通过；`manifest ok: dsh-remote-deck@1.6.16`、`client guard ok` |
| `node --test` | **100 / 100 通过**（原 89 + 11 项隐藏工作区测试） |
| `test/workspace-visibility.test.mjs` | 5 项：默认空与持久化幂等、损坏文件/非法 ID 过滤、API 隐藏/恢复/跨重启、只允许已注册远程工作区、权限与非法请求拒绝 |
| `test/client-workspace-visibility.test.mjs` | 6 项：ID 校验、稳定 workspaceId 定位、同路径新 ID/陈旧 ID、快照缺失 fail-open、CSS 行/嵌套 wrapper/flat 会话规则、引号/反斜杠/控制字符转义 |
| 既有回归 | 全部通过（含 DSH 0.4 Workspace v3、routing、会话视图、端口转发、记忆等） |

## 真实界面验收（隔离 DSH 0.4.0-rc.1，最终 1.6.16 构建）

使用一次性 `DSH_HOME`、合成连接 `Audit Host`（`127.0.0.1:1`，故意的不可连接假主机）和合成工作区 `alpha-remote` / `beta-remote` / `sample-workspace` / `nested-visible`。没有任何真实主机、凭据、路径或会话数据。

### 主流程：43 / 43 断言通过

| 场景 | 结果 |
|---|---|
| 默认状态 | 隐藏集合为空、无注入样式、全部工作区行可见 |
| 原生菜单 | 出现“隐藏工作区”（带 Remote Deck 自己的 eye-off 图标）；编辑/文件夹/归档/删除仍在 |
| 点击隐藏 | 侧栏工作区头及其直属会话行立即不可见；其他工作区和会话保持；宿主文件记录目标 ID |
| 数据无副作用 | DSH 工作区注册表语义快照前后一致；未调用 rename/remove；只新增 Remote Deck 自己的可见性文件 |
| Toast 撤销 | 提示“已隐藏… / 文件与会话已保留 / 撤销”；撤销后回到原始位置，宿主文件清空 |
| 控制台计数 | 可见卡片、顶部“N 个工作区”、统计“工作区/会话”、最近会话、快捷面板计数同步排除隐藏项 |
| 已隐藏区域 | 显示标题、`/srv/demo`、保留会话数、恢复按钮；点击恢复后回到原位置 |
| 卡片隐藏 | 通过控制台卡片眼睛按钮隐藏第二个工作区；两个都隐藏时控制台显示 0 卡片 / 0 项、已隐藏区域列出 2 项 |
| 模拟失败 | 拦截 PATCH 返回 500：乐观状态回滚、卡片恢复可见、错误 Toast、宿主文件未变 |
| 选择器失配 | 临时替换所有 `data-row-key` 后，工作区行全部重新可见、无报错；还原后过滤继续工作 |
| 刷新持久化 | 两个都隐藏后整页刷新：宿主返回相同集合、CSS 恢复、已隐藏区域仍为 2 项 |

### 工作区树 / 单列表 / 深色：23 / 23 断言通过

| 场景 | 结果 |
|---|---|
| 按工作区树 | `nested-visible` 位于 `alpha-remote` 的分组 wrapper 内 |
| 隐藏父工作区 | `alpha-remote` 行与会话消失；`nested-visible` 仍可见且保留在父 wrapper 中；`beta-remote`/`nested-visible`/`sample-workspace` 正常 |
| 非 Remote Deck 子工作区 | 右键菜单不出现“隐藏工作区”，控制台不会凭空多出它的卡片 |
| 单列表 `flat` | 不渲染工作区头；隐藏父工作区后其会话行按 `sessionIds` 消失，其他会话保持；恢复父工作区后会话行回来 |
| 深色主题 | 通过 DSH 真实主题服务切换到 dark；插件 `data-rd-theme=dark` 同步；已隐藏列表/卡片/Toast 使用主题色正常 |
| 深色 + 工作区树 | 隐藏 `beta-remote` 后其空 wrapper `display:none`；隐藏 `alpha-remote` 且有可见子工作区时父 wrapper 保留，只隐藏父行/父会话 |
| 控制台同步 | 深色下两个都隐藏：卡片 0、顶部 0、统计工作区 0 / 会话 0、已隐藏 2 项，侧栏仍有子工作区和本地工作区 |

### Host 重启 / 陈旧 ID：13 / 13 断言通过

- 停止并重启隔离 Host 后，隐藏集合仍由宿主返回，侧栏继续隐藏两个真实远程工作区；嵌套子工作区和本地工作区仍显示。
- 隔离宿主文件额外注入 `stale-workspace-id`、`bad id` 和重复 ID：`bad id`/重复项被规范化去掉；陈旧 ID 保留在文件的极小集合中但没有目标、不进入 CSS、不出现在控制台已隐藏列表。
- 依次恢复两个真实工作区后，四个工作区全部可见、CSS 清空、已隐藏区域消失；宿主文件只剩无害的陈旧 ID。
- 重启与陈旧 ID 测试期间无 page error、无 Remote Deck 警告。

### DSH 0.3.0-rc.5 回归：12 / 12 断言通过

- 在隔离的 0.3.0-rc.5 Web 实例加载最终 1.6.16：Host `loaded 1.6.16`，无 failed import / did not activate，页面无 page error、无 Remote Deck 警告。
- DSH 0.3.0-rc.5 也提供官方工作区 ContextMenu，且原生菜单显示“重命名 … 在文件夹显示 **隐藏工作区** 归档所有会话 删除工作区”；隐藏行后该组的 wrapper 直接 `display:none`。
- Toast 撤销、再次通过控制台卡片隐藏、控制台零可见卡片 / 零统计 / 已隐藏区 1 项、恢复后侧栏与卡片回来、CSS 清空全部通过。
- 0.3 菜单的编辑项文案是“重命名”，0.4 是“编辑工作区…”，属 DSH 自身文案差异；本插件的“隐藏工作区”在两版均可用。0.3 截图见 `14-dsh030-console-hidden.png`，证据见 `dsh030-regression.json`。

## 证据文件

- `main-acceptance.json`：主流程 43 项断言、状态快照、Console 日志。
- `tree-flat-dark.json`：工作区树/单列表/深色 23 项断言。
- `restart-stale.json`：Host 重启与陈旧 ID 13 项断言。
- `dsh030-regression.json`：DSH 0.3.0-rc.5 真实 Web 回归 12 项断言。
- 截图均为 1440×900、隔离环境的合成数据；主流程截图显示 Host 1.6.16。

## 关键截图

1. `01-native-hide-toast.png`：原生菜单隐藏后的侧栏与可撤销 Toast。
2. `03-console-alpha-hidden.png`：控制台只显示可见工作区，下方为“已隐藏工作区”。
3. `05-console-both-hidden.png`：两个远程工作区都隐藏；侧栏仍保留本地工作区。
4. `06-console-restored-alpha.png`：从控制台恢复后回到原位置。
5. `08-reloaded-persisted.png`：整页刷新后已隐藏状态仍生效。
6. `09-tree-parent-hidden-child-visible.png`：工作区树中隐藏父工作区，嵌套可见子工作区保留。
7. `10-flat-alpha-sessions-hidden.png`：单列表模式按会话隐藏。
8. `11-dark-console-both-hidden-child-visible.png`：深色主题控制台与工作区树。
9. `12-restart-stale-id-ignored.png`：Host 重启并注入陈旧/非法 ID 后，只隐藏两个真实远程工作区。
10. `13-restored-after-restart.png`：重启后从控制台恢复全部工作区。
11. `14-dsh030-console-hidden.png`：DSH 0.3.0-rc.5 中原生菜单隐藏后，控制台“已隐藏工作区”与恢复入口正常。

## 本地 desktop 更新记录（2026-12-28）

- 更新前备份：`dsh-backups/20261228-092310-remote-deck-1.6.16`（本机备份，不随仓库发布），包含日常安装副本（1.6.15）、staging 副本（1.6.15）、`profile-package.json`、`profile-pnpm-lock.yaml`、`backup.json` 与回滚说明 `README.txt`。
- 构建产物：`dist/dsh-remote-deck-1.6.16.zip`（511,807 字节，SHA-256 `3BFC25053B64B03E97D8C5A78DBA439F6B192797B7117CC1A956560F78E0D329`），并已由 `build.ps1` 同步到 `.dsh\plugins\dsh-remote-deck`。
- 通过 staging 的 `install.ps1 -Profile desktop -DshHome <DSH_HOME>` 安装；Doctor 输出 `installed version: 1.6.16`、`host build: 1.6.16`，`remote-deck bundle: True`、`remote-ssh bundle: False`。
- 仓库、staging、日常安装副本的 `client.js`、`index.js`、`lib/api.js`、`lib/workspace-visibility.js`、`package.json` SHA-256 全部一致；日常安装副本 `client.js` 为 `C0ED30F311CFC27844702E24483AF258B2418E85160ACA4CB0B17388D12625F6`。
- `package.json` 中 `dsh-remote-deck` 依赖仍为 `file:<DSH_HOME>/plugins/dsh-remote-deck`，`dsh-image-tools` 未动；profile 的 bundle 集合（20 项）和 dependencies 完全不变。`install.ps1` 按既有逻辑重写了清单格式，并把 `dsh-remote-deck` 从 bundle 顺序第 18 位移到末尾（位于 `@agentflow/nexus-bundle` 之后）。
- 安装时未写入日常 `<DSH_HOME>\remote-deck` 数据，真实连接与工作区数据未被测试触碰。用户随后正常重启并在真实界面使用了隐藏功能：`workspace-visibility.json` 当前记录 3 个已注册远程工作区 ID，均为合法 ID，没有本地/未注册 ID。
- `plugin_manager list_bundles` / `list_plugins`（重启后）：`dsh-remote-deck` 版本 `1.6.16`、`enabled: true`、`installed: true`，`include:remote-deck` 的 `fiberPhase: active`；运行中的 DSH 为 `0.4.0-rc.1`。实际侧栏截图可见 Remote Deck SSH 芯片正常、隐藏工作区后的列表正常渲染。
- 重启后当前进程 PID 2612（09:52:45 启动）持续运行且 Responding=true；没有新的 DSH 崩溃日志。回滚步骤见备份目录的 `README.txt`。

## 首次重启异常排查（2026-12-28 09:52）

- 更新后第一次新启动（PID 23068）：DSH Desktop update-journal 记录 `started` 09:51:38、`workspace-ready` 09:52:01；09:52:36 由桌面 `web-boot` 记录崩溃报告 `crash-2026-12-28T01-52-36-927Z-web-boot.log`（source: web-boot，app: @deepseek-ai/dsh-desktop 0.4.0-rc.1，electron 44.11.5）。错误为 `desktop web: failed to load plugins/??@deepseek-ai/dsh-client-modules/client.js&rev=596b97038949`，renderer console 也只有这一条错误。
- 该 URL 是 DSH 0.4.0-rc.1 自身的 **核心客户端模块引导包** `@deepseek-ai/dsh-client-modules`。DSH 源码中它由桌面主进程在 `Qt.ready()` 后通过 `<script src=...>` 注入加载，失败点是渲染器脚本 `onerror`；只有它加载成功后才会建立模块系统并加载各插件的 `client.js`。日志中没有 Remote Deck 的模块、资源路径或错误，也没有 `crash-host`。
- 崩溃报告附带的插件管理操作历史里没有 09:52 的 Remote Deck 操作；最近一次是 08:28 的 `@agentflow/nexus-bundle` 更新。Remote Deck 通过 `install.ps1` 直接更新本地文件，不经过该操作日志。
- 用户在恢复对话框选择重启：update-journal 记录 09:52:44 `quit-requested`，当前进程 PID 2612 于 09:52:46 `started`、09:52:57 `workspace-ready` 并一直稳定运行。当前 DSH 的 `dsh-remote-deck` 1.6.16 Host/Client 均 active，真实隐藏状态文件正常。
- 结论：**现有证据不支持这次首次重启失败是 Remote Deck 1.6.16 导致**；它是 DSH Desktop/Electron 在读取其自身核心引导脚本时的一次瞬时加载失败，发生在任何 Remote Deck 客户端代码执行之前。已有日志没有 HTTP 状态/网络层细节，无法进一步确定是冷启动、资源竞争还是 DSH/Electron 自身问题；第二次启动成功且截至记录时未复现。本次无需修改插件代码。如果后续再次出现，优先保留同一 `crash-*-web-boot.log` 以及对应时段的 DSH Desktop/Host 输出。

## 说明与边界

- 截图中的控制台红色“操作失败 / 连接失败”来自合成假主机 `127.0.0.1:1` 的既有连接状态，不是隐藏功能错误；“操作失败”错误 Toast 的截图 `04-failure-rollback.png` 来自刻意模拟的 500。
- 主流程 Console 日志中的 500 是这次拦截故障注入的预期结果；其余日志只有 DSH 自己的 `[connection] generation is still not ready after 3000ms` 启动告警，没有 Remote Deck 报错或 page error。
- 隐藏不是隐私/权限隔离：DSH 搜索、选择工作区 hero、直接链接、已打开标签页与后台任务仍可访问工作区；本版只承诺侧栏与 Remote Deck 自己的控制台/快速面板计数。
- 显示过滤依赖 DSH 0.4 的 `data-row-key` 与 HoverCard 后行结构；此版本已针对真实 0.4.0-rc.1 DOM 验证。未来 DSH 改版导致失配时，行/会话恢复显示，最坏只留下 wrapper 间距，不会崩溃或删除数据。
