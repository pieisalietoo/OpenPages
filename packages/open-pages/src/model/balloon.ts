import type { BalloonSection, BalloonShape } from './section'

type Pt = { x: number; y: number }
export type Inset = { top: number; right: number; bottom: number; left: number }

const f = (n: number) => Number(n.toFixed(2))
const pt = (p: Pt) => `${f(p.x)} ${f(p.y)}`

/** Padding of the text frame inside the section box, per side, in px. */
export function balloonTextInset(section: BalloonSection): Inset {
  if (section.balloonShape === 'rounded') {
    const pad = Math.max(8, section.borderWidth + 6)
    return { top: pad, right: pad, bottom: pad, left: pad }
  }
  // Ellipse: inscribed rectangle (1 − 1/√2) / 2 ≈ 14.6 %; cloud leaves room for the scallops.
  const pct = section.balloonShape === 'cloud' ? 18 : 14.6
  const x = (section.width * pct) / 100
  const y = (section.height * pct) / 100
  return { top: y, right: x, bottom: y, left: x }
}

/** Ramanujan's approximation of an ellipse perimeter. */
function ellipsePerimeter(rx: number, ry: number): number {
  return Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)))
}

/** Outline geometry shared by the body path and the tail (stroke kept inside the box). */
function outline(shape: BalloonShape, width: number, height: number, strokeWidth: number) {
  const inset = strokeWidth / 2
  const c = { x: width / 2, y: height / 2 }
  const rx = Math.max(0, width / 2 - inset)
  const ry = Math.max(0, height / 2 - inset)
  const radius = Math.min(Math.min(width, height) * 0.25, rx, ry)
  /** Scallop chord and how much the cloud base ellipse shrinks so the scallops stay inside. */
  const scallops = Math.min(20, Math.max(8, Math.round(ellipsePerimeter(rx, ry) / 40)))
  const shrink = (0.32 * ellipsePerimeter(rx, ry)) / scallops
  const base =
    shape === 'cloud' ? { rx: Math.max(1, rx - shrink), ry: Math.max(1, ry - shrink) } : { rx, ry }

  /** Where the ray from the centre in direction `d` leaves the outline. */
  function boundary(d: Pt): Pt {
    if (shape !== 'rounded') {
      const t = 1 / Math.hypot(d.x / base.rx, d.y / base.ry)
      return { x: c.x + t * d.x, y: c.y + t * d.y }
    }
    const t = Math.min(rx / Math.abs(d.x || 1e-12), ry / Math.abs(d.y || 1e-12))
    const p = { x: c.x + t * d.x, y: c.y + t * d.y }
    const kx = rx - radius
    const ky = ry - radius
    if (Math.abs(p.x - c.x) <= kx || Math.abs(p.y - c.y) <= ky) return p
    // Corner: intersect the ray with the corner circle (larger root).
    const cc = { x: c.x + Math.sign(d.x) * kx, y: c.y + Math.sign(d.y) * ky }
    const ox = c.x - cc.x
    const oy = c.y - cc.y
    const a = d.x * d.x + d.y * d.y
    const b = 2 * (ox * d.x + oy * d.y)
    const q = ox * ox + oy * oy - radius * radius
    const s = (-b + Math.sqrt(Math.max(0, b * b - 4 * a * q))) / (2 * a)
    return { x: c.x + s * d.x, y: c.y + s * d.y }
  }

  return { c, rx, ry, inset, radius, scallops, base, boundary }
}

