import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { addPanelSection, addTextSection } from '../src/model/section'

/** Paint order (back → front): back, panel[c1, c2], front. */
async function setup(locale: 'en' | 'it' = 'en') {
  const doc = reactive(createDocument({ title: 'Layers' })) as OpenPagesDocument
  const page = doc.pages[0]
  const box = { width: 80, height: 30 }
  const back = addTextSection(page, { x: 0, y: 0, ...box, content: 'Back' })
  const panel = addPanelSection(page, {
    x: 100,
    y: 100,
    width: 200,
    height: 150,
    borderStyle: 'ink',
  })
  const c1 = addTextSection(page, { x: 5, y: 5, ...box, content: 'Child one', parentId: panel.id })
  const c2 = addTextSection(page, { x: 5, y: 50, ...box, content: 'Child two', parentId: panel.id })
  const front = addTextSection(page, { x: 0, y: 300, ...box, content: 'Front' })
  const wrapper = mount(OpenPagesEditor, {
    props: {
      modelValue: doc,
      locale,
      'onUpdate:modelValue': (value: OpenPagesDocument) => {
        void wrapper.setProps({ modelValue: value })
      },
    },
    attachTo: document.body,
  })
  await flushPromises()
  await wrapper.get('[data-op-tool="view.layers"]').trigger('click')
  const rows = () =>
    wrapper
      .findAll('[data-op-layer]')
      .map((r) => [r.attributes('data-op-layer'), r.attributes('data-op-layer-depth')])
  const act = async (id: string, action: string) => {
    await wrapper.get(`[data-op-layer="${id}"] [data-op-layer-action="${action}"]`).trigger('click')
    await flushPromises()
  }
  const order = () => doc.pages[0].sections.map((s) => s.id)
  const ids = { back: back.id, panel: panel.id, c1: c1.id, c2: c2.id, front: front.id }
  return { doc, ids, wrapper, rows, act, order }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('R8.3 layers panel', () => {
  it('lists front first, children indented right under their panel', async () => {
    const { ids, wrapper, rows } = await setup()
    expect(rows()).toEqual([
      [ids.front, '0'],
      [ids.panel, '0'],
      [ids.c2, '1'],
      [ids.c1, '1'],
      [ids.back, '0'],
    ])
    expect(wrapper.get(`[data-op-layer="${ids.c1}"]`).text()).toContain('Child one')
    wrapper.unmount()
  })

  it('clicking a row selects the section', async () => {
    const { ids, wrapper } = await setup()
    await wrapper.get(`[data-op-layer="${ids.c2}"] [data-op-layer-name]`).trigger('click')
    expect(wrapper.emitted('selectionChange')?.at(-1)).toEqual([[ids.c2]])
    expect(wrapper.get(`[data-op-layer="${ids.c2}"]`).classes()).toContain('is-selected')
    wrapper.unmount()
  })

  it('toggles visibility and lock', async () => {
    const { doc, ids, wrapper, act } = await setup()
    await act(ids.front, 'hide')
    await act(ids.c1, 'lock')
    const byId = (id: string) => doc.pages[0].sections.find((s) => s.id === id)
    expect([byId(ids.front)?.hidden, byId(ids.c1)?.locked]).toEqual([true, true])
    await act(ids.front, 'hide')
    expect(byId(ids.front)?.hidden).toBe(false)
    wrapper.unmount()
  })

  it('reorders among siblings only; ends are disabled', async () => {
    const { ids, wrapper, act, order } = await setup()
    const button = (id: string, action: string) =>
      wrapper.get(`[data-op-layer="${id}"] [data-op-layer-action="${action}"]`)
    expect(button(ids.c2, 'forward').attributes('disabled')).toBeDefined()
    expect(button(ids.c1, 'backward').attributes('disabled')).toBeDefined()
    expect(button(ids.front, 'forward').attributes('disabled')).toBeDefined()
    await act(ids.c1, 'forward')
    expect(order()).toEqual([ids.back, ids.panel, ids.c2, ids.c1, ids.front])
    await act(ids.back, 'forward')
    expect(order().filter((id) => id !== ids.c1 && id !== ids.c2)).toEqual([
      ids.panel,
      ids.back,
      ids.front,
    ])
    wrapper.unmount()
  })

  it('a layer action is one undo step', async () => {
    const { doc, ids, wrapper, act } = await setup()
    await act(ids.front, 'hide')
    ;(wrapper.vm as unknown as { undo(): void }).undo()
    await flushPromises()
    expect(doc.pages[0].sections.find((s) => s.id === ids.front)?.hidden).toBe(false)
    wrapper.unmount()
  })

  it('labels are translated', async () => {
    const { ids, wrapper } = await setup('it')
    expect(
      wrapper
        .get(`[data-op-layer="${ids.front}"] [data-op-layer-action="hide"]`)
        .attributes('aria-label'),
    ).toBe('Nascondi')
    wrapper.unmount()
  })
})
