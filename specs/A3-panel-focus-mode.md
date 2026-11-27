# Spec A3 — Panel zoom / focus mode (edit-in)

**Status:** implemented (0.7.0). Accepted 2026-10-21; the first version only scaled the canvas, 0.7.0 adds panel-local editing.  
**Repo:** OpenPages (`@openpages/vue`)  
**Depends on:** A2 (panel containment and clip); editor selection chrome  
**Unblocks:** ComicsGenerator panel craft (Phase 4); deep work on a single panel

## 1. Context / non-goals

Authors **zoom into one panel**, work **inside it** (place and move art, balloons, text), then **exit** to the page to touch other panels.

**Non-goals (v1):** dimming or hiding the rest of the page; multi-panel focus; a general canvas zoom tool.

## 2. Locked decisions

1. Entering focus frames the panel in the editor viewport (aspect kept). Pointer input is converted with the canvas scale, so drags, resizes, caret placement and drops land where the pointer is.
2. While focused the panel frame is **fixed**: it cannot be moved, resized, deleted, duplicated or detached. Only its content is edited.
3. Selectable while focused: the focused panel and its children. Nothing else reacts to the pointer.
4. Everything inserted while focused (toolbar add, `addSection`, image drop) becomes a **child** of the focused panel, in panel-local coordinates. Adding a panel is refused (`addSection` returns `null`): panels do not nest.
5. Children are not adopted or released by drag while focused.
6. **Esc** exits focus when nothing more specific consumes it. Order: open popover → text edit → active drag → selection → focus.
7. Focus ends automatically when the page changes or the focused panel no longer exists (delete, undo, document replaced). `panel-focus-exit` fires exactly once per exit.
8. Export size is never affected by the focus transform.

## 3. Acceptance criteria

- [x] API and UI to enter focus on a panel id and exit to page view.
- [x] At any focus scale, dragging a child by N screen pixels moves it by N / scale page units; resize likewise.
- [x] Clicking in text while focused puts the caret under the pointer.
- [x] Dropping an image at the panel's top-left corner creates a child at local (0, 0).
- [x] While focused: other panels and free sections cannot be selected; the focused panel cannot be moved, resized or deleted; its children can.
- [x] Sections added while focused have `parentId === focusPanelId`.
- [x] Esc exits focus only after popover / text edit / drag / selection are cleared.
- [x] Changing page, deleting the panel, undoing its creation or replacing the document exits focus; `panel-focus-exit` fires once.
- [x] `panel-focus-enter` / `panel-focus-exit` fire once per transition.
- [x] An edit made while focused is undone by one undo, and focus stays on.
- [x] PNG export while focused has the page's unscaled pixel size.

## 4. API / surface

```ts
// Editor (exposed)
enterPanelFocus(panelId: string): void
exitPanelFocus(): void
focusPanelId: Ref<string | null>
addSection(type, options?): Section | null   // null: panel refused while focused

// Events
'panel-focus-enter': { panelId: string }
'panel-focus-exit': { panelId: string }

// Model helpers
canSelectWhileFocused(page, focusPanelId, sectionId): boolean
canvasTransformForPanelFocus(...)
pagePointToPanelLocal(...)
```

The editor shows a focus command among the panel tools of the selection toolbar.

## 5. Tests

`tests/panel-focus.test.ts`, `tests/panel-focus-scale.test.ts`, `tests/panel-focus-lifecycle.test.ts`, `tests/panel-focus-history.test.ts`, `tests/use-panel-focus.test.ts`, `e2e/focus-pointer.spec.ts`, `e2e/focus-drop.spec.ts`.

## 6. Dependencies / order

Review after A2. ComicsGenerator B6 can show a "Focus panel" control from 0.7.0.
