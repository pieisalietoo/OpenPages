<script setup lang="ts">
import { Trash2 } from '@lucide/vue'
import { inject } from 'vue'
import { OPEN_PAGES_I18N } from '../../i18n/keys'

export type LayoutEntry = { name: string; label: string; active: boolean; locked: boolean }

/** Named layouts: select one, delete unlocked ones, export the current one as JSON. */
defineProps<{ entries: LayoutEntry[] }>()
const emit = defineEmits<{ select: [string]; remove: [string]; export: [] }>()
const i18n = inject(OPEN_PAGES_I18N)
if (!i18n) throw new Error('OpLayoutList needs the OpenPages i18n controller')
</script>

<template>
  <ul class="op-layout-list">
    <li v-for="entry in entries" :key="entry.name" class="op-layout-row">
      <button
        type="button"
        class="op-layout-item"
        :class="{ 'is-active': entry.active }"
        :data-op-layout="entry.name"
        :aria-current="entry.active ? 'true' : undefined"
        @click="emit('select', entry.name)"
      >
        {{ entry.label }}
      </button>
      <button
        v-if="!entry.locked"
        type="button"
        class="op-layout-delete"
        :data-op-layout-delete="entry.name"
        :aria-label="i18n.t('editor.deleteLayout')"
        @click.stop="emit('remove', entry.name)"
      >
        <Trash2 class="op-delete-icon" aria-hidden="true" />
      </button>
    </li>
  </ul>
  <button
    type="button"
    class="op-save-btn op-layout-export"
    data-op-layout-export
    @click="emit('export')"
  >
    {{ i18n.t('editor.exportJson') }}
  </button>
</template>
