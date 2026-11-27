import { computed, type Ref } from 'vue'
import type { OpenPagesI18n } from '../i18n'
import type { Section } from '../model/section'
import { visibleSelectionTools } from '../tooling/selection-tools'
import {
  DEFAULT_DOCUMENT_TOOLBAR,
  DEFAULT_SELECTION_TOOLBAR,
  mergeDocumentToolbarOrder,
  resolveToolbarEntries,
  type ToolbarItemId,
} from '../tooling/toolbar-order'
import type { ExtraDocumentTool, ToolController, ToolId } from '../tooling/tools'

/** Entries of the document / selection toolbars and the pressed toggle tools. */
export function useToolbarEntries(options: {
  tools: ToolController
  /** Bumped when a tool is enabled / disabled. */
  toolEpoch: Ref<number>
  i18n: OpenPagesI18n
  documentToolbar: () => ToolbarItemId[] | undefined
  selectionToolbar: () => ToolbarItemId[] | undefined
  extraDocumentTools: () => ExtraDocumentTool[] | undefined
  selected: () => Section[]
  magnetEnabled: () => boolean
}) {
  const { tools, toolEpoch, i18n } = options

  /** Translated label of a builtin tool; host tools keep theirs. */
  function toolLabel(id: ToolId, fallback: string): string {
    const key = `tools.${String(id)}`
    const translated = i18n.t(key)
    return translated === key ? fallback : translated
  }

  const documentToolbarEntries = computed(() => {
    toolEpoch.value
    i18n.locale.value
    const extras = options.extraDocumentTools() ?? []
    const custom = options.documentToolbar()
    const order = mergeDocumentToolbarOrder(
      custom ?? DEFAULT_DOCUMENT_TOOLBAR,
      extras.map((tool) => tool.id),
      { autoInsert: custom == null },
    )
    const available = [
      ...tools.list('document').map((tool) => ({ ...tool, label: toolLabel(tool.id, tool.label) })),
      ...extras.map((tool) => ({
        id: tool.id,
        scope: 'document' as const,
        label: tool.label,
        icon: tool.icon,
        enabled: true,
      })),
    ]
    return resolveToolbarEntries(order, available)
  })

  const all = (test: (s: Section) => boolean) => {
    const selected = options.selected()
    return selected.length > 0 && selected.every(test)
  }

  const selectionToolbarEntries = computed(() => {
    toolEpoch.value
    i18n.locale.value
    const base = visibleSelectionTools(tools.list('selection'), options.selected())
    const allLocked = all((s) => s.locked)
    const allHidden = all((s) => s.hidden)
    const available = base.map((tool) => {
      if (tool.id === 'section.lock' && allLocked) {
        return { ...tool, icon: 'lock-open', label: i18n.t('tools.section.unlock') }
      }
      if (tool.id === 'section.hide' && allHidden) {
        return { ...tool, icon: 'eye', label: i18n.t('tools.section.show') }
      }
      return { ...tool, label: toolLabel(tool.id, tool.label) }
    })
    return resolveToolbarEntries(options.selectionToolbar() ?? DEFAULT_SELECTION_TOOLBAR, available)
  })

  const activeToolIds = computed(() => {
    const ids: ToolId[] = []
    if (options.magnetEnabled()) ids.push('view.magnet')
    if (all((s) => s.locked)) ids.push('section.lock')
    if (all((s) => s.hidden)) ids.push('section.hide')
    if (all((s) => s.type !== 'runaround' && s.runaround)) ids.push('section.runaround')
    return ids
  })

  return { documentToolbarEntries, selectionToolbarEntries, activeToolIds }
}
