import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDocument } from '../src/model/document'
import { listPageLayers } from '../src/model/layer-nav'
import { runaroundZonesForHost } from '../src/model/runaround'
import { addPanelSection, addRunaroundSection, addTextSection } from '../src/model/section'

function setup() {
  const doc = createDocument({ title: 'Consumers' })
  const page = doc.pages[0]
  const panel = addPanelSection(page, {
    x: 210,
    y: 200,
    width: 300,
    height: 300,
    borderStyle: 'ink',
  })
  const inPanel = (x: number, y: number, content: string) =>
    addTextSection(page, { x, y, width: 40, height: 20, content, parentId: panel.id })
  return { doc, page, panel, inPanel }
}

function mountRenderer(
  doc: ReturnType<typeof createDocument>,
  selectedSectionIds: string[],
  withChrome = false,
) {
  return mount(OpenPagesRenderer, {
    props: { document: doc, pageId: doc.pages[0].id, selectedSectionIds, snapEnabled: true },
    slots: withChrome ? { 'selection-chrome': () => h('span', 'tools') } : {},
    attachTo: document.body,
  })
}

async function dragBy(
  wrapper: ReturnType<typeof mountRenderer>,
  sectionId: string,
  dx: number,
  dy = 0,
) {
  await wrapper
    .get(`[data-op-section="${sectionId}"]`)
    .trigger('pointerdown', { button: 0, clientX: 0, clientY: 0 })
  await wrapper.get('[data-op-renderer]').trigger('pointermove', { clientX: dx, clientY: dy })
  await wrapper.get('[data-op-renderer]').trigger('pointerup')
}

describe('containment consumers', () => {
  it('runaround acts only between siblings', () => {
    const { page, panel, inPanel } = setup()
    const host = inPanel(10, 10, 'host')
    const top = addRunaroundSection(page, { x: 0, y: 0, width: 50, height: 50 })
    const sibling = addRunaroundSection(page, {
      x: 5,
      y: 5,
      width: 20,
      height: 20,
      parentId: panel.id,
    })
    const zones = runaroundZonesForHost(page.sections, host.id).map((z) => z.id)
    expect(zones).toEqual([sibling.id])
    expect(runaroundZonesForHost(page.sections, top.id).map((z) => z.id)).toEqual([])
  })

  it('a dragged child snaps to a sibling in page space and stores local coordinates', async () => {
    const { doc, inPanel } = setup()
    const child = inPanel(40, 40, 'c')
    inPanel(100, 150, 's') // absolute left edge 310
    const wrapper = mountRenderer(doc, [child.id])
    await dragBy(wrapper, child.id, 57) // proposed absolute left 307
    expect(child.x).toBe(100)
    expect(child.y).toBe(40)
    wrapper.unmount()
  })

  it('a dragged child snaps to its panel edge, not to top-level sections or page lines', async () => {
    const { doc, page, inPanel } = setup()
    const child = inPanel(40, 40, 'c')
    inPanel(100, 150, 's')
    addTextSection(page, { x: 374, y: 600, width: 40, height: 20, content: 'top' })
    const wrapper = mountRenderer(doc, [child.id])
    // Proposed absolute 372..412: top-level left 374 and page centre 397 (box centre 392) are in range.
    await dragBy(wrapper, child.id, 122)
    expect(child.x).toBe(162)
    await dragBy(wrapper, child.id, 95) // proposed absolute right 507 → panel right 510
    expect(child.x).toBe(260)
    wrapper.unmount()
  })

  it('selection and text chrome sit at the child absolute position', async () => {
    const { doc, inPanel } = setup()
    const child = inPanel(40, 30, 'c')
    const wrapper = mountRenderer(doc, [child.id], true)
    const chrome = wrapper.get('[data-op-selection-chrome]').element as HTMLElement
    expect(chrome.style.left).toBe('250px')
    expect(chrome.style.top).toBe('230px')
    await wrapper.get(`[data-op-section="${child.id}"]`).trigger('dblclick')
    const text = wrapper.get('[data-op-text-chrome]').element as HTMLElement
    expect(text.style.left).toBe('250px')
    expect(text.style.top).toBe('230px')
    wrapper.unmount()
  })

  it('the layer list exposes parentId', () => {
    const { page, panel, inPanel } = setup()
    const child = inPanel(0, 0, 'c')
    const layers = listPageLayers(page)
    expect(layers.find((l) => l.id === child.id)?.parentId).toBe(panel.id)
    expect(layers.find((l) => l.id === panel.id)?.parentId).toBeUndefined()
  })
})
