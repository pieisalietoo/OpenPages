<script setup lang="ts">
import {
  AArrowDown,
  AArrowUp,
  Bold,
  CodeXml,
  FileCode2,
  Italic,
  Strikethrough,
  TextInitial,
  Trash2,
  Underline,
} from '@lucide/vue'
import { computed, inject, provide, ref, useSlots } from 'vue'
import { type DragMode, useSectionDrag } from '../composables/useSectionDrag'
import { useTextEditing } from '../composables/useTextEditing'
import { useTextLayout } from '../composables/useTextLayout'
import { createI18n, type OpenPagesI18n } from '../i18n'
import { OPEN_PAGES_I18N } from '../i18n/keys'
import { absoluteRect, keepChildReachable, parentOf } from '../model/containment'
import type { OpenPagesDocument } from '../model/document'
import { BUILTIN_FONTS, type OpenPagesFont } from '../model/fonts'
import { canEditGeometryWhileFocused, canSelectWhileFocused } from '../model/panel-focus'
import {
  groupMemberIds,
  isTextLike,
  type NudgeKey,
  nudgeSection,
  type Section,
} from '../model/section'
import type { ResizeHandle, SnapGuide } from '../model/snap'
import OpSectionNode from './OpSectionNode.vue'
import OpShadowRoot from './OpShadowRoot.vue'
import { OP_RENDER_CTX } from './render-ctx'

const props = withDefaults(
  defineProps<{
    document: OpenPagesDocument
    pageId: string
    selectedSectionId?: string | null
    selectedSectionIds?: string[]
    hoveredSectionId?: string | null
    snapEnabled?: boolean
    showHidden?: boolean
    fonts?: OpenPagesFont[]
    /**
     * When false, fit-to-frame is deferred (custom faces still loading).
     * Hosts that call `ensureOpenPagesFontsReady` before mount can leave this true.
     */
    fontsReady?: boolean
    /** Bump after fonts load so line layouts re-measure with final faces. */
    fontsLayoutEpoch?: number
    i18n?: OpenPagesI18n
    /**
     * Extra CSS injected into the renderer Shadow DOM after package chrome
     * (used when the renderer is mounted standalone, not under the editor).
     */
    shadowStyles?: string | string[]
    /** View only: no selection, drag, resize, text editing, chrome or guides; never mutates the document. */
    readonly?: boolean
    /** CSS scale applied to the canvas by the host (panel focus); pointer math divides by it. */
    canvasScale?: number
    /** Focused panel (Spec R5): only it and its children react; its frame is fixed. */
    focusPanelId?: string | null
  }>(),
  {
    canvasScale: 1,
    focusPanelId: null,
    snapEnabled: true,
    showHidden: false,
    fonts: () => BUILTIN_FONTS,
    fontsReady: true,
    fontsLayoutEpoch: 0,
    shadowStyles: () => [],
  },
)

const i18n = inject(OPEN_PAGES_I18N, null) ?? props.i18n ?? createI18n()
const slots = useSlots()

const emit = defineEmits<{
  select: [sectionId: string, options: { additive: boolean }]
  clearSelection: []
  change: [payload?: { transient?: boolean }]
  editingChange: [editing: boolean]
}>()

const RESIZE_HANDLES: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

const page = computed(() => {
  const found = props.document.pages.find((entry) => entry.id === props.pageId)
  if (!found) {
    throw new Error(`Page not found: ${props.pageId}`)
  }
  return found
})

const { drag, snapGuides, snapTargetIds, startDrag, onPointerMove, endDrag, cancelDrag } =
  useSectionDrag({
    page,
    snapEnabled: () => props.snapEnabled,
    scale: () => props.canvasScale,
    focusPanelId: () => props.focusPanelId,
    onChange: (payload) => emit('change', payload),
  })

const selectedIds = computed(() => {
  if (props.readonly) return []
  if (props.selectedSectionIds) {
    return props.selectedSectionIds
  }
  return props.selectedSectionId ? [props.selectedSectionId] : []
})

