import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { Routing } = await import(pathToFileURL(`${root}/lib/routing.js`).href)

const MTIME = 1700000000
const versionOf = (text) => `${Math.floor(MTIME * 1000)}:${Buffer.byteLength(text)}`

/** Minimal SFTP session backed by an in-memory file map. */
function fakeSftp(initial = {}) {
  const files = new Map(Object.entries(initial).map(([path, content]) => [path, Buffer.from(content)]))
  const calls = []
  const attrs = (path) => ({
    mtime: MTIME,
    size: files.get(path).length,
    isFile: () => true,
    isDirectory: () => false,
    isSymbolicLink: () => false,
  })
  const sftp = {
    stat(path, callback) {
      calls.push(['stat', path])
      if (!files.has(path)) {
        const error = new Error('No such file')
        error.code = 2
        callback(error)
        return
      }
      callback(null, attrs(path))
    },
    writeFile(path, buffer, callback) {
      calls.push(['writeFile', path])
      files.set(path, Buffer.from(buffer))
      callback(null)
    },
    rename(source, destination, callback) {
      calls.push(['rename', source, destination])
      if (!files.has(source)) {
        callback(new Error('Failure'))
        return
      }
      files.set(destination, files.get(source))
      files.delete(source)
      callback(null)
    },
    unlink(path, callback) {
      calls.push(['unlink', path])
      files.delete(path)
      callback(null)
    },
  }
  sftp.ext_openssh_rename = (source, destination, callback) => sftp.rename(source, destination, callback)
  sftp.files = files
  sftp.calls = calls
  return sftp
}

function routingWithTarget(sftp) {
  const workspaceRoot = mkdtempSync(join(tmpdir(), 'rd-writebytes-'))
  const host = { state: 'connected', requireSftp: () => sftp }
  const routing = new Routing({ workspaceRoot, legacyRoots: [], hostFor: () => host })
  const target = { targetKey: '/data/app/file.bin', displayPath: '/data/app/file.bin' }
  routing.remember(target, { connectionId: 'conn-1', path: '/data/app/file.bin' })
  return { routing, target, workspaceRoot }
}

test('writeBytes creates a remote file and returns its outcome', async () => {
  const sftp = fakeSftp()
  const { routing, target, workspaceRoot } = routingWithTarget(sftp)
  try {
    const fsService = { writeBytes: async () => ({ operation: 'local', version: 'local' }) }
    routing.installFs(fsService)
    const outcome = await fsService.writeBytes(target, new Uint8Array([1, 2, 3]))
    assert.deepEqual(outcome, { operation: 'create', version: versionOf(Buffer.from([1, 2, 3])) })
    assert.deepEqual([...sftp.files.get('/data/app/file.bin')], [1, 2, 3])
    assert.ok(sftp.calls.some((call) => call[0] === 'writeFile'))
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true })
  }
})

test('writeBytes updates an existing remote file', async () => {
  const sftp = fakeSftp({ '/data/app/file.bin': 'old' })
  const { routing, target, workspaceRoot } = routingWithTarget(sftp)
  try {
    const fsService = { writeBytes: async () => ({ operation: 'local', version: 'local' }) }
    routing.installFs(fsService)
    const outcome = await fsService.writeBytes(target, new Uint8Array([9, 9]))
    assert.deepEqual(outcome, { operation: 'update', version: versionOf(Buffer.from([9, 9])) })
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true })
  }
})

test('writeBytes honors createIfAbsent and replaceIfVersion guards', async () => {
  const sftp = fakeSftp({ '/data/app/file.bin': 'old' })
  const { routing, target, workspaceRoot } = routingWithTarget(sftp)
  try {
    const fsService = { writeBytes: async () => ({ operation: 'local', version: 'local' }) }
    routing.installFs(fsService)
    await assert.rejects(
      fsService.writeBytes(target, new Uint8Array([1]), { kind: 'createIfAbsent' }),
      /FS_NOT_OBSERVED|without reading it first/,
    )
    await assert.rejects(
      fsService.writeBytes(target, new Uint8Array([1]), { kind: 'replaceIfVersion', version: 'stale-version' }),
      /FS_STALE_VERSION|changed since it was read/,
    )
    const outcome = await fsService.writeBytes(target, new Uint8Array([4, 5]), { kind: 'replaceIfVersion', version: versionOf('old') })
    assert.deepEqual(outcome, { operation: 'update', version: versionOf(Buffer.from([4, 5])) })
    assert.deepEqual([...sftp.files.get('/data/app/file.bin')], [4, 5])

    const missing = { targetKey: '/data/app/missing.bin', displayPath: '/data/app/missing.bin' }
    routing.remember(missing, { connectionId: 'conn-1', path: '/data/app/missing.bin' })
    await assert.rejects(
      fsService.writeBytes(missing, new Uint8Array([1]), { kind: 'replaceIfVersion', version: 'x' }),
      /FS_STALE_VERSION|no longer exists/,
    )
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true })
  }
})

test('writeBytes passes local targets through untouched', async () => {
  const sftp = fakeSftp()
  const { routing, workspaceRoot } = routingWithTarget(sftp)
  try {
    const localTarget = { targetKey: 'C:/local/file.bin', displayPath: 'C:/local/file.bin' }
    const fsService = {
      writeBytes: async (target) => ({ operation: 'local', version: target.targetKey }),
    }
    routing.installFs(fsService)
    assert.deepEqual(await fsService.writeBytes(localTarget, new Uint8Array([1])), { operation: 'local', version: 'C:/local/file.bin' })
    assert.equal(sftp.calls.length, 0)
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true })
  }
})

test('installFs leaves a pre-0.3.0 filesystem (no writeBytes) untouched', () => {
  const sftp = fakeSftp()
  const { routing, workspaceRoot } = routingWithTarget(sftp)
  try {
    const fsService = {}
    assert.doesNotThrow(() => routing.installFs(fsService))
    assert.equal(typeof fsService.writeBytes, 'undefined')
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true })
  }
})
