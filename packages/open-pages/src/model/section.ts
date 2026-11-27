import type { Page } from './document'
import { layoutFlow, normalizeFlow } from './panel-flow'
import { DEFAULT_RUNAROUND_MARGINS, DEFAULT_WRAP_OFFSET, type RunaroundMargins } from './runaround'
import { sanitizePanelHtml, sanitizeTextHtml } from './sanitize-html'
import type { TextFitMode } from './text-layout/fit'

export type SectionType =
  | 'text'
  | 'headline'
  | 'image'
  | 'panel'
  | 'runaround'
  | 'balloon'
  | 'pull-quote'
  | 'byline'
  | 'rule'
  | 'folio'

export type ImageFit = 'cover' | 'contain' | 'fill'
export type PanelBorderStyle = 'ink' | 'double' | 'rounded'
export type BalloonStyle = 'speech' | 'thought'
export type BalloonShape = 'ellipse' | 'rounded' | 'cloud'
export type TextAlign = 'left' | 'center' | 'right' | 'justify' | 'stretch'
export type VerticalAlign = 'top' | 'middle' | 'bottom'

export interface SectionBase {
  id: string
  x: number
  y: number
  width: number
  height: number
  locked: boolean
  hidden: boolean
  /** When true, this section excludes text of other frames (not its own). */
  runaround: boolean
  /** Per-side inset/outset added to the section box when `runaround` is on. */
  runaroundMargins: RunaroundMargins
  groupId: string | null
  /** Containing panel (Spec R3); `x` / `y` are then local to the panel's outer top-left. */
  parentId: string | null
  backgroundColor: string
  color: string
  borderColor: string
  borderWidth: number
}

/** Content and typography shared by every text-like section (Spec R7). */
export interface TextStyleFields {
  content: string
  fontFamily: string
  fontSize: number
  fontBold: boolean
  fontItalic: boolean
  fontUnderline: boolean
  fontStrike: boolean
  columnCount: number
  lineHeight: number
  textFit: TextFitMode
  textAlign: TextAlign
  verticalAlign: VerticalAlign
}

export interface TextSection extends SectionBase, TextStyleFields {
  type: 'text'
  /** When true, content is rendered as pure HTML (no line-box engine); edit is source-only. */
  htmlMode: boolean
}

export interface HeadlineSection extends SectionBase, TextStyleFields {
  type: 'headline'
}

export interface ImageSection extends SectionBase {
  type: 'image'
  /** Typed URL or `{{binding}}`; `''` when `assetId` is set. */
  src: string
  /** Document asset holding the image source (Spec R3); wins over `src` when it resolves. */
  assetId: string | null
  alt: string
  fit: ImageFit
  /** Pan/zoom of image content inside the section box (A5). */
  contentOffsetX: number
  contentOffsetY: number
  contentScale: number
}

export interface PanelSection extends SectionBase {
  type: 'panel'
  borderStyle: PanelBorderStyle
  /** Comics reading order (L→R, T→B). Dense 0..n-1 when in panel-flow mode. */
  readingIndex: number
  /** When true (default), clip overflowing content to the panel box. */
  clipContent: boolean
}

export interface RunaroundSection extends SectionBase {
  type: 'runaround'
  /** Extra gap between zone edge and wrapping text (px). */
  wrapOffset: number
}

export interface BalloonSection extends SectionBase, TextStyleFields {
  type: 'balloon'
  balloonStyle: BalloonStyle
  balloonShape: BalloonShape
  /** Tail tip X relative to section origin (px). */
  tailX: number
  /** Tail tip Y relative to section origin (px). */
  tailY: number
}

export interface PullQuoteSection extends SectionBase, TextStyleFields {
  type: 'pull-quote'
}

export interface BylineSection extends SectionBase, TextStyleFields {
  type: 'byline'
}

export interface RuleSection extends SectionBase {
  type: 'rule'
}

export interface FolioSection extends SectionBase, TextStyleFields {
  type: 'folio'
}

export type Section =
  | TextSection
  | HeadlineSection
  | ImageSection
  | PanelSection
  | RunaroundSection
  | BalloonSection
  | PullQuoteSection
  | BylineSection
  | RuleSection
  | FolioSection

export type TextLikeType = 'text' | 'headline' | 'balloon' | 'pull-quote' | 'byline' | 'folio'
export type TextLikeSection = Extract<Section, { type: TextLikeType }>

const TEXT_LIKE_TYPES: ReadonlySet<string> = new Set<TextLikeType>([
  'text',
  'headline',
  'balloon',
  'pull-quote',
  'byline',
  'folio',
])

/** Sections laid out by the text engine (typography, line layout, in-place editing). */
export function isTextLike(section: Section): section is TextLikeSection {
  return TEXT_LIKE_TYPES.has(section.type)
}

/** Default balloon outline for a tail style (also used for documents saved before R7). */
export function balloonShapeForStyle(style: BalloonStyle): BalloonShape {
  return style === 'thought' ? 'cloud' : 'ellipse'
}

