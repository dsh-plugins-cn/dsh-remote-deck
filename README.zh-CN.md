# Remote Deck · 远程工作台

**给 DeepSeek Harness 的 SSH 工作区插件：一个窗口，本地对话与远程对话并存。**

把任意一台 SSH 机器接进 DSH，把远端目录变成普通工作区。在这个工作区里，模型读写文件、
搜索、执行命令、开终端、转发端口，全部发生在远端；界面还是你现在这个窗口。

- **对话优先**：只有一个状态胶囊、几处标识；控制台点开才出现，不抢主界面。
- **多机并行**：每台机器一个颜色身份、一条独立连接、一组自己的工作区与会话。
- **远端零安装**：只用 `sshd`——SFTP 读文件、exec 通道跑命令与搜索、PTY 开终端、
  `direct-tcpip` 做端口转发。

## 界面

| 控制台 | 快速面板 |
| --- | --- |
| ![控制台](docs/design/v2/03.png) | ![快速面板](docs/design/v2/01.png) |

| 会话标识 | 添加机器 |
| --- | --- |
| ![会话标识](docs/design/v2/02.png) | ![添加机器](docs/design/v2/05.png) |

| 新建工作区 | 终端与端口 |
| --- | --- |
| ![新建工作区](docs/design/v2/04.png) | ![终端与端口](docs/design/v2/06.png) |

截图由 `docs/design/v2/` 的脱敏设计稿渲染；主机名、地址和路径均为演示数据
（`dev-box`、`203.0.113.10`、`/srv/demo-app`）。

## 能力

| 模块 | 内容 |
| --- | --- |
| 连接 | 多机器、密钥/密码、`~/.ssh/config` 导入、测试连接（系统/延迟）、按机器自动连接（默认关闭，可在对话框/快速面板/控制台切换）、keepalive + 退避重连 |
| 工作区 | 面包屑浏览、筛选、键盘操作、自定义侧栏名、添加/移除（不删远端目录） |
| 会话标识 | 头部机器胶囊、侧栏彩色徽标、悬停卡远程路径；本地会话保持原样 |
| 控制台 | 机器栏、主机概览、指标、工作区卡片、最近会话、搜索，以及远程文件浏览/下载/本地定位 |
| 下载 | 远程文件和本机文件共用同一套进度面板：总大小、已下载、速度、剩余时间、取消和下载历史；默认每次询问保存位置，可在设置里固定下载目录 |
| 交付 | 远程会话注入通用交付兜底：文件用结果卡/`present` 交给用户，远程工作区保留持久副本，默认不复制到本机；具体交付物/文档落盘位置按当前工作区 `AGENTS.md`/skills 执行，插件策略只是兜底（`DSH_REMOTE_DECK_DELIVERY_POLICY=0` 关闭） |
| 终端 | 完整 xterm.js 终端：颜色、光标、全屏程序，键盘/Ctrl 组合/粘贴，重连缓冲 |
| 端口 | 自动发现监听端口、一键转发、持久化、连接恢复后重建 |
| 记忆 | 远程记忆（默认关闭）：插件/机器两级开关；机器/工作区环境简报；笔记；新会话注入 ≤2 KB 摘要；`remote_memory` 工具；数据只存本机 |
| 主题 | 浅色/深色，跟随 DSH 主题 |

## 安装

### 推荐：从插件市场安装（支持后续更新）

1. 打开 DSH 左侧栏 **插件** → **发现**；
2. 搜索 **dsh-remote-deck**，打开条目并安装；
3. 装完重启 DSH（或窗口里按 `Ctrl+R`），侧栏底部出现 **SSH** 胶囊；侧栏不再单独占用导航入口，需要控制台时从胶囊打开快速面板，再点 **控制台**。

### 手动安装固定版本

GitHub 直装（**必须带完整 commit**，否则不会收到更新）：

```sh
dsh plugin add "git+https://github.com/dsh-plugins-cn/dsh-remote-deck.git#<完整40位commit>"
```

国内网络可走 GitHub 代理（代理地址与官方仓库不是同一来源，**收不到市场自动更新**，只用于首次安装或离线救急）：

```sh
dsh plugin add "git+https://ghproxy.laiyouxi.com/https://github.com/dsh-plugins-cn/dsh-remote-deck.git#<完整40位commit>"
```

从源码/离线包安装（本地目录方式，**不会自动更新**，升级需要重装）：

```powershell
git clone https://github.com/dsh-plugins-cn/dsh-remote-deck.git
cd dsh-remote-deck
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Profile desktop
```

> 不要执行 `dsh plugin add dsh-remote-deck`：npm 上同名的包不是本项目发布的，装错之后插件市场也会把它当成「已安装」。

插件**没有任何 npm 依赖**：`ssh2` 及其依赖内置在 `vendor/node_modules`，终端资源在
`vendor/xterm`。安装过程不会执行任何构建脚本。

## 更新

- 从**发现**安装的副本：打开 **插件** → **发现**，条目上出现 **更新** 时点击即可。DSH 会移除旧副本并安装新版本，失败会自动回滚。
- 更新会重启插件：**正在运行的远程终端、端口转发和远程命令会中断**，请在空闲时更新。
- 插件数据在 `<DSH_HOME>/remote-deck`，更新/重装不丢。
- 用 `install.ps1`、压缩包或 GitHub 代理安装的副本不会自动更新，需要重新安装。