/** Sections drawn on the page: not hidden and not inside a hidden panel (unless `showHidden`). */
const visibleSections = computed(() =>
  props.showHidden
    ? page.value.sections
    : page.value.sections.filter(
        (section) => !section.hidden && !parentOf(page.value, section)?.hidden,
      ),
)
/** Page-level nodes; children render inside their panel's node. */
const topLevelSections = computed(() =>
  visibleSections.value.filter((section) => !parentOf(page.value, section)),
)

/** The panel of a child being dragged: shown unclipped while the drag has moved. */
function isDragUnclipped(section: Section): boolean {
  const state = drag.value
  if (!state?.moved || section.type !== 'panel') return false
  return page.value.sections.find((s) => s.id === state.sectionId)?.parentId === section.id
}

function visibleChildren(panel: Section): Section[] {
  return visibleSections.value.filter((section) => section.parentId === panel.id)
}

const pageStyle = computed(() => ({
  width: `${page.value.width}px`,
  height: `${page.value.height}px`,
}))

const marginStyle = computed(() => ({
  top: `${page.value.margins.top}px`,
  right: `${page.value.margins.right}px`,
  bottom: `${page.value.margins.bottom}px`,
  left: `${page.value.margins.left}px`,
}))

function guideStyle(guide: { orientation: 'horizontal' | 'vertical'; offset: number }) {
  if (guide.orientation === 'vertical') {
    return { left: `${guide.offset}px` }
  }
  return { top: `${guide.offset}px` }
}

function sectionStyle(section: Section) {
  // A child sits in its panel's padding box; its local origin is the panel's outer corner.
  const inset = parentOf(page.value, section)?.borderWidth ?? 0
  const style: Record<string, string> = {
    left: `${section.x - inset}px`,
    top: `${section.y - inset}px`,
    width: `${section.width}px`,
    height: `${section.height}px`,
    backgroundColor: section.backgroundColor,
    color: section.color,
  }
  if (section.type === 'runaround') {
    // Chrome comes from .op-section--runaround; keep model border off the box.
  } else {
    style.borderColor = section.borderColor
    style.borderWidth = `${section.borderWidth}px`
    style.borderStyle = section.borderWidth > 0 ? 'solid' : 'none'
  }
  if (isTextLike(section)) {
    style.fontFamily = section.fontFamily
    style.fontSize = `${section.fontSize}px`
    style.fontWeight = section.fontBold ? '700' : '400'
    style.fontStyle = section.fontItalic ? 'italic' : 'normal'
    const decorations: string[] = []
    if (section.fontUnderline) decorations.push('underline')
    if (section.fontStrike) decorations.push('line-through')
    style.textDecoration = decorations.length ? decorations.join(' ') : 'none'
    // Columns + wrap come from the line-box engine, not CSS multi-column / floats.
  }
  if (section.type === 'balloon') {
    // Body and tail are drawn in SVG; the tail may leave the box.
    style.backgroundColor = 'transparent'
    style.borderStyle = 'none'
    style.overflow = 'visible'
  }
  if (section.type === 'panel') {
    style.overflow = section.clipContent && !isDragUnclipped(section) ? 'hidden' : 'visible'
  }
  if (section.type === 'image') {
    style.overflow = 'hidden'
  }
  return style
}

const showSelectionChrome = computed(
  () =>
    Boolean(slots['selection-chrome']) &&
    selectedIds.value.length > 0 &&
    !editingSectionId.value &&
    !drag.value?.moved,
)

function selectionChromeStyle() {
  const selected = page.value.sections
    .filter((s) => selectedIds.value.includes(s.id))
    .map((s) => absoluteRect(page.value, s))
  if (!selected.length) return {}
  const left = Math.min(...selected.map((s) => s.x))
  const top = Math.min(...selected.map((s) => s.y))
  const right = Math.max(...selected.map((s) => s.x + s.width))
  return {
    left: `${left}px`,
    top: `${top}px`,
    width: `${Math.max(right - left, 260)}px`,
    transform: 'translateY(calc(-100% - 8px))',
  }
}

function sectionClass(section: Section) {
  const selected = selectedIds.value.includes(section.id)
  const snapTarget = snapTargetIds.value.has(section.id)
  return {
    [`op-section--${section.type}`]: true,
    'is-selected': selected,
    'is-hovered': !props.readonly && props.hoveredSectionId === section.id && !selected,
    'is-snap-target': snapTarget,
    'is-hidden': section.hidden,
    'is-editing': isEditing(section),
  }
}

