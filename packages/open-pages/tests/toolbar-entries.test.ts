import { describe, expect, it } from 'vitest'
import { effectScope, ref } from 'vue'
import { useToolbarEntries } from '../src/composables/useToolbarEntries'
import { createI18n } from '../src/i18n'
import type { Section } from '../src/model/section'
import { createToolController, POPOVER_TOOLS } from '../src/tooling/tools'

function setup(selected: Partial<Section>[]) {
  const scope = effectScope()
  const result = scope.run(() =>
    useToolbarEntries({
      tools: createToolController(),
      toolEpoch: ref(0),
      i18n: createI18n({ locale: 'en' }),
      documentToolbar: () => undefined,
      selectionToolbar: () => undefined,
      extraDocumentTools: () => [{ id: 'host.stamp', label: 'Stamp', icon: 'plus' }],
      selected: () => selected as Section[],
      magnetEnabled: () => true,
    }),
  )
  if (!result) throw new Error('scope')
  return result
}

const ids = (entries: { kind: string; tool?: { id: string } }[] | null) =>
  (entries ?? []).filter((e) => e.kind === 'tool').map((e) => e.tool?.id)

describe('R11.1 useToolbarEntries', () => {
  it('document row: host extras before the last grow', () => {
    const { documentToolbarEntries } = setup([])
    const entries = documentToolbarEntries.value ?? []
    const stamp = entries.findIndex((e) => e.kind === 'tool' && e.tool.id === 'host.stamp')
    const grow = entries.findIndex((e) => e.kind === 'grow')
    expect(stamp).toBeGreaterThan(-1)
    expect(stamp).toBeLessThan(grow)
  })

  it('selection row: lock / hide become unlock / show when all are; active ids follow', () => {
    const text = { type: 'text', locked: true, hidden: true, runaround: false } as Partial<Section>
    const { selectionToolbarEntries, activeToolIds } = setup([text])
    const lock = selectionToolbarEntries.value?.find(
      (e) => e.kind === 'tool' && e.tool.id === 'section.lock',
    )
    expect(lock?.kind === 'tool' && [lock.tool.icon, lock.tool.label]).toEqual([
      'lock-open',
      'Unlock',
    ])
    expect(activeToolIds.value).toEqual(['view.magnet', 'section.lock', 'section.hide'])
    expect(ids(selectionToolbarEntries.value)).toContain('section.hide')
  })

  it('one list of popover tools', () => {
    expect([...POPOVER_TOOLS]).toContain('view.layers')
    expect(POPOVER_TOOLS.has('export.png')).toBe(false)
  })
})
