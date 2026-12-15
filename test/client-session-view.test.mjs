import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
let factory

globalThis.window = {
  addEventListener: () => {},
  removeEventListener: () => {},
  localStorage: {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  },
  __ModuleLoader__: {
    load(definition) {
      factory = definition.factory
    },
  },
}
globalThis.__RD_TEST_HOOKS__ = true

const React = {
  createElement: () => null,
  Fragment: Symbol('Fragment'),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useMemo: (fn) => fn(),
  useCallback: (fn) => fn,
  useRef: (value) => ({ current: value }),
  useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
}

const code = readFileSync(join(here, '..', 'client.js'), 'utf8')
new Function('window', code)(globalThis.window)
assert.equal(typeof factory, 'function', 'client module factory was not registered')
factory((name) => {
  if (name === 'react') return React
  throw new Error('unexpected module: ' + name)
})

const helpers = globalThis.__RD_TEST__
assert.ok(helpers, 'client test hooks were not exposed')

function session(id, extra = {}) {
  return { id, title: id, updatedAt: 1, ...extra }
}

test('workspace visibility hides subagent, side, blank and archived sessions', () => {
  const archived = new Set(['archived'])
  assert.equal(helpers.workbenchSessionVisible(session('active'), archived, 'default'), true)
  assert.equal(helpers.workbenchSessionVisible(session('sub', { origin: 'subagent' }), archived, 'default'), false)
  assert.equal(helpers.workbenchSessionVisible(session('side', { origin: 'side' }), archived, 'default'), false)
  assert.equal(helpers.workbenchSessionVisible(session('blank', { blank: true }), archived, 'default'), false)
  assert.equal(helpers.workbenchSessionVisible(session('archived'), archived, 'default'), false)
  assert.equal(helpers.workbenchSessionVisible(session('archived'), archived, 'show'), true)
  assert.equal(helpers.workbenchSessionVisible(session('archived'), archived, 'only'), true)
  assert.equal(helpers.workbenchSessionVisible(session('active'), archived, 'only'), false)
  assert.equal(helpers.workbenchSessionVisible(undefined, archived, 'default'), false)
})

test('workspace rows follow sessionIds, not cwd or all sessions', () => {
  const archived = new Set(['arch'])
  const sessions = {
    ids: ['active', 'arch', 'sub', 'blank', 'stray'],
    byId: {
      active: session('active', { updatedAt: 3 }),
      arch: session('arch', { updatedAt: 2 }),
      sub: session('sub', { origin: 'subagent', updatedAt: 9 }),
      blank: session('blank', { blank: true, updatedAt: 10 }),
      stray: session('stray', { cwd: '/data/code/ai-agent-platform', updatedAt: 99 }),
    },
  }
  const item = {
    workspaceId: 'ws-code',
    sessionIds: ['active', 'arch', 'sub', 'blank'],
  }

  assert.deepEqual(helpers.workspaceSessionRows(item, sessions, archived, 'default').map((row) => row.id), ['active'])
  assert.deepEqual(helpers.workspaceSessionRows(item, sessions, archived, 'only').map((row) => row.id), ['arch'])
  const stats = helpers.workspaceSessionStats(item, sessions, archived)
  assert.equal(stats.activeCount, 1)
  assert.equal(stats.archivedCount, 1)
})

test('a newly added workspace only sees its own sessionIds', () => {
  const archived = new Set()
  const sessions = {
    ids: ['blank-new', 'old-posix', 'ai-active'],
    byId: {
      'blank-new': session('blank-new', { blank: true, cwd: 'C:\\stub\\code', updatedAt: 1 }),
      'old-posix': session('old-posix', { cwd: '/data/code/ai-agent-platform', updatedAt: 100 }),
      'ai-active': session('ai-active', { cwd: '/data/code/ai-agent-platform', updatedAt: 50 }),
    },
  }
  const codeItem = { workspaceId: 'ws-code', sessionIds: ['blank-new'] }
  const aiItem = { workspaceId: 'ws-ai', sessionIds: ['ai-active'] }

  assert.deepEqual(helpers.workspaceSessionRows(codeItem, sessions, archived, 'default'), [])
  assert.deepEqual(helpers.workspaceSessionRows(codeItem, sessions, archived, 'only'), [])
  assert.deepEqual(helpers.workspaceSessionRows(aiItem, sessions, archived, 'default').map((row) => row.id), ['ai-active'])
  assert.equal(helpers.workspaceSessionRows(undefined, sessions, archived, 'default').length, 0)
})

