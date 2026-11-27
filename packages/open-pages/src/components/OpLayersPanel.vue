<script setup lang="ts">
import { ArrowDown, ArrowUp, Eye, EyeOff, Lock, LockOpen } from '@lucide/vue'
import { computed, inject } from 'vue'
import { OPEN_PAGES_I18N } from '../i18n/keys'
import type { Page } from '../model/document'
import { type LayerDescriptor, listPageLayers } from '../model/layer-nav'

export type LayerAction = 'hide' | 'lock' | 'forward' | 'backward'

/** Layers of a page as a tree: front first, a panel's children indented right under it. */
const props = defineProps<{ page: Page; selectedIds: string[] }>()
const emit = defineEmits<{ select: [string]; action: [LayerAction, string] }>()

const i18n = inject(OPEN_PAGES_I18N)
if (!i18n) throw new Error('OpLayersPanel needs the OpenPages i18n controller')

type Row = LayerDescriptor & { depth: number; first: boolean; last: boolean }

const rows = computed<Row[]>(() => {
  const layers = listPageLayers(props.page)
  /** Siblings of `parentId`, front first, with their position among those siblings. */
  const level = (parentId: string | undefined, depth: number): Row[] => {
    const siblings = layers.filter((l) => l.parentId === parentId).reverse()
    return siblings.flatMap((layer, i) => [
      { ...layer, depth, first: i === 0, last: i === siblings.length - 1 },
      ...(layer.type === 'panel' ? level(layer.id, depth + 1) : []),
    ])
  }
  return level(undefined, 0)
})

const t = (key: string) => {
  i18n.locale.value
  return i18n.t(key)
}
</script>

<template>
  <ul class="op-layers" data-op-layers role="tree" :aria-label="t('tools.view.layers')">
    <li
      v-for="row in rows"
      :key="row.id"
      class="op-layer"
      :class="{ 'is-selected': selectedIds.includes(row.id), 'is-hidden': row.hidden }"
      role="treeitem"
      :aria-selected="selectedIds.includes(row.id)"
      :data-op-layer="row.id"
      :data-op-layer-depth="row.depth"
      :style="{ paddingLeft: `${0.4 + row.depth * 1.1}rem` }"
    >
      <button type="button" class="op-layer-name" data-op-layer-name @click="emit('select', row.id)">
        <span class="op-layer-type">{{ t(`sectionType.${row.type}`) }}</span>
        {{ row.name === row.type ? '' : row.name }}
      </button>
      <button
        type="button"
        class="op-layer-btn"
        data-op-layer-action="hide"
        :aria-label="t(row.hidden ? 'tools.section.show' : 'tools.section.hide')"
        :title="t(row.hidden ? 'tools.section.show' : 'tools.section.hide')"
        @click="emit('action', 'hide', row.id)"
      >
        <component :is="row.hidden ? EyeOff : Eye" class="op-layer-icon" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="op-layer-btn"
        data-op-layer-action="lock"
        :aria-label="t(row.locked ? 'tools.section.unlock' : 'tools.section.lock')"
        :title="t(row.locked ? 'tools.section.unlock' : 'tools.section.lock')"
        @click="emit('action', 'lock', row.id)"
      >
        <component :is="row.locked ? Lock : LockOpen" class="op-layer-icon" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="op-layer-btn"
        data-op-layer-action="forward"
        :aria-label="t('tools.section.zForward')"
        :title="t('tools.section.zForward')"
        :disabled="row.first"
        @click="emit('action', 'forward', row.id)"
      >
        <ArrowUp class="op-layer-icon" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="op-layer-btn"
        data-op-layer-action="backward"
        :aria-label="t('tools.section.zBack')"
        :title="t('tools.section.zBack')"
        :disabled="row.last"
        @click="emit('action', 'backward', row.id)"
      >
        <ArrowDown class="op-layer-icon" aria-hidden="true" />
      </button>
    </li>
  </ul>
</template>
