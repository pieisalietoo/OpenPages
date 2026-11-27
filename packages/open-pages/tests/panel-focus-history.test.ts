import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { addPanelSection, type Section } from '../src/model/section'

describe('R5.4 undo of an edit made in focus', () => {
  it('one undo reverts it and focus stays on', async () => {
    const doc = createDocument({ title: 'Hist' })
    const panel = addPanelSection(doc.pages[0], {
      x: 50,
      y: 50,
      width: 300,
      height: 200,
      borderStyle: 'ink',
    })
    const wrapper = mount(OpenPagesEditor, {
      props: {
        modelValue: doc,
        'onUpdate:modelValue': (value: OpenPagesDocument) => {
          void wrapper.setProps({ modelValue: value })
        },
      },
      attachTo: document.body,
    })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      enterPanelFocus(id: string): void
      addSection(type: string): Section | null
      focusPanelId: string | null
    }
    vm.enterPanelFocus(panel.id)
    vm.addSection('text')
    await flushPromises()
    const sections = () => wrapper.props('modelValue').pages[0].sections.map((s) => s.id)
    expect(sections()).toHaveLength(2)
    wrapper
      .get('[data-op-renderer]')
      .element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, composed: true }),
      )
    await flushPromises()
    expect(sections()).toEqual([panel.id])
    expect(vm.focusPanelId).toBe(panel.id)
    expect(wrapper.emitted('panel-focus-exit')).toBeUndefined()
    wrapper.unmount()
  })
})
