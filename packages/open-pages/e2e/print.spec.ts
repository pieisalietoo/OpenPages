import { expect, test } from '@playwright/test'
import { createDocument } from '../src/model/document'
import { addBlankPage } from '../src/model/pages'
import { addTextSection } from '../src/model/section'
import { openFixture } from './fixture'

type PrintInfo = {
  sheets: Array<{ width: number; height: number; text: string; lines: number }>
  chromeVisible: number
  images: number
}

test('print: every page as DOM (vector text) at its size, chrome hidden, host not printed', async ({
  page,
}) => {
  const doc = createDocument({ title: 'Print' })
  addTextSection(doc.pages[0], { x: 40, y: 40, width: 300, height: 60, content: 'First page' })
  const second = addBlankPage(doc, 0)
  second.width = 600
  second.height = 400
  addTextSection(second, { x: 40, y: 40, width: 300, height: 60, content: 'Second page' })
  doc.pages[0].sections[0].id = 'first'
  await page.addInitScript(() => {
    const w = window as unknown as { __opPrintInfo?: PrintInfo; __opHostPrinted?: boolean }
    window.print = () => {
      w.__opHostPrinted = true
    }
    const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      get() {
        const frame = desc?.get?.call(this) as Window | null
        if (frame && this.hasAttribute('data-op-print-frame')) {
          frame.print = () => {
            const d = frame.document
            w.__opPrintInfo = {
              sheets: Array.from(d.querySelectorAll('.op-print-sheet')).map((sheet) => {
                const p = sheet.querySelector('.op-page') as HTMLElement
                const r = p.getBoundingClientRect()
                return {
                  width: Math.round(r.width),
                  height: Math.round(r.height),
                  text: p.textContent ?? '',
                  lines: p.querySelectorAll('[data-op-line]').length,
                }
              }),
              chromeVisible: Array.from(
                d.querySelectorAll('.op-margin-guide, .op-selection-chrome, .op-resize-handle'),
              ).filter((el) => frame.getComputedStyle(el).display !== 'none').length,
              images: d.querySelectorAll('img').length,
            }
          }
        }
        return frame
      },
    })
  })
  await openFixture(page, doc)
  // Selected section: its chrome must not reach the print.
  await page.locator('[data-op-section="first"]').click()
  await page.evaluate(() =>
    (
      window as unknown as { __opEditor: { activateTool(id: string): void } }
    ).__opEditor.activateTool('export.print'),
  )
  const info = await page.waitForFunction(
    () => (window as unknown as { __opPrintInfo?: PrintInfo }).__opPrintInfo,
  )
  const printed = (await info.jsonValue()) as PrintInfo
  expect(printed.sheets.map((s) => [s.width, s.height])).toEqual([
    [794, 1123],
    [600, 400],
  ])
  expect(printed.sheets.map((s) => s.text.includes('page'))).toEqual([true, true])
  expect(printed.sheets.every((s) => s.lines > 0)).toBe(true)
  expect(printed.images).toBe(0)
  expect(printed.chromeVisible).toBe(0)
  expect(
    await page.evaluate(() => (window as unknown as { __opHostPrinted?: boolean }).__opHostPrinted),
  ).toBeUndefined()
})
