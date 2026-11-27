import type { Page } from './document'
import type { Rect } from './runaround'
import { addPanelSection, deleteSection, type PanelSection, type Section } from './section'

/** A leaf: one panel. Weights are relative among siblings (positive, default 1). */
export type FlowLeaf = { kind: 'panel'; panelId: string; weight: number }
/** Lays its children left → right. */
export type FlowRow = { kind: 'row'; weight: number; children: FlowNode[] }
/** Lays its children top → bottom. */
export type FlowColumn = { kind: 'column'; weight: number; children: FlowNode[] }
export type FlowNode = FlowLeaf | FlowRow | FlowColumn
/** Panel layout structure of a page (Spec R4). The root is the column of tiers. */
export type PanelFlow = { gutter: number; root: FlowColumn }

export type PanelFlowOptions = {
  gutter?: number
}

type PageLike = Pick<Page, 'width' | 'height' | 'margins' | 'sections' | 'panelFlow'>

const DEFAULT_GUTTER = 12

function contentBox(page: PageLike): Rect {
  return {
    x: page.margins.left,
    y: page.margins.top,
    width: page.width - page.margins.left - page.margins.right,
    height: page.height - page.margins.top - page.margins.bottom,
  }
}

function panelsOf(page: PageLike): PanelSection[] {
  return page.sections.filter((s): s is PanelSection => s.type === 'panel')
}

function normalizeNode(node: FlowNode, panelIds: Set<string>, seen: Set<string>): FlowNode | null {
  if (node.kind === 'panel') {
    if (!panelIds.has(node.panelId) || seen.has(node.panelId)) return null
    seen.add(node.panelId)
    return node
  }
  const children: FlowNode[] = []
  for (const child of node.children) {
    const next = normalizeNode(child, panelIds, seen)
    if (!next) continue
    if (next.kind === node.kind) {
      const sum = next.children.reduce((total, g) => total + g.weight, 0)
      for (const g of next.children) {
        children.push({ ...g, weight: (g.weight / sum) * next.weight })
      }
    } else {
      children.push(next)
    }
  }
  if (children.length === 0) return null
  if (children.length === 1) return { ...(children[0] as FlowNode), weight: node.weight }
  return { kind: node.kind, weight: node.weight, children }
}

/**
 * Drops leaves of missing / duplicate panels and empty containers, collapses single-child
 * containers and splices same-kind children (Spec R4 §3.2). No flow left → `panelFlow` removed.
 */
export function normalizeFlow(page: PageLike): void {
  const flow = page.panelFlow
  if (!flow) return
  const ids = new Set(panelsOf(page).map((p) => p.id))
  const root = normalizeNode(flow.root, ids, new Set())
  if (!root) {
    delete page.panelFlow
    return
  }
  flow.root = root.kind === 'column' ? root : { kind: 'column', weight: 1, children: [root] }
}

function layoutNode(
  page: PageLike,
  node: FlowNode,
  rect: Rect,
  gutter: number,
  order: string[],
): void {
  if (node.kind === 'panel') {
    const panel = panelsOf(page).find((p) => p.id === node.panelId)
    if (!panel) return
    Object.assign(panel, rect)
    order.push(panel.id)
    return
  }
  const across = node.kind === 'row'
  const sum = node.children.reduce((total, c) => total + c.weight, 0)
  const available = (across ? rect.width : rect.height) - gutter * (node.children.length - 1)
  let pos = across ? rect.x : rect.y
  for (const child of node.children) {
    const size = (available * child.weight) / sum
    const childRect = across
      ? { x: pos, y: rect.y, width: size, height: rect.height }
      : { x: rect.x, y: pos, width: rect.width, height: size }
    layoutNode(page, child, childRect, gutter, order)
    pos += size + gutter
  }
}

/**
 * Lays in-flow panels into the content box and renumbers reading order: in-flow panels
 * depth-first, floating panels keep their relative slot; indices dense `0..n-1`.
 */
