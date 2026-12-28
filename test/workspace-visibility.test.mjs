import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApi } from '../lib/api.js'
import {
  createWorkspaceVisibility,
  isValidWorkspaceId,
  normalizeHiddenWorkspaceIds,
  WORKSPACE_VISIBILITY_FILE,
} from '../lib/workspace-visibility.js'

const TOKEN = 'visibility-test-token'
const HEADERS = { 'x-dsh-remote-token': TOKEN, 'content-type': 'application/json' }

async function launch(dataDir, rowsRef, calls) {
  const routing = {
    listWorkspaces: () => rowsRef.value,
    removeWorkspace: async (stub) => {
      calls.push(['remove', stub])
      return { removed: true, registered: false, stubRemoved: true }
    },
    renameWorkspace: async (stub, title) => {
      calls.push(['rename', stub, title])
      return { stub, title, workspaceId: 'workspace-1' }
    },
  }
  const server = createApi({
    token: TOKEN,
    store: { list: () => [], get: () => undefined },
    secrets: { describe: async () => ({ password: false, passphrase: false }) },
    hostFor: () => undefined,
    dropHost: () => {},
    listHosts: () => [],
    routing,
    getRegistry: () => undefined,
    build: 'test',
    dataDir,
    readSshConfig: async () => ({ hosts: [] }),
    testConnection: async () => ({}),
    terminals: undefined,
    forwards: undefined,
    assetDir: '',
    diagnostics: null,
    homeDir: dataDir,
    memory: undefined,
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { server, base: 'http://127.0.0.1:' + server.address().port }
}

async function close(server) {
  await new Promise((resolve) => server.close(resolve))
}

async function withVisibilityApi(rows, run) {
  const dataDir = mkdtempSync(join(tmpdir(), 'rd-visibility-api-'))
  const rowsRef = { value: rows }
  const calls = []
  let current = await launch(dataDir, rowsRef, calls)
  const context = {
    get base() { return current.base },
    dataDir,
    rowsRef,
    calls,
    restart: async () => {
      await close(current.server)
      current = await launch(dataDir, rowsRef, calls)
    },
  }
  try {
    await run(context)
  } finally {
    await close(current.server)
    rmSync(dataDir, { recursive: true, force: true })
  }
}

async function patch(base, body) {
  return fetch(base + '/workspaces', {
    method: 'PATCH',
    headers: HEADERS,
    body: JSON.stringify(body),
  })
}

test('workspace visibility store defaults to empty, persists ids, and is idempotent', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'rd-visibility-store-'))
  try {
    const visibility = createWorkspaceVisibility({ dataDir })
    assert.deepEqual(visibility.list(), [])

    assert.deepEqual(visibility.set('ws-b', true), ['ws-b'])
    assert.deepEqual(visibility.set('ws-a', true), ['ws-b', 'ws-a'])
    assert.deepEqual(visibility.set('ws-b', true), ['ws-b', 'ws-a'])
    const file = join(dataDir, WORKSPACE_VISIBILITY_FILE)
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), {
      version: 1,
      hiddenWorkspaceIds: ['ws-b', 'ws-a'],
    })

    const reopened = createWorkspaceVisibility({ dataDir })
    assert.deepEqual(reopened.list(), ['ws-b', 'ws-a'])
    assert.deepEqual(reopened.set('ws-b', false), ['ws-a'])
    assert.deepEqual(reopened.set('ws-b', false), ['ws-a'])
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).hiddenWorkspaceIds, ['ws-a'])

    assert.throws(() => reopened.set('bad id', true), (error) => error.code === 'REMOTE_DECK_BAD_WORKSPACE_ID')
    assert.throws(() => reopened.set('', false), (error) => error.code === 'REMOTE_DECK_BAD_WORKSPACE_ID')
  } finally {
    rmSync(dataDir, { recursive: true, force: true })
  }
})

test('workspace visibility store fails open on corrupt data and filters malformed ids', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'rd-visibility-corrupt-'))
  try {
    const file = join(dataDir, WORKSPACE_VISIBILITY_FILE)
    writeFileSync(file, '{not json', 'utf8')
    const corrupt = createWorkspaceVisibility({ dataDir })
    assert.deepEqual(corrupt.list(), [])
    assert.deepEqual(corrupt.set('ws-ok', true), ['ws-ok'])

    writeFileSync(file, JSON.stringify({ version: 1, hiddenWorkspaceIds: ['ok', 'ok', '', 'has space', 'tab\tid', 'x'.repeat(201), 42, null, 'also-ok'] }), 'utf8')
    assert.deepEqual(createWorkspaceVisibility({ dataDir }).list(), ['ok', 'also-ok'])
    assert.deepEqual(normalizeHiddenWorkspaceIds(undefined), [])
    assert.deepEqual(normalizeHiddenWorkspaceIds('ok'), [])
    assert.equal(isValidWorkspaceId('ws:1_2-3'), true)
    assert.equal(isValidWorkspaceId(''), false)
    assert.equal(isValidWorkspaceId('has space'), false)
    assert.equal(isValidWorkspaceId('line\nbreak'), false)
    assert.equal(isValidWorkspaceId('x'.repeat(201)), false)
  } finally {
    rmSync(dataDir, { recursive: true, force: true })
  }
})

