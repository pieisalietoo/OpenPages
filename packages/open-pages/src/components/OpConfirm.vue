<script setup lang="ts">
/** Inline yes / no confirmation (delete or overwrite) shown inside a popover. */
defineProps<{ kind: 'delete' | 'overwrite'; message: string; yes: string; no: string }>()
const emit = defineEmits<{ yes: []; no: [] }>()
</script>

<template>
  <div class="op-delete-confirm" :[`data-op-${kind}-confirm`]="''" role="alertdialog">
    <p class="op-delete-confirm-msg">{{ message }}</p>
    <div class="op-delete-confirm-actions">
      <button
        type="button"
        class="op-save-btn"
        :[`data-op-${kind}-confirm-yes`]="''"
        @click="emit('yes')"
      >
        {{ yes }}
      </button>
      <button
        type="button"
        class="op-btn-secondary"
        :[`data-op-${kind}-confirm-no`]="''"
        @click="emit('no')"
      >
        {{ no }}
      </button>
    </div>
  </div>
</template>
