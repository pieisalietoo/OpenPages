import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { resolveTemplate } from '../src/model/bindings'
import { createDocument, parseDocument, serializeDocument } from '../src/model/document'
import { addBlankPage } from '../src/model/pages'
import {
  addRuleSection,
  addSectionToPage,
  duplicateSection,
  type Section,
  updateTextStyle,
} from '../src/model/section'

const EXPECTED = {
  balloon: {
    fontFamily: "'Trebuchet MS', sans-serif",
    fontSize: 14,
    fontBold: false,
    fontItalic: false,
    lineHeight: 1.2,
    textAlign: 'center',
    verticalAlign: 'middle',
  },
  'pull-quote': {
    fontFamily: 'Georgia, serif',
    fontSize: 22,
    fontBold: false,
    fontItalic: true,
    lineHeight: 1.25,
    textAlign: 'center',
    verticalAlign: 'middle',
  },
  byline: {
    fontFamily: 'Arial, sans-serif',
    fontSize: 12,
    fontBold: true,
    fontItalic: false,
    lineHeight: 1.3,
    textAlign: 'left',
    verticalAlign: 'top',
  },
  folio: {
    fontFamily: 'Arial, sans-serif',
    fontSize: 11,
    fontBold: false,
    fontItalic: false,
    lineHeight: 1.2,
    textAlign: 'center',
    verticalAlign: 'middle',
  },
} as const
const COMMON = { fontUnderline: false, fontStrike: false, columnCount: 1, textFit: 'none' }
const TYPES = Object.keys(EXPECTED) as Array<keyof typeof EXPECTED>

function page() {
  return createDocument({ title: 'B4' }).pages[0]
}

/** A v2 section of `type` as stored before R7 (no typography fields). */
function v2Section(type: string, extra: Record<string, unknown> = {}) {
  return {
    id: `s-${type}`,
    type,
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    content: 'old',
    ...extra,
  }
}

function parseV2(sections: unknown[]): Section[] {
  const doc = JSON.parse(serializeDocument(createDocument({ title: 'v2' })))
  doc.schemaVersion = 2
  doc.pages[0].sections = sections
  const parsed = parseDocument(JSON.stringify(doc))
  expect(parsed.schemaVersion).toBe(3)
  return parsed.pages[0].sections
}

