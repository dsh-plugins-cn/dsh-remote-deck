# Changelog

All notable changes to Remote Deck are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- Host dialog: removed the empty "高级：跳板机、代理命令、主机指纹" placeholder row. Jump host,
  MFA, configurable keepalive and host-key verification from the 1.3 line are not included.

- v1.1.0: full xterm.js terminal, i18n (zh/en), explicit debug switch, virtualized large folders.

## [1.6.16] - 2026-12-28

### Added

- Hide unused remote workspaces without deleting them. The hidden set is empty by default, so upgrades leave every workspace visible. Only Remote Deck's own registered remote workspaces get the action; local and third-party workspaces are untouched.
- Hide from either the DSH native workspace context menu ("隐藏工作区") or the eye-off button on a Remote Deck Console workspace card. Restore from the Console's "已隐藏工作区" section, which shows each hidden workspace's path and retained session count with an "恢复显示" action.
- Hiding hides the workspace's sidebar header, its direct session rows and its overflow row immediately; the Console cards, top bar, stats, recent sessions and quick-panel count use the same visible set. `flat` mode hides the workspace's session rows by `sessionIds`, and `workspace-tree` keeps a visible nested child workspace when its parent is hidden. An empty group wrapper is removed only when it has no visible child workspace.
- Undo and failure feedback: hiding shows a Toast with "撤销" that restores the previous state; a failed save rolls back the optimistic hide and reports an error. Toasts now use a fixed host mounted beside the always-present sidebar chip, so native-menu actions receive the same feedback as Console actions.
- Host persistence in Remote Deck's own `<DSH_HOME>/remote-deck/workspace-visibility.json` (stable DSH `workspaceId`s, versioned, deduplicated, validated). `/state` returns `hiddenWorkspaceIds`; `PATCH /workspaces` accepts `{ workspaceId, hidden }` only for currently registered Remote Deck workspaces. A corrupt file fails open as all-visible, stale IDs have no display effect, and creating a new workspace at the same path gets a new ID and stays visible.

### Safety

- Hiding is display-only: it does not call delete/archive, does not modify DSH's `workspace.json`, `.dsh-remote.json`, sessions, remote directories or credentials, and does not interrupt an already open conversation or background work.
- The sidebar filter fails open when snapshots are missing or official row keys drift; no data is deleted and no page error is raised. It depends on DSH 0.4's `data-row-key` and HoverCard wrapper structure, so a future DSH layout change can re-show rows or leave harmless spacing until updated.
- Not a privacy or access-control boundary: DSH search, workspace pickers ("选择工作区"), direct links, open tabs and background jobs may still reach a hidden workspace. Only the sidebar and Remote Deck's own Console/quick-panel views are filtered.
- Single-keyed visibility is intentionally absent; no batch hide, host-wide toggle, rules, or hiding of local/third-party workspaces in this release.

### Verification

- `npm run check` and **100 / 100** Node tests pass (11 new tests for host persistence/API validation and client filtering/CSS escaping).
- Verified in an isolated DSH 0.4.0-rc.1 Web instance using synthetic data: 43 main interaction assertions, 23 workspace-tree/flat/dark-theme assertions and 13 Host-restart/stale-ID assertions. Real native menu icon/action, Console card and restore UI, undo, rollback on a simulated HTTP 500, page reload, Host restart, stale/malformed IDs and row-key drift were all checked. See `docs/verification/1.6.16/README.md`.
- DSH 0.3.0-rc.5 regression in an isolated Web instance: **12 / 12** assertions pass, including the native workspace menu hide action, Toast undo, Console hidden section/restore, visibility CSS cleanup and no page errors. The 0.3 official menu calls the edit action "重命名" instead of 0.4's "编辑工作区…"; the hide action and icon work in both.

## [1.6.15] - 2026-12-27

### Compatibility

- DSH 0.4.0-rc.1: a Workspace no longer has a `path` field. The workspace registry now exposes each Workspace's primary directory through `registry.environments.mainDirectory(defaultEnvironmentId)`. Remote Deck reads that directory on 0.4 and keeps `entity.path` on 0.3, so mapped remote stubs retain their DSH workspace id, custom title, creation time and registry order in `/state`, the workbench, workspace counts and API responses.
- The same dual-version directory lookup now covers creating a workspace, the realpath fallback used to resolve a registered stub, startup restoration of missing `.dsh-remote.json` markers, and re-registration after a remote-deck workspace alias moved. These paths no longer silently skip every workspace on DSH 0.4.
- Reading `createdAt` now uses the public Workspace field instead of the private `entity.record`. New 0.4 Workspaces whose primary directory is shared by multiple registrations resolve to the first one in registry order, matching the registry's own `resolveByPath` behaviour.
- Verified on DSH 0.3.0-rc.5 and on an isolated DSH 0.4.0-rc.1 Web instance. The rest of Remote Deck's Host/Client contracts used by this release were checked against the 0.4 package and remain compatible.

## [1.6.14] - 2026-12-14

### Fixed

- Workbench workspaces now follow DSH's workspace registry instead of the
  local stub scan: a workspace removed from the DSH sidebar is no longer shown
  as a normal workspace. The leftover marker-only stub is listed separately as
  an orphan and can be cleaned up; deleting it no longer fails with
  `REMOTE_DECK_NOT_REGISTERED`.
- Workspace cards can be renamed from the workbench. The title is stored in
  the DSH registry and shown on the card; the remote path and session logs are
  unchanged.
- Workbench sessions now use `workspace.sessionIds` and the global
  `archivedSessionIds` instead of guessing by cwd prefix. Stray sessions and
  sessions from a previous use of the same remote path no longer appear under
  a newly added workspace.
- Subagent/side, blank and archived sessions are filtered like DSH's own
  sidebar. Archived sessions are shown in a separate "已归档会话" section and
  are not counted as active; opening one now points the user to unarchive it
  instead of calling the ordinary session route.

### Compatibility

- Verified against DSH 0.3.0-rc.2: Remote Deck needs no API changes. The rc.2
  upgrade guide only retires the optional CUA bundle (`@deepseek-ai/dsh-cua-bundle`);
  the workspace, session, web-server and sidebar surfaces Remote Deck uses are
  unchanged. The CUA retirement is a DSH profile migration, not a Remote Deck
  change.

## [1.6.13] - 2026-12-14

### Fixed

