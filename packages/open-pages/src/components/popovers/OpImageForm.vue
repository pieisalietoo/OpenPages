<script setup lang="ts">
import { inject } from 'vue'
import { OPEN_PAGES_I18N } from '../../i18n/keys'
import type { ImageSection } from '../../model/section'

/** Image settings popover: URL (draft, then apply), upload, alt text, fit. */
defineProps<{ section: ImageSection }>()
const srcDraft = defineModel<string>('srcDraft', { required: true })
const emit = defineEmits<{ applyUrl: []; file: [Event]; alt: [string]; fit: [string] }>()
const i18n = inject(OPEN_PAGES_I18N)
if (!i18n) throw new Error('OpImageForm needs the OpenPages i18n controller')
</script>

<template>
  <div class="op-style-form">
    <label class="op-field">
      {{ i18n.t('editor.imageUrl') }}
      <div class="op-field-row">
        <input
          data-op-image-src
          type="url"
          :value="srcDraft"
          @input="srcDraft = ($event.target as HTMLInputElement).value"
        />
        <button type="button" class="op-save-btn" data-op-image-apply-url @click="emit('applyUrl')">
          {{ i18n.t('editor.imageApplyUrl') }}
        </button>
      </div>
    </label>
    <label class="op-field">
      {{ i18n.t('editor.imageUpload') }}
      <input data-op-image-file type="file" accept="image/*" @change="emit('file', $event)" />
    </label>
    <label class="op-field">
      {{ i18n.t('editor.imageAlt') }}
      <input
        data-op-image-alt
        type="text"
        :value="section.alt"
        @change="emit('alt', ($event.target as HTMLInputElement).value)"
      />
    </label>
    <label class="op-field">
      {{ i18n.t('editor.imageFit') }}
      <select
        data-op-image-fit
        :value="section.fit"
        @change="emit('fit', ($event.target as HTMLSelectElement).value)"
      >
        <option value="cover">cover</option>
        <option value="contain">contain</option>
        <option value="fill">fill</option>
      </select>
    </label>
  </div>
</template>
