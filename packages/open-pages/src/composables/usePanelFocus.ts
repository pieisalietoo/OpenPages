import { computed, onScopeDispose, type Ref, ref, watch } from 'vue'
import type { Page } from '../model/document'
import { canvasTransformForPanelFocus, clientToPageDelta } from '../model/panel-focus'

/**
 * Panel focus (Spec R5): the canvas is scaled and moved to frame one panel. Focus ends with its
 * context: another page, or the panel gone (API delete, undo, new document).
 */
export function usePanelFocus(options: {
  page: () => Page
  pageIndex: Ref<number>
  /** Canvas element; its size frames the panel. */
  pageEl: Ref<HTMLElement | null>
  onEnter: (panelId: string) => void
  onExit: (panelId: string) => void
}) {
  const focusPanelId = ref<string | null>(null)
  /** Canvas size and the page origin inside the stage (layout px), measured while focused. */
  const viewport = ref({ width: 800, height: 600, pageX: 0, pageY: 0 })
  let observer: ResizeObserver | null = null

  const panelOf = (id: string | null) =>
    options.page().sections.find((s) => s.id === id && s.type === 'panel')

  const transform = computed(() => {
    const panel = panelOf(focusPanelId.value)
    if (!panel) return null
    const { pageX, pageY } = viewport.value
    const box = { x: panel.x + pageX, y: panel.y + pageY, width: panel.width, height: panel.height }
    return canvasTransformForPanelFocus(options.page(), box, viewport.value)
  })

  const canvasScale = computed(() => transform.value?.scale ?? 1)

  const focusCanvasStyle = computed(() => {
    const t = transform.value
    return t ? { transform: t.transform, transformOrigin: t.transformOrigin } : {}
  })

  function measure() {
    const canvas = options.pageEl.value
    const rect = canvas?.getBoundingClientRect()
    if (!canvas || !rect || rect.width <= 0 || rect.height <= 0) return
    const stage = canvas.querySelector('.op-editor-canvas-stage')?.getBoundingClientRect()
    const pageRect = canvas.querySelector('[data-op-page]')?.getBoundingClientRect()
    const scale = canvasScale.value
    viewport.value = {
      width: rect.width,
      height: rect.height,
      pageX: stage && pageRect ? clientToPageDelta(pageRect.left - stage.left, scale) : 0,
      pageY: stage && pageRect ? clientToPageDelta(pageRect.top - stage.top, scale) : 0,
    }
  }

  function enterPanelFocus(panelId: string) {
    if (!panelOf(panelId) || focusPanelId.value === panelId) return
    exitPanelFocus()
    measure()
    const canvas = options.pageEl.value
    if (!observer && canvas && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure)
      observer.observe(canvas)
    }
    focusPanelId.value = panelId
    options.onEnter(panelId)
  }

  function exitPanelFocus() {
    const panelId = focusPanelId.value
    if (!panelId) return
    focusPanelId.value = null
    observer?.disconnect()
    observer = null
    options.onExit(panelId)
  }

  watch(options.pageIndex, exitPanelFocus)
  watch(
    () => Boolean(panelOf(focusPanelId.value)),
    (present) => {
      if (!present) exitPanelFocus()
    },
  )
  onScopeDispose(() => observer?.disconnect())

  return { focusPanelId, canvasScale, focusCanvasStyle, enterPanelFocus, exitPanelFocus }
}
