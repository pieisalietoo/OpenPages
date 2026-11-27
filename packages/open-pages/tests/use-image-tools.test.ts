import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useImageTools } from '../src/composables/useImageTools'
import { createDocument } from '../src/model/document'
import { addPanelSection } from '../src/model/section'

function setup(putImage: () => Promise<{ src: string }>) {
  const doc = createDocument({ title: 'Img' })
  const page = doc.pages[0]
  const panel = addPanelSection(page, {
    x: 100,
    y: 100,
    width: 200,
    height: 150,
    borderStyle: 'ink',
  })
  const root = document.createElement('div')
  root.innerHTML = '<div data-op-page></div>'
  const pageNode = root.firstElementChild as HTMLElement
  pageNode.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 1000 }) as DOMRect
  const commit = vi.fn()
  const onUploadError = vi.fn()
  const tools = useImageTools({
    doc: () => doc,
    page: () => page,
    selected: () => null,
    pageEl: ref(root),
    canvasScale: ref(1),
    focusPanelId: ref(null),
    assetAdapter: () => ({ putImage }),
    onUploadError,
    commit,
  })
  const drop = (x: number, y: number) =>
    tools.onCanvasImageDrop({
      preventDefault() {},
      clientX: x,
      clientY: y,
      dataTransfer: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
    } as unknown as DragEvent)
  return { doc, page, panel, tools, drop, commit, onUploadError }
}

describe('R11.1 useImageTools', () => {
  it('an image dropped on a panel becomes its child at local coordinates', async () => {
    const { page, panel, drop, commit } = setup(async () => ({ src: 'https://x/a.png' }))
    await drop(150, 130)
    const image = page.sections.find((s) => s.type === 'image')
    expect([image?.parentId, image?.x, image?.y]).toEqual([panel.id, 50, 30])
    expect(commit).toHaveBeenCalledTimes(1)
  })

  it('a failed upload is reported and adds nothing', async () => {
    const { page, drop, onUploadError, commit } = setup(async () => {
      throw new Error('quota')
    })
    await drop(10, 10)
    expect(onUploadError).toHaveBeenCalledWith('Error: quota')
    expect([page.sections.length, commit.mock.calls.length]).toEqual([1, 0])
  })
})