export interface AddTextSectionInput {
  /** When given, `x` / `y` are local to that panel. */
  parentId?: string | null
  x: number
  y: number
  width: number
  height: number
  content: string
  htmlMode?: boolean
}

export interface AddHeadlineSectionInput {
  /** When given, `x` / `y` are local to that panel. */
  parentId?: string | null
  x: number
  y: number
  width: number
  height: number
  content: string
}

export interface AddImageSectionInput {
  /** When given, `x` / `y` are local to that panel. */
  parentId?: string | null
  x: number
  y: number
  width: number
  height: number
  src: string
  alt: string
  fit: ImageFit
}

export interface AddPanelSectionInput {
  x: number
  y: number
  width: number
  height: number
  borderStyle: PanelBorderStyle
  readingIndex?: number
  clipContent?: boolean
}

export interface AddRunaroundSectionInput {
  /** When given, `x` / `y` are local to that panel. */
  parentId?: string | null
  x: number
  y: number
  width: number
  height: number
  wrapOffset?: number
}

export interface AddBalloonSectionInput {
  /** When given, `x` / `y` are local to that panel. */
  parentId?: string | null
  x: number
  y: number
  width: number
  height: number
  content: string
  balloonStyle: BalloonStyle
  /** Defaults to the shape matching `balloonStyle`. */
  balloonShape?: BalloonShape
  tailX: number
  tailY: number
}

export interface AddPullQuoteSectionInput {
  /** When given, `x` / `y` are local to that panel. */
  parentId?: string | null
  x: number
  y: number
  width: number
  height: number
  content: string
}

export interface AddBylineSectionInput {
  /** When given, `x` / `y` are local to that panel. */
  parentId?: string | null
  x: number
  y: number
  width: number
  height: number
  content: string
}

export interface AddRuleSectionInput {
  /** When given, `x` / `y` are local to that panel. */
  parentId?: string | null
  x: number
  y: number
  width: number
  height: number
}

export interface AddFolioSectionInput {
  /** When given, `x` / `y` are local to that panel. */
  parentId?: string | null
  x: number
  y: number
  width: number
  height: number
  content: string
}

/** Optional overrides when adding a section (geometry/content); omitted fields use type defaults. */
export type AddSectionOptions = {
  x?: number
  y?: number
  width?: number
  height?: number
  content?: string
  htmlMode?: boolean
  src?: string
  alt?: string
  fit?: ImageFit
  borderStyle?: PanelBorderStyle
  wrapOffset?: number
  balloonStyle?: BalloonStyle
  tailX?: number
  tailY?: number
}

export type PageLike = {
  sections: Section[]
  margins?: { top: number; right: number; bottom: number; left: number }
}

const DEFAULT_ADD_SIZE: Record<SectionType, { width: number; height: number; content?: string }> = {
  text: { width: 240, height: 80, content: 'New text' },
  headline: { width: 360, height: 64, content: 'Headline' },
  image: { width: 240, height: 160 },
  panel: { width: 200, height: 160 },
  runaround: { width: 160, height: 120 },
  balloon: { width: 160, height: 80, content: '…' },
  'pull-quote': { width: 220, height: 72, content: 'Pull quote' },
  byline: { width: 180, height: 24, content: 'By Author' },
  rule: { width: 240, height: 4 },
  folio: { width: 40, height: 20, content: '{{page}}' },
}

/**
 * Add a section of any type to a page. Position defaults to page margins (or 0);
 * size/content defaults depend on type and can be overridden.
 */