export function layoutFlow(page: PageLike): void {
  const order: string[] = []
  const flow = page.panelFlow
  if (flow) layoutNode(page, flow.root, contentBox(page), flow.gutter, order)
  const byId = new Map(panelsOf(page).map((p) => [p.id, p]))
  const inFlow = new Set(order)
  let next = 0
  const sorted = [...byId.values()].sort((a, b) => a.readingIndex - b.readingIndex)
  sorted
    .map((p) => (inFlow.has(p.id) ? (byId.get(order[next++] as string) as PanelSection) : p))
    .forEach((p, index) => {
      p.readingIndex = index
    })
}

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/**
 * Builds `panelFlow` from current geometry without moving anything: a panel overlapping an
 * earlier one (reading order) floats; the rest form tiers by vertical centre, cells by x;
 * weights = current heights (tiers) and widths (cells).
 */
export function inferFlowFromGeometry(page: PageLike, gutter: number): void {
  const inFlow: PanelSection[] = []
  for (const panel of [...panelsOf(page)].sort((a, b) => a.readingIndex - b.readingIndex)) {
    if (!inFlow.some((other) => overlaps(panel, other))) inFlow.push(panel)
  }
  const tiers: Array<{ top: number; bottom: number; cells: PanelSection[] }> = []
  for (const panel of [...inFlow].sort((a, b) => a.y - b.y)) {
    const centre = panel.y + panel.height / 2
    const tier = tiers.at(-1)
    if (tier && centre >= tier.top && centre <= tier.bottom) {
      tier.cells.push(panel)
      tier.bottom = Math.max(tier.bottom, panel.y + panel.height)
    } else {
      tiers.push({ top: panel.y, bottom: panel.y + panel.height, cells: [panel] })
    }
  }
  page.panelFlow = {
    gutter,
    root: {
      kind: 'column',
      weight: 1,
      children: tiers.map(
        (tier): FlowNode => ({
          kind: 'row',
          weight: tier.bottom - tier.top,
          children: [...tier.cells]
            .sort((a, b) => a.x - b.x)
            .map((p): FlowNode => ({ kind: 'panel', panelId: p.id, weight: p.width })),
        }),
      ),
    },
  }
  normalizeFlow(page)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseFlowNode(value: unknown): FlowNode | null {
  if (!isRecord(value)) return null
  const weight = value.weight
  if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) return null
  if (value.kind === 'panel') {
    return typeof value.panelId === 'string'
      ? { kind: 'panel', panelId: value.panelId, weight }
      : null
  }
  if ((value.kind === 'row' || value.kind === 'column') && Array.isArray(value.children)) {
    const children = value.children.map(parseFlowNode)
    if (children.some((c) => c === null)) return null
    return { kind: value.kind, weight, children: children as FlowNode[] }
  }
  return null
}

/** Validated flow, or undefined when anything in it is invalid. */
export function parsePanelFlow(value: unknown): PanelFlow | undefined {
  if (!isRecord(value)) return undefined
  const gutter = value.gutter
  if (typeof gutter !== 'number' || !Number.isFinite(gutter) || gutter < 0) return undefined
  const root = parseFlowNode(value.root)
  return root?.kind === 'column' ? { gutter, root } : undefined
}

/**
 * Lays out the page's flow (inferred from geometry first when the page has none);
 * `options.gutter` updates the flow gutter. Returns panels in reading order.
 */
export function reflowPagePanels(page: PageLike, options?: PanelFlowOptions): PanelSection[] {
  const gutter =
    typeof options?.gutter === 'number' && Number.isFinite(options.gutter)
      ? Math.max(0, options.gutter)
      : undefined
  if (!page.panelFlow) inferFlowFromGeometry(page, gutter ?? DEFAULT_GUTTER)
  if (page.panelFlow && gutter !== undefined) page.panelFlow.gutter = gutter
  normalizeFlow(page)
  layoutFlow(page)
  return panelsOf(page).sort((a, b) => a.readingIndex - b.readingIndex)
}