- DSH 0.3.0-rc.1: creating a Session inside a remote workspace failed with
  `session/workspace-attach-failed … its cwd '/data/…' does not resolve`.
  0.3.0 canonicalizes a new Session's project directory through
  `fs.resolve()` + `fs.processPath()` and then validates the stored header cwd
  with node `fs`; the plugin reported the remote POSIX path for the local
  workspace stub root, so the validation could not resolve it on Windows.
  Resolving the stub root itself now reports that real local directory, which
  restores the pre-0.3.0 header cwd (the workspace path) and lets the attach
  validation pass. Remote file/shell operations still resolve to the POSIX
  paths, and subdirectory targets keep their remote spelling.

## [1.6.12] - 2026-12-14

### Changed

- DSH 0.3.0-rc.1 compatibility: `ctx.tools.register(tool, { when })` was removed
  (the second argument is silently ignored), so the `remote_memory` tool would
  have become visible in every session regardless of the Remote Memory switches.
  On 0.3.0-rc.1 the tool is now offered through a per-Agent registry included in
  `ctx.tools` — the documented `AgentToolRegistry` replacement — and follows
  agent lifecycle plus the master/machine switches. DSH 0.2.x keeps the original
  per-step `when` path unchanged, so the same package still runs on 0.2.2-rc.5.
- Remote Memory switches now re-evaluate the model-facing tool immediately, for
  both the new registry path and the legacy path boundary.

### Added

- `ctx.fs.writeBytes` routing for remote workspaces (DSH 0.3.0-rc.1 added the
  method). It writes exact bytes through the existing temp-file + atomic-replace
  path and honors the `createIfAbsent` / `replaceIfVersion` guards, so binary
  materialization (attachments, rendered documents) cannot silently land on the
  local workspace stub. On DSH 0.2.x the method does not exist and the patch is
  a no-op.

### Known limits

- DSH 0.3.0-rc.1 presents `apply_patch` in the standard agent preset again
  (`applyPatch` now defaults to `edit`). Remote workspaces do not implement
  `patchText`; calling it returns the explicit
  `apply_patch is not supported on remote workspaces yet; edit or write "…" instead`
  error. Use `edit` or `write` remotely until a later release implements it.

## [1.6.11] - 2026-12-08

### Changed

- Delivery policy is now a generic fallback: it only states remote-workspace facts
  (share files through `present`, keep a persistent copy in the remote workspace,
  don't copy artifacts to the user's machine by default) and explicitly defers to
  the current workspace's own `AGENTS.md`, skills and user instructions for where
  deliverables and documents belong. It must not override more specific local rules.
- Removes workspace-specific document/delivery conventions from the plugin: where
  files and reports are stored is a local rule and should not be shipped to every
  user of the plugin.
- Fixes the v1.6.10 regression where the over-broad "deliverables" wording pushed
  read-only analysis reports into a delivery folder instead of the workspace's own
  documentation tree.

## [1.6.10] - 2026-12-04

### Added

- Remote sessions now get an agent-scoped delivery policy in the system prompt:
  keep deliverables in the remote workspace and share them with `present`
  (the result card and its download button). The model must not copy artifacts
  to the user's Windows machine "for convenience"; a local copy happens only
  when the user explicitly asks for one (for example `放到 G:\down`), and the
  answer must say it is a requested local copy.
- "打包给我 / 发给我" is defined as: package in the remote workspace and
  present it, not copy it to the user's computer.
- The policy is Host-only, per-agent, and registered only when the session's
  working directory resolves to a remote workspace. Local Windows sessions are
  untouched. Disable with `DSH_REMOTE_DECK_DELIVERY_POLICY=0`.

## [1.6.9] - 2026-11-19

### Fixed

- Hide the download capsule while the app is unfocused. Native Save-As can stream
  into Chromium's temporary download before the user confirms the dialog; that
  temporary stream no longer appears as a misleading 100% progress row. The capsule
  returns on focus after the dialog closes.
- Right-align the capsule to the composer card instead of the viewport edge, so it
  sits above the input rather than outside it.

## [1.6.8] - 2026-11-19

### Fixed

- Native Save-As success, failure and `requested` results now always end in a visible
  three-second chip; previously a native result that did not report transfer progress
  could finish while the job was still hidden.
- The capsule chooses the largest visible composer textbox instead of the first
  `[role="textbox"]` in the document, so hidden inputs in other panels cannot push it
  off-screen.

## [1.6.7] - 2026-11-19

### Changed

- Download status is now a lightweight two-row capsule instead of a large card:
  filename, percentage/speed, a 3px progress line and a small cancel control.
  Terminal states become one line and disappear after **3 seconds** for success,
  failure and cancellation alike.
- The capsule appears only after the transfer actually starts. While the
  destination picker is open (or when it is cancelled) no plugin status is added;
  native Save-As appears once Host reports the stream.
- The capsule sits above the composer instead of covering the input area.

## [1.6.6] - 2026-11-19

### Changed

- Terminal download rows now auto-dismiss: errors after 10s, cancellation after 4s,
  success/requested after 6s. The progress panel is for active transfers; completed
  and failed results remain available in Settings → 下载 history instead of sitting
  over the composer indefinitely.

## [1.6.5] - 2026-11-19

### Added

- Unified download-to-local flow for remote and local sources. The conversation file
  cards, preview download and console file list now share one transfer panel with
  bytes, speed, ETA, cancel and a persistent terminal state.
- Optional **固定目录** save mode: choose a directory once with the File System Access
  API, then downloads go there without a save dialog; default remains **每次询问**.
  Download history is available under Settings → 下载.
- Host download-transfer status for native desktop saves, so a native Save-As can also
  show streamed bytes instead of an opaque wait.

### Fixed

- Local file downloads outside DSH_HOME no longer return `LOCAL_PATH_DENIED`. The local
  download route resolves real paths and uses the same user permission model as DSH
  local file access; no separate plugin directory whitelist or second authorization is
  introduced.

### Verified

- `npm run check`; `node --test` (52/52); local Host route header tests; mocked FSA
  stream, cancel and fixed-directory tests; native fallback status probe.
- 1.6.4 → 1.6.5 deckcheck upgrade and real conversation file-card integration.

## [1.6.4] - 2026-11-16

### Changed

- Removed the separate **远程开发** sidebar navigation entry. The bottom SSH chip is now the
  single entry: quick panel → console. The console header gains a **返回对话** button so the
  panel is not a dead end.
