import type { Asset, OpenPagesDocument, Page } from './document'
import { addImageSection, type ImageFit, type ImageSection } from './section'

export type AssetAdapter = {
  putImage(input: { src: string; kind?: string; id?: string }): Asset
  get(id: string): Asset | null
  list(): Asset[]
}

export type InsertImageFromSrcInput = {
  src: string
  alt: string
  x: number
  y: number
  width: number
  height: number
  fit?: ImageFit
  kind?: string
  /** Containing panel; `x` / `y` are then local to it. */
  parentId?: string | null
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`
}

/** Host-facing adapter that stores image assets on the document. */
export function createDocumentAssetAdapter(doc: OpenPagesDocument): AssetAdapter {
  return {
    putImage(input) {
      const asset: Asset = {
        id: input.id ?? newId('asset'),
        kind: input.kind ?? 'image',
        src: input.src,
      }
      const existing = doc.assets.findIndex((a) => a.id === asset.id)
      if (existing >= 0) {
        doc.assets[existing] = asset
      } else {
        doc.assets.push(asset)
      }
      return asset
    },
    get(id) {
      return doc.assets.find((a) => a.id === id) ?? null
    },
    list() {
      return [...doc.assets]
    },
  }
}

/** The asset whose `src` is identical, or a new one: a payload is stored once. */
export function assetForSrc(doc: OpenPagesDocument, src: string, kind = 'image'): Asset {
  return (
    doc.assets.find((a) => a.src === src) ?? createDocumentAssetAdapter(doc).putImage({ src, kind })
  )
}

/** What an image section shows: its asset's `src` when `assetId` resolves, else `section.src`. */
export function imageSourceOf(doc: OpenPagesDocument, section: ImageSection): string {
  const asset = section.assetId ? doc.assets.find((a) => a.id === section.assetId) : undefined
  return asset?.src ?? section.src
}

/** Removes assets referenced by no image section; returns how many were removed. */
export function pruneOrphanAssets(doc: OpenPagesDocument): number {
  const used = new Set<string>()
  for (const page of doc.pages) {
    for (const s of page.sections) if (s.type === 'image' && s.assetId) used.add(s.assetId)
  }
  const kept = doc.assets.filter((a) => used.has(a.id))
  const removed = doc.assets.length - kept.length
  if (removed > 0) doc.assets.splice(0, doc.assets.length, ...kept)
  return removed
}

/**
 * Programmatic image insert for ComicsGenerator hosts: registers (or reuses) an asset
 * and adds an image section referencing it.
 */
export function insertImageFromSrc(
  doc: OpenPagesDocument,
  page: Page,
  input: InsertImageFromSrcInput,
): { asset: Asset; section: ImageSection } {
  const asset = assetForSrc(doc, input.src, input.kind)
  const section = addImageSection(page, {
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    src: '',
    alt: input.alt,
    fit: input.fit ?? 'cover',
    parentId: input.parentId,
  })
  section.assetId = asset.id
  return { asset, section }
}

/** Host upload hook (Spec R3): stores a dropped / picked file and returns the URL to reference. */
export type ImageUploadAdapter = {
  putImage(input: {
    file?: File
    src?: string
    alt?: string
  }): Promise<{ src: string; kind?: string }>
}

/** Built-in upload adapter: the file becomes a data URL kept in the document. */
export function createDataUrlUploadAdapter(): ImageUploadAdapter {
  return {
    async putImage({ file, src }) {
      return { src: file ? await readImageFileAsDataUrl(file) : (src ?? '') }
    },
  }
}

/** Points an image section at the asset for `src` (stored once). */
export function setImageAsset(
  doc: OpenPagesDocument,
  section: ImageSection,
  src: string,
  kind?: string,
): void {
  section.assetId = assetForSrc(doc, src, kind).id
  section.src = ''
}

/** Helper for drag-drop: File → data URL (browser / happy-dom). */
export function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('expected data URL string'))
    }
    reader.readAsDataURL(file)
  })
}
