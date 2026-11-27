import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick, toRaw } from 'vue'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDocument } from '../src/model/document'
import { createDocumentHistory } from '../src/model/document-history'
import { createHistory } from '../src/model/history'
import { createLayoutLibrary } from '../src/model/layouts'
import { type ApplyOpResult, createOpsSession, type DocumentOp } from '../src/model/ops'
import { addTextSection } from '../src/model/section'

function firstPage(doc: ReturnType<typeof createDocument>) {
  const page = doc.pages[0]
  if (!page) throw new Error('expected page')
  return page
}

describe('A+ keeps chrome selection', () => {
  it('keeps the selection stand-in after clicking A+', async () => {
    const doc = createDocument({ title: 'APlus' })
    const page = firstPage(doc)
    const section = addTextSection(page, {
      x: 10,
      y: 60,
      width: 200,
      height: 50,
      content: 'Hello World',
    })
    section.fontSize = 14
    const wrapper = mount(OpenPagesRenderer, {
      props: { document: doc, pageId: page.id, selectedSectionIds: [section.id] },
      attachTo: document.body,
    })
    await wrapper.get(`[data-op-section="${section.id}"]`).trigger('dblclick')
    await nextTick()
    const edit = wrapper.get('[data-op-text-edit]').element as HTMLElement
    const text = edit.firstChild
    if (!text || text.nodeType !== Node.TEXT_NODE) throw new Error('expected text')
    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, 5)
    document.getSelection()?.removeAllRanges()
    document.getSelection()?.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))

    await wrapper.get('[data-op-chrome-font-up]').trigger('mousedown')
    await wrapper.get('[data-op-chrome-font-up]').trigger('click')
    expect(edit.querySelector('[data-op-chrome-sel]')).toBeTruthy()
    expect(edit.querySelector('[data-op-chrome-sel]')?.textContent).toBe('Hello')
    expect(section.fontSize).toBe(14)
    expect(section.content).toMatch(/font-size:\s*16px/i)

    await wrapper.get('[data-op-chrome-font-up]').trigger('mousedown')
    await wrapper.get('[data-op-chrome-font-up]').trigger('click')
    expect(edit.querySelector('[data-op-chrome-sel]')?.textContent).toBe('Hello')
    expect(section.content).toMatch(/font-size:\s*18px/i)
    wrapper.unmount()
  })
})

