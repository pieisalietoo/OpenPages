<script setup lang="ts">
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Plus, Trash2 } from '@lucide/vue'
import { inject, nextTick, ref, watch } from 'vue'
import { OPEN_PAGES_I18N } from '../i18n/keys'
import type { LayoutPresetId } from '../model/layout-presets'
import { POPOVER_MIN_WIDTH_PX, shouldAlignPopoverEnd } from '../tooling/popover-align'

/** Page bar: counter, page-number jump, add menu (copy / blank / preset), move, delete. */
const props = defineProps<{ pageIndex: number; pageCount: number; presets: LayoutPresetId[] }>()
const emit = defineEmits<{
  go: [number]
  add: ['copy' | 'blank' | LayoutPresetId]
  move: [-1 | 1]
  remove: []
}>()
/** Open state of the add menu (the editor closes it with the other menus). */
const addMenuOpen = defineModel<boolean>('addMenuOpen', { required: true })

const i18n = inject(OPEN_PAGES_I18N)
if (!i18n) throw new Error('OpPageNav needs the OpenPages i18n controller')

const editingPageNumber = ref(false)
const pageNumberDraft = ref('')
const pageJumpInput = ref<HTMLInputElement | null>(null)
const addMenuAlignEnd = ref(false)
const pageAddEl = ref<HTMLElement | null>(null)
const pageNavEl = ref<HTMLElement | null>(null)

watch(addMenuOpen, async (open) => {
  addMenuAlignEnd.value = false
  if (!open) return
  await nextTick()
  const anchor = pageAddEl.value?.getBoundingClientRect()
  const container = pageNavEl.value?.getBoundingClientRect()
  if (!anchor || !container) return
  addMenuAlignEnd.value = shouldAlignPopoverEnd({
    anchorLeft: anchor.left,
    containerRight: container.right,
    minWidth: POPOVER_MIN_WIDTH_PX,
  })
})

watch(editingPageNumber, (editing) => {
  if (!editing) return
  void nextTick(() => {
    pageJumpInput.value?.focus()
    pageJumpInput.value?.select()
  })
})

function go(index: number) {
  editingPageNumber.value = false
  addMenuOpen.value = false
  emit('go', index)
}

function beginPageJump() {
  pageNumberDraft.value = String(props.pageIndex + 1)
  editingPageNumber.value = true
  addMenuOpen.value = false
}

function commitPageJump() {
  if (!editingPageNumber.value) return
  const parsed = Number.parseInt(pageNumberDraft.value, 10)
  editingPageNumber.value = false
  if (Number.isFinite(parsed)) go(parsed - 1)
}
</script>

<template>
<nav
  ref="pageNavEl"
  class="op-page-nav"
  data-op-page-nav
  :aria-label="i18n.t('editor.pages')"
>      <button
    type="button"
    data-op-page-prev
    :aria-label="i18n.t('editor.previousPage')"
    :disabled="pageIndex === 0"
    @click="go(pageIndex - 1)"
  >
    <ChevronLeft class="op-page-icon" aria-hidden="true" />
  </button>
  <button
    v-if="!editingPageNumber"
    type="button"
    class="op-page-num"
    data-op-page-current
    :aria-label="i18n.t('editor.pageNumber')"
    @click="beginPageJump"
  >
    {{ pageIndex + 1 }}
  </button>
  <input
    v-else
    ref="pageJumpInput"
    class="op-page-jump"
    data-op-page-jump
    type="text"
    inputmode="numeric"
    :aria-label="i18n.t('editor.pageNumber')"
    :value="pageNumberDraft"
    @input="pageNumberDraft = ($event.target as HTMLInputElement).value"
    @keydown.enter.prevent="commitPageJump"
    @blur="commitPageJump"
  />
  <span class="op-page-sep" aria-hidden="true">/</span>
  <span data-op-page-total>{{ pageCount }}</span>
  <button
    type="button"
    data-op-page-next
    :aria-label="i18n.t('editor.nextPage')"
    :disabled="pageIndex >= pageCount - 1"
    @click="go(pageIndex + 1)"
  >
    <ChevronRight class="op-page-icon" aria-hidden="true" />
  </button>
  <div ref="pageAddEl" class="op-page-add">
    <button
      type="button"
      data-op-page-add
      :aria-label="i18n.t('editor.addPage')"
      :aria-expanded="addMenuOpen"
      @click="addMenuOpen = !addMenuOpen"
    >
      <Plus class="op-page-icon" aria-hidden="true" />
    </button>
    <div
      v-if="addMenuOpen"
      class="op-page-add-menu"
      :class="{ 'is-align-end': addMenuAlignEnd }"
      data-op-page-add-menu
    >          <button type="button" data-op-page-add-copy @click="emit('add', 'copy')">
        {{ i18n.t('editor.copyCurrentPage') }}
      </button>
      <button type="button" data-op-page-add-blank @click="emit('add', 'blank')">
        {{ i18n.t('editor.blankPage') }}
      </button>
      <button
        v-for="preset in presets"
        :key="preset"
        type="button"
        :data-op-page-add-preset="preset"
        @click="emit('add', preset)"
      >
        {{ i18n.t('editor.newPageWithPreset', { preset: i18n.t(`layoutPreset.${preset}`) }) }}
      </button>
    </div>
  </div>
  <button
    type="button"
    data-op-page-move-earlier
    :aria-label="i18n.t('editor.movePageEarlier')"
    :disabled="pageIndex === 0"
    @click="emit('move', -1)"
  >
    <ChevronsLeft class="op-page-icon" aria-hidden="true" />
  </button>
  <button
    type="button"
    data-op-page-move-later
    :aria-label="i18n.t('editor.movePageLater')"
    :disabled="pageIndex >= pageCount - 1"
    @click="emit('move', 1)"
  >
    <ChevronsRight class="op-page-icon" aria-hidden="true" />
  </button>
  <button
    type="button"
    data-op-page-delete
    :aria-label="i18n.t('editor.deletePage')"
    :disabled="pageCount <= 1"
    @click="emit('remove')"
  >
    <Trash2 class="op-page-icon" aria-hidden="true" />
  </button>
</nav>
</template>
