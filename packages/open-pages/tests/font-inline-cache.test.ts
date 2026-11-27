import { afterEach, describe, expect, it, vi } from 'vitest'
import { inlineFontSource } from '../src/export/exporters'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('inlineFontSource cache', () => {
  it('retries a source whose fetch failed instead of caching the rejection', async () => {
    const url = 'https://fonts.example/retry.woff2'
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('network down'))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(inlineFontSource(url)).rejects.toThrow('network down')
    await expect(inlineFontSource(url)).resolves.toMatch(/^data:font\/woff2;base64,/)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('retries after an HTTP error status', async () => {
    const url = 'https://fonts.example/status.woff2'
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1]), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(inlineFontSource(url)).rejects.toThrow('503')
    await expect(inlineFontSource(url)).resolves.toMatch(/^data:/)
  })

  it('still fetches a successful source only once', async () => {
    const url = 'https://fonts.example/once.woff2'
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array([1]), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await inlineFontSource(url)
    await inlineFontSource(url)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
