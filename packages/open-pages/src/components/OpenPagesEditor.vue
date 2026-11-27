<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue'
import { downloadText, useEditorExport } from '../composables/useEditorExport'
import { useEditorKeyboard } from '../composables/useEditorKeyboard'
import { useHistory } from '../composables/useHistory'
import { useImageTools } from '../composables/useImageTools'
import { useLayoutForms } from '../composables/useLayoutForms'
import { usePanelFocus } from '../composables/usePanelFocus'
import { useSelectionEdits } from '../composables/useSelectionEdits'
import { useToolbarEntries } from '../composables/useToolbarEntries'
import {
  createBrowserExportAdapters,
  createExporter,
  type ExportAdapters,
  type ExportFormat,
} from '../export/exporters'
import { createI18n, type LocaleCode, type OpenPagesI18n } from '../i18n'
import { OPEN_PAGES_I18N } from '../i18n/keys'
import type { ImageUploadAdapter } from '../model/assets'
import {
  type OpenPagesDocument,
  parseDocument,
  serializeDocument,
  serializeLayoutSource,
} from '../model/document'
import type { DocumentHistory } from '../model/document-history'
import {
  BUILTIN_FONTS,
  createFontCatalog,
  ensureOpenPagesFontsReady,
  type FontCatalog,
  missingFontFamilies,
  type OpenPagesFont,
} from '../model/fonts'
import {
  layerBringForward,
  layerSendBackward,
  layerSetHidden,
  layerSetLocked,
} from '../model/layer-nav'
import { applyLayoutPreset, type LayoutPresetId, listLayoutPresets } from '../model/layout-presets'
import { createLayoutLibrary, type LayoutLibrary, type NamedLayout } from '../model/layouts'
import { type ApplyOpResult, applyOps, type DocumentOp } from '../model/ops'
import { applyPagePreset, setPageMargins } from '../model/page'
import { addBlankPage, deletePage, duplicatePage, movePage } from '../model/pages'
import { canSelectWhileFocused } from '../model/panel-focus'
import {
  type AddSectionOptions,
  addSectionToPage,
  groupMemberIds,
  isTextLike,
  type Section,
  type SectionType,
} from '../model/section'
import {
  clearSelection,
  createSelection,
  selectSection,
  toggleSectionSelection,
} from '../model/selection'
import { createSnapshot } from '../model/snapshot'
import { nudgeImageContent } from '../model/viewport-content'
import { normalizeShadowStyles } from '../shadow/inject-styles'
import openPagesCss from '../style.css?inline'
import { runSectionTool } from '../tooling/section-actions'
import type { ToolbarItemId } from '../tooling/toolbar-order'
import {
  createToolController,
  type ExtraDocumentTool,
  POPOVER_TOOLS,
  type ToolActivateEvent,
  type ToolId,
} from '../tooling/tools'
import OpConfirm from './OpConfirm.vue'
import OpenPagesRenderer from './OpenPagesRenderer.vue'
import OpenPagesToolbar, { type ToolbarIconMap } from './OpenPagesToolbar.vue'
import OpFontsPanel from './OpFontsPanel.vue'
import OpLayersPanel, { type LayerAction } from './OpLayersPanel.vue'
import OpPageNav from './OpPageNav.vue'
import OpPanelTools from './OpPanelTools.vue'
import OpShadowRoot from './OpShadowRoot.vue'
import OpColumnsForm from './popovers/OpColumnsForm.vue'
import OpFontForm from './popovers/OpFontForm.vue'
import OpImageForm from './popovers/OpImageForm.vue'
import OpLayoutList from './popovers/OpLayoutList.vue'
import OpPageSetupForm from './popovers/OpPageSetupForm.vue'
import OpRunaroundForm from './popovers/OpRunaroundForm.vue'
import OpStyleForm from './popovers/OpStyleForm.vue'

