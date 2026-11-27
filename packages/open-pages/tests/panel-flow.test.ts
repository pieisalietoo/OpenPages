import { describe, expect, it } from 'vitest'
import {
  createDocument,
  type OpenPagesDocument,
  type Page,
  parseDocument,
  serializeDocument,
} from '../src/model/document'
import { applyLayoutPreset } from '../src/model/layout-presets'
import { duplicatePage } from '../src/model/pages'
import {
  addPanelInFlow,
  attachPanelToFlow,
  canMergePanels,
  detachPanelFromFlow,
  type FlowNode,
  inferFlowFromGeometry,
  isPanelInFlow,
  layoutFlow,
  mergePanels,
  normalizeFlow,
  reflowPagePanels,
  removePanelFromFlow,
  setPagePanelFlow,
  splitPanel,
} from '../src/model/panel-flow'
import {
  addPanelSection,
  addTextSection,
  deleteSection,
  type PanelSection,
} from '../src/model/section'

// A4 page, margins 48: content box x 48, y 48, w 698, h 1027.
function blankPage(): { doc: OpenPagesDocument; page: Page } {
  const doc = createDocument({ title: 'Flow' })
  return { doc, page: doc.pages[0] }
}

const panels = (page: Page) => page.sections.filter((s): s is PanelSection => s.type === 'panel')
const box = (p: PanelSection) => [p.x, p.y, p.width, p.height]
const leaf = (panelId: string, weight = 1): FlowNode => ({ kind: 'panel', panelId, weight })
const row = (children: FlowNode[], weight = 1): FlowNode => ({ kind: 'row', weight, children })
const col = (children: FlowNode[], weight = 1) => ({ kind: 'column' as const, weight, children })

function expectBoxes(actual: PanelSection[], expected: number[][]) {
  expect(actual).toHaveLength(expected.length)
  actual.forEach((p, i) => {
    box(p).forEach((v, j) => {
      expect(v).toBeCloseTo(expected[i][j], 6)
    })
  })
}

function nPanels(page: Page, n: number): PanelSection[] {
  return Array.from({ length: n }, (_, i) => {
    const p = addPanelSection(page, { x: 0, y: 0, width: 10, height: 10, borderStyle: 'ink' })
    p.id = `p${i}`
    return p
  })
}

describe('R4.1 presets build the flow tree', () => {
  it('comic-2x2 = column[row[a, b], row[c, d]] laid out in the content box', () => {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-2x2', { gutter: 10 })
    const [a, b, c, d] = panels(page).map((p) => p.id)
    expect(page.panelFlow).toEqual({
      gutter: 10,
      root: col([row([leaf(a), leaf(b)]), row([leaf(c), leaf(d)])]),
    })
    expectBoxes(panels(page), [
      [48, 48, 344, 508.5],
      [402, 48, 344, 508.5],
      [48, 566.5, 344, 508.5],
      [402, 566.5, 344, 508.5],
    ])
    expect(panels(page).map((p) => p.readingIndex)).toEqual([0, 1, 2, 3])
    expect(page).not.toHaveProperty('panelFlowGutter')
  })

  it('comic-widescreen = three full-width tiers', () => {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-widescreen', { gutter: 10 })
    const ids = panels(page).map((p) => p.id)
    expect(page.panelFlow?.root).toEqual(col(ids.map((id) => leaf(id))))
    const h = (1027 - 20) / 3
    expectBoxes(panels(page), [
      [48, 48, 698, h],
      [48, 48 + h + 10, 698, h],
      [48, 48 + 2 * (h + 10), 698, h],
    ])
  })

  it('comic-splash-inset: the splash is in flow, the inset floats with its own geometry', () => {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-splash-inset', { gutter: 12 })
    const [splash, inset] = panels(page)
    expect(page.panelFlow?.root).toEqual(col([leaf(splash.id)]))
    const insetBox = box(inset)
    layoutFlow(page)
    expect(box(inset)).toEqual(insetBox)
    expect(box(splash)).toEqual([48, 48, 698, 1027])
    expect([splash.readingIndex, inset.readingIndex]).toEqual([0, 1])
  })

  it('layoutFlow restores the preset geometry and never moves other sections', () => {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-3x3', { gutter: 8 })
    const before = panels(page).map(box)
    const text = addTextSection(page, { x: 5, y: 6, width: 70, height: 20, content: 't' })
    for (const p of panels(page)) Object.assign(p, { x: 1, y: 2, width: 3, height: 4 })
    layoutFlow(page)
    expectBoxes(panels(page), before)
    expect(text).toMatchObject({ x: 5, y: 6, width: 70, height: 20 })
  })
})

