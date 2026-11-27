import { expect, type Page, test } from '@playwright/test'
import { createDocument, type OpenPagesDocument } from '../src/model/document'
import { addRunaroundSection, addTextSection, type TextSection } from '../src/model/section'
import { openFixture } from './fixture'

/** Body copy from past regressions (mid-word wrap in 3 columns, newline / run drift). */
const REPORTS = [
  '<h3><strong>Rapid Peto FK 2 - 3 Cariatidi On The Road</strong></h3>',
  '<p>Mister Torluccio: «Raccogliamo i risultati di una entusiastica preparazione estiva volta a prendere almeno tre gol a partita.»</p>',
  "<p>Mister Sandrino e Marchino: «Ma che dire, il mercato di quest'anno si è incentrato completamente su l'unico attaccante che effettivamente segnerà nella stagione, <b>dal suo discepolo</b> e spiace per l'indipendente che Malen risulta già infortunato... Per il resto si è puntato sui <i>giovani di ottime prospettive</i> rinunciando ai caposaldi della nostra difesa.»</p>",
  '<h3><strong>I Zoticoni 2 - 1 IL BOT</strong></h3>',
  '<p>Mister Doc e Mister Ing: «Direi una partenza a razzo. Del resto la classe non è acqua.»</p>',
].join('')

const PLAIN =
  'The quick brown fox jumps over the lazy dog while pages flow from column to column, keeping every word whole and every line inside its box.'

type Case = { name: string; build(doc: OpenPagesDocument): void; customFont?: boolean }

function text(doc: OpenPagesDocument, over: Partial<TextSection> & { content: string }) {
  const s = addTextSection(doc.pages[0], {
    x: 40,
    y: 40,
    width: over.width ?? 420,
    height: over.height ?? 300,
    content: '',
  })
  // Raw content: the fixture page sanitizes it when it parses the document.
  Object.assign(s, over, { id: 'probe' })
}

const FONTS = [
  'Georgia, serif',
  'Arial, sans-serif',
  "'Trebuchet MS', sans-serif",
  "'Courier New', monospace",
  'Calibri, sans-serif',
]

const CASES: Case[] = [
  ...FONTS.map((fontFamily) => ({
    name: `builtin ${fontFamily}`,
    build: (doc: OpenPagesDocument) => text(doc, { content: PLAIN, fontFamily, fontSize: 17 }),
  })),
  {
    name: 'custom font face',
    customFont: true,
    build: (doc) => text(doc, { content: PLAIN, fontFamily: 'OpCustom, serif', fontSize: 18 }),
  },
  {
    name: 'fit fill',
    build: (doc) => text(doc, { content: PLAIN, textFit: 'fill', width: 260, height: 120 }),
  },
  {
    name: '3 columns, rich text (mid-word regression)',
    build: (doc) =>
      text(doc, {
        content: REPORTS,
        columnCount: 3,
        width: 700,
        height: 600,
        fontFamily: 'Calibri, sans-serif',
        lineHeight: 1,
      }),
  },
  {
    name: 'runaround zone',
    build: (doc) => {
      text(doc, { content: `${PLAIN} ${PLAIN}`, width: 420, height: 360 })
      addRunaroundSection(doc.pages[0], { x: 160, y: 100, width: 140, height: 120 })
    },
  },
]

type LineReport = { text: string; box: number; painted: number; measured: number }

/**
 * Per painted line: box width, painted width of its glyphs up to the last visible one (a
 * trailing space hangs past the box by design) and the canvas width of the same text, page px.
 */
function readLines(page: Page): Promise<LineReport[]> {
  return page.locator('[data-op-section="probe"]').evaluate((section) => {
    const ctx = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D
    const canvasWidth = (el: Element, s: string) => {
      const cs = getComputedStyle(el)
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
      return ctx.measureText(s).width
    }
    return Array.from(section.querySelectorAll<HTMLElement>('[data-op-line]')).map((line) => {
      const scale = line.getBoundingClientRect().width / Number.parseFloat(line.style.width)
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      const nodes: Text[] = []
      for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text)
      // Drop trailing whitespace across nodes.
      const parts = nodes.map((node) => ({ node, text: node.data }))
      for (let k = parts.length - 1; k >= 0; k--) {
        parts[k].text = parts[k].text.replace(/\s+$/, '')
        if (parts[k].text) break
      }
      const visible = parts.filter((p) => p.text)
      const range = document.createRange()
      if (visible.length) {
        range.setStart(visible[0].node, 0)
        const last = visible[visible.length - 1]
        range.setEnd(last.node, last.text.length)
      }
      const measured = visible.reduce(
        (sum, p) => sum + canvasWidth(p.node.parentElement as Element, p.text),
        0,
      )
      return {
        text: line.textContent ?? '',
        box: Number.parseFloat(line.style.width),
        painted: visible.length ? range.getBoundingClientRect().width / scale : 0,
        measured,
      }
    })
  })
}

/** Line pairs split inside a word (lowercase | lowercase). */
function midWordSplits(lines: LineReport[]): string[] {
  const out: string[] = []
  for (let i = 0; i < lines.length - 1; i++) {
    const a = lines[i].text.trimEnd()
    const b = lines[i + 1].text
    if (a === lines[i].text && /\p{Ll}$/u.test(a) && /^\p{Ll}/u.test(b)) {
      out.push(`${a.slice(-16)}|${b.slice(0, 16)}`)
    }
  }
  return out
}

for (const c of CASES) {
  test(`measured vs painted line widths: ${c.name}`, async ({ page }) => {
    const doc = createDocument({ title: 'Metrics' })
    c.build(doc)
    if (c.customFont) {
      await page.addInitScript(() => {
        const face = new FontFace('OpCustom', "local('Georgia Italic'), local('Georgia')")
        document.fonts.add(face)
        void face.load()
      })
    }
    await openFixture(page, doc)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(200)
    const lines = await readLines(page)
    expect(lines.length).toBeGreaterThan(2)
    const overflow = lines.filter((l) => l.painted > l.box + 1).map((l) => l.text)
    const drift = lines
      .filter((l) => Math.abs(l.painted - l.measured) > 1.5)
      .map(
        (l) =>
          `${l.text.slice(0, 24)} painted ${l.painted.toFixed(1)} measured ${l.measured.toFixed(1)}`,
      )
    expect({ overflow, drift, mid: midWordSplits(lines) }).toEqual({
      overflow: [],
      drift: [],
      mid: [],
    })
  })
}