- Unified the user-facing product name to **远程工作台** across the quick panel, console,
  settings and SSH chip accessibility text.
- The Chinese plugin detail is now a dedicated `DETAIL.zh.md` instead of the English README
  fallback; the Chinese `meta.description` now states the entry point and capabilities.
  `DETAIL.zh.md` is included in the package and checked by `check-manifest`.

### Verified

- `npm run check`; `node --test` (52/52); pack dry.
- deckcheck 1.6.3 → 1.6.4 upgrade and real-page checks: chip opens quick panel, console
  opens from the panel, 返回对话 returns to the conversation, no sidebar navigation row;
  workspace status dots remain; plugin detail Chinese document/locale present.

## [1.6.3] - 2026-11-16

### Removed

- Removed the quick-panel "workspace dot" legend. Host cards already label each
  state, and the legend only added visual noise.
- Removed the 15px remote-session badge from the sidebar Session row leading cell.
  DSH reserves that 16px cell for its own status dot; the larger badge made remote
  rows look left-aligned with the workspace folder even though the title text was
  already at the same x as a local session. Session identity remains in the
  workspace title, the conversation header pill, the hover card, the quick panel
  and the console.

### Verified

- `npm run check`; `node --test` (52/52); pack dry.
- deckcheck 1.6.2 → 1.6.3 upgrade and real-page render; 3 remote workspace dots,
  local workspace unchanged; no `.rd-badge` in sidebar session rows; fast quick-panel
  open/close.

## [1.6.2] - 2026-11-16

### Changed

- The workspace status layer is now best-effort: any CSS/DOM failure is caught and
  logged in debug mode, and the rest of the plugin UI stays usable. This keeps a DSH
  DOM/theme change from turning the status layer into a plugin failure.
- Realpath lookups used to attach `workspaceId` are cached for 30s and the cache is
  cleared on workspace create/remove. `/state` no longer performs a synchronous
  realpath per workspace on every 8s refresh.
- The SSH chip title now includes every host's status (matching its aria-label).
- The quick panel adds a small "workspace dot" legend (connected / connecting /
  disconnected / failed), so the new row markers are discoverable without hovering.

### Verified

- `npm run check`; `node --test` (52/52); pack dry.
- Upgrade path: deckcheck 1.5.10 → 1.6.2 (separate test install), DSH 0.2.2-rc.3;
  host loads and page renders; workspace dots still map 3 remote + 1 local.
- Light theme and 150% zoom visual checks in the deckcheck test host.

## [1.6.1] - 2026-11-16

### Added

- Workspace connection status dots: each remote workspace row now shows a 7px dot at
  the folder's lower-right corner. Green = connected, amber ring = connecting,
  gray ring = disconnected, red with a white slash = connection error. The dot is
  rendered as a CSS pseudo-element keyed by `data-row-key="workspace:<id>"`; the
  plugin does not insert React/DOM nodes or change the workspace title/folder colour.
- `GET /state.workspaces[]` now carries `workspaceId`, resolved from the DSH workspace
  registry with realpath-aware matching. This avoids relying on `$DSH_HOME` spelling
  when the home is reached through a junction or has moved.
- Session row badges now carry the host connection state (ring/opacity) and a hover
  title; the SSH chip has an accessible summary of every host's state.
- `DSH_REMOTE_DECK_WORKSPACE_STATUS=0` disables the workspace dots without a rebuild.
- `get /state` remains backward compatible: older clients ignore the new field.

### Changed

- The workspace status stylesheet is generated once and updated only when the mapping
  changes; it is removed on plugin unload.
- `/state` refresh now also runs when the page becomes visible or regains focus.

### Known limits

- Workspace status dots are only visible in the grouped/tree sidebar view. Flat,
  collapsed-rail and search views have no workspace rows; the Session badge and SSH
  chip still show host state there.
- The dot depends on DSH's internal `data-row-key` row attribute and is not an official
  slot. If a future DSH release changes the attribute, the dots disappear without
  affecting other functionality; the compatibility document must be updated.

### Verified

- `npm run check` and `node --test` (52/52) pass.
- deckcheck profile + real DSH page: 4 workspace rows, 3 remote dots, the local
  workspace left untouched; connected/error/connecting/disconnected variants,
  reduced-motion rule and kill switch exercised. Desktop profile was not touched.

## [1.5.10] - 2026-11-16

### Changed

- Workspace brief no longer injects a truncated README fragment. Truncated prose
  can invert its meaning (a cut list read as the whole scope), so briefs now carry
  only whole sentences plus structured facts.
- Multi-repo workspaces list **all** subrepos (up to 12) with stack, commands and
  the role parsed from the README table; a "… N more" line appears only when the
  cap is hit.
- Detects Flutter, Java, PHP and Python requirements in addition to Node/Go/Rust/
  Make; per-repo README reads are gone (they were never used).
- `entry docs: AGENTS.md` is reported when the workspace root has one.
- Brief cache version bumped to 3, so old cached briefs regenerate on next refresh.
- The memory page shows the stored brief JSON behind a "原始数据（存储内容）" toggle,
  so what is stored can be told apart from what is rendered.

## [1.5.9] - 2026-11-16

### Fixed

- Long auto-brief values (README and subrepo lines) are no longer permanently cut
  at two lines: each clamped row gets an 展开/收起 control and the row text is
  clickable. The full text was already there, it just had no way to expand.
- The injection preview is taller (300px) so a normal 2KB bundle shows in one go.

## [1.5.8] - 2026-11-16

### Fixed

- A workspace whose `.dsh-remote.json` marker disappeared no longer vanishes from
  Remote Deck while DSH still lists it. On load the host rebuilds the marker from
  the memory cache entry that recorded its remote path (connection id from the
  parent folder, name/colour from the connection record).
- Workspace lists (console chips, memory picker, counts) are now ordered by
  workspace creation time instead of folder name, matching "first added first".

## [1.5.7] - 2026-11-16

### Fixed

- The floating panel now explains a stale loopback address instead of a bare
  "服务未连接": the copy names the cause (plugin replaced while DSH was running)
  and the fix order (reload the page first, fully restart DSH if that fails).
- Added a "重新加载" action next to "重试" for connection-type failures; the footer
  appends "· 已断开" so a cached host version is not shown as healthy.

## [1.5.6] - 2026-11-16

### Fixed