type LeafSlot = { parent: FlowRow | FlowColumn; index: number }

/** The container holding the leaf of `panelId` and the leaf's index in it. */
function findLeaf(node: FlowNode, panelId: string): LeafSlot | null {
  if (node.kind === 'panel') return null
  for (const [index, child] of node.children.entries()) {
    if (child.kind === 'panel' && child.panelId === panelId) return { parent: node, index }
    const found = findLeaf(child, panelId)
    if (found) return found
  }
  return null
}

/** Leaves of `ids` when they are consecutive children of one container, in order. */
function mergeRange(page: PageLike, ids: string[]): { slot: LeafSlot; count: number } | null {
  const root = page.panelFlow?.root
  if (!root || ids.length < 2 || new Set(ids).size !== ids.length) return null
  const slots = ids.map((id) => findLeaf(root, id))
  const parent = slots[0]?.parent
  if (!parent || slots.some((s) => s?.parent !== parent)) return null
  const indices = slots.map((s) => (s as LeafSlot).index).sort((a, b) => a - b)
  const first = indices[0] as number
  if (indices.some((index, i) => index !== first + i)) return null
  return { slot: { parent, index: first }, count: ids.length }
}

/** Current extent (px) of a subtree along `across` (true = x axis). */
function extentOf(page: PageLike, node: FlowNode, across: boolean): number {
  const ids = new Set<string>()
  const collect = (n: FlowNode) => {
    if (n.kind === 'panel') ids.add(n.panelId)
    else n.children.forEach(collect)
  }
  collect(node)
  const boxes = panelsOf(page).filter((p) => ids.has(p.id))
  const start = Math.min(...boxes.map((p) => (across ? p.x : p.y)))
  const end = Math.max(...boxes.map((p) => (across ? p.x + p.width : p.y + p.height)))
  return end - start
}

/**
 * Re-expresses a container's weights as its children's current extents (px), so that a
 * change in child count keeps the untouched siblings at their size.
 */
function pinExtents(page: PageLike, container: FlowRow | FlowColumn): void {
  for (const child of container.children) {
    child.weight = extentOf(page, child, container.kind === 'row')
  }
}

/** True when `mergePanels(page, ids)` would succeed. */
export function canMergePanels(page: PageLike, panelIds: string[]): boolean {
  return mergeRange(page, panelIds) !== null
}

/**
 * Merges adjacent sibling leaves into the first one (reading order): its box becomes exactly
 * their union and the siblings keep their size (the container's weights become extents); the
 * other panels are removed and their children move to the survivor at the same absolute position.
 */
export function mergePanels(
  page: PageLike,
  panelIds: string[],
  options?: PanelFlowOptions,
): PanelSection {
  const range = mergeRange(page, panelIds)
  if (!range) throw new Error('mergePanels: panels must be adjacent siblings in the flow')
  const { parent, index } = range.slot
  const leaves = parent.children.slice(index, index + range.count) as FlowLeaf[]
  const [first, ...others] = leaves as [FlowLeaf, ...FlowLeaf[]]
  const panelById = new Map(panelsOf(page).map((p) => [p.id, p]))
  const survivor = panelById.get(first.panelId) as PanelSection
  const removed = new Set(others.map((l) => l.panelId))
  const moved = page.sections
    .filter((s) => s.parentId !== null && removed.has(s.parentId))
    .map((s) => {
      const from = panelById.get(s.parentId as string) as PanelSection
      return { section: s, x: from.x + s.x, y: from.y + s.y }
    })
  pinExtents(page, parent)
  const gutter = page.panelFlow?.gutter ?? 0
  parent.children.splice(index, range.count, {
    ...first,
    weight: leaves.reduce((total, l) => total + l.weight, 0) + gutter * (leaves.length - 1),
  })
  for (let i = page.sections.length - 1; i >= 0; i--) {
    if (removed.has((page.sections[i] as Section).id)) page.sections.splice(i, 1)
  }
  if (page.panelFlow && typeof options?.gutter === 'number' && Number.isFinite(options.gutter)) {
    page.panelFlow.gutter = Math.max(0, options.gutter)
  }
  normalizeFlow(page)
  layoutFlow(page)
  for (const { section, x, y } of moved) {
    section.parentId = survivor.id
    section.x = x - survivor.x
    section.y = y - survivor.y
  }
  return survivor
}

