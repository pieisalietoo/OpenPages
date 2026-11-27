import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDocument } from '../src/model/document'
import { clientToPageDelta } from '../src/model/panel-focus'
import { addPanelSection, addTextSection } from '../src/model/section'
import { hitTestClientPoint } from '../src/model/text-layout/dom-hit'

function setup() {
  const doc = createDocument({ title: 'Scale' })
  const page = doc.pages[0]
  const panel = addPanelSection(page, {
    x: 100,
    y: 100,
    width: 300,
    height: 200,
    borderStyle: 'ink',
  })
  const child = addTextSection(page, {
    x: 20,
    y: 20,
    width: 100,
    height: 40,
    content: 'x',
    parentId: panel.id,
  })
  const wrapper = mount(OpenPagesRenderer, {
    props: {
      document: doc,
      pageId: page.id,
      selectedSectionIds: [child.id],
      canvasScale: 2,
      snapEnabled: false,
    },
    attachTo: document.body,
  })
  return { child, wrapper }
}

async function drag(wrapper: ReturnType<typeof setup>['wrapper'], selector: string, dx: number) {
  await wrapper.get(selector).trigger('pointerdown', { button: 0, clientX: 0, clientY: 0 })
  const root = wrapper.get('[data-op-renderer]')
  await root.trigger('pointermove', { clientX: dx, clientY: dx })
  await root.trigger('pointerup', { clientX: dx, clientY: dx })
}

describe('R5.1 canvas scale', () => {
  it('clientToPageDelta divides by the scale (0 / missing scale = 1)', () => {
    expect(clientToPageDelta(100, 2)).toBe(50)
    expect(clientToPageDelta(30, 0)).toBe(30)
  })

  it('dragging N screen px moves a section N / scale page units', async () => {
    const { child, wrapper } = setup()
    await drag(wrapper, `[data-op-section="${child.id}"]`, 100)
    expect([child.x, child.y]).toEqual([70, 70])
    wrapper.unmount()
  })

  it('resizing by N screen px grows the box by N / scale', async () => {
    const { child, wrapper } = setup()
    await drag(wrapper, `[data-op-resize="${child.id}"][data-op-resize-handle="se"]`, 40)
    expect([child.width, child.height]).toEqual([120, 60])
    wrapper.unmount()
  })

  it('text hit-test measures local x in page units', () => {
    const line = document.createElement('div')
    line.textContent = 'abcdefghij'
    document.body.append(line)
    const measure = (text: string) => text.length * 10
    const style = { fontFamily: 'x', fontSize: 16 }
    // 60 screen px at scale 2 = 30 page units = after 3 chars.
    expect(hitTestClientPoint([line], 60, 0, { measure, style, scale: 2 }).offset).toBe(3)
    line.remove()
  })
})
