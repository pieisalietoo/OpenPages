import { type ComputedRef, computed, onBeforeUnmount, ref } from 'vue'
import {
  absoluteRect,
  keepChildReachable,
  panelAtPoint,
  parentOf,
  setSectionParent,
} from '../model/containment'
import type { Page } from '../model/document'
import { detachPanelFromFlow } from '../model/panel-flow'
import { clientToPageDelta } from '../model/panel-focus'
import { moveSection, resizeSection, type Section } from '../model/section'
import {
  proposedBoxForResizeHandle,
  type ResizeHandle,
  resizeHandleLocks,
  type SnapGuide,
  type SnapPage,
  type SnapRect,
  snapSectionBox,
  snapSectionPosition,
} from '../model/snap'

/** `tail`: a balloon's tail tip (Spec R7). */
export type DragMode = 'move' | 'resize' | 'tail'

type DragState = {
  mode: DragMode
  sectionId: string
  handle: ResizeHandle | null
  startX: number
  startY: number
  /** Local (model) origin of the section when the drag started. */
  originX: number
  originY: number
  originW: number
  originH: number
  /** Balloon tail tip when the drag started (`tail` mode). */
  originTail: { x: number; y: number } | null
  /** Other sections moved by the same delta (`move` mode), with their local origins. */
  companions: Array<{ id: string; x: number; y: number }>
  moved: boolean
  /** Alt held on the last pointer event: keeps the parent on release. */
  altKey: boolean
}

export interface SectionDragOptions {
  page: ComputedRef<Page>
  snapEnabled(): boolean
  /** Canvas scale: pointer deltas are divided by it. */
  scale(): number
  /** Panel focus: adoption / flow detach are off while set. */
  focusPanelId(): string | null
  onChange(payload?: { transient?: boolean }): void
}

/**
 * Move / resize drags with snapping. Snap runs in page space (`absoluteRect`); a panel child
 * snaps to its siblings and its panel only, never to page lines; results are stored local.
 */
