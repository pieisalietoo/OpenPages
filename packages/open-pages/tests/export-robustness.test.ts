import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const toPngMock = vi.hoisted(() => vi.fn())
vi.mock('html-to-image', () => ({ toPng: toPngMock, toJpeg: vi.fn() }))

import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { createBrowserExportAdapters, printDocumentHtml } from '../src/export/exporters'
import { createDocument } from '../src/model/document'
import { addTextSection } from '../src/model/section'

const CHROME = [
  'op-margin-guide',
  'op-guide',
  'op-snap-guide',
  'op-resize-handle',
  'op-text-chrome',
  'op-selection-chrome',
  'op-balloon-tail-handle',
]

function pageWithChrome() {
  const el = document.createElement('div')
  el.className = 'op-page'
  el.style.width = '100px'
  el.style.height = '100px'
  el.innerHTML = `<div data-op-line>Body</div>${CHROME.map((c) => `<div class="${c}">${c}</div>`).join('')}<img src="https://cdn.example.com/a.png">`
  return el
}

beforeEach(() => {
  toPngMock.mockReset()
  toPngMock.mockResolvedValue('data:image/png;base64,xx')
})
afterEach(() => vi.unstubAllGlobals())

describe('R10.3 export robustness', () => {
  it('cacheBust is configurable (default on)', async () => {
    await createBrowserExportAdapters().toPng?.(pageWithChrome())
    await createBrowserExportAdapters({ cacheBust: false }).toPng?.(pageWithChrome())
    expect(toPngMock.mock.calls.map(([, o]) => o.cacheBust)).toEqual([true, false])
  })

  it('raster capture never includes chrome or guides', async () => {
    const page = pageWithChrome()
    await createBrowserExportAdapters().toPng?.(page)
    const filter = toPngMock.mock.calls[0]?.[1].filter as (node: HTMLElement) => boolean
    const kept = Array.from(page.children).filter((n) => filter(n as HTMLElement))
    expect(kept.map((n) => n.className || n.tagName)).toEqual(['DIV', 'IMG'])
  })

  it('print never includes chrome or guides, even without the package CSS', () => {
    const html = printDocumentHtml([pageWithChrome()], '')
    for (const c of CHROME) expect([c, html.includes(`class="${c}"`)]).toEqual([c, false])
    expect(html).toContain('Body')
  })

  it('a cross-origin image failure becomes an error naming the image', async () => {
    toPngMock.mockRejectedValue(new Event('error'))
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(createBrowserExportAdapters().toPng?.(pageWithChrome())).rejects.toThrow(
      /https:\/\/cdn\.example\.com\/a\.png/,
    )
  })

  it('the editor shows an export failure and emits an error', async () => {
    const doc = createDocument({ title: 'Fail' })
    addTextSection(doc.pages[0], { x: 0, y: 0, width: 100, height: 30, content: 'x' })
    const toPng = vi
      .fn()
      .mockRejectedValue(new Error('Image could not be exported: https://x/y.png'))
    const wrapper = mount(OpenPagesEditor, {
      props: { modelValue: doc, exportAdapters: { toPng } },
      attachTo: document.body,
    })
    await flushPromises()
    ;(wrapper.vm as unknown as { activateTool(id: string): void }).activateTool('export.png')
    await vi.waitFor(() => expect(wrapper.emitted('error')).toBeTruthy())
    expect(wrapper.emitted('error')?.[0]?.[0]).toMatchObject({
      kind: 'export',
      message: expect.stringContaining('https://x/y.png'),
    })
    await flushPromises()
    expect(wrapper.get('[data-op-error]').text()).toContain('could not be exported')
    wrapper.unmount()
  })

  it('the editor passes exportCacheBust to its capture', async () => {
    const doc = createDocument({ title: 'Bust' })
    const wrapper = mount(OpenPagesEditor, {
      props: { modelValue: doc, exportCacheBust: false },
      attachTo: document.body,
    })
    await flushPromises()
    ;(wrapper.vm as unknown as { activateTool(id: string): void }).activateTool('export.png')
    await vi.waitFor(() => expect(toPngMock).toHaveBeenCalled())
    expect(toPngMock.mock.calls[0]?.[1].cacheBust).toBe(false)
    wrapper.unmount()
  })
})
