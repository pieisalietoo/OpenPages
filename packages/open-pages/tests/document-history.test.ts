import { describe, expect, it, vi } from 'vitest'
import { insertImageFromSrc } from '../src/model/assets'
import { createDocument } from '../src/model/document'
import { createDocumentHistory } from '../src/model/document-history'
import { deleteSection } from '../src/model/section'

const PAYLOAD = `data:image/png;base64,${'B'.repeat(1_000_000)}`

function setup(limit?: number) {
  const doc = createDocument({ title: 'Hist' })
  const page = doc.pages[0]
  const { section } = insertImageFromSrc(doc, page, {
    src: PAYLOAD,
    alt: 'a',
    x: 0,
    y: 0,
    width: 100,
    height: 100,
  })
  const history = createDocumentHistory(doc, limit ? { limit } : undefined)
  return { doc, page, section, history }
}

describe('R6.1 DocumentHistory', () => {
  it('commit / undo / redo restore in place', () => {
    const { doc, section, history } = setup()
    const { pages, assets } = doc
    expect(history.canUndo()).toBe(false)
    section.x = 50
    history.commit()
    expect(history.canUndo()).toBe(true)
    expect(history.undo()).toBe(true)
    expect(doc.pages[0].sections[0].x).toBe(0)
    expect([doc.pages, doc.assets]).toEqual([pages, assets])
    expect(doc.pages).toBe(pages)
    expect(doc.assets).toBe(assets)
    expect(history.canRedo()).toBe(true)
    expect(history.redo()).toBe(true)
    expect(doc.pages[0].sections[0].x).toBe(50)
    expect(history.redo()).toBe(false)
  })

  it('commit with no change adds no step', () => {
    const { history } = setup()
    history.commit()
    expect(history.canUndo()).toBe(false)
  })

  it('limit bounds the undo depth', () => {
    const { section, history } = setup(2)
    for (const x of [1, 2, 3]) {
      section.x = x
      history.commit()
    }
    expect([history.undo(), history.undo(), history.undo()]).toEqual([true, true, false])
  })

  it('reset takes the current state as baseline', () => {
    const { section, history } = setup()
    section.x = 9
    history.commit()
    history.reset()
    expect([history.canUndo(), history.canRedo()]).toEqual([false, false])
  })

  it('rebind points at another document and resets', () => {
    const { section, history } = setup()
    section.x = 9
    history.commit()
    const other = createDocument({ title: 'Other' })
    history.rebind(other)
    expect(history.canUndo()).toBe(false)
    other.meta.title = 'Changed'
    history.commit()
    history.undo()
    expect(other.meta.title).toBe('Other')
  })

  it('present() tokens are equal for equal documents', () => {
    const { section, history } = setup()
    const base = history.present()
    section.x = 5
    history.commit()
    expect(history.present()).not.toBe(base)
    history.undo()
    expect(history.present()).toBe(base)
  })

  it('subscribe fires after commit / undo / redo / reset, and unsubscribes', () => {
    const { section, history } = setup()
    const listener = vi.fn()
    const off = history.subscribe(listener)
    section.x = 5
    history.commit()
    history.undo()
    history.redo()
    history.reset()
    expect(listener).toHaveBeenCalledTimes(4)
    off()
    history.reset()
    expect(listener).toHaveBeenCalledTimes(4)
  })

  it('deleting an image then undoing brings back section and asset; commit prunes orphans', () => {
    const { doc, page, section, history } = setup()
    const assets = doc.assets
    deleteSection(page, section.id)
    history.commit()
    expect(doc.assets).toEqual([])
    expect(doc.assets).toBe(assets)
    history.undo()
    expect(doc.pages[0].sections.map((s) => s.id)).toEqual([section.id])
    expect(doc.assets.map((a) => a.src)).toEqual([PAYLOAD])
  })

  it('50 moves of a 1 MB image keep snapshot bytes under 2 × payload', () => {
    const { section, history } = setup()
    const tokens = [history.present()]
    for (let i = 1; i <= 50; i++) {
      section.x = i
      history.commit()
      tokens.push(history.present())
    }
    const bytes = tokens.reduce((n, t) => n + t.length, 0)
    expect(bytes).toBeLessThan(2 * PAYLOAD.length)
  })
})