/** Half-height A above a left↔right stretch arrow. */
const props = withDefaults(
  defineProps<{
    modelValue: OpenPagesDocument
    json?: string
    toolEnabled?: Partial<Record<ToolId, boolean>>
    layoutLibrary?: LayoutLibrary
    layouts?: NamedLayout[]
    exportAdapters?: ExportAdapters
    /** Timestamp fetched image URLs in raster exports so a stale cache is never captured (default true). */
    exportCacheBust?: boolean
    /** Stores dropped / picked image files; default keeps them as data URLs in the document. */
    assetAdapter?: ImageUploadAdapter
    fonts?: OpenPagesFont[]
    fontCatalog?: FontCatalog
    /** Shared i18n controller (optional). */
    i18n?: OpenPagesI18n
    /** Initial locale when `i18n` is not passed (default `en`). */
    locale?: LocaleCode
    /** Host veto before persisting a named layout; return false to abort. */
    beforeLayoutSave?: (payload: {
      name: string
      document: OpenPagesDocument
      /** true when saving over an existing named layout. */
      exists: boolean
    }) => boolean | Promise<boolean>
    /** Host veto before adding/replacing a catalog font; return false to abort. */
    beforeFontAdd?: (payload: {
      font: OpenPagesFont
      /** true when adding over an existing unlocked font id. */
      exists: boolean
    }) => boolean | Promise<boolean>
    /** Ordered document toolbar ids (`sep` / `grow` allowed). Omitted ids stay hidden. */
    documentToolbar?: ToolbarItemId[]
    /** Ordered selection toolbar ids (`sep` / `grow` allowed). Omitted ids stay hidden. */
    selectionToolbar?: ToolbarItemId[]
    /**
     * Extra document-toolbar tools from the host (id, label, icon, optional action).
     * With the default order they are inserted before the last `grow`; with a custom
     * `documentToolbar` they appear only if their ids are listed in that order.
     */
    extraDocumentTools?: ExtraDocumentTool[]
    /**
     * Extra / override toolbar icons keyed by the same strings used in `icon` fields
     * (built-ins + host keys). Merged into the toolbar icon map; host keys win.
     */
    toolbarIcons?: ToolbarIconMap
    /**
     * Extra CSS injected into the editor Shadow DOM after package chrome
     * (string or list of stylesheet texts).
     */
    shadowStyles?: string | string[]
    /** Undo stack shared with the host (e.g. with `createOpsSession`); internal one otherwise. */
    history?: DocumentHistory
  }>(),
  {
    toolEnabled: () => ({}),
    layouts: () => [],
    fonts: () => BUILTIN_FONTS,
    locale: 'en',
    extraDocumentTools: () => [],
    toolbarIcons: () => ({}),
    shadowStyles: () => [],
  },
)

const emit = defineEmits<{
  'update:modelValue': [OpenPagesDocument]
  'update:json': [string]
  toolActivate: [ToolActivateEvent]
  toolChange: [{ id: ToolId; enabled: boolean }]
  layoutChange: [{ name: string | null }]
  fontsChange: [{ fonts: OpenPagesFont[] }]
  fontsMissing: [string[]]
  /** Host input the editor could not use; the current document is kept. */
  error: [{ kind: 'invalid-json' | 'image-upload' | 'export'; message: string }]
  export: [{ format: ExportFormat | 'json'; result: unknown }]
  selectionChange: [string[]]
  historyChange: [{ canUndo: boolean; canRedo: boolean }]
  'panel-focus-enter': [{ panelId: string }]
  'panel-focus-exit': [{ panelId: string }]
}>()

const i18n = props.i18n ?? createI18n({ locale: props.locale })
provide(OPEN_PAGES_I18N, i18n)

const tools = createToolController({ initialEnabled: props.toolEnabled })
const toolEpoch = ref(0)
const selection = reactive(createSelection())
const openPopoverId = ref<ToolId | null>(null)
const pageEl = ref<HTMLElement | null>(null)
const layoutEpoch = ref(0)
const fontEpoch = ref(0)
const missingFontsWarning = ref<string[] | null>(null)
/** Generic, dismissible notice for host input the editor rejected. */
const errorNotice = ref<string | null>(null)
const pendingDelete = ref<
  { kind: 'layout'; name: string } | { kind: 'font'; id: string; label: string } | null
>(null)
const applyingJson = ref(false)
const magnetEnabled = ref(true)
/** `history.present()`, kept reactive for `layoutDirty`. */
const historyToken = ref('')
const { history, undo, redo } = useHistory({
  model: () => props.modelValue,
  history: props.history,
  onRestore: afterHistoryRestore,
  onRestoreError() {
    errorNotice.value = i18n.t('editor.historyRestoreFailed')
  },
  onChange(state) {
    historyToken.value = history.present()
    emit('historyChange', state)
  },
})
historyToken.value = history.present()

onMounted(() => {
  window.addEventListener('pointerdown', onDismissOpenMenus, true)
  window.addEventListener('focusin', onDismissOpenMenus, true)
  void prepareCatalogFonts()
})

onBeforeUnmount(() => {
  clearTimeout(textCommitTimer)
  window.removeEventListener('pointerdown', onDismissOpenMenus, true)
  window.removeEventListener('focusin', onDismissOpenMenus, true)
})

function menuDismissPathKeepsOpen(event: Event): boolean {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : []
  return path.some(
    (node) =>
      node instanceof Element &&
      node.matches(
        '[data-op-popover], [data-op-tool], [data-op-page-add-menu], [data-op-page-add]',
      ),
  )
}

function onDismissOpenMenus(event: Event) {
  if (!openPopoverId.value && !addMenuOpen.value) return
  if (menuDismissPathKeepsOpen(event)) return
  openPopoverId.value = null
  addMenuOpen.value = false
}

const editorRoot = ref<HTMLElement | null>(null)

useEditorKeyboard(editorRoot, {
  closeMenus() {
    if (!openPopoverId.value && !addMenuOpen.value) return false
    openPopoverId.value = null
    addMenuOpen.value = false
    return true
  },
  hasSelection: () => selection.selectedSectionIds.length > 0,
  clearSelection() {
    clearSelection(selection)
    emitSelection()
  },
  exitFocus() {
    if (!focusPanelId.value) return false
    exitPanelFocus()
    return true
  },
  deleteSelection: () => activateTool('section.delete'),
  nudgeSelectedImage(dx, dy, dz) {
    if (selection.selectedSectionIds.length !== 1) return false
    const page = props.modelValue.pages[pageIndex.value]
    const sectionId = selection.selectedSectionIds[0]
    if (page?.sections.find((s) => s.id === sectionId)?.type !== 'image') return false
    if (!nudgeImageContent(page, sectionId, dx, dy, dz)) return false
    bumpDocument()
    return true
  },
  undo,
  redo,
})

