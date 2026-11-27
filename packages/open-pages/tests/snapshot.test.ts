import { describe, expect, it } from 'vitest'
import { insertImageFromSrc } from '../src/model/assets'
import { createDocument } from '../src/model/document'
import { type AssetPool, createSnapshot, restoreSnapshot } from '../src/model/snapshot'

const PAYLOAD = `data:image/png;base64,${'A'.repeat(1000)}`

function docWithImage() {
  const doc = createDocument({ title: 'Snap' })
  const page = doc.pages[0]
  const { asset, section } = insertImageFromSrc(doc, page, {
    src: PAYLOAD,
    alt: 'a',
    x: 10,
    y: 10,
    width: 100,
    height: 100,
  })
  return { doc, page, asset, section }
}

describe('R6.1 snapshots without asset payloads', () => {
  it('the snapshot has no payload; the pool holds the asset', () => {
    const { doc, asset } = docWithImage()
    const pool: AssetPool = new Map()
    const snap = createSnapshot(doc, pool)
    expect(snap).not.toContain('AAAA')
    expect(snap).toContain(asset.id)
    expect(pool.get(asset.id)?.src).toBe(PAYLOAD)
  })

  it('restores in place from the pool (same root and arrays)', () => {
    const { doc, section } = docWithImage()
    const pool: AssetPool = new Map()
    const snap = createSnapshot(doc, pool)
    const { pages, assets } = doc
    section.x = 500
    doc.assets.length = 0
    restoreSnapshot(doc, snap, pool)
    expect(doc.pages).toBe(pages)
    expect(doc.assets).toBe(assets)
    expect(doc.pages[0].sections[0].x).toBe(10)
    expect(doc.assets.map((a) => a.src)).toEqual([PAYLOAD])
  })

  it('an asset missing from the pool is dropped and its image gets assetId = null', () => {
    const { doc } = docWithImage()
    const pool: AssetPool = new Map()
    const snap = createSnapshot(doc, pool)
    pool.clear()
    restoreSnapshot(doc, snap, pool)
    expect(doc.assets).toEqual([])
    const image = doc.pages[0].sections[0]
    expect(image.type === 'image' && image.assetId).toBeNull()
  })

  it('an invalid snapshot throws and leaves the document unchanged', () => {
    const { doc, section } = docWithImage()
    const pool: AssetPool = new Map()
    section.x = 77
    expect(() => restoreSnapshot(doc, '{"schemaVersion":99}', pool)).toThrow()
    expect(doc.pages[0].sections[0].x).toBe(77)
  })
})
