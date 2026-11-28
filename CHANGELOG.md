# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.7.1] - 2026-11-28

### Added

- Live demo on GitHub Pages: https://pieisalietoo.github.io/OpenPages/ (deployed on each version tag).

## [0.7.0] - 2026-11-25

Documents are now saved as **schema v3**. `parseDocument` migrates v1 / v2 documents on load without moving anything on the page; save them to keep them at v3 (v2 readers cannot open v3). See the package README, "Document schema (v3)".

### Breaking

- `addSection` returns `Section | null`: adding a panel while a panel is focused is refused (`null`), because panels do not nest.

### Added

- Section types: balloon, pull-quote, byline, rule and folio. Balloon, pull-quote, byline and folio are full text sections; balloons have shapes (ellipse, rounded, cloud) and speech / thought tails with a drag handle; `{{page}}` / `{{pages}}` builtins (folio default `{{page}}`).
- Comic layout presets (2x2, 2x3, 3x3, widescreen, splash + inset): `listLayoutPresets`, `applyLayoutPreset`.
- Containment: sections nest inside comic panels (`parentId`, local coordinates); panels clip their children (`clipContent`, `setPanelClipContent`); dropping or releasing a section inside a panel adopts it (Alt keeps the current parent); delete / duplicate of a panel include its children.
- Panel flow: a row / column tree per page (`panelFlow`) with `mergePanels`, `splitPanel`, `addPanelInFlow`, `removePanelFromFlow`, `detachPanelFromFlow`, `attachPanelToFlow`, `reflowPagePanels`; layout presets build the tree.
- Panel focus: `enterPanelFocus(id)` / `exitPanelFocus()` zoom on one panel to edit its content; `panel-focus-enter` / `panel-focus-exit` events.
- Image assets: `doc.assets` stores each image once (`assetId`); editor prop `assetAdapter` uploads dropped and chosen images (default: data URL); `insertImageFromSrc`; orphan assets are pruned.
- Image content pan / zoom inside its frame (`contentOffsetX`, `contentOffsetY`, `contentScale`; in the editor Alt + arrows pan, Alt + `+` / `-` zoom).
- Image settings popover: set the source by URL or file upload.
- Document ops: `DocumentOp`, `applyOp` / `applyOps`, `createOpsSession`.
- Shared undo history: `history` prop, exposed `undo` / `redo` / `canUndo` / `canRedo` / `applyOps`, `historyChange` event; typing is grouped per edit session.
- Layer navigator: `listPageLayers` and layer ops (`layerBringForward`, `layerBringToFront`, `layerSendBackward`, `layerSendToBack`, `layerSetHidden`, `layerSetLocked`).
- Editor UI: layout preset picker (page menu and page setup), panel tools in the selection toolbar, layers popover (tree, order, visibility, lock), group selection and multi-section drag.
- `readonly` prop on `OpenPagesRenderer`.
- `error` event, with a dismissible message in the editor chrome, for invalid host `json`, history restore and export failures.
- Editor prop `exportCacheBust`.

### Changed

- Print uses the browser print of all pages (vector text, page size respected, chrome hidden) instead of a PNG in an iframe.
- PDF export has one page per document page.
- PNG / PDF export embeds catalog custom fonts, including remote font files.
- Keyboard shortcuts act only on events from inside the editor, never from inputs or other editors.
- A new image section starts empty with a placeholder (no remote sample URL).
- Undo keeps the selection (ids that still exist).
- `update:json` is emitted only on committed changes and only when `json` is bound; drag frames are not serialized.
- Text layout caches measurements and relayouts only the sections a change affects.

### Fixed

- Text paint no longer drifts from the laid-out line after newlines in inline runs or mid-word soft breaks.
- PDF pages keep their size on small-screen viewers.
- Delete while editing text no longer deletes the section.
- Duplicating a section keeps every type-specific field (image transform, panel clipping).
- Font inlining for export retries fonts whose fetch failed.
- Cross-origin image failures during export are reported instead of producing a blank capture.

## [0.6.0] - 2026-10-11

### Added

- Runaround selection menu with enable toggle and per-side margins (left / right / above / below; negatives allowed) so wrap exclusions inflate from the section box.
- `serializeLayoutSource` and layout JSON export that keep `{{tokens}}` while clearing bound `data`, `assets`, and embedded `data:` image payloads.

### Changed

- Runaround toolbar control opens a popover instead of toggling immediately; the button stays pressed while runaround is on.

### Fixed

- Selection and text chrome (and their menus) can render outside page bounds while editing; export still clips the page.
- Toolbar and page-add menus close on outside click / focus loss, and when Escape is pressed.
- Escape clears the selection (hides the selection toolbar) after menus are closed.
- Delete key removes the selected section(s).
- Text layout no longer orphans the first letter of a word into a narrow runaround gutter when a wider segment remains (fit-to-frame titles).
- Fit-to-frame scales absolute inline `font-size` with the frame and treats mid-word soft-breaks as too-large, so pasted rich text no longer wraps mid-glyph or glues leftovers onto the next heading.
- Fit-to-frame waits until catalog custom font faces are loaded (`data-op-fonts-ready`) so wide faces are not measured with fallback metrics.