/** Undo / redo restored the model in place: emit the change, keep still-existing selected ids. */
function afterHistoryRestore() {
  emit('update:modelValue', props.modelValue)
  emitJson()
  keepExistingSelection()
}

/** Drops selected ids that no longer exist on the current page. */
function keepExistingSelection() {
  const ids = new Set(props.modelValue.pages[pageIndex.value]?.sections.map((s) => s.id))
  const kept = selection.selectedSectionIds.filter((id) => ids.has(id))
  if (kept.length === selection.selectedSectionIds.length) return
  selection.selectedSectionIds = kept
  emitSelection()
}

function selectLayer(id: string) {
  selection.selectedSectionIds = [id]
  emitSelection()
}

/** Layers panel: visibility, lock and z-order among siblings, one undo step each. */
function onLayerAction(action: LayerAction, id: string) {
  const page = currentPage.value
  const section = page.sections.find((s) => s.id === id)
  if (!section) return
  const done =
    action === 'hide'
      ? layerSetHidden(page, id, !section.hidden)
      : action === 'lock'
        ? layerSetLocked(page, id, !section.locked)
        : action === 'forward'
          ? layerBringForward(page, id)
          : layerSendBackward(page, id)
  if (done) bumpDocument()
}

/** Panel tools: their ops are one undo step; removed panels leave the selection. */
function onPanelToolOps(ops: DocumentOp[]) {
  applyOpsFromHost(ops)
  keepExistingSelection()
}

/** Last JSON sent to the host: its echo through the `json` prop is not re-parsed. */
let lastEmittedJson: string | undefined

/** `update:json` only when the host binds `json` (one full serialization). */
function emitJson(doc = props.modelValue) {
  if (props.json === undefined) return
  lastEmittedJson = serializeDocument(doc)
  emit('update:json', lastEmittedJson)
}

/** Transient (drag frames): model update only. Committed: one undo step, then JSON if bound. */
function bumpDocument(payload?: { transient?: boolean }) {
  emit('update:modelValue', props.modelValue)
  if (payload?.transient) return
  history.commit()
  emitJson()
}

/** Host ops on the mounted editor: one undo step on the editor's stack. */
function applyOpsFromHost(ops: DocumentOp[]): ApplyOpResult[] {
  const results = applyOps(props.modelValue, ops)
  if (results.some((r) => r.ok)) bumpDocument()
  return results
}

const layouts =
  props.layoutLibrary ??
  createLayoutLibrary({
    layouts: props.layouts.length
      ? props.layouts
      : [{ name: 'Current', document: props.modelValue }],
    activeName: props.layouts[0]?.name ?? 'Current',
  })

const catalog: FontCatalog =
  props.fontCatalog ??
  createFontCatalog({
    fonts: props.fonts,
    includeBuiltins: false,
  })

/** False until catalog `@font-face` sources are loaded — fit must wait. */
const fontsReady = ref(!catalog.list().some((f) => Boolean(f.source)))
const fontsLayoutEpoch = ref(0)

async function prepareCatalogFonts() {
  const list = catalog.list()
  if (!list.some((f) => Boolean(f.source))) {
    fontsReady.value = true
    return
  }
  fontsReady.value = false
  await ensureOpenPagesFontsReady(list)
  fontsReady.value = true
  fontsLayoutEpoch.value++
}

catalog.on('fontsChange', (event) => {
  fontEpoch.value += 1
  emit('fontsChange', event)
})

const fonts = computed(() => {
  fontEpoch.value
  return catalog.list()
})

const exporter = createExporter({
  ...createBrowserExportAdapters({
    fonts: () => catalog.list(),
    styles: () => [openPagesCss, ...normalizeShadowStyles(props.shadowStyles)].join('\n'),
    cacheBust: props.exportCacheBust,
  }),
  ...props.exportAdapters,
})

watch(
  () => props.toolEnabled,
  (value) => {
    for (const tool of tools.listAll()) {
      const override = value?.[tool.id]
      // Missing key means enabled (host map is a sparse disable list).
      tools.setEnabled(tool.id, override === undefined ? true : override)
    }
    toolEpoch.value += 1
  },
  { deep: true, immediate: true },
)

watch(
  () => props.json,
  (value) => {
    if (value === undefined || value === lastEmittedJson || applyingJson.value) return
    const current = serializeDocument(props.modelValue)
    if (value === current) return
    try {
      const parsed = parseDocument(value)
      errorNotice.value = null
      applyingJson.value = true
      emit('update:modelValue', parsed)
      clearSelection(selection)
      emit('selectionChange', [])
    } catch (error) {
      errorNotice.value = i18n.t('editor.invalidHostJson')
      emit('error', { kind: 'invalid-json', message: String(error) })
    } finally {
      applyingJson.value = false
    }
  },
)

