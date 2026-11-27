import { expect, test } from '@playwright/test'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { addPanelSection } from '../src/model/section'
import { openFixture } from './fixture'

type Win = { __opDocument: OpenPagesDocument; __opEditor: { enterPanelFocus(id: string): void } }

test('an image dropped at the focused panel corner becomes a child at local (0, 0)', async ({
  page,
}) => {
  const doc = createDocument({ title: 'Drop' })
  const panel = addPanelSection(doc.pages[0], {
    x: 100,
    y: 100,
    width: 200,
    height: 150,
    borderStyle: 'ink',
  })
  panel.id = 'panel'
  await openFixture(page, doc)
  await page.evaluate(() => (window as unknown as Win).__opEditor.enterPanelFocus('panel'))
  const panelEl = page.locator('[data-op-section="panel"]')
  await expect.poll(async () => (await panelEl.boundingBox())?.width ?? 0).toBeGreaterThan(400)
  const box = await panelEl.boundingBox()
  if (!box) throw new Error('no panel box')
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
    .dispatchEvent('drop', { dataTransfer, clientX: box.x, clientY: box.y })
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as Win).__opDocument.pages[0].sections
          .filter((s) => s.type === 'image')
          .map((s) => ({ parentId: s.parentId, x: Math.round(s.x), y: Math.round(s.y) })),
      ),
    )
    .toEqual([{ parentId: 'panel', x: 0, y: 0 }])
})