describe('R7.1 text-like model', () => {
  it('new sections get the per-type typography defaults', () => {
    const p = page()
    for (const type of TYPES) {
      const section = addSectionToPage(p, type)
      expect([type, section]).toMatchObject([type, { ...EXPECTED[type], ...COMMON }])
    }
  })

  it('a new balloon has a shape from its style; a new folio shows {{page}}', () => {
    const p = page()
    expect(addSectionToPage(p, 'balloon')).toMatchObject({ balloonShape: 'ellipse' })
    expect(addSectionToPage(p, 'balloon', { balloonStyle: 'thought' })).toMatchObject({
      balloonShape: 'cloud',
    })
    expect(addSectionToPage(p, 'folio')).toMatchObject({ content: '{{page}}' })
  })

  it('v2 sections parse to v3 with per-type defaults; balloon shape from style', () => {
    const sections = parseV2([
      v2Section('balloon', { balloonStyle: 'speech', tailX: 1, tailY: 2 }),
      v2Section('balloon', { id: 'b2', balloonStyle: 'thought', tailX: 1, tailY: 2 }),
      v2Section('pull-quote'),
      v2Section('byline'),
      v2Section('folio'),
    ])
    expect(sections.map((s) => (s.type === 'balloon' ? s.balloonShape : null))).toEqual([
      'ellipse',
      'cloud',
      null,
      null,
      null,
    ])
    for (const section of sections) {
      const type = section.type as keyof typeof EXPECTED
      expect([type, section]).toMatchObject([type, { ...EXPECTED[type], ...COMMON }])
    }
  })

  it('stored typography and a valid balloonShape survive a round trip', () => {
    const [balloon, quote] = parseV2([
      v2Section('balloon', {
        balloonStyle: 'speech',
        balloonShape: 'rounded',
        tailX: 1,
        tailY: 2,
        fontSize: 30,
        textAlign: 'right',
      }),
      v2Section('pull-quote', { fontItalic: false, fontBold: true, verticalAlign: 'bottom' }),
    ])
    expect(balloon).toMatchObject({ balloonShape: 'rounded', fontSize: 30, textAlign: 'right' })
    expect(quote).toMatchObject({ fontItalic: false, fontBold: true, verticalAlign: 'bottom' })
    const again = parseDocument(
      serializeDocument({
        ...createDocument({ title: 'x' }),
        pages: [{ ...page(), sections: [balloon, quote] }],
      }),
    ).pages[0].sections
    expect(again).toEqual([balloon, quote])
  })

  it('updateTextStyle applies to each of the four types', () => {
    const p = page()
    for (const type of TYPES) {
      const section = addSectionToPage(p, type)
      expect(updateTextStyle(p, section.id, { fontSize: 40, textAlign: 'right' })).toBe(true)
      expect([type, section]).toMatchObject([type, { fontSize: 40, textAlign: 'right' }])
    }
  })

  it('duplicate keeps typography', () => {
    const p = page()
    const quote = addSectionToPage(p, 'pull-quote')
    updateTextStyle(p, quote.id, { fontFamily: 'Arial, sans-serif', fontBold: true })
    const copy = duplicateSection(p, quote.id)
    expect(copy).toMatchObject({
      fontFamily: 'Arial, sans-serif',
      fontBold: true,
      fontItalic: true,
    })
  })

  it('resolveTemplate builtins win over data keys', () => {
    expect(
      resolveTemplate('{{page}}/{{pages}} {{x}}', { page: 'p', x: 'X' }, { page: '2', pages: '3' }),
    ).toBe('2/3 X')
  })

  it('rule stays a filled bar (not text-like)', () => {
    const p = page()
    const rule = addRuleSection(p, { x: 0, y: 0, width: 100, height: 3 })
    const doc = createDocument({ title: 'r' })
    doc.pages[0].sections.push(rule)
    const wrapper = mount(OpenPagesRenderer, { props: { document: doc, pageId: doc.pages[0].id } })
    const el = wrapper.get(`[data-op-section="${rule.id}"]`)
    expect(el.classes()).toContain('op-section--rule')
    expect(el.find('[data-op-line]').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('R7.3 default typography renders', () => {
  function render(type: 'pull-quote' | 'byline' | 'folio', pageAt = 0) {
    const doc = createDocument({ title: 'R7.3' })
    addBlankPage(doc, 0)
    const p = doc.pages[pageAt]
    const section = addSectionToPage(p, type, { width: 300, height: 80 })
    const wrapper = mount(OpenPagesRenderer, { props: { document: doc, pageId: p.id } })
    const line = wrapper.get(`[data-op-section="${section.id}"] [data-op-line]`)
    return { wrapper, line, style: (line.element as HTMLElement).style }
  }

  it('pull-quote: Georgia italic, centred', () => {
    const { wrapper, style } = render('pull-quote')
    expect([style.fontFamily, style.fontStyle, style.fontWeight, style.textAlign]).toEqual([
      'Georgia, serif',
      'italic',
      '400',
      'center',
    ])
    wrapper.unmount()
  })

  it('byline: Arial bold, left', () => {
    const { wrapper, style } = render('byline')
    expect([style.fontFamily, style.fontStyle, style.fontWeight, style.textAlign]).toEqual([
      'Arial, sans-serif',
      'normal',
      '700',
      'left',
    ])
    wrapper.unmount()
  })

  it('a new folio shows its page number', () => {
    const { wrapper, line } = render('folio', 1)
    expect(line.text()).toBe('2')
    wrapper.unmount()
  })
})
