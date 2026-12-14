import assert from 'node:assert/strict'
import { dirname, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { createMemoryToolSource, installMemoryToolGating } = await import(pathToFileURL(`${root}/lib/memory/tools.js`).href)

const definition = { name: 'remote_memory', description: 'test', parameters: { type: 'object' }, output: { schema: {}, render: () => [] }, execute: async () => ({}) }

function fakeCtx({ withInclude }) {
  const handlers = new Map()
  const registered = []
  const included = []
  const cleanups = []
  const tools = {
    register(def, options) {
      registered.push({ def, options })
      return () => {
        const index = registered.findIndex((entry) => entry.def === def)
        if (index >= 0) registered.splice(index, 1)
      }
    },
  }
  if (withInclude) {
    tools.include = (source) => {
      included.push(source)
      return () => {
        const index = included.indexOf(source)
        if (index >= 0) included.splice(index, 1)
      }
    }
  }
  const ctx = {
    tools,
    on(event, handler) {
      const list = handlers.get(event) ?? []
      list.push(handler)
      handlers.set(event, list)
      return () => {
        const index = list.indexOf(handler)
        if (index >= 0) list.splice(index, 1)
      }
    },
    get(name) {
      return name === 'agents' ? { list: () => [] } : undefined
    },
    effect(fn) {
      const disposer = fn()
      if (typeof disposer === 'function') cleanups.push(disposer)
      return () => {}
    },
  }
  return {
    ctx,
    registered,
    included,
    emit(event, payload) {
      for (const handler of handlers.get(event) ?? []) handler(payload)
    },
    dispose() {
      for (const cleanup of cleanups.splice(0)) cleanup()
    },
  }
}

const remoteAgent = { id: 'remote-agent', remote: true }
const localAgent = { id: 'local-agent', remote: false }

function resolveRemote(agent) {
  return Promise.resolve(agent.remote === true ? { kind: 'workspace', connectionId: 'conn-1', remotePath: '/data/app' } : null)
}

test('source offers the tool unscoped and only to enabled Agent scopes', () => {
  const registry = createMemoryToolSource(definition)
  assert.equal(registry.source.get('remote_memory'), definition)
  assert.deepEqual(registry.source.getAll(), [definition])
  assert.equal(registry.source.get('other_tool', remoteAgent), undefined)
  assert.equal(registry.source.get('remote_memory', remoteAgent), undefined)
  assert.deepEqual(registry.source.getAll(remoteAgent), [])

  registry.enable(remoteAgent)
  assert.equal(registry.source.get('remote_memory', remoteAgent), definition)
  assert.deepEqual(registry.source.getAll(remoteAgent), [definition])
  assert.equal(registry.has(remoteAgent), true)

  registry.disable(remoteAgent)
  assert.equal(registry.has(remoteAgent), false)
})

test('legacy DSH keeps the per-step when condition', async () => {
  const fake = fakeCtx({ withInclude: false })
  let enabled = true
  const reapply = installMemoryToolGating({
    ctx: fake.ctx,
    definition,
    settings: {},
    resolveScope: resolveRemote,
    isActive: (scope) => scope !== null && scope !== undefined && enabled,
  })

  assert.equal(fake.registered.length, 1)
  assert.equal(fake.registered[0].def, definition)
  assert.equal(typeof fake.registered[0].options.when, 'function')
  assert.equal(fake.included.length, 0)

  assert.equal(await fake.registered[0].options.when({ agent: remoteAgent }), true)
  assert.equal(await fake.registered[0].options.when({ agent: localAgent }), false)
  enabled = false
  assert.equal(await fake.registered[0].options.when({ agent: remoteAgent }), false)
  assert.equal(typeof reapply, 'function')
  assert.doesNotThrow(() => reapply())
})

test('0.3.0-rc.1+ uses an included registry that follows agents and settings', async () => {
  const fake = fakeCtx({ withInclude: true })
  const enabled = new Set(['conn-1'])
  const reapply = installMemoryToolGating({
    ctx: fake.ctx,
    definition,
    settings: {},
    resolveScope: resolveRemote,
    isActive: (scope) => enabled.has(scope.connectionId),
  })

  assert.equal(fake.registered.length, 0, 'must not register globally when include exists')
  assert.equal(fake.included.length, 1)
  const source = fake.included[0]
  assert.equal(source.get('remote_memory'), definition)
  assert.equal(source.get('remote_memory', remoteAgent), undefined)

  fake.emit('agent/created', { agent: remoteAgent })
  fake.emit('agent/created', { agent: localAgent })
  await new Promise((resolveTick) => setImmediate(resolveTick))
  assert.deepEqual(source.getAll(remoteAgent), [definition])
  assert.equal(source.get('remote_memory', localAgent), undefined)

  enabled.delete('conn-1')
  reapply()
  assert.equal(source.get('remote_memory', remoteAgent), undefined)

  enabled.add('conn-1')
  reapply()
  assert.deepEqual(source.getAll(remoteAgent), [definition])

  fake.emit('agent/disposed', { agent: remoteAgent })
  assert.equal(source.get('remote_memory', remoteAgent), undefined)

  fake.dispose()
  assert.equal(fake.included.length, 0, 'the include is disposed with the plugin')
})

test('include rejects are surfaced without aborting plugin load', async () => {
  const fake = fakeCtx({ withInclude: true })
  fake.ctx.tools.include = () => {
    throw new Error('INVALID_TOOL_COMPOSITION')
  }
  let fallback = 0
  fake.ctx.tools.register = () => {
    fallback += 1
    return () => {}
  }
  const reapply = installMemoryToolGating({
    ctx: fake.ctx,
    definition,
    settings: {},
    resolveScope: resolveRemote,
    isActive: () => true,
  })
  assert.equal(fallback, 1, 'falls back to the guarded global registration')
  assert.equal(typeof reapply, 'function')
})
