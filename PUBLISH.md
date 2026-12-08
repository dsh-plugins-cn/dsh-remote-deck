# 发布与切换手册

本文件记录 Remote Deck 从仓库到用户桌面的完整步骤。**切换桌面 profile 前请先读完第 5 节。**

## 0. 当前状态

- 版本：`1.6.11`
- 仓库：<https://github.com/dsh-plugins-cn/dsh-remote-deck>
- 包名：`dsh-remote-deck`（npm 同名包已被他人占用，暂不发布 npm）
- 测试 profile：`deckcheck`（不影响桌面）
- 桌面 profile：已启用 Remote Deck

## 1. 发布前检查

一键执行（拒绝脏工作区，不推送、不发布）：

```powershell
.\scripts\release.ps1        # 校验 + 测试 + 打包
.\scripts\release.ps1 -Tag   # 再打当前版本的 tag
```

推送 tag 后，`.github/workflows/release.yml` 会自动运行 check/test 并创建 GitHub Release，
附上 `dsh-remote-deck-*.tgz`。

```powershell
npm run check          # 语法 + manifest
npm test               # ssh-config / 端口解析单测
npm run pack:dry       # 发布文件清单（不应包含 docs/、test/、scripts/）
git status --short     # 必须是干净工作区
```

同时确认：

- `CHANGELOG.md` 有对应版本条目；
- `docs/design/v2/` 有脱敏设计稿与渲染截图；
- `README.md` 的截图路径有效。

## 2. GitHub

```powershell
cd <repo>
git remote add origin https://github.com/dsh-plugins-cn/dsh-remote-deck.git
git push -u origin main
git tag -a v1.0.0 -m "Remote Deck v1.0.0"
git push origin v1.0.0
```

然后在 GitHub 建 Release（选 tag），把 `CHANGELOG.md` 对应段落粘进去；附件可选
`dist/dsh-remote-deck-1.0.0.zip`（`build.ps1` 生成，含 ssh2 依赖，可离线安装）。

推送完成后补 `package.json` 的发布元数据并提交：

```json
"repository": { "type": "git", "url": "https://github.com/dsh-plugins-cn/dsh-remote-deck.git" },
"homepage": "https://github.com/dsh-plugins-cn/dsh-remote-deck#readme",
"bugs": { "url": "https://github.com/dsh-plugins-cn/dsh-remote-deck/issues" }
```

## 3. npm

> ⚠️ 现状（2026-12）：npm 上 `dsh-remote-deck` 已被一个非本仓库发布的包占用（`zetxtech/dsh-remote-deck`，最新 1.46.1）。如果那不是你的账号，本节不要执行；需要发布时改用 `@<scope>/dsh-remote-deck`。

```powershell
npm whoami                     # 确认登录
npm view dsh-remote-deck        # 应为 404（未被占用）
npm publish --access public
```

发布后验证：`npm view dsh-remote-deck version` 与 `npm pack dsh-remote-deck@1.0.0 --dry-run`。

> 若名字被别人占用，改用 `@<scope>/dsh-remote-deck`，同时更新 `cordis.patch.yml` 的 `name`、
> `client.js` 的模块 id 与 README。

## 4. DSH 插件市场

市场索引由 DSH 侧维护。准备一段 100 字以内的简介 + 仓库地址 + 截图，按市场要求提交。
**推荐的用户安装方式就是「插件 → 发现 → 安装」**：profile 里记录的是固定 commit 的 Git 依赖，Host 才会在「发现」页给出 **更新** 按钮。

在此之前，用户也可以手动装一个固定版本（**必须带完整 commit**）：

```sh
dsh plugin add "git+https://github.com/dsh-plugins-cn/dsh-remote-deck.git#<完整40位commit>"
```

不带 `#<commit>` 的 Git 地址会被 pnpm 原样记录成「分支」依赖，**收不到市场更新**；`dsh plugin add dsh-remote-deck` 会从 npm 安装同名的其他包，不要写进任何文档。

## 5. 桌面 profile 切换（需用户确认后执行）

**风险说明**：两个插件都会接管 `ctx.fs`，同一个 profile 不能同时启用。切换后需要重启 DSH；
旧插件文件与 `package.json` 备份都会保留，可一键回滚。