export type SplitPanelOptions = PanelFlowOptions & {
  /** `horizontal` (default) = parts side by side; `vertical` = parts stacked. */
  direction?: 'horizontal' | 'vertical'
}

/**
 * Splits a panel into `parts` inside its own box; the original is the first part (keeps id
 * and children), new parts copy its look. In flow the other panels keep their size; a floating
 * panel splits geometrically and its parts float right after it in reading order.
 */
export function splitPanel(
  page: PageLike,
  panelId: string,
  parts: number,
  options: SplitPanelOptions = {},
): PanelSection[] {
  if (parts < 2) throw new Error('splitPanel requires parts >= 2')
  const panel = panelsOf(page).find((p) => p.id === panelId)
  if (!panel) throw new Error(`unknown panel: ${panelId}`)
  const across = options.direction !== 'vertical'
  const flow = page.panelFlow
  if (flow && typeof options.gutter === 'number' && Number.isFinite(options.gutter)) {
    flow.gutter = Math.max(0, options.gutter)
  }
  const gutter = flow?.gutter ?? DEFAULT_GUTTER
  const created = [panel]
  for (let i = 1; i < parts; i += 1) {
    const part = addPanelSection(page, {
      x: panel.x,
      y: panel.y,
      width: panel.width,
      height: panel.height,
      borderStyle: panel.borderStyle,
      clipContent: panel.clipContent,
    })
    Object.assign(part, {
      readingIndex: panel.readingIndex + i / parts,
      borderColor: panel.borderColor,
      borderWidth: panel.borderWidth,
      backgroundColor: panel.backgroundColor,
    })
    created.push(part)
  }
  const slot = flow ? findLeaf(flow.root, panel.id) : null
  if (!slot) {
    const size = ((across ? panel.width : panel.height) - gutter * (parts - 1)) / parts
    created.forEach((p, i) => {
      if (across) Object.assign(p, { x: panel.x + i * (size + gutter), width: size })
      else Object.assign(p, { y: panel.y + i * (size + gutter), height: size })
    })
  } else {
    const { parent, index } = slot
    const leaves = created.map((p): FlowLeaf => ({ kind: 'panel', panelId: p.id, weight: 1 }))
    if ((parent.kind === 'row') === across) {
      pinExtents(page, parent)
      const extent = (parent.children[index] as FlowLeaf).weight
      const weight = (extent - gutter * (parts - 1)) / parts
      parent.children.splice(index, 1, ...leaves.map((l) => ({ ...l, weight })))
    } else {
      const weight = (parent.children[index] as FlowLeaf).weight
      parent.children.splice(index, 1, {
        kind: across ? 'row' : 'column',
        weight,
        children: leaves,
      })
    }
    normalizeFlow(page)
  }
  layoutFlow(page)
  return created
}

function leavesOf(node: FlowNode): FlowLeaf[] {
  return node.kind === 'panel' ? [node] : node.children.flatMap(leavesOf)
}

function applyGutter(page: PageLike, options?: PanelFlowOptions): void {
  if (page.panelFlow && typeof options?.gutter === 'number' && Number.isFinite(options.gutter)) {
    page.panelFlow.gutter = Math.max(0, options.gutter)
  }
}

/**
 * Inserts a leaf for `panelId`: before the in-flow panel at `atIndex` (depth-first), or after
 * the last leaf when omitted / out of range, in that leaf's container; weight = the average of
 * its new siblings. No flow yet → a flow of just this panel.
 */
