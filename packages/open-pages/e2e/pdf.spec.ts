import { expect, test } from '@playwright/test'
import { createDocument } from '../src/model/document'
import { addBlankPage } from '../src/model/pages'
import { addTextSection } from '../src/model/section'
import { openFixture } from './fixture'

test('PDF export: one page per document page, each at its size', async ({ page }) => {
  const doc = createDocument({ title: 'PDF' })
  addTextSection(doc.pages[0], { x: 40, y: 40, width: 300, height: 60, content: 'First' })
  const second = addBlankPage(doc, 0)
  second.width = 600
  second.height = 400
  await openFixture(page, doc)
  await page.evaluate(() =>
    (
      window as unknown as { __opEditor: { activateTool(id: string): void } }
    ).__opEditor.activateTool('export.pdf'),
  )
  const pdf = await page.waitForFunction(() => {
    const exports = (window as unknown as { __opExports: { format: string; result: string }[] })
      .__opExports
    const done = exports.find((e) => e.format === 'pdf')
    return done ? atob(done.result.split(',')[1] ?? '') : null
  })
  const text = (await pdf.jsonValue()) as string
  expect(text).toContain('/Count 2')
  expect(text.match(/\/MediaBox \[0 0 [\d.]+ [\d.]+\]/g)).toEqual([
    '/MediaBox [0 0 595.5 842.25]',
    '/MediaBox [0 0 450 300]',
  ])
})
