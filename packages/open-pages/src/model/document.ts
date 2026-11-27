import { assetForSrc } from './assets'
import { normalizeParents } from './containment'
import {
  createDefaultPageGeometry,
  DEFAULT_MARGINS,
  type Guide,
  type PageMargins,
  type PageOrientation,
  type PagePresetId,
} from './page'
import { inferFlowFromGeometry, normalizeFlow, type PanelFlow, parsePanelFlow } from './panel-flow'
import { isTextLike, parseSection, type Section } from './section'

export const CURRENT_SCHEMA_VERSION = 3 as const

/** Supported on-disk versions; parse accepts these and migrates up to current. */
export type SchemaVersion = 1 | 2 | typeof CURRENT_SCHEMA_VERSION

export interface DocumentMeta {
  title: string
  createdAt: string
  updatedAt: string
}

export interface Page {
  id: string
  name: string
  width: number
  height: number
  margins: PageMargins
  guides: Guide[]
  orientation: PageOrientation
  preset: PagePresetId
  sections: Section[]
  /** Panel layout structure (Spec R4); absent = every panel floats. */
  panelFlow?: PanelFlow
}

export interface Asset {
  id: string
  kind: string
  src: string
}

export interface OpenPagesDocument {
  schemaVersion: SchemaVersion
  meta: DocumentMeta
  pages: Page[]
  assets: Asset[]
  /** Host-bindable string variables referenced as {{key}} in section fields. */
  data: Record<string, string>
}

export interface CreateDocumentOptions {
  title: string
}

function nowIso(): string {
  return new Date().toISOString()
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`
}

export function createDocument(options: CreateDocumentOptions): OpenPagesDocument {
  const stamp = nowIso()
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    meta: {
      title: options.title,
      createdAt: stamp,
      updatedAt: stamp,
    },
    pages: [
      {
        id: newId('page'),
        name: 'Page 1',
        ...createDefaultPageGeometry('a4'),
        sections: [],
      },
    ],
    assets: [],
    data: {},
  }
}

export function serializeDocument(doc: OpenPagesDocument): string {
  return JSON.stringify(doc)
}

/**
 * Layout template JSON for export: keeps {{tokens}} and geometry, clears bound
 * `data` / `assets`, and strips embedded `data:` image payloads. Does not mutate `doc`.
 */
export function serializeLayoutSource(doc: OpenPagesDocument): string {
  const clone = parseDocument(serializeDocument(doc))
  clone.data = {}
  clone.assets = []
  for (const page of clone.pages) {
    for (const section of page.sections) {
      if (section.type === 'image') {
        section.assetId = null
        if (/^data:/i.test(section.src)) section.src = ''
      }
    }
  }
  return JSON.stringify(clone)
}

export function migrateDocument(doc: OpenPagesDocument): OpenPagesDocument {
  if (doc.schemaVersion >= CURRENT_SCHEMA_VERSION) return doc

  for (const page of doc.pages) {
    for (const section of page.sections) {
      // v1 → v2: former "stretch" was CSS justify; rename so stretch can mean glyph scaleX.
      if (doc.schemaVersion < 2 && isTextLike(section) && section.textAlign === 'stretch') {
        section.textAlign = 'justify'
      }
      // v2 → v3: containment did not exist; every section is top-level.
      section.parentId = null
      // v2 → v3: embedded image payloads move to assets, stored once.
      if (section.type === 'image') {
        section.assetId = /^data:/i.test(section.src) ? assetForSrc(doc, section.src).id : null
        if (section.assetId) section.src = ''
      }
    }
  }
  doc.schemaVersion = CURRENT_SCHEMA_VERSION
  return doc
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireString(record: Record<string, unknown>, key: string, path: string): string {
  const value = record[key]
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${path}.${key} must be a non-empty string`)
  }
  return value
}