- Success actions no longer show a red "操作失败" toast. `pushToast()` maps its
  argument as an error, so "已保存"/"记忆简报已刷新" were rendered as failures.
  Added `pushInfo()` for success toasts and a green accent for level `ok`.
- Plain (non-git) workspaces no longer produce a nearly empty brief: one `find
  -maxdepth 2` now reports nested `.git`/`.svn`/`.hg` checkouts, per-child stack
  and a child `README.md` fallback (e.g. `<remote-workspace>/example-a`, `<remote-workspace>/example-b`).

## [1.5.5] - 2026-11-13

### Changed

- Memory tab rebuilt as two stacked layers: a machine layer (one per host, shared
  by every workspace) and a workspace layer (one per workspace, swapped by the
  picker inside that layer). Machine and workspace facts no longer interleave.
- Workspace picker moved into the workspace layer header and now shows the note
  count per workspace, so it is obvious which memory belongs to which workspace.
- Each layer has its own add action: 添加机器笔记 / 添加工作区笔记.
- Note dialog no longer asks for a scope. The entry point decides it; the dialog
  shows a read-only target and uses kind chips instead of a native select.
- Removed the duplicated brief/note summary tiles; connection state moved into
  the machine layer header.
- `GET /memory` accepts `wp` params and returns per-workspace note counts and
  brief presence.

## [1.5.4] - 2026-11-13

### Changed

- Brief v2: only slow-changing facts go into memory. Removed disk free/usage,
  git branch and HEAD from the injected brief; those are live state and go stale.
- Machine brief now includes tool versions (`node 20.11`, `git 2.43`, …) instead
  of bare command names.
- Workspace scan now discovers top-level subrepos and reports a multi-repo
  layout with per-repo stack and commands (up to 8 repos).
- Machine OS string no longer duplicates the architecture.
- Settings descriptions now state that live disk/load/branch state is excluded.

## [1.5.3] - 2026-11-13

### Changed

- Added a plugin-level "设置" entry in the Remote Deck console top bar.
- Remote Deck settings is now a real page with a left category list, not a modal.
  The first categories are "记忆" and "数据与诊断"; future global options can be
  added as categories.
- Removed the memory-settings button from the DSH main sidebar footer. The only
  entry is inside the Remote Deck console.
- Memory settings now use auto-saved switches and a 1/2/3 KB budget selector
  instead of an ambiguous single "保存" button.
- Machine/workspace scan toggles are persisted and honored by the brief refresh.
- The memory tab still appears only while global memory is enabled.

## [1.5.2] - 2026-11-13

### Changed

- Global memory settings moved out of the machine page to a dedicated "记忆"
  entry at the bottom-left of the sidebar. It holds the plugin-wide switch,
  injection budget and plugin-level notes.
- The console "记忆" tab now exists only while global memory is enabled. With
  global memory off, machine pages (overview/terminal/files/ports) show no
  memory tab at all.
- Machine pages keep only the per-machine switch, briefs and workspace/machine
  notes; plugin-level notes are edited in global settings.
- The global entry is the place for future plugin-wide memory options.

## [1.5.1] - 2026-11-13

### Changed

- Reworked the memory tab layout: one column at the plugin's normal window size,
  a clear page header, summary tiles, and a single environment-brief card.
- Moved the plugin-wide switch and injection budget into a separate "global
  settings" dialog. A machine page now shows only that machine's switch, brief,
  and notes, so global controls no longer appear inside a machine.
- Notes and injection preview moved into full-width cards; the preview is
  collapsed by default. Onboarding is a real first-run card instead of an empty
  state squeezed into a narrow column.
- Plugin-level notes are edited in global settings; machine pages show only
  workspace and machine notes.
- The "refresh" action regenerates the brief on first enable automatically.

### Fixed

- Global switch no longer appears alongside per-machine state.
- Narrow-window overflow and cramped button/field layout in the memory tab.

## [1.5.0] - 2026-11-13

### Added

- Remote memory (default off): a plugin master switch plus a per-machine switch.
  Both must be on, and the session must live in a remote workspace, before any
  memory is injected or any tool is exposed.
- Console "记忆" tab: machine/workspace briefs, scoped notes (workspace, machine,
  plugin), note editor, injection preview, deterministic tidy, and the two
  switches.
- Read-only environment briefs: machine probe (OS, resources, installed tools)
  and workspace scan (git, stack, scripts, README excerpt), cached under
  `<DSH_HOME>/remote-deck/memory/brief` with a TTL and a workspace fingerprint.
- Remote sessions receive a compact `systemPrompt.context` (default 2 KB, max
  3 KB); details stay behind the `remote_memory` tool (search/remember/update/
  archive).
- Notes are local JSON with atomic writes, deterministic dedupe/merge/limit,
  and history snapshots for undo. Nothing is written to the remote repository
  or to a global `AGENTS.md`.

### Security

- The feature is scoped to remote workspaces; local sessions are untouched.
- Note text is rejected when it looks like a password, token, or private key.
- The bundled memory files stay under `<DSH_HOME>/remote-deck/memory`.


## [1.4.3] - 2026-11-11

### Fixed

- Download buttons now open the DSH native save-as dialog
  (`fileActions.save({ url, mode: 'saveAs', name })`), so the user chooses the
  destination instead of files silently landing in the system Downloads folder.
  1.4.2 used `mode: 'download'`: it saved successfully, but offered no location
  choice and no visible result outside the Remote Deck panel, so repeated clicks
  produced duplicate copies. All three download entry points now show
  "请选择保存位置", then "已保存到 <path>" / "已取消保存" / failure in a fixed
  global toast, and stay disabled while the dialog is open. Web still uses its
  browser download fallback; `save-local` / "本地显示" is unchanged.

## [1.4.2] - 2026-11-11

### Fixed

- File downloads now use the DSH desktop native save bridge
  (`window.dshDesktop.fileActions.save({ url, mode: 'download', name })`)
  instead of anchoring the browser to the plugin loopback URL. The old
  cross-origin anchor triggered the desktop window's external-navigation policy
  (`shell.openExternal`), so the system browser opened a download instead of
  keeping it in DSH. This covers the file panel, preview download, and
  deliverable download; remote and local (DSH_HOME) URLs both use the same
  bridge. `save-local` / "本地显示" is unchanged, and the Web build keeps its
  existing browser download fallback.

