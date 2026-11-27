import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { createBrowserExportAdapters, jpegPagesToPdfDataUrl } from '../src/export/exporters'
import { createDocument } from '../src/model/document'
import { addBlankPage } from '../src/model/pages'
import { addTextSection } from '../src/model/section'

const JPEG_2x1_B64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGfP//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Bf//Z'
const jpeg = () => Uint8Array.from(atob(JPEG_2x1_B64), (c) => c.charCodeAt(0))
const pdfText = (dataUrl: string) => atob(dataUrl.split(',')[1] ?? '')

/** Byte offsets in the xref must point at `N 0 obj`. */
function xrefValid(pdf: string): boolean {
  const start = Number(/startxref\s+(\d+)/.exec(pdf)?.[1])
  const table = pdf.slice(start).split('\n')
  const count = Number(table[1]?.split(' ')[1])
  for (let n = 1; n < count; n++) {
    const offset = Number(table[2 + n]?.slice(0, 10))
    if (!pdf.slice(offset).startsWith(`${n} 0 obj`)) return false
  }
  return true
}

describe('R10.2 multi-page PDF', () => {
  it('one page object per document page, each with its own MediaBox and image', () => {
    const pdf = pdfText(
      jpegPagesToPdfDataUrl([
        { jpeg: jpeg(), width: 794, height: 1123 },
        { jpeg: jpeg(), width: 600, height: 400 },
      ]),
    )
    expect(pdf).toContain('/Count 2')
    expect(pdf.match(/\/Type \/Page /g)).toHaveLength(2)
    expect(pdf.match(/\/MediaBox \[0 0 [\d.]+ [\d.]+\]/g)).toEqual([
      '/MediaBox [0 0 595.5 842.25]',
      '/MediaBox [0 0 450 300]',
    ])
    expect(pdf.match(/\/Subtype \/Image/g)).toHaveLength(2)
    expect(xrefValid(pdf)).toBe(true)
  })

  it('the browser adapter captures each page', async () => {
    const captureJpeg = vi.fn().mockResolvedValue(`data:image/jpeg;base64,${JPEG_2x1_B64}`)
    const adapters = createBrowserExportAdapters({ captureJpeg })
    const pages = [1, 2, 3].map(() => {
      const el = document.createElement('div')
      el.style.width = '100px'
      el.style.height = '50px'
      return el
    })
    const result = (await adapters.toPdf?.(pages[0], pages)) as string
    expect(captureJpeg).toHaveBeenCalledTimes(3)
    expect(pdfText(result)).toContain('/Count 3')
  })

  it('the editor passes every page, rendered while captured, and keeps the current page', async () => {
    const doc = createDocument({ title: 'PDF' })
    for (const [i, text] of ['ONE', 'TWO', 'THREE'].entries()) {
      const p = i === 0 ? doc.pages[0] : addBlankPage(doc, i - 1)
      addTextSection(p, { x: 10, y: 10, width: 200, height: 40, content: text })
    }
    let seen: Array<{ text: string; connected: boolean }> = []
    const toPdf = vi.fn(async (_el: HTMLElement, pages: HTMLElement[] = []) => {
      seen = pages.map((p) => ({ text: p.textContent ?? '', connected: p.isConnected }))
      return 'data:application/pdf;base64,'
    })
    const wrapper = mount(OpenPagesEditor, {
      props: { modelValue: doc, exportAdapters: { toPdf } },
      attachTo: document.body,
    })
    await flushPromises()
    await wrapper.get('[data-op-page-next]').trigger('click')
    ;(wrapper.vm as unknown as { activateTool(id: string): void }).activateTool('export.pdf')
    await vi.waitFor(() => expect(toPdf).toHaveBeenCalled())
    expect(seen.map((p) => ['ONE', 'TWO', 'THREE'].find((t) => p.text.includes(t)))).toEqual([
      'ONE',
      'TWO',
      'THREE',
    ])
    expect(seen.every((p) => p.connected)).toBe(true)
    await flushPromises()
    expect(wrapper.get('[data-op-page-current]').text()).toBe('2')
    const root = (wrapper.element as HTMLElement).shadowRoot ?? wrapper.element
    expect(root.querySelectorAll('[data-op-export-stage]')).toHaveLength(0)
    wrapper.unmount()
  })
})
