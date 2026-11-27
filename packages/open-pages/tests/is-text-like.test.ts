import { describe, expect, it } from 'vitest'
import { isTextLike, type Section } from '../src/model/section'

const of = (type: Section['type']) => ({ type }) as Section

describe('isTextLike (R7.1: six text-like types)', () => {
  it('is true for text, headline, balloon, pull-quote, byline, folio', () => {
    for (const type of ['text', 'headline', 'balloon', 'pull-quote', 'byline', 'folio'] as const) {
      expect([type, isTextLike(of(type))]).toEqual([type, true])
    }
  })

  it('is false for image, panel, runaround, rule', () => {
    for (const type of ['image', 'panel', 'runaround', 'rule'] as const) {
      expect([type, isTextLike(of(type))]).toEqual([type, false])
    }
  })
})
