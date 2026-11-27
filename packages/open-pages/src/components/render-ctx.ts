import type { ComputedRef, InjectionKey, Ref, StyleValue } from 'vue'
import type { DragMode } from '../composables/useSectionDrag'
import type { OpenPagesI18n } from '../i18n'
import type { Section } from '../model/section'
import type { ResizeHandle } from '../model/snap'
import type { LaidOutLine } from '../model/text-layout'

type LineRun = NonNullable<LaidOutLine['runs']>[number]

/** What `OpSectionNode` needs from its `OpenPagesRenderer` (provided once per renderer). */
export interface RenderCtx {
  i18n: OpenPagesI18n
  /** Visible children of a panel, in paint order. */
  visibleChildren(panel: Section): Section[]
  /** True for the panel of a child being dragged (drawn unclipped). */
  isDragUnclipped(section: Section): boolean
  resizeHandles: readonly ResizeHandle[]
  snapTargetIds: ComputedRef<Set<string>>
  textEditMode: Ref<'wysiwyg' | 'source'>
  lineLayouts: ComputedRef<Map<string, { lines: LaidOutLine[]; fontSize: number }>>
  sectionClass(section: Section): Record<string, boolean>
  sectionStyle(section: Section): StyleValue
  onSectionClickStop(): void
  beginDrag(
    mode: DragMode,
    section: Section,
    event: PointerEvent,
    handle?: ResizeHandle | null,
  ): void
  beginTextEdit(section: Section): void
  isEditing(section: Section): boolean
  showResize(section: Section): boolean
  isHtmlModeText(section: Section): boolean
  textOf(section: Section): string
  imageSrc(section: Section): string
  imageAlt(section: Section): string
  linesBoxStyle(section: Section): StyleValue
  /** Inset of the text frame (balloon); empty for other types. */
  textFrameStyle(section: Section): StyleValue
  balloonGraphics(section: Section): {
    body: string
    tail: string | null
    bubbles: Array<{ cx: number; cy: number; r: number }>
    fill: string
    stroke: string
    strokeWidth: number
  } | null
  lineFontPx(section: Section, line: LaidOutLine): number
  lineBoxStyle(section: Section, line: LaidOutLine, fontSize: number): StyleValue
  runBoxStyle(run: LineRun): StyleValue
  wysiwygSelectionRects(
    section: Section,
  ): Array<{ x: number; y: number; width: number; height: number }>
  wysiwygCaretStyle(section: Section): StyleValue
  onSourceInput(): void
  onTextEditInput(): void
  onCompositionStart(): void
  onCompositionEnd(): void
  onWysiwygPointerDown(section: Section, event: PointerEvent): void
  onWysiwygPointerMove(section: Section, event: PointerEvent): void
  onWysiwygPointerUp(event: PointerEvent): void
  onWysiwygKeydown(event: KeyboardEvent): void
  onWysiwygCopy(event: ClipboardEvent): void
  onWysiwygCut(event: ClipboardEvent): void
  onWysiwygPaste(event: ClipboardEvent): void
}

export const OP_RENDER_CTX: InjectionKey<RenderCtx> = Symbol('op-render-ctx')