tools.on('toolChange', (event) => {
  toolEpoch.value += 1
  emit('toolChange', event)
})
tools.on('toolActivate', (event) => emit('toolActivate', event))
layouts.on('layoutChange', (event) => {
  layoutEpoch.value += 1
  activeLayoutName.value = event.activeName
  emit('layoutChange', { name: event.activeName })
})
exporter.on('export', (event) => emit('export', event))

const activeLayoutName = ref<string | null>(layouts.getActive()?.name ?? null)
/** History token of the active layout as selected / saved. */
function layoutBaseline(): string {
  const active = layouts.getActive()
  return active ? createSnapshot(active.document, new Map()) : history.present()
}
const layoutBaselineToken = ref(layoutBaseline())

const layoutDirty = computed(() => historyToken.value !== layoutBaselineToken.value)

const layoutEntries = computed(() => {
  layoutEpoch.value
  const active = activeLayoutName.value
  const dirty = layoutDirty.value
  return layouts.list().map((layout) => ({
    name: layout.name,
    locked: layout.locked === true,
    active: layout.name === active,
    label: layout.name === active && dirty ? `${layout.name} *` : layout.name,
  }))
})

function setLayoutBaselineFromActive() {
  const active = layouts.getActive()
  activeLayoutName.value = active?.name ?? null
  layoutBaselineToken.value = layoutBaseline()
}

const {
  saveName,
  saveError,
  importName,
  importError,
  importFileInput,
  pendingOverwrite,
  pendingImportDoc,
  prepareLayoutSaveForm,
  prepareLayoutImportForm,
  onImportFileChange,
  saveCurrentLayout,
  importLayoutJson,
  confirmOverwriteLayout,
  cancelOverwriteLayout,
} = useLayoutForms({
  layouts,
  tools,
  i18n,
  model: () => props.modelValue,
  activeName: activeLayoutName,
  beforeLayoutSave: () => props.beforeLayoutSave,
  onSaved() {
    setLayoutBaselineFromActive()
    openPopoverId.value = null
  },
  selectLayout,
})

const selectedSections = computed(() =>
  selection.selectedSectionIds
    .map((id) => currentPage.value.sections.find((s) => s.id === id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s)),
)

const { documentToolbarEntries, selectionToolbarEntries, activeToolIds } = useToolbarEntries({
  tools,
  toolEpoch,
  i18n,
  documentToolbar: () => props.documentToolbar,
  selectionToolbar: () => props.selectionToolbar,
  extraDocumentTools: () => props.extraDocumentTools,
  selected: () => selectedSections.value,
  magnetEnabled: () => magnetEnabled.value,
})

const pageIndex = ref(0)
const addMenuOpen = ref(false)

const pageCount = computed(() => props.modelValue.pages.length)

watch(
  () => props.modelValue.pages.length,
  (length) => {
    if (pageIndex.value >= length) {
      pageIndex.value = Math.max(0, length - 1)
    }
  },
)

const currentPage = computed(() => {
  const page = props.modelValue.pages[pageIndex.value] ?? props.modelValue.pages[0]
  if (!page) throw new Error('expected a page')
  return page
})

const pageId = computed(() => currentPage.value.id)

function goToPage(index: number) {
  const total = props.modelValue.pages.length
  if (total === 0) return
  const next = Math.min(total - 1, Math.max(0, index))
  if (next === pageIndex.value) return
  pageIndex.value = next
  addMenuOpen.value = false
  clearSelection(selection)
  emitSelection()
}

/** Comic presets offered for a new page (a blank page has its own entry). */
const PAGE_LAYOUT_PRESETS = listLayoutPresets().map((p) => p.id)
const NEW_PAGE_PRESETS = PAGE_LAYOUT_PRESETS.filter((id) => id !== 'blank')

/** A new page after the current one: blank, a copy, or blank with a layout preset. */
function addPage(mode: 'blank' | 'copy' | LayoutPresetId) {
  const index = pageIndex.value
  const created =
    mode === 'copy' ? duplicatePage(props.modelValue, index) : addBlankPage(props.modelValue, index)
  if (created && mode !== 'copy' && mode !== 'blank') applyLayoutPreset(created, mode)
  addMenuOpen.value = false
  if (!created) return
  const next = props.modelValue.pages.indexOf(created)
  pageIndex.value = next >= 0 ? next : index
  clearSelection(selection)
  emitSelection()
  bumpDocument()
}

function removeCurrentPage() {
  if (props.modelValue.pages.length <= 1) return
  const index = pageIndex.value
  if (!deletePage(props.modelValue, index)) return
  pageIndex.value = Math.min(index, props.modelValue.pages.length - 1)
  clearSelection(selection)
  emitSelection()
  bumpDocument()
}

function moveCurrentPage(direction: -1 | 1) {
  const from = pageIndex.value
  const to = from + direction
  if (!movePage(props.modelValue, from, to)) return
  pageIndex.value = to
  bumpDocument()
}

function emitSelection() {
  emit('selectionChange', [...selection.selectedSectionIds])
}

