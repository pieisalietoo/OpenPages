import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDocument } from '../src/model/document'
import { applyLayoutPreset } from '../src/model/layout-presets'
import { isPanelInFlow } from '../src/model/panel-flow'
import type { PanelSection } from '../src/model/section'

function setup() {
  const doc = createDocument({ title: 'Detach' })
  const page = doc.pages[0]
  applyLayoutPreset(page, 'comic-2x2', { gutter: 10 })
  const [a, b] = page.sections as PanelSection[]
  const wrapper = mount(OpenPagesRenderer, {
    props: { document: doc, pageId: page.id, selectedSectionIds: [a.id] },
    attachTo: document.body,
  })
  return { page, a, b, wrapper }
}

async function drag(wrapper: ReturnType<typeof setup>['wrapper'], selector: string, dx: number) {
  await wrapper.get(selector).trigger('pointerdown', { button: 0, clientX: 0, clientY: 0 })
  const root = wrapper.get('[data-op-renderer]')
  if (dx !== 0) await root.trigger('pointermove', { clientX: dx, clientY: 0 })
  await root.trigger('pointerup', { clientX: dx, clientY: 0 })
}

describe('R4.6 hand-moving an in-flow panel detaches it', () => {
  it('a moved panel floats where it was dropped and the rest closes the gap', async () => {
    const { page, a, b, wrapper } = setup()
    await drag(wrapper, `[data-op-section="${a.id}"]`, 30)
    expect(isPanelInFlow(page, a.id)).toBe(false)
    expect([a.x, a.y, a.width]).toEqual([78, 48, 344])
    expect([b.x, b.y, b.width]).toEqual([48, 48, 698])
    wrapper.unmount()
  })

  it('a resized panel detaches too', async () => {
    const { page, a, wrapper } = setup()
    await drag(wrapper, `[data-op-resize="${a.id}"][data-op-resize-handle="e"]`, -40)
    expect(isPanelInFlow(page, a.id)).toBe(false)
    expect(a.width).toBe(304)
    wrapper.unmount()
  })

  it('a click without movement keeps the panel in flow', async () => {
    const { page, a, wrapper } = setup()
    await drag(wrapper, `[data-op-section="${a.id}"]`, 0)
    expect(isPanelInFlow(page, a.id)).toBe(true)
    wrapper.unmount()
  })
})
