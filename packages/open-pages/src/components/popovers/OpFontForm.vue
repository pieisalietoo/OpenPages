<script setup lang="ts">
import { inject } from 'vue'
import { OPEN_PAGES_I18N } from '../../i18n/keys'
import type { OpenPagesFont } from '../../model/fonts'
import type { TextLikeSection, TextStylePatch } from '../../model/section'

/** Font popover: catalog family, size (A− / A+), line height, bold / italic / underline / strike. */
defineProps<{ section: TextLikeSection; fonts: OpenPagesFont[]; fontId: string }>()
const emit = defineEmits<{ fontId: [string]; text: [TextStylePatch]; bump: [number] }>()
const i18n = inject(OPEN_PAGES_I18N)
if (!i18n) throw new Error('OpFontForm needs the OpenPages i18n controller')

const FLAGS = [
  ['fontBold', 'Bold', 'data-op-font-bold'],
  ['fontItalic', 'Italic', 'data-op-font-italic'],
  ['fontUnderline', 'Underline', 'data-op-font-underline'],
  ['fontStrike', 'Strike', 'data-op-font-strike'],
] as const
const number = (event: Event) => Number((event.target as HTMLInputElement).value)
const checked = (event: Event) => (event.target as HTMLInputElement).checked
</script>

<template>
  <div class="op-style-form">
    <label class="op-field">
      {{ i18n.t('editor.family') }}
      <select :value="fontId" @change="emit('fontId', ($event.target as HTMLSelectElement).value)">
        <option v-for="font in fonts" :key="font.id" :value="font.id">{{ font.label }}</option>
      </select>
    </label>
    <label class="op-field">
      Size
      <div class="op-field-row">
        <input
          type="number"
          min="1"
          step="0.1"
          :value="section.fontSize"
          @change="emit('text', { fontSize: number($event) })"
        />
        <button type="button" class="op-save-btn" data-op-font-down @click="emit('bump', -2)">
          A−
        </button>
        <button type="button" class="op-save-btn" data-op-font-up @click="emit('bump', 2)">
          A+
        </button>
      </div>
    </label>
    <label class="op-field">
      Line height
      <input
        type="number"
        min="0.5"
        step="0.05"
        :value="section.lineHeight"
        @change="emit('text', { lineHeight: number($event) })"
      />
    </label>
    <label v-for="[field, label, hook] in FLAGS" :key="field" class="op-field op-field--check">
      <input
        type="checkbox"
        v-bind="{ [hook]: '' }"
        :checked="section[field]"
        @change="emit('text', { [field]: checked($event) })"
      />
      {{ label }}
    </label>
  </div>
</template>