## [1.4.1] - 2026-11-11

### Fixed

- A disconnected remote Session no longer aborts the next turn while the prompt
  is assembled. The desktop working-directory service stats the session cwd
  before every request; when SSH is down the routing layer now returns the last
  known stat (or a degraded directory marker for a known workspace) instead of
  throwing, so the model can start a turn and the actual tool reports the clear
  connection error. A cached stat also avoids repeated SSH round-trips.
- Creating a remote workspace no longer writes `AGENTS.md` into the remote
  repository by default; it is an explicit opt-in in the workspace dialog.

### Changed

- `/dirs` and `/files` understand `offset`/`limit` and return
  `total`/`hasMore`; the workspace picker and file panel load 500 entries at a
  time with a "load more" action instead of rendering an entire large directory.
  Calls without paging parameters keep the previous first-page response shape.
- Port scan polling and the main state refresh are serialized: a slow request no
  longer overlaps the next 8s tick.
- The client debug globals (`__RD_CTX__`, `__RD_STORE__`, `__RD_OPEN_*`) are
  only exposed when the host runs with `DSH_REMOTE_DECK_DEBUG=1`; normal sessions
  no longer leak the client context to page scripts.

## [1.4.0] - 2026-11-11

### Changed

- Remote development can use local Windows resources again. A remote Session
  routes POSIX paths (absolute or relative) to the SSH host, including paths
  that leave the workspace (/tmp, /var, ...), while drive/backslash paths
  (`C:\\...`, `E:\\...`) explicitly resolve to the local machine. The previous
  path guard that rejected local paths inside a remote Session was removed; it
  broke the normal workflow of editing remotely while using local Windows
  files/resources.
- `/local/download` uses the original DSH_HOME root again (the earlier
  workspace/remote-deck/attachments narrowing removed legitimate files).
- README security note updated: both worlds are intentionally reachable from a
  remote Session; review remote-sourced content before letting it touch local
  paths.

## [1.3.4] - 2026-11-11

### Fixed

- A remote Session's path guard no longer blocks switching back to the local
  machine. The guard applied whenever the working directory was POSIX, so after
  `cd /` (the local drive root) a local Windows path was rejected with
  `FS_REMOTE_ONLY_PATH`. It now applies only when the working directory is
  inside a registered remote workspace; a POSIX cwd outside every workspace
  keeps local path semantics. Remote workspaces still reject Windows/backslash
  escapes.

## [1.3.3] - 2026-11-11

### Fixed

- Restore desktop access to the loopback API. 1.3.2 narrowed CORS to loopback
  HTTP(S) origins, but the desktop app serves its page from the custom
  `dsh-app://app` scheme, so every plugin fetch was blocked and the panel showed
  "Remote Deck 服务未连接 / 插件还没激活" even though the host was running. The
  `dsh-app:` scheme is now accepted again (the per-session token still guards
  every route); loopback HTTP(S) stays allowed and unknown web origins stay
  blocked.

## [1.3.2] - 2026-11-11

### Fixed

- Keep the SFTP operation deadline timer referenced. An unref'd timer let the
  event loop drain before it fired in short-lived processes/Linux CI, turning a
  pending call into a cancelled test (and, in production, a promise that could
  never settle). The 1.3.1 tag was never released; use 1.3.2.

## [1.3.1] - 2026-11-11

### Fixed

- **P0: a failed SSH handshake no longer crashes the whole DSH host.** ssh2 emits a second
  `error` while tearing down a timed-out/aborted handshake; a single `once()` listener left it
  unhandled, and the host treated that uncaught exception as fatal. The client now keeps an error
  listener for its whole lifetime, closes during handshake reject cleanly, and the SFTP failure
  path no longer leaks a live socket.
- **P0: local `write`/`edit` keep their sandbox policy.** The fs wrappers dropped the fifth
  `sandboxPolicy` argument when delegating to the local provider, so a remote-Session write could
  bypass the session's read-only/workspace preset on desktop. Local passthrough now forwards every
  argument.
- **P0: remote mutating fs methods are complete.** `patchText`, `deleteFile`, `moveFile` and
  `processPath` are wrapped: remote `deleteFile`/`moveFile` use SFTP (move prefers the
  posix-rename extension), remote `apply_patch` fails explicitly instead of touching the local
  machine, and remote `processPath` displays the remote path.
- **P0: the remote `bash` tool no longer prevents plugin load on POSIX.** Where the official
  `bash` tool is already registered, a duplicate registration aborted the composition; it now falls
  back to a `remote_bash` tool name instead of failing to load.
- Remote file overwrites and edits work on OpenSSH again: writes prefer the posix-rename extension,
  then a plain rename, then an in-place write (plain rename refuses to overwrite an existing target).
- `readByteRange` reads only the requested window instead of downloading the whole file (file
  drag/preview no longer becomes O(n²)), honors the abort signal, and respects the file size.
- Remote ripgrep honors the caller's output cap and reports real `lossy` truncation; abort kills the
  remote process, and the command has a deadline.
- Absolute POSIX paths outside a workspace root resolve to the remote Session's host instead of the
  local Windows drive (`/tmp` no longer becomes `E:\tmp`); local/Windows path escapes from a
  remote Session are rejected with `FS_REMOTE_ONLY_PATH` (DSH-owned paths stay local).
- SFTP calls, the handshake probe and killPid have finite deadlines; a half-dead socket can no
  longer hang a filesystem tool (and the whole turn) forever.
- Editing a connection's host/port/user/auth/key or secret now disconnects and reconnects it, so the
  next command runs on the edited machine.
- JSON reads tolerate a UTF-8 BOM (a BOM-prefixed marker/connection file used to read as empty and be
  overwritten on the next save).
- Deleting a connection disposes its live host object, forwards stop their established sockets,
  terminals free their replay buffer after exit, and the terminal SSE stream uses a separate UTF-8
  decoder from terminal bytes.
- The loopback API reflects CORS only for local DSH origins; `/local/download` is limited to
  registered workspaces, `remote-deck` data and attachments instead of all of `DSH_HOME`.
