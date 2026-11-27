import type { Page } from '@playwright/test'
import type { OpenPagesDocument } from '../src/model/document'

/**
 * Opens `apps/demo/e2e.html` with `doc` mounted in `OpenPagesEditor` (`editors` copies, default 1).
 * The page parses the document (missing section fields get defaults) and exposes
 * `window.__opEditor` / `__opDocument` (first editor) and `__opEditors` / `__opDocuments`;
 * `window.__opSetJson(json)` feeds the first editor's `json` prop.
 * `window.__opExports` collects the first editor's `export` events.
 * Each editor root carries `data-op-fixture-editor="<index>"`.
 */
export async function openFixture(
  page: Page,
  doc: OpenPagesDocument,
  options: { editors?: number } = {},
): Promise<void> {
  await page.addInitScript(
    (fixture) => {
      ;(window as unknown as { __opFixture: unknown }).__opFixture = fixture
    },
    { json: JSON.stringify(doc), editors: options.editors ?? 1 },
  )
  await page.goto('/e2e.html')
  await page.waitForFunction(() => '__opEditor' in window || '__opFixtureError' in window)
  const error = await page.evaluate(
    () => (window as unknown as { __opFixtureError?: string }).__opFixtureError,
  )
  if (error) throw new Error(`fixture document rejected: ${error}`)
}

/** Section ids on the first page of editor `index`. */
export function sectionIds(page: Page, index = 0): Promise<string[]> {
  return page.evaluate(
    (i) =>
      (window as unknown as { __opDocuments: OpenPagesDocument[] }).__opDocuments[
        i
      ].pages[0].sections.map((s) => s.id),
    index,
  )
}

/** Exports the first editor's page as PNG and returns the RGB at each page point. */
export async function exportedPixels(
  page: Page,
  points: Array<{ x: number; y: number }>,
): Promise<number[][]> {
  await page.evaluate(() => {
    const w = window as unknown as {
      __opEditor: { activateTool(id: string): void }
      __opExports: unknown[]
    }
    w.__opExports.length = 0
    w.__opEditor.activateTool('export.png')
  })
  await page.waitForFunction(
    () => (window as unknown as { __opExports: unknown[] }).__opExports.length > 0,
  )
  return page.evaluate(async (pts) => {
    const w = window as unknown as {
      __opExports: { result: string }[]
      __opDocument: OpenPagesDocument
    }
    const img = new Image()
    img.src = w.__opExports[0].result
    await img.decode()
    const scale = img.width / w.__opDocument.pages[0].width
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no 2d context')
    ctx.drawImage(img, 0, 0)
    return pts.map((pt) =>
      Array.from(ctx.getImageData(pt.x * scale, pt.y * scale, 1, 1).data.slice(0, 3)),
    )
  }, points)
}

/** RGB of the exported PNG at a page point. */
export async function exportedPixel(
  page: Page,
  point: { x: number; y: number },
): Promise<number[]> {
  const [rgb] = await exportedPixels(page, [point])
  return rgb
}