describe('ESC cancels in-progress drag', () => {
  it('restores section position when Escape is pressed mid-drag', async () => {
    const doc = createDocument({ title: 'EscDrag' })
    const page = firstPage(doc)
    const section = addTextSection(page, {
      x: 40,
      y: 50,
      width: 80,
      height: 40,
      content: 'Drag',
    })
    const wrapper = mount(OpenPagesRenderer, {
      props: {
        document: doc,
        pageId: page.id,
        selectedSectionIds: [section.id],
        snapEnabled: false,
      },
      attachTo: document.body,
    })
    await wrapper.get(`[data-op-section="${section.id}"]`).trigger('pointerdown', {
      button: 0,
      clientX: 40,
      clientY: 50,
    })
    await wrapper.get('[data-op-renderer]').trigger('pointermove', {
      clientX: 120,
      clientY: 90,
    })
    expect(section.x).not.toBe(40)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(section.x).toBe(40)
    expect(section.y).toBe(50)
    expect(wrapper.find('[data-op-snap-guide]').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('document history', () => {
  it('undoes and redoes snapshots with a bounded stack', () => {
    const history = createHistory({ limit: 3 })
    history.push('a')
    history.push('b')
    history.push('c')
    history.push('d')
    history.push('e')
    expect(history.undo()).toBe('d')
    expect(history.undo()).toBe('c')
    expect(history.undo()).toBe('b')
    expect(history.undo()).toBeNull()
    expect(history.redo()).toBe('c')
    history.push('x')
    expect(history.redo()).toBeNull()
    expect(history.undo()).toBe('c')
  })

  it('supports Ctrl+Z and Ctrl+Y in the editor', async () => {
    const doc = createDocument({ title: 'Undo' })
    const page = firstPage(doc)
    const section = addTextSection(page, {
      x: 10,
      y: 10,
      width: 100,
      height: 40,
      content: 'Hi',
    })
    const wrapper = mount(OpenPagesEditor, {
      props: {
        modelValue: doc,
        'onUpdate:modelValue': (value: typeof doc) => {
          void wrapper.setProps({ modelValue: value })
        },
      },
      attachTo: document.body,
    })
    await nextTick()

    await wrapper.get(`[data-op-section="${section.id}"]`).trigger('pointerdown', {
      button: 0,
      clientX: 10,
      clientY: 10,
    })
    await wrapper.get('[data-op-renderer]').trigger('keydown', {
      key: 'ArrowRight',
      ctrlKey: true,
    })
    expect(wrapper.props('modelValue').pages[0]?.sections[0]?.x).toBe(11)

    wrapper
      .get('[data-op-editor]')
      .element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, composed: true }),
      )
    await nextTick()
    expect(wrapper.props('modelValue').pages[0]?.sections[0]?.x).toBe(10)

    wrapper
      .get('[data-op-editor]')
      .element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true, composed: true }),
      )
    await nextTick()
    expect(wrapper.props('modelValue').pages[0]?.sections[0]?.x).toBe(11)
    wrapper.unmount()
  })

  it('resets the stack so undo cannot leave the new present', () => {
    const history = createHistory({ limit: 10 })
    history.push('a')
    history.push('b')
    history.reset('layout-b')
    expect(history.canUndo()).toBe(false)
    expect(history.undo()).toBeNull()
    history.push('layout-b-edit')
    expect(history.undo()).toBe('layout-b')
    expect(history.canUndo()).toBe(false)
  })

  it('Ctrl+Z after layout select + one edit stays on the selected layout', async () => {
    const blank = createDocument({ title: 'Blank' })
    addTextSection(firstPage(blank), {
      x: 5,
      y: 5,
      width: 80,
      height: 30,
      content: 'Blank text',
    })
    const feature = createDocument({ title: 'Feature Lab' })
    const featureSection = addTextSection(firstPage(feature), {
      x: 20,
      y: 20,
      width: 100,
      height: 40,
      content: 'Feature text',
    })
    const layouts = createLayoutLibrary({
      layouts: [
        { name: 'Blank', document: blank },
        { name: 'Feature', document: feature },
      ],
      activeName: 'Blank',
    })

    const wrapper = mount(OpenPagesEditor, {
      props: {
        modelValue: blank,
        layoutLibrary: layouts,
        'onUpdate:modelValue': (value: typeof blank) => {
          void wrapper.setProps({ modelValue: value })
        },
      },
      attachTo: document.body,
    })
    await nextTick()

    await wrapper.get('[data-op-tool="layout.select"]').trigger('click')
    await wrapper.get('[data-op-layout="Feature"]').trigger('click')
    await nextTick()
    expect(wrapper.props('modelValue').meta.title).toBe('Feature Lab')
    expect(layouts.getActive()?.name).toBe('Feature')

    const sectionId = featureSection.id
    const xBefore = wrapper
      .props('modelValue')
      .pages[0]?.sections.find((s) => s.id === sectionId)?.x
    expect(xBefore).toBe(20)

    await wrapper.get(`[data-op-section="${sectionId}"]`).trigger('pointerdown', {
      button: 0,
      clientX: 20,
      clientY: 20,
    })
    await wrapper.get('[data-op-renderer]').trigger('keydown', {
      key: 'ArrowRight',
      ctrlKey: true,
    })
    expect(wrapper.props('modelValue').pages[0]?.sections.find((s) => s.id === sectionId)?.x).toBe(
      21,
    )

    wrapper
      .get('[data-op-editor]')
      .element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, composed: true }),
      )
    await nextTick()

    expect(layouts.getActive()?.name).toBe('Feature')
    expect(wrapper.props('modelValue').meta.title).toBe('Feature Lab')
    expect(wrapper.props('modelValue').pages[0]?.sections.find((s) => s.id === sectionId)?.x).toBe(
      20,
    )
    expect(wrapper.props('modelValue').meta.title).not.toBe('Blank')
    wrapper.unmount()
  })
})