function alignGuideStyle(guide: Extract<SnapGuide, { kind: 'align' }>) {
  if (guide.orientation === 'vertical') {
    return { left: `${guide.position}px` }
  }
  return { top: `${guide.position}px` }
}

function gapSegmentStyle(guide: SnapGuide, segment: { start: number; end: number; cross: number }) {
  if (guide.kind !== 'gap') return {}
  if (guide.orientation === 'horizontal') {
    return {
      left: `${segment.start}px`,
      width: `${Math.max(0, segment.end - segment.start)}px`,
      top: `${segment.cross}px`,
    }
  }
  return {
    top: `${segment.start}px`,
    height: `${Math.max(0, segment.end - segment.start)}px`,
    left: `${segment.cross}px`,
  }
}

function emitSelect(sectionId: string, event: MouseEvent | PointerEvent) {
  emit('select', sectionId, { additive: event.ctrlKey || event.metaKey })
}

function onPageClick() {
  if (props.readonly) return
  endTextEdit()
  emit('clearSelection')
}

function onSectionClickStop() {
  // Prevent page clear; selection is handled on pointerdown only (avoids ctrl double-toggle).
}

function isNudgeKey(key: string): key is NudgeKey {
  return key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight'
}

function onKeydown(event: KeyboardEvent) {
  if (props.readonly) return
  if (event.key === 'Escape') {
    if (cancelDrag()) {
      event.preventDefault()
    }
    return
  }
  if (selectedIds.value.length === 0 || !isNudgeKey(event.key)) {
    return
  }
  // Nudge requires Ctrl/Cmd so plain arrows keep caret/browser behavior.
  if (!(event.ctrlKey || event.metaKey)) {
    return
  }
  event.preventDefault()
  const step = event.shiftKey ? 10 : 1
  let changed = false
  for (const id of selectedIds.value) {
    if (!canEditGeometryWhileFocused(page.value, props.focusPanelId, id)) continue
    if (nudgeSection(page.value, id, event.key, step)) {
      keepChildReachable(page.value, id)
      changed = true
    }
  }
  if (changed) {
    emit('change')
  }
}

function beginDrag(
  mode: DragMode,
  section: Section,
  event: PointerEvent,
  handle: ResizeHandle | null = null,
) {
  if (props.readonly || event.button !== 0) {
    return
  }
  if (editingSectionId.value === section.id) {
    return
  }
  if (!canSelectWhileFocused(page.value, props.focusPanelId, section.id)) return
  emitSelect(section.id, event)
  // pointerdown is prevented below, so the browser won't move focus: keep keyboard shortcuts in this editor.
  rendererRoot.value?.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
  if (section.locked || !canEditGeometryWhileFocused(page.value, props.focusPanelId, section.id)) {
    return
  }
  event.preventDefault()
  startDrag(mode, section, event, handle, mode === 'move' ? dragCompanions(section) : [])
}

/**
 * Sections moved along with `section`: the rest of the selection when it is selected, else
 * the rest of its group. Locked ones stay; a child whose panel also moves follows its panel.
 */
function dragCompanions(section: Section): string[] {
  const p = page.value
  const ids = selectedIds.value.includes(section.id)
    ? selectedIds.value
    : groupMemberIds(p, section.id)
  const moving = new Set(ids)
  return p.sections
    .filter(
      (s) =>
        s.id !== section.id &&
        moving.has(s.id) &&
        !s.locked &&
        !(s.parentId && moving.has(s.parentId)) &&
        canEditGeometryWhileFocused(p, props.focusPanelId, s.id),
    )
    .map((s) => s.id)
}

function showResize(section: Section): boolean {
  return (
    selectedIds.value.length === 1 &&
    selectedIds.value[0] === section.id &&
    !section.locked &&
    canEditGeometryWhileFocused(page.value, props.focusPanelId, section.id)
  )
}

