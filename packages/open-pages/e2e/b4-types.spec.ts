import { expect, type Page, test } from '@playwright/test'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { addPanelSection, addSectionToPage, type BalloonShape } from '../src/model/section'
import { exportedPixel, exportedPixels, openFixture } from './fixture'

const SHAPES: BalloonShape[] = ['ellipse', 'rounded', 'cloud']
const RED = '#ff0000'

/** One balloon per shape at the default size, plus the other three types. */
function gallery(): OpenPagesDocument {
  const doc = createDocument({ title: 'B4' })
  const page = doc.pages[0]
  SHAPES.forEach((shape, i) => {
    const b = addSectionToPage(page, 'balloon', {
      x: 60 + i * 220,
      y: 60,
      content: 'Hello there! How are you doing today?',
    })
    if (b.type !== 'balloon') throw new Error('balloon')
    b.id = `balloon-${shape}`
    b.balloonShape = shape
    b.balloonStyle = shape === 'cloud' ? 'thought' : 'speech'
  })
  for (const [i, type] of (['pull-quote', 'byline', 'folio'] as const).entries()) {
    const s = addSectionToPage(page, type, { x: 60, y: 260 + i * 110 })
    s.id = type
  }
  return doc
}

/** Page-px rectangle of a section, grown by `pad`, as a screenshot clip in client px. */
async function clipOf(page: Page, id: string, pad: number) {
  const box = await page.locator(`[data-op-section="${id}"]`).boundingBox()
  if (!box) throw new Error(`no box for ${id}`)
  return {
    x: box.x - pad,
    y: box.y - pad,
    width: box.width + 2 * pad,
    height: box.height + 2 * pad,
  }
}

test.describe('R7.4 B4 section types', () => {
  test('balloon text stays inside the outline for each shape', async ({ page }) => {
    await openFixture(page, gallery())
    for (const shape of SHAPES) {
      const outside = await page.locator(`[data-op-section="balloon-${shape}"]`).evaluate((el) => {
        const body = el.querySelector('[data-op-balloon-body]') as SVGPathElement
        const svg = body.ownerSVGElement as SVGSVGElement
        const toSvg = (svg.getScreenCTM() as DOMMatrix).inverse()
        const walker = document.createTreeWalker(
          el.querySelector('[data-op-lines]') as Element,
          NodeFilter.SHOW_TEXT,
        )
        const misses: string[] = []
        const range = document.createRange()
        let count = 0
        for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text) {
          for (let i = 0; i < node.data.length; i++) {
            if (!node.data[i].trim()) continue
            range.setStart(node, i)
            range.setEnd(node, i + 1)
            const r = range.getBoundingClientRect()
            count++
            for (const [x, y] of [
              [r.left, r.top],
              [r.right, r.top],
              [r.left, r.bottom],
              [r.right, r.bottom],
            ]) {
              const p = new DOMPoint(x, y).matrixTransform(toSvg)
              if (!body.isPointInFill(p))
                misses.push(`${node.data[i]}@${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            }
          }
        }
        return { count, misses }
      })
      expect(outside.count).toBeGreaterThan(20)
      expect([shape, outside.misses]).toEqual([shape, []])
    }
  })

  test('screenshot per type and per balloon shape', async ({ page }) => {
    await openFixture(page, gallery())
    await page.evaluate(() => document.fonts.ready)
    for (const shape of SHAPES) {
      await expect(page).toHaveScreenshot(`balloon-${shape}.png`, {
        clip: await clipOf(page, `balloon-${shape}`, 40),
      })
    }
    for (const type of ['pull-quote', 'byline', 'folio']) {
      await expect(page).toHaveScreenshot(`${type}.png`, { clip: await clipOf(page, type, 8) })
    }
  })

  test('PNG export contains body, tail and text', async ({ page }) => {
    const doc = createDocument({ title: 'Export' })
    const b = addSectionToPage(doc.pages[0], 'balloon', {
      x: 100,
      y: 100,
      content: 'W',
      tailX: 80,
      tailY: 130,
    })
    if (b.type !== 'balloon') throw new Error('balloon')
    b.backgroundColor = RED
    b.color = '#0000ff'
    b.fontSize = 40
    await openFixture(page, doc)
    const row = Array.from({ length: 40 }, (_, i) => ({ x: 160 + i, y: 140 }))
    const [body, tail, ...text] = await exportedPixels(page, [
      { x: 125, y: 140 },
      { x: 180, y: 205 },
      ...row,
    ])
    expect(body).toEqual([255, 0, 0]) // fill
    expect(tail).toEqual([255, 0, 0]) // tail, outside the section box
    expect(text.some(([r, , b]) => b > 150 && r < 100)).toBe(true) // the blue glyph
  })

  test('a balloon in a clipping panel is clipped, tail included', async ({ page }) => {
    const doc = createDocument({ title: 'Clip' })
    const p = doc.pages[0]
    const panel = addPanelSection(p, {
      x: 100,
      y: 100,
      width: 200,
      height: 100,
      borderStyle: 'ink',
    })
    const b = addSectionToPage(p, 'balloon', {
      x: 20,
      y: 10,
      width: 160,
      height: 60,
      content: '',
      tailX: 80,
      tailY: 130,
    })
    b.parentId = panel.id
    b.backgroundColor = RED
    await openFixture(page, doc)
    // Tail inside the panel (y < 200) is drawn; past the panel bottom it is clipped.
    expect(await exportedPixel(page, { x: 200, y: 190 })).toEqual([255, 0, 0])
    expect(await exportedPixel(page, { x: 200, y: 222 })).not.toEqual([255, 0, 0])
  })
})