describe('R6.2 one history for editor and host', () => {
  type EditorVm = {
    undo(): void
    redo(): void
    canUndo(): boolean
    canRedo(): boolean
    applyOps(ops: DocumentOp[]): ApplyOpResult[]
    selection: { selectedSectionIds: string[] }
  }

  function setup(extra: Record<string, unknown> = {}) {
    const doc = createDocument({ title: 'Shared' })
    const page = firstPage(doc)
    const section = addTextSection(page, { x: 10, y: 10, width: 100, height: 40, content: 'Hi' })
    const wrapper = mount(OpenPagesEditor, {
      props: {
        modelValue: doc,
        'onUpdate:modelValue': (value: typeof doc) => {
          void wrapper.setProps({ modelValue: value })
        },
        ...extra,
      },
      attachTo: document.body,
    })
    return { doc, page, section, wrapper, vm: wrapper.vm as unknown as EditorVm }
  }

  async function nudge(wrapper: ReturnType<typeof setup>['wrapper'], id: string) {
    await wrapper
      .get(`[data-op-section="${id}"]`)
      .trigger('pointerdown', { button: 0, clientX: 10, clientY: 10 })
    await wrapper.get('[data-op-renderer]').trigger('keydown', { key: 'ArrowRight', ctrlKey: true })
  }

  const addPanel = (pageId: string): DocumentOp => ({
    type: 'addPanel',
    pageId,
    x: 0,
    y: 300,
    width: 50,
    height: 50,
  })

  it('editor applyOps and a UI change undo in reverse order, in place', async () => {
    const { doc, page, section, wrapper, vm } = setup()
    await nextTick()
    expect(vm.applyOps([addPanel(page.id)]).every((r) => r.ok)).toBe(true)
    await nudge(wrapper, section.id)
    expect([page.sections.length, section.x]).toEqual([2, 11])
    vm.undo()
    await nextTick()
    expect(toRaw(wrapper.props('modelValue'))).toBe(doc)
    expect(doc.pages[0].sections.map((s) => [s.type, s.x])).toEqual([
      ['text', 10],
      ['panel', 0],
    ])
    vm.undo()
    await nextTick()
    expect(doc.pages[0].sections.map((s) => s.type)).toEqual(['text'])
    expect(vm.canUndo()).toBe(false)
    wrapper.unmount()
  })

  it('a host DocumentHistory shared with createOpsSession is one stack', async () => {
    const doc = createDocument({ title: 'Host' })
    const page = firstPage(doc)
    const section = addTextSection(page, { x: 10, y: 10, width: 100, height: 40, content: 'Hi' })
    const history = createDocumentHistory(doc)
    const session = createOpsSession(doc, { history })
    const wrapper = mount(OpenPagesEditor, {
      props: { modelValue: doc, history },
      attachTo: document.body,
    })
    await nextTick()
    session.apply(addPanel(page.id))
    await nudge(wrapper, section.id)
    session.undo()
    expect(doc.pages[0].sections.map((s) => [s.type, s.x])).toEqual([
      ['text', 10],
      ['panel', 0],
    ])
    ;(wrapper.vm as unknown as EditorVm).undo()
    expect(doc.pages[0].sections).toHaveLength(1)
    expect(history.canUndo()).toBe(false)
    wrapper.unmount()
  })

  it('emits historyChange with the stack state', async () => {
    const { section, wrapper, vm } = setup()
    await nextTick()
    await nudge(wrapper, section.id)
    expect(wrapper.emitted('historyChange')?.at(-1)).toEqual([{ canUndo: true, canRedo: false }])
    vm.undo()
    expect(wrapper.emitted('historyChange')?.at(-1)).toEqual([{ canUndo: false, canRedo: true }])
    wrapper.unmount()
  })

  it('undo keeps the selected ids that still exist', async () => {
    const { page, section, wrapper, vm } = setup()
    await nextTick()
    await nudge(wrapper, section.id)
    vm.undo()
    await nextTick()
    expect(vm.selection.selectedSectionIds).toEqual([section.id])
    vm.redo()
    const [result] = vm.applyOps([addPanel(page.id)])
    const panelId = result.ok && 'section' in result ? result.section.id : ''
    vm.selection.selectedSectionIds.splice(0, Infinity, section.id, panelId)
    vm.undo()
    await nextTick()
    expect(vm.selection.selectedSectionIds).toEqual([section.id])
    wrapper.unmount()
  })

  it('replacing the model resets the history', async () => {
    const { section, wrapper, vm } = setup()
    await nextTick()
    await nudge(wrapper, section.id)
    expect(vm.canUndo()).toBe(true)
    await wrapper.setProps({ modelValue: createDocument({ title: 'New' }) })
    expect(vm.canUndo()).toBe(false)
    wrapper.unmount()
  })

  it('a snapshot that fails to restore shows the error message and keeps the document', async () => {
    const doc = createDocument({ title: 'Broken' })
    const real = createDocumentHistory(doc)
    const history = {
      ...real,
      undo: () => {
        throw new Error('bad snapshot')
      },
    }
    const { section, wrapper, vm } = setup({ history })
    await nextTick()
    await nudge(wrapper, section.id)
    vm.undo()
    await nextTick()
    expect(section.x).toBe(11)
    expect(wrapper.get('[data-op-error]').text()).toContain('Undo')
    wrapper.unmount()
  })
})
