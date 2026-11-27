import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { addPanelSection, addTextSection, groupSections, type Section } from '../src/model/section'

type Vm = { selection: { selectedSectionIds: string[] } }

/** Panel P at (300, 100) 200×200; texts a (10, 10) and b (100, 10), 40×20 each. */
async function setup() {
  const doc = reactive(createDocument({ title: 'Groups' })) as OpenPagesDocument
  const page = doc.pages[0]
  const panel = addPanelSection(page, {
    x: 300,
    y: 100,
    width: 200,
    height: 200,
    borderStyle: 'ink',
  })
  const box = { width: 40, height: 20 }
  const a = addTextSection(page, { x: 10, y: 10, ...box, content: 'a' })
  const b = addTextSection(page, { x: 100, y: 10, ...box, content: 'b' })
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
  const vm = wrapper.vm as unknown as Vm
  const sec = (id: string) => doc.pages[0].sections.find((s) => s.id === id) as Section
  const select = async (...ids: string[]) => {
    vm.selection.selectedSectionIds.splice(0, Infinity, ...ids)
    await flushPromises()
  }
  const root = () => wrapper.get('[data-op-renderer]')
  const down = async (id: string, init: PointerEventInit = {}) => {
    await wrapper
      .get(`[data-op-section="${id}"]`)
      .trigger('pointerdown', { button: 0, clientX: 0, clientY: 0, ...init })
    await flushPromises()
  }
  const drag = async (id: string, dx: number, dy: number, altKey = false) => {
    await down(id)
    // Shift: no snapping, so the delta is the pointer delta only.
    await root().trigger('pointermove', { clientX: dx, clientY: dy, altKey, shiftKey: true })
    await root().trigger('pointerup', { clientX: dx, clientY: dy, altKey, shiftKey: true })
    await flushPromises()
  }
  return { doc, page, panel, a, b, wrapper, vm, sec, select, down, drag, root }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('R8.4 groups and multi-selection drag', () => {
  it('clicking a group member selects the whole group', async () => {
    const { page, a, b, vm, down, wrapper } = await setup()
    groupSections(page, [a.id, b.id])
    await down(a.id)
    expect([...vm.selection.selectedSectionIds].sort()).toEqual([a.id, b.id].sort())
    wrapper.unmount()
  })

  it('pressing on an already-selected section keeps the multi-selection', async () => {
    const { a, b, vm, select, down, wrapper } = await setup()
    await select(a.id, b.id)
    await down(b.id)
    expect(vm.selection.selectedSectionIds).toEqual([a.id, b.id])
    wrapper.unmount()
  })

  it('dragging moves the whole multi-selection by the same delta', async () => {
    const { a, b, sec, select, drag, wrapper } = await setup()
    await select(a.id, b.id)
    await drag(b.id, 20, 30)
    expect([sec(a.id).x, sec(a.id).y, sec(b.id).x, sec(b.id).y]).toEqual([30, 40, 120, 40])
    wrapper.unmount()
  })

  it('a dragged group moves together without selecting first', async () => {
    const { page, a, b, sec, drag, wrapper } = await setup()
    groupSections(page, [a.id, b.id])
    await drag(a.id, 5, 5)
    expect([sec(a.id).x, sec(b.id).x]).toEqual([15, 105])
    wrapper.unmount()
  })

  it('on release each section is adopted / released by its own centre', async () => {
    const { panel, a, b, sec, select, drag, wrapper } = await setup()
    await select(a.id, b.id)
    // a's centre (30, 20) → (430, 120): inside the panel; b's (120, 20) → (520, 120): outside.
    await drag(b.id, 400, 100)
    expect([sec(a.id).parentId, sec(b.id).parentId]).toEqual([panel.id, null])
    wrapper.unmount()
  })

  it('Alt on release keeps every parent', async () => {
    const { a, b, sec, select, drag, wrapper } = await setup()
    await select(a.id, b.id)
    await drag(b.id, 400, 100, true)
    expect([sec(a.id).parentId, sec(b.id).parentId, sec(a.id).x]).toEqual([null, null, 410])
    wrapper.unmount()
  })

  it('a panel and its child selected together: the child moves once (with the panel)', async () => {
    const { page, panel, sec, select, drag, wrapper } = await setup()
    const child = addTextSection(page, {
      x: 10,
      y: 10,
      width: 40,
      height: 20,
      content: 'c',
      parentId: panel.id,
    })
    await flushPromises()
    await select(panel.id, child.id)
    await drag(panel.id, 10, 0)
    expect([sec(panel.id).x, sec(child.id).x, sec(child.id).parentId]).toEqual([310, 10, panel.id])
    wrapper.unmount()
  })

  it('Esc cancels the whole drag', async () => {
    const { a, b, sec, select, down, root, wrapper } = await setup()
    await select(a.id, b.id)
    await down(a.id)
    await root().trigger('pointermove', { clientX: 50, clientY: 50, shiftKey: true })
    expect(sec(b.id).x).toBe(150)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect([sec(a.id).x, sec(b.id).x]).toEqual([10, 100])
    wrapper.unmount()
  })

  it('ctrl+arrow nudges the whole selection; resize handles only for a single section', async () => {
    const { a, b, sec, select, root, wrapper } = await setup()
    await select(a.id, b.id)
    await root().trigger('keydown', { key: 'ArrowRight', ctrlKey: true })
    expect([sec(a.id).x, sec(b.id).x]).toEqual([11, 101])
    expect(wrapper.find('[data-op-resize]').exists()).toBe(false)
    wrapper.unmount()
  })
})
