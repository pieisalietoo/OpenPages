import { expect, type Page, test } from '@playwright/test'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import type { Section } from '../src/model/section'
import { openFixture, sectionIds } from './fixture'

function twoTextDoc(): OpenPagesDocument {
  const doc = createDocument({ title: 'Keys' })
  const text = (id: string, y: number, content: string) =>
    ({ id, type: 'text', x: 40, y, width: 300, height: 60, content }) as Section
  doc.pages[0].sections.push(text('a', 40, 'Hello'), text('b', 160, 'World'))
  return doc
}

const section = (page: Page, id: string, editor = 0) =>
  page.locator(`[data-op-fixture-editor="${editor}"] [data-op-section="${id}"]`)

test('Delete on a selected section deletes it and Ctrl+Z restores it', async ({ page }) => {
  await openFixture(page, twoTextDoc())
  await section(page, 'a').click()
  // Focus moves into the canvas without a visible focus ring.
  const renderer = page.locator('[data-op-renderer]')
  await expect(renderer).toBeFocused()
  expect(await renderer.evaluate((el) => el.matches(':focus-visible'))).toBe(false)
  await page.keyboard.press('Delete')
  expect(await sectionIds(page)).toEqual(['b'])
  await page.keyboard.press('Control+z')
  expect(await sectionIds(page)).toEqual(['a', 'b'])
})

test('Delete while editing text edits the text, not the section', async ({ page }) => {
  await openFixture(page, twoTextDoc())
  await section(page, 'a').click()
  await section(page, 'a').dblclick()
  await page.keyboard.press('Home')
  await page.keyboard.press('Delete')
  expect(await sectionIds(page)).toEqual(['a', 'b'])
  const content = await page.evaluate(
    () =>
      (window as unknown as { __opDocument: OpenPagesDocument }).__opDocument.pages[0].sections[0],
  )
  expect(JSON.stringify(content)).toContain('ello')
  expect(JSON.stringify(content)).not.toContain('Hello')
})

test('Ctrl+Z typed in a toolbar input does not undo the document', async ({ page }) => {
  await openFixture(page, twoTextDoc())
  await section(page, 'a').click()
  await page.keyboard.press('Delete')
  expect(await sectionIds(page)).toEqual(['b'])
  await page.locator('[data-op-page-current]').click()
  await expect(page.locator('[data-op-page-jump]')).toBeFocused()
  await page.keyboard.press('Control+z')
  expect(await sectionIds(page)).toEqual(['b'])
})

test('shortcuts act only on the editor that has focus', async ({ page }) => {
  await openFixture(page, twoTextDoc(), { editors: 2 })
  await section(page, 'a', 0).click()
  await section(page, 'a', 1).click()
  await page.keyboard.press('Delete')
  expect(await sectionIds(page, 1)).toEqual(['b'])
  expect(await sectionIds(page, 0)).toEqual(['a', 'b'])
})
