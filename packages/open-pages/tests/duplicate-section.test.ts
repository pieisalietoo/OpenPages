import { describe, expect, it } from 'vitest'
import { createDocument } from '../src/model/document'
import {
  addImageSection,
  addPanelSection,
  addTextSection,
  duplicateSection,
} from '../src/model/section'

function blankPage() {
  return createDocument({ title: 'Dup' }).pages[0]
}

describe('duplicateSection keeps every type-specific field', () => {
  it('keeps the image content pan / zoom', () => {
    const page = blankPage()
    const image = addImageSection(page, {
      x: 0,
      y: 0,
      width: 100,
      height: 80,
      src: 'a.png',
      alt: '',
      fit: 'cover',
    })
    Object.assign(image, { contentOffsetX: 12, contentOffsetY: -7, contentScale: 1.8 })
    const copy = duplicateSection(page, image.id)
    expect(copy).toMatchObject({ contentOffsetX: 12, contentOffsetY: -7, contentScale: 1.8 })
  })

  it('keeps panel clipContent = false and appends the copy to the reading order', () => {
    const page = blankPage()
    const panel = addPanelSection(page, {
      x: 0,
      y: 0,
      width: 100,
      height: 80,
      borderStyle: 'ink',
    })
    panel.clipContent = false
    const copy = duplicateSection(page, panel.id)
    expect(copy).toMatchObject({ type: 'panel', clipContent: false, readingIndex: 1 })
  })

  it('is a deep copy: editing the copy leaves the original untouched', () => {
    const page = blankPage()
    const text = addTextSection(page, { x: 0, y: 0, width: 100, height: 40, content: 'x' })
    const copy = duplicateSection(page, text.id)
    if (!copy) throw new Error('no copy')
    copy.runaroundMargins.top = 99
    expect(text.runaroundMargins.top).not.toBe(99)
  })

  it('does not copy id, lock, hidden or group membership', () => {
    const page = blankPage()
    const text = addTextSection(page, { x: 10, y: 20, width: 100, height: 40, content: 'x' })
    Object.assign(text, { locked: true, hidden: true, groupId: 'g1' })
    const copy = duplicateSection(page, text.id)
    expect(copy).toMatchObject({ x: 26, y: 36, locked: false, hidden: false, groupId: null })
    expect(copy?.id).not.toBe(text.id)
  })
})
