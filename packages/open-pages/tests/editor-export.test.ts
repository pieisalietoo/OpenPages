import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useEditorExport } from '../src/composables/useEditorExport'
import { createExporter } from '../src/export/exporters'

function setup(adapters: Parameters<typeof createExporter>[0]) {
  const root = document.createElement('div')
  root.innerHTML = '<div data-op-page class="op-page" style="width:10px;height:10px">P</div>'
  const onError = vi.fn()
  const downloads: string[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push(this.download)
  })
  const { runExport } = useEditorExport({
    exporter: createExporter(adapters),
    pageIndex: ref(0),
    pageCount: () => 1,
    pageEl: ref(root),
    editorRoot: ref(root),
    onError,
  })
  return { runExport, onError, downloads }
}

describe('R11.1 useEditorExport', () => {
  it('a single-page PNG downloads openpages-page.png', async () => {
    const { runExport, downloads } = setup({ toPng: async () => 'data:image/png;base64,xx' })
    await runExport('png')
    expect(downloads).toEqual(['openpages-page.png'])
    vi.restoreAllMocks()
  })

  it('a failing export reports the error instead of throwing', async () => {
    const { runExport, onError } = setup({
      toPng: async () => {
        throw new Error('boom')
      },
    })
    await runExport('png')
    expect(onError).toHaveBeenCalledWith('boom')
    vi.restoreAllMocks()
  })
})