test('workspace visibility API hides, restores, persists across host restart, and never renames or removes', async () => {
  const rows = [
    { workspaceId: 'ws-1', stub: 'C:\\stubs\\one', registered: true, connectionId: 'host-1', path: '/srv/one', title: 'one', folder: 'one' },
    { workspaceId: 'ws-2', stub: 'C:\\stubs\\two', registered: true, connectionId: 'host-2', path: '/srv/two', title: 'two', folder: 'two' },
  ]
  await withVisibilityApi(rows, async (api) => {
    const initial = await fetch(api.base + '/state', { headers: { 'x-dsh-remote-token': TOKEN } })
    assert.equal(initial.status, 200)
    assert.deepEqual((await initial.json()).hiddenWorkspaceIds, [])

    const hidden = await patch(api.base, { workspaceId: 'ws-1', hidden: true })
    assert.equal(hidden.status, 200)
    assert.deepEqual(await hidden.json(), {
      ok: true,
      workspaceId: 'ws-1',
      hidden: true,
      hiddenWorkspaceIds: ['ws-1'],
    })
    const hiddenAgain = await patch(api.base, { workspaceId: 'ws-1', hidden: true })
    assert.equal(hiddenAgain.status, 200)
    assert.deepEqual((await hiddenAgain.json()).hiddenWorkspaceIds, ['ws-1'])
    assert.deepEqual(JSON.parse(readFileSync(join(api.dataDir, WORKSPACE_VISIBILITY_FILE), 'utf8')), {
      version: 1,
      hiddenWorkspaceIds: ['ws-1'],
    })
    assert.deepEqual(api.calls, [])

    await api.restart()
    const afterRestart = await fetch(api.base + '/state', { headers: { 'x-dsh-remote-token': TOKEN } })
    assert.equal(afterRestart.status, 200)
    assert.deepEqual((await afterRestart.json()).hiddenWorkspaceIds, ['ws-1'])

    const restored = await patch(api.base, { workspaceId: 'ws-1', hidden: false })
    assert.equal(restored.status, 200)
    assert.deepEqual(await restored.json(), {
      ok: true,
      workspaceId: 'ws-1',
      hidden: false,
      hiddenWorkspaceIds: [],
    })
    assert.deepEqual(JSON.parse(readFileSync(join(api.dataDir, WORKSPACE_VISIBILITY_FILE), 'utf8')).hiddenWorkspaceIds, [])

    await api.restart()
    const finalState = await fetch(api.base + '/state', { headers: { 'x-dsh-remote-token': TOKEN } })
    assert.deepEqual((await finalState.json()).hiddenWorkspaceIds, [])
    assert.deepEqual(api.calls, [])
  })
})

test('workspace visibility API rejects malformed ids, unknown/unregistered rows, bad flags and missing token', async () => {
  const rows = [
    { workspaceId: 'ws-1', stub: 'C:\\stubs\\one', registered: true, connectionId: 'host-1', path: '/srv/one', title: 'one', folder: 'one' },
    { workspaceId: 'ws-orphan', stub: 'C:\\stubs\\orphan', registered: false, connectionId: 'host-1', path: '/srv/orphan', title: 'orphan', folder: 'orphan' },
  ]
  await withVisibilityApi(rows, async ({ base, dataDir }) => {
    for (const body of [
      { hidden: true },
      { workspaceId: 42, hidden: true },
      { workspaceId: 'bad id', hidden: true },
      { workspaceId: 'ws-1', hidden: 'true' },
    ]) {
      const response = await patch(base, body)
      assert.equal(response.status, 400)
      assert.equal((await response.json()).ok, false)
    }
    for (const workspaceId of ['ws-orphan', 'ws-never-seen']) {
      const response = await patch(base, { workspaceId, hidden: true })
      assert.equal(response.status, 404)
      assert.equal((await response.json()).code, 'REMOTE_DECK_UNKNOWN_WORKSPACE')
    }
    const noToken = await fetch(base + '/workspaces', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ workspaceId: 'ws-1', hidden: true }),
    })
    assert.equal(noToken.status, 403)
    const state = await fetch(base + '/state', { headers: { 'x-dsh-remote-token': TOKEN } })
    assert.deepEqual((await state.json()).hiddenWorkspaceIds, [])
    assert.throws(
      () => readFileSync(join(dataDir, WORKSPACE_VISIBILITY_FILE), 'utf8'),
      (error) => error.code === 'ENOENT',
    )
  })
})
