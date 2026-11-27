import { expect, type Page, test } from '@playwright/test'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { addPanelSection, addTextSection } from '../src/model/section'
import { openFixture } from './fixture'

// Panel page box 100..300 × 100..250; child at page 150..190 × 150..170.
function panelWithChild(): OpenPagesDocument {
  const doc = createDocument({ title: 'Adopt' })
  const page = doc.pages[0]
  const panel = addPanelSection(page, {
    x: 100,
    y: 100,
    width: 200,
    height: 150,
    borderStyle: 'ink',
  })
  panel.id = 'panel'
  const child = addTextSection(page, {
    x: 50,
    y: 50,
    width: 40,
    height: 20,
    content: 'x',
    parentId: panel.id,
  })
  child.id = 'child'
  child.backgroundColor = '#ff0000'
  return doc
}

/** Viewport point of a page point. */
async function clientPoint(page: Page, x: number, y: number) {
  const box = await page.locator('[data-op-page]').boundingBox()
  if (!box) throw new Error('no page box')
  const doc = await page.evaluate(
    () => (window as unknown as { __opDocument: OpenPagesDocument }).__opDocument,
  )
  const scale = box.width / doc.pages[0].width
  return { x: box.x + x * scale, y: box.y + y * scale }
}

test('a child dragged outside its panel stays visible during the drag', async ({ page }) => {
  await openFixture(page, panelWithChild())
  const start = await clientPoint(page, 170, 160)
  const end = await clientPoint(page, 370, 160) // child box at page 350..390, outside the panel
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 4 })
  const visible = await page.locator('[data-op-section="child"]').evaluate((el, pt) => {
    const hit = (el.getRootNode() as ShadowRoot).elementFromPoint(pt.x, pt.y)
    return hit !== null && el.contains(hit)
  }, end)
  await page.mouse.up()
  expect(visible).toBe(true)
})

test('an image dropped on a panel becomes its child', async ({ page }) => {
  await openFixture(page, panelWithChild())
  const point = await clientPoint(page, 250, 200)
  const dataTransfer = await page.evaluateHandle(() => {
    const dt = new DataTransfer()
    const png = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
      ),
      (c) => c.charCodeAt(0),
    )
    dt.items.add(new File([png], 'dot.png', { type: 'image/png' }))
    return dt
  })
  await page
    .locator('[data-op-panel-focus-canvas]')
    .dispatchEvent('drop', { dataTransfer, clientX: point.x, clientY: point.y })
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __opDocument: OpenPagesDocument }).__opDocument.pages[0].sections
          .filter((s) => s.type === 'image')
          .map((s) => s.parentId),
      ),
    )
    .toEqual(['panel'])
})
