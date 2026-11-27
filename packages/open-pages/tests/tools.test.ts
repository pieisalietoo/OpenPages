import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { createDocument } from '../src/model/document'
import { addSectionToPage, type BalloonSection, type Section } from '../src/model/section'
import { visibleSelectionTools } from '../src/tooling/selection-tools'
import { BUILTIN_TOOLS, createToolController } from '../src/tooling/tools'

describe('tool controller', () => {
  it('lists builtin document and selection tools enabled by default', () => {
    const tools = createToolController()
    const ids = tools.list().map((t) => t.id)
    expect(ids).toContain('layout.select')
    expect(ids).toContain('layout.save')
    expect(ids).toContain('layout.exportJson')
    expect(ids).toContain('layout.importJson')
    expect(ids).toContain('fonts.manage')
    expect(ids).toContain('export.print')
    expect(ids).toContain('export.png')
    expect(ids).toContain('export.pdf')
    expect(ids).toContain('section.lock')
    expect(ids).toContain('section.runaround')
    expect(ids).toContain('section.hide')
    expect(ids).toContain('section.duplicate')
    expect(ids).toContain('section.delete')
    expect(ids).toContain('section.zForward')
    expect(BUILTIN_TOOLS.length).toBeGreaterThanOrEqual(10)
  })

  it('filters by scope for toolbar rows', () => {
    const tools = createToolController()
    expect(tools.list('document').every((t) => t.scope === 'document')).toBe(true)
    expect(tools.list('selection').every((t) => t.scope === 'selection')).toBe(true)
  })

  it('hides disabled tools from list but keeps them in listAll', () => {
    const tools = createToolController()
    tools.setEnabled('export.pdf', false)
    expect(tools.list().some((t) => t.id === 'export.pdf')).toBe(false)
    expect(tools.listAll().find((t) => t.id === 'export.pdf')?.enabled).toBe(false)
    expect(tools.isEnabled('export.pdf')).toBe(false)
  })

  it('emits toolChange when enablement flips', () => {
    const tools = createToolController()
    const onChange = vi.fn()
    const off = tools.on('toolChange', onChange)
    tools.setEnabled('layout.save', false)
    expect(onChange).toHaveBeenCalledWith({
      id: 'layout.save',
      enabled: false,
    })
    off()
    tools.setEnabled('layout.save', true)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('activate invokes tool and emits toolActivate for external hosts', () => {
    const tools = createToolController()
    const onActivate = vi.fn()
    tools.on('toolActivate', onActivate)
    tools.activate('export.print', { pageId: 'p1' })
    expect(onActivate).toHaveBeenCalledWith({
      id: 'export.print',
      payload: { pageId: 'p1' },
    })
  })

  it('activate on disabled tool is a no-op', () => {
    const tools = createToolController()
    const onActivate = vi.fn()
    tools.on('toolActivate', onActivate)
    tools.setEnabled('export.png', false)
    tools.activate('export.png')
    expect(onActivate).not.toHaveBeenCalled()
  })

  it('accepts initialEnabled overrides from the host', () => {
    const tools = createToolController({
      initialEnabled: { 'export.pdf': false, 'section.delete': false },
    })
    expect(tools.isEnabled('export.pdf')).toBe(false)
    expect(tools.isEnabled('section.delete')).toBe(false)
    expect(tools.isEnabled('layout.select')).toBe(true)
  })
})

describe('R7.4 tool visibility per text-like type', () => {
  const HEADLINE_MINUS_RUNAROUND = [
    'section.font',
    'section.columns',
    'section.duplicate',
    'section.style',
    'section.lock',
    'section.hide',
    'section.delete',
    'section.zForward',
    'section.zBack',
    'section.zFront',
    'section.zBottom',
  ]
  const ids = (section: Section) =>
    visibleSelectionTools(createToolController().list('selection'), [section])
      .map((t) => t.id)
      .sort()

  it('balloon, pull-quote, byline, folio: the headline tools without runaround', () => {
    const page = createDocument({ title: 'T' }).pages[0]
    for (const type of ['balloon', 'pull-quote', 'byline', 'folio'] as const) {
      expect([type, ids(addSectionToPage(page, type))]).toEqual([
        type,
        [...HEADLINE_MINUS_RUNAROUND].sort(),
      ])
    }
  })

  it('rule: duplicate, style and z-order', () => {
    const page = createDocument({ title: 'T' }).pages[0]
    expect(ids(addSectionToPage(page, 'rule'))).toEqual(
      [
        'section.duplicate',
        'section.style',
        'section.zForward',
        'section.zBack',
        'section.zFront',
        'section.zBottom',
      ].sort(),
    )
  })
})

describe('R7.4 balloon shape / tail controls', () => {
  it('the style popover changes the balloon shape and tail', async () => {
    const doc = reactive(createDocument({ title: 'B' }))
    const page = doc.pages[0]
    addSectionToPage(page, 'balloon')
    const balloon = page.sections[0] as BalloonSection
    const wrapper = mount(OpenPagesEditor, { props: { modelValue: doc }, attachTo: document.body })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
      selection: { selectedSectionIds: string[] }
      activateTool(id: string): void
    }
    vm.selection.selectedSectionIds.push(balloon.id)
    await flushPromises()
    await wrapper.get('[data-op-tool="section.style"]').trigger('click')
    const shape = wrapper.get('[data-op-balloon-shape]')
    expect(shape.findAll('option').map((o) => o.text())).toEqual(['Ellipse', 'Rounded', 'Cloud'])
    await shape.setValue('cloud')
    await wrapper.get('[data-op-balloon-style]').setValue('thought')
    expect([balloon.balloonShape, balloon.balloonStyle]).toEqual(['cloud', 'thought'])
    expect(wrapper.emitted('update:modelValue')).toBeTruthy()
    wrapper.unmount()
  })

  it('shape / tail controls are only shown for balloons', async () => {
    const doc = reactive(createDocument({ title: 'B' }))
    const quote = addSectionToPage(doc.pages[0], 'pull-quote')
    const wrapper = mount(OpenPagesEditor, { props: { modelValue: doc }, attachTo: document.body })
    await flushPromises()
    ;(
      wrapper.vm as unknown as { selection: { selectedSectionIds: string[] } }
    ).selection.selectedSectionIds.push(quote.id)
    await flushPromises()
    await wrapper.get('[data-op-tool="section.style"]').trigger('click')
    expect(wrapper.find('[data-op-balloon-shape]').exists()).toBe(false)
    wrapper.unmount()
  })
})
