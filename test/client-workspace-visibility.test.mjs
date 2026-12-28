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

test('visibility ids are validated and normalized like the host', () => {
  assert.equal(helpers.isValidWorkspaceId('ws:1_2-3'), true)
  assert.equal(helpers.isValidWorkspaceId(''), false)
  assert.equal(helpers.isValidWorkspaceId('has space'), false)
  assert.equal(helpers.isValidWorkspaceId('line\nbreak'), false)
  assert.equal(helpers.isValidWorkspaceId('x'.repeat(201)), false)
  assert.deepEqual(helpers.normalizeHiddenWorkspaceIds(undefined), [])
  assert.deepEqual(
    helpers.normalizeHiddenWorkspaceIds(['ok', 'ok', '', 'bad id', 4, null, 'also-ok']),
    ['ok', 'also-ok'],
  )
})

test('visibility targets only registered Remote Deck workspaces using stable ids', () => {
  const items = [
    { workspaceId: 'ws-remote', path: 'C:\\stubs\\remote', title: 'renamed', sessionIds: ['s1', 's2', 's1', '', 7] },
    { workspaceId: 'ws-local', path: 'C:\\local', title: 'local', sessionIds: ['local-session'] },
  ]
  const remoteRows = [
    { workspaceId: 'ws-remote', stub: 'C:\\stubs\\remote', title: 'fallback' },
    { workspaceId: 'ws-local', stub: 'C:\\local', title: 'should not be passed here' },
  ]
  const targets = helpers.workspaceVisibilityTargets(
    items,
    remoteRows.filter((row) => row.workspaceId === 'ws-remote'),
    ['ws-remote', 'ws-local', 'stale-id', 'bad id'],
  )
  assert.deepEqual(targets, [{
    workspaceId: 'ws-remote',
    sessionIds: ['s1', 's2'],
    title: 'renamed',
    path: 'C:\\stubs\\remote',
  }])
})

test('same-path replacement and stale hidden ids leave the new workspace visible', () => {
  const items = [{ workspaceId: 'new-id', path: 'C:\\stub', sessionIds: ['new-session'] }]
  const remoteRows = [{ workspaceId: 'new-id', stub: 'C:\\stub' }]
  assert.deepEqual(helpers.workspaceVisibilityTargets(items, remoteRows, ['old-id']), [])
  assert.deepEqual(helpers.workspaceVisibilityTargets(items, remoteRows, ['new-id']).map((row) => row.workspaceId), ['new-id'])
})

test('missing DSH or Remote Deck snapshots fail open', () => {
  const items = [{ workspaceId: 'ws', path: 'C:\\stub', sessionIds: ['s'] }]
  const remoteRows = [{ workspaceId: 'ws', stub: 'C:\\stub' }]
  assert.deepEqual(helpers.workspaceVisibilityTargets(undefined, remoteRows, ['ws']), [])
  assert.deepEqual(helpers.workspaceVisibilityTargets(items, [], ['ws']), [])
  assert.deepEqual(helpers.workspaceVisibilityTargets([], remoteRows, ['ws']), [])
  assert.equal(helpers.workspaceVisibilityRules([]), '')
})

test('visibility CSS hides official rows, flat sessions, overflow, and only empty group wrappers', () => {
  const css = helpers.workspaceVisibilityRules([
    { workspaceId: 'ws-1', sessionIds: ['s-1', 's-2'] },
    { workspaceId: 'ws-2', sessionIds: [] },
  ])
  assert.match(css, /\[data-row-key="workspace:ws-1"\],\[data-row-key="overflow:ws-1"\],\[data-row-key="session:s-1"\],\[data-row-key="session:s-2"\],\[data-row-key="workspace:ws-2"\],\[data-row-key="overflow:ws-2"\]\{display:none!important\}/)
  assert.ok(css.includes('div:has(> span > [data-row-key="workspace:ws-1"]):not(:has([data-row-key^="workspace:"]:not([data-row-key="workspace:ws-1"],[data-row-key="workspace:ws-2"]))){display:none!important}'))
  assert.ok(css.includes('div:has(> span > [data-row-key="workspace:ws-2"]):not(:has([data-row-key^="workspace:"]:not([data-row-key="workspace:ws-1"],[data-row-key="workspace:ws-2"]))){display:none!important}'))
})

test('visibility CSS escapes quotes, backslashes and control characters', () => {
  assert.equal(helpers.cssAttributeValue('a"\\c\n'), 'a\\"\\\\c\\a ')
  const css = helpers.workspaceVisibilityRules([
    { workspaceId: 'ws"]{color:red}', sessionIds: ['s"]{display:block}'] },
  ])
  assert.ok(css.includes('workspace:ws\\"]{color:red}'))
  assert.ok(css.includes('session:s\\"]{display:block}'))
  assert.equal(css.includes('workspace:ws"]{'), false)
  assert.equal(css.includes('session:s"]{'), false)
})

test('new visibility errors get specific Chinese messages', () => {
  const failure = (code) => helpers.friendlyError(Object.assign(new Error('x'), { code })).title
  assert.equal(failure('REMOTE_DECK_UNKNOWN_WORKSPACE'), '工作区已不存在')
  assert.equal(failure('REMOTE_DECK_HIDDEN_LIMIT'), '已隐藏的工作区过多')
  assert.equal(failure('REMOTE_DECK_BAD_WORKSPACE_ID'), '隐藏状态请求无效')
  assert.equal(failure('REMOTE_DECK_BAD_VISIBILITY'), '隐藏状态请求无效')
})
