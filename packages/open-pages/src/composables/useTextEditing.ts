import { type ComputedRef, computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { absoluteRect } from '../model/containment'
import type { Page } from '../model/document'
import { applyCatalogFontSelection, matchCatalogFont, type OpenPagesFont } from '../model/fonts'
import { canSelectWhileFocused, clientToPageDelta } from '../model/panel-focus'
import { sanitizePanelHtml, sanitizeTextHtml } from '../model/sanitize-html'
import { bumpTextSectionFonts, deleteSection, isTextLike, type Section } from '../model/section'
import {
  deletePlainRange,
  insertPlainText,
  plainTextLength,
  plainTextOf,
  setDomSelectionFromPlainOffsets,
  wordRangeAtOffset,
} from '../model/text-edit/plain-offset'
import {
  applyInlineStyleToPlainRange,
  bumpFontSizeInPlainRange,
  wrapPlainRangeWithCommand,
} from '../model/text-edit/plain-style'
import {
  applyInlineStyleToElement,
  applyInlineStyleToRange,
  bumpFontSizesInSelection,
  getEditableSelectionRange,
} from '../model/text-inline'
import {
  type CaretAffinity,
  caretLeftInLineEl,
  caretRectForOffset,
  hitTestClientPoint,
  type LaidOutLine,
  lineIndexForOffset,
  lineRangeAtOffset,
  type MeasureFn,
  moveCaretVertically,
  selectionRects,
  snapCaretAfterEdit,
} from '../model/text-layout'

/** Renderer props read by text editing. */
export type TextEditProps = {
  readonly?: boolean
  canvasScale: number
  focusPanelId: string | null
  fonts: OpenPagesFont[]
}

/** Renderer events emitted by text editing. */
export type TextEditEmit = {
  (event: 'change', payload?: { transient?: boolean }): void
  (event: 'clearSelection'): void
  (event: 'editingChange', editing: boolean): void
}

/**
 * In-place text editing in the renderer: the contenteditable overlay, caret and selection
 * painted over the laid-out lines, pointer / keyboard / clipboard handling, and the text chrome
 * (inline styles, size, line height, color, font, commands).
 */
export function useTextEditing(ctx: {
  props: TextEditProps
  emit: TextEditEmit
  page: ComputedRef<Page>
  lineLayouts: ComputedRef<Map<string, { lines: LaidOutLine[]; fontSize: number }>>
  textMeasurer: MeasureFn
  selectedIds: ComputedRef<string[]>
}) {
  const { props, emit, page, lineLayouts, textMeasurer, selectedIds } = ctx

  const editingSectionId = ref<string | null>(null)
  /** While editing: live layout WYSIWYG vs raw HTML textarea. */
  const textEditMode = ref<'wysiwyg' | 'source'>('wysiwyg')
  /** Root inside the shadow tree — queries must not use document (host CSS isolation). */
  const rendererRoot = ref<HTMLElement | null>(null)

  function queryOp<T extends Element = Element>(selector: string): T | null {
    return (rendererRoot.value?.querySelector(selector) ?? null) as T | null
  }
  /** Plain-text caret offset (textContent order) while in WYSIWYG mode. */
  const editCaretOffset = ref(0)
  const editAnchorOffset = ref(0)
  /** Soft-wrap boundary: upstream = EOL of earlier line; downstream = SOL of later. */
  const editCaretAffinity = ref<CaretAffinity>('downstream')
  /** True while an IME composition session is active (skip keydown intercept). */
  const imeComposing = ref(false)
  /** Plain range captured on Ctrl/Cmd+V before CE/input can collapse the selection. */
  const pendingPasteRange = ref<{ start: number; end: number } | null>(null)
  /**
   * When true, ignore CE→model offset sync from selectionchange.
   * Layout-driven caret must not be overwritten by the flat contenteditable selection.
   */
  const suppressSelectionSync = ref(false)
  /** Pointer-drag text selection in live WYSIWYG (hit-tested against line boxes). */
  const pointerSelecting = ref(false)
  /** Multi-click tracker — native click/dblclick often never fire after preventDefault on pointerdown. */
  const textClickGesture = ref<{
    t: number
    originX: number
    originY: number
    count: number
  } | null>(null)
  const savedEditRange = ref<Range | null>(null)
  const chromeDraftFontSize = ref<number | null>(null)
  const chromeDraftLineHeight = ref<number | null>(null)
  const chromeDraftFontId = ref<string | null>(null)

  /** Max gap between consecutive presses in one gesture (browser-like). */
  const MULTI_CLICK_MS = 600
  /** Drift allowed from the first press of the gesture. */
  const MULTI_CLICK_PX = 28

  function textMultiClickCount(clientX: number, clientY: number): number {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const prev = textClickGesture.value
    const near =
      prev != null &&
      now - prev.t <= MULTI_CLICK_MS &&
      Math.hypot(clientX - prev.originX, clientY - prev.originY) <= MULTI_CLICK_PX
    const count = near ? prev.count + 1 : 1
    textClickGesture.value = {
      t: now,
      originX: near ? prev.originX : clientX,
      originY: near ? prev.originY : clientY,
      count,
    }
    return count
  }

  function placeCaretAt(
    offset: number,
    opts?: { drag?: boolean; pointerId?: number; affinity?: CaretAffinity },
  ) {
    editCaretOffset.value = offset
    editAnchorOffset.value = offset
    editCaretAffinity.value = opts?.affinity ?? 'downstream'
    clearChromeDrafts()
    pointerSelecting.value = Boolean(opts?.drag)
    const el = getEditEl()
    el?.focus()
    if (opts?.drag && opts.pointerId != null) {
      try {
        el?.setPointerCapture?.(opts.pointerId)
      } catch {
        // ignore
      }
    }
    placeCeSelection()
  }

  function selectWordAt(section: Section, offset: number) {
    if (!isTextLike(section)) return
    const word = wordRangeAtOffset(plainTextOf(section.content), offset)
    const layout = lineLayouts.value.get(section.id)
    const line = lineRangeAtOffset(layout?.lines ?? [], offset, editCaretAffinity.value)
    // Model plain has no separators between blocks (`twoClosing`); clamp to the line.
    const start = Math.max(word.start, line.start)
    const end = Math.min(word.end, line.end)
    editAnchorOffset.value = start
    editCaretOffset.value = end
    editCaretAffinity.value = end === line.end && end > line.start ? 'upstream' : 'downstream'
    pointerSelecting.value = false
    getEditEl()?.focus()
    placeCeSelection()
  }

  function selectLineAt(section: Section, offset: number) {
    if (!isTextLike(section)) return
    const layout = lineLayouts.value.get(section.id)
    const range = lineRangeAtOffset(layout?.lines ?? [], offset, editCaretAffinity.value)
    editAnchorOffset.value = range.start
    editCaretOffset.value = range.end
    editCaretAffinity.value = 'upstream'
    pointerSelecting.value = false
    getEditEl()?.focus()
    placeCeSelection()
  }

  function onDocumentSelectionChange() {
    const el = getEditEl()
    if (!el) return
    // While the chrome fields have focus, ignore selection churn from apply/reselect.
    if (chromeFormHasFocus()) return

    const sel = el.ownerDocument.getSelection()
    // Do not mirror the flat CE caret into layout offsets — CE geometry ≠ line boxes.
    // Model offsets are owned by pointer hit-test + keyboard handlers.

    const range = getEditableSelectionRange(el)
    const marked = el.querySelector('[data-op-chrome-sel]')

    if (range) {
      const stillOnMark =
        marked != null &&
        (marked === range.commonAncestorContainer || marked.contains(range.commonAncestorContainer))
      if (!stillOnMark) clearChromeSelectionMarks(el)
      savedEditRange.value = range.cloneRange()
      return
    }

    if (!sel || sel.rangeCount === 0) return
    const caret = sel.getRangeAt(0)
    if (!el.contains(caret.commonAncestorContainer)) return
    // Click / caret inside the editor discards the chrome stand-in.
    clearChromeSelectionMarks(el)
    savedEditRange.value = null
  }

  function placeCeSelection(_anchor = editAnchorOffset.value, focus = editCaretOffset.value) {
    const el = getEditEl()
    if (!el) return
    // Keep the native CE selection collapsed so the browser does not paint a
    // flat-geometry highlight on top of the layout selection overlay.
    suppressSelectionSync.value = true
    setDomSelectionFromPlainOffsets(el, focus, focus)
    void nextTick(() => {
      suppressSelectionSync.value = false
    })
  }

  function wysiwygHit(
    section: Section,
    clientX: number,
    clientY: number,
  ): { offset: number; affinity: CaretAffinity } | null {
    if (!isTextLike(section)) return null
    const sectionEl = queryOp<HTMLElement>(`[data-op-section="${section.id}"]`)
    if (!sectionEl) return null
    const lineEls = Array.from(sectionEl.querySelectorAll('[data-op-line]')) as HTMLElement[]
    if (!lineEls.length) return null
    const layout = lineLayouts.value.get(section.id)
    const fontSize = layout?.fontSize ?? section.fontSize
    const style = {
      fontFamily: section.fontFamily,
      fontSize,
      fontBold: section.fontBold,
      fontItalic: section.fontItalic,
    }
    // CSS boxes pick the line (columns / paint drift); layout lines supply model offsets.
    return hitTestClientPoint(
      lineEls,
      clientX,
      clientY,
      { measure: textMeasurer, style, scale: props.canvasScale },
      layout?.lines,
    )
  }

  function onWysiwygPointerDown(section: Section, event: PointerEvent) {
    if (textEditMode.value !== 'wysiwyg' || event.button !== 0) return
    if (!isTextLike(section)) return
    // Prevent the flat CE from placing its own caret (wrong geometry vs line boxes).
    event.preventDefault()
    const hit = wysiwygHit(section, event.clientX, event.clientY)
    if (hit == null) return
    const { offset, affinity } = hit

    // Own counter only — browser event.detail is unreliable after preventDefault.
    const clickCount = textMultiClickCount(event.clientX, event.clientY)

    // Cycle like the browser: 1 caret → 2 word → 3 line → 4 caret (gesture ends).
    if (clickCount >= 4) {
      placeCaretAt(offset, { affinity })
      textClickGesture.value = null
      return
    }
    if (clickCount === 3) {
      editCaretAffinity.value = affinity
      selectLineAt(section, offset)
      return
    }
    if (clickCount === 2) {
      editCaretAffinity.value = affinity
      selectWordAt(section, offset)
      return
    }

    // count === 1
    if (event.shiftKey) {
      editCaretOffset.value = offset
      editCaretAffinity.value = affinity
      pointerSelecting.value = false
      getEditEl()?.focus()
      placeCeSelection()
      return
    }
    placeCaretAt(offset, { drag: true, pointerId: event.pointerId, affinity })
  }

  function onWysiwygPointerMove(section: Section, event: PointerEvent) {
    if (!pointerSelecting.value || textEditMode.value !== 'wysiwyg') return
    if ((event.buttons & 1) === 0) return
    const hit = wysiwygHit(section, event.clientX, event.clientY)
    if (hit == null) return
    editCaretOffset.value = hit.offset
    editCaretAffinity.value = hit.affinity
    placeCeSelection()
  }

  function onWysiwygPointerUp(event: PointerEvent) {
    if (!pointerSelecting.value) return
    pointerSelecting.value = false
    const el = getEditEl()
    try {
      el?.releasePointerCapture?.(event.pointerId)
    } catch {
      // ignore
    }
    placeCeSelection()
  }

  function syncCeFromModel() {
    const el = getEditEl()
    const section = textChromeSection.value
    if (!el || !section) return
    suppressSelectionSync.value = true
    const content = section.content
    if (/[<>]/.test(content)) el.innerHTML = content
    else el.textContent = content
    // Collapsed caret only — layout overlay owns the visible selection.
    setDomSelectionFromPlainOffsets(el, editCaretOffset.value, editCaretOffset.value)
    void nextTick(() => {
      suppressSelectionSync.value = false
    })
  }

  function wysiwygPlainRange(): { start: number; end: number } | null {
    const start = Math.min(editAnchorOffset.value, editCaretOffset.value)
    const end = Math.max(editAnchorOffset.value, editCaretOffset.value)
    if (end <= start) return null
    return { start, end }
  }

  function applyModelInlineStyle(style: {
    fontFamily?: string
    fontSize?: number
    lineHeight?: number
    color?: string
  }): boolean {
    const section = textChromeSection.value
    const range = wysiwygPlainRange()
    if (!section || !range) return false
    section.content = applyInlineStyleToPlainRange(section.content, range.start, range.end, style)
    emit('change', { transient: true })
    void nextTick(() => syncCeFromModel())
    return true
  }

  function clearChromeDrafts() {
    chromeDraftFontSize.value = null
    chromeDraftLineHeight.value = null
    chromeDraftFontId.value = null
  }

  function clearChromeSelectionMarks(root?: HTMLElement | null) {
    const el = root ?? getEditEl()
    if (!el) return
    for (const node of Array.from(el.querySelectorAll('[data-op-chrome-sel]'))) {
      node.removeAttribute('data-op-chrome-sel')
    }
    // Do not clear chrome drafts here — selectionchange after syncCeFromModel would
    // snap the size/family controls back to section defaults while a model selection
    // is still active.
  }

  function getEditEl(): HTMLElement | null {
    if (!editingSectionId.value || textEditMode.value !== 'wysiwyg') return null
    return queryOp<HTMLElement>(`[data-op-section="${editingSectionId.value}"] [data-op-text-edit]`)
  }

  function getSourceEl(): HTMLTextAreaElement | null {
    if (!editingSectionId.value || textEditMode.value !== 'source') return null
    return queryOp<HTMLTextAreaElement>(
      `[data-op-section="${editingSectionId.value}"] [data-op-text-source]`,
    )
  }

  onBeforeUnmount(() => {
    document.removeEventListener('selectionchange', onDocumentSelectionChange)
  })

  const textChromeSection = computed(() => {
    if (!editingSectionId.value) return null
    const section = page.value.sections.find((entry) => entry.id === editingSectionId.value)
    if (!section || !isTextLike(section)) return null
    return section
  })

  function textChromeStyle() {
    const section = textChromeSection.value
    if (!section) return {}
    const rect = absoluteRect(page.value, section)
    return {
      left: `${rect.x}px`,
      top: `${rect.y}px`,
      width: `${Math.max(rect.width, 260)}px`,
      transform: 'translateY(calc(-100% - 8px))',
    }
  }

  function isEditing(section: Section): boolean {
    return editingSectionId.value === section.id
  }

  async function beginTextEdit(section: Section) {
    if (props.readonly || section.locked || !isTextLike(section)) return
    if (!canSelectWhileFocused(page.value, props.focusPanelId, section.id)) return
    if (isEditing(section)) return
    editingSectionId.value = section.id
    const forceSource = section.type === 'text' && section.htmlMode
    textEditMode.value = forceSource ? 'source' : 'wysiwyg'
    const content = forceSource
      ? sanitizePanelHtml(section.content)
      : sanitizeTextHtml(section.content)
    section.content = content
    editCaretOffset.value = plainTextLength(content)
    editAnchorOffset.value = editCaretOffset.value
    emit('editingChange', true)
    document.addEventListener('selectionchange', onDocumentSelectionChange)
    await nextTick()
    if (textEditMode.value === 'source') {
      const ta = getSourceEl()
      if (ta) {
        ta.value = section.content
        ta.focus()
      }
    } else {
      syncCeFromModel()
      getEditEl()?.focus()
    }
  }

  function endTextEdit() {
    document.removeEventListener('selectionchange', onDocumentSelectionChange)
    if (textEditMode.value === 'source') commitSourceSanitize()
    else syncEditContent()
    editingSectionId.value = null
    textEditMode.value = 'wysiwyg'
    editCaretOffset.value = 0
    editAnchorOffset.value = 0
    savedEditRange.value = null
    clearChromeDrafts()
    emit('editingChange', false)
  }

  function onCompositionStart() {
    imeComposing.value = true
  }

  function onCompositionEnd() {
    imeComposing.value = false
    syncEditContent()
    const section = textChromeSection.value
    if (section) {
      const len = plainTextLength(section.content)
      editCaretOffset.value = len
      editAnchorOffset.value = len
    }
  }

  function onTextEditInput() {
    // Bridge for paste / IME / chrome execCommand — keep model + caret in sync.
    if (imeComposing.value) return
    syncEditContent()
    const section = textChromeSection.value
    if (section) {
      const len = plainTextLength(section.content)
      editCaretOffset.value = Math.min(editCaretOffset.value, len)
      // Keep the model selection: collapsing here makes Ctrl+V paste insert without
      // replacing (CE selection is always collapsed; only the overlay holds the range).
      editAnchorOffset.value = Math.min(editAnchorOffset.value, len)
    }
  }

  function onSourceInput() {
    // Persist raw markup only — never sanitize/rewrite while typing (that jumps the caret).
    syncEditContent()
  }

  async function toggleTextEditMode() {
    const section = textChromeSection.value
    if (section?.type === 'text' && section.htmlMode) return
    if (textEditMode.value === 'source') commitSourceSanitize()
    else syncEditContent()
    textEditMode.value = textEditMode.value === 'wysiwyg' ? 'source' : 'wysiwyg'
    await nextTick()
    if (textEditMode.value === 'source') {
      const ta = getSourceEl()
      if (ta) {
        ta.value = textChromeSection.value?.content ?? ''
        ta.focus()
      }
    } else {
      const current = textChromeSection.value
      if (current) {
        editCaretOffset.value = plainTextLength(current.content)
        editAnchorOffset.value = editCaretOffset.value
      }
      syncCeFromModel()
      getEditEl()?.focus()
    }
  }

  async function toggleHtmlMode() {
    const section = textChromeSection.value
    if (!section || section.type !== 'text') return
    const enabling = !section.htmlMode
    if (enabling) {
      if (textEditMode.value === 'wysiwyg') syncEditContent()
      section.content = sanitizePanelHtml(section.content)
      textEditMode.value = 'source'
      section.htmlMode = true
    } else {
      if (textEditMode.value === 'source') {
        const ta = getSourceEl()
        if (ta) section.content = ta.value
      }
      section.htmlMode = false
      section.content = sanitizeTextHtml(section.content)
      textEditMode.value = 'source'
    }
    emit('change')
    await nextTick()
    const ta = getSourceEl()
    if (ta) {
      ta.value = section.content
      ta.focus()
    }
  }

  function applyWysiwygContent(
    html: string,
    caret: number,
    _affinity: CaretAffinity = 'downstream',
  ) {
    const section = textChromeSection.value
    if (!section) return
    section.content = html
    const len = plainTextLength(html)
    const lines = lineLayouts.value.get(section.id)?.lines ?? []
    const snapped = snapCaretAfterEdit(lines, Math.min(Math.max(0, caret), len))
    editCaretOffset.value = snapped.offset
    editAnchorOffset.value = snapped.offset
    editCaretAffinity.value = snapped.affinity
    emit('change', { transient: true })
    void nextTick(() => syncCeFromModel())
  }

  function onWysiwygCopy(event: ClipboardEvent) {
    if (textEditMode.value !== 'wysiwyg') return
    const section = textChromeSection.value
    const range = wysiwygPlainRange()
    if (!section || !range) return
    event.preventDefault()
    const text = plainTextOf(section.content).slice(range.start, range.end)
    event.clipboardData?.setData('text/plain', text)
  }

  function onWysiwygCut(event: ClipboardEvent) {
    if (textEditMode.value !== 'wysiwyg') return
    const section = textChromeSection.value
    const range = wysiwygPlainRange()
    if (!section || !range) return
    event.preventDefault()
    const text = plainTextOf(section.content).slice(range.start, range.end)
    event.clipboardData?.setData('text/plain', text)
    applyWysiwygContent(deletePlainRange(section.content, range.start, range.end), range.start)
  }

  function onWysiwygPaste(event: ClipboardEvent) {
    if (textEditMode.value !== 'wysiwyg') return
    const section = textChromeSection.value
    if (!section) return
    event.preventDefault()
    const text = event.clipboardData?.getData('text/plain') ?? ''
    if (!text) {
      pendingPasteRange.value = null
      return
    }
    const saved = pendingPasteRange.value
    pendingPasteRange.value = null
    const start = saved ? saved.start : Math.min(editAnchorOffset.value, editCaretOffset.value)
    const end = saved ? saved.end : Math.max(editAnchorOffset.value, editCaretOffset.value)
    let html = section.content
    if (end > start) html = deletePlainRange(html, start, end)
    html = insertPlainText(html, start, text)
    applyWysiwygContent(html, start + text.length)
  }

  function onWysiwygKeydown(event: KeyboardEvent) {
    if (textEditMode.value !== 'wysiwyg') return
    if (imeComposing.value) return

    const section = textChromeSection.value
    if (!section) return

    if (event.key === 'Escape') {
      event.preventDefault()
      endTextEdit()
      return
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault()
      editAnchorOffset.value = 0
      editCaretOffset.value = plainTextLength(section.content)
      placeCeSelection()
      return
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') {
      // Remember the overlay selection before CE/input can collapse it.
      pendingPasteRange.value = {
        start: Math.min(editAnchorOffset.value, editCaretOffset.value),
        end: Math.max(editAnchorOffset.value, editCaretOffset.value),
      }
      return
    }

    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      const layout = lineLayouts.value.get(section.id)
      const lines = layout?.lines ?? []
      const len = plainTextLength(section.content)
      let next = editCaretOffset.value
      let affinity: CaretAffinity = 'downstream'
      if (event.ctrlKey || event.metaKey) {
        next = event.key === 'Home' ? 0 : len
        affinity = event.key === 'Home' ? 'downstream' : 'upstream'
      } else if (lines.length) {
        const idx = lineIndexForOffset(lines, next, editCaretAffinity.value)
        const line = lines[idx]
        if (line) {
          next = event.key === 'Home' ? line.modelStart : line.modelEnd
          affinity = event.key === 'Home' ? 'downstream' : 'upstream'
        }
      } else {
        next = event.key === 'Home' ? 0 : len
        affinity = event.key === 'Home' ? 'downstream' : 'upstream'
      }
      editCaretOffset.value = next
      editCaretAffinity.value = affinity
      if (!event.shiftKey) editAnchorOffset.value = next
      placeCeSelection()
      return
    }

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const layout = lineLayouts.value.get(section.id)
      const lines = layout?.lines ?? []
      const len = plainTextLength(section.content)
      let next = editCaretOffset.value
      let affinity = editCaretAffinity.value
      if (lines.length) {
        const idx = lineIndexForOffset(lines, next, affinity)
        const line = lines[idx]
        if (line) {
          if (event.key === 'ArrowRight') {
            if (next < line.modelEnd) {
              next += 1
              affinity = next === line.modelEnd ? 'upstream' : 'downstream'
            } else if (idx < lines.length - 1) {
              if (affinity === 'upstream') {
                affinity = 'downstream'
              } else {
                next = Math.min(len, next + 1)
                affinity = 'downstream'
              }
            } else {
              next = Math.min(len, next + 1)
              affinity = 'downstream'
            }
          } else {
            if (next > line.modelStart) {
              next -= 1
              affinity = 'downstream'
            } else if (idx > 0) {
              if (affinity === 'downstream') {
                affinity = 'upstream'
              } else {
                next = Math.max(0, next - 1)
                affinity = 'upstream'
              }
            } else {
              next = Math.max(0, next - 1)
              affinity = 'downstream'
            }
          }
        }
      } else {
        const delta = event.key === 'ArrowLeft' ? -1 : 1
        next = Math.max(0, Math.min(len, editCaretOffset.value + delta))
        affinity = 'downstream'
      }
      editCaretOffset.value = next
      editCaretAffinity.value = affinity
      if (!event.shiftKey) editAnchorOffset.value = next
      placeCeSelection()
      return
    }

    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const layout = lineLayouts.value.get(section.id)
      const lines = layout?.lines ?? []
      if (!lines.length) return
      const fontSize = layout?.fontSize ?? section.fontSize
      const base = {
        fontFamily: section.fontFamily,
        fontSize,
        fontBold: section.fontBold,
        fontItalic: section.fontItalic,
      }
      const next = moveCaretVertically(
        lines,
        editCaretOffset.value,
        event.key === 'ArrowUp' ? 'up' : 'down',
        textMeasurer,
        base,
      )
      editCaretOffset.value = next
      editCaretAffinity.value = 'downstream'
      if (!event.shiftKey) editAnchorOffset.value = next
      placeCeSelection()
      return
    }

    if (event.ctrlKey || event.metaKey || event.altKey) return

    const start = Math.min(editAnchorOffset.value, editCaretOffset.value)
    const end = Math.max(editAnchorOffset.value, editCaretOffset.value)

    if (event.key.length === 1) {
      event.preventDefault()
      let html = section.content
      if (end > start) html = deletePlainRange(html, start, end)
      html = insertPlainText(html, start, event.key)
      applyWysiwygContent(html, start + event.key.length)
      return
    }

    if (event.key === 'Enter') {
      event.preventDefault()
      let html = section.content
      if (end > start) html = deletePlainRange(html, start, end)
      html = insertPlainText(html, start, '\n')
      applyWysiwygContent(html, start + 1)
      return
    }

    if (event.key === 'Backspace') {
      event.preventDefault()
      if (end > start) {
        applyWysiwygContent(deletePlainRange(section.content, start, end), start)
        return
      }
      if (start <= 0) return
      applyWysiwygContent(deletePlainRange(section.content, start - 1, start), start - 1)
      return
    }

    if (event.key === 'Delete') {
      event.preventDefault()
      if (end > start) {
        applyWysiwygContent(deletePlainRange(section.content, start, end), start)
        return
      }
      const len = plainTextLength(section.content)
      if (start >= len) return
      applyWysiwygContent(deletePlainRange(section.content, start, start + 1), start)
    }
  }

  function wysiwygSelectionRects(section: Section) {
    if (!isTextLike(section)) return []
    const start = editAnchorOffset.value
    const end = editCaretOffset.value
    if (start === end) return []
    const layout = lineLayouts.value.get(section.id)
    const lines = layout?.lines ?? []
    const fontSize = layout?.fontSize ?? section.fontSize
    return selectionRects(lines, start, end, textMeasurer, {
      fontFamily: section.fontFamily,
      fontSize,
      fontBold: section.fontBold,
      fontItalic: section.fontItalic,
    })
  }

  function wysiwygCaretStyle(section: Section) {
    if (!isTextLike(section)) return { display: 'none' }
    if (editAnchorOffset.value !== editCaretOffset.value) return { display: 'none' }
    const layout = lineLayouts.value.get(section.id)
    const lines = layout?.lines ?? []
    const fontSize = layout?.fontSize ?? section.fontSize
    const base = {
      fontFamily: section.fontFamily,
      fontSize,
      fontBold: section.fontBold,
      fontItalic: section.fontItalic,
    }
    const sectionEl = queryOp<HTMLElement>(`[data-op-section="${section.id}"]`)
    if (sectionEl) {
      const lineEls = Array.from(sectionEl.querySelectorAll('[data-op-line]')) as HTMLElement[]
      const offset = editCaretOffset.value
      const affinity = editCaretAffinity.value
      for (let i = 0; i < lineEls.length; i++) {
        const el = lineEls[i]
        const layoutLine = lines[i]
        if (!el || !layoutLine) continue
        const isLast = i === lineEls.length - 1
        const atEnd = offset === layoutLine.modelEnd
        const owns = offset < layoutLine.modelEnd || (atEnd && (isLast || affinity === 'upstream'))
        if (owns) {
          const sr = sectionEl.getBoundingClientRect()
          const lr = el.getBoundingClientRect()
          const local = Math.max(0, offset - layoutLine.modelStart)
          const scale = props.canvasScale
          const left = caretLeftInLineEl(
            el,
            local,
            { measure: textMeasurer, style: base, scale },
            layoutLine,
          )
          return {
            left: `${clientToPageDelta(lr.left - sr.left, scale) + left}px`,
            top: `${clientToPageDelta(lr.top - sr.top, scale)}px`,
            height: `${Math.max(1, clientToPageDelta(lr.height, scale))}px`,
          }
        }
      }
    }
    const rect = caretRectForOffset(
      lines,
      editCaretOffset.value,
      textMeasurer,
      base,
      editCaretAffinity.value,
    ) ?? {
      x: 0,
      y: 0,
      height: Math.max(1, fontSize * section.lineHeight),
    }
    return {
      left: `${rect.x}px`,
      top: `${rect.y}px`,
      height: `${rect.height}px`,
    }
  }

  function onChromeDeleteSection() {
    const section = textChromeSection.value
    if (!section || section.locked) return
    const id = section.id
    document.removeEventListener('selectionchange', onDocumentSelectionChange)
    editingSectionId.value = null
    textEditMode.value = 'wysiwyg'
    editCaretOffset.value = 0
    editAnchorOffset.value = 0
    savedEditRange.value = null
    clearChromeDrafts()
    emit('editingChange', false)
    deleteSection(page.value, id)
    emit('clearSelection')
    emit('change')
  }

  function saveEditSelection() {
    const el = getEditEl()
    if (!el) return
    const sel = el.ownerDocument.getSelection()
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return
    const range = sel.getRangeAt(0)
    if (!el.contains(range.commonAncestorContainer)) return
    // Only overwrite when we still have a real edit selection — never clear on input focus.
    savedEditRange.value = range.cloneRange()
  }

  function focusEdit() {
    getEditEl()?.focus()
  }

  function runExecCommand(command: string, value?: string) {
    const exec = (
      document as Document & {
        execCommand?: (commandId: string, showUI?: boolean, value?: string) => boolean
      }
    ).execCommand
    if (typeof exec !== 'function') return false
    return value === undefined
      ? exec.call(document, command)
      : exec.call(document, command, false, value)
  }

  function syncEditContent() {
    const section = textChromeSection.value
    if (!section) return
    if (textEditMode.value === 'source') {
      const ta = getSourceEl()
      if (!ta) return
      section.content = ta.value
      emit('change')
      return
    }
    const el = getEditEl()
    if (!el) return
    const cleaned = sanitizeTextHtml(el.innerHTML)
    if (cleaned !== el.innerHTML) el.innerHTML = cleaned
    section.content = cleaned.replace(/\s*data-op-chrome-sel(?:="[^"]*")?/g, '')
    const marked = el.querySelector('[data-op-chrome-sel]')
    if (marked) rememberStyledSelection(marked)
    emit('change')
  }

  /** Sanitize source markup when leaving source mode (toggle / end edit). */
  function commitSourceSanitize() {
    const section = textChromeSection.value
    if (!section) return
    const ta = getSourceEl()
    const raw = ta?.value ?? section.content
    const cleaned =
      section.type === 'text' && section.htmlMode ? sanitizePanelHtml(raw) : sanitizeTextHtml(raw)
    section.content = cleaned
    if (ta && ta.value !== cleaned) ta.value = cleaned
    emit('change')
  }

  function rememberStyledSelection(node: Node) {
    const el = getEditEl()
    const doc = node.ownerDocument
    if (!el || !doc || !el.contains(node)) return
    if (node instanceof HTMLElement) {
      for (const prev of Array.from(el.querySelectorAll('[data-op-chrome-sel]'))) {
        if (prev !== node) prev.removeAttribute('data-op-chrome-sel')
      }
      node.setAttribute('data-op-chrome-sel', '')
    }
    const next = doc.createRange()
    next.selectNodeContents(node)
    savedEditRange.value = next.cloneRange()
    // Keep focus on chrome form controls; only mirror a live selection when editing the text.
    if (chromeFormHasFocus()) return
    try {
      const sel = doc.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(next)
    } catch {
      // ignore
    }
  }

  function chromeFormHasFocus(): boolean {
    const active = document.activeElement
    return Boolean(
      active?.closest?.(
        '[data-op-text-chrome] input, [data-op-text-chrome] select, [data-op-text-chrome] button',
      ),
    )
  }

  function ensureSelectionHighlight() {
    const el = getEditEl()
    if (!el) return
    const existing = el.querySelector('[data-op-chrome-sel]')
    if (existing) {
      rememberStyledSelection(existing)
      return
    }
    let range = getEditableSelectionRange(el)
    if (!range) {
      const saved = savedEditRange.value
      if (saved && !saved.collapsed && el.contains(saved.commonAncestorContainer)) {
        range = saved
      }
    }
    if (!range || range.collapsed) return
    const span = applyInlineStyleToRange(range, {}, { reselect: false })
    if (span) {
      rememberStyledSelection(span)
      const section = textChromeSection.value
      if (section) {
        chromeDraftFontSize.value = section.fontSize
        chromeDraftLineHeight.value = section.lineHeight
      }
    }
  }

  function restoreEditSelection() {
    const el = getEditEl()
    const range = savedEditRange.value
    if (!el || !range) return false
    if (chromeFormHasFocus()) return false
    try {
      if (!el.contains(range.commonAncestorContainer)) return false
      el.focus()
      const sel = el.ownerDocument.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
      return Boolean(getEditableSelectionRange(el))
    } catch {
      return false
    }
  }

  function onChromeMouseDown(event: MouseEvent) {
    // Leaving the line-box surface ends the multi-click gesture (Home/chrome/etc.).
    textClickGesture.value = null
    saveEditSelection()
    const target = event.target as HTMLElement | null
    if (target?.closest('button')) {
      event.preventDefault()
      ensureSelectionHighlight()
      return
    }
    if (target?.closest('input, select')) {
      ensureSelectionHighlight()
    }
  }

  function applyChromeInlineStyle(style: {
    fontFamily?: string
    fontSize?: number
    lineHeight?: number
    color?: string
  }): boolean {
    const el = getEditEl()

    // CE / chrome-mark path first (saved selection stand-in while form controls have focus).
    if (el) {
      const marked = el.querySelector('[data-op-chrome-sel]')
      if (marked instanceof HTMLElement) {
        applyInlineStyleToElement(marked, style)
        rememberStyledSelection(marked)
        syncEditContent()
        return true
      }

      let span: HTMLElement | null = null
      if (!chromeFormHasFocus() && restoreEditSelection() && getEditableSelectionRange(el)) {
        const live = getEditableSelectionRange(el)
        if (live) span = applyInlineStyleToRange(live, style, { reselect: true })
      } else {
        const saved = savedEditRange.value
        if (saved) {
          try {
            if (el.contains(saved.commonAncestorContainer)) {
              span = applyInlineStyleToRange(saved, style, { reselect: !chromeFormHasFocus() })
            }
          } catch {
            span = null
          }
        }
      }
      if (span) {
        rememberStyledSelection(span)
        syncEditContent()
        return true
      }
    }

    // Live WYSIWYG model-offset path.
    return applyModelInlineStyle(style)
  }

  function onChromeFontSize(raw: string) {
    const section = textChromeSection.value
    if (!section) return
    const fontSize = Number(raw)
    if (!Number.isFinite(fontSize)) return
    if (applyChromeInlineStyle({ fontSize })) {
      chromeDraftFontSize.value = Math.max(1, fontSize)
      return
    }
    section.fontSize = Math.max(1, fontSize)
    chromeDraftFontSize.value = null
    emit('change')
  }

  function onChromeLineHeight(raw: string) {
    const section = textChromeSection.value
    if (!section) return
    const lineHeight = Number(raw)
    if (!Number.isFinite(lineHeight)) return
    if (applyChromeInlineStyle({ lineHeight })) {
      chromeDraftLineHeight.value = Math.max(0.5, lineHeight)
      return
    }
    section.lineHeight = Math.max(0.5, lineHeight)
    chromeDraftLineHeight.value = null
    emit('change')
  }

  function onChromeColor(raw: string) {
    const section = textChromeSection.value
    if (!section) return
    if (applyChromeInlineStyle({ color: raw })) {
      return
    }
    section.color = raw
    emit('change')
  }

  function onChromeFamily(raw: string) {
    const section = textChromeSection.value
    if (!section) return
    // Prefer catalog id (unique) so bold/regular faces that share a CSS family can differ.
    const byId = props.fonts.find((f) => f.id === raw)
    const patch = byId
      ? applyCatalogFontSelection(byId)
      : { fontFamily: raw, fontBold: section.fontBold }
    if (applyChromeInlineStyle({ fontFamily: patch.fontFamily })) {
      section.fontBold = patch.fontBold
      chromeDraftFontId.value = byId?.id ?? raw
      return
    }
    section.fontFamily = patch.fontFamily
    section.fontBold = patch.fontBold
    chromeDraftFontId.value = null
    emit('change')
  }

  function chromeSelectedFontId(): string {
    const section = textChromeSection.value
    if (!section) return ''
    if (chromeDraftFontId.value) return chromeDraftFontId.value
    return (
      matchCatalogFont(props.fonts, {
        family: section.fontFamily,
        fontBold: section.fontBold,
      })?.id ?? ''
    )
  }

  function onChromeCommand(command: 'bold' | 'italic' | 'underline' | 'strikeThrough') {
    const section = textChromeSection.value
    const range = wysiwygPlainRange()
    if (section && range) {
      section.content = wrapPlainRangeWithCommand(section.content, range.start, range.end, command)
      emit('change', { transient: true })
      void nextTick(() => syncCeFromModel())
      return
    }
    restoreEditSelection()
    focusEdit()
    runExecCommand(command)
    syncEditContent()
    const el = getEditEl()
    const live = el ? getEditableSelectionRange(el) : null
    if (live) {
      savedEditRange.value = live.cloneRange()
    } else {
      const marked = el?.querySelector('[data-op-chrome-sel]')
      if (marked) rememberStyledSelection(marked)
    }
  }

  function onChromeFontBump(delta: number) {
    const section = textChromeSection.value
    if (!section) return

    const range = wysiwygPlainRange()
    if (range) {
      section.content = bumpFontSizeInPlainRange(
        section.content,
        range.start,
        range.end,
        delta,
        section.fontSize,
      )
      chromeDraftFontSize.value = Math.max(1, section.fontSize + delta)
      emit('change', { transient: true })
      void nextTick(() => syncCeFromModel())
      return
    }

    const el = getEditEl()
    if (!el) return

    const marked = el.querySelector('[data-op-chrome-sel]')
    if (marked instanceof HTMLElement) {
      const current = Number.parseFloat(marked.style.fontSize || '')
      const base = Number.isFinite(current) ? current : section.fontSize
      const next = Math.max(1, base + delta)
      applyInlineStyleToElement(marked, { fontSize: next })
      chromeDraftFontSize.value = next
      rememberStyledSelection(marked)
      syncEditContent()
      return
    }

    restoreEditSelection()
    let bumped = false
    if (getEditableSelectionRange(el) && bumpFontSizesInSelection(el, delta)) {
      bumped = true
    } else {
      const saved = savedEditRange.value
      if (saved && el.contains(saved.commonAncestorContainer)) {
        try {
          const sel = el.ownerDocument.getSelection()
          sel?.removeAllRanges()
          sel?.addRange(saved)
          bumped = bumpFontSizesInSelection(el, delta)
        } catch {
          bumped = false
        }
      }
    }
    if (bumped) {
      const live = getEditableSelectionRange(el)
      if (live) {
        const wrapper =
          live.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
            ? (live.commonAncestorContainer as HTMLElement)
            : live.commonAncestorContainer.parentElement
        if (wrapper && el.contains(wrapper)) rememberStyledSelection(wrapper)
        else savedEditRange.value = live.cloneRange()
      }
      syncEditContent()
      return
    }
    bumpTextSectionFonts(section, delta)
    chromeDraftFontSize.value = null
    const content = sanitizeTextHtml(section.content)
    section.content = content
    syncCeFromModel()
    emit('change')
  }

  return {
    editingSectionId,
    textEditMode,
    rendererRoot,
    chromeDraftFontSize,
    chromeDraftLineHeight,
    onWysiwygPointerDown,
    onWysiwygPointerMove,
    onWysiwygPointerUp,
    textChromeSection,
    textChromeStyle,
    isEditing,
    beginTextEdit,
    endTextEdit,
    onCompositionStart,
    onCompositionEnd,
    onTextEditInput,
    onSourceInput,
    toggleTextEditMode,
    toggleHtmlMode,
    onWysiwygCopy,
    onWysiwygCut,
    onWysiwygPaste,
    onWysiwygKeydown,
    wysiwygSelectionRects,
    wysiwygCaretStyle,
    onChromeDeleteSection,
    onChromeMouseDown,
    onChromeFontSize,
    onChromeLineHeight,
    onChromeColor,
    onChromeFamily,
    chromeSelectedFontId,
    onChromeCommand,
    onChromeFontBump,
  }
}
