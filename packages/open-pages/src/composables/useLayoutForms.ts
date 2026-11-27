import { type Ref, ref } from 'vue'
import type { OpenPagesI18n } from '../i18n'
import { type OpenPagesDocument, parseDocument } from '../model/document'
import type { LayoutLibrary } from '../model/layouts'
import type { ToolController } from '../tooling/tools'

export type BeforeLayoutSave = (payload: {
  name: string
  document: OpenPagesDocument
  exists: boolean
}) => boolean | Promise<boolean>

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text()
  return await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsText(file)
  })
}

/**
 * Save-layout and import-JSON forms: their fields, errors and the overwrite confirmation
 * (another layout with the same name), with the host veto `beforeLayoutSave`.
 */
export function useLayoutForms(options: {
  layouts: LayoutLibrary
  tools: ToolController
  i18n: OpenPagesI18n
  model: () => OpenPagesDocument
  activeName: Ref<string | null>
  beforeLayoutSave: () => BeforeLayoutSave | undefined
  /** After the current document was saved as a layout. */
  onSaved: () => void
  selectLayout: (name: string) => void
}) {
  const { layouts, i18n } = options
  const saveName = ref('')
  const saveError = ref<string | null>(null)
  const importName = ref('')
  const importError = ref<string | null>(null)
  const importFileInput = ref<HTMLInputElement | null>(null)
  const importFile = ref<File | null>(null)
  /** Name of the layout a confirmed save / import would overwrite. */
  const pendingOverwrite = ref<string | null>(null)
  /** Parsed import waiting for the overwrite confirmation. */
  const pendingImportDoc = ref<OpenPagesDocument | null>(null)

  const vetoed = async (name: string, document: OpenPagesDocument, exists: boolean) => {
    const veto = options.beforeLayoutSave()
    return veto ? !(await veto({ name, document, exists })) : false
  }

  function clearImportFile() {
    importFile.value = null
    if (importFileInput.value) importFileInput.value.value = ''
  }

  function prepareLayoutSaveForm() {
    const active = layouts.getActive()
    saveName.value = active && !active.locked ? active.name : ''
    saveError.value = null
    pendingOverwrite.value = null
    pendingImportDoc.value = null
  }

  function prepareLayoutImportForm() {
    importName.value = ''
    importError.value = null
    pendingOverwrite.value = null
    pendingImportDoc.value = null
    clearImportFile()
  }

  function onImportFileChange(event: Event) {
    importFile.value = (event.target as HTMLInputElement).files?.[0] ?? null
    importError.value = null
  }

  async function saveCurrentLayout(confirm: { confirmedOverwrite?: boolean } = {}) {
    const name = saveName.value.trim()
    if (!name) return
    saveError.value = null
    const existing = layouts.list().find((layout) => layout.name === name)
    const overwritingOther =
      Boolean(existing) && name !== options.activeName.value && existing?.locked !== true
    if (overwritingOther && !confirm.confirmedOverwrite) {
      pendingOverwrite.value = name
      return
    }
    pendingOverwrite.value = null
    if (await vetoed(name, options.model(), Boolean(existing))) return
    if (!layouts.save(name, options.model())) {
      saveError.value = i18n.t('editor.layoutLocked')
      return
    }
    saveName.value = ''
    options.onSaved()
  }

  async function importLayoutJson(confirm: { confirmedOverwrite?: boolean } = {}) {
    const name = importName.value.trim()
    const file = importFile.value ?? importFileInput.value?.files?.[0] ?? null
    let doc = pendingImportDoc.value
    if (!name || (!file && !doc)) {
      importError.value = i18n.t('editor.importJsonMissing')
      return
    }
    importError.value = null
    if (!doc && file) {
      try {
        doc = parseDocument(await readFileText(file))
      } catch {
        importError.value = i18n.t('editor.importJsonInvalid')
        return
      }
    }
    if (!doc) return
    const existing = layouts.list().find((layout) => layout.name === name)
    if (existing?.locked) {
      importError.value = i18n.t('editor.layoutLocked')
      return
    }
    if (existing && !confirm.confirmedOverwrite) {
      pendingImportDoc.value = doc
      pendingOverwrite.value = name
      return
    }
    if (await vetoed(name, doc, Boolean(existing))) return
    if (!layouts.save(name, doc)) {
      importError.value = i18n.t('editor.layoutLocked')
      return
    }
    options.tools.activate('layout.importJson', { name })
    pendingImportDoc.value = null
    pendingOverwrite.value = null
    importName.value = ''
    clearImportFile()
    options.selectLayout(name)
  }

  function confirmOverwriteLayout() {
    if (pendingImportDoc.value) void importLayoutJson({ confirmedOverwrite: true })
    else void saveCurrentLayout({ confirmedOverwrite: true })
  }

  function cancelOverwriteLayout() {
    pendingOverwrite.value = null
    pendingImportDoc.value = null
  }

  return {
    saveName,
    saveError,
    importName,
    importError,
    importFileInput,
    pendingOverwrite,
    pendingImportDoc,
    prepareLayoutSaveForm,
    prepareLayoutImportForm,
    onImportFileChange,
    saveCurrentLayout,
    importLayoutJson,
    confirmOverwriteLayout,
    cancelOverwriteLayout,
  }
}
