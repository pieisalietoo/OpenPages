import { expect, test } from '@playwright/test'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import type { Section } from '../src/model/section'
import { openFixture } from './fixture'

test('fixture mounts the editor with the injected document', async ({ page }) => {
  const doc: OpenPagesDocument = createDocument({ title: 'Smoke' })
  doc.pages[0].sections.push({
    id: 'smoke-text',
    type: 'text',
    x: 40,
    y: 40,
    width: 300,
    height: 80,
    content: 'Hello e2e',
  } as Section)

  await openFixture(page, doc)

  await expect(page.locator('[data-op-section="smoke-text"]')).toContainText('Hello e2e')
  const title = await page.evaluate(
    () => (window as unknown as { __opDocument: OpenPagesDocument }).__opDocument.meta.title,
  )
  expect(title).toBe('Smoke')
})
