/**
 * The single model-facing memory tool. On DSH 0.2.x it is registered once and
 * excluded from every step by `when`; DSH 0.3.0-rc.1 removed that option, so
 * there the tool is offered through a per-Agent registry included in
 * `ctx.tools` (the documented AgentToolRegistry replacement) and only while
 * both the master and machine switches are on inside a remote workspace.
 */
import { errorText } from '../util.js'
import { resolveMemoryScope, machineScope, pluginScope, scopesFor } from './scope.js'

const ACTIONS = ['search', 'remember', 'update', 'archive']

export function createMemoryTool({ ctx, routing, workingDirectory, settings, store }) {
  const scopeByAgent = new WeakMap()

  const scopeFor = async (agent, signal) => {
    if (scopeByAgent.has(agent)) return scopeByAgent.get(agent)
    const cwd = await workingDirectory.ensure(agent, signal)
    const scope = resolveMemoryScope(routing, cwd)
    if (scope !== null) scopeByAgent.set(agent, scope)
    return scope
  }

  const active = (scope) => scope !== null && settings.activeFor(scope.connectionId)

  const targetScope = (scope, name) => {
    if (name === 'machine') return machineScope(scope.connectionId)
    if (name === 'plugin') return pluginScope()
    return scope
  }

  const findNote = (scope, id) => {
    for (const candidate of scopesFor(scope)) {
      const note = store.load(candidate).find((entry) => entry.id === id)
      if (note) return { scope: candidate, note }
    }
    return null
  }

  const definition = {
    name: 'remote_memory',
    description:
      'Search or update Remote Deck memory for the current remote workstation/workspace: saved notes about the environment, commands, cautions and decisions. ' +
      'Use it when the user asks you to remember something, when a stable command or constraint is confirmed, or when earlier notes may answer a question. ' +
      'Default scope is the current workspace; writing to the machine or plugin scope requires an explicit scope. Only available when Remote Memory is enabled for this machine.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ACTIONS, description: 'search: find notes; remember: add a note; update: edit an existing note; archive: retire a note.' },
        query: { type: 'string', description: 'Search words for action=search.' },
        text: { type: 'string', description: 'Note content, at most 500 characters. Prefer one executable fact per note.' },
        scope: { type: 'string', enum: ['workspace', 'machine', 'plugin'], description: 'Where a new note belongs. Defaults to the current workspace; machine/plugin must be explicit.' },
        kind: { type: 'string', enum: ['fact', 'preference', 'command', 'caution', 'decision'], description: 'Note type; defaults to fact.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Optional short tags.' },
        pinned: { type: 'boolean', description: 'Pin the note so it is injected before unpinned notes.' },
        id: { type: 'string', description: 'Existing note id for action=update or action=archive.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          action: { type: 'string' },
        },
        required: ['text', 'action'],
        additionalProperties: false,
      },
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    async execute(args, exec) {
      try {
        const scope = await scopeFor(exec.agent, exec.signal)
        if (!active(scope)) {
          return { text: 'Remote Memory is disabled for this remote machine. Enable it in Remote Deck → Memory first.', action: 'disabled' }
        }
        if (args.action === 'search') {
          const query = String(args.query || '')
          const scopes = scopesFor(scope)
          const seen = new Set()
          const rows = []
          for (const candidate of scopes) {
            for (const note of store.search(candidate, query)) {
              if (seen.has(note.id)) continue
              seen.add(note.id)
              rows.push({ note, scope: candidate })
              if (rows.length >= 8) break
            }
            if (rows.length >= 8) break
          }
          if (rows.length === 0) return { text: 'No matching notes.', action: 'search' }
          return {
            text: rows.map(({ note, scope: where }) => `[${note.kind}${note.pinned ? ' · pinned' : ''}] ${note.text} (${where.kind} · ${note.id})`).join('\n'),
            action: 'search',
          }
        }
        if (args.action === 'remember') {
          const where = targetScope(scope, args.scope)
          const note = store.upsert(where, {
            text: args.text,
            kind: args.kind,
            tags: args.tags,
            pinned: args.pinned,
            source: 'model',
            sessionId: exec.agent?.session?.id || '',
          })
          return { text: `Saved ${note.kind} note in ${where.kind} scope: ${note.text}`, action: 'remember' }
        }
        if (args.action === 'update') {
          const found = findNote(scope, String(args.id || ''))
          if (!found) return { text: 'Note not found in this session scope.', action: 'update' }
          const note = store.upsert(found.scope, {
            ...found.note,
            text: args.text ?? found.note.text,
            kind: args.kind ?? found.note.kind,
            tags: args.tags ?? found.note.tags,
            pinned: args.pinned ?? found.note.pinned,
            source: 'model',
            sessionId: exec.agent?.session?.id || '',
          })
          return { text: `Updated note: ${note.text}`, action: 'update' }
        }
        if (args.action === 'archive') {
          const found = findNote(scope, String(args.id || ''))
          if (!found) return { text: 'Note not found in this session scope.', action: 'archive' }
          store.archive(found.scope, found.note.id)
          return { text: `Archived note: ${found.note.text}`, action: 'archive' }
        }
        return { text: 'Unknown action.', action: 'unknown' }
      } catch (error) {
        return { text: `Error: ${errorText(error)}`, action: String(args.action || '') }
      }
    },
  }

  const reapply = installMemoryToolGating({
    ctx,
    definition,
    settings,
    resolveScope: scopeFor,
    isActive: active,
  })
  return { definition, reapply }
}

