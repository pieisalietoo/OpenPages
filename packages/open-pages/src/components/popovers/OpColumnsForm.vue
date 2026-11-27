<script setup lang="ts">
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
} from '@lucide/vue'
import { defineComponent, h, inject } from 'vue'
import { OPEN_PAGES_I18N } from '../../i18n/keys'
import type { TextLikeSection, TextStylePatch } from '../../model/section'

/** Columns popover: column count, fit text, horizontal / vertical alignment. */
defineProps<{ section: TextLikeSection }>()
const emit = defineEmits<{ text: [TextStylePatch] }>()
const i18n = inject(OPEN_PAGES_I18N)
if (!i18n) throw new Error('OpColumnsForm needs the OpenPages i18n controller')

/** Lucide has no "stretch" alignment: an A over a two-way arrow. */
const AlignStretchIcon = defineComponent({
  name: 'AlignStretchIcon',
  setup() {
    return () =>
      h(
        'svg',
        {
          xmlns: 'http://www.w3.org/2000/svg',
          width: '24',
          height: '24',
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          class: 'lucide op-align-icon',
          'aria-hidden': 'true',
        },
        [
          // Compact A in the upper half
          h('path', { d: 'M9 11 L12 3 L15 11' }),
          h('path', { d: 'M10.2 8h3.6' }),
          // Bidirectional stretch arrow with clearance under the A
          h('path', { d: 'M4 18h16' }),
          h('path', { d: 'M7 15 L4 18 L7 21' }),
          h('path', { d: 'M17 15 L20 18 L17 21' }),
        ],
      )
  },
})

const H_ALIGN_ICONS = {
  left: AlignLeft,
  center: AlignCenter,
  right: AlignRight,
  justify: AlignJustify,
  stretch: AlignStretchIcon,
} as const

const V_ALIGN_ICONS = {
  top: AlignVerticalJustifyStart,
  middle: AlignVerticalJustifyCenter,
  bottom: AlignVerticalJustifyEnd,
} as const
</script>

<template>
  <div class="op-style-form">
    <label class="op-field">
      Count
      <input
        class="op-columns-input"
        data-op-columns
        type="number"
        min="1"
        max="6"
        :value="section.columnCount"
        @change="emit('text', { columnCount: Number(($event.target as HTMLInputElement).value) })"
      />
    </label>
    <label class="op-field op-field--check">
      <input
        data-op-text-fit
        type="checkbox"
        :checked="section.textFit === 'fill'"
        @change="
          emit('text', { textFit: ($event.target as HTMLInputElement).checked ? 'fill' : 'none' })
        "
      />
      {{ i18n.t('editor.fitText') }}
    </label>
    <div class="op-field">
      {{ i18n.t('editor.alignHorizontal') }}
      <div class="op-align-row">
        <button
          v-for="align in (['left', 'center', 'right', 'justify', 'stretch'] as const)"
          :key="align"
          type="button"
          class="op-align-btn"
          :class="{ 'is-active': section.textAlign === align }"
          :data-op-align-h="align"
          :title="i18n.t(`editor.align.${align}`)"
          :aria-label="i18n.t(`editor.align.${align}`)"
          @click="emit('text', { textAlign: align })"
        >
          <component :is="H_ALIGN_ICONS[align]" class="op-align-icon" :size="16" :stroke-width="2" />
        </button>
      </div>
    </div>
    <div class="op-field">
      {{ i18n.t('editor.alignVertical') }}
      <div class="op-align-row">
        <button
          v-for="align in (['top', 'middle', 'bottom'] as const)"
          :key="align"
          type="button"
          class="op-align-btn"
          :class="{ 'is-active': section.verticalAlign === align }"
          :data-op-align-v="align"
          :title="i18n.t(`editor.align.${align}`)"
          :aria-label="i18n.t(`editor.align.${align}`)"
          @click="emit('text', { verticalAlign: align })"
        >
          <component :is="V_ALIGN_ICONS[align]" class="op-align-icon" :size="16" :stroke-width="2" />
        </button>
      </div>
    </div>
  </div>
</template>
