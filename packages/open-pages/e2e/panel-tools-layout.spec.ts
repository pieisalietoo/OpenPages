import { expect, test } from '@playwright/test'
import { createDocument } from '../src/model/document'
import { applyLayoutPreset } from '../src/model/layout-presets'
import { openFixture } from './fixture'

test('panel tools share the selection bar row instead of adding one', async ({ page }) => {
  const doc = createDocument({ title: 'Panel tools' })
  applyLayoutPreset(doc.pages[0], 'comic-2x2')
  const panel = doc.pages[0].sections[2]
  panel.id = 'panel'
  await openFixture(page, doc)
  await page.evaluate(() => {
    const w = window as unknown as { __opEditor: { selection: { selectedSectionIds: string[] } } }
    w.__opEditor.selection.selectedSectionIds.push('panel')
  })
  const first = page.locator('[data-op-panel-tool="split-horizontal"]')
  const style = page.locator('[data-op-selection-chrome] [data-op-tool="section.style"]')
  await expect(first).toBeVisible()
  const a = await first.boundingBox()
  const b = await style.boundingBox()
  if (!a || !b) throw new Error('no boxes')
  expect(Math.abs(a.y - b.y)).toBeLessThan(2)
  expect(a.x).toBeLessThan(b.x)
})