export function addSectionToPage(
  page: PageLike,
  type: SectionType,
  options: AddSectionOptions = {},
): Section {
  const defaults = DEFAULT_ADD_SIZE[type]
  const x = options.x ?? page.margins?.left ?? 0
  const y = options.y ?? page.margins?.top ?? 0
  const width = options.width ?? defaults.width
  const height = options.height ?? defaults.height
  switch (type) {
    case 'text':
      return addTextSection(page, {
        x,
        y,
        width,
        height,
        content: options.content ?? defaults.content ?? 'New text',
        htmlMode: options.htmlMode === true,
      })
    case 'headline':
      return addHeadlineSection(page, {
        x,
        y,
        width,
        height,
        content: options.content ?? defaults.content ?? 'Headline',
      })
    case 'image':
      return addImageSection(page, {
        x,
        y,
        width,
        height,
        src: options.src ?? '',
        alt: options.alt ?? 'Image',
        fit: options.fit ?? 'cover',
      })
    case 'panel':
      return addPanelSection(page, {
        x,
        y,
        width,
        height,
        borderStyle: options.borderStyle ?? 'ink',
      })
    case 'runaround':
      return addRunaroundSection(page, {
        x,
        y,
        width,
        height,
        wrapOffset: options.wrapOffset,
      })
    case 'balloon':
      return addBalloonSection(page, {
        x,
        y,
        width,
        height,
        content: options.content ?? defaults.content ?? '…',
        balloonStyle: options.balloonStyle ?? 'speech',
        tailX: options.tailX ?? width / 2,
        tailY: options.tailY ?? height + 16,
      })
    case 'pull-quote':
      return addPullQuoteSection(page, {
        x,
        y,
        width,
        height,
        content: options.content ?? defaults.content ?? 'Pull quote',
      })
    case 'byline':
      return addBylineSection(page, {
        x,
        y,
        width,
        height,
        content: options.content ?? defaults.content ?? 'By Author',
      })
    case 'rule':
      return addRuleSection(page, { x, y, width, height })
    case 'folio':
      return addFolioSection(page, {
        x,
        y,
        width,
        height,
        content: options.content ?? defaults.content ?? '{{page}}',
      })
  }
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`
}

export const DEFAULT_SECTION_STYLE = {
  backgroundColor: 'transparent',
  color: '#1a1a1a',
  borderColor: 'transparent',
  borderWidth: 0,
} as const

export const DEFAULT_TEXT_STYLE = {
  fontFamily: 'Georgia, serif',
  fontSize: 16,
  fontBold: false,
  fontItalic: false,
  fontUnderline: false,
  fontStrike: false,
  columnCount: 1,
  lineHeight: 1.4,
  textFit: 'none' as TextFitMode,
  textAlign: 'left' as TextAlign,
  verticalAlign: 'top' as VerticalAlign,
} as const

export const DEFAULT_HEADLINE_STYLE = {
  fontFamily: 'Georgia, serif',
  fontSize: 32,
  fontBold: true,
  fontItalic: false,
  fontUnderline: false,
  fontStrike: false,
  columnCount: 1,
  lineHeight: 1.15,
  textFit: 'none' as TextFitMode,
  textAlign: 'left' as TextAlign,
  verticalAlign: 'top' as VerticalAlign,
} as const

type TextStyleDefaults = Omit<TextStyleFields, 'content'>

const B4_TEXT_BASE = {
  fontUnderline: false,
  fontStrike: false,
  columnCount: 1,
  textFit: 'none' as TextFitMode,
} as const

export const DEFAULT_BALLOON_STYLE: TextStyleDefaults = {
  ...B4_TEXT_BASE,
  fontFamily: "'Trebuchet MS', sans-serif",
  fontSize: 14,
  fontBold: false,
  fontItalic: false,
  lineHeight: 1.2,
  textAlign: 'center',
  verticalAlign: 'middle',
}

export const DEFAULT_PULL_QUOTE_STYLE: TextStyleDefaults = {
  ...B4_TEXT_BASE,
  fontFamily: 'Georgia, serif',
  fontSize: 22,
  fontBold: false,
  fontItalic: true,
  lineHeight: 1.25,
  textAlign: 'center',
  verticalAlign: 'middle',
}

export const DEFAULT_BYLINE_STYLE: TextStyleDefaults = {
  ...B4_TEXT_BASE,
  fontFamily: 'Arial, sans-serif',
  fontSize: 12,
  fontBold: true,
  fontItalic: false,
  lineHeight: 1.3,
  textAlign: 'left',
  verticalAlign: 'top',
}

export const DEFAULT_FOLIO_STYLE: TextStyleDefaults = {
  ...B4_TEXT_BASE,
  fontFamily: 'Arial, sans-serif',
  fontSize: 11,
  fontBold: false,
  fontItalic: false,
  lineHeight: 1.2,
  textAlign: 'center',
  verticalAlign: 'middle',
}

const TEXT_STYLE_DEFAULTS: Record<TextLikeType, TextStyleDefaults> = {
  text: DEFAULT_TEXT_STYLE,
  headline: DEFAULT_HEADLINE_STYLE,
  balloon: DEFAULT_BALLOON_STYLE,
  'pull-quote': DEFAULT_PULL_QUOTE_STYLE,
  byline: DEFAULT_BYLINE_STYLE,
  folio: DEFAULT_FOLIO_STYLE,
}

function defaultChrome(parentId: string | null = null) {
  return {
    parentId,
    locked: false,
    hidden: false,
    runaround: false,
    runaroundMargins: { ...DEFAULT_RUNAROUND_MARGINS },
    groupId: null as string | null,
    ...DEFAULT_SECTION_STYLE,
  }
}

export function addTextSection(
  page: { sections: Section[] },
  input: AddTextSectionInput,
): TextSection {
  const htmlMode = input.htmlMode === true
  const section: TextSection = {
    id: newId('sec'),
    type: 'text',
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    content: htmlMode ? sanitizePanelHtml(input.content) : sanitizeTextHtml(input.content),
    htmlMode,
    ...defaultChrome(input.parentId),
    ...DEFAULT_TEXT_STYLE,
  }
  page.sections.push(section)
  return section
}

export function addHeadlineSection(
  page: { sections: Section[] },
  input: AddHeadlineSectionInput,
): HeadlineSection {
  const section: HeadlineSection = {
    id: newId('sec'),
    type: 'headline',
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    content: sanitizeTextHtml(input.content),
    ...defaultChrome(input.parentId),
    ...DEFAULT_HEADLINE_STYLE,
  }
  page.sections.push(section)
  return section
}

export function addImageSection(
  page: { sections: Section[] },
  input: AddImageSectionInput,
): ImageSection {
  const section: ImageSection = {
    id: newId('sec'),
    type: 'image',
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    src: input.src,
    alt: input.alt,
    fit: input.fit,
    contentOffsetX: 0,
    contentOffsetY: 0,
    contentScale: 1,
    assetId: null,
    ...defaultChrome(input.parentId),
  }
  page.sections.push(section)
  return section
}

export function addPanelSection(
  page: { sections: Section[] },
  input: AddPanelSectionInput,
): PanelSection {
  const section: PanelSection = {
    id: newId('sec'),
    type: 'panel',
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    borderStyle: input.borderStyle,
    readingIndex:
      typeof input.readingIndex === 'number' && Number.isFinite(input.readingIndex)
        ? Math.max(0, Math.floor(input.readingIndex))
        : page.sections.filter((s) => s.type === 'panel').length,
    clipContent: input.clipContent !== false,
    ...defaultChrome(),
    borderColor: '#1a1a1a',
    borderWidth: 2,
  }
  page.sections.push(section)
  return section
}

export function addRunaroundSection(
  page: { sections: Section[] },
  input: AddRunaroundSectionInput,
): RunaroundSection {
  const section: RunaroundSection = {
    id: newId('sec'),
    type: 'runaround',
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    wrapOffset:
      typeof input.wrapOffset === 'number' && Number.isFinite(input.wrapOffset)
        ? Math.max(0, input.wrapOffset)
        : DEFAULT_WRAP_OFFSET,
    ...defaultChrome(input.parentId),
  }
  page.sections.push(section)
  return section
}

export function addBalloonSection(
  page: { sections: Section[] },
  input: AddBalloonSectionInput,
): BalloonSection {
  const section: BalloonSection = {
    id: newId('sec'),
    type: 'balloon',
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    content: sanitizeTextHtml(input.content),
    balloonStyle: input.balloonStyle,
    balloonShape: input.balloonShape ?? balloonShapeForStyle(input.balloonStyle),
    tailX: input.tailX,
    tailY: input.tailY,
    ...defaultChrome(input.parentId),
    ...DEFAULT_BALLOON_STYLE,
    backgroundColor: '#ffffff',
    borderColor: '#1a1a1a',
    borderWidth: 2,
  }
  page.sections.push(section)
  return section
}

export function addPullQuoteSection(
  page: { sections: Section[] },
  input: AddPullQuoteSectionInput,
): PullQuoteSection {
  const section: PullQuoteSection = {
    id: newId('sec'),
    type: 'pull-quote',
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    content: sanitizeTextHtml(input.content),
    ...defaultChrome(input.parentId),
    ...DEFAULT_PULL_QUOTE_STYLE,
  }
  page.sections.push(section)
  return section
}

export function addBylineSection(
  page: { sections: Section[] },
  input: AddBylineSectionInput,
): BylineSection {
  const section: BylineSection = {
    id: newId('sec'),
    type: 'byline',
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    content: sanitizeTextHtml(input.content),
    ...defaultChrome(input.parentId),
    ...DEFAULT_BYLINE_STYLE,
  }
  page.sections.push(section)
  return section
}

export function addRuleSection(
  page: { sections: Section[] },
  input: AddRuleSectionInput,
): RuleSection {
  const section: RuleSection = {
    id: newId('sec'),
    type: 'rule',
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    ...defaultChrome(input.parentId),
    borderColor: '#1a1a1a',
    borderWidth: 0,
    backgroundColor: '#1a1a1a',
  }
  page.sections.push(section)
  return section
}

export function addFolioSection(
  page: { sections: Section[] },
  input: AddFolioSectionInput,
): FolioSection {
  const section: FolioSection = {
    id: newId('sec'),
    type: 'folio',
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    content: sanitizeTextHtml(input.content),
    ...defaultChrome(input.parentId),
    ...DEFAULT_FOLIO_STYLE,
  }
  page.sections.push(section)
  return section
}

function findSection(page: { sections: Section[] }, sectionId: string): Section | undefined {
  return page.sections.find((section) => section.id === sectionId)
}

/** Removes a section; deleting a panel also removes its children. */
export function deleteSection(page: { sections: Section[] }, sectionId: string): boolean {
  if (!findSection(page, sectionId)) {
    return false
  }
  for (let i = page.sections.length - 1; i >= 0; i--) {
    const s = page.sections[i] as Section
    if (s.id === sectionId || s.parentId === sectionId) page.sections.splice(i, 1)
  }
  // An in-flow panel leaves a gap: the flow re-lays (Spec R4).
  const flowPage = page as Page
  if (flowPage.panelFlow) {
    normalizeFlow(flowPage)
    layoutFlow(flowPage)
  }
  return true
}

export function duplicateSection(
  page: { sections: Section[] },
  sectionId: string,
): Section | undefined {
  const original = findSection(page, sectionId)
  if (!original) {
    return undefined
  }
  const created: Section = {
    ...(JSON.parse(JSON.stringify(original)) as Section),
    id: newId('sec'),
    x: original.x + 16,
    y: original.y + 16,
    locked: false,
    hidden: false,
    groupId: null,
  }
  const children: Section[] = []
  if (created.type === 'panel') {
    created.readingIndex = page.sections.filter((s) => s.type === 'panel').length
    for (const child of page.sections.filter((s) => s.parentId === original.id)) {
      const copy = JSON.parse(JSON.stringify(child)) as Section
      children.push({ ...copy, id: newId('sec'), parentId: created.id, groupId: null })
    }
  }
  page.sections.push(created, ...children)
  return created
}

export type SectionStylePatch = {
  backgroundColor?: string
  color?: string
  borderColor?: string
  borderWidth?: number
}

export type TextStylePatch = {
  fontFamily?: string
  fontSize?: number
  fontBold?: boolean
  fontItalic?: boolean
  fontUnderline?: boolean
  fontStrike?: boolean
  columnCount?: number
  lineHeight?: number
  textFit?: TextFitMode
  textAlign?: TextAlign
  verticalAlign?: VerticalAlign
}

export type ImageSectionPatch = {
  src?: string
  alt?: string
  fit?: ImageFit
}

export function bumpFontSizes(sizes: number[], delta: number): number[] {
  return sizes.map((size) => Math.max(1, size + delta))
}

export function bumpFontSizesInHtml(content: string, delta: number): string {
  return content.replace(/font-size:\s*([\d.]+)px/gi, (_match, raw: string) => {
    const next = Math.max(1, Number(raw) + delta)
    return `font-size: ${next}px`
  })
}

export function bumpTextSectionFonts(section: TextLikeSection, delta: number): void {
  section.fontSize = Math.max(1, section.fontSize + delta)
  section.content = bumpFontSizesInHtml(section.content, delta)
}

export function updateSectionStyle(
  page: { sections: Section[] },
  sectionId: string,
  patch: SectionStylePatch,
): boolean {
  const section = findSection(page, sectionId)
  if (!section) return false
  if (patch.backgroundColor !== undefined) section.backgroundColor = patch.backgroundColor
  if (patch.color !== undefined) section.color = patch.color
  if (patch.borderColor !== undefined) section.borderColor = patch.borderColor
  if (patch.borderWidth !== undefined) section.borderWidth = Math.max(0, patch.borderWidth)
  return true
}

export function updateTextStyle(
  page: { sections: Section[] },
  sectionId: string,
  patch: TextStylePatch,
): boolean {
  const section = findSection(page, sectionId)
  if (!section || !isTextLike(section)) return false
  if (patch.fontFamily !== undefined) section.fontFamily = patch.fontFamily
  if (patch.fontSize !== undefined) section.fontSize = Math.max(1, patch.fontSize)
  if (patch.fontBold !== undefined) section.fontBold = patch.fontBold
  if (patch.fontItalic !== undefined) section.fontItalic = patch.fontItalic
  if (patch.fontUnderline !== undefined) section.fontUnderline = patch.fontUnderline
  if (patch.fontStrike !== undefined) section.fontStrike = patch.fontStrike
  if (patch.columnCount !== undefined) {
    section.columnCount = Math.max(1, Math.min(6, Math.round(patch.columnCount)))
  }
  if (patch.lineHeight !== undefined) {
    section.lineHeight = Math.max(0.5, patch.lineHeight)
  }
  if (patch.textFit !== undefined) {
    section.textFit = patch.textFit === 'fill' ? 'fill' : 'none'
  }
  if (patch.textAlign !== undefined) {
    section.textAlign =
      patch.textAlign === 'center' ||
      patch.textAlign === 'right' ||
      patch.textAlign === 'justify' ||
      patch.textAlign === 'stretch'
        ? patch.textAlign
        : 'left'
  }
  if (patch.verticalAlign !== undefined) {
    section.verticalAlign =
      patch.verticalAlign === 'middle' || patch.verticalAlign === 'bottom'
        ? patch.verticalAlign
        : 'top'
  }
  return true
}

/** Balloon outline / tail style; false when `sectionId` is not a balloon. */
export function updateBalloonSection(
  page: { sections: Section[] },
  sectionId: string,
  patch: { balloonShape?: BalloonShape; balloonStyle?: BalloonStyle },
): boolean {
  const section = findSection(page, sectionId)
  if (section?.type !== 'balloon') return false
  if (patch.balloonShape !== undefined) section.balloonShape = patch.balloonShape
  if (patch.balloonStyle !== undefined) section.balloonStyle = patch.balloonStyle
  return true
}

export function updateImageSection(
  page: { sections: Section[] },
  sectionId: string,
  patch: ImageSectionPatch,
): boolean {
  const section = findSection(page, sectionId)
  if (!section || section.type !== 'image') return false
  if (patch.src !== undefined) {
    section.src = patch.src
    section.assetId = null
  }
  if (patch.alt !== undefined) section.alt = patch.alt
  if (patch.fit !== undefined) {
    section.fit = patch.fit === 'contain' || patch.fit === 'fill' ? patch.fit : 'cover'
  }
  return true
}

export function reorderSection(
  page: { sections: Section[] },
  sectionId: string,
  toIndex: number,
): boolean {
  const fromIndex = page.sections.findIndex((section) => section.id === sectionId)
  if (fromIndex < 0) {
    return false
  }
  const [section] = page.sections.splice(fromIndex, 1)
  if (!section) {
    return false
  }
  const clamped = Math.max(0, Math.min(toIndex, page.sections.length))
  page.sections.splice(clamped, 0, section)
  return true
}

export function moveSection(
  page: { sections: Section[] },
  sectionId: string,
  x: number,
  y: number,
): boolean {
  const section = findSection(page, sectionId)
  if (!section || section.locked) {
    return false
  }
  section.x = x
  section.y = y
  return true
}

export function resizeSection(
  page: { sections: Section[] },
  sectionId: string,
  width: number,
  height: number,
): boolean {
  const section = findSection(page, sectionId)
  if (!section || section.locked) {
    return false
  }
  section.width = Math.max(1, width)
  section.height = Math.max(1, height)
  return true
}

export type NudgeKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'

export function nudgeSection(
  page: { sections: Section[] },
  sectionId: string,
  key: NudgeKey,
  step: number,
): boolean {
  const section = findSection(page, sectionId)
  if (!section || section.locked) {
    return false
  }
  switch (key) {
    case 'ArrowUp':
      section.y -= step
      break
    case 'ArrowDown':
      section.y += step
      break
    case 'ArrowLeft':
      section.x -= step
      break
    case 'ArrowRight':
      section.x += step
      break
    default:
      return false
  }
  return true
}

export function setSectionLocked(
  page: { sections: Section[] },
  sectionId: string,
  locked: boolean,
): boolean {
  const section = findSection(page, sectionId)
  if (!section) {
    return false
  }
  section.locked = locked
  return true
}

/** Sets whether a panel clips its children. False when the section is not a panel. */
export function setPanelClipContent(
  page: { sections: Section[] },
  sectionId: string,
  clipContent: boolean,
): boolean {
  const section = findSection(page, sectionId)
  if (section?.type !== 'panel') return false
  section.clipContent = clipContent
  return true
}

export function setSectionHidden(
  page: { sections: Section[] },
  sectionId: string,
  hidden: boolean,
): boolean {
  const section = findSection(page, sectionId)
  if (!section) {
    return false
  }
  section.hidden = hidden
  return true
}

export function setSectionRunaround(
  page: { sections: Section[] },
  sectionId: string,
  runaround: boolean,
): boolean {
  const section = findSection(page, sectionId)
  if (!section || section.type === 'runaround') {
    return false
  }
  section.runaround = runaround
  return true
}

export function setSectionRunaroundMargins(
  page: { sections: Section[] },
  sectionId: string,
  margins: Partial<RunaroundMargins>,
): boolean {
  const section = findSection(page, sectionId)
  if (!section || section.type === 'runaround') {
    return false
  }
  const next = { ...section.runaroundMargins }
  if (typeof margins.left === 'number' && Number.isFinite(margins.left)) next.left = margins.left
  if (typeof margins.right === 'number' && Number.isFinite(margins.right))
    next.right = margins.right
  if (typeof margins.top === 'number' && Number.isFinite(margins.top)) next.top = margins.top
  if (typeof margins.bottom === 'number' && Number.isFinite(margins.bottom)) {
    next.bottom = margins.bottom
  }
  section.runaroundMargins = next
  return true
}

/**
 * Moves a section within the subsequence of sections sharing its `parentId`
 * (`toIndex` in sibling order); other sections keep their list positions.
 */
function reorderAmongSiblings(
  page: { sections: Section[] },
  sectionId: string,
  toIndex: (siblingIndex: number, count: number) => number,
): boolean {
  const section = findSection(page, sectionId)
  if (!section) return false
  const slots: number[] = []
  page.sections.forEach((s, i) => {
    if (s.parentId === section.parentId) slots.push(i)
  })
  const siblings = slots.map((i) => page.sections[i] as Section)
  const from = siblings.indexOf(section)
  const to = Math.max(0, Math.min(toIndex(from, siblings.length), siblings.length - 1))
  if (to === from) return false
  siblings.splice(from, 1)
  siblings.splice(to, 0, section)
  slots.forEach((slot, i) => {
    page.sections[slot] = siblings[i] as Section
  })
  return true
}

export function bringForward(page: { sections: Section[] }, sectionId: string): boolean {
  return reorderAmongSiblings(page, sectionId, (i) => i + 1)
}

export function sendBackward(page: { sections: Section[] }, sectionId: string): boolean {
  return reorderAmongSiblings(page, sectionId, (i) => i - 1)
}

export function bringToFront(page: { sections: Section[] }, sectionId: string): boolean {
  return reorderAmongSiblings(page, sectionId, (_, count) => count - 1)
}

export function sendToBack(page: { sections: Section[] }, sectionId: string): boolean {
  return reorderAmongSiblings(page, sectionId, () => 0)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireNumber(record: Record<string, unknown>, key: string, path: string): number {
  const value = record[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${path}.${key} must be a finite number`)
  }
  return value
}