function insertLeaf(page: PageLike, panelId: string, atIndex?: number, gutter = DEFAULT_GUTTER) {
  const flow = page.panelFlow
  if (!flow) {
    page.panelFlow = { gutter, root: { kind: 'column', weight: 1, children: [] } }
    page.panelFlow.root.children.push({ kind: 'panel', panelId, weight: 1 })
    return
  }
  const leaves = leavesOf(flow.root)
  const at = typeof atIndex === 'number' && Number.isFinite(atIndex) ? Math.floor(atIndex) : -1
  const before = at >= 0 && at < leaves.length
  const target = (before ? leaves[Math.max(0, at)] : leaves.at(-1)) as FlowLeaf
  const { parent, index } = findLeaf(flow.root, target.panelId) as LeafSlot
  const weight = parent.children.reduce((total, c) => total + c.weight, 0) / parent.children.length
  parent.children.splice(before ? index : index + 1, 0, { kind: 'panel', panelId, weight })
}

export function isPanelInFlow(page: PageLike, panelId: string): boolean {
  return page.panelFlow ? findLeaf(page.panelFlow.root, panelId) !== null : false
}

/** Adds a new panel to the flow (see `insertLeaf` for where) and lays the flow out. */
export function addPanelInFlow(
  page: PageLike,
  atIndex?: number,
  options?: PanelFlowOptions,
): PanelSection {
  const created = addPanelSection(page, {
    x: page.margins.left,
    y: page.margins.top,
    width: 100,
    height: 100,
    borderStyle: 'ink',
  })
  applyGutter(page, options)
  insertLeaf(page, created.id, atIndex, options?.gutter ?? DEFAULT_GUTTER)
  normalizeFlow(page)
  layoutFlow(page)
  return created
}

/** Puts a floating panel back into the flow, like `addPanelInFlow`. False when not floating. */
export function attachPanelToFlow(page: PageLike, panelId: string, atIndex?: number): boolean {
  if (!panelsOf(page).some((p) => p.id === panelId) || isPanelInFlow(page, panelId)) return false
  insertLeaf(page, panelId, atIndex)
  normalizeFlow(page)
  layoutFlow(page)
  return true
}

/** Takes a panel out of the flow keeping its geometry; the rest re-lays. False when not in flow. */
export function detachPanelFromFlow(page: PageLike, panelId: string): boolean {
  const slot = page.panelFlow ? findLeaf(page.panelFlow.root, panelId) : null
  if (!slot) return false
  slot.parent.children.splice(slot.index, 1)
  normalizeFlow(page)
  layoutFlow(page)
  return true
}

/** Deletes a panel (and its children); the flow re-lays. False when the id is not a panel. */
export function removePanelFromFlow(
  page: PageLike,
  panelId: string,
  options?: PanelFlowOptions,
): boolean {
  if (!panelsOf(page).some((p) => p.id === panelId)) return false
  applyGutter(page, options)
  deleteSection(page, panelId)
  return true
}

/**
 * Rebuilds the flow with exactly these panels, in this order, as a grid of ⌈√n⌉ columns
 * (explicit "arrange as grid"); every other panel floats.
 */
export function setPagePanelFlow(page: PageLike, panelIdsInReadingOrder: string[]): void {
  const known = new Set(panelsOf(page).map((p) => p.id))
  const ids = panelIdsInReadingOrder.filter((id) => known.has(id))
  const cols = Math.max(1, Math.ceil(Math.sqrt(ids.length)))
  const tiers: FlowNode[] = []
  for (let i = 0; i < ids.length; i += cols) {
    tiers.push({
      kind: 'row',
      weight: 1,
      children: ids.slice(i, i + cols).map((panelId) => ({ kind: 'panel', panelId, weight: 1 })),
    })
  }
  page.panelFlow = {
    gutter: page.panelFlow?.gutter ?? DEFAULT_GUTTER,
    root: { kind: 'column', weight: 1, children: tiers },
  }
  normalizeFlow(page)
  layoutFlow(page)
}
