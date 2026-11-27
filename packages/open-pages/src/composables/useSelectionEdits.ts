import { applyCatalogFontSelection, matchCatalogFont, type OpenPagesFont } from '../model/fonts'
import {
  type BalloonShape,
  type BalloonStyle,
  bumpTextSectionFonts,
  isTextLike,
  type Section,
  type SectionStylePatch,
  setSectionRunaround,
  setSectionRunaroundMargins,
  type TextStylePatch,
  updateBalloonSection,
  updateSectionStyle,
  updateTextStyle,
} from '../model/section'

/** Edits from the selection popovers: each applies to the selected sections and commits once. */
export function useSelectionEdits(options: {
  page: () => { sections: Section[] }
  ids: () => string[]
  selected: () => Section[]
  fonts: () => OpenPagesFont[]
  commit: () => void
}) {
  const forEach = (fn: (id: string) => unknown) => {
    for (const id of options.ids()) fn(id)
    options.commit()
  }

  const patchStyle = (patch: SectionStylePatch) =>
    forEach((id) => updateSectionStyle(options.page(), id, patch))

  const patchText = (patch: TextStylePatch) =>
    forEach((id) => updateTextStyle(options.page(), id, patch))

  const setRunaround = (on: boolean) => forEach((id) => setSectionRunaround(options.page(), id, on))

  function setRunaroundMargin(side: 'left' | 'right' | 'top' | 'bottom', raw: string) {
    const value = Number(raw)
    if (!Number.isFinite(value)) return
    forEach((id) => setSectionRunaroundMargins(options.page(), id, { [side]: value }))
  }

  /** Shape / tail of the primary selected balloon. */
  function patchBalloon(patch: { balloonShape?: BalloonShape; balloonStyle?: BalloonStyle }) {
    const primary = options.selected()[0]
    if (!primary || !updateBalloonSection(options.page(), primary.id, patch)) return
    options.commit()
  }

  /** Catalog font matching a section's family and weight ('' when none). */
  function fontIdOf(section: Section | null | undefined): string {
    if (!section || !isTextLike(section)) return ''
    const match = matchCatalogFont(options.fonts(), {
      family: section.fontFamily,
      fontBold: section.fontBold,
    })
    return match?.id ?? ''
  }

  function applyFontId(id: string) {
    const font = options.fonts().find((entry) => entry.id === id)
    if (font) patchText(applyCatalogFontSelection(font))
  }

  /** Font size (and inline sizes) up / down on the selected text-like sections. */
  function bumpFonts(delta: number) {
    for (const section of options.selected()) {
      if (isTextLike(section)) bumpTextSectionFonts(section, delta)
    }
    options.commit()
  }

  return {
    patchStyle,
    patchText,
    setRunaround,
    setRunaroundMargin,
    patchBalloon,
    fontIdOf,
    applyFontId,
    bumpFonts,
  }
}
