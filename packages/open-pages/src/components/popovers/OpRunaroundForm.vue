<script setup lang="ts">
import { inject } from 'vue'
import { OPEN_PAGES_I18N } from '../../i18n/keys'
import type { Section } from '../../model/section'

/** Runaround popover: on / off and the four margins (raw input values). */
defineProps<{ section: Section }>()
const emit = defineEmits<{
  toggle: [boolean]
  margin: ['left' | 'right' | 'top' | 'bottom', string]
}>()
const i18n = inject(OPEN_PAGES_I18N)
if (!i18n) throw new Error('OpRunaroundForm needs the OpenPages i18n controller')

const SIDES = [
  ['left', 'editor.runaround.left'],
  ['right', 'editor.runaround.right'],
  ['top', 'editor.runaround.above'],
  ['bottom', 'editor.runaround.below'],
] as const
</script>

<template>
  <div class="op-style-form">
    <label class="op-field op-field--check">
      <input
        data-op-runaround-toggle
        type="checkbox"
        :checked="section.runaround"
        @change="emit('toggle', ($event.target as HTMLInputElement).checked)"
      />
      {{ i18n.t('tools.section.runaround') }}
    </label>
    <label v-for="[side, label] in SIDES" :key="side" class="op-field">
      {{ i18n.t(label) }}
      <input
        :data-op-runaround-margin="side"
        type="number"
        :value="section.runaroundMargins[side]"
        @change="emit('margin', side, ($event.target as HTMLInputElement).value)"
      />
    </label>
  </div>
</template>