function requireString(record: Record<string, unknown>, key: string, path: string): string {
  const value = record[key]
  if (typeof value !== 'string') {
    throw new Error(`${path}.${key} must be a string`)
  }
  return value
}

function parseRunaroundMargins(value: unknown): RunaroundMargins {
  if (!isRecord(value)) {
    return { ...DEFAULT_RUNAROUND_MARGINS }
  }
  const side = (key: keyof RunaroundMargins) => {
    const n = value[key]
    return typeof n === 'number' && Number.isFinite(n) ? n : DEFAULT_RUNAROUND_MARGINS[key]
  }
  return {
    left: side('left'),
    right: side('right'),
    top: side('top'),
    bottom: side('bottom'),
  }
}

function parseTextAlign(value: unknown, fallback: TextAlign): TextAlign {
  if (
    value === 'left' ||
    value === 'center' ||
    value === 'right' ||
    value === 'justify' ||
    value === 'stretch'
  ) {
    return value
  }
  return fallback
}

function parseVerticalAlign(value: unknown, fallback: VerticalAlign): VerticalAlign {
  if (value === 'top' || value === 'middle' || value === 'bottom') return value
  return fallback
}

const finiteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

/** Typography of a stored text-like section; missing / invalid fields take the type defaults. */
function parseTextStyle(
  value: Record<string, unknown>,
  defaults: TextStyleDefaults,
): TextStyleDefaults {
  const legacyUnset = value.fontBold === undefined && value.fontAccent === undefined
  return {
    fontFamily: typeof value.fontFamily === 'string' ? value.fontFamily : defaults.fontFamily,
    fontSize: finiteNumber(value.fontSize) ? value.fontSize : defaults.fontSize,
    fontBold:
      value.fontBold === true || value.fontAccent === true || (legacyUnset && defaults.fontBold),
    fontItalic: typeof value.fontItalic === 'boolean' ? value.fontItalic : defaults.fontItalic,
    fontUnderline: value.fontUnderline === true,
    fontStrike: value.fontStrike === true,
    columnCount: finiteNumber(value.columnCount)
      ? Math.max(1, Math.min(6, Math.round(value.columnCount)))
      : 1,
    lineHeight: finiteNumber(value.lineHeight) ? value.lineHeight : defaults.lineHeight,
    textFit: value.textFit === 'fill' ? 'fill' : 'none',
    textAlign: parseTextAlign(value.textAlign, defaults.textAlign),
    verticalAlign: parseVerticalAlign(value.verticalAlign, defaults.verticalAlign),
  }
}

