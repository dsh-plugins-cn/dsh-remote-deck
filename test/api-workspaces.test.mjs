import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApi } from '../lib/api.js'

async function withApi(run) {
  const dataDir = mkdtempSync(join(tmpdir(), 'rd-api-'))
  const calls = []
  const routing = {
    listWorkspaces: () => [],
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
    token: 'test-token',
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
  const base = 'http://127.0.0.1:' + server.address().port
  try {
    await run({ base, calls })
  } finally {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dataDir, { recursive: true, force: true })
  }
}

test('DELETE /workspaces cleans an orphan stub', async () => {
  await withApi(async ({ base, calls }) => {
    const response = await fetch(base + '/workspaces?stub=' + encodeURIComponent('C:\\stubs\\orphan-1234'), {
      method: 'DELETE',
      headers: { 'x-dsh-remote-token': 'test-token' },
    })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      ok: true,
      removed: true,
      registered: false,
      stubRemoved: true,
    })
    assert.deepEqual(calls, [['remove', 'C:\\stubs\\orphan-1234']])
  })
})

test('PATCH /workspaces parses the body and renames through routing', async () => {
  await withApi(async ({ base, calls }) => {
    const response = await fetch(base + '/workspaces', {
      method: 'PATCH',
      headers: {
        'x-dsh-remote-token': 'test-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ stub: 'C:\\stubs\\reg-1234', title: 'vm · renamed' }),
    })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      ok: true,
      stub: 'C:\\stubs\\reg-1234',
      title: 'vm · renamed',
      workspaceId: 'workspace-1',
    })
    assert.deepEqual(calls, [['rename', 'C:\\stubs\\reg-1234', 'vm · renamed']])
  })
})

test('workspace mutation routes require the loopback token', async () => {
  await withApi(async ({ base }) => {
    const response = await fetch(base + '/workspaces?stub=x', { method: 'DELETE' })
    assert.equal(response.status, 403)
    assert.deepEqual(await response.json(), { ok: false, message: 'forbidden' })
  })
})
