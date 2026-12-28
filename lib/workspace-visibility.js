/**
 * Remote Deck's own workspace visibility set.
 *
 * This is deliberately separate from DSH's workspace registry: hiding a
 * workspace only stops Remote Deck from showing its sidebar entry. It never
 * edits workspace.json, .dsh-remote.json, sessions or remote files.
 */
import { join } from 'node:path'
import { fsError, readJsonFile, writeJsonFile } from './util.js'

export const WORKSPACE_VISIBILITY_FILE = 'workspace-visibility.json'
export const MAX_HIDDEN_WORKSPACES = 2000
export const MAX_WORKSPACE_ID_LENGTH = 200

/** DSH workspace ids are opaque identifiers, never user-facing labels. */
export function isValidWorkspaceId(value) {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= MAX_WORKSPACE_ID_LENGTH
    && !/[\x00-\x20\x7f]/.test(value)
}

/** Keep only well-formed, unique ids. A corrupt file fails open (everything visible). */
export function normalizeHiddenWorkspaceIds(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const candidate of value) {
    if (!isValidWorkspaceId(candidate) || seen.has(candidate)) continue
    seen.add(candidate)
    out.push(candidate)
    if (out.length >= MAX_HIDDEN_WORKSPACES) break
  }
  return out
}

export function createWorkspaceVisibility({ dataDir }) {
  if (typeof dataDir !== 'string' || dataDir.length === 0) {
    throw new TypeError('workspace visibility requires a data directory')
  }
  const file = join(dataDir, WORKSPACE_VISIBILITY_FILE)
  let hidden = normalizeHiddenWorkspaceIds(readJsonFile(file, {})?.hiddenWorkspaceIds)

  function set(workspaceId, shouldHide) {
    if (!isValidWorkspaceId(workspaceId)) {
      throw fsError('REMOTE_DECK_BAD_WORKSPACE_ID', 'Workspace id is invalid.')
    }
    if (hidden.includes(workspaceId) === shouldHide) return hidden.slice()
    if (shouldHide && hidden.length >= MAX_HIDDEN_WORKSPACES) {
      throw fsError('REMOTE_DECK_HIDDEN_LIMIT', 'Too many hidden workspaces.')
    }
    const value = shouldHide ? hidden.concat(workspaceId) : hidden.filter((id) => id !== workspaceId)
    // Persist before publishing the in-memory state, so a write failure
    // cannot leave the UI claiming a hidden workspace that was not saved.
    writeJsonFile(file, { version: 1, hiddenWorkspaceIds: value })
    hidden = value
    return hidden.slice()
  }

  return {
    file,
    list: () => hidden.slice(),
    set,
  }
}
