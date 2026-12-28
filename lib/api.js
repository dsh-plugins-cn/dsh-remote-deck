/**
 * Loopback JSON API used by the browser half.
 *
 * The server binds an ephemeral port on 127.0.0.1 and requires a per-session
 * token, injected into the page by the host half. No terminal or file endpoint
 * is reachable without it.
 */
import http from 'node:http'
import { spawn } from 'node:child_process'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join as joinPath, posix, resolve, sep } from 'node:path'
import { ensureRemoteDir, errorText, normalizeRemotePath, sftpCall } from './util.js'
import { createWorkspaceVisibility, isValidWorkspaceId } from './workspace-visibility.js'

const TOKEN_HEADER = 'x-dsh-remote-token'
const DEFAULT_PAGE_LIMIT = 500
const MAX_PAGE_LIMIT = 2000

/** Slice a directory listing for the browser; a missing offset/limit keeps the old first-page shape. */
export function slicePage(rows, searchParams, defaultLimit = DEFAULT_PAGE_LIMIT) {
  const readNumber = (name, fallback) => {
    const raw = searchParams instanceof URLSearchParams ? searchParams.get(name) : searchParams?.[name]
    const value = Number(raw)
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback
  }
  const offset = readNumber('offset', 0)
  const limit = Math.min(MAX_PAGE_LIMIT, Math.max(1, readNumber('limit', defaultLimit) || defaultLimit))
  const items = rows.slice(offset, offset + limit)
  return { items, total: rows.length, offset, limit, hasMore: offset + items.length < rows.length }
}
const DOWNLOAD_ROOT = joinPath(homedir(), 'Downloads', 'Remote Deck')

const MIME = {
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.tgz': 'application/gzip',
}

function mimeFor(name) {
  return MIME[extname(name).toLowerCase()] || 'application/octet-stream'
}

