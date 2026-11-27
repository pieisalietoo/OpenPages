import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { keepChildReachable, panelAtPoint } from '../src/model/containment'
import { createDocument } from '../src/model/document'
import { addPanelSection, addTextSection } from '../src/model/section'

// Panel A: page box 100..400 × 100..300.
function setup() {
  const doc = createDocument({ title: 'Adopt' })
  const page = doc.pages[0]
  const panel = addPanelSection(page, {
    x: 100,
    y: 100,
    width: 300,
    height: 200,
    borderStyle: 'ink',
  })
  return { doc, page, panel }
}

function mountRenderer(doc: ReturnType<typeof createDocument>, selected: string[]) {
  return mount(OpenPagesRenderer, {
    // Magnet off: these tests are about parenting, not snapping.
    props: { document: doc, pageId: doc.pages[0].id, selectedSectionIds: selected },
    attachTo: document.body,
  })
}

type Wrapper = ReturnType<typeof mountRenderer>

async function pointerDrag(
  wrapper: Wrapper,
  selector: string,
  dx: number,
  dy: number,
  opts: { altKey?: boolean; release?: boolean } = {},
) {
  await wrapper.get(selector).trigger('pointerdown', { button: 0, clientX: 0, clientY: 0 })
  const root = wrapper.get('[data-op-renderer]')
  await root.trigger('pointermove', { clientX: dx, clientY: dy, altKey: opts.altKey === true })
  if (opts.release !== false) {
    await root.trigger('pointerup', { clientX: dx, clientY: dy, altKey: opts.altKey === true })
  }
}

describe('panelAtPoint', () => {
  it('returns the topmost visible top-level panel containing the point', () => {
    const { page, panel } = setup()
    const over = addPanelSection(page, {
      x: 200,
      y: 150,
      width: 100,
      height: 100,
      borderStyle: 'ink',
    })
    expect(panelAtPoint(page, 250, 200)).toBe(over)
    expect(panelAtPoint(page, 250, 200, over.id)).toBe(panel)
    expect(panelAtPoint(page, 120, 120)).toBe(panel)
    expect(panelAtPoint(page, 50, 50)).toBeNull()
    over.hidden = true
    expect(panelAtPoint(page, 250, 200)).toBe(panel)
  })
})

describe('keepChildReachable', () => {
  const child = (
    page: ReturnType<typeof setup>['page'],
    parentId: string,
    x: number,
    y: number,
    size = 40,
  ) => addTextSection(page, { x, y, width: size, height: size, content: 'c', parentId })

  it('pulls a child fully outside back by the shortest distance, per side', () => {
    const { page, panel } = setup()
    const right = child(page, panel.id, 500, 50)
    const left = child(page, panel.id, -300, 50)
    const above = child(page, panel.id, 50, -100)
    const below = child(page, panel.id, 50, 900)
    for (const c of [right, left, above, below]) expect(keepChildReachable(page, c.id)).toBe(true)
    expect(right).toMatchObject({ x: 284, y: 50 })
    expect(left).toMatchObject({ x: -24, y: 50 })
    expect(above).toMatchObject({ x: 50, y: -24 })
    expect(below).toMatchObject({ x: 50, y: 184 })
  })

  it('keeps a whole child smaller than 16 px inside', () => {
    const { page, panel } = setup()
    const tiny = child(page, panel.id, 600, 50, 8)
    keepChildReachable(page, tiny.id)
    expect(tiny.x).toBe(292)
  })

  it('is a no-op for an intersecting child and for top-level sections', () => {
    const { page, panel } = setup()
    const inside = child(page, panel.id, 290, 50)
    const top = addTextSection(page, { x: 900, y: 900, width: 10, height: 10, content: 't' })
    expect(keepChildReachable(page, inside.id)).toBe(false)
    expect(keepChildReachable(page, top.id)).toBe(false)
    expect(inside.x).toBe(290)
  })
})

