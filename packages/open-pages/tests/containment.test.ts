import { describe, expect, it } from 'vitest'
import {
  absoluteRect,
  childrenOf,
  normalizeParents,
  parentOf,
  setSectionParent,
  toLocalPoint,
} from '../src/model/containment'
import {
  CURRENT_SCHEMA_VERSION,
  createDocument,
  parseDocument,
  serializeDocument,
} from '../src/model/document'
import { addPanelSection, addTextSection, type Section } from '../src/model/section'

function pageWithPanel() {
  const doc = createDocument({ title: 'Containment' })
  const page = doc.pages[0]
  const panel = addPanelSection(page, {
    x: 100,
    y: 200,
    width: 300,
    height: 200,
    borderStyle: 'ink',
  })
  const text = addTextSection(page, { x: 150, y: 260, width: 80, height: 40, content: 'Hi' })
  return { doc, page, panel, text }
}

describe('schema v3 containment', () => {
  it('is schema version 3', () => {
    expect(CURRENT_SCHEMA_VERSION).toBe(3)
  })

  it('parses a v2 document to v3 with every section top-level', () => {
    const { doc, panel } = pageWithPanel()
    const raw = JSON.parse(serializeDocument(doc))
    raw.schemaVersion = 2
    for (const section of raw.pages[0].sections) delete section.parentId
    // A stray field in a v2 file is not containment: v2 had none.
    raw.pages[0].sections[1].parentId = panel.id
    const parsed = parseDocument(JSON.stringify(raw))
    expect(parsed.schemaVersion).toBe(3)
    expect(parsed.pages[0].sections.map((s: Section) => s.parentId)).toEqual([null, null])
  })

  it('new sections are top-level; Add inputs accept a parent', () => {
    const { page, panel, text } = pageWithPanel()
    expect(panel.parentId).toBeNull()
    expect(text.parentId).toBeNull()
    const child = addTextSection(page, {
      x: 10,
      y: 20,
      width: 50,
      height: 30,
      content: 'In',
      parentId: panel.id,
    })
    expect(child.parentId).toBe(panel.id)
    expect(childrenOf(page, panel.id)).toEqual([child])
    expect(parentOf(page, child)).toBe(panel)
    expect(parentOf(page, text)).toBeNull()
  })

  it('absoluteRect adds the parent origin to local coordinates', () => {
    const { page, panel, text } = pageWithPanel()
    expect(absoluteRect(page, text)).toEqual({ x: 150, y: 260, width: 80, height: 40 })
    text.parentId = panel.id
    text.x = 10
    text.y = 20
    expect(absoluteRect(page, text)).toEqual({ x: 110, y: 220, width: 80, height: 40 })
    expect(toLocalPoint(page, panel.id, 110, 220)).toEqual({ x: 10, y: 20 })
    expect(toLocalPoint(page, null, 110, 220)).toEqual({ x: 110, y: 220 })
  })

  it('setSectionParent keeps the absolute position in both directions', () => {
    const { page, panel, text } = pageWithPanel()
    expect(setSectionParent(page, text.id, panel.id)).toBe(true)
    expect(text).toMatchObject({ parentId: panel.id, x: 50, y: 60 })
    expect(setSectionParent(page, text.id, null)).toBe(true)
    expect(text).toMatchObject({ parentId: null, x: 150, y: 260 })
  })

  it('setSectionParent refuses invalid parents', () => {
    const { page, panel, text } = pageWithPanel()
    const other = addPanelSection(page, { x: 0, y: 0, width: 50, height: 50, borderStyle: 'ink' })
    expect(setSectionParent(page, panel.id, other.id)).toBe(false) // panel as child
    expect(setSectionParent(page, text.id, 'missing')).toBe(false)
    const second = addTextSection(page, { x: 0, y: 0, width: 10, height: 10, content: 'x' })
    expect(setSectionParent(page, text.id, second.id)).toBe(false) // non-panel parent
    expect(setSectionParent(page, 'missing', panel.id)).toBe(false)
    expect(setSectionParent(page, text.id, null)).toBe(false) // unchanged
    expect(text).toMatchObject({ parentId: null, x: 150, y: 260 })
  })

  it('normalizeParents clears dangling, self, non-panel and panel parents', () => {
    const { page, panel, text } = pageWithPanel()
    const a = addTextSection(page, { x: 1, y: 2, width: 10, height: 10, content: 'a' })
    const b = addTextSection(page, { x: 3, y: 4, width: 10, height: 10, content: 'b' })
    text.parentId = 'missing'
    a.parentId = a.id
    b.parentId = text.id
    panel.parentId = 'whatever'
    normalizeParents(page)
    expect(page.sections.map((s) => s.parentId)).toEqual([null, null, null, null])
    expect(a).toMatchObject({ x: 1, y: 2 })
  })

  it('parse normalizes a dangling parentId and round-trips a valid child', () => {
    const { doc, page, panel, text } = pageWithPanel()
    setSectionParent(page, text.id, panel.id)
    const roundTrip = parseDocument(serializeDocument(doc))
    expect(roundTrip.pages[0].sections[1]).toMatchObject({ parentId: panel.id, x: 50, y: 60 })

    const raw = JSON.parse(serializeDocument(doc))
    raw.pages[0].sections[1].parentId = 'missing'
    expect(parseDocument(JSON.stringify(raw)).pages[0].sections[1].parentId).toBeNull()
  })
})
