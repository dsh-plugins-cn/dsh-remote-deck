/*
 * 静态交互效果图。所有主机、IP、路径、会话均为合成数据。
 * 截图参数：?screen=entry | menu | hidden | restored
 */
const params = new URLSearchParams(location.search)
const screen = params.get('screen') || 'entry'

const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/>',
  sliders: '<path d="M4 7h8M16 7h4M4 17h4M12 17h8"/><circle cx="14" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  chevdown: '<path d="M6 9l6 6 6-6"/>',
  chevright: '<path d="M9 6l6 6-6 6"/>',
  arrowleft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  server: '<rect x="4" y="4" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/><path d="M8 7h.01M8 17h.01"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  message: '<path d="M21 14a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 0l2-2a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-2 2a4 4 0 0 0 6 6l1-1"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"/>',
  edit: '<path d="M4 20h4L20 8l-4-4L4 16z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  archive: '<path d="M4 7h16v13H4zM3 4h18v3H3zM9 11h6"/>',
  eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.7"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a15 15 0 0 1-2.5 3.5M6.4 6.4C3.6 8.1 2 12 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.8-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  check: '<path d="M5 12.5l4.3 4L19 7"/>',
  bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/>',
  message2: '<path d="M4 5h16v12H8l-4 4z"/>',
  ghost: '<path d="M5 20V10a7 7 0 0 1 14 0v10l-2.3-2-2.3 2-2.4-2-2.4 2-2.3-2z"/><path d="M9 10h.01M15 10h.01"/>',
  puzzle: '<path d="M8 4a2 2 0 0 1 4 0v2h3a1 1 0 0 1 1 1v3h1a2 2 0 1 1 0 4h-1v3a1 1 0 0 1-1 1h-3v-1a2 2 0 0 0-4 0v1H5a1 1 0 0 1-1-1v-4h1a2 2 0 0 0 0-4H4V7a1 1 0 0 1 1-1h3z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
}

function icon(name, size = 16, stroke = 1.7, extra = '') {
  return `<svg ${extra} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`
}

const hosts = [
  { id: 'dev-box', label: 'dev-box', address: 'dev@203.0.113.10', mono: 'dev@203.0.113.10:22', icon: 'server', iconClass: '', color: 'blue', connected: true, latency: '12ms', os: 'Linux 5.14 · AlmaLinux 9.4', key: 'id_rsa' },
  { id: 'gpu-01', label: 'gpu-01', address: 'dev@203.0.113.11', mono: 'dev@203.0.113.11:22', icon: 'server', iconClass: 'gpu', color: 'violet', connected: true, latency: '38ms', os: 'Linux 6.1 · Ubuntu 24.04', key: 'id_gpu' },
  { id: 'build-box', label: 'build-box', address: 'deploy@203.0.113.20', mono: 'deploy@203.0.113.20:22', icon: 'server', iconClass: 'build', color: 'teal', connected: false, latency: '', os: '', key: 'id_build' },
]

const workspaces = [
  {
    id: 'ws-storefront', host: 'dev-box', name: 'storefront', title: 'dev-box · storefront', path: '/srv/storefront',
    color: 'blue', iconColor: '#4f9cf9', active: true, count: 2, used: '12 分钟前', expanded: true,
    sessions: [{ title: '优化商品筛选交互', when: '12 分钟前', selected: true }, { title: '修复库存同步重试', when: '昨天' }],
  },
  {
    id: 'ws-content', host: 'dev-box', name: 'content-lab', title: 'dev-box · content-lab', path: '/srv/content-lab',
    color: 'teal', iconColor: '#24b8aa', active: false, count: 2, used: '3 小时前', expanded: true,
    sessions: [{ title: '整理多语言内容模板', when: '3 小时前' }, { title: '生成发布说明草稿', when: '昨天' }],
  },
  {
    id: 'ws-pipeline', host: 'dev-box', name: 'data-pipeline', title: 'dev-box · data-pipeline', path: '/srv/data-pipeline',
    color: 'amber', iconColor: '#f0a33b', active: false, count: 1, used: '昨天',
  },
  {
    id: 'ws-sandbox', host: 'dev-box', name: 'sandbox-2024', title: 'dev-box · sandbox-2024', path: '/srv/sandbox-2024',
    color: 'rose', iconColor: '#ed7184', active: false, count: 1, used: '2026-09-18',
  },
  {
    id: 'ws-eval', host: 'gpu-01', name: 'eval-notes', title: 'gpu-01 · eval-notes', path: '/srv/eval-notes',
    color: 'violet', iconColor: '#8d7cf6', active: false, count: 1, used: '昨天',
  },
  {
    id: 'ws-docs', host: 'build-box', name: 'docs-preview', title: 'build-box · docs-preview', path: '/srv/docs-preview',
    color: 'teal', iconColor: '#24b8aa', active: false, count: 2, used: '4 天前',
  },
]

