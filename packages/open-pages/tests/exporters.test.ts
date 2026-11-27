import { describe, expect, it, vi } from 'vitest'
import {
  createBrowserExportAdapters,
  createExporter,
  printDocumentHtml,
} from '../src/export/exporters'

describe('exporters', () => {
  it('print delegates to injected print adapter with page element', async () => {
    const el = document.createElement('div')
    const print = vi.fn()
    const exporter = createExporter({ print })
    await exporter.export('print', { element: el })
    expect(print).toHaveBeenCalledWith(el, [el])
  })

  it('png and pdf call adapters with page element', async () => {
    const el = document.createElement('div')
    const toPng = vi.fn().mockResolvedValue('data:image/png;base64,xx')
    const toPdf = vi.fn().mockResolvedValue(undefined)
    const exporter = createExporter({ toPng, toPdf })

    const png = await exporter.export('png', { element: el })
    expect(toPng).toHaveBeenCalledWith(el)
    expect(png).toBe('data:image/png;base64,xx')

    await exporter.export('pdf', { element: el })
    expect(toPdf).toHaveBeenCalledWith(el, [el])
  })

  it('emits export events', async () => {
    const onExport = vi.fn()
    const el = document.createElement('div')
    const exporter = createExporter({
      print: vi.fn(),
    })
    exporter.on('export', onExport)
    await exporter.export('print', { element: el })
    expect(onExport).toHaveBeenCalledWith({ format: 'print', result: undefined })
  })
})

describe('R5.4 export size ignores canvas transforms', () => {
  it('print uses the layout size, not the transformed rect', async () => {
    const el = document.createElement('div')
    Object.defineProperty(el, 'offsetWidth', { value: 794 })
    Object.defineProperty(el, 'offsetHeight', { value: 1123 })
    el.getBoundingClientRect = () => ({ width: 4827, height: 6827 }) as DOMRect
    const printDocument = vi.fn()
    const adapters = createBrowserExportAdapters({ printDocument })
    await adapters.print?.(el, [el])
    expect(printDocument.mock.calls[0]?.[0]).toContain('size: 794px 1123px')
  })
})

function page(text: string, width: number, height: number) {
  const el = document.createElement('div')
  el.setAttribute('data-op-page', '')
  el.className = 'op-page'
  el.style.width = `${width}px`
  el.style.height = `${height}px`
  el.innerHTML = `<div data-op-line>${text}</div><div class="op-selection-chrome">chrome</div>`
  return el
}

describe('R10.1 print = DOM pages in a print frame (vector text)', () => {
  it('printDocumentHtml: every page, named page sizes, page breaks, styles', () => {
    const html = printDocumentHtml([page('ONE', 794, 1123), page('TWO', 600, 400)], '.x{color:red}')
    expect(html).toContain('.x{color:red}')
    expect(html).toContain('ONE')
    expect(html).toContain('TWO')
    expect(html).toMatch(/@page op-page-0\s*\{\s*size: 794px 1123px;\s*margin: 0;?\s*\}/)
    expect(html).toMatch(/@page op-page-1\s*\{\s*size: 600px 400px;\s*margin: 0;?\s*\}/)
    expect(html.match(/class="op-print-sheet"/g)).toHaveLength(2)
    // Chrome is hidden by the package CSS: each page is printed in export mode.
    expect(html.match(/op-page op-exporting/g)).toHaveLength(2)
  })

  it('the browser adapter prints DOM (no raster capture) with package styles and catalog fonts', async () => {
    const hostPrint = vi.fn()
    vi.stubGlobal('print', hostPrint)
    const capturePng = vi.fn()
    const printDocument = vi.fn()
    const adapters = createBrowserExportAdapters({
      capturePng,
      printDocument,
      styles: () => '.pkg{}',
      fonts: () => [
        {
          id: 'lit',
          label: 'Literata',
          family: 'Literata, serif',
          source: 'data:font/woff2;base64,AA',
        },
      ],
    })
    const pages = [page('ONE', 100, 100), page('TWO', 100, 100)]
    await adapters.print?.(pages[0], pages)
    const html = printDocument.mock.calls[0]?.[0] as string
    expect(html).toContain('.pkg{}')
    expect(html).toContain('@font-face')
    expect(html).toContain('TWO')
    expect(capturePng).not.toHaveBeenCalled()
    expect(hostPrint).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('the exporter passes every page to the print adapter', async () => {
    const print = vi.fn()
    const exporter = createExporter({ print })
    const pages = [page('A', 10, 10), page('B', 10, 10)]
    await exporter.export('print', { element: pages[0], pages })
    expect(print).toHaveBeenCalledWith(pages[0], pages)
  })
})
