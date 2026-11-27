import { toJpeg, toPng } from 'html-to-image'
import { faceNameForFont, type OpenPagesFont } from '../model/fonts'

export type ExportFormat = 'print' | 'png' | 'pdf'

export type ExportEvent = {
  format: ExportFormat
  result: unknown
}

export interface ExportAdapters {
  /** `pages`: every document page (copies in export mode; default `[element]`); `element` is the current one. */
  print?: (element: HTMLElement, pages?: HTMLElement[]) => void | Promise<void>
  toPng?: (element: HTMLElement) => Promise<string>
  /** `pages`: every document page, rendered while the adapter runs (default `[element]`). */
  toPdf?: (element: HTMLElement, pages?: HTMLElement[]) => Promise<unknown>
}

export interface ExportOptions {
  element?: HTMLElement
  /** Every document page, for multi-page formats; defaults to `[element]`. */
  pages?: HTMLElement[]
}

export interface Exporter {
  export: (format: ExportFormat, options?: ExportOptions) => Promise<unknown>
  on: (event: 'export', listener: (event: ExportEvent) => void) => () => void
}

export type BrowserExportAdapterOptions = {
  capturePng?: (element: HTMLElement) => Promise<string>
  captureJpeg?: (element: HTMLElement) => Promise<string>
  /** Prints a complete HTML document (default: a hidden frame's `print()`). */
  printDocument?: (html: string) => void | Promise<void>
  /** Package / host CSS for printed pages (the editor passes its Shadow DOM styles). */
  styles?: () => string
  /** Append a timestamp to fetched image URLs so a stale cache is never captured (default true). */
  cacheBust?: boolean
  /** Catalog fonts with `source` — embedded into raster export via fontEmbedCSS. */
  fonts?: () => OpenPagesFont[]
}

