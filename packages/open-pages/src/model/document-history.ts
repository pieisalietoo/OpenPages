import { pruneOrphanAssets } from './assets'
import type { OpenPagesDocument } from './document'
import { createHistory } from './history'
import { type AssetPool, createSnapshot, restoreSnapshot } from './snapshot'

export type DocumentHistory = {
  /** Record the current state as one undo step (no-op when nothing changed). */
  commit(): void
  undo(): boolean
  redo(): boolean
  canUndo(): boolean
  canRedo(): boolean
  /** Forget everything and take the current state as the baseline. */
  reset(): void
  /** Point at another document object (host replaced the model). Implies reset. */
  rebind(doc: OpenPagesDocument): void
  /** Opaque token of the present state; equal tokens ⇔ equal documents. */
  present(): string
  /** Called after commit / undo / redo / reset; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void
}

/** One undo stack per document; snapshots keep asset payloads once, in a shared pool. */
export function createDocumentHistory(
  doc: OpenPagesDocument,
  options?: { limit?: number },
): DocumentHistory {
  let target = doc
  const pool: AssetPool = new Map()
  const stack = createHistory(options)
  const listeners = new Set<() => void>()
  let present = ''
  const notify = () => {
    for (const listener of listeners) listener()
  }
  /** Restores a snapshot the stack moved to; on failure moves the stack back and rethrows. */
  const move = (snapshot: string | null, back: () => void) => {
    if (snapshot === null) return false
    try {
      restoreSnapshot(target, snapshot, pool)
    } catch (error) {
      back()
      throw error
    }
    present = snapshot
    notify()
    return true
  }

  const history: DocumentHistory = {
    commit() {
      pruneOrphanAssets(target)
      present = createSnapshot(target, pool)
      stack.push(present)
      notify()
    },
    undo: () => move(stack.undo(), () => stack.redo()),
    redo: () => move(stack.redo(), () => stack.undo()),
    canUndo: () => stack.canUndo(),
    canRedo: () => stack.canRedo(),
    reset() {
      present = createSnapshot(target, pool)
      stack.reset(present)
      notify()
    },
    rebind(next) {
      target = next
      pool.clear()
      history.reset()
    },
    present: () => present,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  present = createSnapshot(target, pool)
  stack.reset(present)
  return history
}