/** SVG path of the balloon body, inset by `strokeWidth / 2` so the stroke stays in the box. */
export function balloonBodyPath(
  shape: BalloonShape,
  width: number,
  height: number,
  strokeWidth = 0,
): string {
  const o = outline(shape, width, height, strokeWidth)
  const { c } = o
  if (shape === 'ellipse') {
    const l = { x: c.x - o.rx, y: c.y }
    const r = { x: c.x + o.rx, y: c.y }
    const arc = `A ${f(o.rx)} ${f(o.ry)} 0 1 0`
    return `M ${pt(l)} ${arc} ${pt(r)} ${arc} ${pt(l)} Z`
  }
  if (shape === 'rounded') {
    const [x0, y0, x1, y1, R] = [o.inset, o.inset, width - o.inset, height - o.inset, o.radius]
    const arc = `A ${f(R)} ${f(R)} 0 0 1`
    return [
      `M ${pt({ x: x0 + R, y: y0 })}`,
      `L ${pt({ x: x1 - R, y: y0 })} ${arc} ${pt({ x: x1, y: y0 + R })}`,
      `L ${pt({ x: x1, y: y1 - R })} ${arc} ${pt({ x: x1 - R, y: y1 })}`,
      `L ${pt({ x: x0 + R, y: y1 })} ${arc} ${pt({ x: x0, y: y1 - R })}`,
      `L ${pt({ x: x0, y: y0 + R })} ${arc} ${pt({ x: x0 + R, y: y0 })} Z`,
    ].join(' ')
  }
  // Cloud: points equally spaced by arc length on the base ellipse, joined by outward arcs.
  const samples = 720
  const along: Array<{ p: Pt; s: number }> = []
  let total = 0
  for (let k = 0; k <= samples; k++) {
    const a = (2 * Math.PI * k) / samples
    const p = { x: c.x + o.base.rx * Math.cos(a), y: c.y + o.base.ry * Math.sin(a) }
    if (k > 0) {
      const prev = along[k - 1].p
      total += Math.hypot(p.x - prev.x, p.y - prev.y)
    }
    along.push({ p, s: total })
  }
  const points: Pt[] = []
  let j = 0
  for (let k = 0; k < o.scallops; k++) {
    const target = (total * k) / o.scallops
    while (along[j].s < target) j++
    points.push(along[j].p)
  }
  const parts = [`M ${pt(points[0])}`]
  for (let k = 0; k < points.length; k++) {
    const a = points[k]
    const b = points[(k + 1) % points.length]
    const r = 0.6 * Math.hypot(b.x - a.x, b.y - a.y)
    parts.push(`A ${f(r)} ${f(r)} 0 0 1 ${pt(b)}`)
  }
  return `${parts.join(' ')} Z`
}

function sectionOutline(section: BalloonSection) {
  return outline(section.balloonShape, section.width, section.height, section.borderWidth)
}

/** Point where the ray centre → tail tip leaves the body; null when the tip is inside. */
export function balloonEdgePoint(section: BalloonSection): Pt | null {
  const o = sectionOutline(section)
  const d = { x: section.tailX - o.c.x, y: section.tailY - o.c.y }
  if (d.x === 0 && d.y === 0) return null
  const edge = o.boundary(d)
  return Math.hypot(d.x, d.y) > Math.hypot(edge.x - o.c.x, edge.y - o.c.y) ? edge : null
}

/** Speech tail: open triangle base → tip → base (the body outline closes it visually). */
export function balloonTailPath(section: BalloonSection): string | null {
  const edge = balloonEdgePoint(section)
  if (!edge) return null
  const o = sectionOutline(section)
  const angle = Math.atan2(edge.y - o.c.y, edge.x - o.c.x)
  const at = (a: number) => o.boundary({ x: Math.cos(a), y: Math.sin(a) })
  const before = at(angle - 1e-3)
  const after = at(angle + 1e-3)
  const len = Math.hypot(after.x - before.x, after.y - before.y)
  const t = { x: (after.x - before.x) / len, y: (after.y - before.y) / len }
  const half = Math.min(section.width, section.height) * 0.09
  const side = (sign: number) =>
    o.boundary({ x: edge.x + sign * half * t.x - o.c.x, y: edge.y + sign * half * t.y - o.c.y })
  const tip = { x: section.tailX, y: section.tailY }
  return `M ${pt(side(-1))} L ${pt(tip)} L ${pt(side(1))}`
}

/** Thought tail: three shrinking bubbles from the body toward the tip. */
export function balloonTailBubbles(
  section: BalloonSection,
): Array<{ cx: number; cy: number; r: number }> {
  const edge = balloonEdgePoint(section)
  if (!edge) return []
  const short = Math.min(section.width, section.height)
  return [
    [0.25, 0.07],
    [0.55, 0.05],
    [0.85, 0.03],
  ].map(([at, r]) => ({
    cx: edge.x + (section.tailX - edge.x) * at,
    cy: edge.y + (section.tailY - edge.y) * at,
    r: short * r,
  }))
}
