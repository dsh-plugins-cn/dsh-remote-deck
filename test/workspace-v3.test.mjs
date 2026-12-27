import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Routing, workspaceDirectory } from '../lib/routing.js'

const MARKER = '.dsh-remote.json'

function writeStub(dir, remotePath = '/data/app', connectionId = 'conn-1') {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, MARKER), JSON.stringify({
    version: 1,
    connectionId,
    path: remotePath,
    host: 'vm-test',
    color: 'blue',
  }))
}

/**
 * DSH 0.4 workspaceRegistry shape: Workspace entities have no `path`; their
 * primary directory is provided by environments.mainDirectory(defaultEnvironmentId).
 * `record` intentionally has no `path` either — only the v3 fields.
 */
function makeRegistryV3(records) {
  const directories = new Map(records.map((row) => [row.defaultEnvironmentId, row.directory]))
  const rows = records.map((row) => ({
    id: row.id,
    defaultEnvironmentId: row.defaultEnvironmentId,
    title: row.title,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    record: { defaultEnvironmentId: row.defaultEnvironmentId, title: row.title },
  }))
  return {
    rows,
    environments: {
      mainDirectory(id) {
        if (!directories.has(id)) throw new Error(`unknown environment: ${id}`)
        return directories.get(id)
      },
    },
    list: () => rows.slice(),
    resolveByPath: async (path) => rows.find((row) => resolve(directories.get(row.defaultEnvironmentId)) === resolve(path)),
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

test('0.4 Workspace without path keeps its DSH id, custom title, creation time and registration state', () => {
  const temp = mkdtempSync(join(tmpdir(), 'rd-v3-list-'))
  try {
    const root = join(temp, 'root')
    const legacy = join(temp, 'legacy')
    const stub = join(root, 'conn-1', 'registered-v3')
    writeStub(stub, '/data/app', 'conn-1')
    const registry = makeRegistryV3([{
      id: 'workspace-v3-1',
      defaultEnvironmentId: 'environment-v3-1',
      directory: stub,
      title: '自定义远端标题',
      createdAt: '2026-12-27T00:00:00.000Z',
      updatedAt: '2026-12-27T00:00:00.000Z',
    }])
    assert.equal('path' in registry.rows[0], false)
    assert.equal('path' in registry.rows[0].record, false)

    const rows = makeRouting(root, legacy, registry).listWorkspaces()
    assert.equal(rows.length, 1)
    assert.equal(rows[0].stub, stub)
    assert.equal(rows[0].registered, true)
    assert.equal(rows[0].workspaceId, 'workspace-v3-1')
    assert.equal(rows[0].title, '自定义远端标题')
    assert.equal(rows[0].createdAt, '2026-12-27T00:00:00.000Z')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('0.4 registry order and the first workspace are kept when several Workspaces share a main directory', () => {
  const temp = mkdtempSync(join(tmpdir(), 'rd-v3-duplicate-'))
  try {
    const root = join(temp, 'root')
    const legacy = join(temp, 'legacy')
    const stub = join(root, 'conn-1', 'shared-v3')
    writeStub(stub)
    const registry = makeRegistryV3([
      {
        id: 'workspace-first',
        defaultEnvironmentId: 'environment-first',
        directory: stub,
        title: '第一个工作区',
        createdAt: '2026-12-27T01:00:00.000Z',
        updatedAt: '2026-12-27T01:00:00.000Z',
      },
      {
        id: 'workspace-second',
        defaultEnvironmentId: 'environment-second',
        directory: stub,
        title: '第二个工作区',
        createdAt: '2026-12-27T02:00:00.000Z',
        updatedAt: '2026-12-27T02:00:00.000Z',
      },
    ])
    const rows = makeRouting(root, legacy, registry).listWorkspaces()
    assert.equal(rows.length, 1)
    assert.equal(rows[0].workspaceId, 'workspace-first')
    assert.equal(rows[0].title, '第一个工作区')
    assert.equal(rows[0].createdAt, '2026-12-27T01:00:00.000Z')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('creating a workspace on 0.4 reports the directory resolved from its default environment', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'rd-v3-create-'))
  try {
    const root = join(temp, 'root')
    const legacy = join(temp, 'legacy')
    const directory = { mtime: 1700000000, size: 0, isDirectory: () => true, isFile: () => false, isSymbolicLink: () => false }
    const sftp = {
      stat: (_path, callback) => callback(null, directory),
      mkdir: (_path, callback) => callback(null),
      writeFile: (_path, _content, callback) => callback(null),
    }
    const host = { record: { id: 'conn-1', name: 'vm-test' }, requireSftp: () => sftp }
    const createdDirectories = new Map()
    const createdEntities = []
    const registry = {
      environments: { mainDirectory: (id) => createdDirectories.get(id) },
      list: () => createdEntities.slice(),
      create: async (stub, title) => {
        const entity = {
          id: 'workspace-created',
          defaultEnvironmentId: 'environment-created',
          title,
          createdAt: '2026-12-27T03:00:00.000Z',
          updatedAt: '2026-12-27T03:00:00.000Z',
        }
        createdDirectories.set(entity.defaultEnvironmentId, stub)
        createdEntities.push(entity)
        return entity
      },
    }
    const routing = new Routing({
      workspaceRoot: root,
      legacyRoots: [legacy],
      hostFor: (id) => (id === 'conn-1' ? host : undefined),
      getRegistry: () => registry,
    })

    const result = await routing.createWorkspace('conn-1', '/data/app', { name: 'vm-test', color: 'teal' })
    assert.equal(result.workspace.id, 'workspace-created')
    assert.equal(result.workspace.path, result.stub)
    assert.equal(result.workspace.title, 'vm-test · app')
    assert.equal(routing.listWorkspaces().find((row) => row.stub === result.stub).workspaceId, 'workspace-created')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('workspaceDirectory reads the v3 environment and fails closed for invalid environment ids', () => {
  const registry = { environments: { mainDirectory: (id) => id === 'env-ok' ? '/data/app' : (() => { throw new Error('missing') })() } }
  assert.equal(workspaceDirectory(registry, { defaultEnvironmentId: 'env-ok' }), '/data/app')
  assert.equal(workspaceDirectory(registry, { defaultEnvironmentId: 'env-missing' }), '')
  assert.equal(workspaceDirectory(undefined, { defaultEnvironmentId: 'env-ok' }), '')
  assert.equal(workspaceDirectory(registry, undefined), '')
})
