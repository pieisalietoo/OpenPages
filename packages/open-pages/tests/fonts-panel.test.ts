import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import OpFontsPanel from '../src/components/OpFontsPanel.vue'
import { createI18n } from '../src/i18n'
import { OPEN_PAGES_I18N } from '../src/i18n/keys'
import type { OpenPagesFont } from '../src/model/fonts'

const fonts: OpenPagesFont[] = [
  { id: 'georgia', label: 'Georgia', family: 'Georgia, serif', locked: true },
  { id: 'lit', label: 'Literata', family: "'Literata', serif", source: 'https://x/l.woff2' },
]

function mountPanel(addFont: (font: OpenPagesFont) => Promise<boolean>) {
  return mount(OpFontsPanel, {
    props: { fonts, addFont },
    global: { provide: { [OPEN_PAGES_I18N as symbol]: createI18n({ locale: 'en' }) } },
  })
}

async function fill(wrapper: ReturnType<typeof mountPanel>) {
  await wrapper.get('[data-op-font-label]').setValue('Doni Black')
  await wrapper.get('[data-op-font-source]').setValue('https://x/doni.woff')
  await wrapper.get('[data-op-font-weight]').setValue('900')
  await wrapper.get('[data-op-font-style]').setValue('italic')
  await wrapper.get('[data-op-font-add-form]').trigger('submit')
  await flushPromises()
}

describe('R11.1 OpFontsPanel', () => {
  it('lists fonts; only unlocked ones can be deleted', async () => {
    const wrapper = mountPanel(vi.fn())
    expect(wrapper.findAll('[data-op-font]').map((f) => f.text())).toEqual(['Georgia', 'Literata'])
    expect(wrapper.find('[data-op-font-delete="georgia"]').exists()).toBe(false)
    await wrapper.get('[data-op-font-delete="lit"]').trigger('click')
    expect(wrapper.emitted('remove')).toEqual([['lit']])
  })

  it('submitting builds the font and clears the form when it is added', async () => {
    const addFont = vi.fn().mockResolvedValue(true)
    const wrapper = mountPanel(addFont)
    await fill(wrapper)
    expect(addFont).toHaveBeenCalledWith({
      id: 'doni-black',
      label: 'Doni Black',
      family: "'Doni Black', sans-serif",
      faceName: 'Doni Black',
      source: 'https://x/doni.woff',
      locked: false,
      weight: '900',
      style: 'italic',
    })
    expect((wrapper.get('[data-op-font-label]').element as HTMLInputElement).value).toBe('')
  })

  it('keeps the form when the font is refused', async () => {
    const wrapper = mountPanel(vi.fn().mockResolvedValue(false))
    await fill(wrapper)
    expect((wrapper.get('[data-op-font-label]').element as HTMLInputElement).value).toBe(
      'Doni Black',
    )
  })
})