const initialHidden = screen === 'hidden' ? ['ws-content', 'ws-sandbox'] : screen === 'restored' ? ['ws-sandbox'] : []
const hidden = new Set(initialHidden)
const visible = workspaces.filter((row) => !hidden.has(row.id))
const devVisible = visible.filter((row) => row.host === 'dev-box')
const devHidden = workspaces.filter((row) => row.host === 'dev-box' && hidden.has(row.id))
const topTarget = screen === 'entry' ? 'ws-content' : null
const contextTarget = screen === 'menu' ? 'ws-sandbox' : null

function brandMark() {
  return `<svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M4.2 10.6c3.7-4.9 8.3-4.1 12.5-.7 2.7 2.2 5.5 3.2 10.3 1.1-1.7 4.3-5 7-9.2 7.8-4.3.9-8.2-.7-10.8-4-2.1-2.6-2.4-4.7-2.8-4.2Zm8.3 3.1c3.7 2.2 6.7.7 7.8-.4-2.4 2.6-6.6 3.7-10.9 1.2-2-.9-3.2-2.6-3.9-4.8 2.1 1.4 4.3 2.2 7 4Z"/></svg>`
}

function renderSidebar() {
  const groups = visible.map((ws) => {
    const selected = ws.id === 'ws-storefront'
    const isContext = ws.id === contextTarget
    const cls = ['ws-row', ws.host === 'build-box' ? 'build' : '', selected ? 'selected' : '', isContext ? 'context-target' : ''].filter(Boolean).join(' ')
    let html = `<div class="ws-group">
      <div class="${cls}" data-ws="${ws.id}">
        <span class="ws-folder">${icon('folder', 17)}${ws.host === 'gpu-01' ? '' : '<i class="dot"></i>'}</span>
        <span class="ws-name">${ws.title}</span>
        ${isContext ? `<span class="row-more">${icon('chevright', 13)}</span>` : ''}
      </div>`
    if (ws.expanded && Array.isArray(ws.sessions)) {
      html += ws.sessions.map((s) => `<div class="sub-row ${s.selected ? 'selected' : ''}"><span class="chat-tile">${icon('message2', 11, 1.9)}</span><span>${s.title}</span><span class="when">${s.when}</span></div>`).join('')
    }
    return html + '</div>'
  }).join('')
  return `<aside class="sidebar">
    <div class="brand">${brandMark()}<span>deepseek</span><span class="brand-badge">HARNESS</span></div>
    <div class="new-chat">${icon('plus', 15, 1.8)}<span>新会话</span></div>
    <div class="nav-row">${icon('puzzle', 16)}<span>插件</span></div>
    <div class="nav-row">${icon('clock', 16)}<span>自动化任务</span></div>
    <div class="nav-row dim">${icon('sliders', 16)}<span>更多</span></div>
    <div class="side-gap"></div>
    <div class="section-head"><span>工作区</span><span class="tools">${icon('search', 15)}${icon('sliders', 15)}${icon('plus', 15)}</span></div>
    <div class="ws-tree">${groups}</div>
    <div class="sidebar-foot"><span class="ssh-chip"><i class="dot"></i><span>SSH · dev-box</span><span style="color:#7e8c8b">${icon('chevdown', 11)}</span></span><span class="foot-more">${icon('sliders', 13)}</span></div>
  </aside>`
}