function safeLocalName(value) {
  const cleaned = String(value).replace(/[\x00-\x1f<>:"|?*\\]/g, '_').replace(/^[. ]+|[. ]+$/g, '')
  return cleaned.length > 0 && cleaned !== '.' && cleaned !== '..' ? cleaned : 'file'
}

function localTarget(root, hostName, remotePath) {
  const hostDir = safeLocalName(hostName || 'host')
  const segments = remotePath
    .split('/')
    .filter((part) => part.length > 0)
    .map(safeLocalName)
  const fileName = segments.pop() || 'file'
  const dir = joinPath(root, hostDir, ...segments)
  mkdirSync(dir, { recursive: true })
  const dot = fileName.lastIndexOf('.')
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName
  const ext = dot > 0 ? fileName.slice(dot) : ''
  let candidate = joinPath(dir, fileName)
  let index = 2
  while (existsSync(candidate)) {
    candidate = joinPath(dir, `${stem} (${index})${ext}`)
    index += 1
  }
  return candidate
}

function insideDownloadRoot(candidate) {
  const root = DOWNLOAD_ROOT + sep
  return typeof candidate === 'string' && candidate.startsWith(root)
}

/**
 * Only the local DSH page may read loopback API responses. The desktop build
 * serves the app from its custom `dsh-app://app` scheme, so that origin must be
 * accepted alongside loopback HTTP(S); the token still guards every route.
 */
export function localOrigin(value) {
  if (typeof value !== 'string' || value.length === 0) return null
  try {
    const url = new URL(value)
    if (url.protocol === 'dsh-app:') return value
    if ((url.protocol === 'http:' || url.protocol === 'https:') && (url.hostname === '127.0.0.1' || url.hostname === 'localhost')) return value
  } catch {
    /* ignore */
  }
  return null
}

export function createApi({ token, store, secrets, hostFor, dropHost, listHosts, routing, getRegistry, build, dataDir, readSshConfig, testConnection, terminals, forwards, assetDir, diagnostics, homeDir, memory }) {
  const transfers = new Map()
  const TRANSFER_ID = /^[A-Za-z0-9_-]{8,96}$/
  const TRANSFER_TTL = 10 * 60 * 1000
  const workspaceVisibility = createWorkspaceVisibility({ dataDir })

  function pruneTransfers() {
    const cutoff = Date.now() - TRANSFER_TTL
    for (const [id, row] of transfers) {
      if (row.updatedAt < cutoff) transfers.delete(id)
    }
  }

  function beginTransfer(id, total) {
    if (typeof id !== 'string' || !TRANSFER_ID.test(id)) return null
    pruneTransfers()
    const existing = transfers.get(id)
    if (existing !== undefined && existing.state === 'streaming') return existing
    const row = {
      id,
      total: Math.max(0, Number(total) || 0),
      transferred: 0,
      state: 'waiting',
      error: '',
      startedAt: Date.now(),
      updatedAt: Date.now(),
      stream: null,
      response: null,
    }
    transfers.set(id, row)
    if (transfers.size > 100) {
      const oldest = [...transfers.values()].sort((a, b) => a.updatedAt - b.updatedAt)[0]
      if (oldest) transfers.delete(oldest.id)
    }
    return row
  }

  function trackTransfer(row, stream, response) {
    if (row === null) return
    row.stream = stream
    row.response = response
    row.state = 'streaming'
    stream.on('data', (chunk) => {
      row.transferred += chunk.length
      row.updatedAt = Date.now()
    })
    stream.on('end', () => {
      if (row.state === 'streaming') row.state = 'done'
      row.updatedAt = Date.now()
    })
    stream.on('close', () => {
      if (row.state === 'streaming') row.state = 'cancelled'
      row.updatedAt = Date.now()
    })
    stream.on('error', (error) => {
      row.state = 'error'
      row.error = errorText(error)
      row.updatedAt = Date.now()
    })
    response.on('close', () => {
      if (row.state === 'streaming') row.state = 'cancelled'
      row.updatedAt = Date.now()
    })
  }

  function transferPayload(row) {
    return {
      id: row.id,
      total: row.total,
      transferred: row.transferred,
      state: row.state,
      error: row.error,
      startedAt: row.startedAt,
      updatedAt: row.updatedAt,
    }
  }

  const handle = async (request, response) => {
    const allowOrigin = localOrigin(request.headers.origin)
    const headers = {
      ...(allowOrigin === null ? {} : { 'access-control-allow-origin': allowOrigin, vary: 'Origin' }),
      'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'access-control-allow-headers': `content-type, ${TOKEN_HEADER}`,
      'access-control-max-age': '600',
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    }
    const send = (status, body) => {
      response.writeHead(status, headers)
      response.end(JSON.stringify(body))
    }
    if (request.method === 'OPTIONS') {
      response.writeHead(204, headers)
      response.end()
      return
    }
    const url = new URL(request.url || '/', 'http://127.0.0.1')
    const pathname = url.pathname
    // Browser tags (script/link) cannot send headers, so static terminal assets
    // accept the same token as a query parameter; every JSON route stays header-only.
    const queryToken =
      (pathname.startsWith('/assets/') || pathname.endsWith('/download')) &&
      url.searchParams.get('token') === token
    const authorized = request.headers[TOKEN_HEADER] === token || queryToken
    if (!authorized) {
      send(403, { ok: false, message: 'forbidden' })
      return
    }
    try {
      const body = request.method === 'POST' || request.method === 'PATCH' ? await readJsonBody(request) : {}

      const transferMatch = /^\/transfers\/([A-Za-z0-9_-]{8,96})(?:\/(cancel))?$/.exec(pathname)
      if (transferMatch !== null) {
        const row = transfers.get(transferMatch[1])
        if (row === undefined) return send(404, { ok: false, code: 'TRANSFER_NOT_FOUND', message: 'Transfer not found.' })
        if (request.method === 'GET' && transferMatch[2] === undefined) {
          return send(200, { ok: true, transfer: transferPayload(row) })
        }
        if (request.method === 'POST' && transferMatch[2] === 'cancel') {
          row.state = 'cancelled'
          row.updatedAt = Date.now()
          try {
            if (row.stream !== null) row.stream.destroy()
            if (row.response !== null) row.response.destroy()
          } catch {
            /* already closed */
          }
          return send(200, { ok: true, transfer: transferPayload(row) })
        }
        return send(405, { ok: false, message: 'Method not allowed.' })
      }

      if (request.method === 'GET' && pathname === '/local/download') {
        const requested = String(url.searchParams.get('path') || '')
        try {
          // DSH's local filesystem seam permits absolute host paths; this
          // endpoint deliberately does not add a second DSH_HOME-only policy.
          // The loopback token is the access boundary, and realpath resolves
          // Windows junctions and symlinks to the bytes actually served.
          const target = realpathSync(resolve(requested))
          const info = statSync(target)
          if (!info.isFile()) return send(400, { ok: false, code: 'NOT_A_FILE', message: 'Not a file.' })
          const name = posix.basename(target.replace(/\\/g, '/'))
          const transfer = beginTransfer(url.searchParams.get('transfer'), info.size)
          response.writeHead(200, {
            'content-type': mimeFor(name),
            'content-length': String(info.size),
            'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
            'cache-control': 'no-store',
            ...(allowOrigin === null ? {} : { 'access-control-allow-origin': allowOrigin }),
          })
          const stream = createReadStream(target)
          trackTransfer(transfer, stream, response)
          stream.on('error', () => response.destroy())
          response.on('close', () => stream.destroy())
          stream.pipe(response)
          return
        } catch (error) {
          const code = error && typeof error === 'object' ? error.code : undefined
          if (code === 'ENOENT' || code === 'ENOTDIR') {
            return send(404, { ok: false, code: 'FS_NOT_FOUND', message: 'No such file.' })
          }
          if (code === 'EACCES' || code === 'EPERM') {
            return send(403, { ok: false, code: 'FS_PERMISSION_DENIED', message: 'Cannot read this file.' })
          }
          return send(500, { ok: false, code: 'FS_IO_ERROR', message: errorText(error) })
        }
      }

      if (request.method === 'GET' && pathname.startsWith('/assets/')) {
        const name = pathname.slice('/assets/'.length)
        if (!/^(xterm\.js|xterm\.css|addon-fit\.js)$/.test(name) || typeof assetDir !== 'string') {
          return send(404, { ok: false, message: 'not found' })
        }
        try {
          const data = readFileSync(posix.join(assetDir, name))
          response.writeHead(200, {
            'content-type': name.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8',
            'cache-control': 'public, max-age=3600',
            ...(allowOrigin === null ? {} : { 'access-control-allow-origin': allowOrigin }),
          })
          response.end(data)
          return
        } catch {
          return send(404, { ok: false, message: 'not found' })
        }
      }

      if (request.method === 'GET' && pathname === '/health') return send(200, { ok: true, build })
      if (request.method === 'POST' && pathname === '/debug/report' && process.env.DSH_REMOTE_DECK_DEBUG === '1') {
        writeFileSync(posix.join(dataDir, 'probe.json'), JSON.stringify(body, null, 2), 'utf8')
        return send(200, { ok: true })
      }
      if (request.method === 'GET' && pathname === '/state') {
        const connections = []
        for (const record of store.list()) connections.push(await connectionView(record))
        const workspaces = routing.listWorkspaces().map((row) => {
          const record = store.get(row.connectionId)
          return {
            ...row,
            host: record?.name ?? row.host,
            color: record?.color ?? row.color,
            connected: (hostFor(row.connectionId)?.state ?? 'disconnected') === 'connected',
          }
        })
        const counts = new Map()
        for (const row of workspaces) {
          if (row.registered === false) continue
          counts.set(row.connectionId, (counts.get(row.connectionId) ?? 0) + 1)
        }
        return send(200, {
          ok: true,
          ready: true,
          build,
          dataDir,
          memory: memory !== undefined ? memory.settings.get() : null,
          connections: connections.map((row) => ({ ...row, workspaceCount: counts.get(row.id) ?? 0 })),
          workspaces,
          hiddenWorkspaceIds: workspaceVisibility.list(),
          forwards: forwards !== undefined ? forwards.list() : [],
          diagnostics: diagnostics ?? null,
        })
      }

      // ---------------------------------------------------- memory
      if (memory !== undefined) {
        if (request.method === 'GET' && pathname === '/memory/settings') {
          return send(200, { ok: true, settings: memory.settings.get() })
        }
        if (request.method === 'GET' && pathname === '/memory/plugin') {
          return send(200, { ok: true, ...memory.plugin() })
        }
        if (request.method === 'POST' && pathname === '/memory/settings') {
          return send(200, { ok: true, settings: memory.setSettings(body) })
        }
        if (request.method === 'GET' && pathname === '/memory') {
          const connectionId = String(url.searchParams.get('connectionId') || '')
          const remotePath = String(url.searchParams.get('path') || '')
          if (store.get(connectionId) === undefined) return send(400, { ok: false, message: 'unknown connection' })
          const workspaces = url.searchParams.getAll('wp')
          return send(200, { ok: true, ...memory.list({ connectionId, remotePath, workspaces }) })
        }
        if (request.method === 'POST' && pathname === '/memory/refresh') {
          const connectionId = String(body.connectionId || '')
          if (store.get(connectionId) === undefined) return send(400, { ok: false, message: 'unknown connection' })
          const remotePath = String(body.path || '')
          await memory.refresh({ connectionId, remotePath, force: true })
          const workspaces = Array.isArray(body.workspaces) ? body.workspaces : []
          return send(200, { ok: true, ...memory.list({ connectionId, remotePath, workspaces }) })
        }
        if (request.method === 'POST' && pathname === '/memory/note') {
          try {
            const saved = memory.saveNote(body)
            return send(200, { ok: true, ...saved })
          } catch (error) {
            return send(400, { ok: false, code: error && error.code, message: errorText(error) })
          }
        }
        if (request.method === 'POST' && pathname === '/memory/note/archive') {
          return send(200, { ok: true, ...memory.archiveNote(body) })
        }
        if (request.method === 'POST' && pathname === '/memory/note/restore') {
          return send(200, { ok: true, ...memory.restoreNote(body) })
        }
        if (request.method === 'POST' && pathname === '/memory/note/delete') {
          return send(200, { ok: true, ...memory.deleteNote(body) })
        }
        if (request.method === 'POST' && pathname === '/memory/tidy') {
          return send(200, { ok: true, ...memory.tidy(body) })
        }
      }

      // ---------------------------------------------------- terminals
      if (terminals !== undefined) {
        if (request.method === 'GET' && pathname === '/terminals') return send(200, { ok: true, terminals: terminals.list() })
        if (request.method === 'POST' && pathname === '/terminals') {
          const opened = await terminals.open(String(body.connectionId || ''), { cols: body.cols, rows: body.rows, title: body.title })
          return send(200, { ok: true, ...opened })
        }
        const termMatch = /^\/terminals\/([^/]+)(?:\/(stream|input|resize))?$/.exec(pathname)
        if (termMatch !== null) {
          const terminalId = decodeURIComponent(termMatch[1])
          const action = termMatch[2]
          if (request.method === 'GET' && action === 'stream') {
            response.writeHead(200, {
              'content-type': 'text/event-stream; charset=utf-8',
              'cache-control': 'no-store',
              connection: 'keep-alive',
              ...(allowOrigin === null ? {} : { 'access-control-allow-origin': allowOrigin }),
              'x-accel-buffering': 'no',
            })
            response.write(': connected\n\n')
            const detach = terminals.attach(terminalId, (event) => {
              try {
                response.write('data: ' + JSON.stringify(event) + '\n\n')
              } catch {
                /* client vanished */
              }
            })
            if (detach === null) {
              response.end()
              return
            }
            const keepAlive = setInterval(() => {
              try {
                response.write(': ping\n\n')
              } catch {
                /* ignore */
              }
            }, 15000)
            if (typeof keepAlive.unref === 'function') keepAlive.unref()
            request.on('close', () => {
              clearInterval(keepAlive)
              detach()
            })
            return
          }
          if (request.method === 'POST' && action === 'input') {
            terminals.write(terminalId, String(body.data || ''))
            return send(200, { ok: true })
          }
          if (request.method === 'POST' && action === 'resize') {
            terminals.resize(terminalId, Number(body.cols) || 0, Number(body.rows) || 0)
            return send(200, { ok: true })
          }
          if (request.method === 'DELETE' && action === undefined) {
            terminals.close(terminalId)
            return send(200, { ok: true })
          }
        }
      }

      // ---------------------------------------------------- port forwarding
      if (forwards !== undefined) {
        if (request.method === 'GET' && pathname === '/forwards') return send(200, { ok: true, forwards: forwards.list() })
        if (request.method === 'POST' && pathname === '/forwards') {
          const started = await forwards.start(String(body.connectionId || ''), Number(body.remotePort), Number(body.localPort) || 0)
          return send(200, { ok: true, forward: started })
        }
        const forwardMatch = /^\/forwards\/([^/]+)$/.exec(pathname)
        if (forwardMatch !== null && request.method === 'DELETE') {
          const removed = forwards.stop(decodeURIComponent(forwardMatch[1]))
          return send(removed ? 200 : 404, removed ? { ok: true } : { ok: false, message: 'forward not found' })
        }
      }

      const portMatch = /^\/connections\/([^/]+)\/ports$/.exec(pathname)
      if (portMatch !== null && request.method === 'GET' && forwards !== undefined) {
        const ports = await forwards.detect(decodeURIComponent(portMatch[1]))
        return send(200, { ok: true, ports })
      }

      // ---------------------------------------------------- connections
      if (request.method === 'GET' && pathname === '/ssh-config') {
        if (typeof readSshConfig !== 'function') return send(200, { ok: true, path: '', exists: false, hosts: [], keys: [] })
        return send(200, { ok: true, ...readSshConfig() })
      }

      if (request.method === 'POST' && pathname === '/connections/test') {
        if (typeof testConnection !== 'function') return send(501, { ok: false, message: 'connection test unavailable' })
        const result = await testConnection(body)
        return send(200, { ok: true, ...result })
      }

      if (request.method === 'POST' && pathname === '/connections') {
        const previous = typeof body.id === 'string' ? store.get(body.id) : undefined
        const record = store.upsert(body)
        if (typeof body.password === 'string' && body.password.length > 0) await secrets.set(record.id, 'PASSWORD', body.password)
        if (body.clearPassword === true) await secrets.clear(record.id, 'PASSWORD')
        if (typeof body.passphrase === 'string' && body.passphrase.length > 0) await secrets.set(record.id, 'PASSPHRASE', body.passphrase)
        if (body.clearPassphrase === true) await secrets.clear(record.id, 'PASSPHRASE')
        if (previous !== undefined) {
          const identity = ['host', 'port', 'username', 'authType', 'privateKeyPath']
          const identityChanged = identity.some((key) => previous[key] !== record[key])
          const secretChanged =
            (typeof body.password === 'string' && body.password.length > 0) || body.clearPassword === true ||
            (typeof body.passphrase === 'string' && body.passphrase.length > 0) || body.clearPassphrase === true
          if (identityChanged || secretChanged) {
            const existing = hostFor(record.id)
            if (existing !== undefined && existing.state === 'connected') {
              existing.disconnect()
              await existing.connect(secrets).catch(() => {})
            }
          }
        }
        return send(200, { ok: true, connection: await connectionView(record) })
      }

      const match = /^\/connections\/([^/]+)(?:\/(action|dirs|mkdir|workspaces|probe|files|auto-connect|download|save-local|reveal))?$/.exec(pathname)
      if (match !== null) {
        const id = decodeURIComponent(match[1])
        const action = match[2]
        const record = store.get(id)
        if (record === undefined) return send(404, { ok: false, message: 'Connection not found.' })

        if (request.method === 'DELETE' && action === undefined) {
          const host = hostFor(id)
          host?.disconnect()
          dropHost?.(id)
          store.remove(id)
          await secrets.clear(id, 'PASSWORD')
          await secrets.clear(id, 'PASSPHRASE')
          if (forwards !== undefined) forwards.stopForConnection(id)
          routing.invalidate()
          return send(200, { ok: true })
        }

        if (request.method === 'POST' && action === 'action') {
          const name = String(body.action || '')
          const host = hostFor(id)
          if (host === undefined) return send(404, { ok: false, message: 'Connection not found.' })
          if (name === 'connect' || name === 'reconnect') {
            if (name === 'reconnect') host.disconnect()
            await host.connect(secrets)
            return send(200, { ok: true, connection: await connectionView(record) })
          }
          if (name === 'disconnect') {
            host.disconnect()
            return send(200, { ok: true, connection: await connectionView(record) })
          }
          if (name === 'probe') {
            await host.ensure(secrets)
            await host.probe()
            return send(200, { ok: true, connection: await connectionView(record) })
          }
          return send(400, { ok: false, message: 'Unknown action.' })
        }

        if (request.method === 'POST' && action === 'auto-connect') {
          const updated = store.upsert({ ...record, autoConnect: body.enabled === true })
          return send(200, { ok: true, connection: await connectionView(updated) })
        }

        if (request.method === 'GET' && action === 'dirs') {
          const host = hostFor(id)
          if (host === undefined) return send(404, { ok: false, message: 'Connection not found.' })
          await host.ensure(secrets)
          const sftp = host.requireSftp()
          let target = url.searchParams.get('path') || '~'
          if (target === '~') target = '.'
          const resolved = await sftpCall(sftp, 'realpath', target)
          const entries = await sftpCall(sftp, 'readdir', resolved)
          const dirs = entries
            .filter((entry) => entry.attrs.isDirectory && entry.attrs.isDirectory())
            .map((entry) => ({
              name: entry.filename,
              path: posix.join(resolved, entry.filename),
              mtime: (entry.attrs.mtime || 0) * 1000,
            }))
            .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
          const parent = resolved === '/' ? null : posix.dirname(resolved)
          const page = slicePage(dirs, url.searchParams)
          const dirsPayload = url.searchParams.has('offset') || url.searchParams.has('limit')
            ? { dirs: page.items, total: page.total, offset: page.offset, limit: page.limit, hasMore: page.hasMore }
            : { dirs: page.items }
          return send(200, { ok: true, connectionId: id, path: resolved, parent, ...dirsPayload })
        }

        if (request.method === 'GET' && action === 'files') {
          const host = hostFor(id)
          if (host === undefined) return send(404, { ok: false, message: 'Connection not found.' })
          await host.ensure(secrets)
          const sftp = host.requireSftp()
          let target = url.searchParams.get('path') || '~'
          if (target === '~' || target === '') target = '.'
          const resolved = await sftpCall(sftp, 'realpath', target)
          const entries = await sftpCall(sftp, 'readdir', resolved)
          const rows = entries
            .map((entry) => ({
              name: entry.filename,
              path: posix.join(resolved, entry.filename),
              type: entry.attrs.isDirectory && entry.attrs.isDirectory() ? 'dir' : 'file',
              size: entry.attrs.size || 0,
              mtime: (entry.attrs.mtime || 0) * 1000,
              link: Boolean(entry.attrs.isSymbolicLink && entry.attrs.isSymbolicLink()),
            }))
            .sort((a, b) => (a.type === b.type ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : a.type === 'dir' ? -1 : 1))
          const parent = resolved === '/' ? null : posix.dirname(resolved)
          const page = slicePage(rows, url.searchParams)
          const filesPayload = url.searchParams.has('offset') || url.searchParams.has('limit')
            ? { entries: page.items, total: page.total, offset: page.offset, limit: page.limit, hasMore: page.hasMore }
            : { entries: page.items }
          return send(200, { ok: true, connectionId: id, path: resolved, parent, ...filesPayload })
        }

        if (request.method === 'GET' && action === 'download') {
          const host = hostFor(id)
          if (host === undefined) return send(404, { ok: false, message: 'Connection not found.' })
          await host.ensure(secrets)
          const sftp = host.requireSftp()
          const requested = String(url.searchParams.get('path') || '/')
          if (!requested.startsWith('/')) {
            return send(400, { ok: false, code: 'NOT_REMOTE_PATH', message: 'Not a remote POSIX path.' })
          }
          const target = normalizeRemotePath(requested)
          const attrs = await sftpCall(sftp, 'stat', target)
          if (attrs.isDirectory && attrs.isDirectory()) return send(400, { ok: false, message: 'Cannot download a folder.' })
          const name = posix.basename(target)
          const transfer = beginTransfer(url.searchParams.get('transfer'), attrs.size || 0)
          response.writeHead(200, {
            'content-type': mimeFor(name),
            'content-length': String(attrs.size || 0),
            'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
            'cache-control': 'no-store',
            ...(allowOrigin === null ? {} : { 'access-control-allow-origin': allowOrigin }),
          })
          const stream = sftp.createReadStream(target)
          trackTransfer(transfer, stream, response)
          stream.on('error', () => response.destroy())
          response.on('close', () => stream.destroy())
          stream.pipe(response)
          return
        }

        if (request.method === 'POST' && action === 'save-local') {
          const host = hostFor(id)
          if (host === undefined) return send(404, { ok: false, message: 'Connection not found.' })
          await host.ensure(secrets)
          const sftp = host.requireSftp()
          const target = normalizeRemotePath(String(body.path || ''))
          const attrs = await sftpCall(sftp, 'stat', target)
          if (attrs.isDirectory && attrs.isDirectory()) return send(400, { ok: false, message: 'Cannot save a folder.' })
          const localPath = localTarget(DOWNLOAD_ROOT, record.name, target)
          await new Promise((resolve, reject) => {
            const writeStream = createWriteStream(localPath)
            const readStream = sftp.createReadStream(target)
            writeStream.on('close', resolve)
            writeStream.on('error', reject)
            readStream.on('error', reject)
            readStream.pipe(writeStream)
          })
          return send(200, { ok: true, localPath, root: DOWNLOAD_ROOT })
        }

        if (request.method === 'POST' && action === 'reveal') {
          const target = String(body.localPath || '')
          if (!insideDownloadRoot(target)) return send(400, { ok: false, message: 'Path is outside the download folder.' })
          spawn('explorer.exe', [`/select,${target}`], { detached: true, stdio: 'ignore' }).unref()
          return send(200, { ok: true })
        }

        if (request.method === 'POST' && action === 'mkdir') {
          const host = hostFor(id)
          if (host === undefined) return send(404, { ok: false, message: 'Connection not found.' })
          await host.ensure(secrets)
          const sftp = host.requireSftp()
          if (body.recursive === true) {
            const target = normalizeRemotePath(String(body.path || '/'))
            await ensureRemoteDir(sftp, target)
            return send(200, { ok: true, path: target })
          }
          const base = normalizeRemotePath(String(body.path || '/'))
          const name = String(body.name || '').trim()
          if (name.length === 0 || /[/\\\0]/.test(name) || name === '.' || name === '..') {
            return send(400, { ok: false, message: 'Invalid folder name.' })
          }
          const created = posix.join(base, name)
          await sftpCall(sftp, 'mkdir', created)
          return send(200, { ok: true, path: created })
        }

        if (request.method === 'POST' && action === 'workspaces') {
          const created = await routing.createWorkspace(id, String(body.path || ''), record, {
            title: typeof body.title === 'string' ? body.title : undefined,
            writeGuide: body.writeGuide !== false,
          })
          return send(200, { ok: true, ...created })
        }
      }

      if (request.method === 'DELETE' && pathname === '/workspaces') {
        const stub = url.searchParams.get('stub') || ''
        if (stub === '') return send(400, { ok: false, message: 'Missing stub parameter.' })
        const removed = await routing.removeWorkspace(stub)
        return send(200, { ok: true, ...removed })
      }

      if (request.method === 'PATCH' && pathname === '/workspaces') {
        if (Object.prototype.hasOwnProperty.call(body, 'hidden')) {
          if (typeof body.hidden !== 'boolean') {
            return send(400, { ok: false, code: 'REMOTE_DECK_BAD_VISIBILITY', message: 'hidden must be a boolean.' })
          }
          const workspaceId = body.workspaceId
          if (!isValidWorkspaceId(workspaceId)) {
            return send(400, { ok: false, code: 'REMOTE_DECK_BAD_WORKSPACE_ID', message: 'Workspace id is invalid.' })
          }
          const workspace = routing.listWorkspaces().find((row) =>
            row.workspaceId === workspaceId && row.registered !== false)
          if (workspace === undefined) {
            return send(404, { ok: false, code: 'REMOTE_DECK_UNKNOWN_WORKSPACE', message: 'Workspace is not registered by Remote Deck.' })
          }
          const hiddenWorkspaceIds = workspaceVisibility.set(workspaceId, body.hidden)
          return send(200, { ok: true, workspaceId, hidden: body.hidden, hiddenWorkspaceIds })
        }
        const stub = String(body.stub || '')
        if (stub === '') return send(400, { ok: false, message: 'Missing stub parameter.' })
        const renamed = await routing.renameWorkspace(stub, String(body.title || ''))
        return send(200, { ok: true, ...renamed })
      }

      if (request.method === 'GET' && pathname === '/map') {
        return send(200, {
          ok: true,
          workspaces: routing.listWorkspaces().map((row) => ({
            stub: row.stub,
            workspaceId: row.workspaceId,
            registered: row.registered,
            connectionId: row.connectionId,
            path: row.path,
            host: row.host,
            title: row.title,
            color: row.color,
          })),
        })
      }

      return send(404, { ok: false, message: 'not found' })
    } catch (error) {
      if (response.headersSent) {
        try {
          response.destroy()
        } catch {
          /* ignore */
        }
        return
      }
      return send(500, {
        ok: false,
        code: error && error.code,
        message: errorText(error),
      })
    }
  }

  const server = http.createServer((request, response) => {
    handle(request, response).catch((error) => {
      try {
        if (response.headersSent) {
          response.destroy()
          return
        }
        response.writeHead(500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
        response.end(JSON.stringify({ ok: false, message: errorText(error) }))
      } catch {
        try {
          response.destroy()
        } catch {
          /* ignore */
        }
      }
    })
  })

  async function connectionView(record) {
    const host = hostFor(record.id)
    const status = host === undefined ? { state: 'disconnected' } : host.status()
    const described = await secrets.describe(record.id)
    return {
      id: record.id,
      name: record.name,
      host: record.host,
      port: record.port,
      username: record.username,
      authType: record.authType,
      privateKeyPath: record.privateKeyPath,
      color: record.color,
      autoConnect: record.autoConnect,
      notes: record.notes,
      status: status.state,
      error: status.error,
      since: status.since,
      latencyMs: status.latencyMs ?? null,
      sys: status.sys ?? null,
      hasPassword: described.password,
      hasPassphrase: described.passphrase,
    }
  }

  return server
}

function readJsonBody(request) {
  return new Promise((resolve) => {
    let body = ''
    request.on('data', (chunk) => {
      if (body.length < 131072) body += String(chunk)
    })
    request.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'))
      } catch {
        resolve({})
      }
    })
    request.on('error', () => resolve({}))
  })
}
