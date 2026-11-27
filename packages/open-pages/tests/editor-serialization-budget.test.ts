import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OpenPagesEditor from '../src/components/OpenPagesEditor.vue'
import { insertImageFromSrc } from '../src/model/assets'
import {
  createDocument,
  type OpenPagesDocument,
  parseDocument,
  serializeDocument,
} from '../src/model/document'
import { createLayoutLibrary } from '../src/model/layouts'
import { addTextSection } from '../src/model/section'

const PAYLOAD = `data:image/png;base64,${'C'.repeat(10_000)}`

function makeDoc() {
  const doc = createDocument({ title: 'Budget' })
  const page = doc.pages[0]
  const section = addTextSection(page, { x: 10, y: 10, width: 100, height: 40, content: 'Hi' })
  insertImageFromSrc(doc, page, { src: PAYLOAD, alt: 'a', x: 0, y: 200, width: 50, height: 50 })
  return { doc, section }
}

async function mountEditor(doc: OpenPagesDocument, extra: Record<string, unknown> = {}) {
  const wrapper = mount(OpenPagesEditor, {
    props: {
      modelValue: doc,
      'onUpdate:modelValue': (value: OpenPagesDocument) => {
        void wrapper.setProps({ modelValue: value })
      },
      snapEnabled: false,
      ...extra,
    },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

type Wrapper = Awaited<ReturnType<typeof mountEditor>>

async function select(wrapper: Wrapper, id: string) {
  await wrapper
    .get(`[data-op-section="${id}"]`)
    .trigger('pointerdown', { button: 0, clientX: 10, clientY: 10 })
  await wrapper.get('[data-op-renderer]').trigger('pointerup', { clientX: 10, clientY: 10 })
  await flushPromises()
}

/** Ctrl+→ on the selected section: one committed change. */
async function nudge(wrapper: Wrapper) {
  await wrapper.get('[data-op-renderer]').trigger('keydown', { key: 'ArrowRight', ctrlKey: true })
  await flushPromises()
}

/** Counts `JSON.stringify` calls on documents (happy-dom also stringifies CSS internally). */
function spyStringify() {
  const spy = vi.spyOn(JSON, 'stringify')
  const docCalls = () =>
    spy.mock.calls
      .map((args, i) => ({ arg: args[0] as { pages?: unknown }, out: spy.mock.results[i]?.value }))
      .filter(({ arg }) => Array.isArray(arg?.pages))
  return {
    calls: () => docCalls().length,
    payloadCalls: () =>
      docCalls().filter(({ out }) => typeof out === 'string' && out.includes('CCCC')).length,
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('R6.3 serialization budget', () => {
  it('transient drag frames serialize nothing', async () => {
    const { doc, section } = makeDoc()
    const wrapper = await mountEditor(doc)
    const spy = spyStringify()
    await wrapper
      .get(`[data-op-section="${section.id}"]`)
      .trigger('pointerdown', { button: 0, clientX: 10, clientY: 10 })
    const root = wrapper.get('[data-op-renderer]')
    for (const x of [20, 30, 40]) await root.trigger('pointermove', { clientX: x, clientY: 10 })
    await flushPromises()
    expect(section.x).toBeGreaterThan(10)
    expect(spy.calls()).toBe(0)
    wrapper.unmount()
  })

  it('a committed change without json bound: one stringify (snapshot), no payload', async () => {
    const { doc, section } = makeDoc()
    const wrapper = await mountEditor(doc)
    await select(wrapper, section.id)
    const spy = spyStringify()
    await nudge(wrapper)
    expect(section.x).toBe(11)
    expect([spy.calls(), spy.payloadCalls()]).toEqual([1, 0])
    expect(wrapper.emitted('update:json')).toBeUndefined()
    wrapper.unmount()
  })

  it('with json bound: one more stringify for update:json, none for the echo', async () => {
    const { doc, section } = makeDoc()
    const wrapper = await mountEditor(doc, {
      json: serializeDocument(doc),
      'onUpdate:json': (value: string) => {
        void wrapper.setProps({ json: value })
      },
    })
    await select(wrapper, section.id)
    const emitted = () => wrapper.emitted('update:json')?.length ?? 0
    const before = emitted()
    const spy = spyStringify()
    await nudge(wrapper)
    expect(section.x).toBe(11)
    expect([spy.calls(), spy.payloadCalls()]).toEqual([2, 1])
    expect(emitted() - before).toBe(1)
    wrapper.unmount()
  })

  it('layoutDirty: true after a change, false after undo to the baseline', async () => {
    // The library keeps normalized (parsed) copies; start from one.
    const doc = parseDocument(serializeDocument(makeDoc().doc))
    const section = doc.pages[0].sections[0]
    const layouts = createLayoutLibrary({
      layouts: [{ name: 'Mine', document: doc }],
      activeName: 'Mine',
    })
    const wrapper = await mountEditor(doc, { layoutLibrary: layouts })
    const label = async () => {
      await wrapper.get('[data-op-tool="layout.select"]').trigger('click')
      const text = wrapper.get('[data-op-layout="Mine"]').text()
      await wrapper.get('[data-op-tool="layout.select"]').trigger('click')
      return text
    }
    expect(await label()).toBe('Mine')
    await select(wrapper, section.id)
    await nudge(wrapper)
    expect(await label()).toBe('Mine *')
    const spy = spyStringify()
    ;(wrapper.vm as unknown as { undo(): void }).undo()
    await flushPromises()
    // Undo restores from a stored snapshot: no full-document serialization.
    expect(spy.payloadCalls()).toBe(0)
    expect(await label()).toBe('Mine')
    wrapper.unmount()
  })
})
