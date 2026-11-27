import { describe, expect, it } from 'vitest'
import { childrenOf } from '../src/model/containment'
import { createDocument } from '../src/model/document'
import { duplicatePage } from '../src/model/pages'
import {
  addPanelSection,
  addTextSection,
  bringForward,
  bringToFront,
  deleteSection,
  duplicateSection,
  sendBackward,
  sendToBack,
} from '../src/model/section'

function setup() {
  const doc = createDocument({ title: 'Lifecycle' })
  const page = doc.pages[0]
  const panel = addPanelSection(page, {
    x: 100,
    y: 100,
    width: 200,
    height: 200,
    borderStyle: 'ink',
  })
  const text = (content: string, parentId: string | null = panel.id) =>
    addTextSection(page, { x: 10, y: 10, width: 50, height: 20, content, parentId })
  return { doc, page, panel, text }
}

const ids = (sections: { id: string }[]) => sections.map((s) => s.id)

describe('containment lifecycle', () => {
  it('deleting a panel deletes its children, not other sections', () => {
    const { page, panel, text } = setup()
    text('a')
    const outside = text('out', null)
    text('b')
    expect(deleteSection(page, panel.id)).toBe(true)
    expect(ids(page.sections)).toEqual([outside.id])
  })

  it('duplicating a panel clones its children pointing at the copy', () => {
    const { page, panel, text } = setup()
    const a = text('a')
    a.x = 30
    const copy = duplicateSection(page, panel.id)
    if (!copy) throw new Error('no copy')
    const copied = childrenOf(page, copy.id)
    expect(copied).toHaveLength(1)
    expect(copied[0].id).not.toBe(a.id)
    expect(copied[0]).toMatchObject({ content: 'a', x: 30, y: 10 })
    expect(childrenOf(page, panel.id)).toEqual([a])
  })

  it('duplicating a child keeps its parent', () => {
    const { page, panel, text } = setup()
    const copy = duplicateSection(page, text('a').id)
    expect(copy?.parentId).toBe(panel.id)
  })

  it('duplicating a page remaps parentId to the copied panels', () => {
    const { doc, panel, text } = setup()
    text('a')
    const copy = duplicatePage(doc, 0)
    if (!copy) throw new Error('no copy')
    const [newPanel, child] = copy.sections
    expect(newPanel.id).not.toBe(panel.id)
    expect(child.parentId).toBe(newPanel.id)
  })

  it('z-order commands move a section among its siblings only', () => {
    const { page, text } = setup()
    const a = text('a')
    const top1 = text('t1', null)
    const b = text('b')
    const top2 = text('t2', null)
    const c = text('c')
    const order = () => ids(page.sections)
    const p = page.sections[0].id

    expect(bringForward(page, a.id)).toBe(true)
    expect(order()).toEqual([p, b.id, top1.id, a.id, top2.id, c.id])
    expect(bringToFront(page, b.id)).toBe(true)
    expect(order()).toEqual([p, a.id, top1.id, c.id, top2.id, b.id])
    expect(sendToBack(page, b.id)).toBe(true)
    expect(order()).toEqual([p, b.id, top1.id, a.id, top2.id, c.id])
    expect(sendBackward(page, c.id)).toBe(true)
    expect(order()).toEqual([p, b.id, top1.id, c.id, top2.id, a.id])
    expect(sendBackward(page, b.id)).toBe(false) // already first among siblings
    expect(bringForward(page, top2.id)).toBe(false) // last top-level
    expect(sendBackward(page, top1.id)).toBe(true)
    expect(order()).toEqual([top1.id, b.id, p, c.id, top2.id, a.id])
  })
})