/**
 * A registry entry source that offers `definition` only to Agents in its
 * visibility set. `ctx.tools.include()` takes exactly `get`/`getAll`, which is
 * the shape a shared `AgentToolRegistry` uses; keeping our own set avoids a
 * dependency on an internal package and a second copy of its class.
 * @param {object} definition the memory tool definition
 * @returns {{ source: object, enable: Function, disable: Function, has: Function }}
 */
export function createMemoryToolSource(definition) {
  const visible = new WeakSet()
  return {
    source: {
      get(name, scope) {
        if (name !== definition.name) return undefined
        if (scope === undefined) return definition
        return visible.has(scope) ? definition : undefined
      },
      getAll(scope) {
        if (scope === undefined) return [definition]
        return visible.has(scope) ? [definition] : []
      },
    },
    enable(scope) {
      visible.add(scope)
    },
    disable(scope) {
      visible.delete(scope)
    },
    has(scope) {
      return visible.has(scope)
    },
  }
}

/**
 * Register the memory tool on whichever API this DSH release provides.
 * Legacy releases keep the per-step `when` condition; releases without it get
 * an included per-Agent registry whose visibility follows agent lifecycle and
 * memory settings changes.
 * @param {object} options
 * @param {object} options.ctx plugin context
 * @param {object} options.definition the memory tool definition
 * @param {object} options.settings memory settings
 * @param {(agent: object, signal?: AbortSignal) => Promise<object|null>} options.resolveScope remote scope for an Agent
 * @param {(scope: object) => boolean} options.isActive whether memory is enabled for a scope
 * @returns {() => void} re-evaluate visibility for every tracked Agent
 */
export function installMemoryToolGating({ ctx, definition, settings, resolveScope, isActive }) {
  const debug = (...args) => {
    if (process.env.DSH_REMOTE_DECK_DEBUG === '1') console.error('[remote-deck]', ...args)
  }
  const tools = ctx.tools
  if (tools === undefined || typeof tools.register !== 'function') return () => {}

  if (typeof tools.include !== 'function') {
    // DSH 0.2.x: the documented per-step condition. Deliberately unchanged.
    debug('memory tool gating: legacy when')
    try {
      tools.register(definition, {
        when: async ({ agent, signal }) => {
          try {
            const scope = await resolveScope(agent, signal)
            const enabled = isActive(scope)
            debug('memory tool when', JSON.stringify({ scope, enabled }))
            return enabled
          } catch (error) {
            debug('memory tool when failed', errorText(error))
            return false
          }
        },
      })
    } catch (error) {
      // Another plugin may already own this tool name. Keep the rest of Remote
      // Deck working instead of aborting the whole plugin load.
      debug('memory tool registration failed', errorText(error))
    }
    return () => {}
  }

  // DSH 0.3.0-rc.1+: `register(tool)` no longer accepts `{ when }`; offer the
  // tool through an included registry, like an AgentToolRegistry.
  const registry = createMemoryToolSource(definition)
  const tracked = new Map()
  const refresh = (agent) => {
    const connectionId = tracked.get(agent)
    if (connectionId !== undefined && isActive({ connectionId })) registry.enable(agent)
    else registry.disable(agent)
  }
  const forget = (agent) => {
    tracked.delete(agent)
    registry.disable(agent)
  }
  const resolveAndRefresh = async (agent, signal) => {
    try {
      const scope = await resolveScope(agent, signal)
      if (scope === null || scope === undefined) {
        forget(agent)
        debug('memory tool visibility', JSON.stringify({ agent: agent?.id, connectionId: null, visible: false }))
        return
      }
      tracked.set(agent, scope.connectionId)
      refresh(agent)
      debug('memory tool visibility', JSON.stringify({ agent: agent?.id, connectionId: scope.connectionId, visible: registry.has(agent) }))
    } catch (error) {
      debug('memory tool visibility failed', errorText(error))
    }
  }

  let disposeInclude
  try {
    disposeInclude = tools.include(registry.source)
    debug('memory tool gating: included per-Agent registry')
  } catch (error) {
    // Degrade to the old global registration with its execute-time guard rather
    // than losing the tool entirely.
    debug('memory tool include failed', errorText(error))
    try {
      tools.register(definition)
    } catch (registerError) {
      debug('memory tool fallback registration failed', errorText(registerError))
    }
    return () => {}
  }

  const stopCreated = ctx.on('agent/created', ({ agent, signal }) => {
    void resolveAndRefresh(agent, signal)
  })
  const stopDisposed = ctx.on('agent/disposed', ({ agent }) => {
    forget(agent)
  })
  // Sessions resumed before this plugin loaded already own an Agent.
  const agents = ctx.get('agents')
  if (agents !== undefined && typeof agents.list === 'function') {
    for (const agent of agents.list()) void resolveAndRefresh(agent, undefined)
  }
  ctx.effect(() => () => {
    stopCreated()
    stopDisposed()
    tracked.clear()
    try {
      disposeInclude()
    } catch {
      /* already disposed with the plugin */
    }
  }, 'remote-deck: memory tool visibility')

  return () => {
    for (const agent of tracked.keys()) refresh(agent)
  }
}
