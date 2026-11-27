import { expect, type Page, test } from '@playwright/test'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { addPanelSection, addTextSection } from '../src/model/section'
import { openFixture } from './fixture'

function focusDoc(): OpenPagesDocument {
  const doc = createDocument({ title: 'Focus' })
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
    x: 20,
    y: 20,
    width: 160,
    height: 40,
    content: 'MMMMMMMMMM',
    parentId: panel.id,
  })
  child.id = 'child'
  child.fontFamily = 'monospace'
  return doc
}

type Win = { __opDocument: OpenPagesDocument; __opEditor: { enterPanelFocus(id: string): void } }

async function enterFocus(page: Page): Promise<number> {
  await page.evaluate(() => (window as unknown as Win).__opEditor.enterPanelFocus('panel'))
  const child = page.locator('[data-op-section="child"]')
  await expect.poll(async () => (await child.boundingBox())?.width ?? 0).toBeGreaterThan(200)
  const box = await child.boundingBox()
  if (!box) throw new Error('no child box')
  return box.width / 160
}

function childBox(page: Page) {
  return page.evaluate(() => {
    const s = (window as unknown as Win).__opDocument.pages[0].sections.find(
      (x) => x.id === 'child',
    )
    if (!s) throw new Error('no child')
    return { x: s.x, y: s.y }
  })
}

test('dragging a child by N screen px in focus moves it N / scale', async ({ page }) => {
  await openFixture(page, focusDoc())
  const scale = await enterFocus(page)
  const box = await page.locator('[data-op-section="child"]').boundingBox()
  if (!box) throw new Error('no box')
  const start = { x: box.x + 10, y: box.y + 10 }
  // Shift: no snapping, so the delta is the pointer delta only.
  await page.keyboard.down('Shift')
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 100, start.y + 100, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  const moved = await childBox(page)
  expect(moved.x - 20).toBeCloseTo(100 / scale, 0)
  expect(moved.y - 20).toBeCloseTo(100 / scale, 0)
})

test('clicking in text while focused draws the caret under the pointer', async ({ page }) => {
  await openFixture(page, focusDoc())
  await enterFocus(page)
  const child = page.locator('[data-op-section="child"]')
  await child.dblclick()
  const line = child.locator('[data-op-line]').first()
  const lineBox = await line.boundingBox()
  if (!lineBox) throw new Error('no line box')
  const click = { x: lineBox.x + lineBox.width * 0.43, y: lineBox.y + lineBox.height / 2 }
  await page.mouse.click(click.x, click.y)
  // Nearest character boundary to the click, in screen px.
  const boundary = await line.evaluate((el, x) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let text = walker.nextNode() as Text
    while (text && !text.data) text = walker.nextNode() as Text
    const range = document.createRange()
    let best = Number.POSITIVE_INFINITY
    for (let i = 0; i <= text.data.length; i++) {
      range.setStart(text, 0)
      range.setEnd(text, Math.max(1, i))
      const r = range.getBoundingClientRect()
      const bx = i === 0 ? r.left : r.right
      if (Math.abs(bx - x) < Math.abs(best - x)) best = bx
    }
    return best
  }, click.x)
  const caret = await child.locator('[data-op-text-caret]').boundingBox()
  if (!caret) throw new Error('no caret')
  expect(Math.abs(caret.x - boundary)).toBeLessThanOrEqual(2)
  expect(Math.abs(caret.y - lineBox.y)).toBeLessThanOrEqual(2)
})
