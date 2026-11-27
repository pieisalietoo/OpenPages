import type { OpenPagesDocument } from './document'
import { createDocumentHistory, type DocumentHistory } from './document-history'
import {
  addPanelInFlow,
  attachPanelToFlow,
  detachPanelFromFlow,
  mergePanels,
  reflowPagePanels,
  removePanelFromFlow,
  splitPanel,
} from './panel-flow'
import {
  addPanelSection,
  deleteSection,
  type PanelBorderStyle,
  type PanelSection,
  setPanelClipContent,
} from './section'

export type AddPanelOp = {
  type: 'addPanel'
  pageId: string
  x: number
  y: number
  width: number
  height: number
  borderStyle?: PanelBorderStyle
}

export type RemoveSectionOp = {
  type: 'removeSection'
  pageId: string
  sectionId: string
}

/** Panel flow edits (Spec R4); each returns the affected panels. */
export type PanelFlowOp =
  | { type: 'mergePanels'; pageId: string; panelIds: string[] }
  | {
      type: 'splitPanel'
      pageId: string
      panelId: string
      parts: number
      direction?: 'horizontal' | 'vertical'
    }
  | { type: 'addPanelInFlow'; pageId: string; atIndex?: number }
  | { type: 'removePanelFromFlow'; pageId: string; panelId: string }
  | { type: 'detachPanelFromFlow'; pageId: string; panelId: string }
  | { type: 'attachPanelToFlow'; pageId: string; panelId: string; atIndex?: number }
  | { type: 'reflowPage'; pageId: string; gutter?: number }
  | { type: 'setPanelClipContent'; pageId: string; sectionId: string; clipContent: boolean }

export type DocumentOp = AddPanelOp | RemoveSectionOp | PanelFlowOp

export type ApplyOpOk =
  | { ok: true; op: AddPanelOp; section: PanelSection }
  | { ok: true; op: RemoveSectionOp; sectionId: string }
  | { ok: true; op: PanelFlowOp; panels: PanelSection[] }

export type ApplyOpResult = ApplyOpOk | { ok: false; error: string }

export type OpsSession = {
  apply: (op: DocumentOp) => ApplyOpResult
  applyAll: (ops: DocumentOp[]) => ApplyOpResult[]
  undo: () => boolean
  redo: () => boolean
  canUndo: () => boolean
  canRedo: () => boolean
}

function findPage(doc: OpenPagesDocument, pageId: string) {
  return doc.pages.find((page) => page.id === pageId)
}

type Page = OpenPagesDocument['pages'][number]

/** Runs a flow op; returns the affected panels, or an error message. */
function applyFlowOp(page: Page, op: PanelFlowOp): PanelSection[] | string {
  const done = (ok: boolean, error: string) => (ok ? [] : error)
  switch (op.type) {
    case 'mergePanels':
      return [mergePanels(page, op.panelIds)]
    case 'splitPanel':
      return splitPanel(page, op.panelId, op.parts, { direction: op.direction })
    case 'addPanelInFlow':
      return [addPanelInFlow(page, op.atIndex)]
    case 'removePanelFromFlow':
      return done(removePanelFromFlow(page, op.panelId), `unknown panel: ${op.panelId}`)
    case 'detachPanelFromFlow':
      return done(detachPanelFromFlow(page, op.panelId), `panel not in flow: ${op.panelId}`)
    case 'attachPanelToFlow':
      return done(
        attachPanelToFlow(page, op.panelId, op.atIndex),
        `panel not floating: ${op.panelId}`,
      )
    case 'reflowPage':
      return reflowPagePanels(page, { gutter: op.gutter })
    case 'setPanelClipContent':
      return done(
        setPanelClipContent(page, op.sectionId, op.clipContent),
        `unknown panel: ${op.sectionId}`,
      )
  }
}

/** Apply a single document op in place. Thrown errors become `{ ok: false, error }`. */
export function applyOp(doc: OpenPagesDocument, op: DocumentOp): ApplyOpResult {
  const page = findPage(doc, op.pageId)
  if (!page) {
    return { ok: false, error: `unknown page: ${op.pageId}` }
  }

  if (op.type === 'addPanel') {
    const section = addPanelSection(page, {
      x: op.x,
      y: op.y,
      width: op.width,
      height: op.height,
      borderStyle: op.borderStyle ?? 'ink',
    })
    return { ok: true, op, section }
  }

  if (op.type === 'removeSection') {
    const removed = deleteSection(page, op.sectionId)
    if (!removed) {
      return { ok: false, error: `unknown section: ${op.sectionId}` }
    }
    return { ok: true, op, sectionId: op.sectionId }
  }

  try {
    const result = applyFlowOp(page, op)
    return typeof result === 'string'
      ? { ok: false, error: result }
      : { ok: true, op, panels: result }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** Apply a patch list in order; stops mutating further ops after the first failure. */
export function applyOps(doc: OpenPagesDocument, ops: DocumentOp[]): ApplyOpResult[] {
  const results: ApplyOpResult[] = []
  for (const op of ops) {
    const result = applyOp(doc, op)
    results.push(result)
    if (!result.ok) break
  }
  return results
}

/** Host-facing ops session: apply patch ops with undo/redo on a (possibly shared) `DocumentHistory`. */
export function createOpsSession(
  doc: OpenPagesDocument,
  options?: { limit?: number; history?: DocumentHistory },
): OpsSession {
  const history = options?.history ?? createDocumentHistory(doc, { limit: options?.limit })

  return {
    apply(op) {
      const result = applyOp(doc, op)
      if (result.ok) history.commit()
      return result
    },
    applyAll(ops) {
      const results = applyOps(doc, ops)
      if (results.length > 0 && results.every((r) => r.ok)) history.commit()
      return results
    },
    undo: () => history.undo(),
    redo: () => history.redo(),
    canUndo: () => history.canUndo(),
    canRedo: () => history.canRedo(),
  }
}
