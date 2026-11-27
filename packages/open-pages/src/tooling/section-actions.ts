import {
  bringForward,
  bringToFront,
  deleteSection,
  duplicateSection,
  groupSections,
  type Section,
  sendBackward,
  sendToBack,
  setSectionHidden,
  setSectionLocked,
  ungroupSections,
} from '../model/section'
import type { ToolId } from './tools'

/** What the selection becomes after a section tool: the new copy, or nothing. */
export type SectionToolEffect = { select?: string; clear?: boolean }

/**
 * Runs a selection tool (lock, hide, duplicate, delete, z-order, group) on `ids`.
 * Returns null for ids that are not section tools; lock / hide toggle all to the same state.
 */
export function runSectionTool(
  page: { sections: Section[] },
  id: ToolId,
  ids: string[],
): SectionToolEffect | null {
  const selected = page.sections.filter((s) => ids.includes(s.id))
  const each = (fn: (page: { sections: Section[] }, sectionId: string) => unknown) => {
    for (const sectionId of ids) fn(page, sectionId)
    return {}
  }
  switch (id) {
    case 'section.lock': {
      const lock = !selected.every((s) => s.locked)
      return each((p, sid) => setSectionLocked(p, sid, lock))
    }
    case 'section.hide': {
      const hide = !selected.every((s) => s.hidden)
      return each((p, sid) => setSectionHidden(p, sid, hide))
    }
    case 'section.duplicate': {
      const only = ids.length === 1 ? ids[0] : undefined
      const copy = only ? duplicateSection(page, only) : undefined
      return copy ? { select: copy.id } : {}
    }
    case 'section.delete':
      each(deleteSection)
      return { clear: true }
    case 'section.zForward':
      return each(bringForward)
    case 'section.zBack':
      return each(sendBackward)
    case 'section.zFront':
      return each(bringToFront)
    case 'section.zBottom':
      return each(sendToBack)
    case 'section.group':
      groupSections(page, ids)
      return {}
    case 'section.ungroup':
      ungroupSections(page, ids)
      return {}
    default:
      return null
  }
}
