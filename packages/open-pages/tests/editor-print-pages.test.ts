import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { createDocument } from '../src/model/document'
import { addBlankPage } from '../src/model/pages'
import { addTextSection } from '../src/model/section'

describe('R10.1 editor prints every page', () => {
  it('passes a copy of each page, in export mode, and keeps the current page', async () => {
    const doc = createDocument({ title: 'Print' })
    for (const [i, text] of ['ONE', 'TWO', 'THREE'].entries()) {
      const p = i === 0 ? doc.pages[0] : addBlankPage(doc, i - 1)
      addTextSection(p, { x: 10, y: 10, width: 200, height: 40, content: text })
    }
    const print = vi.fn()
    const wrapper = mount(OpenPagesEditor, {
      props: { modelValue: doc, exportAdapters: { print } },
      attachTo: document.body,
    })
    await flushPromises()
    await wrapper.get('[data-op-page-next]').trigger('click')
    ;(wrapper.vm as unknown as { activateTool(id: string): void }).activateTool('export.print')
    await vi.waitFor(() => expect(print).toHaveBeenCalled())
    const pages = print.mock.calls[0]?.[1] as HTMLElement[]
    expect(
      pages.map((p) =>
        p.textContent?.includes('ONE') ? 1 : p.textContent?.includes('TWO') ? 2 : 3,
      ),
    ).toEqual([1, 2, 3])
    expect(pages.every((p) => p.classList.contains('op-exporting'))).toBe(true)
    expect(pages.every((p) => !p.isConnected)).toBe(true)
    await flushPromises()
    expect(wrapper.get('[data-op-page-current]').text()).toBe('2')
    wrapper.unmount()
  })
})
