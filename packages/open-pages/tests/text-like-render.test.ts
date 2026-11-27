import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick, reactive } from 'vue'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDocument } from '../src/model/document'
import { addBlankPage, deletePage, movePage } from '../src/model/pages'
import { addSectionToPage } from '../src/model/section'

const TYPES = ['balloon', 'pull-quote', 'byline', 'folio'] as const

function mountPage(content: (type: (typeof TYPES)[number]) => string, pageAt = 0, pages = 1) {
  const doc = createDocument({ title: 'Render' })
  for (let i = 1; i < pages; i++) addBlankPage(doc, i - 1)
  doc.data = { who: 'Ada' }
  const page = doc.pages[pageAt]
  const sections = TYPES.map((type, i) =>
    addSectionToPage(page, type, {
      x: 10,
      y: 10 + i * 100,
      width: 200,
      height: 60,
      content: content(type),
    }),
  )
  const wrapper = mount(OpenPagesRenderer, {
    props: { document: doc, pageId: page.id, selectedSectionIds: [] as string[] },
    attachTo: document.body,
  })
  return { doc, sections, wrapper }
}

const textOfSection = (wrapper: ReturnType<typeof mountPage>['wrapper'], id: string) =>
  wrapper
    .get(`[data-op-section="${id}"]`)
    .findAll('[data-op-line]')
    .map((l) => l.text())
    .join('')

describe('R7.1 the four types render through the text pipeline', () => {
  it('each renders line boxes; inline markup becomes runs, not tags', () => {
    const { sections, wrapper } = mountPage(() => 'Hi <b>bold</b> <i>it</i>')
    for (const section of sections) {
      const el = wrapper.get(`[data-op-section="${section.id}"]`)
      expect([section.type, el.findAll('[data-op-line]').length > 0]).toEqual([section.type, true])
      expect(el.text()).not.toContain('<b>')
      expect(el.find('[data-op-run][data-op-bold]').text()).toBe('bold')
      expect(el.find('[data-op-run][data-op-italic]').text()).toBe('it')
    }
    wrapper.unmount()
  })

  it('{{key}} bindings resolve in all four', () => {
    const { sections, wrapper } = mountPage(() => 'By {{who}}')
    for (const section of sections) {
      expect([section.type, textOfSection(wrapper, section.id)]).toEqual([section.type, 'By Ada'])
    }
    wrapper.unmount()
  })

  it('{{page}} / {{pages}} on page 2 of 3', () => {
    const { sections, wrapper } = mountPage(() => '{{page}}/{{pages}}', 1, 3)
    for (const section of sections) {
      expect([section.type, textOfSection(wrapper, section.id)]).toEqual([section.type, '2/3'])
    }
    wrapper.unmount()
  })

  it('{{page}} follows a page reorder, {{pages}} a page delete', async () => {
    const doc = reactive(createDocument({ title: 'Reorder' }))
    addBlankPage(doc, 0)
    addBlankPage(doc, 1)
    const page = doc.pages[1]
    const folio = addSectionToPage(page, 'folio', {
      x: 10,
      y: 10,
      width: 200,
      height: 60,
      content: '{{page}}/{{pages}}',
    })
    const wrapper = mount(OpenPagesRenderer, {
      props: { document: doc, pageId: page.id, selectedSectionIds: [] as string[] },
      attachTo: document.body,
    })
    expect(textOfSection(wrapper, folio.id)).toBe('2/3')
    movePage(doc, 1, 0)
    await nextTick()
    expect(textOfSection(wrapper, folio.id)).toBe('1/3')
    deletePage(doc, 2)
    await nextTick()
    expect(textOfSection(wrapper, folio.id)).toBe('1/2')
    wrapper.unmount()
  })

  it('double-click edits each in place; no html-mode toggle', async () => {
    const { sections, wrapper } = mountPage(() => 'Edit me')
    for (const section of sections) {
      await wrapper.setProps({ selectedSectionIds: [section.id] })
      await wrapper.get(`[data-op-section="${section.id}"]`).trigger('dblclick')
      await nextTick()
      expect([section.type, wrapper.find('[data-op-text-edit]').exists()]).toEqual([
        section.type,
        true,
      ])
      expect(wrapper.find('[data-op-chrome-html-mode]').exists()).toBe(false)
      await wrapper.get('[data-op-text-edit]').trigger('keydown', { key: 'Escape' })
      await nextTick()
    }
    wrapper.unmount()
  })
})