describe('R4.1 normalizeFlow', () => {
  it('rule 1: drops leaves of missing panels and duplicate leaves', () => {
    const { page } = blankPage()
    nPanels(page, 2)
    page.panelFlow = { gutter: 0, root: col([leaf('p0'), leaf('ghost'), leaf('p1'), leaf('p0')]) }
    normalizeFlow(page)
    expect(page.panelFlow?.root).toEqual(col([leaf('p0'), leaf('p1')]))
  })

  it('rule 2: drops empty containers', () => {
    const { page } = blankPage()
    nPanels(page, 2)
    page.panelFlow = {
      gutter: 0,
      root: col([row([]), leaf('p0'), row([leaf('ghost')]), leaf('p1')]),
    }
    normalizeFlow(page)
    expect(page.panelFlow?.root).toEqual(col([leaf('p0'), leaf('p1')]))
  })

  it('rule 3: a single-child container is replaced by the child, which takes its weight', () => {
    const { page } = blankPage()
    nPanels(page, 2)
    page.panelFlow = { gutter: 0, root: col([row([leaf('p0', 5)], 3), leaf('p1')]) }
    normalizeFlow(page)
    expect(page.panelFlow?.root).toEqual(col([leaf('p0', 3), leaf('p1')]))
  })

  it('rule 4: a same-kind child container is spliced with scaled weights', () => {
    const { page } = blankPage()
    nPanels(page, 3)
    page.panelFlow = {
      gutter: 0,
      root: col([row([leaf('p0', 1), row([leaf('p1', 1), leaf('p2', 3)], 2)]), leaf('p0')]),
    }
    normalizeFlow(page)
    expect(page.panelFlow?.root).toEqual(
      col([row([leaf('p0', 1), leaf('p1', 0.5), leaf('p2', 1.5)])]),
    )
  })

  it('rule 5: nothing left deletes the flow; a row root is wrapped in a column', () => {
    const { page } = blankPage()
    nPanels(page, 2)
    page.panelFlow = { gutter: 4, root: col([row([leaf('ghost')])]) }
    normalizeFlow(page)
    expect(page.panelFlow).toBeUndefined()
    page.panelFlow = { gutter: 4, root: row([leaf('p0'), leaf('p1')]) as never }
    normalizeFlow(page)
    expect(page.panelFlow?.root).toEqual(col([row([leaf('p0'), leaf('p1')])]))
  })
})

describe('R4.1 reading order', () => {
  it('is depth-first for in-flow panels; floating panels keep their slot', () => {
    const { page } = blankPage()
    const [a, b, c, d, e] = nPanels(page, 5)
    a.readingIndex = 0
    e.readingIndex = 1 // floating
    b.readingIndex = 2
    c.readingIndex = 3
    d.readingIndex = 4
    page.panelFlow = {
      gutter: 0,
      root: col([row([leaf(a.id), col([leaf(c.id), leaf(b.id)])]), leaf(d.id)]),
    }
    layoutFlow(page)
    expect([a, e, c, b, d].map((p) => p.readingIndex)).toEqual([0, 1, 2, 3, 4])
  })
})

