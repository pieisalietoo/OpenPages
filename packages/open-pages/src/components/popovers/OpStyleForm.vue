<script setup lang="ts">
import { inject } from 'vue'
import { OPEN_PAGES_I18N } from '../../i18n/keys'
import type { BalloonShape, BalloonStyle, Section, SectionStylePatch } from '../../model/section'

/** Colors & border popover; balloons add their shape and tail. */
defineProps<{ section: Section }>()
const emit = defineEmits<{
  style: [SectionStylePatch]
  balloon: [{ balloonShape?: BalloonShape; balloonStyle?: BalloonStyle }]
}>()
const i18n = inject(OPEN_PAGES_I18N)
if (!i18n) throw new Error('OpStyleForm needs the OpenPages i18n controller')

const value = (event: Event) => (event.target as HTMLInputElement).value
</script>

<template>
  <div class="op-style-form">
    <label class="op-field">
      Background
      <div class="op-field-row">
        <input
          type="color"
          :value="section.backgroundColor === 'transparent' ? '#ffffff' : section.backgroundColor"
          @input="emit('style', { backgroundColor: value($event) })"
        />
        <button
          type="button"
          class="op-save-btn"
          data-op-bg-transparent
          @click="emit('style', { backgroundColor: 'transparent' })"
        >
          Transparent
        </button>
      </div>
    </label>
    <label class="op-field">
      Foreground
      <input type="color" :value="section.color" @input="emit('style', { color: value($event) })" />
    </label>
    <label class="op-field">
      Border color
      <input
        type="color"
        :value="section.borderColor === 'transparent' ? '#000000' : section.borderColor"
        @input="emit('style', { borderColor: value($event) })"
      />
    </label>
    <label class="op-field">
      Border width
      <input
        type="number"
        min="0"
        :value="section.borderWidth"
        @change="emit('style', { borderWidth: Number(value($event)) })"
      />
    </label>
    <template v-if="section.type === 'balloon'">
      <label class="op-field">
        {{ i18n.t('editor.balloonShape') }}
        <select
          data-op-balloon-shape
          :value="section.balloonShape"
          @change="emit('balloon', { balloonShape: value($event) as BalloonShape })"
        >
          <option value="ellipse">{{ i18n.t('editor.balloonShape.ellipse') }}</option>
          <option value="rounded">{{ i18n.t('editor.balloonShape.rounded') }}</option>
          <option value="cloud">{{ i18n.t('editor.balloonShape.cloud') }}</option>
        </select>
      </label>
      <label class="op-field">
        {{ i18n.t('editor.balloonTail') }}
        <select
          data-op-balloon-style
          :value="section.balloonStyle"
          @change="emit('balloon', { balloonStyle: value($event) as BalloonStyle })"
        >
          <option value="speech">{{ i18n.t('editor.balloonTail.speech') }}</option>
          <option value="thought">{{ i18n.t('editor.balloonTail.thought') }}</option>
        </select>
      </label>
    </template>
  </div>
</template>
