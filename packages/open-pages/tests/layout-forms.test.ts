import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useLayoutForms } from '../src/composables/useLayoutForms'
import { createI18n } from '../src/i18n'
import { createDocument, serializeDocument } from '../src/model/document'
import { createLayoutLibrary } from '../src/model/layouts'
import { createToolController } from '../src/tooling/tools'

function setup() {
  const layouts = createLayoutLibrary({
    layouts: [
      { name: 'Mine', document: createDocument({ title: 'Mine' }) },
      { name: 'Other', document: createDocument({ title: 'Other' }) },
      { name: 'Locked', document: createDocument({ title: 'L' }), locked: true },
    ],
    activeName: 'Mine',
  })
  const onSaved = vi.fn()
  const selectLayout = vi.fn()
  const forms = useLayoutForms({
    layouts,
    tools: createToolController(),
    i18n: createI18n({ locale: 'en' }),
    model: () => createDocument({ title: 'Current' }),
    activeName: ref<string | null>('Mine'),
    beforeLayoutSave: () => undefined,
    onSaved,
    selectLayout,
  })
  return { layouts, forms, onSaved, selectLayout }
}

describe('R11.1 useLayoutForms', () => {
  it('saving over another layout asks first; confirming saves', async () => {
    const { forms, onSaved, layouts } = setup()
    forms.saveName.value = 'Other'
    await forms.saveCurrentLayout()
    expect(forms.pendingOverwrite.value).toBe('Other')
    expect(onSaved).not.toHaveBeenCalled()
    forms.confirmOverwriteLayout()
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(layouts.list().find((l) => l.name === 'Other')?.document.meta.title).toBe('Current')
  })

  it('a locked layout cannot be saved over', async () => {
    const { forms } = setup()
    forms.saveName.value = 'Locked'
    await forms.saveCurrentLayout()
    expect(forms.saveError.value).toBe('This layout is locked and cannot be overwritten.')
  })

  it('import: missing file, invalid JSON, then a valid file selects the new layout', async () => {
    const { forms, selectLayout } = setup()
    forms.importName.value = 'New'
    await forms.importLayoutJson()
    expect(forms.importError.value).toMatch(/file/i)
    forms.onImportFileChange({ target: { files: [new File(['{'], 'x.json')] } } as unknown as Event)
    await forms.importLayoutJson()
    expect(forms.importError.value).toMatch(/valid/i)
    const json = serializeDocument(createDocument({ title: 'Imported' }))
    forms.onImportFileChange({
      target: { files: [new File([json], 'x.json')] },
    } as unknown as Event)
    await forms.importLayoutJson()
    expect(selectLayout).toHaveBeenCalledWith('New')
  })
})
