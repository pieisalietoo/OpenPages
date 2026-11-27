import { onBeforeUnmount, watch } from 'vue'
import type { OpenPagesDocument } from '../model/document'
import { createDocumentHistory, type DocumentHistory } from '../model/document-history'

export type HistoryState = { canUndo: boolean; canRedo: boolean }

/**
 * Editor side of the shared `DocumentHistory`: uses the host's stack or creates one,
 * rebinds when the model object is replaced, and reports stack changes.
 */
export function useHistory(options: {
  model: () => OpenPagesDocument
  history?: DocumentHistory
  /** After undo / redo restored the model in place. */
  onRestore: () => void
  onRestoreError: (error: unknown) => void
  onChange: (state: HistoryState) => void
}) {
  const history = options.history ?? createDocumentHistory(options.model(), { limit: 100 })
  watch(options.model, (doc) => history.rebind(doc), { flush: 'sync' })
  const off = history.subscribe(() =>
    options.onChange({ canUndo: history.canUndo(), canRedo: history.canRedo() }),
  )
  onBeforeUnmount(off)

  const step = (move: () => boolean) => {
    try {
      if (move()) options.onRestore()
    } catch (error) {
      options.onRestoreError(error)
    }
  }
  return {
    history,
    undo: () => step(() => history.undo()),
    redo: () => step(() => history.redo()),
  }
}
