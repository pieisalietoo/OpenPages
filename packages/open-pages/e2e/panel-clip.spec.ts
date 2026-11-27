import { expect, type Page, test } from '@playwright/test'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { addPanelSection, addTextSection } from '../src/model/section'
import { exportedPixel, openFixture } from './fixture'

const RED = '#ff0000'
// Panel spans x 100..300; the child spans x 250..400 (absolute), so x = 350 is outside the panel.
const INSIDE = { x: 275, y: 175 }
const OUTSIDE = { x: 350, y: 175 }

function overflowingChildDoc(clipContent: boolean): OpenPagesDocument {
  const doc = createDocument({ title: 'Clip' })
  const page = doc.pages[0]
  const panel = addPanelSection(page, {
    x: 100,
    y: 100,
    width: 200,
    height: 150,
    borderStyle: 'ink',
    clipContent,
  })
  const child = addTextSection(page, {
    x: 150,
    y: 50,
    width: 150,
    height: 50,
    content: 'x',
    parentId: panel.id,
  })
  child.id = 'child'
  child.backgroundColor = RED
  child.color = RED
  return doc
}

/** True when the page point (page px) hit-tests to the child section. */
async function hitsChild(page: Page, point: { x: number; y: number }): Promise<boolean> {
  const pageBox = await page.locator('[data-op-page]').boundingBox()
  if (!pageBox) throw new Error('no page box')
  const doc = await page.evaluate(
    () => (window as unknown as { __opDocument: OpenPagesDocument }).__opDocument,
  )
  const scale = pageBox.width / doc.pages[0].width
  const client = { x: pageBox.x + point.x * scale, y: pageBox.y + point.y * scale }
  return page.locator('[data-op-section="child"]').evaluate((el, pt) => {
    const hit = (el.getRootNode() as Document | ShadowRoot).elementFromPoint(pt.x, pt.y)
    return hit !== null && el.contains(hit)
  }, client)
}

test('a child overflowing its panel is clipped in the editor', async ({ page }) => {
  await openFixture(page, overflowingChildDoc(true))
  expect(await hitsChild(page, INSIDE)).toBe(true)
  expect(await hitsChild(page, OUTSIDE)).toBe(false)
})

test('with clipContent false the overflowing child stays visible', async ({ page }) => {
  await openFixture(page, overflowingChildDoc(false))
  expect(await hitsChild(page, OUTSIDE)).toBe(true)
})

test('PNG export clips the overflowing child', async ({ page }) => {
  await openFixture(page, overflowingChildDoc(true))
  expect(await exportedPixel(page, OUTSIDE)).not.toEqual([255, 0, 0])
})

test('PNG export keeps the child inside the panel', async ({ page }) => {
  await openFixture(page, overflowingChildDoc(true))
  expect(await exportedPixel(page, INSIDE)).toEqual([255, 0, 0])
})
