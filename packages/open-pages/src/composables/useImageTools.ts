import { type Ref, ref } from 'vue'
import {
  createDataUrlUploadAdapter,
  type ImageUploadAdapter,
  insertImageFromSrc,
  setImageAsset,
} from '../model/assets'
import { panelAtPoint, toLocalPoint } from '../model/containment'
import type { OpenPagesDocument, Page } from '../model/document'
import { clientToPageDelta } from '../model/panel-focus'
import { type ImageFit, type Section, updateImageSection } from '../model/section'

const builtinUploadAdapter = createDataUrlUploadAdapter()

/** Image drop on the canvas, uploads through the host adapter, and the image settings popover. */
export function useImageTools(options: {
  doc: () => OpenPagesDocument
  page: () => Page
  /** Primary selected section (the image the popover edits). */
  selected: () => Section | null
  pageEl: Ref<HTMLElement | null>
  canvasScale: Ref<number>
  focusPanelId: Ref<string | null>
  assetAdapter: () => ImageUploadAdapter | undefined
  /** Upload failed: nothing was added. */
  onUploadError: (message: string) => void
  /** A committed document change (one undo step). */
  commit: () => void
}) {
  /** URL typed in the popover, applied on demand. */
  const imageSrcDraft = ref('')

  const selectedImage = () => {
    const section = options.selected()
    return section?.type === 'image' ? section : null
  }

  async function uploadImage(file: File): Promise<{ src: string; kind?: string } | null> {
    try {
      const adapter = options.assetAdapter() ?? builtinUploadAdapter
      return await adapter.putImage({ file, alt: file.name })
    } catch (error) {
      options.onUploadError(String(error))
      return null
    }
  }

  /** A dropped image file: inside the panel under the pointer (or the focused one), else free. */
  async function onCanvasImageDrop(event: DragEvent) {
    event.preventDefault()
    const file = [...(event.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/'))
    if (!file) return
    const page = options.page()
    const pageNode = options.pageEl.value?.querySelector('[data-op-page]') as HTMLElement | null
    const rect = pageNode?.getBoundingClientRect()
    const scale = options.canvasScale.value
    const x = rect
      ? Math.max(0, clientToPageDelta(event.clientX - rect.left, scale))
      : page.margins.left
    const y = rect
      ? Math.max(0, clientToPageDelta(event.clientY - rect.top, scale))
      : page.margins.top
    const focused = options.focusPanelId.value
    const parentId = focused ?? panelAtPoint(page, x, y)?.id ?? null
    const point = toLocalPoint(page, parentId, x, y)
    const local = focused ? { x: Math.max(0, point.x), y: Math.max(0, point.y) } : point
    const upload = await uploadImage(file)
    if (!upload) return
    insertImageFromSrc(options.doc(), page, {
      src: upload.src,
      kind: upload.kind,
      alt: file.name,
      x: local.x,
      y: local.y,
      parentId,
      width: 200,
      height: 160,
    })
    options.commit()
  }

  function syncImageSrcDraft() {
    imageSrcDraft.value = selectedImage()?.src ?? ''
  }

  function updateSelectedImage(patch: Parameters<typeof updateImageSection>[2]) {
    const section = selectedImage()
    if (!section) return
    updateImageSection(options.page(), section.id, patch)
    options.commit()
  }

  const applyImageUrl = () => updateSelectedImage({ src: imageSrcDraft.value.trim() })
  const onImageAltInput = (alt: string) => updateSelectedImage({ alt })
  const onImageFitChange = (raw: string) =>
    updateSelectedImage({ fit: (raw === 'contain' || raw === 'fill' ? raw : 'cover') as ImageFit })

  async function onImageFileSelected(event: Event) {
    const section = selectedImage()
    if (!section) return
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file || !file.type.startsWith('image/')) return
    input.value = ''
    const upload = await uploadImage(file)
    if (!upload) return
    setImageAsset(options.doc(), section, upload.src, upload.kind)
    updateImageSection(options.page(), section.id, { alt: file.name })
    imageSrcDraft.value = section.src
    options.commit()
  }

  return {
    imageSrcDraft,
    syncImageSrcDraft,
    applyImageUrl,
    onImageAltInput,
    onImageFitChange,
    onImageFileSelected,
    onCanvasImageDrop,
  }
}
