import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDocument, parseDocument, serializeDocument } from '../src/model/document'
import { applyLayoutPreset } from '../src/model/layout-presets'
import { addPanelSection, addTextSection, type PanelSection } from '../src/model/section'

function firstPage(doc: ReturnType<typeof createDocument>) {
  const page = doc.pages[0]
  if (!page) throw new Error('expected a page')
  return page
}

describe('A2 panel viewport clip', () => {
  it('new panels default clipContent true', () => {
    const page = firstPage(createDocument({ title: 'Clip' }))
    const panel = addPanelSection(page, {
      x: 0,
      y: 0,
      width: 100,
      height: 80,
      borderStyle: 'ink',
    })
    expect(panel.clipContent).toBe(true)
    const preset = applyLayoutPreset(page, 'comic-2x2')
    expect(
      preset.filter((s): s is PanelSection => s.type === 'panel').every((p) => p.clipContent),
    ).toBe(true)
  })

  it('clipContent false round-trips; omitted field migrates to true', () => {
    const doc = createDocument({ title: 'Clip' })
    const page = firstPage(doc)
    const panel = addPanelSection(page, {
      x: 0,
      y: 0,
      width: 100,
      height: 80,
      borderStyle: 'ink',
      clipContent: false,
    })
    expect(panel.clipContent).toBe(false)
    const again = parseDocument(serializeDocument(doc))
    const parsed = again.pages[0]?.sections.find((s): s is PanelSection => s.type === 'panel')
    expect(parsed?.clipContent).toBe(false)

    const raw = JSON.parse(serializeDocument(doc)) as {
      pages: Array<{ sections: Array<Record<string, unknown>> }>
    }
    const section = raw.pages[0]?.sections[0]
    if (!section) throw new Error('expected section')
    delete section.clipContent
    const migrated = parseDocument(JSON.stringify(raw))
    const migratedPanel = migrated.pages[0]?.sections[0] as PanelSection
    expect(migratedPanel.clipContent).toBe(true)
  })
})

describe('R3 panel children render inside the panel', () => {
  function setup() {
    const doc = createDocument({ title: 'Nest' })
    const page = firstPage(doc)
    const panel = addPanelSection(page, {
      x: 100,
      y: 100,
      width: 200,
      height: 150,
      borderStyle: 'ink',
    })
    panel.borderWidth = 3
    const child = addTextSection(page, {
      x: 150,
      y: 50,
      width: 150,
      height: 50,
      content: 'Child',
      parentId: panel.id,
    })
    const top = addTextSection(page, { x: 10, y: 10, width: 50, height: 20, content: 'Top' })
    const mountIt = () =>
      mount(OpenPagesRenderer, {
        props: { document: doc, pageId: page.id },
        attachTo: document.body,
      })
    return { panel, child, top, mountIt }
  }

  it('nests the child node in the panel node with the border offset', () => {
    const { panel, child, top, mountIt } = setup()
    const wrapper = mountIt()
    const panelEl = wrapper.get(`[data-op-section="${panel.id}"]`).element
    const childEl = wrapper.get(`[data-op-section="${child.id}"]`).element as HTMLElement
    expect(panelEl.contains(childEl)).toBe(true)
    expect(childEl.style.left).toBe('147px')
    expect(childEl.style.top).toBe('47px')
    expect(panelEl.contains(wrapper.get(`[data-op-section="${top.id}"]`).element)).toBe(false)
    expect(wrapper.findAll(`[data-op-section="${child.id}"]`)).toHaveLength(1)
    wrapper.unmount()
  })

  it('a hidden panel hides its children', () => {
    const { panel, child, mountIt } = setup()
    panel.hidden = true
    const wrapper = mountIt()
    expect(wrapper.find(`[data-op-section="${child.id}"]`).exists()).toBe(false)
    wrapper.unmount()
  })
})
