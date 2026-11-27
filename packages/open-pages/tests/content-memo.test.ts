import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import * as sanitize from '../src/model/sanitize-html'
import { addTextSection, type TextSection } from '../src/model/section'
import * as runs from '../src/model/text-layout/inline-runs'

vi.mock('../src/model/sanitize-html', async (importOriginal) => {
  const original = await importOriginal<typeof sanitize>()
  return { ...original, sanitizeTextHtml: vi.fn(original.sanitizeTextHtml) }
})
vi.mock('../src/model/text-layout/inline-runs', async (importOriginal) => {
  const original = await importOriginal<typeof runs>()
  return { ...original, inlineRunsFromHtml: vi.fn(original.inlineRunsFromHtml) }
})

const sanitizeTextHtml = vi.mocked(sanitize.sanitizeTextHtml)
const inlineRunsFromHtml = vi.mocked(runs.inlineRunsFromHtml)

describe('R9.4 sanitize + inline runs memoized per content string', () => {
  it('a relayout parses only the content that changed', async () => {
    const doc = reactive(createDocument({ title: 'Memo' })) as OpenPagesDocument
    const page = doc.pages[0]
    const box = { y: 20, width: 200, height: 100 }
    addTextSection(page, { x: 20, ...box, content: 'Alpha <b>bold</b>' })
    addTextSection(page, { x: 300, ...box, content: 'Beta <i>it</i>' })
    const [a] = page.sections as [TextSection]
    const wrapper = mount(OpenPagesRenderer, { props: { document: doc, pageId: page.id } })
    sanitizeTextHtml.mockClear()
    inlineRunsFromHtml.mockClear()
    a.content = 'Alpha <b>changed</b>'
    await nextTick()
    expect(sanitizeTextHtml.mock.calls.map(([html]) => html)).toEqual(['Alpha <b>changed</b>'])
    expect(inlineRunsFromHtml.mock.calls.map(([html]) => html)).toEqual(['Alpha <b>changed</b>'])
    wrapper.unmount()
  })
})
