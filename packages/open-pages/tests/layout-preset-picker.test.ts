import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { isPanelInFlow } from '../src/model/panel-flow'
import { addTextSection } from '../src/model/section'

function setup(locale: 'en' | 'it' = 'en') {
  const doc = createDocument({ title: 'Presets' })
  addTextSection(doc.pages[0], { x: 8, y: 8, width: 160, height: 48, content: 'KEEP' })
  const wrapper = mount(OpenPagesEditor, {
    props: {
      modelValue: doc,
      locale,
      'onUpdate:modelValue': (value: OpenPagesDocument) => {
        void wrapper.setProps({ modelValue: value })
      },
    },
    attachTo: document.body,
  })
  return { doc, wrapper }
}

const panels = (doc: OpenPagesDocument, index: number) =>
  doc.pages[index].sections.filter((s) => s.type === 'panel')

describe('R8.1 layout preset picker', () => {
  it('the + menu lists the comic presets after copy / blank', async () => {
    const { wrapper } = setup('it')
    await wrapper.get('[data-op-page-add]').trigger('click')
    const items = wrapper.findAll('[data-op-page-add-preset]')
    expect(items.map((b) => b.attributes('data-op-page-add-preset'))).toEqual([
      'comic-2x2',
      'comic-2x3',
      'comic-3x3',
      'comic-widescreen',
      'comic-splash-inset',
    ])
    expect(items[0].text()).toBe('Nuova pagina: fumetto 2×2')
    wrapper.unmount()
  })

  it('a preset from the + menu adds a new page with that layout and keeps the current one', async () => {
    const { doc, wrapper } = setup()
    await wrapper.get('[data-op-page-add]').trigger('click')
    await wrapper.get('[data-op-page-add-preset="comic-3x3"]').trigger('click')
    expect(doc.pages).toHaveLength(2)
    expect(doc.pages[0].sections.map((s) => s.type)).toEqual(['text'])
    expect(panels(doc, 1)).toHaveLength(9)
    expect(panels(doc, 1).every((p) => isPanelInFlow(doc.pages[1], p.id))).toBe(true)
    expect(wrapper.get('[data-op-page-current]').text()).toBe('2')
    expect(wrapper.find('[data-op-page-add-menu]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('page setup applies a preset to the current page; one undo restores it', async () => {
    const { doc, wrapper } = setup()
    await wrapper.get('[data-op-tool="page.setup"]').trigger('click')
    const buttons = wrapper.findAll('[data-op-page-apply-preset]')
    expect(buttons.map((b) => b.attributes('data-op-page-apply-preset'))).toEqual([
      'blank',
      'comic-2x2',
      'comic-2x3',
      'comic-3x3',
      'comic-widescreen',
      'comic-splash-inset',
    ])
    await wrapper.get('[data-op-page-apply-preset="comic-2x2"]').trigger('click')
    expect(doc.pages).toHaveLength(1)
    expect(doc.pages[0].sections.map((s) => s.type)).toEqual(['panel', 'panel', 'panel', 'panel'])
    ;(wrapper.vm as unknown as { undo(): void }).undo()
    await flushPromises()
    expect(doc.pages[0].sections.map((s) => s.type)).toEqual(['text'])
    wrapper.unmount()
  })
})
