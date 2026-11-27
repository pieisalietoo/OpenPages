# Spec A2 — Panel viewport clip (rectangular)

**Status:** implemented (0.7.0). Accepted 2026-10-21; real clipping needed panel containment (sections nested in panels), added in 0.7.0.  
**Repo:** OpenPages (`@openpages/vue`)  
**Depends on:** panel section type  
**Unblocks:** ComicsGenerator panel art that must not spill outside the panel frame; B6 embed

## 1. Context / non-goals

Comic panels act as **viewports**: content placed inside a panel (images, balloons, text) is **clipped** to the panel rectangle and moves with it.

**Non-goals (v1):** nested panels; non-panel parents; non-rectangular masks, SVG clip-paths, feathered edges.

## 2. Locked decisions

1. Every section has `parentId: string | null`; a parent is a `panel` on the same page; panels are always top-level. `page.sections` stays a flat list.
2. A child's `x` / `y` are local to its panel's outer top-left; children may extend outside the panel (they are clipped).
3. `clipContent: boolean` on panel sections, default `true`; `false` lets children paint outside.
4. Paint and z-order: a panel's children paint inside it; z-order commands move a section among its siblings only.
5. Moving a panel moves its children; deleting or duplicating it deletes or duplicates them; hiding it hides them (`locked` is not inherited).
6. Adoption in the editor: when a move drag ends or an image is dropped, a section whose centre lies inside the topmost visible panel becomes its child; released outside every panel it becomes top-level. **Alt** at release keeps the current parent.
7. A child is never lost from view: while it is dragged or resized its panel does not clip; when an editor gesture leaves it outside the panel box it is pulled back so at least `min(16, size)` px per axis remain inside. Programmatic calls are not clamped.
8. Runaround acts only between sections with the same `parentId`.

## 3. Acceptance criteria

- [x] `PanelSection` includes `clipContent: boolean` (default `true` on create and parse).
- [x] A child that overflows its panel is not visible outside the panel box in the editor and in PNG export; with `clipContent: false` it is visible.
- [x] `setSectionParent` preserves the absolute position; invalid parents are refused.
- [x] Moving a panel moves its children; deleting it deletes them; duplicating it duplicates them.
- [x] Dropping a section on a panel adopts it; dragging it out releases it; Alt keeps the parent.
- [x] A child being dragged or resized is fully visible outside its panel during the gesture and clipped again when it ends.
- [x] No editor gesture can leave a child entirely outside its panel box.
- [x] Runaround only between siblings; z-order commands reorder among siblings only.
- [x] Documented in the package README.

## 4. API / surface

- Model: `parentId` on every section, `clipContent` on `PanelSection`; parse / serialize round-trip (schema v3; v1 / v2 documents migrate with every section top-level).
- Helpers: `setSectionParent`, `absoluteRect`.
- Op: `setPanelClipContent { pageId, sectionId, clipContent }`, and `setPanelClipContent(page, sectionId, clipContent)`.
- `listPageLayers` reports `parentId` for each layer.

## 5. Tests

`tests/containment.test.ts`, `tests/containment-lifecycle.test.ts`, `tests/containment-consumers.test.ts`, `tests/containment-adoption.test.ts`, `tests/panel-clip.test.ts`, `e2e/panel-clip.spec.ts`, `e2e/adoption.spec.ts`.

## 6. Dependencies / order

A1 → **A2** → A3.