describe('R4.1 parse, migration, inference', () => {
  it('round-trips the tree', () => {
    const { doc, page } = blankPage()
    applyLayoutPreset(page, 'comic-2x3', { gutter: 6 })
    expect(parseDocument(serializeDocument(doc)).pages[0].panelFlow).toEqual(page.panelFlow)
  })

  it('drops an invalid tree', () => {
    const { doc, page } = blankPage()
    applyLayoutPreset(page, 'comic-2x2')
    const raw = JSON.parse(serializeDocument(doc))
    raw.pages[0].panelFlow.root.children[0].weight = 0
    expect(parseDocument(JSON.stringify(raw)).pages[0].panelFlow).toBeUndefined()
  })

  it('v2 panelFlowGutter migrates to an inferred tree without moving anything', () => {
    const { doc, page } = blankPage()
    applyLayoutPreset(page, 'comic-2x2', { gutter: 10 })
    const raw = JSON.parse(serializeDocument(doc))
    raw.schemaVersion = 2
    delete raw.pages[0].panelFlow
    raw.pages[0].panelFlowGutter = 10
    for (const s of raw.pages[0].sections) delete s.parentId
    const migrated = parseDocument(JSON.stringify(raw)).pages[0]
    expect(panels(migrated).map(box)).toEqual(panels(page).map(box))
    const [a, b, c, d] = panels(migrated).map((p) => p.id)
    expect(migrated.panelFlow).toEqual({
      gutter: 10,
      root: col([
        row([leaf(a, 344), leaf(b, 344)], 508.5),
        row([leaf(c, 344), leaf(d, 344)], 508.5),
      ]),
    })
    expect(migrated).not.toHaveProperty('panelFlowGutter')
  })

  it('infers three tiers of 1, 2 and 3 panels', () => {
    const { page } = blankPage()
    const ps = nPanels(page, 6)
    const boxes = [
      [0, 0, 300, 100],
      [0, 110, 140, 100],
      [150, 110, 150, 100],
      [0, 220, 90, 100],
      [100, 220, 90, 100],
      [200, 220, 100, 100],
    ]
    ps.forEach((p, i) => {
      const [x, y, width, height] = boxes[i]
      Object.assign(p, { x, y, width, height })
    })
    inferFlowFromGeometry(page, 10)
    expect(page.panelFlow?.root).toEqual(
      col([
        leaf('p0', 100),
        row([leaf('p1', 140), leaf('p2', 150)], 100),
        row([leaf('p3', 90), leaf('p4', 90), leaf('p5', 100)], 100),
      ]),
    )
    expect(panels(page).map(box)).toEqual(boxes)
  })

  it('an inset overlapping an earlier panel stays floating', () => {
    const { page } = blankPage()
    const [splash, inset] = nPanels(page, 2)
    Object.assign(splash, { x: 0, y: 0, width: 400, height: 600, readingIndex: 0 })
    Object.assign(inset, { x: 250, y: 450, width: 100, height: 100, readingIndex: 1 })
    inferFlowFromGeometry(page, 12)
    expect(page.panelFlow).toEqual({ gutter: 12, root: col([leaf(splash.id)]) })
  })

  it('reflowPagePanels infers a missing flow, then lays it out with the given gutter', () => {
    const { page } = blankPage()
    const [a, b] = nPanels(page, 2)
    Object.assign(a, { x: 48, y: 48, width: 300, height: 200 })
    Object.assign(b, { x: 400, y: 48, width: 300, height: 200 })
    reflowPagePanels(page, { gutter: 20 })
    expect(page.panelFlow?.gutter).toBe(20)
    expectBoxes(
      [a, b],
      [
        [48, 48, 339, 1027],
        [407, 48, 339, 1027],
      ],
    )
  })

  it('duplicating a page remaps the flow to the copied panels', () => {
    const { doc, page } = blankPage()
    applyLayoutPreset(page, 'comic-2x2')
    const copy = duplicatePage(doc, 0)
    if (!copy) throw new Error('no copy')
    const ids = panels(copy).map((p) => p.id)
    expect(copy.panelFlow?.root).toEqual(
      col([row([leaf(ids[0]), leaf(ids[1])]), row([leaf(ids[2]), leaf(ids[3])])]),
    )
  })

  it('is public API', async () => {
    const api = (await import('../src/index')) as Record<string, unknown>
    for (const name of ['normalizeFlow', 'layoutFlow', 'inferFlowFromGeometry']) {
      expect(typeof api[name], name).toBe('function')
    }
  })
})

