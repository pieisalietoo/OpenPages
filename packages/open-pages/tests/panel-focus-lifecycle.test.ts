import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { applyOps } from '../src/model/ops'
import { addBlankPage } from '../src/model/pages'
import { addPanelSection, addTextSection, type Section } from '../src/model/section'

type Vm = {
  enterPanelFocus(id: string): void
  exitPanelFocus(): void
  activateTool(id: string): void
  addSection(type: string): Section | null
  focusPanelId: string | null
  selection: { selectedSectionIds: string[] }
}

function makeDoc() {
  const doc = reactive(createDocument({ title: 'Life' })) as OpenPagesDocument
  const page = doc.pages[0]
  const panel = addPanelSection(page, { x: 50, y: 50, width: 300, height: 200, borderStyle: 'ink' })
  addTextSection(page, { x: 10, y: 10, width: 80, height: 30, content: 'c', parentId: panel.id })
  return { doc, page, panel }
}

async function mountEditor(doc: OpenPagesDocument) {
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
  return { wrapper, vm: wrapper.vm as unknown as Vm }
}

async function key(
  wrapper: Awaited<ReturnType<typeof mountEditor>>['wrapper'],
  init: KeyboardEventInit,
) {
  wrapper
    .get('[data-op-renderer]')
    .element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, composed: true, ...init }))
  await flushPromises()
}

const exits = (wrapper: Awaited<ReturnType<typeof mountEditor>>['wrapper']) =>
  wrapper.emitted('panel-focus-exit')?.length ?? 0

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('R5.3 Esc chain ends in exit-focus', () => {
  it('popover, then selection, then focus', async () => {
    const { doc, panel } = makeDoc()
    const { wrapper, vm } = await mountEditor(doc)
    vm.enterPanelFocus(panel.id)
    await flushPromises()
    vm.activateTool('section.style')
    await flushPromises()
    await key(wrapper, { key: 'Escape' })
    expect([vm.selection.selectedSectionIds, vm.focusPanelId]).toEqual([[panel.id], panel.id])
    await key(wrapper, { key: 'Escape' })
    expect([vm.selection.selectedSectionIds, vm.focusPanelId]).toEqual([[], panel.id])
    await key(wrapper, { key: 'Escape' })
    expect(vm.focusPanelId).toBeNull()
    expect(exits(wrapper)).toBe(1)
    wrapper.unmount()
  })
})

describe('R5.3 focus ends when its context goes away', () => {
  it('changing page exits once', async () => {
    const { doc, panel } = makeDoc()
    addBlankPage(doc, 0)
    const { wrapper, vm } = await mountEditor(doc)
    vm.enterPanelFocus(panel.id)
    await flushPromises()
    await wrapper.get('[data-op-page-next]').trigger('click')
    await flushPromises()
    expect(vm.focusPanelId).toBeNull()
    expect(exits(wrapper)).toBe(1)
    wrapper.unmount()
  })

  it('removing the panel through applyOps exits once and clears its selection', async () => {
    const { doc, page, panel } = makeDoc()
    const { wrapper, vm } = await mountEditor(doc)
    vm.enterPanelFocus(panel.id)
    await flushPromises()
    applyOps(doc, [{ type: 'removeSection', pageId: page.id, sectionId: panel.id }])
    await flushPromises()
    expect(vm.focusPanelId).toBeNull()
    expect(vm.selection.selectedSectionIds).toEqual([])
    expect(exits(wrapper)).toBe(1)
    wrapper.unmount()
  })

  it('undoing the panel creation exits once', async () => {
    const doc = createDocument({ title: 'Undo' })
    const { wrapper, vm } = await mountEditor(doc)
    const panel = vm.addSection('panel')
    if (!panel) throw new Error('panel')
    await flushPromises()
    vm.enterPanelFocus(panel.id)
    await flushPromises()
    await key(wrapper, { key: 'z', ctrlKey: true })
    expect(vm.focusPanelId).toBeNull()
    expect(exits(wrapper)).toBe(1)
    wrapper.unmount()
  })

  it('replacing the document exits once', async () => {
    const { doc, panel } = makeDoc()
    const { wrapper, vm } = await mountEditor(doc)
    vm.enterPanelFocus(panel.id)
    await flushPromises()
    await wrapper.setProps({ modelValue: createDocument({ title: 'Other' }) })
    await flushPromises()
    expect(vm.focusPanelId).toBeNull()
    expect(exits(wrapper)).toBe(1)
    wrapper.unmount()
  })

  it('exiting clears a selection made only of the panel and its children', async () => {
    const { doc, panel } = makeDoc()
    const { wrapper, vm } = await mountEditor(doc)
    vm.enterPanelFocus(panel.id)
    await flushPromises()
    vm.exitPanelFocus()
    expect(vm.selection.selectedSectionIds).toEqual([])
    wrapper.unmount()
  })
})

describe('R5.1 focus viewport follows the canvas', () => {
  it('a canvas resize re-frames the panel', async () => {
    let notify = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          notify = callback
        }
        observe() {}
        disconnect() {}
      },
    )
    const { doc, panel } = makeDoc()
    const { wrapper, vm } = await mountEditor(doc)
    const canvas = wrapper.get('[data-op-panel-focus-canvas]').element as HTMLElement
    const size = { width: 800, height: 600 }
    canvas.getBoundingClientRect = () => ({
      ...size,
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: size.width,
      bottom: size.height,
      toJSON: () => ({}),
    })
    vm.enterPanelFocus(panel.id)
    await flushPromises()
    const stage = () => wrapper.get('.op-editor-canvas-stage').attributes('style') ?? ''
    const before = stage()
    size.width = 400
    size.height = 300
    notify()
    await flushPromises()
    expect(stage()).not.toBe(before)
    wrapper.unmount()
  })
})
