import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Component } from 'vue'
import OpColumnsForm from '../src/components/popovers/OpColumnsForm.vue'
import OpFontForm from '../src/components/popovers/OpFontForm.vue'
import OpImageForm from '../src/components/popovers/OpImageForm.vue'
import OpRunaroundForm from '../src/components/popovers/OpRunaroundForm.vue'
import OpStyleForm from '../src/components/popovers/OpStyleForm.vue'
import { createI18n } from '../src/i18n'
import { OPEN_PAGES_I18N } from '../src/i18n/keys'
import { createDocument } from '../src/model/document'
import { addSectionToPage } from '../src/model/section'

const page = createDocument({ title: 'P' }).pages[0]
const text = addSectionToPage(page, 'text')
const balloon = addSectionToPage(page, 'balloon')
const image = addSectionToPage(page, 'image')

function mountForm(component: Component, props: Record<string, unknown>) {
  return mount(component, {
    props,
    global: { provide: { [OPEN_PAGES_I18N as symbol]: createI18n({ locale: 'en' }) } },
  })
}

describe('R11.1 selection popover forms', () => {
  it('OpStyleForm: colors / border; balloon shape and tail only for balloons', async () => {
    const plain = mountForm(OpStyleForm, { section: text })
    expect(plain.find('[data-op-balloon-shape]').exists()).toBe(false)
    await plain.get('[data-op-bg-transparent]').trigger('click')
    expect(plain.emitted('style')).toEqual([[{ backgroundColor: 'transparent' }]])
    const b = mountForm(OpStyleForm, { section: balloon })
    await b.get('[data-op-balloon-shape]').setValue('cloud')
    expect(b.emitted('balloon')).toEqual([[{ balloonShape: 'cloud' }]])
  })

  it('OpFontForm: family, size bump, flags', async () => {
    const fonts = [{ id: 'georgia', label: 'Georgia', family: 'Georgia, serif' }]
    const w = mountForm(OpFontForm, { section: text, fonts, fontId: 'georgia' })
    await w.get('[data-op-font-up]').trigger('click')
    expect(w.emitted('bump')).toEqual([[2]])
    await w.get('[data-op-font-bold]').setValue(true)
    expect(w.emitted('text')).toEqual([[{ fontBold: true }]])
  })

  it('OpColumnsForm: columns, fit, alignment', async () => {
    const w = mountForm(OpColumnsForm, { section: text })
    await w.get('[data-op-columns]').setValue('3')
    await w.get('[data-op-align-h="center"]').trigger('click')
    expect(w.emitted('text')).toEqual([[{ columnCount: 3 }], [{ textAlign: 'center' }]])
  })

  it('OpImageForm: url draft, apply, alt, fit', async () => {
    const w = mountForm(OpImageForm, { section: image, srcDraft: '' })
    await w.get('[data-op-image-src]').setValue('https://x/y.png')
    expect(w.emitted('update:srcDraft')).toEqual([['https://x/y.png']])
    await w.get('[data-op-image-apply-url]').trigger('click')
    await w.get('[data-op-image-fit]').setValue('contain')
    expect([w.emitted('applyUrl')?.length, w.emitted('fit')]).toEqual([1, [['contain']]])
  })

  it('OpRunaroundForm: toggle and margins', async () => {
    const w = mountForm(OpRunaroundForm, { section: text })
    await w.get('[data-op-runaround-toggle]').setValue(true)
    await w.get('[data-op-runaround-margin="left"]').setValue('12')
    expect([w.emitted('toggle'), w.emitted('margin')]).toEqual([[[true]], [['left', '12']]])
  })
})
