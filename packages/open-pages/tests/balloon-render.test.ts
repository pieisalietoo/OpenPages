import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick, reactive } from 'vue'
import OpenPagesRenderer from '../src/components/OpenPagesRenderer.vue'
import { createDocument } from '../src/model/document'
import { addBalloonSection, type BalloonSection } from '../src/model/section'

function setup(selected = true) {
  const doc = reactive(createDocument({ title: 'Balloon' }))
  const page = doc.pages[0]
  addBalloonSection(page, {
    x: 50,
    y: 50,
    width: 160,
    height: 80,
    content: 'Hello',
    balloonStyle: 'speech',
    tailX: 80,
    tailY: 120,
  })
  // Through the reactive page, so test mutations re-render.
  const balloon = page.sections[0] as BalloonSection
  balloon.backgroundColor = '#fffbe0'
  balloon.borderColor = '#222222'
  balloon.borderWidth = 3
  const wrapper = mount(OpenPagesRenderer, {
    props: {
      document: doc,
      pageId: page.id,
      selectedSectionIds: selected ? [balloon.id] : [],
      snapEnabled: false,
    },
    attachTo: document.body,
  })
  const node = () => wrapper.get(`[data-op-section="${balloon.id}"]`)
  return { balloon, wrapper, node }
}

describe('R7.2 balloon render', () => {
  it('draws body and tail in SVG from the model; the box paints no CSS chrome', () => {
    const { wrapper, node } = setup(false)
    const svg = node().get('svg.op-balloon-shape')
    expect(svg.attributes('aria-hidden')).toBe('true')
    const body = svg.get('[data-op-balloon-body]')
    expect(body.attributes()).toMatchObject({
      fill: '#fffbe0',
      stroke: '#222222',
      'stroke-width': '3',
    })
    expect(svg.find('[data-op-balloon-tail-shape]').exists()).toBe(true)
    const style = (node().element as HTMLElement).style
    expect(style.borderStyle).toBe('none')
    expect(style.backgroundColor).toBe('transparent')
    expect(style.overflow).toBe('visible')
    wrapper.unmount()
  })

  it('text frame is inset inside the outline', () => {
    const { wrapper, node } = setup(false)
    const lines = (node().get('[data-op-lines]').element as HTMLElement).style
    // ellipse: 14.6 % of 160 × 80.
    expect([lines.left, lines.top, lines.right, lines.bottom]).toEqual([
      '23.36px',
      '11.68px',
      '23.36px',
      '11.68px',
    ])
    wrapper.unmount()
  })

  it('tail handle: only when single selected, unlocked and not editing', async () => {
    const { balloon, wrapper, node } = setup()
    const handle = () => node().find('[data-op-balloon-tail]')
    expect(handle().exists()).toBe(true)
    expect((handle().element as HTMLElement).style.left).toBe('80px')
    balloon.locked = true
    await nextTick()
    expect(handle().exists()).toBe(false)
    balloon.locked = false
    await nextTick()
    await node().trigger('dblclick')
    expect(handle().exists()).toBe(false)
    await wrapper.setProps({ selectedSectionIds: [] })
    expect(handle().exists()).toBe(false)
    wrapper.unmount()
  })

  it('dragging the handle moves the tail tip: transient frames, one committed change', async () => {
    const { balloon, wrapper, node } = setup()
    await node().get('[data-op-balloon-tail]').trigger('pointerdown', {
      button: 0,
      clientX: 0,
      clientY: 0,
    })
    const root = wrapper.get('[data-op-renderer]')
    await root.trigger('pointermove', { clientX: 10, clientY: 5 })
    await root.trigger('pointermove', { clientX: 30, clientY: 20 })
    await root.trigger('pointerup', { clientX: 30, clientY: 20 })
    expect([balloon.tailX, balloon.tailY, balloon.x, balloon.y]).toEqual([110, 140, 50, 50])
    const changes = (wrapper.emitted('change') ?? []).map(
      ([p]) => (p as { transient?: boolean })?.transient === true,
    )
    expect(changes.filter((t) => !t)).toHaveLength(1)
    expect(changes.at(-1)).toBe(false)
    wrapper.unmount()
  })

  it('Esc during a tail drag restores the tip', async () => {
    const { balloon, wrapper, node } = setup()
    await node().get('[data-op-balloon-tail]').trigger('pointerdown', {
      button: 0,
      clientX: 0,
      clientY: 0,
    })
    await wrapper.get('[data-op-renderer]').trigger('pointermove', { clientX: 30, clientY: 20 })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect([balloon.tailX, balloon.tailY]).toEqual([80, 120])
    wrapper.unmount()
  })
})
