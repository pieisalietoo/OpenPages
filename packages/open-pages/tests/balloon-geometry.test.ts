import { describe, expect, it } from 'vitest'
import {
  balloonBodyPath,
  balloonEdgePoint,
  balloonTailBubbles,
  balloonTailPath,
  balloonTextInset,
} from '../src/model/balloon'
import { createDocument } from '../src/model/document'
import { addBalloonSection, type BalloonSection, type BalloonShape } from '../src/model/section'

function balloon(
  over: Partial<Pick<BalloonSection, 'width' | 'height' | 'tailX' | 'tailY' | 'borderWidth'>> & {
    shape?: BalloonShape
    style?: BalloonSection['balloonStyle']
  } = {},
): BalloonSection {
  const page = createDocument({ title: 'G' }).pages[0]
  const section = addBalloonSection(page, {
    x: 0,
    y: 0,
    width: over.width ?? 200,
    height: over.height ?? 100,
    content: 'x',
    balloonStyle: over.style ?? 'speech',
    balloonShape: over.shape ?? 'ellipse',
    tailX: over.tailX ?? 100,
    tailY: over.tailY ?? 160,
  })
  if (over.borderWidth !== undefined) section.borderWidth = over.borderWidth
  return section
}

type Pt = { x: number; y: number }

/** Points along an SVG path made of M / L / A (circular arcs) / Z commands. */
function samplePath(d: string): Pt[] {
  const tokens = d.match(/[MLAZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []
  const points: Pt[] = []
  let i = 0
  let cur: Pt = { x: 0, y: 0 }
  const num = () => Number(tokens[i++])
  while (i < tokens.length) {
    const cmd = tokens[i++]
    if (cmd === 'M' || cmd === 'L') {
      cur = { x: num(), y: num() }
      points.push(cur)
    } else if (cmd === 'A') {
      const rx = num()
      const ry = num()
      i += 1 // rotation
      const large = num()
      const sweep = num()
      const end = { x: num(), y: num() }
      points.push(...sampleArc(cur, end, rx, ry, large === 1, sweep === 1))
      cur = end
    }
  }
  return points
}

/** Endpoint → centre parametrization (SVG spec F.6.5), no rotation. */
function sampleArc(a: Pt, b: Pt, rx0: number, ry0: number, large: boolean, sweep: boolean): Pt[] {
  let rx = rx0
  let ry = ry0
  const x1 = (a.x - b.x) / 2
  const y1 = (a.y - b.y) / 2
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
  if (lambda > 1) {
    rx *= Math.sqrt(lambda)
    ry *= Math.sqrt(lambda)
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den))
  const cx1 = (k * rx * y1) / ry
  const cy1 = (-k * ry * x1) / rx
  const cx = cx1 + (a.x + b.x) / 2
  const cy = cy1 + (a.y + b.y) / 2
  const t0 = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx)
  let dt = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - t0
  if (sweep && dt < 0) dt += 2 * Math.PI
  if (!sweep && dt > 0) dt -= 2 * Math.PI
  return Array.from({ length: 33 }, (_, n) => {
    const t = t0 + (dt * n) / 32
    return { x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) }
  })
}

const within = (points: Pt[], w: number, h: number) =>
  points.every((p) => p.x >= -0.01 && p.y >= -0.01 && p.x <= w + 0.01 && p.y <= h + 0.01)

describe('R7.2 balloon geometry', () => {
  it('text inset per shape', () => {
    expect(balloonTextInset(balloon({ shape: 'ellipse' }))).toEqual({
      top: 14.6,
      right: 29.2,
      bottom: 14.6,
      left: 29.2,
    })
    expect(balloonTextInset(balloon({ shape: 'cloud' }))).toEqual({
      top: 18,
      right: 36,
      bottom: 18,
      left: 36,
    })
    expect(balloonTextInset(balloon({ shape: 'rounded', borderWidth: 1 }))).toEqual({
      top: 8,
      right: 8,
      bottom: 8,
      left: 8,
    })
    expect(balloonTextInset(balloon({ shape: 'rounded', borderWidth: 4 })).top).toBe(10)
  })

  it('edge point lies on the ellipse in the four cardinal directions', () => {
    const cases: Array<[number, number, Pt]> = [
      [100, 300, { x: 100, y: 99 }],
      [100, -200, { x: 100, y: 1 }],
      [500, 50, { x: 199, y: 50 }],
      [-300, 50, { x: 1, y: 50 }],
    ]
    for (const [tailX, tailY, expected] of cases) {
      const p = balloonEdgePoint(balloon({ tailX, tailY }))
      expect(p?.x).toBeCloseTo(expected.x, 5)
      expect(p?.y).toBeCloseTo(expected.y, 5)
    }
  })

  it('no tail when the tip is inside the body', () => {
    const inside = balloon({ tailX: 110, tailY: 60 })
    expect(balloonEdgePoint(inside)).toBeNull()
    expect(balloonTailPath(inside)).toBeNull()
    expect(balloonTailBubbles({ ...inside, balloonStyle: 'thought' })).toEqual([])
  })

  it('speech tail: triangle tip at (tailX, tailY), base about 2 × 9 % of the short side', () => {
    const d = balloonTailPath(balloon({ tailX: 100, tailY: 160 }))
    if (!d) throw new Error('expected a tail')
    const [p1, tip, p2] = samplePath(d)
    expect(tip).toEqual({ x: 100, y: 160 })
    expect(Math.hypot(p1.x - p2.x, p1.y - p2.y)).toBeCloseTo(18, 0)
  })

  it('thought tail: three bubbles toward the tip with decreasing radii', () => {
    const bubbles = balloonTailBubbles(balloon({ style: 'thought', tailX: 100, tailY: 199 }))
    const r6 = (n: number) => Number(n.toFixed(6))
    expect(bubbles.map((b) => r6(b.r))).toEqual([7, 5, 3])
    // Edge (100, 99) → tip (100, 199) at 25 / 55 / 85 %.
    expect(bubbles.map((b) => [r6(b.cx), r6(b.cy)])).toEqual([
      [100, 124],
      [100, 154],
      [100, 184],
    ])
  })

  it('cloud scallop count clamps to 8..20', () => {
    const arcs = (w: number, h: number) => (balloonBodyPath('cloud', w, h).match(/A/g) ?? []).length
    expect(arcs(40, 30)).toBe(8)
    expect(arcs(200, 100)).toBe(12)
    expect(arcs(1000, 800)).toBe(20)
  })

  it('every body path stays within the section box', () => {
    for (const shape of ['ellipse', 'rounded', 'cloud'] as const) {
      for (const [w, h, sw] of [
        [160, 80, 2],
        [300, 120, 4],
        [60, 200, 0],
      ]) {
        const points = samplePath(balloonBodyPath(shape, w, h, sw))
        expect([shape, w, h, points.length > 4 && within(points, w, h)]).toEqual([
          shape,
          w,
          h,
          true,
        ])
      }
    }
  })
})