const {
  textMeasurer,
  lineLayouts,
  textFrameStyle,
  linesBoxStyle,
  balloonGraphics,
  lineFontPx,
  lineBoxStyle,
  runBoxStyle,
  textOf,
  isHtmlModeText,
  imageSrc,
  imageAlt,
} = useTextLayout({
  document: () => props.document,
  pageId: () => props.pageId,
  page: () => page.value,
  visibleSections: () => visibleSections.value,
  fontsReady: () => props.fontsReady,
  fontsLayoutEpoch: () => props.fontsLayoutEpoch,
})

const {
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
} = useTextEditing({
  props,
  emit,
  page,
  lineLayouts,
  textMeasurer,
  selectedIds,
})

provide(OP_RENDER_CTX, {
  i18n,
  visibleChildren,
  isDragUnclipped,
  resizeHandles: RESIZE_HANDLES,
  snapTargetIds,
  textEditMode,
  lineLayouts,
  sectionClass,
  sectionStyle,
  onSectionClickStop,
  beginDrag,
  beginTextEdit,
  isEditing,
  showResize,
  isHtmlModeText,
  textOf,
  imageSrc,
  imageAlt,
  linesBoxStyle,
  textFrameStyle,
  balloonGraphics,
  lineFontPx,
  lineBoxStyle,
  runBoxStyle,
  wysiwygSelectionRects,
  wysiwygCaretStyle,
  onSourceInput,
  onTextEditInput,
  onCompositionStart,
  onCompositionEnd,
  onWysiwygPointerDown,
  onWysiwygPointerMove,
  onWysiwygPointerUp,
  onWysiwygKeydown,
  onWysiwygCopy,
  onWysiwygCut,
  onWysiwygPaste,
})
</script>