function renderRail() {
  const host = (h) => `<div class="host-item ${h.id === 'dev-box' ? 'active' : ''}">
    <span class="host-ico ${h.iconClass}">${icon('server', 15, 1.7)}</span>
    <div class="host-copy"><div class="host-name">${h.label}</div><div class="host-meta">${h.address}</div></div>
    <div class="host-rt">${h.connected ? '<i class="hdot"></i>' : '<i class="hdot idle"></i>'}<span class="lat ${h.id === 'gpu-01' ? 'amber' : ''}">${h.latency}</span></div>
  </div>`
  return `<div class="rail">
    <div class="rail-heading"><span>已连接</span><span class="plus">${icon('plus', 13)}</span></div>
    ${host(hosts[0])}${host(hosts[1])}
    <div class="rail-heading" style="padding-top:10px"><span>未连接</span><span class="plus">${icon('plus', 13)}</span></div>
    ${host(hosts[2])}
    <div class="rail-sep"></div>
    <div class="rail-heading"><span>其他</span></div>
    <div class="host-item"><span class="host-ico" style="background:#293037">${icon('sliders', 15)}</span><div class="host-copy"><div class="host-name" style="font-weight:500">从 SSH 配置导入</div><div class="host-meta">~/.ssh/config · 3 台</div></div></div>
    <div class="rail-foot"><div>连接池：3 条会话复用</div><div>配置：&lt;DSH_HOME&gt;/remote-deck</div></div>
  </div>`
}

function renderCard(ws) {
  const isTarget = ws.id === topTarget
  const pill = ws.active ? '<span class="pill ok in-use"><i class="hdot" style="width:6px;height:6px"></i>使用中</span>' : ''
  const actions = isTarget ? `<span class="card-actions">
      <span class="card-icon new-hide" style="position:relative">${icon('eyeoff', 14)}
        <span class="ws-tooltip"><b>隐藏工作区</b><small>不删除文件与会话</small></span>
      </span>
      <span class="card-icon">${icon('edit', 13)}</span>
      <span class="card-icon">${icon('trash', 13)}</span>
    </span>` : ''
  return `<div class="ws-card ${ws.color} ${isTarget ? 'top-target' : ''}">
    <span class="stripe"></span>
    <div class="ws-card-top">
      <span class="folder">${icon('folder', 15)}</span><span class="nm">${ws.name}</span>${pill}${actions}
    </div>
    <div class="ws-path mono">${ws.path}</div>
    <div class="ws-foot"><span>${ws.count} 个会话</span><span>·</span><span>${ws.used}</span> <span class="go">打开 ${icon('chevright', 12)}</span></div>
  </div>`
}

function renderHidden() {
  if (devHidden.length === 0) return ''
  return `<div class="hidden-box">
    <div class="hidden-head">
      ${icon('chevdown', 13)}${icon('eyeoff', 14)}
      <span class="h-name">已隐藏工作区</span><span class="count">${devHidden.length}</span>
      <span class="hint">不显示在侧栏 · 远端文件与会话保留</span>
    </div>
    <div class="hidden-body">${devHidden.map((ws, i) => `<div class="hidden-row">
      <span class="hidden-eye">${icon('eyeoff', 14)}</span>
      <span class="hidden-copy"><span class="hidden-title">${ws.name}</span><span class="hidden-path mono">${ws.path}</span></span>
      <span class="hidden-meta">${ws.count} 个会话保留<br>上次使用 ${ws.used}</span>
      <span class="restore-btn ${i === 0 && screen === 'hidden' ? 'hot' : ''}">${icon('eye', 13)}恢复显示</span>
    </div>`).join('')}</div>
  </div>`
}

function renderRecent() {
  const rows = []
  for (const ws of devVisible) {
    for (const s of ws.sessions || []) rows.push({ title: s.title, when: s.when, ws: ws.name, color: ws.iconColor })
  }
  return `<div class="recent"><div class="sect-head"><span class="st">最近会话</span><span class="ct">仅显示可见工作区 · 按更新时间</span></div>
    ${rows.slice(0, screen === 'hidden' ? 3 : 4).map((r) => `<div class="recent-row"><span class="recent-ico" style="color:${r.color}">${icon('message2', 12, 1.8)}</span><span>${r.title}</span><span class="tag">${r.ws}</span><span class="rt">${r.when}</span></div>`).join('')}
  </div>`
}

