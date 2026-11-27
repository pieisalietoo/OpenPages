import { nextTick, type Ref } from 'vue'
import type { Exporter, ExportFormat } from '../export/exporters'

/** Saves a data URL as a file through a temporary link. */
export function downloadDataUrl(dataUrl: string, filename: string) {
  const anchor = document.createElement('a')
  anchor.href = dataUrl
  anchor.download = filename
  anchor.click()
}

/** Saves JSON text as a file. */
export function downloadText(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  downloadDataUrl(url, filename)
  URL.revokeObjectURL(url)
}

/**
 * Print / PNG / PDF of the editor's pages. The editor shows one page at a time, so multi-page
 * formats render each page in turn (`pageIndex`) and restore the current page.
 */
export function useEditorExport(options: {
  exporter: Exporter
  pageIndex: Ref<number>
  pageCount: () => number
  /** Element containing the rendered `[data-op-page]`. */
  pageEl: Ref<HTMLElement | null>
  /** Inside the editor's styles: off-screen page copies are laid out there. */
  editorRoot: Ref<HTMLElement | null>
  onError: (message: string) => void
}) {
  const { exporter, pageIndex, pageEl } = options
  const currentPageElement = () =>
    pageEl.value?.querySelector('[data-op-page]') as HTMLElement | null

  /** Runs `step` on every page in turn, then shows the current page again. */
  async function forEachPage(step: (index: number) => Promise<void>) {
    const start = pageIndex.value
    try {
      for (let i = 0; i < options.pageCount(); i++) {
        pageIndex.value = i
        await nextTick()
        await step(i)
      }
    } finally {
      pageIndex.value = start
      await nextTick()
    }
  }

  /** Copies of every page in export mode, each rendered in turn. */
  async function copyAllPages(): Promise<{ pages: HTMLElement[]; current: number }> {
    const current = pageIndex.value
    const pages: HTMLElement[] = []
    await forEachPage(async () => {
      const element = currentPageElement()
      if (!element) return
      const copy = element.cloneNode(true) as HTMLElement
      copy.classList.add('op-exporting')
      pages.push(copy)
    })
    return { pages, current }
  }

  /** PNG of the shown page (export mode while captured). */
  async function exportShownPng(filename: string) {
    const element = currentPageElement()
    element?.classList.add('op-exporting')
    try {
      const result = await exporter.export('png', { element: element ?? undefined })
      if (typeof result === 'string') downloadDataUrl(result, filename)
    } finally {
      element?.classList.remove('op-exporting')
    }
  }

  async function printAllPages() {
    const { pages, current } = await copyAllPages()
    const element = pages[current] ?? pages[0]
    if (element) await exporter.export('print', { element, pages })
  }

  /** Multi-page PDF: page copies are laid out off screen while the adapter captures them. */
  async function exportPdf() {
    const { pages, current } = await copyAllPages()
    const element = pages[current] ?? pages[0]
    if (!element) return
    const stage = document.createElement('div')
    stage.className = 'op-export-stage'
    stage.setAttribute('data-op-export-stage', '')
    stage.setAttribute('aria-hidden', 'true')
    stage.append(...pages)
    options.editorRoot.value?.append(stage)
    try {
      const result = await exporter.export('pdf', { element, pages })
      if (typeof result === 'string') downloadDataUrl(result, 'openpages.pdf')
    } finally {
      stage.remove()
    }
  }

  async function runExportUnchecked(format: ExportFormat) {
    if (format === 'print') return printAllPages()
    if (format === 'pdf') return exportPdf()
    if (options.pageCount() > 1) {
      return forEachPage((i) => exportShownPng(`openpages-page-${i + 1}.png`))
    }
    return exportShownPng('openpages-page.png')
  }

  /** Runs an export; a failure is reported through `onError` instead of thrown. */
  async function runExport(format: ExportFormat) {
    try {
      await runExportUnchecked(format)
    } catch (error) {
      options.onError(error instanceof Error ? error.message : String(error))
    }
  }

  return { runExport }
}
