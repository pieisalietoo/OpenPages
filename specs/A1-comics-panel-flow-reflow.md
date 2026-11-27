# Spec A1 — Comics panel flow + reflow

**Status:** implemented (0.7.0). Accepted 2026-10-21; the uniform-grid reflow of the first version was replaced by a row / column tree.  
**Repo:** OpenPages (`@openpages/vue`)  
**Depends on:** layout presets, document ops, panel containment (A2)  
**Unblocks:** ComicsGenerator B6 page layout; host panel add / remove with stable reading order

## 1. Context / non-goals

Hosts (ComicsGenerator) need a **page of panels** with a fixed **reading flow**. Users pick an initial layout, then **merge**, **split**, **add** or **remove** panels; the other panels keep their size where possible and the reading order stays consistent.

**Non-goals (v1):** dragging inner borders to change sizes; RTL / custom reading paths; automatic reflow when page size or margins change (hosts call `reflowPagePanels`); merging panels that are not siblings in the tree.

## 2. Locked decisions

1. The layout structure is a tree stored on the page (`page.panelFlow`): a **row** lays its children left → right, a **column** top → bottom, a **leaf** is one panel. The root is always a column (the page's tiers).
2. Reading order = depth-first traversal of the tree (L→R inside rows, T→B inside columns); reading indices are dense `0..n-1`.
3. A panel is **in flow** when a leaf references it, otherwise **floating**: it keeps its slot in the reading order but layout never moves it (example: the inset of `comic-splash-inset`).
4. Moving or resizing an in-flow panel by hand **detaches** it (floating, keeps its new geometry); the rest of the flow re-lays. `attachPanelToFlow` puts it back.
5. Merge works on **adjacent siblings of the same container** only; the result is the union of the inputs and the other panels keep their size.
6. Split works in both directions, always inside the original box; the original panel is the first part.
7. Deleting an in-flow panel (any path, including the Delete key) re-lays the flow.
8. Non-panel sections are never moved by flow operations.

## 3. Acceptance criteria

- [x] `comic-2x2` → merging the two top panels gives one panel whose box is exactly their union; the bottom row is unchanged.
- [x] Merging non-siblings throws `mergePanels: panels must be adjacent siblings in the flow` and changes nothing; `canMergePanels` is `false`.
- [x] Horizontal and vertical split keep the union of the parts equal to the original box (minus gutters) and leave every other panel untouched.
- [x] Add / remove changes only the container that received / lost the panel; `comic-splash-inset` and a 3-tier page survive add and remove without being re-gridded.
- [x] Children of merged-away panels end up in the survivor at the same absolute position; children of a split panel stay in the first part.
- [x] A hand-moved in-flow panel becomes floating; the rest closes the gap; `attachPanelToFlow` brings it back.
- [x] Reading indices are dense, depth-first for in-flow panels, with floating panels keeping their relative slot.
- [x] Every operation is available as a `DocumentOp`; serialize / parse round-trips the tree; v2 documents parse without any geometry change.
- [x] Non-panel top-level sections are never moved by flow operations.

## 4. API / surface

```ts
type PanelFlowOptions = { gutter?: number }
type SplitPanelOptions = PanelFlowOptions & { direction?: 'horizontal' | 'vertical' }

applyLayoutPreset(page, presetId, options?)            // builds the tree
mergePanels(page, panelIds: string[], options?): PanelSection
canMergePanels(page, panelIds: string[]): boolean
splitPanel(page, panelId: string, parts: number, options?: SplitPanelOptions): PanelSection[]
addPanelInFlow(page, atIndex?: number, options?): PanelSection
removePanelFromFlow(page, panelId: string, options?): boolean
detachPanelFromFlow(page, panelId: string): boolean
attachPanelToFlow(page, panelId: string, atIndex?: number): boolean
isPanelInFlow(page, panelId: string): boolean
setPagePanelFlow(page, panelIdsInReadingOrder: string[]): void   // explicit "arrange as grid"
reflowPagePanels(page, options?): PanelSection[]
```

Document ops (`applyOp` / `createOpsSession`): `mergePanels`, `splitPanel`, `addPanelInFlow`, `removePanelFromFlow`, `detachPanelFromFlow`, `attachPanelToFlow`, `reflowPage`, `setPanelClipContent`. A thrown error becomes `{ ok: false, error }`.

The editor exposes the same commands as panel tools in the selection toolbar.

## 5. Tests

`tests/panel-flow.test.ts` (geometry asserted with numbers), `tests/ops.test.ts`, `tests/panel-flow-detach.test.ts`, `tests/panel-tools.test.ts`.

## 6. Dependencies / order

A1 → A2 → A3. ComicsGenerator B6 should pin `@openpages/vue` ≥ 0.7.0.