describe('R4.2 mergePanels', () => {
  const snapshot = (page: Page) => JSON.parse(JSON.stringify(page))

  it('comic-2x2: merging the top two gives exactly their union; the bottom row is unchanged', () => {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-2x2', { gutter: 10 })
    const [a, b, c, d] = panels(page)
    const bottom = [box(c), box(d)]
    expect(canMergePanels(page, [b.id, a.id])).toBe(true)
    const merged = mergePanels(page, [b.id, a.id])
    expect(merged.id).toBe(a.id)
    expect(panels(page).map((p) => p.id)).toEqual([a.id, c.id, d.id])
    expectBoxes([a, c, d], [[48, 48, 698, 508.5], ...bottom])
    expect(page.panelFlow?.root).toEqual(col([leaf(a.id), row([leaf(c.id), leaf(d.id)])]))
    expect(panels(page).map((p) => p.readingIndex)).toEqual([0, 1, 2])
  })

  it('a partial merge is exactly the union and the sibling keeps its size', () => {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-3x3', { gutter: 8 })
    const [a, b, c] = panels(page)
    const union = [a.x, a.y, b.x + b.width - a.x, a.height]
    const sibling = box(c)
    mergePanels(page, [a.id, b.id])
    expectBoxes([a, c], [union, sibling])
    // Weights of the container become extents (px), so gutters are not redistributed.
    const tier = page.panelFlow?.root.children[0]
    if (tier?.kind !== 'row') throw new Error('expected a row')
    expect(tier.children[0]?.weight).toBeCloseTo(union[2], 6)
    expect(tier.children[1]?.weight).toBeCloseTo(sibling[2], 6)
  })

  it('children of merged-away panels keep their absolute position in the survivor', () => {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-2x2', { gutter: 10 })
    const [a, b] = panels(page)
    const child = addTextSection(page, {
      x: 10,
      y: 20,
      width: 30,
      height: 30,
      content: 'c',
      parentId: b.id,
    })
    const abs = [b.x + 10, b.y + 20]
    mergePanels(page, [a.id, b.id])
    expect(child.parentId).toBe(a.id)
    expect([a.x + child.x, a.y + child.y]).toEqual(abs)
  })

  it('merging a whole row collapses the container', () => {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-2x3')
    const [a, b, c, d, e, f] = panels(page).map((p) => p.id)
    mergePanels(page, [a, b, c])
    expect(page.panelFlow?.root).toEqual(col([leaf(a), row([leaf(d), leaf(e), leaf(f)])]))
  })

  it('refuses non-siblings, non-adjacent siblings and floating panels, changing nothing', () => {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-3x3')
    const [a, b, c, d] = panels(page).map((p) => p.id)
    const floating = addPanelSection(page, { x: 0, y: 0, width: 5, height: 5, borderStyle: 'ink' })
    const before = snapshot(page)
    const error = 'mergePanels: panels must be adjacent siblings in the flow'
    for (const ids of [[a, d], [a, c], [a, floating.id], [a], [a, 'ghost']]) {
      expect(canMergePanels(page, ids)).toBe(false)
      expect(() => mergePanels(page, ids)).toThrow(error)
      expect(snapshot(page)).toEqual(before)
    }
    expect(canMergePanels(page, [b, c])).toBe(true)
  })
})

