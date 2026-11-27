import { describe, expect, it, vi } from 'vitest'
import { useSelectionEdits } from '../src/composables/useSelectionEdits'
import { createDocument } from '../src/model/document'
import { BUILTIN_FONTS } from '../src/model/fonts'
import { addSectionToPage, type Section } from '../src/model/section'
import { runSectionTool } from '../src/tooling/section-actions'

function setup() {
  const page = createDocument({ title: 'E' }).pages[0]
  const a = addSectionToPage(page, 'text')
  const b = addSectionToPage(page, 'image')
  const commit = vi.fn()
  const ids = [a.id, b.id]
  const edits = useSelectionEdits({
    page: () => page,
    ids: () => ids,
    selected: () => page.sections.filter((s) => ids.includes(s.id)) as Section[],
    fonts: () => BUILTIN_FONTS,
    commit,
  })
  return { page, a, b, edits, commit }
}

describe('R11.1 useSelectionEdits', () => {
  it('style and runaround patches apply to every selected section, one commit each', () => {
    const { a, b, edits, commit } = setup()
    edits.patchStyle({ borderWidth: 3 })
    edits.setRunaroundMargin('left', 'x')
    edits.setRunaroundMargin('left', '7')
    expect([a.borderWidth, b.borderWidth, a.runaroundMargins.left]).toEqual([3, 3, 7])
    expect(commit).toHaveBeenCalledTimes(2)
  })

  it('font family from the catalog; size bump on text-like sections only', () => {
    const { a, edits } = setup()
    edits.applyFontId('arial')
    expect(a.type === 'text' && a.fontFamily).toBe('Arial, sans-serif')
    expect(edits.fontIdOf(a)).toBe('arial')
    const size = a.type === 'text' ? a.fontSize : 0
    edits.bumpFonts(2)
    expect(a.type === 'text' && a.fontSize).toBe(size + 2)
  })
})

describe('R11.1 runSectionTool', () => {
  it('duplicate selects the copy, delete clears, lock toggles all', () => {
    const { page, a, b } = setup()
    const dup = runSectionTool(page, 'section.duplicate', [a.id])
    expect(dup?.select).toBe(page.sections.at(-1)?.id)
    runSectionTool(page, 'section.lock', [a.id, b.id])
    expect([a.locked, b.locked]).toEqual([true, true])
    runSectionTool(page, 'section.lock', [a.id, b.id])
    expect([a.locked, b.locked]).toEqual([false, false])
    expect(runSectionTool(page, 'section.delete', [b.id])).toEqual({ clear: true })
    expect(page.sections.some((s) => s.id === b.id)).toBe(false)
    expect(runSectionTool(page, 'export.png', [a.id])).toBeNull()
  })
})
