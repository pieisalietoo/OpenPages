import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { addTextSection } from '../src/model/section'

async function typeFiveThenUndo(pauseAfter?: number, pauseMs = 1000) {
  const doc = createDocument({ title: 'Typing' })
  const section = addTextSection(doc.pages[0], {
    x: 10,
    y: 10,
    width: 200,
    height: 40,
    content: 'Hi',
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
  await wrapper.get(`[data-op-section="${section.id}"]`).trigger('dblclick')
  const edit = wrapper.get('[data-op-text-edit]')
  for (const typed of ['Hi1', 'Hi12', 'Hi123', 'Hi1234', 'Hi12345']) {
    ;(edit.element as HTMLElement).textContent = typed
    await edit.trigger('input')
    if (typed.length - 2 === pauseAfter) vi.advanceTimersByTime(pauseMs)
  }
  expect(section.content).toBe('Hi12345')
  await edit.trigger('keydown', { key: 'Escape' })
  await flushPromises()
  expect(wrapper.find('[data-op-text-edit]').exists()).toBe(false)
  wrapper
    .get('[data-op-editor]')
    .element.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, composed: true }),
    )
  await flushPromises()
  const content = doc.pages[0].sections[0].type === 'text' ? doc.pages[0].sections[0].content : ''
  wrapper.unmount()
  return { content, undone: 'Hi12345'.length - content.length }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('R6.4 typing granularity in history', () => {
  it('one Ctrl+Z after an edit session undoes the whole session', async () => {
    const { content, undone } = await typeFiveThenUndo()
    expect({ content, undone }).toEqual({ content: 'Hi', undone: 5 })
  })

  it('a 1000 ms pause closes one undo step; the rest is the next', async () => {
    vi.useFakeTimers()
    const { content } = await typeFiveThenUndo(2)
    expect(content).toBe('Hi12')
  })

  it('a shorter pause does not split the step', async () => {
    vi.useFakeTimers()
    const { content } = await typeFiveThenUndo(2, 999)
    expect(content).toBe('Hi')
  })
})