function requireNumber(record: Record<string, unknown>, key: string, path: string): number {
  const value = record[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${path}.${key} must be a finite number`)
  }
  return value
}

function parsePage(value: unknown, index: number, schemaVersion: SchemaVersion): Page {
  const path = `pages[${index}]`
  if (!isRecord(value)) {
    throw new Error(`${path} must be an object`)
  }
  if (typeof value.id !== 'string' || value.id.length === 0) {
    throw new Error(`${path}.id must be a non-empty string`)
  }
  const page: Page = {
    id: value.id,
    name: requireString(value, 'name', path),
    width: requireNumber(value, 'width', path),
    height: requireNumber(value, 'height', path),
    margins: parseMargins(value.margins, path),
    guides: parseGuides(value.guides, path),
    orientation: parseOrientation(value.orientation),
    preset: parsePreset(value.preset),
    sections: Array.isArray(value.sections) ? value.sections.map(parseSection) : [],
  }
  normalizeParents(page)
  const flow = parsePanelFlow(value.panelFlow)
  if (flow) {
    page.panelFlow = flow
    normalizeFlow(page)
  } else if (
    schemaVersion < 3 &&
    typeof value.panelFlowGutter === 'number' &&
    Number.isFinite(value.panelFlowGutter)
  ) {
    // v2 → v3: the reflow gutter becomes a flow inferred from geometry (nothing moves).
    inferFlowFromGeometry(page, Math.max(0, value.panelFlowGutter))
  }
  return page
}

function parseMargins(value: unknown, path: string): PageMargins {
  if (!isRecord(value)) {
    return { ...DEFAULT_MARGINS }
  }
  return {
    top: requireNumber(value, 'top', `${path}.margins`),
    right: requireNumber(value, 'right', `${path}.margins`),
    bottom: requireNumber(value, 'bottom', `${path}.margins`),
    left: requireNumber(value, 'left', `${path}.margins`),
  }
}

function parseGuides(value: unknown, path: string): Guide[] {
  if (value === undefined) {
    return []
  }
  if (!Array.isArray(value)) {
    throw new Error(`${path}.guides must be an array`)
  }
  return value.map((guide, index) => {
    if (!isRecord(guide)) {
      throw new Error(`${path}.guides[${index}] must be an object`)
    }
    const orientation = guide.orientation
    if (orientation !== 'horizontal' && orientation !== 'vertical') {
      throw new Error(`${path}.guides[${index}].orientation must be horizontal or vertical`)
    }
    return {
      id: requireString(guide, 'id', `${path}.guides[${index}]`),
      orientation,
      offset: requireNumber(guide, 'offset', `${path}.guides[${index}]`),
    }
  })
}

function parseOrientation(value: unknown): PageOrientation {
  return value === 'landscape' ? 'landscape' : 'portrait'
}

function parsePreset(value: unknown): PagePresetId {
  if (value === 'letter' || value === 'tabloid' || value === 'custom' || value === 'a4') {
    return value
  }
  return 'custom'
}

function parseAsset(value: unknown, index: number): Asset {
  const path = `assets[${index}]`
  if (!isRecord(value)) {
    throw new Error(`${path} must be an object`)
  }
  return {
    id: requireString(value, 'id', path),
    kind: requireString(value, 'kind', path),
    src: requireString(value, 'src', path),
  }
}

export function parseDocument(json: string): OpenPagesDocument {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    throw new Error('Invalid JSON')
  }

  if (!isRecord(raw)) {
    throw new Error('Document must be an object')
  }

  if (!('schemaVersion' in raw)) {
    throw new Error('schemaVersion is required')
  }

  if (raw.schemaVersion !== 1 && raw.schemaVersion !== 2 && raw.schemaVersion !== 3) {
    throw new Error(`Unsupported schemaVersion: ${String(raw.schemaVersion)}`)
  }

  if (!isRecord(raw.meta)) {
    throw new Error('meta must be an object')
  }

  if (!Array.isArray(raw.pages)) {
    throw new Error('pages must be an array')
  }

  if (!Array.isArray(raw.assets)) {
    throw new Error('assets must be an array')
  }

  const doc: OpenPagesDocument = {
    schemaVersion: raw.schemaVersion as SchemaVersion,
    meta: {
      title: requireString(raw.meta, 'title', 'meta'),
      createdAt: requireString(raw.meta, 'createdAt', 'meta'),
      updatedAt: requireString(raw.meta, 'updatedAt', 'meta'),
    },
    pages: raw.pages.map((page, index) =>
      parsePage(page, index, raw.schemaVersion as SchemaVersion),
    ),
    assets: raw.assets.map(parseAsset),
    data: parseData(raw.data),
  }

  return migrateDocument(doc)
}

function parseData(value: unknown): Record<string, string> {
  if (!isRecord(value)) {
    return {}
  }
  const data: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') {
      data[key] = entry
    }
  }
  return data
}