describe('adoption on drag release', () => {
  it('a section released with its centre inside a panel becomes its child', async () => {
    const { doc, page, panel } = setup()
    const text = addTextSection(page, { x: 450, y: 400, width: 40, height: 20, content: 't' })
    const wrapper = mountRenderer(doc, [text.id])
    await pointerDrag(wrapper, `[data-op-section="${text.id}"]`, -300, -250) // → 150, 150
    expect(text).toMatchObject({ parentId: panel.id, x: 50, y: 50 })
    wrapper.unmount()
  })

  it('a child released outside every panel becomes top-level at the same place', async () => {
    const { doc, page, panel } = setup()
    const text = addTextSection(page, {
      x: 50,
      y: 50,
      width: 40,
      height: 20,
      content: 't',
      parentId: panel.id,
    })
    const wrapper = mountRenderer(doc, [text.id])
    await pointerDrag(wrapper, `[data-op-section="${text.id}"]`, 400, 300) // → absolute 550, 450
    expect(text).toMatchObject({ parentId: null, x: 550, y: 450 })
    wrapper.unmount()
  })

  it('Alt at release keeps the parent and pulls the child back into reach', async () => {
    const { doc, page, panel } = setup()
    const text = addTextSection(page, {
      x: 50,
      y: 50,
      width: 40,
      height: 20,
      content: 't',
      parentId: panel.id,
    })
    const wrapper = mountRenderer(doc, [text.id])
    await pointerDrag(wrapper, `[data-op-section="${text.id}"]`, 400, 0, { altKey: true })
    expect(text).toMatchObject({ parentId: panel.id, x: 284, y: 50 })
    wrapper.unmount()
  })

  it('panels are never adopted', async () => {
    const { doc, page, panel } = setup()
    const other = addPanelSection(page, {
      x: 500,
      y: 500,
      width: 50,
      height: 50,
      borderStyle: 'ink',
    })
    const wrapper = mountRenderer(doc, [other.id])
    await pointerDrag(wrapper, `[data-op-section="${other.id}"]`, -350, -350)
    expect(other.parentId).toBeNull()
    expect(panel.parentId).toBeNull()
    wrapper.unmount()
  })

  it('a resize that leaves the child outside the panel pulls it back', async () => {
    const { doc, page, panel } = setup()
    // Box -30..10 overlaps the panel's left edge; shrinking it from the east leaves it outside.
    const text = addTextSection(page, {
      x: -30,
      y: 50,
      width: 40,
      height: 20,
      content: 't',
      parentId: panel.id,
    })
    const wrapper = mountRenderer(doc, [text.id])
    await pointerDrag(wrapper, `[data-op-resize="${text.id}"][data-op-resize-handle="e"]`, -25, 0)
    expect(text).toMatchObject({ parentId: panel.id, x: 0, width: 15 })
    wrapper.unmount()
  })

  it('a keyboard nudge that leaves the child outside the panel pulls it back', async () => {
    const { doc, page, panel } = setup()
    const text = addTextSection(page, {
      x: 295,
      y: 50,
      width: 40,
      height: 20,
      content: 't',
      parentId: panel.id,
    })
    const wrapper = mountRenderer(doc, [text.id])
    await wrapper
      .get('[data-op-renderer]')
      .trigger('keydown', { key: 'ArrowRight', ctrlKey: true, shiftKey: true })
    expect(text.x).toBe(284)
    wrapper.unmount()
  })
})

describe('panel unclipped while a child is dragged', () => {
  it('only while the drag has moved; restored on release and on Escape', async () => {
    const { doc, page, panel } = setup()
    const text = addTextSection(page, {
      x: 50,
      y: 50,
      width: 40,
      height: 20,
      content: 't',
      parentId: panel.id,
    })
    const other = addPanelSection(page, {
      x: 500,
      y: 500,
      width: 50,
      height: 50,
      borderStyle: 'ink',
    })
    const wrapper = mountRenderer(doc, [text.id])
    const panelEl = () => wrapper.get(`[data-op-section="${panel.id}"]`).element as HTMLElement
    const unclipped = () => panelEl().hasAttribute('data-op-drag-unclipped')

    await wrapper
      .get(`[data-op-section="${text.id}"]`)
      .trigger('pointerdown', { button: 0, clientX: 0, clientY: 0 })
    expect(unclipped()).toBe(false)
    await wrapper
      .get('[data-op-renderer]')
      .trigger('pointermove', { clientX: 5, clientY: 0, altKey: true })
    expect(unclipped()).toBe(true)
    expect(panelEl().style.overflow).toBe('visible')
    const otherEl = wrapper.get(`[data-op-section="${other.id}"]`).element as HTMLElement
    expect(otherEl.hasAttribute('data-op-drag-unclipped')).toBe(false)
    await wrapper.get('[data-op-renderer]').trigger('pointerup', { altKey: true })
    expect(unclipped()).toBe(false)
    expect(panelEl().style.overflow).toBe('hidden')

    await wrapper
      .get(`[data-op-section="${text.id}"]`)
      .trigger('pointerdown', { button: 0, clientX: 0, clientY: 0 })
    await wrapper.get('[data-op-renderer]').trigger('pointermove', { clientX: 5, clientY: 0 })
    expect(unclipped()).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(unclipped()).toBe(false)
    wrapper.unmount()
  })
})
