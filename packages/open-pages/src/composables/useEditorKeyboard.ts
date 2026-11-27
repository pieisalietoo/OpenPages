import { onBeforeUnmount, onMounted, type Ref } from 'vue'

const EDITABLE = 'input, textarea, select, [contenteditable="true"]'

export interface EditorKeyboardActions {
  /** Close open popovers / menus; true when something was closed. */
  closeMenus(): boolean
  hasSelection(): boolean
  clearSelection(): void
  /** Last Escape step: leave panel focus; true when it was on. */
  exitFocus(): boolean
  deleteSelection(): void
  /** Alt+key on a single selected image: pan / zoom its content; true when handled. */
  nudgeSelectedImage(dx: number, dy: number, dz?: number): boolean
  undo(): void
  redo(): void
}

/**
 * Editor shortcuts. A key event is handled only when it originates inside `root`
 * (read from `composedPath`, so it works across shadow DOM and with several editors on a page).
 * Escape still closes menus from inside a field; every other shortcut is skipped while typing
 * in an input, textarea, select or contenteditable.
 */
export function useEditorKeyboard(root: Ref<HTMLElement | null>, actions: EditorKeyboardActions) {
  function onKeydown(event: KeyboardEvent) {
    const el = root.value
    if (!el) return
    const path = event.composedPath()
    const rootAt = path.indexOf(el)
    if (rootAt < 0) return

    if (event.key === 'Escape') {
      if (actions.closeMenus()) {
        event.preventDefault()
        return
      }
      // Text edit / drag handlers call preventDefault first; don't also deselect.
      if (event.defaultPrevented) return
      if (actions.hasSelection()) {
        event.preventDefault()
        actions.clearSelection()
      } else if (actions.exitFocus()) {
        event.preventDefault()
      }
      return
    }

    const inField = path
      .slice(0, rootAt)
      .some((node) => node instanceof Element && node.matches(EDITABLE))
    if (inField) return

    if (event.key === 'Delete' && actions.hasSelection()) {
      event.preventDefault()
      actions.deleteSelection()
      return
    }

    if (event.altKey && handleImageNudge(event)) {
      event.preventDefault()
      return
    }

    if (!(event.ctrlKey || event.metaKey)) return
    const key = event.key.toLowerCase()
    if (key === 'z' && !event.shiftKey) {
      event.preventDefault()
      actions.undo()
    } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
      event.preventDefault()
      actions.redo()
    }
  }

  function handleImageNudge(event: KeyboardEvent): boolean {
    const step = event.shiftKey ? 20 : 4
    switch (event.key) {
      case 'ArrowLeft':
        return actions.nudgeSelectedImage(-step, 0)
      case 'ArrowRight':
        return actions.nudgeSelectedImage(step, 0)
      case 'ArrowUp':
        return actions.nudgeSelectedImage(0, -step)
      case 'ArrowDown':
        return actions.nudgeSelectedImage(0, step)
      case '=':
      case '+':
        return actions.nudgeSelectedImage(0, 0, 0.1)
      case '-':
      case '_':
        return actions.nudgeSelectedImage(0, 0, -0.1)
      default:
        return false
    }
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
