import { describe, expect, it } from 'vitest'
import { effectScope } from 'vue'
import { useTextLayout } from '../src/composables/useTextLayout'
import { createDocument } from '../src/model/document'
import { addBlankPage } from '../src/model/pages'
import { addTextSection } from '../src/model/section'

describe('R11.1 useTextLayout', () => {
  it('lays out text-like sections and resolves {{page}} for the given page', () => {
    const doc = createDocument({ title: 'L' })
    const page = addBlankPage(doc, 0)
    const text = addTextSection(page, { x: 0, y: 0, width: 200, height: 60, content: 'p{{page}}' })
    const scope = effectScope()
    const layout = scope.run(() =>
      useTextLayout({
        document: () => doc,
        pageId: () => page.id,
        page: () => page,
        visibleSections: () => page.sections,
        fontsReady: () => true,
        fontsLayoutEpoch: () => 0,
      }),
    )
    if (!layout) throw new Error('scope')
    expect(layout.textOf(text)).toBe('p2')
    expect(layout.lineLayouts.value.get(text.id)?.lines.length).toBeGreaterThan(0)
    scope.stop()
  })
})
