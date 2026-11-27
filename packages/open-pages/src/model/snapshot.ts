import { type Asset, type OpenPagesDocument, parseDocument } from './document'

export type AssetPool = Map<string, Asset>

type SnapshotJson = Omit<OpenPagesDocument, 'assets'> & { assets: string[] }

/** JSON of the document with `assets` reduced to their ids; copies every asset into `pool`. */
export function createSnapshot(doc: OpenPagesDocument, pool: AssetPool): string {
  for (const asset of doc.assets) pool.set(asset.id, { ...asset })
  return JSON.stringify({ ...doc, assets: doc.assets.map((a) => a.id) })
}

/** Rebuilds assets from `pool`, validates through `parseDocument`, then hydrates `doc` in place. */
export function restoreSnapshot(doc: OpenPagesDocument, snapshot: string, pool: AssetPool): void {
  const raw = JSON.parse(snapshot) as SnapshotJson
  const ids = raw.assets.filter((id) => pool.has(id))
  const parsed = parseDocument(JSON.stringify({ ...raw, assets: [] }))
  const kept = new Set(ids)
  for (const page of parsed.pages) {
    for (const s of page.sections) {
      if (s.type === 'image' && s.assetId && !kept.has(s.assetId)) s.assetId = null
    }
  }
  doc.schemaVersion = parsed.schemaVersion
  doc.meta = { ...parsed.meta }
  doc.pages.length = 0
  doc.pages.push(...parsed.pages)
  doc.assets.length = 0
  for (const id of ids) doc.assets.push({ ...(pool.get(id) as Asset) })
  for (const key of Object.keys(doc.data)) delete doc.data[key]
  for (const [key, value] of Object.entries(parsed.data)) doc.data[key] = value
}