const { focusPanelId, canvasScale, focusCanvasStyle, enterPanelFocus, exitPanelFocus } =
  usePanelFocus({
    page: () => currentPage.value,
    pageIndex,
    pageEl,
    onEnter(panelId) {
      selectSection(selection, panelId)
      emitSelection()
      emit('panel-focus-enter', { panelId })
    },
    onExit(panelId) {
      // A selection made only of the panel and its children ends with the focus.
      const ids = selection.selectedSectionIds
      if (
        ids.length > 0 &&
        ids.every((id) => canSelectWhileFocused(currentPage.value, panelId, id))
      ) {
        clearSelection(selection)
        emitSelection()
      }
      emit('panel-focus-exit', { panelId })
    },
  })

function onSelect(sectionId: string, options: { additive: boolean }) {
  if (!canSelectWhileFocused(currentPage.value, focusPanelId.value, sectionId)) {
    return
  }
  // A group is selected as a unit; pressing an already-selected section keeps the selection
  // so the whole multi-selection can be dragged (R8.4).
  const members = groupMemberIds(currentPage.value, sectionId)
  const selected = selection.selectedSectionIds.includes(sectionId)
  if (options.additive) {
    for (const id of members) {
      if (selection.selectedSectionIds.includes(id) === selected) {
        toggleSectionSelection(selection, id)
      }
    }
  } else if (!selected) {
    selection.selectedSectionIds = members
  }
  emitSelection()
}

function onClearSelection() {
  clearSelection(selection)
  emitSelection()
}

/** A text-edit session is one undo step, closed by a pause or by the end of the edit. */
const TEXT_EDIT_COMMIT_MS = 1000
let textEditing = false
let textCommitTimer: ReturnType<typeof setTimeout> | undefined

function flushTextCommit() {
  if (textCommitTimer === undefined) return
  clearTimeout(textCommitTimer)
  textCommitTimer = undefined
  bumpDocument()
}

function onRendererChange(payload?: { transient?: boolean }) {
  if (!textEditing || payload?.transient) return bumpDocument(payload)
  bumpDocument({ transient: true })
  clearTimeout(textCommitTimer)
  textCommitTimer = setTimeout(flushTextCommit, TEXT_EDIT_COMMIT_MS)
}

function onEditingChange(editing: boolean) {
  textEditing = editing
  if (editing) openPopoverId.value = null
  else flushTextCommit()
}

function togglePopover(id: ToolId) {
  tools.activate(id)
  const next = openPopoverId.value === id ? null : id
  openPopoverId.value = next
  if (next !== 'layout.select' && next !== 'fonts.manage') {
    pendingDelete.value = null
  }
  if (next === 'layout.save') {
    prepareLayoutSaveForm()
  } else if (next === 'layout.importJson') {
    prepareLayoutImportForm()
  } else if (next === 'section.image') {
    syncImageSrcDraft()
  } else {
    pendingOverwrite.value = null
    pendingImportDoc.value = null
  }
}

async function exportLayoutJson(mode: 'clipboard' | 'download') {
  const text = serializeLayoutSource(props.modelValue)
  tools.activate('layout.exportJson', { mode })
  if (mode === 'clipboard') {
    await navigator.clipboard?.writeText(text)
  } else {
    downloadText(text, 'openpages-layout.json')
  }
  emit('export', { format: 'json', result: text })
  openPopoverId.value = null
}

const { runExport } = useEditorExport({
  exporter,
  pageIndex,
  pageCount: () => props.modelValue.pages.length,
  pageEl,
  editorRoot,
  onError(message) {
    errorNotice.value = i18n.t('editor.exportFailed')
    emit('error', { kind: 'export', message })
  },
})

function activateTool(id: ToolId, payload?: unknown) {
  const extra = (props.extraDocumentTools ?? []).find((tool) => tool.id === id)
  if (extra) {
    emit('toolActivate', { id, payload })
    extra.action?.(payload)
    return
  }

  if (!tools.isEnabled(id)) return

  if (id === 'view.magnet') {
    magnetEnabled.value = !magnetEnabled.value
    tools.activate(id, { enabled: magnetEnabled.value })
    return
  }

  if (POPOVER_TOOLS.has(id)) {
    tools.activate(id, payload)
    togglePopover(id)
    return
  }

  tools.activate(id, payload)

  if (id === 'export.print') {
    void runExport('print')
    return
  }
  if (id === 'export.png') {
    void runExport('png')
    return
  }
  if (id === 'export.pdf') {
    void runExport('pdf')
    return
  }

  // The focused panel's frame is fixed: section tools act on its children only (Spec R5).
  const ids = selection.selectedSectionIds.filter((sid) => sid !== focusPanelId.value)
  if (ids.length === 0) return
  const effect = runSectionTool(currentPage.value, id, ids)
  if (effect?.select) selectSection(selection, effect.select)
  if (effect?.clear) clearSelection(selection)
  if (effect?.select || effect?.clear) emitSelection()
  bumpDocument()
}

function selectLayout(name: string) {
  const chosen = layouts.select(name)
  if (!chosen) return
  emit('update:modelValue', chosen.document)
  emitJson(chosen.document)
  setLayoutBaselineFromActive()
  clearSelection(selection)
  emitSelection()
  const missing = missingFontFamilies(chosen.document, catalog.list())
  if (missing.length > 0) {
    missingFontsWarning.value = missing
    emit('fontsMissing', missing)
  } else {
    missingFontsWarning.value = null
  }
  openPopoverId.value = null
}