## 从 dsh-remote-ssh 迁移

- 首次加载会把 `<DSH_HOME>/remote-ssh` 的连接复制过来，并**原地复用**已有工作区，
  侧栏位置、会话归属都不变。
- 旧插件在卸载前一直可用；**同一个 profile 不要同时启用两个**（都会接管 `ctx.fs`）。
- 一条命令切换（会先备份 `package.json`，旧插件文件保留以便回滚）：

  ```powershell
  .\install.ps1 -Profile desktop -RemoveOld
  ```

- 一键回滚：

  ```powershell
  .\install.ps1 -Rollback                 # 还原 package.json.bak-before-deck
  ```

插件数据在 `<DSH_HOME>/remote-deck`，重装不丢。

## 原理

```text
┌────────────────────────────── DSH 桌面 ─────────────────────────────────┐
│ 对话 · 侧栏 · Remote Deck 控制台                                        │
│        │ ctx.fs / ctx.shell / ripgrep / tools                           │
│        ▼                                                                │
│ host 半：连接池、工作区 stub、回环 API                                   │
└────────┬────────────────────────────────────────────────────────────────┘
         │ SSH（ssh2）：exec 通道 · SFTP · PTY · 端口转发
         ▼
   远端机器：只需要 sshd（Linux / macOS）
```

远程工作区是 `<DSH_HOME>/remote-deck/workspaces` 下带标记文件的目录，标记记录连接 id 和远端
POSIX 路径。落在标记目录下的路径走 SFTP；命令走带远端 cwd 的 exec 通道；ripgrep 移到远端；
终端是一条 PTY；每个转发是一个本地监听。

### 远端 bash 行为

- 每次调用都会注册成 DSH 后台 job。前台等待默认 10 分钟
  （`DSH_REMOTE_DECK_FOREGROUND_TIMEOUT_MS`）；超时后命令**继续在后台运行**，工具返回 job id，
  **不会杀进程**。用内置 `job_output` / `job_list` 跟进，用 `job_kill` 停止。
- `run_in_background: true` 立即返回 job id，适合常驻服务与长时间验收。
- 远端 stdin 立即关闭：需要交互输入的命令（例如没带 `PGPASSWORD` 的 `psql`）会快速返回自己的
  错误，而不是把整个 turn 挂死。
- 工作目录严格：相对路径相对会话工作区解析；目录不存在直接报错，不再静默回退到 home。
- 每个流输出上限 4 MiB（`DSH_REMOTE_DECK_MAX_OUTPUT_BYTES`），超出标记
  `[output truncated; …]`。
- 停止工具或 `job_kill` 会向记录的远端 pid 发 TERM→KILL；`setsid`/双 fork 脱离的孙进程可能
  残留，这类命令请自己加 `timeout`。

## 安全

- 远端命令在 SSH 主机上执行，不经过本地 DSH 沙箱/审批层；远端账号就是执行边界。对不可信仓库请
  在连接记录里固定 `hostKeyFingerprint`，并使用受限账号。
- 远端工作区暂不支持 `apply_patch`，请用 `edit`/`write`。
- 远程会话把 POSIX 路径路由到 SSH 主机、把盘符/反斜杠路径（`C:\\...`、`E:\\...`）
  路由到本机，远程开发仍然可以使用 Windows 本机文件与资源；两边都可访问，请留意来自
  遥测/远端内容的路径指令。
- 本地回环 API 只对本地 DSH 源反射 CORS；`/local/download` 限定在工作区、Remote Deck 数据与
  attachments 目录。

- 密码、私钥口令存 DSH 凭据库，不写进 `connections.json`。
- 浏览器半通过带回环 token 的本地 HTTP 与 host 通信；终端与转发接口同样受 token 保护。
- 移除工作区只取消本地注册，插件从不删除远端文件。

## 要求

- DSH 桌面版 0.2.x 及以上；Node 20+。
- 远端有 `sshd`，支持 Linux / macOS，远端 shell 为 `bash`。

## 已知限制

- 终端内置 xterm.js（颜色、光标、全屏程序）；如果资产加载被拦截，会回退为纯文本行渲染。
- 界面目前中文优先，英文文案在 v1.1.0。
- `~/.ssh/config` 导入覆盖 Host/HostName/Port/User/IdentityFile/ProxyJump；代理命令与
  known_hosts 固定还没接进连接对话框。
- 自动端口发现依赖 `ss` 或 `netstat`；手动转发不受影响。

## 开发

```sh
npm run check        # 语法 + manifest
npm test             # 解析器单元测试
npm run pack:dry     # 查看发布文件清单
```

脱敏后的设计稿与渲染截图在 `docs/design/v2/`，验收结果记录在 CHANGELOG。
版本计划见 [ROADMAP.md](ROADMAP.md)，发布步骤见 [PUBLISH.md](PUBLISH.md)，
日常迭代与故障处理见 [docs/MAINTENANCE.md](docs/MAINTENANCE.md)。

## 许可证

MIT