/** Content and typography of a stored text-like section of `type`. */
function parseTextLike(value: Record<string, unknown>, type: TextLikeType, path: string) {
  return {
    content: sanitizeTextHtml(requireString(value, 'content', path)),
    ...parseTextStyle(value, TEXT_STYLE_DEFAULTS[type]),
  }
}

export function parseSection(value: unknown, index: number): Section {
  const path = `sections[${index}]`
  if (!isRecord(value)) {
    throw new Error(`${path} must be an object`)
  }

  const base = {
    id: requireString(value, 'id', path),
    x: requireNumber(value, 'x', path),
    y: requireNumber(value, 'y', path),
    width: requireNumber(value, 'width', path),
    height: requireNumber(value, 'height', path),
    locked: value.locked === true,
    hidden: value.hidden === true,
    runaround: value.runaround === true,
    runaroundMargins: parseRunaroundMargins(value.runaroundMargins),
    groupId: typeof value.groupId === 'string' ? value.groupId : null,
    parentId: typeof value.parentId === 'string' ? value.parentId : null,
    backgroundColor:
      typeof value.backgroundColor === 'string'
        ? value.backgroundColor
        : DEFAULT_SECTION_STYLE.backgroundColor,
    color: typeof value.color === 'string' ? value.color : DEFAULT_SECTION_STYLE.color,
    borderColor:
      typeof value.borderColor === 'string' ? value.borderColor : DEFAULT_SECTION_STYLE.borderColor,
    borderWidth:
      typeof value.borderWidth === 'number' && Number.isFinite(value.borderWidth)
        ? value.borderWidth
        : DEFAULT_SECTION_STYLE.borderWidth,
  }

  switch (value.type) {
    case 'text': {
      const htmlMode = value.htmlMode === true
      const rawContent = requireString(value, 'content', path)
      return {
        ...base,
        type: 'text',
        ...parseTextStyle(value, DEFAULT_TEXT_STYLE),
        content: htmlMode ? sanitizePanelHtml(rawContent) : sanitizeTextHtml(rawContent),
        htmlMode,
      }
    }
    case 'headline':
      return { ...base, type: 'headline', ...parseTextLike(value, 'headline', path) }
    case 'image': {
      const fit = value.fit
      if (fit !== 'cover' && fit !== 'contain' && fit !== 'fill') {
        throw new Error(`${path}.fit must be cover, contain, or fill`)
      }
      const contentScale =
        typeof value.contentScale === 'number' && Number.isFinite(value.contentScale)
          ? Math.max(0.05, value.contentScale)
          : 1
      return {
        ...base,
        type: 'image',
        src: requireString(value, 'src', path),
        assetId: typeof value.assetId === 'string' ? value.assetId : null,
        alt: requireString(value, 'alt', path),
        fit,
        contentOffsetX:
          typeof value.contentOffsetX === 'number' && Number.isFinite(value.contentOffsetX)
            ? value.contentOffsetX
            : 0,
        contentOffsetY:
          typeof value.contentOffsetY === 'number' && Number.isFinite(value.contentOffsetY)
            ? value.contentOffsetY
            : 0,
        contentScale,
      }
    }
    case 'panel': {
      const borderStyle = value.borderStyle
      if (borderStyle !== 'ink' && borderStyle !== 'double' && borderStyle !== 'rounded') {
        throw new Error(`${path}.borderStyle must be ink, double, or rounded`)
      }
      const readingIndex =
        typeof value.readingIndex === 'number' && Number.isFinite(value.readingIndex)
          ? Math.max(0, Math.floor(value.readingIndex))
          : 0
      return {
        ...base,
        type: 'panel',
        borderStyle,
        readingIndex,
        clipContent: value.clipContent !== false,
      }
    }
    case 'runaround': {
      const wrapOffset =
        typeof value.wrapOffset === 'number' && Number.isFinite(value.wrapOffset)
          ? Math.max(0, value.wrapOffset)
          : DEFAULT_WRAP_OFFSET
      return {
        ...base,
        type: 'runaround',
        wrapOffset,
      }
    }
    case 'balloon': {
      const balloonStyle = value.balloonStyle
      if (balloonStyle !== 'speech' && balloonStyle !== 'thought') {
        throw new Error(`${path}.balloonStyle must be speech or thought`)
      }
      const tailX =
        typeof value.tailX === 'number' && Number.isFinite(value.tailX)
          ? value.tailX
          : base.width / 2
      const tailY =
        typeof value.tailY === 'number' && Number.isFinite(value.tailY)
          ? value.tailY
          : base.height + 16
      const shape = value.balloonShape
      return {
        ...base,
        type: 'balloon',
        ...parseTextLike(value, 'balloon', path),
        balloonStyle,
        balloonShape:
          shape === 'ellipse' || shape === 'rounded' || shape === 'cloud'
            ? shape
            : balloonShapeForStyle(balloonStyle),
        tailX,
        tailY,
      }
    }
    case 'pull-quote':
      return { ...base, type: 'pull-quote', ...parseTextLike(value, 'pull-quote', path) }
    case 'byline':
      return { ...base, type: 'byline', ...parseTextLike(value, 'byline', path) }
    case 'rule':
      return {
        ...base,
        type: 'rule',
      }
    case 'folio':
      return { ...base, type: 'folio', ...parseTextLike(value, 'folio', path) }
    default:
      throw new Error(`${path}.type is unsupported`)
  }
}

/** Ids of the sections sharing `sectionId`'s group, or just `[sectionId]` when ungrouped. */
export function groupMemberIds(page: { sections: Section[] }, sectionId: string): string[] {
  const groupId = findSection(page, sectionId)?.groupId
  if (!groupId) return [sectionId]
  return page.sections.filter((s) => s.groupId === groupId).map((s) => s.id)
}

export function groupSections(page: { sections: Section[] }, sectionIds: string[]): string | null {
  if (sectionIds.length < 2) {
    return null
  }
  const groupId = newId('group')
  for (const id of sectionIds) {
    const section = findSection(page, id)
    if (section) {
      section.groupId = groupId
    }
  }
  return groupId
}

export function ungroupSections(page: { sections: Section[] }, sectionIds: string[]): boolean {
  let changed = false
  for (const id of sectionIds) {
    const section = findSection(page, id)
    if (section?.groupId) {
      section.groupId = null
      changed = true
    }
  }
  return changed
}
