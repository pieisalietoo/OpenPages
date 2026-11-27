import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { createDocument, serializeDocument } from '../src/model/document'

function mountWithJson(locale: 'en' | 'it' = 'en') {
  const doc = createDocument({ title: 'Host' })
  return mount(OpenPagesEditor, {
    props: { modelValue: doc, json: serializeDocument(doc), locale },
    attachTo: document.body,
  })
}

describe('invalid host json', () => {
  it('shows a dismissible message, emits error, and keeps the current document', async () => {
    const wrapper = mountWithJson()
    await wrapper.setProps({ json: '{ not json' })
    await nextTick()

    const notice = wrapper.get('[data-op-error]')
    expect(notice.attributes('role')).toBe('alert')
    expect(notice.text()).toContain('could not be loaded')
    expect(wrapper.emitted('error')?.[0]?.[0]).toMatchObject({ kind: 'invalid-json' })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()

    await wrapper.get('[data-op-error-dismiss]').trigger('click')
    expect(wrapper.find('[data-op-error]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('clears the message when the host sends valid json again', async () => {
    const wrapper = mountWithJson()
    await wrapper.setProps({ json: '{ not json' })
    await wrapper.setProps({ json: serializeDocument(createDocument({ title: 'Fixed' })) })
    await nextTick()
    expect(wrapper.find('[data-op-error]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('is translated', async () => {
    const wrapper = mountWithJson('it')
    await wrapper.setProps({ json: '{ not json' })
    await nextTick()
    expect(wrapper.get('[data-op-error]').text()).toContain('non è stato caricato')
    wrapper.unmount()
  })
})
