import type { Page } from './document'
import { type FlowNode, layoutFlow, normalizeFlow } from './panel-flow'
import { addPanelSection, type PanelSection, type Section } from './section'

export type LayoutPresetId =
  | 'blank'
  | 'comic-2x2'
  | 'comic-2x3'
  | 'comic-3x3'
  | 'comic-widescreen'
  | 'comic-splash-inset'

export type LayoutPresetInfo = {
  id: LayoutPresetId
  label: string
}

export type ApplyLayoutPresetOptions = {
  /** Gap between panels in px. Default 12. */
  gutter?: number
  /** When true (default), remove existing sections before applying. */
  clear?: boolean
}

const PRESETS: LayoutPresetInfo[] = [
  { id: 'blank', label: 'Blank' },
  { id: 'comic-2x2', label: 'Comic 2×2' },
  { id: 'comic-2x3', label: 'Comic 2×3' },
  { id: 'comic-3x3', label: 'Comic 3×3' },
  { id: 'comic-widescreen', label: 'Comic widescreen tier' },
  { id: 'comic-splash-inset', label: 'Splash + inset' },
]

export function listLayoutPresets(): LayoutPresetInfo[] {
  return [...PRESETS]
}

type PageLike = Pick<Page, 'width' | 'height' | 'margins' | 'sections' | 'panelFlow'>

function contentBox(page: PageLike) {
  const x = page.margins.left
  const y = page.margins.top
  const width = page.width - page.margins.left - page.margins.right
  const height = page.height - page.margins.top - page.margins.bottom
  return { x, y, width, height }
}

const newPanel = (page: PageLike) =>
  addPanelSection(page, { x: 0, y: 0, width: 1, height: 1, borderStyle: 'ink' })
const leaf = (panel: PanelSection): FlowNode => ({ kind: 'panel', panelId: panel.id, weight: 1 })

/** `rows` tiers of `cols` panels: column[rows × row[cols × leaf]], all weights 1. */
function addGrid(page: PageLike, rows: number, cols: number, gutter: number): PanelSection[] {
  const created: PanelSection[] = []
  const tiers: FlowNode[] = []
  for (let r = 0; r < rows; r += 1) {
    const cells = Array.from({ length: cols }, () => newPanel(page))
    created.push(...cells)
    tiers.push({ kind: 'row', weight: 1, children: cells.map(leaf) })
  }
  page.panelFlow = { gutter, root: { kind: 'column', weight: 1, children: tiers } }
  return created
}

/** The splash fills the flow; the inset floats in its corner, second in reading order. */
function addSplashInset(page: PageLike, gutter: number): PanelSection[] {
  const box = contentBox(page)
  const insetW = box.width * 0.32
  const insetH = box.height * 0.28
  const splash = newPanel(page)
  const inset = addPanelSection(page, {
    x: box.x + box.width - insetW - gutter,
    y: box.y + box.height - insetH - gutter,
    width: insetW,
    height: insetH,
    borderStyle: 'double',
  })
  page.panelFlow = { gutter, root: { kind: 'column', weight: 1, children: [leaf(splash)] } }
  return [splash, inset]
}

/**
 * Apply a layout preset to a page. Comic presets build the page's panel flow and lay it out
 * in the margin box. By default existing sections (and the flow) are cleared first.
 */
export function applyLayoutPreset(
  page: PageLike,
  presetId: LayoutPresetId,
  options: ApplyLayoutPresetOptions = {},
): Section[] {
  const gutter =
    typeof options.gutter === 'number' && Number.isFinite(options.gutter)
      ? Math.max(0, options.gutter)
      : 12
  if (options.clear !== false) {
    page.sections.splice(0, page.sections.length)
    delete page.panelFlow
  }

  let created: Section[] = []
  switch (presetId) {
    case 'blank':
      created = []
      break
    case 'comic-2x2':
      created = addGrid(page, 2, 2, gutter)
      break
    case 'comic-2x3':
      created = addGrid(page, 2, 3, gutter)
      break
    case 'comic-3x3':
      created = addGrid(page, 3, 3, gutter)
      break
    case 'comic-widescreen':
      created = addGrid(page, 3, 1, gutter)
      break
    case 'comic-splash-inset':
      created = addSplashInset(page, gutter)
      break
    default: {
      const _exhaustive: never = presetId
      throw new Error(`unknown layout preset: ${_exhaustive}`)
    }
  }
  normalizeFlow(page)
  layoutFlow(page)
  return created
}