## [0.5.0] - 2026-10-07

### Added

- Text section **HTML mode** (`htmlMode`): render content as sanitized panel HTML (no line-box engine); source-only editing with a chrome toggle.
- Host `shadowStyles` prop on editor/renderer to inject extra CSS into the OpenPages Shadow DOM after package chrome.
- **Import layout JSON** toolbar tool (`layout.importJson`): name + `.json` file, with overwrite confirm and `beforeLayoutSave` hook support.
- Root `pnpm dev` runs the library watch build (`vite build --watch` → `dist/`) for linked host apps.

### Changed

- README: document that `link:` / published installs resolve `dist/`, so linked hosts need OpenPages `pnpm dev` (or a Vite alias to `src/`).

## [0.4.0] - 2026-10-05

### Added

- Host document toolbar tools via `extraDocumentTools` (id, label, icon, optional action); auto-inserted before the last `grow` unless a custom `documentToolbar` order is provided.
- Host toolbar icon map via `toolbarIcons` so custom icon keys are not limited to built-ins.
- Public `addSection` / `addSectionToPage` API to insert typed sections with optional content and geometry.
- Shadow DOM isolation for editor chrome so host form CSS cannot restyle OpenPages controls (styles injected into the shadow tree).

### Changed

- Split horizontal fill into **justify** (word spacing) and **stretch** (per-line `scaleX`), with matching columns-panel icons.
- Replace `lucide-vue-next` with peer dependency `@lucide/vue` (^1.52). Hosts must install `@lucide/vue` alongside Vue.

### Fixed

- Restore chrome styles inside Shadow DOM after dropping the host stylesheet import.
- Reset undo history when switching named layouts so Ctrl+Z undoes edits, not the layout change.
- Raise the section being text-edited above sibling runarounds so source mode stays readable.
- Flip tool and page-add menus to the left when their trigger sits near the right edge.
- Opaque white background for the inline HTML source editor.
- Runaround toolbar icon rendering.

## [0.3.0] - 2026-10-01

### Added

- Multi-page documents: navigate, add blank or copy pages, reorder, delete, and export PNG per page.
- Resize handles on all corners and edges, with alignment guides and edge snap while resizing.
- Runaround toggle on the selection toolbar so any section can act as an exclusion for neighboring text.
- Text horizontal and vertical alignment in the columns panel (left / center / right / stretch, top / middle / bottom).
- Export layout JSON from the layouts list menu (download current document).

### Fixed

- Stretch horizontal alignment now justifies each laid-out line across the full column width (`text-align-last` + override of `white-space: pre`).

## [0.2.1] - 2026-09-30

### Fixed

- npm publish GitHub Action: use `packageManager` from root `package.json` instead of a conflicting pnpm version pin in `publish.yml`.

## [0.2.0] - 2026-09-29

### Added

- Configurable document/selection toolbar order (`documentToolbar` / `selectionToolbar`) with `sep` and `grow`.
- Layout save prefills the active unlocked name; warns before overwriting a different existing layout.

### Changed

- Font catalog manage UI and layout delete/overwrite hooks (`beforeLayoutSave` / `beforeFontAdd`).

## [0.1.0] - 2026-09-27

### Added

- First public package release of `@openpages/vue` (Vue 3 layout editor/renderer).
- Multi-column text flow, runaround exclusions, inline rich marks, and WYSIWYG line-box editing.
- Host chrome: fonts catalog, i18n (`en` / `it`), layout library, export hooks (print / PNG / PDF).
- Published `dist` build: ESM bundle, compiled CSS, and TypeScript declarations.

[0.7.1]: https://github.com/pieisalietoo/OpenPages/releases/tag/v0.7.1
[0.7.0]: https://github.com/pieisalietoo/OpenPages/releases/tag/v0.7.0
[0.6.0]: https://github.com/pieisalietoo/OpenPages/releases/tag/v0.6.0
[0.5.0]: https://github.com/pieisalietoo/OpenPages/releases/tag/v0.5.0
[0.4.0]: https://github.com/pieisalietoo/OpenPages/releases/tag/v0.4.0
[0.3.0]: https://github.com/pieisalietoo/OpenPages/releases/tag/v0.3.0
[0.2.1]: https://github.com/pieisalietoo/OpenPages/releases/tag/v0.2.1
[0.2.0]: https://github.com/pieisalietoo/OpenPages/releases/tag/v0.2.0
[0.1.0]: https://github.com/pieisalietoo/OpenPages/releases/tag/v0.1.0
