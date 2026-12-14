import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { Routing } = await import(pathToFileURL(`${root}/lib/routing.js`).href)

const REMOTE_ROOT = '/data/ws'

/** A marked remote workspace stub plus the fs seam it patches. */
function fixture() {
  const workspaceRoot = mkdtempSync(join(tmpdir(), 'deck-canonical-'))
  const stub = join(workspaceRoot, 'conn1', 'ws-demo')
  mkdirSync(stub, { recursive: true })
  writeFileSync(join(stub, '.dsh-remote.json'), JSON.stringify({ version: 1, connectionId: 'conn1', path: REMOTE_ROOT, host: 'demo' }))
  const host = { record: { id: 'conn1' }, state: 'connected', requireSftp: () => ({}) }
  const routing = new Routing({
    workspaceRoot,
    legacyRoots: [],
    hostFor: () => host,
    ensureConnected: async () => {},
  })
  const fsService = {
    async resolve(path, opts) {
      return { targetKey: `local\u0000${path}`, displayPath: path }
    },
    processPath(target) {
      return target.displayPath
    },
  }
  routing.installFs(fsService)
  return { workspaceRoot, stub, routing, fsService }
}

test('the workspace stub root canonicalizes to its local path', async () => {
  const { workspaceRoot, stub, fsService } = fixture()
  try {
    const target = await fsService.resolve(stub)
    assert.equal(fsService.processPath(target), stub)
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true })
  }
})

test('remote targets still report their POSIX path', async () => {
  const { workspaceRoot, stub, fsService } = fixture()
  try {
    // A Windows stub path is the local spelling; a POSIX path is remote. On a
    // POSIX host the stub itself is a POSIX path, which the plugin deliberately
    // resolves as the remote machine, so only the Windows form is a local one.
    if (process.platform === 'win32') {
      const child = await fsService.resolve(join(stub, 'src'))
      assert.equal(fsService.processPath(child), `${REMOTE_ROOT}/src`)
    }
    const absolute = await fsService.resolve(`${REMOTE_ROOT}/src/index.js`)
    assert.equal(fsService.processPath(absolute), `${REMOTE_ROOT}/src/index.js`)
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true })
  }
})

test('local paths outside a workspace keep the unpatched result', async () => {
  const { workspaceRoot, fsService } = fixture()
  try {
    const local = await fsService.resolve('C:/Users/demo/project')
    assert.equal(fsService.processPath(local), 'C:/Users/demo/project')
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true })
  }
})

test('session creation canonicalization records the local stub cwd', async () => {
  // Mirrors dsh-api-session-controller's canonical(): processPath(resolve(cwd)).
  const { workspaceRoot, stub, fsService } = fixture()
  try {
    const recorded = fsService.processPath(await fsService.resolve(stub))
    assert.equal(recorded, stub)
    // The header cwd must be the same fully-qualified real directory the
    // workspace registry stores, so node fs can validate it on attach.
    assert.ok(join(workspaceRoot, 'conn1', 'ws-demo') === recorded)
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true })
  }
})
