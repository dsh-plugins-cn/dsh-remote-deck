# v1.6.15 验收记录

- 包：`dsh-remote-deck@1.6.15`
- 类型：**DSH 0.4.0-rc.1 兼容性修复**（Workspace v3 环境目录）
- 结论：通过（隔离 0.4 与当前 0.3 的真实 Web 实例均验收）

## 根因与改动

- DSH 0.4.0-rc.1 的 `Workspace` 公开接口移除了 `path`（以及 `status()`），实际目录改由 `workspaceRegistry.environments.mainDirectory(defaultEnvironmentId)` 提供。
- 旧版 `routing.js` 的 `listWorkspaces()` 把 `entity.path` 作为注册表索引键；0.4 下键为空，整条记录被跳过，`/state.workspaces[]` 的 `workspaceId` 为空、`registered` 为 false、标题/创建时间/排序全部退化。创建返回值、realpath fallback、启动时标记恢复与搬迁自愈也读同一失效字段。
- 新增并导出纯函数 `workspaceDirectory(registry, entity)`：0.3 有 `entity.path` 时用旧字段；否则从 0.4 的 `environments.mainDirectory(defaultEnvironmentId)` 读取，异常或未加载时返回空字符串并由调用方跳过，不让整个工作区列表失败。
- `listWorkspaces`、`createWorkspace` 返回、`resolveWorkspaceEntity` fallback、`restoreWorkspaceMarkers`、搬迁后的重新登记全部改用该函数；创建时间改读公开的 `entity.createdAt`。同主目录有多个 0.4 Workspace 时采用注册表顺序中的第一个，与 `resolveByPath` 一致。
- 未改远程传输、终端、端口转发、工具注册、记忆、样式或任何客户端槽位。

## 自动检查

| 检查 | 结果 |
|---|---|
| `scripts/check-manifest.mjs` | `manifest ok: dsh-remote-deck@1.6.15` |
| `scripts/check-client.mjs` | `client guard ok` |
| `node --check index.js` / `node --check lib/routing.js` | 通过 |
| `node --test` | **89 / 89 通过**（原 85 + 4 个 Workspace v3 回归） |
| 0.3 旧 Workspace 形状 | 既有 registry / title / id / orphan / remove / rename 测试全部通过 |
| 0.4 新 Workspace 形状（无 `path`，只有环境 ID） | id、自定义标题、创建时间、registered=true 全部恢复 |
| 同一主目录多个 Workspace | 采用 registry 顺序第一个，标题/ID/时间一致 |
| 0.4 `createWorkspace` | 返回值 `workspace.path` 能从环境解析且 `routing.listWorkspaces()` 能识别 `workspaceId` |
| 缺环境 / 未加载 registry | helper 返回空，不抛异常 |

## 真实界面/宿主验收（隔离 profile）

| 断言 | 0.4.0-rc.1 修复前 | 0.4.0-rc.1 修复后 | 0.3.0-rc.5 修复后 |
|---|---|---|---|
| Host 启动 | 旧版 1.6.14 可加载 | `loaded 1.6.15`，无 did not activate/failed import | `loaded 1.6.15`，无告警 |
| Client 底部 SSH 芯片 / 全 UI | 渲染，页面无异常 | 渲染，无 page error | 渲染，无 page error |
| `remote_memory` 工具门控 | 旧版已能 include | 日志确认 `included per-Agent registry` | 同左 |
| 真实 DSH 工作区 | 自定义标题/id 在 DSH 正确 | DSH 快照：`自定义远端标题`、真实 workspaceId、createdAt 非空 | 同左 |
| Remote Deck `/state.workspaces[]` | `workspaceId:""`、`registered:false`、标题退回 `audit-host · demo`、`createdAt:""` | **workspaceId 与 DSH 相同、registered:true、title=`自定义远端标题`、createdAt 与 DSH 相同** | 同修复后 |
| 0.4 下真实工作区创建/重命名 | DSH 侧成功，但 Remote Deck 元数据错 | DSH 与 Remote Deck 同步 | DSH 与 Remote Deck 同步 |
| 删除临时角色文件 `.dsh-remote.json` 后重启 | 路径被跳过，不恢复 | 日志 `restored workspace marker … -> /srv/demo`，重新生成正确 JSON | 旧路径沿用既有逻辑 |
| 浏览器 console error / page error | 0 / 0（debug API 环境） | 0 / 0 | 0 / 0 |

隔离验收使用一次性 `DSH_HOME`、合成连接记录 `audit-conn`、假主机 `audit-host`、临时目录 `/srv/demo`；不读取、不修改真实连接和凭据，不发起 SSH 连接。0.4 的 `WorkspaceView.path` 仍在，因此客户端在 Host 修复前的 path fallback 仍能显示；本次以 Host `/state` 和真实 DSH 快照逐字段对比作为判据。

## 其余接口核对与边界

- 逐项对照 0.4 源码确认兼容：9 个客户端 slots 与 props、`sessions.list`/`workspaces.list`、`uiWorkspace.openSession/openWorkspace`、`layout.selectPanel`、`theme.getTheme`、19 个主题变量、`ctx.fs` 全部包装方法、`workingDirectory.ensure`、`ctx.tools.register/include`、`agent/created|disposed`、`jobs.start/wait/read/kill/remove`、`webServer/index-inject`、`credentials`。Cordis 事件布尔参数与关联服务冒号改名未使用。
- 多目录 environment：Remote Deck 的本地占位目录仍是主目录，本版按 `mainDirectory` 识别；若用户把主目录改为其他目录或让多 Workspace 共享主目录，只映射第一个，这是 0.4 新语义下的已知边界，不阻塞本次兼容升级。
- 原生 execution host 的混合环境未纳入验证；Remote Deck 继续使用本地 `ctx.fs` 拦截路线。
- **既存问题（0.3.0-rc.5 已存在，非本次 0.4 回归，未混入兼容补丁）**：workspace 文件树搜索所用假 ripgrep 句柄不满足完整 SubprocessHandle；变更审阅页的下载按钮缺少交付卡 DOM 祖先；草稿恢复对 `promptError` 与联合附件形状处理不完整；`deleteFile/moveFile` 返回形状与底层 fs 契约有差异。这些应另立修复与测试，不应被本次“0.4 兼容验收通过”掩盖。
