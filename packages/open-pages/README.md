# @openpages/vue

Embeddable Vue 3 layout engine for comics, newspapers, magazines, and similar print-inspired pages — sections with rich in-place format tooling, multi-column text flow, and avoidance zones for overlapping content.

**Stack:** Vue 3 · TypeScript · MIT

## Install

```bash
pnpm add @openpages/vue
# or: npm install @openpages/vue
# or: yarn add @openpages/vue
```

**Peer dependency:** `vue` `^3.5`  
**Node:** `>=22.14.0`

## Quick start

Styles are self-contained (Shadow DOM). Do **not** import `@openpages/vue/style.css` in the host.

Mount the editor:

```vue
<script setup lang="ts">
import { createDocument, OpenPagesEditor, type OpenPagesDocument } from '@openpages/vue'
import { ref } from 'vue'

const doc = ref<OpenPagesDocument>(createDocument({ title: 'Untitled' }))
</script>

<template>
  <OpenPagesEditor v-model="doc" />
</template>
```

Your host must compile Vue SFCs (`@vitejs/plugin-vue` or equivalent).

## Host-controlled chrome

`OpenPagesEditor` supports host-driven tooling without forking the package:

| Capability | How |
|------------|-----|
| Enable / disable tools | `toolEnabled` prop or `setToolEnabled(id, false)` |
| Activate a tool from outside | `activateTool(id, payload)` + `@tool-activate` |
| Named layouts | `createLayoutLibrary` / `layoutLibrary` |
| Fonts | `createFontCatalog` / `fontCatalog` or `fonts` prop; `loadOpenPagesFonts` for custom faces |
| Locale | `createI18n` / `i18n` prop (built-in `en` / `it`) |
| Export | print (every page, vector text) / PNG / PDF (one page per document page) via `@export`; inject `exportAdapters` to replace them; `exportCacheBust` |
| Image uploads | `assetAdapter` prop (`putImage` → `{ src }`) — see below |
| Undo | `history` prop, exposed `undo` / `redo` / `applyOps`, `@history-change` — see below |

Document tools sit on the top toolbar; selection tools float above the selected section(s).

## Read-only renderer

Show a page without any editing chrome (no selection, drag, resize, text editing, guides); the document is never mutated:

```vue
<OpenPagesRenderer :document="doc" :page-id="doc.pages[0].id" readonly />
```

## Undo history

The editor keeps one undo stack per document (`DocumentHistory`). Snapshots store image payloads once, and undo restores the same document object in place (`update:modelValue` emits the same reference; the selection keeps the ids that still exist).

- Share the stack with your own edits: create it once and pass it to both the editor and `createOpsSession`.
- On a mounted editor, use the exposed methods so host edits and UI edits land on one stack: `undo()`, `redo()`, `canUndo()`, `canRedo()`, `applyOps(ops)`.
- `@history-change` reports `{ canUndo, canRedo }`.
- Replacing the model object (a new document, a selected layout, imported JSON) starts a new history.
- Typing is one undo step per edit session (a pause of 1 s or more starts a new step).

```ts
import { createDocumentHistory, createOpsSession } from '@openpages/vue'

const history = createDocumentHistory(doc.value)
const session = createOpsSession(doc.value, { history })
// <OpenPagesEditor v-model="doc" :history="history" />
```

Hosts bound to the `json` prop receive `update:json` on committed changes only (not on every drag frame).

## Images and uploads (`assetAdapter`)

Image sections reference a document asset (`assetId`); the payload is stored once in `doc.assets`. A dropped or picked file goes through `assetAdapter.putImage({ file, alt })`, which returns the URL to keep:

```ts
const assetAdapter = {
  async putImage({ file }: { file?: File }) {
    const url = await uploadToMyStorage(file) // your storage
    return { src: url }
  },
}
// <OpenPagesEditor v-model="doc" :asset-adapter="assetAdapter" />
```

Without an adapter the file is kept as a data URL. A failed upload shows a message and emits `error` (`kind: 'image-upload'`). Images from another origin must allow CORS to be exported; otherwise the export shows a message and emits `error` (`kind: 'export'`) naming the image.

## Comic panels and the panel flow

Comic presets (`applyLayoutPreset(page, 'comic-2x2' | 'comic-2x3' | 'comic-3x3' | 'comic-widescreen' | 'comic-splash-inset')`) build `page.panelFlow`: a tree of rows and columns that lays the panels out inside the margins. Sections dropped on a panel become its children (local coordinates, clipped by default).

Edit the flow with document ops, through `editor.applyOps` (one undo step) or `createOpsSession`:

| Op | Effect |
|----|--------|
| `mergePanels` | merge adjacent sibling panels (`canMergePanels` tells in advance) |
| `splitPanel` | split into `parts`; `direction` `horizontal` (side by side) or `vertical` |
| `addPanelInFlow` / `removePanelFromFlow` | add before a reading index (default: last) / delete a panel |
| `detachPanelFromFlow` / `attachPanelToFlow` | float a panel / put it back |
| `reflowPage` | re-lay the flow (optional `gutter`) |

A panel moved or resized by hand leaves the flow. `editor.enterPanelFocus(id)` zooms on one panel to edit its content.

## Document schema (v3)

Documents are saved with `schemaVersion: 3`. Older documents are migrated by `parseDocument` when loaded; nothing moves on the page:

- v1 → v2: text alignment `stretch` becomes `justify` (`stretch` now means glyph scaling).
- v2 → v3: every section gets `parentId: null` (containment); embedded `data:` image payloads move to `doc.assets`, stored once; a page with a reflow gutter gets a `panelFlow` inferred from its panels; balloons, pull-quotes, bylines and folios get their typography defaults, and balloons a `balloonShape`.

Save the migrated document to keep it at v3; readers of v2 cannot open it.

## Exports

```ts
import {
  OpenPagesEditor,
  OpenPagesRenderer,
  OpenPagesToolbar,
  createDocument,
  createI18n,
  createFontCatalog,
  createLayoutLibrary,
  createExporter,
  createBrowserExportAdapters,
  // …section helpers, fonts, snap, tooling
} from '@openpages/vue'
```

Types ship with the package (`dist/index.d.ts`).

## Docs & demo

- Source and contribution guide: [OpenPages](https://github.com/pieisalietoo/OpenPages)
- Issues: [GitHub Issues](https://github.com/pieisalietoo/OpenPages/issues)

Clone the repo and run `pnpm demo` for an interactive playground.

## License

MIT