function dismissFontsMissing() {
  missingFontsWarning.value = null
}

/** Adds a catalog font after the host veto; true when it was added. */
async function addFont(font: OpenPagesFont): Promise<boolean> {
  const exists = catalog.list().some((entry) => entry.id === font.id)
  if (props.beforeFontAdd && !(await props.beforeFontAdd({ font, exists }))) return false
  const added = catalog.add(font)
  if (!added) return false
  await ensureOpenPagesFontsReady([added])
  fontsReady.value = true
  fontsLayoutEpoch.value++
  return true
}

function removeFont(id: string) {
  const font = catalog.list().find((entry) => entry.id === id)
  if (!font) return
  pendingDelete.value = { kind: 'font', id: font.id, label: font.label }
}

function removeLayout(name: string) {
  pendingDelete.value = { kind: 'layout', name }
}

function cancelPendingDelete() {
  pendingDelete.value = null
}

function confirmPendingDelete() {
  const pending = pendingDelete.value
  pendingDelete.value = null
  if (!pending) return
  if (pending.kind === 'font') {
    catalog.remove(pending.id)
    return
  }
  if (!layouts.remove(pending.name)) return
  const active = layouts.getActive()
  if (active) {
    emit('update:modelValue', active.document)
    emitJson(active.document)
  }
  setLayoutBaselineFromActive()
  clearSelection(selection)
  emitSelection()
}

const pendingDeleteMessage = computed(() => {
  const pending = pendingDelete.value
  if (!pending) return ''
  if (pending.kind === 'layout') {
    return i18n.t('editor.confirmDeleteLayout', { name: pending.name })
  }
  return i18n.t('editor.confirmDeleteFont', { label: pending.label })
})

/** Replaces the current page's content with a layout preset (one undo step). */
function applyPageLayoutPreset(preset: LayoutPresetId) {
  applyLayoutPreset(currentPage.value, preset)
  clearSelection(selection)
  emitSelection()
  bumpDocument()
}

function applySetupPreset(preset: 'a4' | 'letter' | 'tabloid') {
  applyPagePreset(currentPage.value, preset)
  bumpDocument()
}

function onMarginInput(side: 'top' | 'right' | 'bottom' | 'left', raw: string) {
  const value = Number(raw)
  if (!Number.isFinite(value)) return
  setPageMargins(currentPage.value, { [side]: value })
  bumpDocument()
}

/**
 * While a panel is focused the new section is its child at panel-local `x` / `y` (default 8, 8);
 * panels do not nest, so adding a panel then returns null.
 */
function addSectionOfType(type: SectionType, options?: AddSectionOptions): Section | null {
  const parentId = focusPanelId.value
  if (parentId && type === 'panel') return null
  const placed = parentId ? { x: 8, y: 8, ...options } : options
  const created = addSectionToPage(currentPage.value, type, placed)
  created.parentId = parentId
  bumpDocument()
  openPopoverId.value = null
  return created
}

/** Host API: add a section to the current page (optional content / geometry). */
function addSection(type: SectionType, options?: AddSectionOptions): Section | null {
  return addSectionOfType(type, options)
}

const {
  imageSrcDraft,
  syncImageSrcDraft,
  applyImageUrl,
  onImageAltInput,
  onImageFitChange,
  onImageFileSelected,
  onCanvasImageDrop,
} = useImageTools({
  doc: () => props.modelValue,
  page: () => currentPage.value,
  selected: () => primarySelected.value,
  pageEl,
  canvasScale,
  focusPanelId,
  assetAdapter: () => props.assetAdapter,
  onUploadError(message) {
    errorNotice.value = i18n.t('editor.imageUploadFailed')
    emit('error', { kind: 'image-upload', message })
  },
  commit: () => bumpDocument(),
})

const primarySelected = computed(() => selectedSections.value[0] ?? null)

const {
  patchStyle,
  patchText,
  setRunaround,
  setRunaroundMargin,
  patchBalloon,
  fontIdOf,
  applyFontId,
  bumpFonts,
} = useSelectionEdits({
  page: () => currentPage.value,
  ids: () => selection.selectedSectionIds,
  selected: () => selectedSections.value,
  fonts: () => fonts.value,
  commit: () => bumpDocument(),
})

function setToolEnabled(id: ToolId, enabled: boolean) {
  tools.setEnabled(id, enabled)
}

defineExpose({
  undo,
  redo,
  canUndo: () => history.canUndo(),
  canRedo: () => history.canRedo(),
  applyOps: applyOpsFromHost,
  activateTool,
  setToolEnabled,
  addSection,
  tools,
  layouts,
  selection,
  enterPanelFocus,
  exitPanelFocus,
  focusPanelId,
})
</script>