```powershell
# 1) 备份现状（install.ps1 另外会保存 package.json.bak-before-deck）
$prof = "$env:DSH_HOME\profiles\desktop"
Copy-Item "$prof\package.json" "$prof\package.json.bak-remote-deck" -Force

# 2) 一条命令切换：安装 Remote Deck 并从该 profile 移除旧插件登记（旧文件保留）
cd <repo>
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Profile desktop -RemoveOld

# 3) 完全退出 DSH 再打开（托盘退出，确认进程结束）
```

切换后验证：

1. 侧栏出现 **SSH** 胶囊与 **远程开发**；
2. 旧连接仍在，原工作区仍在侧栏；
3. 在远程工作区新建会话，`bash` 执行 `pwd` 为远端路径；
4. 终端能打开、端口页能发现监听端口；
5. 面板底部 `host 1.0.0`。

回滚：

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Rollback -Profile desktop
# 再重新确认 dsh-remote-ssh 在 bundles 中，重启 DSH
```

## 6. 凭证与安全

- 推送使用已配置的 SSH key（`ssh -T git@github.com` 验证），不要用账号密码。
- token 只在当次命令中使用，不写进任何文件、不提交、不留在 shell 历史里。
- 推送完成或失败后，可在 GitHub 设置里立即撤销该 token。
- 不要在本仓库提交 `connections.json`、`secrets.json`、会话记录或任何私钥。

## 7. 发布后回归清单

- [ ] `npm run check` / `npm test` / `npm run pack:dry` 通过
- [ ] 干净 profile 从「插件 → 发现」安装后可用；profile 的 `package.json` 记录为 `git+...#<完整 commit>`
- [ ] 迁移：旧连接/工作区/会话可见
- [ ] 远端执行：`bash`、读写、`grep`/`glob` 正确
- [ ] 终端：输入命令有输出
- [ ] 端口：发现 + 转发 + 停止
- [ ] 深色/浅色截图与 README 一致
- [ ] 回滚脚本实测可用

## 8. 插件市场（dsh.so）

- 提交入口：<https://www.dsh.so/submit>（粘贴仓库 URL，无需 GitHub 授权，服务端自动扫描）
- 2026-11-05 已提交：issue `#430`（提交响应返回；仓库 `ihuajiu/dsh-plugin-submissions`）
- 收录流程：格式校验 → 安全扫描 → 维护者合并 → 出现在 `cdn.dsh.so/market/index.json`
- 仓库有更新后，用同一入口重新提交一次（服务端会重新扫描最新 release）
- 收录后市场里会显示安装方式；国内网络也可用仓库 README 里的代理命令

## 9. 后续更新与同步

发布新版本（**走完第 4～6 步，用户才会收到更新提示**）：

1. 改 `package.json` 的 `version` 与 `index.js` 的 `BUILD`（必须一致），更新 `CHANGELOG.md`；
2. `.\scripts\release.ps1 -Tag`，然后 `git push origin main`、`git push origin v<version>`；
3. 等 GitHub Actions 生成 Release；确认 tag 提交里的 `package.json` 版本就是新版本号（Host 更新时用 `expected {name, version}` 校验，不一致会装完回滚）；
4. 到 dsh.so 重新提交一次（服务端扫描最新 release，市场不会自动跟版本）；
5. 核对 `https://cdn.dsh.so/market/index.json` 中 `dsh-remote-deck` 的版本与 commit 已更新；
6. 在隔离 profile 里验证：装旧版本 → 打开「插件 → 发现」应出现「更新」→ 点击后版本变化。

注意事项：

- **不要 force-push、不要删旧 tag/release**：更新失败时 Host 用 profile 里保存的旧 commit 重新安装，旧提交不可达会导致插件被卸载。
- 用户看到的更新入口只有 **插件 → 发现** 的「更新」按钮；已安装列表和详情页不会提示 Git 来源的更新。
- 本机更新：`git pull` 后 `powershell -ExecutionPolicy Bypass -File .\install.ps1 -Profile desktop`，完全退出 DSH 再打开（本地安装不会自动更新）。
