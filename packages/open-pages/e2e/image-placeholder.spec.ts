import { expect, test } from '@playwright/test'
import { createDocument } from '../src/model/document'
import type { Section } from '../src/model/section'
import { openFixture } from './fixture'

test('an image without source shows a visible placeholder filling its box', async ({ page }) => {
  const doc = createDocument({ title: 'Placeholder' })
  doc.pages[0].sections.push({
    id: 'img',
    type: 'image',
    x: 60,
    y: 60,
    width: 200,
    height: 140,
    src: '',
    alt: '',
    fit: 'cover',
  } as Section)
  await openFixture(page, doc)

  const box = await page.locator('[data-op-section="img"]').boundingBox()
  const placeholder = page.locator('[data-op-section="img"] [data-op-image-placeholder]')
  const inner = await placeholder.boundingBox()
  expect(box && inner).toBeTruthy()
  if (!box || !inner) return
  expect(Math.abs(inner.width - box.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(inner.height - box.height)).toBeLessThanOrEqual(1)
  const background = await placeholder.evaluate((el) => getComputedStyle(el).backgroundImage)
  expect(background).not.toBe('none')
})
