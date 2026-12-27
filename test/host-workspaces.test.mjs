import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Routing } from '../lib/routing.js'

const MARKER = '.dsh-remote.json'

function writeStub(dir, remotePath = '/data/app') {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, MARKER), JSON.stringify({
    version: 1,
    connectionId: 'conn-1',
    path: remotePath,
    host: 'vm-test',
    color: 'blue',
  }))
}

function makeRegistry(records) {
  let rows = records.map((row) => ({
    id: row.id,
    path: row.path,
    title: row.title,
    createdAt: row.createdAt || '2026-01-01T00:00:00.000Z',
    updatedAt: row.createdAt || '2026-01-01T00:00:00.000Z',
    setTitle: async (title) => { rows.find((entry) => entry.id === row.id).title = title },
  }))
  return {
    list: () => rows.slice(),
    resolveByPath: async (path) => rows.find((row) => resolve(row.path) === resolve(path)),
    delete: async (id) => { rows = rows.filter((row) => row.id !== id) },
    get: (id) => rows.find((row) => row.id === id),
  }
}

function makeRouting(root, legacy, registry) {
  return new Routing({
    workspaceRoot: root,
    legacyRoots: [legacy],
    hostFor: () => undefined,
    getRegistry: () => registry,
  })
}

test('listWorkspaces marks orphan stubs and exposes the registry title', () => {
  const temp = mkdtempSync(join(tmpdir(), 'rd-host-'))
  try {
    const root = join(temp, 'new-root')
    const legacy = join(temp, 'legacy-root')
    const registeredStub = join(root, 'conn-1', 'registered-1234')
    const orphanStub = join(root, 'conn-1', 'orphan-5678')
    mkdirSync(join(root, 'conn-1'), { recursive: true })
    writeStub(registeredStub)
    writeStub(orphanStub, '/data/orphan')
    const registry = makeRegistry([{
      id: 'workspace-1',
      path: registeredStub,
      title: 'vm-test · registered',
      createdAt: '2026-02-02T00:00:00.000Z',
    }])
    const routing = makeRouting(root, legacy, registry)

    const rows = routing.listWorkspaces()
    const registered = rows.find((row) => row.stub === registeredStub)
    const orphan = rows.find((row) => row.stub === orphanStub)
    assert.equal(rows.length, 2)
    assert.equal(registered.registered, true)
    assert.equal(registered.workspaceId, 'workspace-1')
    assert.equal(registered.title, 'vm-test · registered')
    assert.equal(orphan.registered, false)
    assert.equal(orphan.workspaceId, '')
    assert.equal(orphan.title, 'vm-test · orphan')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('removeWorkspace removes a registered stub and its registry record', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'rd-remove-'))
  try {
    const root = join(temp, 'root')
    const legacy = join(temp, 'legacy')
    const stub = join(root, 'conn-1', 'registered-1234')
    mkdirSync(join(root, 'conn-1'), { recursive: true })
    writeStub(stub)
    const registry = makeRegistry([{ id: 'workspace-1', path: stub, title: 'registered' }])
    const routing = makeRouting(root, legacy, registry)

    const result = await routing.removeWorkspace(stub)
    assert.deepEqual(result, { removed: true, registered: true, stubRemoved: true })
    assert.equal(existsSync(stub), false)
    assert.equal(registry.list().length, 0)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('removeWorkspace cleans an orphan marker stub instead of rejecting it', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'rd-orphan-'))
  try {
    const root = join(temp, 'root')
    const legacy = join(temp, 'legacy')
    const stub = join(root, 'conn-1', 'orphan-5678')
    mkdirSync(join(root, 'conn-1'), { recursive: true })
    writeStub(stub)
    const registry = makeRegistry([])
    const routing = makeRouting(root, legacy, registry)

    const result = await routing.removeWorkspace(stub)
    assert.deepEqual(result, { removed: true, registered: false, stubRemoved: true })
    assert.equal(existsSync(stub), false)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('removeWorkspace refuses a stub containing user files and leaves it in place', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'rd-nonempty-'))
  try {
    const root = join(temp, 'root')
    const legacy = join(temp, 'legacy')
    const stub = join(root, 'conn-1', 'orphan-5678')
    mkdirSync(join(root, 'conn-1'), { recursive: true })
    writeStub(stub)
    writeFileSync(join(stub, 'keep.txt'), 'user data')
    const registry = makeRegistry([])
    const routing = makeRouting(root, legacy, registry)

    await assert.rejects(() => routing.removeWorkspace(stub), /other than \.dsh-remote\.json|未删除/i)
    assert.equal(existsSync(stub), true)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('removeWorkspace rejects a path outside the stub roots', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'rd-outside-'))
  try {
    const root = join(temp, 'root')
    const legacy = join(temp, 'legacy')
    const outside = join(temp, 'outside')
    writeStub(outside)
    const registry = makeRegistry([])
    const routing = makeRouting(root, legacy, registry)

    await assert.rejects(() => routing.removeWorkspace(outside), /not a Remote Deck workspace stub/i)
    assert.equal(existsSync(outside), true)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('renameWorkspace updates the registry title', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'rd-rename-'))
  try {
    const root = join(temp, 'root')
    const legacy = join(temp, 'legacy')
    const stub = join(root, 'conn-1', 'registered-1234')
    mkdirSync(join(root, 'conn-1'), { recursive: true })
    writeStub(stub)
    const registry = makeRegistry([{ id: 'workspace-1', path: stub, title: 'old' }])
    const routing = makeRouting(root, legacy, registry)

    const result = await routing.renameWorkspace(stub, '  vm-test · new  ')
    assert.equal(result.title, 'vm-test · new')
    assert.equal(registry.get('workspace-1').title, 'vm-test · new')
    assert.equal(routing.listWorkspaces().find((row) => row.stub === stub).title, 'vm-test · new')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})