describe('R4.3 splitPanel', () => {
  function grid2x2() {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-2x2', { gutter: 10 })
    return { page, ps: panels(page) }
  }

  it('horizontal split in a row adds siblings inside the original box', () => {
    const { page, ps } = grid2x2()
    const [a, b, c, d] = ps
    const others = [b, c, d].map(box)
    const parts = splitPanel(page, a.id, 2)
    expect(parts[0]).toBe(a)
    const [, a2] = parts
    expect(page.panelFlow?.root.children[0]).toMatchObject({
      kind: 'row',
      children: [{ panelId: a.id }, { panelId: a2.id }, { panelId: b.id }],
    })
    expectBoxes([a, a2, b, c, d], [[48, 48, 167, 508.5], [225, 48, 167, 508.5], ...others])
  })

  it('vertical split in a row nests a column', () => {
    const { page, ps } = grid2x2()
    const [a, b] = ps
    const bBox = box(b)
    const [, a2] = splitPanel(page, a.id, 2, { direction: 'vertical' })
    expect(page.panelFlow?.root.children[0]).toEqual(
      row([col([leaf(a.id), leaf(a2.id)]), leaf(b.id)]),
    )
    expectBoxes([a, a2, b], [[48, 48, 344, 249.25], [48, 307.25, 344, 249.25], bBox])
  })

  it('splits a tier in three; other tiers are untouched', () => {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-widescreen', { gutter: 10 })
    const [t1, t2, t3] = panels(page)
    const rest = [box(t2), box(t3)]
    const parts = splitPanel(page, t1.id, 3)
    const h = t1.height
    expectBoxes(
      [...parts, t2, t3],
      [[48, 48, 226, h], [284, 48, 226, h], [520, 48, 226, h], ...rest],
    )
    expect(panels(page).map((p) => p.readingIndex)).toEqual([0, 3, 4, 1, 2])
  })

  it('a floating panel splits geometrically and its parts float', () => {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-splash-inset', { gutter: 12 })
    const [splash, inset] = panels(page)
    const [x, y, w, h] = box(inset)
    const [, part] = splitPanel(page, inset.id, 2)
    expectBoxes(
      [inset, part],
      [
        [x, y, (w - 12) / 2, h],
        [x + (w - 12) / 2 + 12, y, (w - 12) / 2, h],
      ],
    )
    expect(page.panelFlow?.root).toEqual(col([leaf(splash.id)]))
    expect([splash, inset, part].map((p) => p.readingIndex)).toEqual([0, 1, 2])
  })

  it('children stay in part one; new parts copy the panel look', () => {
    const { page, ps } = grid2x2()
    const [a] = ps
    Object.assign(a, {
      borderStyle: 'rounded',
      clipContent: false,
      borderWidth: 5,
      borderColor: '#123456',
      backgroundColor: '#abcdef',
    })
    const child = addTextSection(page, {
      x: 5,
      y: 6,
      width: 10,
      height: 10,
      content: 'c',
      parentId: a.id,
    })
    const abs = [a.x + 5, a.y + 6]
    const [, a2] = splitPanel(page, a.id, 2)
    expect(child.parentId).toBe(a.id)
    expect([a.x + child.x, a.y + child.y]).toEqual(abs)
    expect(a2).toMatchObject({
      borderStyle: 'rounded',
      clipContent: false,
      borderWidth: 5,
      borderColor: '#123456',
      backgroundColor: '#abcdef',
    })
  })

  it('needs at least two parts', () => {
    const { page, ps } = grid2x2()
    expect(() => splitPanel(page, ps[0].id, 1)).toThrow('splitPanel requires parts >= 2')
  })
})

