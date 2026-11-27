<script setup lang="ts">
import { Columns2, Combine, Focus, Link, Rows2, SquarePlus, Trash2 } from '@lucide/vue'
import { computed, inject } from 'vue'
import { OPEN_PAGES_I18N } from '../i18n/keys'
import type { Page } from '../model/document'
import type { DocumentOp } from '../model/ops'
import { canMergePanels, isPanelInFlow } from '../model/panel-flow'
import type { PanelSection, Section } from '../model/section'

/** Panel flow tools for the selection toolbar (Spec R4 ops); shown when only panels are selected. */
const props = defineProps<{ page: Page; selected: Section[] }>()
const emit = defineEmits<{ ops: [DocumentOp[]]; focus: [string] }>()

const i18n = inject(OPEN_PAGES_I18N)
if (!i18n) throw new Error('OpPanelTools needs the OpenPages i18n controller')

const panels = computed(() =>
  props.selected.length > 0 && props.selected.every((s) => s.type === 'panel')
    ? (props.selected as PanelSection[])
    : [],
)
const single = computed(() => (panels.value.length === 1 ? panels.value[0] : null))
const pageId = computed(() => props.page.id)

type Tool = { id: string; icon: unknown; disabled?: boolean; run(): void }

const tools = computed<Tool[]>(() => {
  i18n.locale.value
  if (panels.value.length > 1) {
    const ids = panels.value.map((p) => p.id)
    return [
      {
        id: 'merge',
        icon: Combine,
        disabled: !canMergePanels(props.page, ids),
        run: () => emit('ops', [{ type: 'mergePanels', pageId: pageId.value, panelIds: ids }]),
      },
    ]
  }
  const panel = single.value
  if (!panel) return []
  const inFlow = isPanelInFlow(props.page, panel.id)
  const split = (direction: 'horizontal' | 'vertical') => () =>
    emit('ops', [
      { type: 'splitPanel', pageId: pageId.value, panelId: panel.id, parts: 2, direction },
    ])
  return [
    { id: 'split-horizontal', icon: Columns2, run: split('horizontal') },
    { id: 'split-vertical', icon: Rows2, run: split('vertical') },
    {
      id: 'add',
      icon: SquarePlus,
      run: () =>
        emit('ops', [
          {
            type: 'addPanelInFlow',
            pageId: pageId.value,
            atIndex: inFlow ? Math.floor(panel.readingIndex) + 1 : undefined,
          },
        ]),
    },
    {
      id: 'remove',
      icon: Trash2,
      run: () =>
        emit('ops', [{ type: 'removePanelFromFlow', pageId: pageId.value, panelId: panel.id }]),
    },
    ...(inFlow
      ? []
      : [
          {
            id: 'attach',
            icon: Link,
            run: () =>
              emit('ops', [{ type: 'attachPanelToFlow', pageId: pageId.value, panelId: panel.id }]),
          },
        ]),
    { id: 'focus', icon: Focus, run: () => emit('focus', panel.id) },
  ]
})
</script>

<template>
  <div
    v-if="tools.length"
    class="op-panel-tools"
    data-op-panel-tools
    role="group"
    :aria-label="i18n.t('panelTools.label')"
  >
    <button
      v-for="tool in tools"
      :key="tool.id"
      type="button"
      class="op-tool-btn"
      :data-op-panel-tool="tool.id"
      :title="i18n.t(`panelTools.${tool.id}`)"
      :aria-label="i18n.t(`panelTools.${tool.id}`)"
      :disabled="tool.disabled"
      @click="tool.run()"
    >
      <component :is="tool.icon" class="op-tool-icon" aria-hidden="true" />
    </button>
    <span class="op-toolbar-sep" aria-hidden="true" />
  </div>
</template>
