<script setup lang="ts">
import { Trash2 } from '@lucide/vue'
import { inject, ref } from 'vue'
import { OPEN_PAGES_I18N } from '../i18n/keys'
import { type OpenPagesFont, slugFontId } from '../model/fonts'

/** Font catalog list (delete unlocked) and the add-font form. */
const props = defineProps<{
  fonts: OpenPagesFont[]
  /** Adds the font (host veto included); resolves false when it was not added. */
  addFont: (font: OpenPagesFont) => Promise<boolean>
}>()
const emit = defineEmits<{ remove: [string] }>()

const i18n = inject(OPEN_PAGES_I18N)
if (!i18n) throw new Error('OpFontsPanel needs the OpenPages i18n controller')

const label = ref('')
const source = ref('')
const weight = ref('')
const style = ref<'normal' | 'italic'>('normal')

/** Builds the font from the form; the form clears only once the font is added. */
async function submit() {
  const name = label.value.trim()
  const url = source.value.trim()
  if (!name || !url) return
  const font: OpenPagesFont = {
    id: slugFontId(name),
    label: name,
    family: `'${name.replace(/'/g, '')}', sans-serif`,
    faceName: name,
    source: url,
    locked: false,
  }
  if (weight.value.trim()) font.weight = weight.value.trim()
  if (style.value === 'italic') font.style = 'italic'
  if (!(await props.addFont(font))) return
  label.value = ''
  source.value = ''
  weight.value = ''
  style.value = 'normal'
}
</script>

<template>
<div class="op-font-manage-body">
  <ul class="op-font-list">
    <li v-for="font in fonts" :key="font.id" class="op-font-row">
      <span class="op-font-label" :data-op-font="font.id">{{ font.label }}</span>
      <button
        v-if="!font.locked"
        type="button"
        class="op-layout-delete"
        :data-op-font-delete="font.id"
        :aria-label="i18n.t('editor.deleteFont')"
        @click="emit('remove', font.id)"
      >
        <Trash2 class="op-delete-icon" aria-hidden="true" />
      </button>
    </li>
  </ul>
  <form class="op-font-add-form" data-op-font-add-form @submit.prevent="submit">
    <label class="op-field">
      {{ i18n.t('editor.fontLabel') }}
      <input v-model="label" data-op-font-label type="text" class="op-save-input" />
    </label>
    <label class="op-field">
      {{ i18n.t('editor.fontSource') }}
      <input
        v-model="source"
        data-op-font-source
        type="url"
        class="op-save-input"
      />
    </label>
    <label class="op-field">
      {{ i18n.t('editor.fontWeight') }}
      <input
        v-model="weight"
        data-op-font-weight
        type="text"
        class="op-save-input"
      />
    </label>
    <label class="op-field">
      {{ i18n.t('editor.fontStyle') }}
      <select v-model="style" data-op-font-style class="op-save-input">
        <option value="normal">normal</option>
        <option value="italic">italic</option>
      </select>
    </label>
    <button type="submit" class="op-save-btn">{{ i18n.t('editor.addFont') }}</button>
  </form>
</div>
</template>