<template>
  <OpShadowRoot :extra-styles="shadowStyles">
  <div
    ref="rendererRoot"
    class="op-renderer"
    data-op-renderer
    :data-op-readonly="readonly ? '' : undefined"
    :tabindex="readonly ? undefined : 0"
    @keydown="onKeydown"
    @pointermove="onPointerMove"
    @pointerup="endDrag"
    @pointerleave="endDrag"
  >
    <div class="op-page" data-op-page :style="pageStyle" @click="onPageClick">
      <template v-if="!readonly">
      <div class="op-margin-guide" data-op-margin-guide :style="marginStyle" />
      <div
        v-for="guide in page.guides"
        :key="guide.id"
        class="op-guide"
        data-op-guide
        :data-orientation="guide.orientation"
        :style="guideStyle(guide)"
      />
      </template>
      <OpSectionNode v-for="section in topLevelSections" :key="section.id" :section="section" />
      <div
        v-if="showSelectionChrome"
        class="op-selection-chrome"
        data-op-selection-chrome
        :style="selectionChromeStyle()"
        @pointerdown.stop
        @click.stop
      >
        <slot name="selection-chrome" />
      </div>
      <div
        v-if="textChromeSection"
        class="op-text-chrome"
        data-op-text-chrome
        :style="textChromeStyle()"
        @mousedown.capture="onChromeMouseDown"
        @pointerdown.stop
        @click.stop
      >
        <div
          v-if="!(textChromeSection.type === 'text' && textChromeSection.htmlMode)"
          class="op-text-chrome-layout"
          data-op-text-chrome-layout
        >
        <select
          :value="chromeSelectedFontId()"
          :aria-label="i18n.t('chrome.fontFamily')"
          @change="onChromeFamily(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="font in fonts" :key="font.id" :value="font.id">
            {{ font.label }}
          </option>
        </select>
        <input
          data-op-text-chrome-size
          type="number"
          min="1"
          step="0.1"
          :value="chromeDraftFontSize ?? textChromeSection.fontSize"
          :aria-label="i18n.t('chrome.fontSize')"
          @input="onChromeFontSize(($event.target as HTMLInputElement).value)"
          @change="onChromeFontSize(($event.target as HTMLInputElement).value)"
        />
        <button
          type="button"
          class="op-chrome-btn"
          data-op-chrome-font-down
          :title="i18n.t('chrome.smaller')"
          @click="onChromeFontBump(-2)"
        >
          <AArrowDown class="op-chrome-icon" :size="14" :stroke-width="2" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="op-chrome-btn"
          data-op-chrome-font-up
          :title="i18n.t('chrome.larger')"
          @click="onChromeFontBump(2)"
        >
          <AArrowUp class="op-chrome-icon" :size="14" :stroke-width="2" aria-hidden="true" />
        </button>
        <input
          data-op-text-chrome-lineheight
          type="number"
          min="0.5"
          step="0.05"
          :value="chromeDraftLineHeight ?? textChromeSection.lineHeight"
          :aria-label="i18n.t('chrome.lineHeight')"
          :title="i18n.t('chrome.lineHeight')"
          @input="onChromeLineHeight(($event.target as HTMLInputElement).value)"
          @change="onChromeLineHeight(($event.target as HTMLInputElement).value)"
        />
        <input
          data-op-text-chrome-color
          type="color"
          :value="textChromeSection.color"
          :aria-label="i18n.t('chrome.textColor')"
          @input="onChromeColor(($event.target as HTMLInputElement).value)"
        />
        <button
          type="button"
          class="op-chrome-btn"
          data-op-chrome-bold
          :title="i18n.t('chrome.bold')"
          @click="onChromeCommand('bold')"
        >
          <Bold class="op-chrome-icon" :size="14" :stroke-width="2" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="op-chrome-btn"
          data-op-chrome-italic
          :title="i18n.t('chrome.italic')"
          @click="onChromeCommand('italic')"
        >
          <Italic class="op-chrome-icon" :size="14" :stroke-width="2" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="op-chrome-btn"
          data-op-chrome-underline
          :title="i18n.t('chrome.underline')"
          @click="onChromeCommand('underline')"
        >
          <Underline class="op-chrome-icon" :size="14" :stroke-width="2" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="op-chrome-btn"
          data-op-chrome-strike
          :title="i18n.t('chrome.strike')"
          @click="onChromeCommand('strikeThrough')"
        >
          <Strikethrough class="op-chrome-icon" :size="14" :stroke-width="2" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="op-chrome-btn"
          data-op-chrome-source-toggle
          :title="
            textEditMode === 'source' ? i18n.t('chrome.visualEditor') : i18n.t('chrome.htmlSource')
          "
          :aria-pressed="textEditMode === 'source'"
          @click="toggleTextEditMode"
        >
          <TextInitial v-if="textEditMode === 'source'" class="op-chrome-icon" :size="14" :stroke-width="2" aria-hidden="true" />
          <CodeXml v-else class="op-chrome-icon" :size="14" :stroke-width="2" aria-hidden="true" />
        </button>
        </div>
        <button
          v-if="textChromeSection.type === 'text'"
          type="button"
          class="op-chrome-btn"
          data-op-chrome-html-mode
          :title="i18n.t('chrome.htmlMode')"
          :aria-pressed="textChromeSection.htmlMode === true"
          @click="toggleHtmlMode"
        >
          <FileCode2 class="op-chrome-icon" :size="14" :stroke-width="2" aria-hidden="true" />
        </button>
        <span class="op-chrome-grow" aria-hidden="true" />
        <button
          type="button"
          class="op-chrome-btn op-chrome-delete"
          data-op-chrome-delete
          :title="i18n.t('chrome.deleteBlock')"
          :aria-label="i18n.t('chrome.deleteBlock')"
          @click="onChromeDeleteSection"
        >
          <Trash2 class="op-chrome-icon" :size="14" :stroke-width="2" aria-hidden="true" />
        </button>
      </div>
      <div
        v-for="(guide, index) in snapGuides"
        :key="`snap-${guide.kind}-${index}`"
        class="op-snap-guide"
        data-op-snap-guide
        :data-snap-kind="guide.kind"
        :data-orientation="guide.orientation"
      >
        <div
          v-if="guide.kind === 'align'"
          class="op-snap-align"
          :data-orientation="guide.orientation"
          :style="alignGuideStyle(guide)"
        />
        <div
          v-for="(segment, segIndex) in guide.kind === 'gap' ? guide.segments : []"
          :key="`gap-${segIndex}`"
          class="op-snap-gap"
          :data-orientation="guide.orientation"
          :style="gapSegmentStyle(guide, segment)"
        />
      </div>
    </div>
  </div>
  </OpShadowRoot>
</template>