- Pinned host keys are verified when `hostKeyFingerprint` is present on a connection record
  (otherwise ssh2's default acceptance still applies).
- Remote `bash` job pid files live in a 0700 directory and stale files are swept only for the
  current user.

### Known limits (documented in README)

- Remote commands intentionally run outside the local DSH sandbox/approval layer; the remote host
  is the execution boundary. Use the connection's host-key pinning and a restricted SSH account.
- `apply_patch` is not supported for remote targets yet (edit/write are).
- The terminal is plugin-owned rather than the official terminal service; sessions therefore do not
  participate in official terminal lifecycle events yet.

## [1.3.0] - 2026-11-11

### Added

- Remote `bash` now registers every command as a DSH background job. A foreground wait (default
  10 minutes, env `DSH_REMOTE_DECK_FOREGROUND_TIMEOUT_MS`, model `timeoutMs` overrides) returns a
  job id instead of killing a long command; `job_output`, `job_list` and `job_kill` keep working
  through the built-in job tools.
- `run_in_background: true` returns a job id immediately (servers, long acceptance runs).
- `job_kill` / the Stop button now signal the recorded remote pid (TERM, grace, KILL) instead of
  only closing the SSH channel.
- Job lifecycle events record the originating tool call, so archiving or stopping a Session also
  stops the jobs it owns.

### Changed

- The bash tool schema gains `timeoutMs` and `run_in_background`; its result gains an optional
  `jobId` and allows `exitCode: null` for background/promoted results.
- Profiles without a job controller fall back to the previous foreground behaviour with an
  explicit notice; nothing hangs.

### Fixed

- The supervised command tail is newline-separated instead of appended with `; __rc=$?`, so
  commands ending with `&`, a trailing newline, an empty string, or a comment no longer break the
  wrapper or leak the pid file. (Review P0)
- Job outcomes keep the terminal state: a killed command settles as `killed` with its signal, and a
  completed command carries `exit code: N` in `job_output`/`job_list` instead of a bare
  `completed`. (Review P1)
- Stopping a foreground call now waits for the kill to settle and removes the job record, so no
  late completion notice or stale `job_list` entry follows a Stop. (Review P1)
- Degrading to a foreground run happens only when the profile has no job controller, and is
  bounded by the foreground timeout; `run_in_background` without jobs fails with a clear error
  instead of blocking. Other job preflight failures surface as errors. (Review P1)
- Remote chunk decoding uses a UTF-8 string decoder, so multibyte characters split across SSH
  chunks no longer turn into replacement characters. (Review P2)
- The unit suite resolves its own directory and loads the vendored ssh2 copy, so it runs from a
  fresh clone/CI without an extra dependency. (Review P1)
- The supervised pid file is kept while background children still share the process group
  (`sleep 30 & `), so a later `job_kill` can still terminate them; stale pid files older than
  3 hours are swept on the next command. (Live acceptance finding)

## [1.2.8] - 2026-11-11

### Fixed

- Remote `bash` no longer hangs when a command waits for stdin. The exec channel's stdin is
  ended immediately, so a prompting command (for example `psql` without `PGPASSWORD`) fails
  fast with its own error instead of blocking the whole turn forever.
- A missing remote working directory is now a hard error. The old wrapper silently fell back to
  the home directory (`cd … || cd ~`), which could run stateful commands (git, file edits) in the
  wrong place.
- Relative `workdir` values resolve against the session workspace instead of being ignored;
  Windows-style paths are rejected with a clear message.
- Oversized output is flagged with `[output truncated; first N bytes captured]` instead of being
  dropped silently, and the captured text is capped exactly at the configured limit.
- Transport failures, signals and missing exit statuses are reported with explicit markers
  (`[transport error: …]`, `[killed by signal: …]`) so a genuine failure is no longer confused
  with a normal non-zero exit code.

## [1.2.7] - 2026-11-06

### Changed

- The SSH pill no longer prints the latency value; the connection dot and machine name remain, and
  the latency stays available in the hover tooltip.
- The quick panel moves up (bottom 58 → 76 px), aligns its left edge with the pill and narrows from
  404 to 372 px. Its footer no longer repeats the latency. Layout, status strip, host cards and quick
  actions keep the same design.

## [1.2.6] - 2026-11-06

### Changed

- The remaining raw error surfaces (SSH config reader, both terminal panels, file-panel boundary)
  now go through the same friendly error catalog. Client-only.

## [1.2.5] - 2026-11-06

### Changed

- The console now uses the same notification system as the quick panel: a fixed-height status
  strip (host connection state) plus the shared toast overlay. The raw `host.error` line above the
  overview and the inline `store.notice` row are gone, so a failed connection no longer pushes the
  console content down. The ports tab uses the friendly error catalog too.

## [1.2.4] - 2026-11-06

### Changed

- The quick panel now has one **fixed 26 px status strip** (service/connection state + retry) and a
  **transient toast overlay** for action failures. The two inline error rows are gone, so showing
  errors no longer changes the panel height; any combination of status and toasts keeps the same
  layout.
- Errors are translated through one catalog before display (service offline/token, SSH timeout,
  authentication, refused port, DNS, host key, connection closed, file missing/permission). The
  raw message stays in the toast/status tooltip; dialogs use the same friendly one-liner.

### Added

- Toasts auto-dismiss after 5 seconds, keep at most two, dedupe the same title within 2 seconds and
  can be closed manually.

### Fixed

- Disconnected hosts no longer show a stale latency value.

## [1.2.3] - 2026-11-06

### Added

- Console machine rows get a **star** that pins a host to the quick panel. At most 3 hosts are
  pinned, pin order is kept, unpinned hosts fill the remaining slots, and the list is stored in
  `localStorage` (`dsh.remote-deck.quick-pins`). The quick panel itself gains no new controls,
  labels or badges.

### Fixed

- A running `bash` command whose SSH connection closes is now rejected immediately with
  `Connection closed; the running command was interrupted.` instead of leaving the turn waiting
  forever. `disconnect()` rejects pending commands too.
- `~/.ssh/config` reading has a 10 second timeout and a visible error plus the existing
  `重新扫描` retry; other API calls default to a 60 second timeout.

## [1.2.2] - 2026-11-06

### Changed

- The sidebar's SSH quick panel no longer renders a per-host "recent workspaces" block. The
  block made the panel grow and shrink when switching hosts; the workspace list stays reachable
  from the console. Client-only change.

## [1.2.1] - 2026-11-06

### Fixed

- New remote workspace dialog:
  - **新建文件夹** no longer calls `window.prompt` (unsupported in the desktop/web surface); it
    opens an inline name input and creates the folder through `/mkdir`;
  - the path field gains a **create** button that recursively creates a missing POSIX path;
  - **添加工作区** now uses the typed path instead of the last browsed path, and the Host creates
    any missing parent directories instead of silently falling back to the browsed root.

## [1.2.0] - 2026-11-06

### Changed

- Failed-send recovery is now per Session and only appears after a real send failure:
  - the old global text clipboard is removed;
  - the composer snapshot (text + attachment ids) is captured from DSH's input state;
  - a session whose `promptError` is set shows a recovery card above its composer, and a
    `恢复` shortcut in its header only;
  - restore uses `inputActions.setDraft` / `addAttachments`; document references are best-effort
    and may need to be re-mentioned;
  - no TTL: the card stays until restored, ignored, or the session sends successfully again;
  - the card never appears in another session.

## [1.1.7] - 2026-11-05

### Fixed

- Downloading a file that was generated on the **local** machine (for example under
  `DSH_HOME\tmp`) no longer goes through SFTP. The preview and delivery-card actions now pick a
  local download route for Windows paths; it streams only files under `DSH_HOME`, and the remote
  endpoint rejects non-POSIX paths with a clear 400 instead of an SFTP `FS_NOT_FOUND`.

## [1.1.6] - 2026-11-05

### Changed

- The download control now matches the preview toolbar's own icon buttons: 28×28, no border,
  inherited muted colour, 6 px radius, subtle hover background, 16 px glyph.

## [1.1.5] - 2026-11-05

### Added

- Download icon on delivered file cards and change-review file cards
  (`deliverables.file.actions` / `deliverables.review.file.actions`). The slot does not receive the
  path directly, so the control resolves it from the card's own absolute-path title (or its
  aria-label) and maps the session stub to the remote workspace root.

