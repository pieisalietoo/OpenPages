import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import {
  createDataUrlUploadAdapter,
  createDocumentAssetAdapter,
  type ImageUploadAdapter,
  imageSourceOf,
  insertImageFromSrc,
  readImageFileAsDataUrl,
} from '../src/model/assets'
import { createDocument } from '../src/model/document'
import { addImageSection, type ImageSection } from '../src/model/section'

function firstPage(doc: ReturnType<typeof createDocument>) {
  const page = doc.pages[0]
  if (!page) throw new Error('expected a page')
  return page
}

describe('F2 assetAdapter + image insert', () => {
  it('registers assets on the document and retrieves them', () => {
    const doc = createDocument({ title: 'Assets' })
    const adapter = createDocumentAssetAdapter(doc)
    const asset = adapter.putImage({
      src: 'https://example.com/a.png',
      kind: 'image',
    })
    expect(asset.id).toBeTruthy()
    expect(doc.assets).toHaveLength(1)
    expect(adapter.get(asset.id)).toEqual(asset)
    expect(adapter.list()).toEqual([asset])
  })

  it('inserts an image section and registers an asset', () => {
    const doc = createDocument({ title: 'Insert' })
    const page = firstPage(doc)
    const { asset, section } = insertImageFromSrc(doc, page, {
      src: 'blob:mock-1',
      alt: 'Panel art',
      x: 40,
      y: 40,
      width: 200,
      height: 160,
      fit: 'cover',
    })
    expect(section.type).toBe('image')
    // Spec R3: the section references the asset; the source lives once, on the asset.
    expect(section).toMatchObject({ src: '', assetId: asset.id })
    expect(imageSourceOf(doc, section)).toBe('blob:mock-1')
    expect(section.alt).toBe('Panel art')
    expect(doc.assets.map((a) => a.id)).toContain(asset.id)
    expect(page.sections).toContain(section)
  })

  it('readImageFileAsDataUrl reads a File as data URL', async () => {
    const file = new File([Uint8Array.from([137, 80, 78, 71])], 'x.png', {
      type: 'image/png',
    })
    const url = await readImageFileAsDataUrl(file)
    expect(url.startsWith('data:image/png')).toBe(true)
  })
})

describe('R3.7 editor assetAdapter', () => {
  const png = () => new File([Uint8Array.from([137, 80, 78, 71])], 'art.png', { type: 'image/png' })
  const hostAdapter = (impl?: () => Promise<{ src: string }>) => ({
    putImage: vi.fn(impl ?? (async () => ({ src: 'https://cdn.example/art.png' }))),
  })
  const images = (doc: ReturnType<typeof createDocument>) =>
    firstPage(doc).sections.filter((s): s is ImageSection => s.type === 'image')

  function mountEditor(doc: ReturnType<typeof createDocument>, assetAdapter?: ImageUploadAdapter) {
    return mount(OpenPagesEditor, {
      props: { modelValue: doc, ...(assetAdapter ? { assetAdapter } : {}) },
      attachTo: document.body,
    })
  }

  async function drop(wrapper: ReturnType<typeof mountEditor>, file: File) {
    await wrapper
      .get('[data-op-panel-focus-canvas]')
      .trigger('drop', { dataTransfer: { files: [file] }, clientX: 10, clientY: 10 })
    await flushPromises()
  }

  it('a dropped file is uploaded and the document holds the returned URL', async () => {
    const doc = createDocument({ title: 'Drop' })
    const adapter = hostAdapter()
    const wrapper = mountEditor(doc, adapter)
    const file = png()
    await drop(wrapper, file)
    expect(adapter.putImage).toHaveBeenCalledWith({ file, alt: 'art.png' })
    const [image] = images(doc)
    expect(imageSourceOf(doc, image)).toBe('https://cdn.example/art.png')
    expect(JSON.stringify(doc)).not.toContain('data:')
    wrapper.unmount()
  })

  it('the image settings upload goes through the adapter', async () => {
    const doc = createDocument({ title: 'Settings' })
    const image = addImageSection(firstPage(doc), {
      x: 20,
      y: 20,
      width: 160,
      height: 120,
      src: '',
      alt: 'Empty',
      fit: 'cover',
    })
    const adapter = hostAdapter()
    const wrapper = mountEditor(doc, adapter)
    await wrapper.get(`[data-op-section="${image.id}"]`).trigger('pointerdown', { button: 0 })
    await wrapper.get('[data-op-tool="section.image"]').trigger('click')
    const file = png()
    const input = wrapper.get('[data-op-image-file]').element as HTMLInputElement
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    await wrapper.get('[data-op-image-file]').trigger('change')
    await flushPromises()
    expect(adapter.putImage).toHaveBeenCalledWith({ file, alt: 'art.png' })
    expect(imageSourceOf(doc, image)).toBe('https://cdn.example/art.png')
    expect(image).toMatchObject({ src: '', alt: 'art.png' })
    wrapper.unmount()
  })

  it('a rejected upload shows the error message and inserts nothing', async () => {
    const doc = createDocument({ title: 'Reject' })
    const adapter = hostAdapter(async () => {
      throw new Error('quota')
    })
    const wrapper = mountEditor(doc, adapter)
    await drop(wrapper, png())
    expect(images(doc)).toHaveLength(0)
    expect(wrapper.find('[data-op-error]').exists()).toBe(true)
    expect(wrapper.emitted('error')?.[0]?.[0]).toMatchObject({ kind: 'image-upload' })
    wrapper.unmount()
  })

  it('without a host adapter the built-in one stores the file as a data URL', async () => {
    const result = await createDataUrlUploadAdapter().putImage({ file: png() })
    expect(result.src.startsWith('data:image/png')).toBe(true)
    const doc = createDocument({ title: 'Default' })
    const wrapper = mountEditor(doc)
    await drop(wrapper, png())
    await vi.waitFor(() => expect(images(doc)).toHaveLength(1))
    expect(imageSourceOf(doc, images(doc)[0]).startsWith('data:image/png')).toBe(true)
    wrapper.unmount()
  })
})
