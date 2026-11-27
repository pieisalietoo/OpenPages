import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDocument, serializeDocument } from '../src/model/document'
import { addTextSection } from '../src/model/section'

function setup(readonly: boolean) {
  const doc = createDocument({ title: 'Read' })
  const page = doc.pages[0]
  page.guides = [{ id: 'g', orientation: 'vertical', offset: 100 }]
  const section = addTextSection(page, { x: 40, y: 50, width: 200, height: 60, content: 'Hi' })
  const wrapper = mount(OpenPagesRenderer, {
    props: {
      document: doc,
      pageId: page.id,
      readonly,
      selectedSectionIds: [section.id],
      hoveredSectionId: section.id,
    },
    slots: { 'selection-chrome': () => h('span', 'tools') },
    attachTo: document.body,
  })
  return { doc, section, wrapper }
}

describe('OpenPagesRenderer readonly', () => {
  it('draws no chrome, guides, handles or selection / hover state', () => {
    const { wrapper } = setup(true)
    for (const selector of [
      '[data-op-resize]',
      '[data-op-selection-chrome]',
      '[data-op-margin-guide]',
      '[data-op-guide]',
      '.is-selected',
      '.is-hovered',
    ]) {
      expect(wrapper.find(selector).exists(), selector).toBe(false)
    }
    expect(wrapper.get('[data-op-renderer]').attributes('tabindex')).toBeUndefined()
    const css = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../src/style.css'),
      'utf8',
    )
    expect(css).toMatch(/\[data-op-readonly\] \.op-section\s*\{\s*cursor: default/)
    wrapper.unmount()
  })

  it('ignores pointer, double-click, keyboard and page clicks and never mutates the document', async () => {
    const { doc, section, wrapper } = setup(true)
    const before = serializeDocument(doc)
    const node = wrapper.get(`[data-op-section="${section.id}"]`)
    await node.trigger('pointerdown', { button: 0, clientX: 50, clientY: 60 })
    await wrapper.get('[data-op-renderer]').trigger('pointermove', { clientX: 150, clientY: 160 })
    await wrapper.get('[data-op-renderer]').trigger('pointerup', { clientX: 150, clientY: 160 })
    await node.trigger('dblclick')
    await wrapper.get('[data-op-renderer]').trigger('keydown', { key: 'ArrowRight', ctrlKey: true })
    await wrapper.get('[data-op-page]').trigger('click')

    expect(wrapper.find('[data-op-text-edit]').exists()).toBe(false)
    for (const event of ['select', 'change', 'clearSelection', 'editingChange']) {
      expect(wrapper.emitted(event), event).toBeUndefined()
    }
    expect(serializeDocument(doc)).toBe(before)
    wrapper.unmount()
  })

  it('stays interactive by default', () => {
    const { wrapper } = setup(false)
    expect(wrapper.find('[data-op-resize]').exists()).toBe(true)
    expect(wrapper.find('[data-op-margin-guide]').exists()).toBe(true)
    wrapper.unmount()
  })
})
