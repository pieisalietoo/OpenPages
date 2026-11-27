<script setup lang="ts">
// biome-ignore lint/style/useImportType: OpenPagesEditor is used in the template.
import { type OpenPagesDocument, OpenPagesEditor, parseDocument } from '@openpages/vue'
import { onMounted, ref, watchEffect } from 'vue'

type Editor = InstanceType<typeof OpenPagesEditor>
type FixtureWindow = Window & {
  __opFixture: { json: string; editors?: number }
  __opEditor?: Editor
  __opDocument?: OpenPagesDocument
  __opEditors?: Editor[]
  __opDocuments?: OpenPagesDocument[]
  /** Sends `json` to the first editor's `json` prop (host-bound json). */
  __opSetJson?: (json: string) => void
  /** `export` events of the first editor, in order. */
  __opExports: unknown[]
}

const w = window as unknown as FixtureWindow
const { json, editors = 1 } = w.__opFixture
function parseFixture(): OpenPagesDocument[] {
  try {
    return Array.from({ length: editors }, () => parseDocument(json))
  } catch (error) {
    ;(window as unknown as { __opFixtureError: string }).__opFixtureError = String(error)
    return []
  }
}
const docs = ref<OpenPagesDocument[]>(parseFixture())
const editorRefs = ref<Editor[]>([])
const hostJson = ref<string | undefined>()
w.__opExports = []
w.__opSetJson = (value) => {
  hostJson.value = value
}

watchEffect(() => {
  w.__opDocuments = docs.value
  w.__opDocument = docs.value[0]
})
onMounted(() => {
  w.__opEditors = editorRefs.value
  w.__opEditor = editorRefs.value[0]
})
</script>

<template>
  <OpenPagesEditor
    v-for="(_, index) in docs"
    :key="index"
    ref="editorRefs"
    v-model="docs[index]"
    :json="index === 0 ? hostJson : undefined"
    :data-op-fixture-editor="index"
    @export="(event) => index === 0 && w.__opExports.push(event)"
  />
</template>