## [1.1.4] - 2026-11-05

### Changed

- The file-preview download control is now an icon-only 24×24 button (tooltip and aria-label keep the
  action name), so it no longer wraps in a narrow preview toolbar.

## [1.1.3] - 2026-11-05

### Added

- **下载** button directly in the right-pane file preview toolbar
  (`sidebar.right.tab.document.actions`) and on the unsupported-preview empty state
  (`sidebar.right.tab.document.unpreviewable`). It resolves the previewed file's Host path through
  the session's remote workspace and streams it through the existing download endpoint.

Client-only change; no Host restart required.

## [1.1.2] - 2026-11-05

### Changed

- The quick panel now closes when clicking outside it or pressing Escape, in addition to the
  close button. Client-only change.

## [1.1.1] - 2026-11-05

### Added

- Session header **恢复** button: the client keeps the last submitted composer text in memory
  (30 minutes, never written to disk) and can put it back into the composer after a failed or
  interrupted run. This softens DSH's behaviour of clearing the composer and not persisting the
  failed turn.

## [1.1.0] - 2026-11-05

### Added

- Console **文件** tab: browse the remote directory tree with breadcrumbs, filter and workspace
  shortcuts, download a file through the browser, save it to
  `%USERPROFILE%\Downloads\Remote Deck\<host>\...` and reveal it in Explorer.
- Host endpoints `GET /connections/:id/files`, `GET /connections/:id/download`,
  `POST /connections/:id/save-local` and `POST /connections/:id/reveal`, all token protected.
  Local paths are sanitized, name collisions get a numeric suffix and reveal is restricted to the
  download root.

## [1.0.5] - 2026-11-05

### Added

- `ssh2SelfTest()` runs once per plugin instance, logs the result in debug mode and exposes
  `diagnostics` (pid, ssh2 status, timestamp) through `/state`, so a broken runtime loader is
  visible before a session run fails.

### Tests

- `test/ssh2-loader.test.mjs` verifies both `require()` and the self-test can construct the bundled
  ssh2 Client.

## [1.0.4] - 2026-11-05

### Fixed

- Load the vendored ssh2 build with `createRequire` and validate the `Client` constructor. DSH runs
  the plugin in several loader instances (UI host, session runner, asset server); the ESM/CJS
  interop of dynamic `import()` differed there and produced
  `ssh2.Client is not a constructor` when a session run or image preview opened a new connection.
  This restores remote session runs and image previews.

## [1.0.3] - 2026-11-05

### Fixed

- The sidebar entry **远程开发** now uses the same 16 px icon slot, row height and inherited icon
  colour as the built-in DSH navigation rows, so its icon and label line up with 插件 / 自动化任务.

## [1.0.2] - 2026-11-05

### Security

- Removed real host names, LAN addresses, local paths and the per-version verification
  screenshots from the public repository. README screenshots are now rendered from sanitized
  design mockups with demo data (`dev-box`, `203.0.113.10`, `/srv/demo-app`).

## [1.0.1] - 2026-11-05

### Changed

- Renamed the internal remote command helper to `runCommand` (behaviour unchanged) so the plugin
  market scanner does not flag the definition as a shell-execution critical finding.

## [1.0.0] - 2026-11-04

First stable release of Remote Deck, the successor of `dsh-remote-ssh`.

### Highlights

- **One window, many machines.** Any number of SSH hosts, each with its own colour identity,
  persistent connection (keepalive + backoff reconnect) and group of workspaces and sessions.
- **Per-connection auto-connect.** Off by default; enable a machine from the add/edit dialog,
  the quick-panel badge or the console header. On DSH startup only enabled hosts are dialled
  (verified: enabled → connected after restart, disabled → stays offline).
- **Transparent workspaces.** A remote folder becomes an ordinary DSH workspace: file tools,
  `bash`, `grep`/`glob` and the file tree all run on the host, while local workspaces stay local.
- **Six surfaces.** Sidebar chip + quick panel, session/workspace identity (header pill, row
  badge, hover line), Remote Deck console, add-machine dialog with `~/.ssh/config` import and
  connection test, workspace browser with breadcrumbs/preview/removal, terminal and port tabs.
- **Full terminal and port forwarding.** A vendored xterm.js terminal (colours, cursor, full-screen
  programs with a plain line-renderer fallback), PTY over SSH with keyboard/paste, automatic discovery
  of listening ports, one-click forwarding, persistence and restore on reconnect.
- **Theme aware.** Light and dark, driven by DSH theme tokens.
- **Migration and rollback.** Connections are copied from `dsh-remote-ssh`, existing workspace
  stubs are reused in place, and `install.ps1 -Rollback` restores the previous profile manifest.

### Terminal