export function createExporter(adapters: ExportAdapters = {}): Exporter {
  const listeners = new Set<(event: ExportEvent) => void>()

  return {
    async export(format, options = {}) {
      let result: unknown
      if (format === 'print') {
        if (!options.element) {
          throw new Error('print export requires options.element')
        }
        if (!adapters.print) {
          throw new Error('print adapter not configured')
        }
        result = await adapters.print(options.element, options.pages ?? [options.element])
      } else if (format === 'png') {
        if (!options.element) {
          throw new Error('png export requires options.element')
        }
        if (!adapters.toPng) {
          throw new Error('png adapter not configured')
        }
        result = await adapters.toPng(options.element)
      } else if (format === 'pdf') {
        if (!options.element) {
          throw new Error('pdf export requires options.element')
        }
        if (!adapters.toPdf) {
          throw new Error('pdf adapter not configured')
        }
        result = await adapters.toPdf(options.element, options.pages ?? [options.element])
      }
      const event: ExportEvent = { format, result }
      for (const listener of listeners) {
        listener(event)
      }
      return result
    },
    on(_event, listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

/** Layout size (unaffected by canvas transforms such as panel focus); the rect only as fallback. */
function elementSize(element: HTMLElement): { width: number; height: number } {
  const rect = element.getBoundingClientRect()
  return {
    width: Math.max(1, Math.round(element.offsetWidth || rect.width || element.clientWidth || 794)),
    height: Math.max(
      1,
      Math.round(element.offsetHeight || rect.height || element.clientHeight || 1123),
    ),
  }
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1]
  if (!base64) {
    throw new Error('data URL encode failed')
  }
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

/** CSS px @ 96dpi → PDF user units (1/72"). */
function cssPxToPdfPt(px: number): number {
  return (px * 72) / 96
}

/** Baseline JPEG SOF0/SOF1/SOF2 pixel size (for /Width /Height on the XObject). */
export function readJpegPixelSize(bytes: Uint8Array): { width: number; height: number } {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('not a jpeg')
  }
  let i = 2
  while (i < bytes.length - 8) {
    if (bytes[i] !== 0xff) {
      i++
      continue
    }
    const marker = bytes[i + 1]
    if (marker === undefined) break
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const hHi = bytes[i + 5]
      const hLo = bytes[i + 6]
      const wHi = bytes[i + 7]
      const wLo = bytes[i + 8]
      if (hHi === undefined || hLo === undefined || wHi === undefined || wLo === undefined) break
      return { width: (wHi << 8) | wLo, height: (hHi << 8) | hLo }
    }
    if (marker === 0xd8) {
      i += 2
      continue
    }
    if (marker === 0xd9 || marker === 0xda) break
    const lenHi = bytes[i + 2]
    const lenLo = bytes[i + 3]
    if (lenHi === undefined || lenLo === undefined) break
    i += 2 + ((lenHi << 8) | lenLo)
  }
  throw new Error('JPEG SOF not found')
}

function pdfNumber(n: number): string {
  if (Number.isInteger(n)) return String(n)
  return String(Math.round(n * 10000) / 10000)
}

export type PdfJpegPage = {
  jpeg: Uint8Array
  /** CSS page box in px; the MediaBox is in PDF points. */
  width: number
  height: number
}

/**
 * Minimal PDF-1.4 with one page per JPEG (does not use window.print). Each page's MediaBox is
 * its CSS box in points; image /Width /Height follow the JPEG SOF (e.g. css × pixelRatio).
 */
export function jpegPagesToPdfDataUrl(pages: PdfJpegPage[]): string {
  const encoder = new TextEncoder()
  const chunks: Uint8Array[] = []
  let size = 0
  const offsets: number[] = []

  const pushStr = (value: string) => {
    const bytes = encoder.encode(value)
    chunks.push(bytes)
    size += bytes.length
  }
  const writeObj = (num: number, body: string, binary?: Uint8Array) => {
    offsets[num] = size
    pushStr(`${num} 0 obj\n${body}`)
    if (binary) {
      chunks.push(binary)
      size += binary.length
      pushStr('\nendstream\nendobj\n')
    } else {
      pushStr('\nendobj\n')
    }
  }

  // 1 catalog, 2 page tree, then per page: page, content stream, image.
  const pageObj = (k: number) => 3 + k * 3
  pushStr('%PDF-1.4\n')
  writeObj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  const kids = pages.map((_, k) => `${pageObj(k)} 0 R`).join(' ')
  writeObj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`)
  pages.forEach((page, k) => {
    const { width: imgW, height: imgH } = readJpegPixelSize(page.jpeg)
    const pageW = pdfNumber(cssPxToPdfPt(Math.max(1, page.width)))
    const pageH = pdfNumber(cssPxToPdfPt(Math.max(1, page.height)))
    const content = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`
    const n = pageObj(k)
    writeObj(
      n,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Contents ${n + 1} 0 R /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> >>`,
    )
    writeObj(n + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    writeObj(
      n + 2,
      `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      page.jpeg,
    )
  })

  const count = 3 + pages.length * 3
  const xrefStart = size
  let xref = `xref\n0 ${count}\n0000000000 65535 f \n`
  for (let n = 1; n < count; n++) {
    xref += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`
  }
  xref += `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
  pushStr(xref)

  const out = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return `data:application/pdf;base64,${bytesToBase64(out)}`
}

/** Single-page PDF from one JPEG (see `jpegPagesToPdfDataUrl`). */
export function jpegBytesToPdfDataUrl(jpeg: Uint8Array, widthPx: number, heightPx: number): string {
  return jpegPagesToPdfDataUrl([{ jpeg, width: widthPx, height: heightPx }])
}

/** Editor chrome and guides: never part of an export, whatever the host CSS does. */
const CHROME_SELECTOR = [
  '.op-margin-guide',
  '.op-guide',
  '.op-snap-guide',
  '.op-resize-handle',
  '.op-text-chrome',
  '.op-selection-chrome',
  '.op-balloon-tail-handle',
  '[data-op-text-caret]',
  '[data-op-text-sel]',
].join(', ')

const isChrome = (node: Node) => node instanceof Element && node.matches(CHROME_SELECTOR)

/**
 * html-to-image rejects with a bare `Event` when an image cannot be fetched (cross-origin or
 * unreachable). Turn that into an `Error` naming the first image that cannot be fetched.
 */
async function explainCaptureFailure(element: HTMLElement, error: unknown): Promise<Error> {
  if (error instanceof Error) return error
  const sources = Array.from(
    element.querySelectorAll('img'),
    (img) => img.getAttribute('src') ?? '',
  )
  for (const src of sources) {
    if (!src || src.startsWith('data:') || src.startsWith('blob:')) continue
    try {
      const response = await fetch(src, { mode: 'cors' })
      if (!response.ok) throw new Error(String(response.status))
    } catch {
      return new Error(`Image could not be exported (cross-origin or unreachable): ${src}`)
    }
  }
  return new Error('Export failed: an image could not be loaded')
}