function renderConsole() {
  const host = hosts[0]
  const online = hosts.filter((h) => h.connected).length
  const hiddenCount = hidden.size
  const subtitle = `${online} 台在线 · ${visible.length} 个工作区可见${hiddenCount > 0 ? ` · ${hiddenCount} 个已隐藏` : ''}`
  const visibleSessions = devVisible.reduce((n, ws) => n + ws.count, 0)
  return `<div class="topbar">
    <span class="back">${icon('arrowleft', 16)}</span>
    <span class="top-title">远程工作台</span><span class="top-sub">${subtitle}</span>
    <span class="top-right"><span class="search-box">${icon('search', 13)}<span>搜索机器、工作区…</span></span><span class="btn primary">${icon('plus', 13)}添加机器</span><span class="iconbtn">${icon('sliders', 15)}</span></span>
  </div>
  <div class="console">${renderRail()}
    <section class="pane">
      <div class="host-head">
        <span class="host-avatar">${icon('server', 23, 1.6)}</span>
        <div><div class="host-title">${host.label}<span class="pill ok"><i class="hdot" style="width:6px;height:6px"></i>已连接</span></div><div class="host-sub"><span class="mono">${host.mono}</span><span>·</span><span>密钥 ${host.key}</span><span>·</span><span>${host.os}</span></div></div>
        <div class="host-actions"><span class="btn">${icon('terminal', 13)}终端</span><span class="btn">${icon('link', 13)}端口转发</span><span class="btn">${icon('refresh', 13)}重连</span><span class="btn">${icon('bolt', 13)}自动连接：开</span></div>
      </div>
      <div class="stat-row">
        <div class="stat"><div class="k">可见工作区</div><div class="v">${devVisible.length}${devHidden.length > 0 ? `<small class="amber">+ ${devHidden.length} 已隐藏</small>` : ''}</div></div>
        <div class="stat"><div class="k">可见会话</div><div class="v">${visibleSessions}<small>保留 ${devVisible.length + devHidden.length} 个工作区的数据</small></div></div>
        <div class="stat"><div class="k">端口转发</div><div class="v">2<small>运行中</small></div></div>
        <div class="stat"><div class="k">往返延迟</div><div class="v">12<small>ms</small></div></div>
      </div>
      <div class="sect-head"><span class="st">工作区</span><span class="ct">${devVisible.length} 个可见${devHidden.length ? ` · ${devHidden.length} 个已隐藏` : ''}</span><span class="rt"><span class="btn sm">${icon('refresh', 12)}同步</span><span class="btn sm primary">${icon('plus', 12)}新建工作区</span></span></div>
      <div class="ws-cards">${devVisible.map(renderCard).join('')}<div class="ws-card add">${icon('plus', 14)}从远程目录新建工作区</div></div>
      ${renderHidden()}
      ${renderRecent()}
    </section>
  </div>`
}

function renderContextMenu() {
  return `<div class="ctx-menu" id="ctxmenu">
    <div class="ctx-item"><span class="ico">${icon('edit', 14)}</span><span>编辑工作区…</span></div>
    <div class="ctx-item offer"><span class="ico">${icon('eyeoff', 14)}</span><span>隐藏工作区</span><span class="new">新增</span></div>
    <div class="ctx-item"><span class="ico">${icon('archive', 14)}</span><span>归档所有会话</span></div>
    <div class="ctx-sep"></div>
    <div class="ctx-item danger"><span class="ico">${icon('trash', 14)}</span><span>删除工作区</span></div>
  </div>
  <div class="ctx-note" id="ctxnote"><b>只是收起侧栏入口</b><br>不删除工作区、会话和远端文件。需要时到远程工作台控制台「已隐藏工作区」恢复显示。</div>`
}

function renderToast() {
  if (screen === 'hidden') return `<div class="toast"><span class="t-ico">${icon('eyeoff', 15)}</span><span>已隐藏 content-lab · 文件与会话保留</span><span class="undo">撤销</span></div>`
  if (screen === 'restored') return `<div class="toast"><span class="ok">${icon('check', 15, 2)}</span><span>已恢复显示 content-lab · 侧栏已重新出现</span></div>`
  return ''
}

const app = document.getElementById('app')
app.innerHTML = `<div class="app" style="position:relative">${renderSidebar()}<main class="main">${renderConsole()}</main>${screen === 'menu' ? renderContextMenu() : ''}${renderToast()}</div>`

if (screen === 'menu') {
  const target = document.querySelector('[data-ws="ws-sandbox"]')
  const menu = document.getElementById('ctxmenu')
  const note = document.getElementById('ctxnote')
  const rect = target.getBoundingClientRect()
  const left = rect.left + 155
  const top = rect.bottom + 6
  menu.style.left = left + 'px'
  menu.style.top = top + 'px'
  note.style.left = (left + 246) + 'px'
  note.style.top = (top + 54) + 'px'
}