<template>
  <OpShadowRoot :extra-styles="shadowStyles">
  <div
    ref="editorRoot"
    class="op-editor"
    data-op-editor
    :data-op-fonts-ready="fontsReady ? 'true' : 'false'"
  >
    <OpenPagesToolbar
      v-if="documentToolbarEntries"
      scope="document"
      :entries="documentToolbarEntries"
      :icons="toolbarIcons"
      :open-popover-id="openPopoverId"
      :active-ids="activeToolIds"
      @activate="activateTool"
      @toggle-popover="togglePopover"
    >
      <template #popover-layout-select>
        <p class="op-popover-title">{{ i18n.t('editor.layouts') }}</p>
        <OpConfirm
          v-if="pendingDelete?.kind === 'layout'"
          kind="delete"
          :message="pendingDeleteMessage"
          :yes="i18n.t('editor.confirmYes')"
          :no="i18n.t('editor.confirmNo')"
          @yes="confirmPendingDelete"
          @no="cancelPendingDelete"
        />
        <OpLayoutList
          v-else
          :entries="layoutEntries"
          @select="selectLayout"
          @remove="removeLayout"
          @export="exportLayoutJson('download')"
        />
      </template>
      <template #popover-layout-save>
        <p class="op-popover-title">{{ i18n.t('editor.saveLayout') }}</p>
        <OpConfirm
          v-if="pendingOverwrite"
          kind="overwrite"
          :message="i18n.t('editor.confirmOverwriteLayout', { name: pendingOverwrite })"
          :yes="i18n.t('editor.confirmOverwriteYes')"
          :no="i18n.t('editor.confirmNo')"
          @yes="confirmOverwriteLayout"
          @no="cancelOverwriteLayout"
        />
        <form v-else class="op-save-form" @submit.prevent="saveCurrentLayout()">
          <input
            v-model="saveName"
            class="op-save-input"
            type="text"
            :placeholder="i18n.t('editor.layoutName')"
            :aria-label="i18n.t('editor.layoutName')"
            @input="saveError = null"
          />
          <button type="submit" class="op-save-btn">Save</button>
        </form>
        <p v-if="saveError" class="op-save-error" data-op-save-error>{{ saveError }}</p>
      </template>
      <template #popover-layout-exportJson>
        <p class="op-popover-title">{{ i18n.t('editor.exportJson') }}</p>
        <div class="op-export-json-actions">
          <button
            type="button"
            class="op-save-btn"
            data-op-export-json="clipboard"
            @click="exportLayoutJson('clipboard')"
          >
            Copy to clipboard
          </button>
          <button
            type="button"
            class="op-save-btn"
            data-op-export-json="download"
            @click="exportLayoutJson('download')"
          >
            Download file
          </button>
        </div>
      </template>
      <template #popover-layout-importJson>
        <p class="op-popover-title">{{ i18n.t('editor.importJson') }}</p>
        <OpConfirm
          v-if="pendingOverwrite && pendingImportDoc"
          kind="overwrite"
          :message="i18n.t('editor.confirmOverwriteLayout', { name: pendingOverwrite })"
          :yes="i18n.t('editor.confirmOverwriteYes')"
          :no="i18n.t('editor.confirmNo')"
          @yes="confirmOverwriteLayout"
          @no="cancelOverwriteLayout"
        />
        <form v-else class="op-save-form" @submit.prevent="importLayoutJson()">
          <input
            v-model="importName"
            class="op-save-input"
            type="text"
            data-op-import-name
            :placeholder="i18n.t('editor.layoutName')"
            :aria-label="i18n.t('editor.layoutName')"
            @input="importError = null"
          />
          <label class="op-field">
            {{ i18n.t('editor.importJsonFile') }}
            <input
              ref="importFileInput"
              class="op-save-input"
              type="file"
              accept="application/json,.json"
              data-op-import-file
              @change="onImportFileChange"
            />
          </label>
          <button type="submit" class="op-save-btn" data-op-import-submit>
            {{ i18n.t('editor.importJsonSubmit') }}
          </button>
        </form>
        <p v-if="importError" class="op-save-error" data-op-import-error>{{ importError }}</p>
      </template>
      <template #popover-fonts-manage>
        <p class="op-popover-title">{{ i18n.t('editor.manageFonts') }}</p>
        <OpConfirm
          v-if="pendingDelete?.kind === 'font'"
          kind="delete"
          :message="pendingDeleteMessage"
          :yes="i18n.t('editor.confirmYes')"
          :no="i18n.t('editor.confirmNo')"
          @yes="confirmPendingDelete"
          @no="cancelPendingDelete"
        />
        <OpFontsPanel v-else :fonts="fonts" :add-font="addFont" @remove="removeFont" />
      </template>
      <template #popover-page-setup>
        <p class="op-popover-title">{{ i18n.t('editor.pageSetup') }}</p>
        <OpPageSetupForm
          :margins="currentPage.margins"
          :layout-presets="PAGE_LAYOUT_PRESETS"
          @layout-preset="applyPageLayoutPreset"
          @page-preset="applySetupPreset"
          @margin="onMarginInput"
        />
      </template>
      <template #popover-view-layers>
        <p class="op-popover-title">{{ i18n.t('tools.view.layers') }}</p>
        <OpLayersPanel
          :page="currentPage"
          :selected-ids="selection.selectedSectionIds"
          @select="selectLayer"
          @action="onLayerAction"
        />
      </template>
      <template #popover-section-add>
        <p class="op-popover-title">{{ i18n.t('editor.addSection') }}</p>
        <div class="op-add-types">
          <button
            v-for="type in ([
              'text',
              'headline',
              'image',
              'panel',
              'runaround',
              'balloon',
              'pull-quote',
              'byline',
              'rule',
              'folio',
            ] as const)"
            :key="type"
            type="button"
            class="op-save-btn"
            :data-op-add-type="type"
            @click="addSectionOfType(type)"
          >
            {{ type }}
          </button>
        </div>
      </template>
    </OpenPagesToolbar>

    <div v-if="errorNotice" class="op-fonts-missing" data-op-error role="alert">
      <p>{{ errorNotice }}</p>
      <button type="button" class="op-save-btn" data-op-error-dismiss @click="errorNotice = null">
        {{ i18n.t('editor.dismissWarning') }}
      </button>
    </div>

    <div
      v-if="missingFontsWarning?.length"
      class="op-fonts-missing"
      data-op-fonts-missing
      role="alert"
    >
      <p>
        {{
          i18n.t('editor.fontsMissing', {
            fonts: missingFontsWarning.join(', '),
          })
        }}
      </p>
      <button
        type="button"
        class="op-save-btn"
        data-op-fonts-missing-dismiss
        @click="dismissFontsMissing"
      >
        {{ i18n.t('editor.dismissWarning') }}
      </button>
    </div>

    <div
      v-if="focusPanelId"
      class="op-panel-focus-bar"
      data-op-panel-focus-bar
    >
      <button type="button" data-op-panel-focus-exit @click="exitPanelFocus">
        Exit panel focus
      </button>
    </div>
    <div
      ref="pageEl"
      class="op-editor-canvas"
      :class="{ 'is-panel-focus': Boolean(focusPanelId) }"
      data-op-panel-focus-canvas
      @dragover.prevent
      @drop="onCanvasImageDrop"
    >
      <div class="op-editor-canvas-stage" :style="focusCanvasStyle">
      <OpenPagesRenderer
        :document="modelValue"
        :page-id="pageId"
        :selected-section-ids="selection.selectedSectionIds"
        :hovered-section-id="selection.hoveredSectionId"
        :snap-enabled="magnetEnabled"
        :canvas-scale="canvasScale"
        :focus-panel-id="focusPanelId"
        :show-hidden="true"
        :fonts="fonts"
        :fonts-ready="fontsReady"
        :fonts-layout-epoch="fontsLayoutEpoch"
        @select="onSelect"
        @clear-selection="onClearSelection"
        @change="onRendererChange"
        @editing-change="onEditingChange"
      >
        <template #selection-chrome>
          <OpenPagesToolbar
            v-if="selectionToolbarEntries"
            scope="selection"
            :entries="selectionToolbarEntries"
            :icons="toolbarIcons"
            :open-popover-id="openPopoverId"
            :active-ids="activeToolIds"
            @activate="activateTool"
            @toggle-popover="togglePopover"
          >
            <template #leading>
              <OpPanelTools
                v-if="!focusPanelId"
                :page="currentPage"
                :selected="selectedSections"
                @ops="onPanelToolOps"
                @focus="enterPanelFocus"
              />
            </template>
            <template #popover-section-runaround>
              <p class="op-popover-title">{{ i18n.t('tools.section.runaround') }}</p>
              <OpRunaroundForm
                v-if="primarySelected && primarySelected.type !== 'runaround'"
                :section="primarySelected"
                @toggle="setRunaround"
                @margin="setRunaroundMargin"
              />
            </template>
            <template #popover-section-style>
              <p class="op-popover-title">{{ i18n.t('editor.colorsBorder') }}</p>
              <OpStyleForm
                v-if="primarySelected"
                :section="primarySelected"
                @style="patchStyle"
                @balloon="patchBalloon"
              />
            </template>
            <template #popover-section-image>
              <p class="op-popover-title">{{ i18n.t('editor.imageSettings') }}</p>
              <OpImageForm
                v-if="primarySelected && primarySelected.type === 'image'"
                v-model:src-draft="imageSrcDraft"
                :section="primarySelected"
                @apply-url="applyImageUrl"
                @file="onImageFileSelected"
                @alt="onImageAltInput"
                @fit="onImageFitChange"
              />
            </template>
            <template #popover-section-font>
              <p class="op-popover-title">{{ i18n.t('editor.font') }}</p>
              <OpFontForm
                v-if="primarySelected && isTextLike(primarySelected)"
                :section="primarySelected"
                :fonts="fonts"
                :font-id="fontIdOf(primarySelected)"
                @font-id="applyFontId"
                @text="patchText"
                @bump="bumpFonts"
              />
            </template>
            <template #popover-section-columns>
              <p class="op-popover-title">{{ i18n.t('editor.columns') }}</p>
              <OpColumnsForm
                v-if="primarySelected && isTextLike(primarySelected)"
                :section="primarySelected"
                @text="patchText"
              />
            </template>
          </OpenPagesToolbar>
        </template>
      </OpenPagesRenderer>
      </div>
    </div>

    <OpPageNav
      v-model:add-menu-open="addMenuOpen"
      :page-index="pageIndex"
      :page-count="pageCount"
      :presets="NEW_PAGE_PRESETS"
      @go="goToPage"
      @add="addPage"
      @move="moveCurrentPage"
      @remove="removeCurrentPage"
    />
  </div>
  </OpShadowRoot>
</template>
