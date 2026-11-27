import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import OpConfirm from '../src/components/OpConfirm.vue'

describe('R11.1 OpConfirm', () => {
  it.each(['delete', 'overwrite'] as const)('%s: message, hooks, yes / no', async (kind) => {
    const wrapper = mount(OpConfirm, {
      props: { kind, message: 'Sure?', yes: 'Yes', no: 'No' },
    })
    const root = wrapper.get(`[data-op-${kind}-confirm]`)
    expect(root.attributes('role')).toBe('alertdialog')
    expect(root.text()).toContain('Sure?')
    await wrapper.get(`[data-op-${kind}-confirm-yes]`).trigger('click')
    await wrapper.get(`[data-op-${kind}-confirm-no]`).trigger('click')
    expect([wrapper.emitted('yes')?.length, wrapper.emitted('no')?.length]).toEqual([1, 1])
  })
})