describe('R4.4 add, remove, detach, attach', () => {
  function grid2x2() {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-2x2', { gutter: 10 })
    return { page, ps: panels(page) }
  }

  it('addPanelInFlow appends to the last leaf container; other tiers are untouched', () => {
    const { page, ps } = grid2x2()
    const [a, b, c, d] = ps
    const top = [box(a), box(b)]
    const added = addPanelInFlow(page)
    expect(page.panelFlow?.root.children[1]).toEqual(row([leaf(c.id), leaf(d.id), leaf(added.id)]))
    expectBoxes(
      [a, b, c, d, added],
      [...top, [48, 566.5, 226, 508.5], [284, 566.5, 226, 508.5], [520, 566.5, 226, 508.5]],
    )
    expect(added.readingIndex).toBe(4)
  })

  it('addPanelInFlow(atIndex) goes before the in-flow panel at that index', () => {
    const { page, ps } = grid2x2()
    const [a, b, c, d] = ps
    const added = addPanelInFlow(page, 1)
    expect(page.panelFlow?.root.children[0]).toEqual(row([leaf(a.id), leaf(added.id), leaf(b.id)]))
    expect([a, added, b, c, d].map((p) => p.readingIndex)).toEqual([0, 1, 2, 3, 4])
  })

  it('addPanelInFlow on a page without flow starts one', () => {
    const { page } = blankPage()
    const added = addPanelInFlow(page)
    expect(page.panelFlow?.root).toEqual(col([leaf(added.id)]))
    expect(box(added)).toEqual([48, 48, 698, 1027])
  })

  it('removing the last panel of a tier removes the tier and the others grow', () => {
    const { page, ps } = grid2x2()
    const [a, b, c, d] = ps
    const child = addTextSection(page, {
      x: 1,
      y: 1,
      width: 5,
      height: 5,
      content: 'x',
      parentId: c.id,
    })
    expect(removePanelFromFlow(page, c.id)).toBe(true)
    expect(page.sections).not.toContain(child)
    expectBoxes([d], [[48, 566.5, 698, 508.5]])
    removePanelFromFlow(page, d.id)
    expect(page.panelFlow?.root).toEqual(col([row([leaf(a.id), leaf(b.id)])]))
    expectBoxes(
      [a, b],
      [
        [48, 48, 344, 1027],
        [402, 48, 344, 1027],
      ],
    )
    expect(removePanelFromFlow(page, 'ghost')).toBe(false)
  })

  it('detach keeps the panel where it is; attach brings it back into the flow', () => {
    const { page, ps } = grid2x2()
    const [a, b] = ps
    const aBox = box(a)
    expect(detachPanelFromFlow(page, a.id)).toBe(true)
    expect(isPanelInFlow(page, a.id)).toBe(false)
    expect(box(a)).toEqual(aBox)
    expectBoxes([b], [[48, 48, 698, 508.5]])
    expect(detachPanelFromFlow(page, a.id)).toBe(false)
    expect(attachPanelToFlow(page, a.id, 0)).toBe(true)
    expect(isPanelInFlow(page, a.id)).toBe(true)
    expect(a.readingIndex).toBe(0)
  })

  it('deleteSection on an in-flow panel re-lays the flow', () => {
    const { page, ps } = grid2x2()
    const [, , c, d] = ps
    deleteSection(page, c.id)
    expectBoxes([d], [[48, 566.5, 698, 508.5]])
  })

  it('splash + inset survive add and remove without being re-gridded', () => {
    const { page } = blankPage()
    applyLayoutPreset(page, 'comic-splash-inset', { gutter: 12 })
    const [splash, inset] = panels(page)
    const insetBox = box(inset)
    const added = addPanelInFlow(page)
    expect(page.panelFlow?.root).toEqual(col([leaf(splash.id), leaf(added.id)]))
    expect(box(inset)).toEqual(insetBox)
    expect([splash, inset, added].map((p) => p.readingIndex)).toEqual([0, 1, 2])
    removePanelFromFlow(page, added.id)
    expect(box(splash)).toEqual([48, 48, 698, 1027])
    expect(box(inset)).toEqual(insetBox)
  })

  it('setPagePanelFlow arranges exactly these panels as a grid; the rest float', () => {
    const { page, ps } = grid2x2()
    const [a, b, c, d] = ps
    const aBox = box(a)
    setPagePanelFlow(page, [d.id, c.id, b.id])
    expect(page.panelFlow).toEqual({
      gutter: 10,
      root: col([row([leaf(d.id), leaf(c.id)]), leaf(b.id)]),
    })
    expect(box(a)).toEqual(aBox)
    expect([a, d, c, b].map((p) => p.readingIndex)).toEqual([0, 1, 2, 3])
  })
})
