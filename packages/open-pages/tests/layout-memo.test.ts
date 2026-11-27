import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { addRunaroundSection, addTextSection, type TextSection } from '../src/model/section'
import * as fit from '../src/model/text-layout/fit'

vi.mock('../src/model/text-layout/fit', async (importOriginal) => {
  const original = await importOriginal<typeof fit>()
  return { ...original, fitTextFrame: vi.fn(original.fitTextFrame) }
})

const fitTextFrame = vi.mocked(fit.fitTextFrame)

/** Text A (left), text B (right), a runaround zone over A only. */
function setup() {
  const doc = reactive(createDocument({ title: 'Memo' })) as OpenPagesDocument
  const page = doc.pages[0]
  const box = { y: 20, width: 200, height: 200 }
  addTextSection(page, { x: 20, ...box, content: 'Alpha text that wraps over several lines' })
  addTextSection(page, { x: 400, ...box, content: 'Beta text that wraps over several lines' })
  addRunaroundSection(page, { x: 60, y: 60, width: 60, height: 60 })
  const [a, b, zone] = page.sections as [TextSection, TextSection, TextSection]
  const wrapper = mount(OpenPagesRenderer, { props: { document: doc, pageId: page.id } })
  const laidOut = () => fitTextFrame.mock.calls.map(([input]) => input.text)
  return { doc, a, b, zone, wrapper, laidOut }
}

describe('R9.3 per-section layout memo', () => {
  it('editing one section relayouts only that section', async () => {
    const { a, wrapper, laidOut } = setup()
    fitTextFrame.mockClear()
    a.content = 'Alpha changed'
    await nextTick()
    expect(laidOut()).toEqual(['Alpha changed'])
    wrapper.unmount()
  })

  it('moving a section without changing its frame relayouts nothing', async () => {
    const { b, wrapper, laidOut } = setup()
    fitTextFrame.mockClear()
    b.x = 420
    await nextTick()
    expect(laidOut()).toEqual([])
    wrapper.unmount()
  })

  it('moving a runaround zone relayouts the sections it intersects (before or after)', async () => {
    const { zone, wrapper, laidOut } = setup()
    fitTextFrame.mockClear()
    zone.x = 70
    await nextTick()
    expect(laidOut()).toEqual(['Alpha text that wraps over several lines'])
    wrapper.unmount()
  })

  it('a new fonts epoch relayouts every section', async () => {
    const { wrapper, laidOut } = setup()
    fitTextFrame.mockClear()
    await wrapper.setProps({ fontsLayoutEpoch: 1 })
    expect(laidOut()).toHaveLength(2)
    wrapper.unmount()
  })

  it('fonts becoming ready relayouts every section', async () => {
    const { wrapper, laidOut } = setup()
    await wrapper.setProps({ fontsReady: false })
    fitTextFrame.mockClear()
    await wrapper.setProps({ fontsReady: true })
    expect(laidOut()).toHaveLength(2)
    wrapper.unmount()
  })
})
