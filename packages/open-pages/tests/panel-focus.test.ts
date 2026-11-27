import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDocument } from '../src/model/document'
import { applyLayoutPreset } from '../src/model/layout-presets'
import {
  canEditGeometryWhileFocused,
  canSelectWhileFocused,
  canvasTransformForPanelFocus,
  pagePointToPanelLocal,
} from '../src/model/panel-focus'
import { addPanelSection, addTextSection, type Section } from '../src/model/section'

/** Panel A (focused) with child C; panel B; free section F. */
function fixture() {
  const doc = createDocument({ title: 'Focus' })
  const page = doc.pages[0]
  const a = addPanelSection(page, { x: 50, y: 50, width: 300, height: 200, borderStyle: 'ink' })
  const b = addPanelSection(page, { x: 400, y: 50, width: 300, height: 200, borderStyle: 'ink' })
  const c = addTextSection(page, {
    x: 20,
    y: 20,
    width: 100,
    height: 40,
    content: 'c',
    parentId: a.id,
  })
  const f = addTextSection(page, { x: 50, y: 400, width: 100, height: 40, content: 'f' })
  return { doc, page, a, b, c, f }
}

describe('A3 panel focus math', () => {
  it('maps page coords to panel-local origin', () => {
    const panel = { x: 40, y: 80, width: 200, height: 160 }
    expect(pagePointToPanelLocal(40, 80, panel)).toEqual({ x: 0, y: 0 })
    expect(pagePointToPanelLocal(60, 100, panel)).toEqual({ x: 20, y: 20 })
  })

  it('builds a scale+translate transform that frames the panel', () => {
    const page = createDocument({ title: 'F' }).pages[0]
    applyLayoutPreset(page, 'comic-2x2')
    const panel = page.sections.find((s) => s.type === 'panel')
    if (!panel) throw new Error('panel')
    const t = canvasTransformForPanelFocus(page, panel, { width: 800, height: 600 })
    expect(t.scale).toBeGreaterThan(1)
    expect(t.transform).toContain('scale(')
    expect(t.transform).toContain('translate(')
  })
})

describe('R5.2 focus guards', () => {
  it('selectable while focused: the panel and its children only', () => {
    const { page, a, b, c, f } = fixture()
    expect(canSelectWhileFocused(page, null, b.id)).toBe(true)
    expect(canSelectWhileFocused(page, a.id, a.id)).toBe(true)
    expect(canSelectWhileFocused(page, a.id, c.id)).toBe(true)
    expect(canSelectWhileFocused(page, a.id, b.id)).toBe(false)
    expect(canSelectWhileFocused(page, a.id, f.id)).toBe(false)
  })

  it('geometry editable while focused: children only', () => {
    const { page, a, b, c } = fixture()
    expect(canEditGeometryWhileFocused(page, null, a.id)).toBe(true)
    expect(canEditGeometryWhileFocused(page, a.id, a.id)).toBe(false)
    expect(canEditGeometryWhileFocused(page, a.id, c.id)).toBe(true)
    expect(canEditGeometryWhileFocused(page, a.id, b.id)).toBe(false)
  })
})

