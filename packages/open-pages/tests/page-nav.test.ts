import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OpPageNav from '../src/components/OpPageNav.vue'
import { createI18n } from '../src/i18n'
import { OPEN_PAGES_I18N } from '../src/i18n/keys'

function mountNav(props: { pageIndex: number; pageCount: number }) {
  return mount(OpPageNav, {
    props: { ...props, presets: ['comic-2x2'], addMenuOpen: false },
    global: { provide: { [OPEN_PAGES_I18N as symbol]: createI18n({ locale: 'en' }) } },
  })
}

describe('R11.1 OpPageNav', () => {
  it('shows the counter and disables the ends', () => {
    const wrapper = mountNav({ pageIndex: 0, pageCount: 3 })
    expect(wrapper.get('[data-op-page-current]').text()).toBe('1')
    expect(wrapper.get('[data-op-page-total]').text()).toBe('3')
    expect(wrapper.get('[data-op-page-prev]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-op-page-move-earlier]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-op-page-next]').attributes('disabled')).toBeUndefined()
  })

  it('emits go / move / remove', async () => {
    const wrapper = mountNav({ pageIndex: 1, pageCount: 3 })
    await wrapper.get('[data-op-page-next]').trigger('click')
    await wrapper.get('[data-op-page-prev]').trigger('click')
    await wrapper.get('[data-op-page-move-later]').trigger('click')
    await wrapper.get('[data-op-page-delete]').trigger('click')
    expect(wrapper.emitted('go')).toEqual([[2], [0]])
    expect(wrapper.emitted('move')).toEqual([[1]])
    expect(wrapper.emitted('remove')).toHaveLength(1)
  })

  it('jumping to a typed page number emits go with its index', async () => {
    const wrapper = mountNav({ pageIndex: 0, pageCount: 5 })
    await wrapper.get('[data-op-page-current]').trigger('click')
    const input = wrapper.get('[data-op-page-jump]')
    await input.setValue('4')
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('go')).toEqual([[3]])
    expect(wrapper.find('[data-op-page-jump]').exists()).toBe(false)
  })

  it('the + menu opens through v-model and emits add per entry', async () => {
    const wrapper = mountNav({ pageIndex: 0, pageCount: 1 })
    await wrapper.get('[data-op-page-add]').trigger('click')
    expect(wrapper.emitted('update:addMenuOpen')).toEqual([[true]])
    await wrapper.setProps({ addMenuOpen: true })
    await wrapper.get('[data-op-page-add-blank]').trigger('click')
    await wrapper.get('[data-op-page-add-preset="comic-2x2"]').trigger('click')
    expect(wrapper.emitted('add')).toEqual([['blank'], ['comic-2x2']])
  })
})