export function useSectionDrag({
  page,
  snapEnabled,
  scale,
  focusPanelId,
  onChange,
}: SectionDragOptions) {
  const drag = ref<DragState | null>(null)
  const snapGuides = ref<SnapGuide[]>([])
  const snapTargetIds = computed(() => {
    const ids = new Set<string>()
    for (const guide of snapGuides.value) {
      for (const id of guide.targetIds) ids.add(id)
    }
    return ids
  })

  function snapContext(section: Section) {
    const p = page.value
    const parent = parentOf(p, section)
    const moving = new Set(drag.value?.companions.map((c) => c.id))
    const others: SnapRect[] = p.sections
      .filter(
        (s) =>
          s.id !== section.id && !moving.has(s.id) && !s.hidden && s.parentId === section.parentId,
      )
      .map((s) => ({ id: s.id, ...absoluteRect(p, s) }))
    if (parent) others.push({ id: parent.id, ...absoluteRect(p, parent) })
    const snapPage: SnapPage | null = parent
      ? null
      : { width: p.width, height: p.height, margins: p.margins }
    return { others, snapPage, ox: parent?.x ?? 0, oy: parent?.y ?? 0 }
  }

  function startDrag(
    mode: DragMode,
    section: Section,
    event: PointerEvent,
    handle: ResizeHandle | null,
    companionIds: string[] = [],
  ) {
    snapGuides.value = []
    const companions =
      mode === 'move'
        ? page.value.sections
            .filter((s) => companionIds.includes(s.id) && s.id !== section.id)
            .map((s) => ({ id: s.id, x: s.x, y: s.y }))
        : []
    drag.value = {
      mode,
      sectionId: section.id,
      handle: mode === 'resize' ? (handle ?? 'se') : null,
      startX: event.clientX,
      startY: event.clientY,
      originX: section.x,
      originY: section.y,
      originW: section.width,
      originH: section.height,
      originTail: section.type === 'balloon' ? { x: section.tailX, y: section.tailY } : null,
      companions,
      moved: false,
      altKey: event.altKey,
    }
    window.addEventListener('keydown', onWindowKeydown)
  }

  function onPointerMove(event: PointerEvent) {
    const state = drag.value
    if (!state) return
    const section = page.value.sections.find((s) => s.id === state.sectionId)
    if (!section) return
    const dx = clientToPageDelta(event.clientX - state.startX, scale())
    const dy = clientToPageDelta(event.clientY - state.startY, scale())
    if (dx !== 0 || dy !== 0) state.moved = true
    state.altKey = event.altKey
    if (state.mode === 'tail') {
      if (section.type === 'balloon' && state.originTail) {
        section.tailX = state.originTail.x + dx
        section.tailY = state.originTail.y + dy
      }
      onChange({ transient: true })
      return
    }
    const { others, snapPage, ox, oy } = snapContext(section)
    const snapOptions = { enabled: snapEnabled(), shiftKey: event.shiftKey }
    if (state.mode === 'move') {
      const snapped = snapSectionPosition(
        absoluteRect(page.value, section),
        { x: state.originX + ox + dx, y: state.originY + oy + dy },
        others,
        snapPage,
        snapOptions,
      )
      moveSection(page.value, state.sectionId, snapped.x - ox, snapped.y - oy)
      const ddx = snapped.x - ox - state.originX
      const ddy = snapped.y - oy - state.originY
      for (const c of state.companions) moveSection(page.value, c.id, c.x + ddx, c.y + ddy)
      snapGuides.value = snapped.guides
    } else {
      const handle = state.handle ?? 'se'
      const proposed = proposedBoxForResizeHandle(
        {
          x: state.originX + ox,
          y: state.originY + oy,
          width: state.originW,
          height: state.originH,
        },
        dx,
        dy,
        handle,
      )
      const snapped = snapSectionBox(
        proposed,
        resizeHandleLocks(handle),
        others,
        snapPage,
        snapOptions,
      )
      moveSection(page.value, state.sectionId, snapped.x - ox, snapped.y - oy)
      resizeSection(page.value, state.sectionId, snapped.width, snapped.height)
      snapGuides.value = snapped.guides
    }
    onChange({ transient: true })
  }

  function stop() {
    drag.value = null
    snapGuides.value = []
    window.removeEventListener('keydown', onWindowKeydown)
  }

  function endDrag(event?: PointerEvent) {
    const state = drag.value
    if (!state) return
    if (event) state.altKey = event.altKey
    if (state.moved && state.mode !== 'tail') {
      // Each dragged section settles by its own centre (Spec R3.5); Alt keeps every parent.
      for (const id of [state.sectionId, ...state.companions.map((c) => c.id)]) {
        const section = page.value.sections.find((s) => s.id === id)
        if (section) settleParent(state, section)
      }
    }
    stop()
    onChange()
  }

  /**
   * After a hand move / resize: a panel leaves the flow; any other section is adopted /
   * released by its box centre on a move (Alt keeps the parent); a child is never lost.
   * While a panel is focused, children keep their parent (Spec R5).
   */
  function settleParent(state: DragState, section: Section) {
    const p = page.value
    // A hand-placed panel leaves the flow and keeps its geometry; the rest re-lays (Spec R4).
    if (focusPanelId() !== null) {
      keepChildReachable(p, section.id)
    } else if (section.type === 'panel') {
      detachPanelFromFlow(p, section.id)
    } else if (state.mode === 'move' && !state.altKey) {
      const r = absoluteRect(p, section)
      const target = panelAtPoint(p, r.x + r.width / 2, r.y + r.height / 2, section.id)
      setSectionParent(p, section.id, target?.id ?? null)
    } else {
      keepChildReachable(p, section.id)
    }
  }

  /** Restores the section to where the drag started; false when no drag is active. */
  function cancelDrag(): boolean {
    const state = drag.value
    if (!state) return false
    const section = page.value.sections.find((s) => s.id === state.sectionId)
    if (section?.type === 'balloon' && state.originTail) {
      section.tailX = state.originTail.x
      section.tailY = state.originTail.y
    }
    moveSection(page.value, state.sectionId, state.originX, state.originY)
    for (const c of state.companions) moveSection(page.value, c.id, c.x, c.y)
    if (state.mode === 'resize') {
      resizeSection(page.value, state.sectionId, state.originW, state.originH)
    }
    stop()
    onChange({ transient: true })
    return true
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && drag.value) {
      event.preventDefault()
      cancelDrag()
    }
  }

  onBeforeUnmount(() => window.removeEventListener('keydown', onWindowKeydown))

  return { drag, snapGuides, snapTargetIds, startDrag, onPointerMove, endDrag, cancelDrag }
}