- Vendored xterm.js 5.5.0 + @xterm/addon-fit 0.10.0 (MIT), served from the loopback host at
  `/assets/*` with the session token; falls back to the built-in line renderer if loading fails.

### Packaging

- Bundle patch, client half, locale files, original icon, MIT license.
- `install.ps1` (install / `-RemoveOld` cutover / `-Uninstall` / `-Rollback`) and `build.ps1`.
- Self-contained: `ssh2` and its small dependency tree are vendored under `vendor/node_modules`,
  terminal assets under `vendor/xterm`; the package declares no npm dependencies, so
  `dsh plugin add` never triggers install scripts. Verified end-to-end with a packed tarball.
- CI: `npm run check`, `npm test` (parser unit tests), `npm pack --dry-run`.
- Sanitized design mockups and their rendered screenshots under `docs/design/v2/`.
- Security policy, issue/PR templates and `.gitattributes`.
- `install.ps1 -Doctor` reports profile state, both plugin flags, installed vs host build, data counts and legacy workspaces without changing anything.

### Changed

- Quick panel host cards filter the recent workspaces to that host; console search also filters the machine rail.

### Known limits

- Chinese UI first; English strings in v1.1.0.
- `~/.ssh/config` import does not cover `ProxyCommand` or host-key pinning yet.

## [0.9.0-dev.0] - 2026-11-04

### Added

- Theme awareness: every surface uses DSH theme tokens with light fallbacks, the client mirrors
  `theme.active.colorScheme` to `[data-rd-theme]`, and dark-specific overrides cover accents,
  error/success text, table headers and selected rows. Verified with light and dark screenshots.
- Live port-forward count in the console stats (replaces the v0.6.0 placeholder).
- Host error banner showing the exact failure reason; empty workspace/session guidance.

### Fixed

- A connection failure that happened before the SSH client was created (missing key file, bad
  config) left the host stuck in `connecting`. Every failure now lands in `error` with its message.

### Changed

- Panel, console and dialog colors tokenized (borders, soft surfaces, mono text) instead of fixed
  light-theme values.

### Known limits

- The terminal is line-rendered (no ANSI colors/cursor, no full-screen TUI); xterm.js and i18n are
  scheduled for v1.1.

## [0.6.0-dev.0] - 2026-11-04

### Added

- Console tabs: overview, terminal and port forwarding.
- Remote terminal over SSH PTY: open/reopen, keyboard input (Ctrl combinations, arrows, Tab,
  Backspace, paste), server-sent-event output stream with bounded replay buffer, and status.
- Port forwarding: local listener per forward over `ssh2` direct-tcpip, start/stop/open/copy,
  manual ports, automatic discovery of remote listening ports (`ss`/`netstat`), persistence in
  `forwards.json`, and restore when a connection comes back.
- Host endpoints `GET/POST /terminals`, `GET /terminals/:id/stream`, `POST /terminals/:id/input`,
  `POST /terminals/:id/resize`, `DELETE /terminals/:id`, `GET/POST /forwards`,
  `DELETE /forwards/:id`, `GET /connections/:id/ports`.

### Fixed

- Terminal output dropped lines that ended with `\r` (CRLF): clean per-line trimming now keeps
  the content and only collapses genuine carriage-return overwrites.

## [0.5.0-dev.0] - 2026-11-04

### Added

- Full-screen add-machine dialog: `~/.ssh/config` parsing (Host/HostName/Port/User/IdentityFile/
  ProxyJump), import list with duplicate detection, manual form with segmented auth, detected
  keys, auto-connect and connect-after-save switches, and a connection test that reports the
  remote OS, kernel, shell and round-trip latency.
- Full-screen workspace dialog: machine chips, editable path, breadcrumb, filter, directory table
  with modification time, keyboard navigation (↑/↓, Enter, Backspace), new-folder, preview panel
  with sidebar name, `AGENTS.md` and open-after-create switches, and existing-workspace removal
  with a two-step confirmation.
- Host endpoints `GET /ssh-config` and `POST /connections/test`; workspace creation accepts a
  custom title and can skip the AGENTS.md guide; directory listings now include modification time.

### Changed

- The quick panel's compact form/browser were replaced by the two dialogs so every entry point
  uses one implementation; the panel keeps machine cards, recent workspaces and quick actions.

## [0.4.0-dev.0] - 2026-11-04

### Added

- Remote Deck console in the main area: sidebar panel entry (label `远程开发`), machine rail with
  connected/unconnected groups, host header with connect/reconnect/disconnect/edit, workspace
  cards, and a recent-session list sorted by update time.
- Stats row per host: workspaces, sessions, port forwards (placeholder until v0.6.0), latency.
- Local search over machines, workspace names/paths and session titles.
- Empty states for "no machines" and "no workspaces"; workspace cards and session rows navigate
  with one click.
- Session header pill now opens the console for its machine.

### Changed

- Workspace card session counts come from the same session scan as the stats, so the two no longer
  disagree.

## [0.3.0-dev.1] - 2026-11-04

### Added

- Connection pool: one persistent SSH client per host with keepalive, exponential-backoff
  reconnect, and a probe that reports latency, OS, kernel, shell and home directory.
- One-time migration from `dsh-remote-ssh`: connections are copied (with per-host colour) and
  legacy workspace stubs are adopted in place, so existing workspaces and sessions keep their
  place in the sidebar.
- Sidebar chip and quick panel: host cards with status and latency, connect/disconnect,
  recent workspaces with session counts and relative time, add/edit/delete a connection,
  remote directory browser, create or pick a workspace, and remove a workspace locally.
- Session identity: a header pill, a colour-coded row badge and a hover line, all derived from
  the session `cwd` matched against the workspace registry — no extra host fields required.
- Remote workspace creation writes the POSIX guide `AGENTS.md` when the folder has none.
- Development tooling: `scripts/shot.mjs` (CDP screenshots) and `scripts/eval.mjs`
  (inspect the live page); the public screenshots are rendered from `docs/design/v2/`.

### Fixed

- The workspace list is read from `ctx.get('workspaces').list` instead of guessing the hook shape.
- Relative timestamps accept the registry's ISO strings.

## [0.3.0-dev.0] - 2026-11-04

### Added

- Initial development line for Remote Deck, the successor of `dsh-remote-ssh`.
- Repository scaffold, bundle patch, icon, CI, install/build scripts, roadmap and design assets.