test('workspace rows are ordered by updatedAt descending', () => {
  const archived = new Set()
  const sessions = {
    ids: ['older', 'newer'],
    byId: {
      older: session('older', { updatedAt: 1 }),
      newer: session('newer', { updatedAt: 20 }),
    },
  }
  const item = { workspaceId: 'ws', sessionIds: ['older', 'newer'] }
  assert.deepEqual(helpers.workspaceSessionRows(item, sessions, archived, 'default').map((row) => row.id), ['newer', 'older'])
})

test('real-world shape: code stub + 1 blank + 11 stray POSIX sessions counts as 0 active', () => {
  const archived = new Set()
  const byId = {
    'blank-code': session('blank-code', { blank: true, cwd: 'C:\\stub\\code', updatedAt: 200 }),
  }
  for (let index = 0; index < 11; index += 1) {
    const id = 'old-posix-' + index
    byId[id] = session(id, { cwd: '/data/code/ai-agent-platform', updatedAt: 100 + index })
  }
  const sessions = { ids: Object.keys(byId), byId }
  const codeItem = { workspaceId: 'ws-code', sessionIds: ['blank-code'] }
  const stats = helpers.workspaceSessionStats(codeItem, sessions, archived)
  assert.equal(stats.activeCount, 0)
  assert.equal(stats.archivedCount, 0)
})

test('real-world shape: ai-agent 17 registry sessions + subagents/stray counts as 9 active + 8 archived', () => {
  const archived = new Set()
  const byId = {}
  const registryIds = []
  for (let index = 0; index < 17; index += 1) {
    const id = 'registry-' + index
    registryIds.push(id)
    if (index < 8) archived.add(id)
    byId[id] = session(id, { updatedAt: 100 + index })
  }
  for (let index = 0; index < 101; index += 1) {
    const id = 'subagent-' + index
    byId[id] = session(id, { origin: 'subagent', updatedAt: 300 + index })
  }
  for (let index = 0; index < 7; index += 1) {
    const id = 'stray-' + index
    byId[id] = session(id, { cwd: '/data/code/ai-agent-platform', updatedAt: 400 + index })
  }
  const sessions = { ids: Object.keys(byId), byId }
  const aiItem = { workspaceId: 'ws-ai', sessionIds: registryIds }
  const stats = helpers.workspaceSessionStats(aiItem, sessions, archived)
  assert.equal(stats.activeCount, 9)
  assert.equal(stats.archivedCount, 8)
  assert.equal(stats.active.some((row) => row.origin === 'subagent'), false)
})

test('workspace mutation error codes get specific user-facing messages', () => {
  const unknown = Object.assign(new Error('This path is not a Remote Deck workspace stub.'), { code: 'REMOTE_DECK_UNKNOWN_STUB' })
  const notEmpty = Object.assign(new Error('This orphan stub contains files other than .dsh-remote.json and was not removed.'), { code: 'REMOTE_DECK_STUB_NOT_EMPTY' })
  const notRegistered = Object.assign(new Error('This workspace is not in the DSH registry.'), { code: 'REMOTE_DECK_NOT_REGISTERED' })
  assert.equal(helpers.friendlyError(unknown).title, '工作区路径无效')
  assert.equal(helpers.friendlyError(notEmpty).title, '本地占位目录未删除')
  assert.equal(helpers.friendlyError(notRegistered).title, '工作区不在 DSH 注册表')
})