function cssFormatForFontSource(source: string): string {
  const s = source.toLowerCase()
  if (s.includes('woff2') || s.startsWith('data:font/woff2')) return 'woff2'
  if (s.includes('woff') || s.startsWith('data:font/woff')) return 'woff'
  if (s.includes('.otf') || s.startsWith('data:font/otf')) return 'opentype'
  if (s.includes('.ttf') || s.startsWith('data:font/ttf')) return 'truetype'
  return 'woff'
}

function escapeCssUrl(url: string): string {
  return url.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function mimeTypeForFontSource(source: string, contentType: string | null): string {
  const header = contentType?.split(';')[0]?.trim().toLowerCase()
  if (header?.startsWith('font/') || header?.startsWith('application/font')) return header
  const s = source.toLowerCase()
  if (s.includes('woff2') || s.startsWith('data:font/woff2')) return 'font/woff2'
  if (s.includes('woff') || s.startsWith('data:font/woff')) return 'font/woff'
  if (s.includes('.otf') || s.startsWith('data:font/otf')) return 'font/otf'
  if (s.includes('.ttf') || s.startsWith('data:font/ttf')) return 'font/ttf'
  return 'font/woff'
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i]
    if (byte === undefined) continue
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

const inlinedFontSourceCache = new Map<string, Promise<string>>()

/**
 * html-to-image uses `fontEmbedCSS` as-is and does not fetch remote `url()`.
 * Resolve http(s) catalog sources to `data:` so the SVG raster can paint faces.
 */
export async function inlineFontSource(source: string): Promise<string> {
  if (source.startsWith('data:')) return source
  if (!/^https?:\/\//i.test(source)) return source

  let pending = inlinedFontSourceCache.get(source)
  if (!pending) {
    pending = (async () => {
      const response = await fetch(source)
      if (!response.ok) {
        throw new Error(`font fetch failed (${response.status}): ${source}`)
      }
      const bytes = new Uint8Array(await response.arrayBuffer())
      const mime = mimeTypeForFontSource(source, response.headers.get('content-type'))
      return `data:${mime};base64,${bytesToBase64(bytes)}`
    })()
    inlinedFontSourceCache.set(source, pending)
    // Keep successes only: a failed fetch must be retried on the next export.
    const entry = pending
    entry.catch(() => {
      if (inlinedFontSourceCache.get(source) === entry) inlinedFontSourceCache.delete(source)
    })
  }
  return pending
}

/**
 * Build `@font-face` CSS for catalog entries that declare `source`.
 * html-to-image only embeds stylesheet / fontEmbedCSS faces — not FontFace API alone.
 * Prefer `fontEmbedCSSFromFontsInlined` for capture so remote sources become `data:`.
 */
export function fontEmbedCSSFromFonts(fonts: OpenPagesFont[]): string {
  const rules: string[] = []
  for (const font of fonts) {
    if (!font.source) continue
    const family = faceNameForFont(font).replace(/'/g, "\\'")
    const weight = font.weight ?? 'normal'
    const style = font.style ?? 'normal'
    const format = cssFormatForFontSource(font.source)
    rules.push(
      `@font-face { font-family: '${family}'; src: url("${escapeCssUrl(font.source)}") format('${format}'); font-weight: ${weight}; font-style: ${style}; }`,
    )
  }
  return rules.join('\n')
}

/** Like `fontEmbedCSSFromFonts`, but remote `source` URLs are fetched and inlined. */
export async function fontEmbedCSSFromFontsInlined(fonts: OpenPagesFont[]): Promise<string> {
  const rules: string[] = []
  for (const font of fonts) {
    if (!font.source) continue
    const source = await inlineFontSource(font.source)
    const family = faceNameForFont(font).replace(/'/g, "\\'")
    const weight = font.weight ?? 'normal'
    const style = font.style ?? 'normal'
    const format = cssFormatForFontSource(source)
    rules.push(
      `@font-face { font-family: '${family}'; src: url("${escapeCssUrl(source)}") format('${format}'); font-weight: ${weight}; font-style: ${style}; }`,
    )
  }
  return rules.join('\n')
}

async function captureOpts(options: BrowserExportAdapterOptions) {
  const fontEmbedCSS = await fontEmbedCSSFromFontsInlined(options.fonts?.() ?? [])
  return {
    pixelRatio: 2,
    cacheBust: options.cacheBust ?? true,
    filter: (node: HTMLElement) => !isChrome(node),
    ...(fontEmbedCSS ? { fontEmbedCSS } : {}),
  }
}

async function capture(element: HTMLElement, run: () => Promise<string>): Promise<string> {
  try {
    return await run()
  } catch (error) {
    throw await explainCaptureFailure(element, error)
  }
}

/** Page box of a page element: its inline size (copies are detached), else the layout size. */
function pageSize(element: HTMLElement): { width: number; height: number } {
  const width = Number.parseFloat(element.style.width)
  const height = Number.parseFloat(element.style.height)
  if (width > 0 && height > 0) return { width, height }
  return elementSize(element)
}

/**
 * Print document for `pages`: each page's DOM (vector text) in export mode on its own sheet,
 * with a named `@page` of the page's size; `css` styles the page markup.
 */
export function printDocumentHtml(pages: HTMLElement[], css: string): string {
  const rules: string[] = []
  const sheets: string[] = []
  pages.forEach((page, i) => {
    const { width, height } = pageSize(page)
    rules.push(`@page op-page-${i} { size: ${width}px ${height}px; margin: 0; }`)
    const copy = page.cloneNode(true) as HTMLElement
    copy.classList.add('op-exporting')
    for (const chrome of copy.querySelectorAll(CHROME_SELECTOR)) chrome.remove()
    sheets.push(`<div class="op-print-sheet" style="page: op-page-${i}">${copy.outerHTML}</div>`)
  })
  return `<!doctype html><html><head><meta charset="utf-8"><title>OpenPages</title>
<style>
${css}
${rules.join('\n')}
html, body { margin: 0; padding: 0; background: #fff; }
.op-print-sheet { break-after: page; }
.op-print-sheet:last-child { break-after: auto; }
.op-print-sheet > .op-page { position: relative; margin: 0; box-shadow: none; }
</style></head><body>${sheets.join('')}</body></html>`
}

/** Prints `html` from a hidden frame (never the host window), once its fonts are ready. */
export async function printInFrame(html: string): Promise<void> {
  const iframe = document.createElement('iframe')
  iframe.setAttribute('data-op-print-frame', '')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  document.body.appendChild(iframe)
  const frameDoc = iframe.contentDocument
  const frameWin = iframe.contentWindow
  if (!frameDoc || !frameWin) {
    iframe.remove()
    throw new Error('print frame unavailable')
  }
  frameDoc.open()
  frameDoc.write(html)
  frameDoc.close()
  await frameDoc.fonts?.ready
  await Promise.all(
    Array.from(frameDoc.images, (img) =>
      img.complete
        ? undefined
        : new Promise((resolve) => img.addEventListener('load', resolve, { once: true })),
    ),
  )
  frameWin.focus()
  frameWin.print()
  window.setTimeout(() => iframe.remove(), 500)
}

export function createBrowserExportAdapters(
  options: BrowserExportAdapterOptions = {},
): ExportAdapters {
  const fonts = options.fonts
  const capturePng =
    options.capturePng ??
    ((el: HTMLElement) => capture(el, async () => toPng(el, await captureOpts(options))))
  const captureJpeg =
    options.captureJpeg ??
    ((el: HTMLElement) =>
      capture(el, async () => toJpeg(el, { ...(await captureOpts(options)), quality: 0.92 })))
  const printDocument = options.printDocument ?? printInFrame

  return {
    print: async (element, pages = [element]) => {
      const css = [options.styles?.() ?? '', fontEmbedCSSFromFonts(fonts?.() ?? [])].join('\n')
      await printDocument(printDocumentHtml(pages, css))
    },
    toPng: (element) => capturePng(element),
    toPdf: async (element, pages = [element]) => {
      const captured: PdfJpegPage[] = []
      for (const page of pages) {
        const jpeg = dataUrlToBytes(await captureJpeg(page))
        captured.push({ jpeg, ...pageSize(page) })
      }
      return jpegPagesToPdfDataUrl(captured)
    },
  }
}
