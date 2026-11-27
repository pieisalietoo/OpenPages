import { describe, expect, it } from 'vitest'
import { createDocument, serializeDocument } from '../src/model/document'
import { createDocumentHistory } from '../src/model/document-history'
import { applyLayoutPreset } from '../src/model/layout-presets'
import { applyOp, applyOps, createOpsSession, type DocumentOp } from '../src/model/ops'
import { isPanelInFlow } from '../src/model/panel-flow'
import { addPanelSection, addTextSection } from '../src/model/section'

function firstPage(doc: ReturnType<typeof createDocument>) {
  const page = doc.pages[0]
  if (!page) throw new Error('expected a page')
  return page
}

describe('H1 ops patch list + undo/redo', () => {
  it('applyOp addPanel adds a panel on the target page', () => {
    const doc = createDocument({ title: 'Ops' })
    const page = firstPage(doc)
    const result = applyOp(doc, {
      type: 'addPanel',
      pageId: page.id,
      x: 40,
      y: 40,
      width: 200,
      height: 160,
    })
    expect(result.ok).toBe(true)
    if (!result.ok || !('section' in result)) return
    expect(result.section.type).toBe('panel')
    expect(page.sections).toContain(result.section)
  })

  it('applyOp removeSection deletes by id', () => {
    const doc = createDocument({ title: 'Ops' })
    const page = firstPage(doc)
    const panel = addPanelSection(page, {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      borderStyle: 'ink',
    })
    const result = applyOp(doc, {
      type: 'removeSection',
      pageId: page.id,
      sectionId: panel.id,
    })
    expect(result.ok).toBe(true)
    expect(page.sections.find((s) => s.id === panel.id)).toBeUndefined()
  })

  it('applyOps applies a patch list in order', () => {
    const doc = createDocument({ title: 'Ops' })
    const page = firstPage(doc)
    const results = applyOps(doc, [
      {
        type: 'addPanel',
        pageId: page.id,
        x: 10,
        y: 10,
        width: 120,
        height: 90,
      },
      {
        type: 'addPanel',
        pageId: page.id,
        x: 140,
        y: 10,
        width: 120,
        height: 90,
      },
    ])
    expect(results.every((r) => r.ok)).toBe(true)
    expect(page.sections.filter((s) => s.type === 'panel')).toHaveLength(2)
  })

  it('createOpsSession undo/redo restores document snapshots around ops', () => {
    const doc = createDocument({ title: 'Ops' })
    const page = firstPage(doc)
    const session = createOpsSession(doc)
    const before = serializeDocument(doc)

    session.apply({
      type: 'addPanel',
      pageId: page.id,
      x: 20,
      y: 20,
      width: 100,
      height: 80,
    })
    expect(page.sections).toHaveLength(1)
    expect(session.canUndo()).toBe(true)

    const undone = session.undo()
    expect(undone).toBe(true)
    expect(serializeDocument(doc)).toBe(before)
    expect(firstPage(doc).sections).toHaveLength(0)
    expect(session.canRedo()).toBe(true)

    const redone = session.redo()
    expect(redone).toBe(true)
    expect(firstPage(doc).sections).toHaveLength(1)
  })

  it('R6.1 two sessions on one DocumentHistory share one stack', () => {
    const doc = createDocument({ title: 'Shared' })
    const page = firstPage(doc)
    const history = createDocumentHistory(doc)
    const a = createOpsSession(doc, { history })
    const b = createOpsSession(doc, { history })
    const add = { type: 'addPanel', pageId: page.id, x: 0, y: 0, width: 50, height: 50 } as const
    a.apply(add)
    b.apply(add)
    expect(page.sections).toHaveLength(2)
    expect(a.undo()).toBe(true)
    expect(firstPage(doc).sections).toHaveLength(1)
    expect(b.undo()).toBe(true)
    expect(firstPage(doc).sections).toHaveLength(0)
    expect([a.canUndo(), b.canUndo(), history.canRedo()]).toEqual([false, false, true])
  })
})

describe('R4.5 panel flow ops', () => {
  function comic() {
    const doc = createDocument({ title: 'Flow ops' })
    const page = firstPage(doc)
    applyLayoutPreset(page, 'comic-2x2', { gutter: 10 })
    const ids = page.sections.map((s) => s.id)
    return { doc, page, pageId: page.id, ids }
  }

  it('applies every flow op and returns the affected panels', () => {
    const { doc, page, pageId, ids } = comic()
    const [a, b, c, d] = ids as [string, string, string, string]
    const ok = (op: DocumentOp) => {
      const result = applyOp(doc, op)
      if (!result.ok) throw new Error(result.error)
      return result
    }
    expect(ok({ type: 'mergePanels', pageId, panelIds: [a, b] })).toMatchObject({
      panels: [{ id: a }],
    })
    const split = ok({ type: 'splitPanel', pageId, panelId: c, parts: 2, direction: 'vertical' })
    expect('panels' in split && split.panels).toHaveLength(2)
    const added = ok({ type: 'addPanelInFlow', pageId, atIndex: 0 })
    const addedId = 'panels' in added ? added.panels[0]?.id : undefined
    expect(isPanelInFlow(page, addedId as string)).toBe(true)
    ok({ type: 'detachPanelFromFlow', pageId, panelId: d })
    expect(isPanelInFlow(page, d)).toBe(false)
    ok({ type: 'attachPanelToFlow', pageId, panelId: d })
    expect(isPanelInFlow(page, d)).toBe(true)
    ok({ type: 'removePanelFromFlow', pageId, panelId: d })
    expect(page.sections.some((s) => s.id === d)).toBe(false)
    ok({ type: 'reflowPage', pageId, gutter: 20 })
    expect(page.panelFlow?.gutter).toBe(20)
    ok({ type: 'setPanelClipContent', pageId, sectionId: a, clipContent: false })
    expect(page.sections.find((s) => s.id === a)).toMatchObject({ clipContent: false })
  })

  it('turns failures into { ok: false } without changing the document', () => {
    const { doc, pageId, ids } = comic()
    const [a, , , d] = ids as [string, string, string, string]
    const text = addTextSection(firstPage(doc), { x: 0, y: 0, width: 5, height: 5, content: 't' })
    const before = serializeDocument(doc)
    const failing: DocumentOp[] = [
      { type: 'mergePanels', pageId, panelIds: [a, d] },
      { type: 'splitPanel', pageId, panelId: a, parts: 1 },
      { type: 'removePanelFromFlow', pageId, panelId: 'ghost' },
      { type: 'detachPanelFromFlow', pageId, panelId: 'ghost' },
      { type: 'attachPanelToFlow', pageId, panelId: a },
      { type: 'setPanelClipContent', pageId, sectionId: text.id, clipContent: false },
      { type: 'reflowPage', pageId: 'ghost' },
    ]
    for (const op of failing) {
      const result = applyOp(doc, op)
      expect(result.ok, op.type).toBe(false)
      expect(!result.ok && result.error.length > 0).toBe(true)
    }
    expect(serializeDocument(doc)).toBe(before)
  })

  it('a session undo restores the tree and the geometry', () => {
    const { doc, pageId, ids } = comic()
    const session = createOpsSession(doc)
    const before = serializeDocument(doc)
    session.apply({ type: 'mergePanels', pageId, panelIds: [ids[0] as string, ids[1] as string] })
    expect(serializeDocument(doc)).not.toBe(before)
    session.undo()
    expect(JSON.parse(serializeDocument(doc))).toEqual(JSON.parse(before))
    expect(firstPage(doc).panelFlow?.root.children).toHaveLength(2)
  })
})
