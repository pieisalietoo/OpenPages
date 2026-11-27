<script setup lang="ts">
import { inject } from 'vue'
import { OPEN_PAGES_I18N } from '../../i18n/keys'
import type { LayoutPresetId } from '../../model/layout-presets'
import type { PageMargins } from '../../model/page'

type Side = 'top' | 'right' | 'bottom' | 'left'

/** Page setup popover: replace the page with a layout, page size presets, margins. */
defineProps<{ margins: PageMargins; layoutPresets: LayoutPresetId[] }>()
const emit = defineEmits<{
  layoutPreset: [LayoutPresetId]
  pagePreset: ['a4' | 'letter' | 'tabloid']
  margin: [Side, string]
}>()
const i18n = inject(OPEN_PAGES_I18N)
if (!i18n) throw new Error('OpPageSetupForm needs the OpenPages i18n controller')

const SIDES: Array<[Side, string]> = [
  ['top', 'Top'],
  ['right', 'Right'],
  ['bottom', 'Bottom'],
  ['left', 'Left'],
]
</script>

<template>
  <div class="op-page-setup">
    <p class="op-field">{{ i18n.t('editor.applyLayoutPreset') }}</p>
    <div class="op-page-presets" data-op-page-layout-presets>
      <button
        v-for="preset in layoutPresets"
        :key="preset"
        type="button"
        class="op-save-btn"
        :data-op-page-apply-preset="preset"
        @click="emit('layoutPreset', preset)"
      >
        {{ i18n.t(`layoutPreset.${preset}`) }}
      </button>
    </div>
    <div class="op-page-presets">
      <button
        v-for="preset in (['a4', 'letter', 'tabloid'] as const)"
        :key="preset"
        type="button"
        class="op-save-btn"
        :data-op-page-preset="preset"
        @click="emit('pagePreset', preset)"
      >
        {{ preset.toUpperCase() }}
      </button>
    </div>
    <label v-for="[side, label] in SIDES" :key="side" class="op-field">
      {{ label }}
      <input
        :data-op-margin="side"
        type="number"
        :value="margins[side]"
        @change="emit('margin', side, ($event.target as HTMLInputElement).value)"
      />
    </label>
  </div>
</template>
