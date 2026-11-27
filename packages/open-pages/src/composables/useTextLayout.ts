import { computed, watch } from 'vue'
import { imageSourceOf } from '../model/assets'
import {
  balloonBodyPath,
  balloonTailBubbles,
  balloonTailPath,
  balloonTextInset,
  type Inset,
} from '../model/balloon'
import { resolveTemplate } from '../model/bindings'
import type { OpenPagesDocument, Page } from '../model/document'
import { memoizeByString } from '../model/memo'
import { relativeExclusionsForHost, runaroundZonesForHost } from '../model/runaround'
import { sanitizePanelHtml, sanitizeTextHtml } from '../model/sanitize-html'
import { isTextLike, type Section, type TextAlign, type TextLikeSection } from '../model/section'
import {
  createCachedMeasurer,
  createCanvasMeasurer,
  fitTextFrame,
  horizontalStretchScale,
  htmlToPlainText,
  inlineRunsFromHtml,
  type LaidOutLine,
  measurePlainPrefix,
} from '../model/text-layout'

/** Text layout of a page: measured lines per section (memoized), text frames, line styles. */
export function useTextLayout(options: {
  document: () => OpenPagesDocument
  pageId: () => string
  page: () => Page
  visibleSections: () => Section[]
  fontsReady: () => boolean
  fontsLayoutEpoch: () => number
}) {
  /** Canvas widths per text + style; forgotten when fonts load or change (R9.2). */
  const textMeasurer = createCachedMeasurer(createCanvasMeasurer())
  watch(
    () => [options.fontsReady(), options.fontsLayoutEpoch()],
    () => textMeasurer.clear(),
    { flush: 'sync' },
  )
  const COLUMN_GAP_PX = 16

  const data = computed(() => options.document().data ?? {})
  /** Reserved bindings: `{{page}}` (1-based index of this page) and `{{pages}}` (page count). */
  const builtins = computed(() => ({
    page: String(options.document().pages.findIndex((p) => p.id === options.pageId()) + 1),
    pages: String(options.document().pages.length),
  }))

  type SectionLayout = { lines: LaidOutLine[]; fontSize: number }

  /** Parsing per content string, shared across relayouts (R9.4). */
  const sanitizeTextCached = memoizeByString(sanitizeTextHtml)
  const sanitizePanelCached = memoizeByString(sanitizePanelHtml)
  const inlineRunsOf = memoizeByString(inlineRunsFromHtml)
  const plainTextCached = memoizeByString(htmlToPlainText)

  /** Last layout per section with the inputs it came from (R9.3). */
  let layoutMemo = new Map<string, { key: string; layout: SectionLayout }>()

  function layoutLines(section: Section): SectionLayout {
    if (!isTextLike(section)) {
      return { lines: [], fontSize: 16 }
    }
    // Runaround wraps body copy only (Spec R7 decision 2).
    const wraps = section.type === 'text' || section.type === 'headline'
    const exclusions = wraps
      ? relativeExclusionsForHost(
          { x: section.x, y: section.y, width: section.width, height: section.height },
          runaroundZonesForHost(options.page().sections, section.id),
        ).map((ex) => ({ x: ex.x, y: ex.y, width: ex.width, height: ex.height }))
      : []

    const html = textOf(section)
    const fitMode = options.fontsReady() === false ? 'none' : section.textFit
    const frame = textFrame(section)
    // Everything the layout reads; position matters only through the exclusions.
    const key = JSON.stringify([
      html,
      frame.width,
      frame.height,
      section.columnCount,
      section.fontSize,
      section.lineHeight,
      section.fontFamily,
      section.fontBold,
      section.fontItalic,
      fitMode,
      options.fontsReady(),
      options.fontsLayoutEpoch(),
      exclusions.map((e) => `${e.x},${e.y},${e.width},${e.height}`).join(';'),
    ])
    const memo = layoutMemo.get(section.id)
    if (memo?.key === key) return memo.layout
    const runs = inlineRunsOf(html)
    const fitted = fitTextFrame({
      text: plainTextCached(html),
      host: { x: 0, y: 0, width: frame.width, height: frame.height },
      columnCount: section.columnCount,
      columnGap: COLUMN_GAP_PX,
      fontSize: section.fontSize,
      lineHeight: section.lineHeight,
      fontFamily: section.fontFamily,
      fontBold: section.fontBold,
      fontItalic: section.fontItalic,
      exclusions,
      measure: textMeasurer,
      mode: fitMode,
      inlineRuns: runs,
    })
    const layout = { lines: fitted.lines, fontSize: fitted.fontSize }
    layoutMemo.set(section.id, { key, layout })
    return layout
  }

  const lineLayouts = computed(() => {
    void options.fontsReady()
    void options.fontsLayoutEpoch()
    const map = new Map<string, SectionLayout>()
    const kept = new Map<string, { key: string; layout: SectionLayout }>()
    for (const section of options.visibleSections()) {
      if (section.type === 'text' && section.htmlMode) continue
      if (isTextLike(section)) {
        map.set(section.id, layoutLines(section))
        const memo = layoutMemo.get(section.id)
        if (memo) kept.set(section.id, memo)
      }
    }
    // Sections no longer laid out drop their memo.
    layoutMemo = kept
    return map
  })

  function cssTextAlign(align: TextAlign | undefined): 'left' | 'center' | 'right' | 'justify' {
    if (align === 'center') return 'center'
    if (align === 'right') return 'right'
    if (align === 'justify') return 'justify'
    return 'left'
  }

  function verticalAlignOffset(section: TextLikeSection, lines: LaidOutLine[]): number {
    if (section.verticalAlign === 'top' || lines.length === 0) return 0
    let top = Number.POSITIVE_INFINITY
    let bottom = Number.NEGATIVE_INFINITY
    for (const line of lines) {
      top = Math.min(top, line.y)
      bottom = Math.max(bottom, line.y + line.height)
    }
    const spare = textFrame(section).height - (bottom - top)
    if (spare <= 0) return 0
    if (section.verticalAlign === 'middle') return spare / 2
    if (section.verticalAlign === 'bottom') return spare
    return 0
  }

  const NO_INSET: Inset = { top: 0, right: 0, bottom: 0, left: 0 }

  /** Text frame inside the section box: a balloon keeps its text inside the outline (Spec R7). */
  function textInset(section: Section): Inset {
    return section.type === 'balloon' ? balloonTextInset(section) : NO_INSET
  }

  function textFrame(section: Section): { width: number; height: number } {
    const inset = textInset(section)
    return {
      width: Math.max(0, section.width - inset.left - inset.right),
      height: Math.max(0, section.height - inset.top - inset.bottom),
    }
  }

  /** Offsets the lines container / edit overlay by the text inset (none for most types). */
  function textFrameStyle(section: Section): Record<string, string> {
    if (section.type !== 'balloon') return {}
    const inset = textInset(section)
    return {
      left: `${inset.left}px`,
      top: `${inset.top}px`,
      right: `${inset.right}px`,
      bottom: `${inset.bottom}px`,
      width: 'auto',
      height: 'auto',
    }
  }

  /** Fit scale as % of authoring font-size on the lines container (children use em). */
  function linesBoxStyle(section: Section) {
    if (!isTextLike(section)) return {}
    const frame = textFrameStyle(section)
    const fitMode = options.fontsReady() === false ? 'none' : section.textFit
    if (fitMode !== 'fill') return frame
    const fitted = lineLayouts.value.get(section.id)?.fontSize ?? section.fontSize
    const base = Math.max(1, section.fontSize)
    return { ...frame, fontSize: `${(fitted / base) * 100}%` }
  }

  /** SVG body + tail of a balloon, from the model. */
  function balloonGraphics(section: Section) {
    if (section.type !== 'balloon') return null
    return {
      body: balloonBodyPath(
        section.balloonShape,
        section.width,
        section.height,
        section.borderWidth,
      ),
      tail: section.balloonStyle === 'speech' ? balloonTailPath(section) : null,
      bubbles: section.balloonStyle === 'thought' ? balloonTailBubbles(section) : [],
      fill: section.backgroundColor,
      stroke: section.borderColor,
      strokeWidth: section.borderWidth,
    }
  }

  function lineFontPx(section: Section, line: LaidOutLine): number {
    if (!isTextLike(section)) return 16
    const fitted = lineLayouts.value.get(section.id)?.fontSize ?? section.fontSize
    return fitted * (line.fontScale ?? 1)
  }

  function lineBoxStyle(section: Section, line: LaidOutLine, fontSize: number) {
    const scale = line.fontScale ?? 1
    const bold = line.fontBold ?? (isTextLike(section) ? section.fontBold : false)
    const italic = line.fontItalic ?? (isTextLike(section) ? section.fontItalic : false)
    const decorations: string[] = []
    if (isTextLike(section)) {
      if (section.fontUnderline) decorations.push('underline')
      if (section.fontStrike) decorations.push('line-through')
    }
    const lines = isTextLike(section) ? (lineLayouts.value.get(section.id)?.lines ?? []) : []
    const vOffset = isTextLike(section) ? verticalAlignOffset(section, lines) : 0
    const justify = isTextLike(section) && section.textAlign === 'justify'
    const stretch = isTextLike(section) && section.textAlign === 'stretch'
    let stretchScale = 1
    if (stretch && isTextLike(section)) {
      const measureStyle = {
        fontSize: fontSize * scale,
        fontFamily: section.fontFamily,
        fontBold: bold,
        fontItalic: italic,
      }
      const contentWidth = measurePlainPrefix(
        line.text,
        line.text.length,
        textMeasurer,
        measureStyle,
        line.runs,
      )
      stretchScale = horizontalStretchScale(contentWidth, line.width)
    }
    return {
      left: `${line.x}px`,
      top: `${line.y + vOffset}px`,
      width: `${line.width}px`,
      height: `${line.height}px`,
      // Inherit fit % from [data-op-lines]; headings use fontScale em.
      fontSize: `${scale}em`,
      lineHeight: `${line.height}px`,
      fontFamily: isTextLike(section) ? section.fontFamily : undefined,
      fontWeight: bold ? '700' : '400',
      fontStyle: italic ? 'italic' : 'normal',
      textDecoration: decorations.length ? decorations.join(' ') : 'none',
      textAlign: isTextLike(section) ? cssTextAlign(section.textAlign) : undefined,
      textAlignLast: justify ? ('justify' as const) : undefined,
      // `.op-line` uses white-space:pre which blocks justification; override for justify.
      whiteSpace: justify ? ('normal' as const) : undefined,
      transform: stretch && stretchScale !== 1 ? `scaleX(${stretchScale})` : undefined,
      transformOrigin: stretch ? ('left center' as const) : undefined,
      paddingLeft: line.listMarker ? '1.35em' : undefined,
    }
  }

  function runBoxStyle(run: {
    bold?: boolean
    italic?: boolean
    underline?: boolean
    strike?: boolean
    color?: string
    fontFamily?: string
    fontSize?: number
    lineHeight?: number
  }) {
    const decorations: string[] = []
    if (run.underline) decorations.push('underline')
    if (run.strike) decorations.push('line-through')
    return {
      fontWeight: run.bold ? '700' : undefined,
      fontStyle: run.italic ? 'italic' : undefined,
      textDecoration: decorations.length ? decorations.join(' ') : undefined,
      color: run.color,
      fontFamily: run.fontFamily,
      fontSize: run.fontSize != null ? `${run.fontSize}px` : undefined,
      lineHeight: run.lineHeight != null ? String(run.lineHeight) : undefined,
    }
  }

  function textOf(section: Section): string {
    if (!isTextLike(section)) return ''
    const resolved = resolveTemplate(section.content, data.value, builtins.value)
    if (section.type === 'text' && section.htmlMode) return sanitizePanelCached(resolved)
    return sanitizeTextCached(resolved)
  }

  function isHtmlModeText(section: Section): section is Extract<Section, { type: 'text' }> {
    return section.type === 'text' && section.htmlMode === true
  }

  function imageSrc(section: Section): string {
    if (section.type !== 'image') return ''
    return resolveTemplate(imageSourceOf(options.document(), section), data.value)
  }

  function imageAlt(section: Section): string {
    if (section.type !== 'image') return ''
    return resolveTemplate(section.alt, data.value)
  }

  return {
    textMeasurer,
    lineLayouts,
    textFrameStyle,
    linesBoxStyle,
    balloonGraphics,
    lineFontPx,
    lineBoxStyle,
    runBoxStyle,
    textOf,
    isHtmlModeText,
    imageSrc,
    imageAlt,
  }
}