describe('R5.2 renderer while focused', () => {
  function mountRenderer() {
    const fx = fixture()
    const wrapper = mount(OpenPagesRenderer, {
      props: {
        document: fx.doc,
        pageId: fx.page.id,
        selectedSectionIds: [] as string[],
        focusPanelId: fx.a.id,
        snapEnabled: false,
      },
      attachTo: document.body,
    })
    return { ...fx, wrapper }
  }

  async function drag(
    wrapper: ReturnType<typeof mountRenderer>['wrapper'],
    section: Section,
    dx: number,
    dy = 0,
  ) {
    await wrapper
      .get(`[data-op-section="${section.id}"]`)
      .trigger('pointerdown', { button: 0, clientX: 0, clientY: 0 })
    const root = wrapper.get('[data-op-renderer]')
    await root.trigger('pointermove', { clientX: dx, clientY: dy })
    await root.trigger('pointerup', { clientX: dx, clientY: dy })
  }

  it('ignores pointerdown on sections outside the focused panel', async () => {
    const { b, f, wrapper } = mountRenderer()
    await drag(wrapper, b, 30)
    await drag(wrapper, f, 30)
    await wrapper.get(`[data-op-section="${f.id}"]`).trigger('dblclick')
    expect(wrapper.emitted('select')).toBeUndefined()
    expect(wrapper.emitted('editingChange')).toBeUndefined()
    expect([b.x, f.x]).toEqual([400, 50])
    wrapper.unmount()
  })

  it('the focused panel is selectable but does not move and has no resize handles', async () => {
    const { a, wrapper } = mountRenderer()
    await drag(wrapper, a, 30)
    expect(wrapper.emitted('select')?.[0]?.[0]).toBe(a.id)
    expect(a.x).toBe(50)
    await wrapper.setProps({ selectedSectionIds: [a.id] })
    expect(wrapper.find(`[data-op-resize="${a.id}"]`).exists()).toBe(false)
    wrapper.unmount()
  })

  it('a child dragged outside the panel stays its child (adoption off)', async () => {
    const { a, c, wrapper } = mountRenderer()
    await drag(wrapper, c, 0, 300)
    expect(c.parentId).toBe(a.id)
    expect(c.y).toBe(184) // kept reachable inside the panel (R3), not released

    wrapper.unmount()
  })

  it('ctrl+arrow does not nudge the focused panel', async () => {
    const { a, wrapper } = mountRenderer()
    await wrapper.setProps({ selectedSectionIds: [a.id] })
    await wrapper.get('[data-op-renderer]').trigger('keydown', { key: 'ArrowRight', ctrlKey: true })
    expect(a.x).toBe(50)
    wrapper.unmount()
  })
})

describe('R5.2 editor while focused', () => {
  async function mountEditor() {
    const fx = fixture()
    const wrapper = mount(OpenPagesEditor, { props: { modelValue: fx.doc } })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      enterPanelFocus(id: string): void
      activateTool(id: string): void
      addSection(type: string, options?: { x?: number; y?: number }): Section | null
    }
    vm.enterPanelFocus(fx.a.id)
    await flushPromises()
    return { ...fx, wrapper, vm }
  }

  it('delete / duplicate / lock / hide / z-order skip the focused panel', async () => {
    const { page, a, vm } = await mountEditor()
    const order = page.sections.map((s) => s.id)
    for (const tool of [
      'section.duplicate',
      'section.lock',
      'section.hide',
      'section.zFront',
      'section.delete',
    ]) {
      vm.activateTool(tool)
      await flushPromises()
      expect([tool, page.sections.map((s) => s.id)]).toEqual([tool, order])
      expect([tool, a.locked, a.hidden]).toEqual([tool, false, false])
    }
  })

  it('addSection while focused creates a child at panel-local coords', async () => {
    const { a, vm } = await mountEditor()
    const placed = vm.addSection('text')
    expect([placed?.parentId, placed?.x, placed?.y]).toEqual([a.id, 8, 8])
    const given = vm.addSection('image', { x: 30, y: 40 })
    expect([given?.parentId, given?.x, given?.y]).toEqual([a.id, 30, 40])
  })

  it('a panel cannot be added while focused (panels do not nest)', async () => {
    const { page, vm } = await mountEditor()
    const count = page.sections.length
    expect(vm.addSection('panel')).toBeNull()
    expect(page.sections.length).toBe(count)
  })

  it('entering another panel exits the first one (event), then enters', async () => {
    const { a, b, wrapper, vm } = await mountEditor()
    vm.enterPanelFocus(b.id)
    await flushPromises()
    expect(wrapper.emitted('panel-focus-exit')).toEqual([[{ panelId: a.id }]])
    expect(wrapper.emitted('panel-focus-enter')?.at(-1)).toEqual([{ panelId: b.id }])
  })

  it('enter / exit emit events and toggle the exit chrome', async () => {
    const { a, wrapper } = await mountEditor()
    expect(wrapper.emitted('panel-focus-enter')?.at(-1)?.[0]).toEqual({ panelId: a.id })
    expect(wrapper.find('[data-op-panel-focus-bar]').exists()).toBe(true)
    await wrapper.get('[data-op-panel-focus-exit]').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('panel-focus-exit')?.at(-1)?.[0]).toEqual({ panelId: a.id })
    expect(wrapper.find('[data-op-panel-focus-bar]').exists()).toBe(false)
  })
})
