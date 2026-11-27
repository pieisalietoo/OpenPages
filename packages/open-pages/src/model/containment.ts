import type { Rect } from './runaround'
import type { PanelSection, Section } from './section'

/**
 * Panel → child containment (Spec R3). `page.sections` stays flat; a child has
 * `parentId` = its panel's id and `x` / `y` local to the panel's outer top-left.
 */
type PageLike = { sections: Section[] }

function panelById(page: PageLike, id: string | null): PanelSection | null {
  if (id === null) return null
  const found = page.sections.find((s) => s.id === id)
  return found?.type === 'panel' ? found : null
}

export function parentOf(page: PageLike, section: Section): PanelSection | null {
  return panelById(page, section.parentId)
}

/** Children of `panelId`, in list order. */
export function childrenOf(page: PageLike, panelId: string): Section[] {
  return page.sections.filter((s) => s.parentId === panelId)
}

/** Page-space box: local coordinates plus the parent origin (top-level = own box). */
export function absoluteRect(page: PageLike, section: Section): Rect {
  const parent = parentOf(page, section)
  return {
    x: section.x + (parent?.x ?? 0),
    y: section.y + (parent?.y ?? 0),
    width: section.width,
    height: section.height,
  }
}

export function toLocalPoint(
  page: PageLike,
  parentId: string | null,
  pageX: number,
  pageY: number,
): { x: number; y: number } {
  const parent = panelById(page, parentId)
  return { x: pageX - (parent?.x ?? 0), y: pageY - (parent?.y ?? 0) }
}

/**
 * Re-parents a section keeping its absolute position. False when the section is
 * missing or a panel, the parent is missing / not a panel, or the parent is unchanged.
 */
export function setSectionParent(
  page: PageLike,
  sectionId: string,
  parentId: string | null,
): boolean {
  const section = page.sections.find((s) => s.id === sectionId)
  if (!section || section.type === 'panel' || section.parentId === parentId) return false
  if (parentId !== null && !panelById(page, parentId)) return false
  const abs = absoluteRect(page, section)
  const local = toLocalPoint(page, parentId, abs.x, abs.y)
  section.parentId = parentId
  section.x = local.x
  section.y = local.y
  return true
}

/** Any parentId that is missing, self, or not a panel → null (x / y untouched); panels → null. */
export function normalizeParents(page: PageLike): void {
  for (const section of page.sections) {
    if (section.type === 'panel' || !panelById(page, section.parentId)) section.parentId = null
  }
}

/** Topmost (last in list) top-level, not hidden panel containing the page point. */
export function panelAtPoint(
  page: PageLike,
  pageX: number,
  pageY: number,
  excludeId?: string,
): PanelSection | null {
  for (let i = page.sections.length - 1; i >= 0; i--) {
    const s = page.sections[i] as Section
    if (s.type !== 'panel' || s.hidden || s.parentId !== null || s.id === excludeId) continue
    if (pageX >= s.x && pageX < s.x + s.width && pageY >= s.y && pageY < s.y + s.height) return s
  }
  return null
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

/**
 * A child whose box does not intersect its panel box is moved the shortest distance so that
 * `min(minVisible, size)` px per axis overlap the panel. True when it moved; no-op for top-level.
 */
export function keepChildReachable(page: PageLike, sectionId: string, minVisible = 16): boolean {
  const section = page.sections.find((s) => s.id === sectionId)
  const parent = section && parentOf(page, section)
  if (!section || !parent) return false
  const intersects =
    section.x < parent.width &&
    section.x + section.width > 0 &&
    section.y < parent.height &&
    section.y + section.height > 0
  if (intersects) return false
  const mx = Math.min(minVisible, section.width)
  const my = Math.min(minVisible, section.height)
  section.x = clamp(section.x, mx - section.width, parent.width - mx)
  section.y = clamp(section.y, my - section.height, parent.height - my)
  return true
}
