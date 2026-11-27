import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { usePanelFocus } from '../src/composables/usePanelFocus'
import { createDocument } from '../src/model/document'
import { addPanelSection } from '../src/model/section'

describe('R11.1 usePanelFocus', () => {
  it('enters / exits once, scales the canvas, exits when the panel is gone', async () => {
    const page = reactive(createDocument({ title: 'F' }).pages[0])
    const panel = addPanelSection(page, {
      x: 50,
      y: 50,
      width: 200,
      height: 100,
      borderStyle: 'ink',
    })
    const onEnter = vi.fn()
    const onExit = vi.fn()
    const scope = effectScope()
    const focus = scope.run(() =>
      usePanelFocus({ page: () => page, pageIndex: ref(0), pageEl: ref(null), onEnter, onExit }),
    )
    if (!focus) throw new Error('scope')
    focus.enterPanelFocus(panel.id)
    focus.enterPanelFocus(panel.id)
    expect(onEnter).toHaveBeenCalledTimes(1)
    expect(focus.focusPanelId.value).toBe(panel.id)
    expect(focus.canvasScale.value).toBeGreaterThan(1)
    await nextTick()
    page.sections.splice(0)
    await nextTick()
    expect(focus.focusPanelId.value).toBeNull()
    expect(onExit).toHaveBeenCalledWith(panel.id)
    scope.stop()
  })
})
