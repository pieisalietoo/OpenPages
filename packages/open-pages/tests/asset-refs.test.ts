import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { imageSourceOf, insertImageFromSrc, pruneOrphanAssets } from '../src/model/assets'
import {
  createDocument,
  parseDocument,
  serializeDocument,
  serializeLayoutSource,
} from '../src/model/document'
import { addImageSection, type ImageSection, updateImageSection } from '../src/model/section'

const DOT = 'data:image/png;base64,AAAA'
const box = { x: 0, y: 0, width: 10, height: 10 }

function image(src: string, assetId?: string) {
  const doc = createDocument({ title: 'Assets' })
  const section = addImageSection(doc.pages[0], { ...box, src, alt: '', fit: 'cover' })
  if (assetId) section.assetId = assetId
  return { doc, section }
}

const images = (doc: ReturnType<typeof createDocument>) =>
  doc.pages[0].sections.filter((s): s is ImageSection => s.type === 'image')

describe('image asset references', () => {
  it('new image sections have no asset', () => {
    expect(image('a.png').section.assetId).toBeNull()
  })

  it('v2 → v3 moves data URLs to assets once and keeps plain URLs', () => {
    const doc = createDocument({ title: 'Old' })
    const page = doc.pages[0]
    doc.assets.push({ id: 'existing', kind: 'image', src: 'data:image/png;base64,BBBB' })
    for (const src of [DOT, DOT, 'https://x/y.png', 'data:image/png;base64,BBBB']) {
      addImageSection(page, { ...box, src, alt: '', fit: 'cover' })
    }
    const raw = JSON.parse(serializeDocument(doc))
    raw.schemaVersion = 2
    for (const s of raw.pages[0].sections) delete s.assetId
    const migrated = parseDocument(JSON.stringify(raw))
    const [a, b, url, reused] = images(migrated)
    expect(migrated.assets).toHaveLength(2)
    expect(a.assetId).not.toBeNull()
    expect(b.assetId).toBe(a.assetId)
    expect([a.src, b.src]).toEqual(['', ''])
    expect(url).toMatchObject({ src: 'https://x/y.png', assetId: null })
    expect(reused).toMatchObject({ src: '', assetId: 'existing' })
    expect(imageSourceOf(migrated, a)).toBe(DOT)
  })

  it('parse keeps a string assetId and drops anything else', () => {
    const { doc, section } = image('', 'asset_1')
    doc.assets.push({ id: 'asset_1', kind: 'image', src: DOT })
    expect(images(parseDocument(serializeDocument(doc)))[0].assetId).toBe('asset_1')
    const raw = JSON.parse(serializeDocument(doc))
    raw.pages[0].sections[0].assetId = 42
    expect(images(parseDocument(JSON.stringify(raw)))[0].assetId).toBeNull()
    expect(section.assetId).toBe('asset_1')
  })

  it('imageSourceOf resolves the asset, else falls back to src', () => {
    const { doc, section } = image('fallback.png', 'asset_1')
    expect(imageSourceOf(doc, section)).toBe('fallback.png')
    doc.assets.push({ id: 'asset_1', kind: 'image', src: DOT })
    expect(imageSourceOf(doc, section)).toBe(DOT)
  })

  it('setting src clears the asset reference', () => {
    const { doc, section } = image('', 'asset_1')
    updateImageSection(doc.pages[0], section.id, { alt: 'kept' })
    expect(section.assetId).toBe('asset_1')
    updateImageSection(doc.pages[0], section.id, { src: 'typed.png' })
    expect(section).toMatchObject({ src: 'typed.png', assetId: null })
  })

  it('pruneOrphanAssets removes assets no image references', () => {
    const { doc } = image('', 'used')
    doc.assets.push(
      { id: 'used', kind: 'image', src: DOT },
      { id: 'orphan', kind: 'image', src: DOT },
    )
    expect(pruneOrphanAssets(doc)).toBe(1)
    expect(doc.assets.map((a) => a.id)).toEqual(['used'])
  })

  it('inserting the same data URL twice stores the payload once', () => {
    const doc = createDocument({ title: 'Twice' })
    const page = doc.pages[0]
    const first = insertImageFromSrc(doc, page, { ...box, src: DOT, alt: '' })
    const second = insertImageFromSrc(doc, page, { ...box, src: DOT, alt: '' })
    expect(doc.assets).toHaveLength(1)
    expect(first.section).toMatchObject({ src: '', assetId: first.asset.id })
    expect(second.section.assetId).toBe(first.asset.id)
  })

  it('serializeLayoutSource clears asset references', () => {
    const { doc } = image('', 'asset_1')
    doc.assets.push({ id: 'asset_1', kind: 'image', src: DOT })
    const layout = JSON.parse(serializeLayoutSource(doc))
    expect(layout.assets).toEqual([])
    expect(layout.pages[0].sections[0].assetId).toBeNull()
  })

  it('the renderer draws the asset source', () => {
    const { doc } = image('', 'asset_1')
    doc.assets.push({ id: 'asset_1', kind: 'image', src: DOT })
    const wrapper = mount(OpenPagesRenderer, {
      props: { document: doc, pageId: doc.pages[0].id },
      attachTo: document.body,
    })
    expect(wrapper.get('img').attributes('src')).toBe(DOT)
    wrapper.unmount()
  })
})

describe('public API (hosts read image sources and child geometry)', () => {
  it('exports the asset and containment helpers', async () => {
    const api = await import('../src/index')
    for (const name of [
      'imageSourceOf',
      'pruneOrphanAssets',
      'absoluteRect',
      'childrenOf',
      'parentOf',
      'setSectionParent',
      'toLocalPoint',
    ]) {
      expect(typeof (api as Record<string, unknown>)[name], name).toBe('function')
    }
  })
})
