import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDataBoundDocument } from '../src/model/bindings'
import { createDocument } from '../src/model/document'
import { createFeatureDemoDocument } from '../src/model/feature-demo'
import { addImageSection, addSectionToPage, type ImageSection } from '../src/model/section'

const here = dirname(fileURLToPath(import.meta.url))
const srcDir = join(here, '../src')

function renderImage(src: string, data: Record<string, string> = {}) {
  const doc = createDocument({ title: 'Img' })
  doc.data = data
  const page = doc.pages[0]
  addImageSection(page, { x: 10, y: 10, width: 120, height: 90, src, alt: 'a', fit: 'cover' })
  return mount(OpenPagesRenderer, { props: { document: doc, pageId: page.id } })
}

function libraryFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? libraryFiles(path) : [path]
  })
}

describe('image placeholder', () => {
  it('new image sections start with an empty src', () => {
    const page = createDocument({ title: 'New' }).pages[0]
    const image = addSectionToPage(page, 'image') as ImageSection
    expect(image.src).toBe('')
  })

  it('renders a placeholder instead of <img> when the resolved source is empty', () => {
    const empty = renderImage('')
    expect(empty.find('[data-op-image-placeholder]').exists()).toBe(true)
    expect(empty.find('img').exists()).toBe(false)

    const unbound = renderImage('{{imageUrl}}')
    expect(unbound.find('[data-op-image-placeholder]').exists()).toBe(true)

    const filled = renderImage('{{imageUrl}}', { imageUrl: 'x.png' })
    expect(filled.find('img').attributes('src')).toBe('x.png')
    expect(filled.find('[data-op-image-placeholder]').exists()).toBe(false)
  })

  it('hides the placeholder while exporting', () => {
    const css = readFileSync(join(srcDir, 'style.css'), 'utf8')
    expect(css).toMatch(/\.op-page\.op-exporting[^{]*\.op-section-image-placeholder/)
  })

  it('library code ships no third-party image URL', () => {
    for (const file of libraryFiles(srcDir)) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/picsum\.photos/)
    }
    expect(createDataBoundDocument().data?.imageUrl).toBe('')
    const featureImage = createFeatureDemoDocument().pages[0].sections.find(
      (s) => s.type === 'image',
    )
    expect(featureImage && 'src' in featureImage ? featureImage.src : null).toBe('')
  })

  it('sample documents accept the host image URL', () => {
    expect(createDataBoundDocument({ imageUrl: 'host.png' }).data?.imageUrl).toBe('host.png')
    const featureImage = createFeatureDemoDocument({ imageUrl: 'host.png' }).pages[0].sections.find(
      (s) => s.type === 'image',
    )
    expect(featureImage && 'src' in featureImage ? featureImage.src : null).toBe('host.png')
  })
})
