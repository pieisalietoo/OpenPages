import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Component } from 'vue'
import OpLayoutList from '../src/components/popovers/OpLayoutList.vue'
import OpPageSetupForm from '../src/components/popovers/OpPageSetupForm.vue'
import { createI18n } from '../src/i18n'
import { OPEN_PAGES_I18N } from '../src/i18n/keys'

const mountIt = (component: Component, props: Record<string, unknown>) =>
  mount(component, {
    props,
    global: { provide: { [OPEN_PAGES_I18N as symbol]: createI18n({ locale: 'en' }) } },
  })

describe('R11.1 document popover forms', () => {
  it('OpPageSetupForm: layout preset, page size, margins', async () => {
    const w = mountIt(OpPageSetupForm, {
      margins: { top: 10, right: 20, bottom: 30, left: 40 },
      layoutPresets: ['blank', 'comic-2x2'],
    })
    expect((w.get('[data-op-margin="left"]').element as HTMLInputElement).value).toBe('40')
    await w.get('[data-op-page-apply-preset="comic-2x2"]').trigger('click')
    await w.get('[data-op-page-preset="letter"]').trigger('click')
    await w.get('[data-op-margin="top"]').setValue('12')
    expect([w.emitted('layoutPreset'), w.emitted('pagePreset'), w.emitted('margin')]).toEqual([
      [['comic-2x2']],
      [['letter']],
      [['top', '12']],
    ])
  })

  it('OpLayoutList: select, delete (unlocked only), export', async () => {
    const w = mountIt(OpLayoutList, {
      entries: [
        { name: 'A', label: 'A *', active: true, locked: false },
        { name: 'B', label: 'B', active: false, locked: true },
      ],
    })
    expect(w.get('[data-op-layout="A"]').text()).toBe('A *')
    expect(w.find('[data-op-layout-delete="B"]').exists()).toBe(false)
    await w.get('[data-op-layout="B"]').trigger('click')
    await w.get('[data-op-layout-delete="A"]').trigger('click')
    await w.get('[data-op-layout-export]').trigger('click')
    expect([w.emitted('select'), w.emitted('remove'), w.emitted('export')?.length]).toEqual([
      [['B']],
      [['A']],
      1,
    ])
  })
})
