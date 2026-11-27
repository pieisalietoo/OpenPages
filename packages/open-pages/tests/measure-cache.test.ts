import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { addTextSection } from '../src/model/section'
import { createCachedMeasurer } from '../src/model/text-layout/measure'

const style = { fontFamily: 'Georgia', fontSize: 16 }

describe('R9.2 measure cache', () => {
  it('measures each text + style once until cleared', () => {
    const inner = vi.fn((text: string) => text.length * 7)
    const measure = createCachedMeasurer(inner)
    expect(measure('abc', style)).toBe(21)
    expect(measure('abc', style)).toBe(21)
    expect(inner).toHaveBeenCalledTimes(1)
    measure('abc', { ...style, fontBold: true })
    measure('abc', { ...style, fontItalic: true })
    measure('abc', { ...style, fontSize: 17 })
    measure('abc', { ...style, fontFamily: 'Arial' })
    expect(inner).toHaveBeenCalledTimes(5)
    measure.clear()
    measure('abc', style)
    expect(inner).toHaveBeenCalledTimes(6)
  })
})

describe('R9.2 measure cache bound', () => {
  it('starts over past its size limit', () => {
    const inner = vi.fn((text: string) => text.length)
    const measure = createCachedMeasurer(inner, { limit: 2 })
    measure('a', style)
    measure('b', style)
    measure('c', style) // over the limit: the cache restarts with 'c'
    measure('a', style)
    expect(inner).toHaveBeenCalledTimes(4)
  })
})

describe('R9.2 renderer uses the cache, cleared on the fonts epoch', () => {
  afterEach(() => vi.restoreAllMocks())

  function setup() {
    const measureText = vi.fn((text: string) => ({ width: text.length * 8 }))
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      font: '',
      measureText,
    } as unknown as CanvasRenderingContext2D)
    const doc = reactive(createDocument({ title: 'Cache' })) as OpenPagesDocument
    addTextSection(doc.pages[0], {
      x: 10,
      y: 10,
      width: 200,
      height: 100,
      content: 'Some words to lay out in a box',
    })
    const wrapper = mount(OpenPagesRenderer, {
      props: { document: doc, pageId: doc.pages[0].id, fontsLayoutEpoch: 0 },
    })
    return { doc, wrapper, measureText }
  }

  it('a relayout with the same text and fonts measures nothing new', async () => {
    const { doc, wrapper, measureText } = setup()
    expect(measureText).toHaveBeenCalled()
    measureText.mockClear()
    doc.pages[0].sections[0].x = 40
    await nextTick()
    expect(wrapper.find('[data-op-line]').exists()).toBe(true)
    expect(measureText).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('a new fonts epoch measures again', async () => {
    const { wrapper, measureText } = setup()
    measureText.mockClear()
    await wrapper.setProps({ fontsLayoutEpoch: 1 })
    expect(measureText).toHaveBeenCalled()
    wrapper.unmount()
  })
})
