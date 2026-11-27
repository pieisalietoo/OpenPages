import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { applyLayoutPreset } from '../src/model/layout-presets'
import { detachPanelFromFlow, isPanelInFlow } from '../src/model/panel-flow'
import { addTextSection } from '../src/model/section'

type Vm = {
  selection: { selectedSectionIds: string[] }
  undo(): void
  focusPanelId: string | null
}

/** A 2×2 comic page (panels in reading order a, b / c, d) plus a free text. */
async function setup(locale: 'en' | 'it' = 'en') {
  const doc = reactive(createDocument({ title: 'Panels' })) as OpenPagesDocument
  const page = doc.pages[0]
  applyLayoutPreset(page, 'comic-2x2')
  const [a, b, c, d] = page.sections.map((s) => s.id)
  const text = addTextSection(page, { x: 10, y: 10, width: 50, height: 20, content: 't' })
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
  const vm = wrapper.vm as unknown as Vm
  const select = async (...ids: string[]) => {
    vm.selection.selectedSectionIds.splice(0, Infinity, ...ids)
    await flushPromises()
  }
  const tools = () =>
    wrapper.findAll('[data-op-panel-tool]').map((b) => b.attributes('data-op-panel-tool'))
  const click = async (tool: string) => {
    await wrapper.get(`[data-op-panel-tool="${tool}"]`).trigger('click')
    await flushPromises()
  }
  const panelIds = () => doc.pages[0].sections.filter((s) => s.type === 'panel').map((s) => s.id)
  return { doc, page: doc.pages[0], a, b, c, d, text, wrapper, vm, select, tools, click, panelIds }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('R8.2 panel tools', () => {
  it('single in-flow panel: split, add, remove, focus (no merge / attach)', async () => {
    const { a, wrapper, select, tools } = await setup()
    await select(a)
    expect(tools()).toEqual(['split-horizontal', 'split-vertical', 'add', 'remove', 'focus'])
    wrapper.unmount()
  })

  it('labels are translated', async () => {
    const { a, wrapper, select } = await setup('it')
    await select(a)
    expect(wrapper.get('[data-op-panel-tool="split-vertical"]').attributes('aria-label')).toBe(
      'Dividi in verticale',
    )
    wrapper.unmount()
  })

  it('not shown for a selection with non-panels', async () => {
    const { a, text, wrapper, select, tools } = await setup()
    await select(text.id)
    expect(tools()).toEqual([])
    await select(a, text.id)
    expect(tools()).toEqual([])
    wrapper.unmount()
  })

  it('split horizontal is one undo step', async () => {
    const { a, wrapper, vm, select, click, panelIds } = await setup()
    await select(a)
    await click('split-horizontal')
    expect(panelIds()).toHaveLength(5)
    vm.undo()
    await flushPromises()
    expect(panelIds()).toHaveLength(4)
    wrapper.unmount()
  })

  it('split vertical stacks the parts', async () => {
    const { a, page, wrapper, select, click } = await setup()
    await select(a)
    const before = page.sections.find((s) => s.id === a)
    const width = before?.width
    await click('split-vertical')
    const after = page.sections.find((s) => s.id === a)
    expect(after?.width).toBeCloseTo(width ?? 0)
    wrapper.unmount()
  })

  it('merge: enabled for adjacent panels only', async () => {
    const { a, b, d, wrapper, select, tools, click, panelIds } = await setup()
    await select(a, d)
    expect(tools()).toEqual(['merge'])
    expect(wrapper.get('[data-op-panel-tool="merge"]').attributes('disabled')).toBeDefined()
    await select(a, b)
    expect(wrapper.get('[data-op-panel-tool="merge"]').attributes('disabled')).toBeUndefined()
    await click('merge')
    expect(panelIds()).toHaveLength(3)
    wrapper.unmount()
  })

  it('add puts a new panel in the flow right after the selected one', async () => {
    const { a, page, wrapper, select, click, panelIds } = await setup()
    await select(a)
    const before = panelIds()
    await click('add')
    const added = panelIds().find((id) => !before.includes(id)) ?? ''
    expect(isPanelInFlow(page, added)).toBe(true)
    const reading = page.sections
      .filter((s) => s.type === 'panel')
      .sort((x, y) =>
        x.type === 'panel' && y.type === 'panel' ? x.readingIndex - y.readingIndex : 0,
      )
      .map((s) => s.id)
    expect(reading.slice(0, 2)).toEqual([a, added])
    wrapper.unmount()
  })

  it('remove deletes the panel', async () => {
    const { a, wrapper, select, click, panelIds } = await setup()
    await select(a)
    await click('remove')
    expect(panelIds()).not.toContain(a)
    wrapper.unmount()
  })

  it('a floating panel offers re-attach to the flow', async () => {
    const { a, page, wrapper, select, tools, click } = await setup()
    detachPanelFromFlow(page, a)
    await select(a)
    expect(tools()).toContain('attach')
    await click('attach')
    expect(isPanelInFlow(page, a)).toBe(true)
    wrapper.unmount()
  })

  it('focus enters panel focus; the tools hide while focused', async () => {
    const { a, wrapper, vm, select, tools, click } = await setup()
    await select(a)
    await click('focus')
    expect(vm.focusPanelId).toBe(a)
    await select(a)
    expect(tools()).toEqual([])
    wrapper.unmount()
  })
})
