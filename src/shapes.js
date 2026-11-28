// Patch outlines from a few named measurements.
//
// Most patches in the library are one of a handful of outlines, which the atlas and the supplied
// packages drew again and again as literal paths. This module builds them instead:
//
//   arched     A four-sided outline: a top edge between two top corners, two straight sides and a
//              base between two bottom corners. The top can be straight, a quadratic bow or a
//              circular arc; the base can bow down (a shield) or up (a rocker); the corners can be
//              sharp, rounded the atlas's way (a quadratic whose control point is the sharp corner)
//              or filleted with a circular arc. A tab can hang from the base (a division flash).
//              Shields, caps, tabs, rectangles and rockers are all this one outline.
//   semicircle The upper half of a circle on a straight base (the Parks semicircles).
//   ellipse    A circle or an ellipse, drawn as two arcs the way the atlas draws them.
//
// `inset(spec, d)` is the same outline moved inward by d at every point (the inner border of a
// two-line edge), and `outlinePath(spec)` writes either as an SVG path.
//
// Every length is in the drawing's units, y downward. A spec is plain data, so it can sit in a
// JSON profile (library/supplied/*/profiles.json) and be rebuilt identically by the import, the
// verifier, a compose script or the app. Plain JavaScript (types in shapes.d.ts): no DOM, no
// bundler, no dependencies.

const EPS = 1e-9

const fmt = (v) => {
  const r = Math.round(v * 1000) / 1000
  return Object.is(r, -0) || Math.abs(r) < 5e-4 ? '0' : String(r)
}
const pt = ([x, y]) => `${fmt(x)} ${fmt(y)}`

const add = (a, b) => [a[0] + b[0], a[1] + b[1]]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]
const mul = (a, k) => [a[0] * k, a[1] * k]
const len = (a) => Math.hypot(a[0], a[1])
const unit = (a) => mul(a, 1 / (len(a) || 1))
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
/** The inward normal of a direction, for an outline drawn clockwise on screen (y down). */
const inward = (dir) => unit([-dir[1], dir[0]])

// ---- Edges --------------------------------------------------------------------------------------
// line { type: 'L', p0, p1 } · quadratic { type: 'Q', p0, c, p1 } · circular arc { type: 'A', p0,
// p1, centre, r }, clockwise on screen from p0 to p1, never more than half a turn.

const at = (e, t) => {
  if (e.type === 'L') return lerp(e.p0, e.p1, t)
  if (e.type === 'Q') return lerp(lerp(e.p0, e.c, t), lerp(e.c, e.p1, t), t)
  const [a0, a1] = arcAngles(e)
  const a = a0 + (a1 - a0) * t
  return [e.centre[0] + e.r * Math.cos(a), e.centre[1] + e.r * Math.sin(a)]
}

const tangent = (e, t) => {
  if (e.type === 'L') return unit(sub(e.p1, e.p0))
  if (e.type === 'Q') return unit(add(mul(sub(e.c, e.p0), 2 * (1 - t)), mul(sub(e.p1, e.c), 2 * t)))
  const [a0, a1] = arcAngles(e)
  const a = a0 + (a1 - a0) * t
  return [-Math.sin(a), Math.cos(a)]
}

function arcAngles(e) {
  const a0 = Math.atan2(e.p0[1] - e.centre[1], e.p0[0] - e.centre[0])
  let a1 = Math.atan2(e.p1[1] - e.centre[1], e.p1[0] - e.centre[0])
  while (a1 < a0) a1 += 2 * Math.PI
  return [a0, a1]
}

/** The part of an edge between parameters t0 and t1 (which may run past 0 and 1). */
function part(e, t0, t1) {
  if (e.type === 'L') return { type: 'L', p0: at(e, t0), p1: at(e, t1) }
  if (e.type === 'A') return { ...e, p0: at(e, t0), p1: at(e, t1) }
  // A quadratic restricted to [t0, t1] is the quadratic through those points whose control is the
  // meeting of their tangents (the polynomial reparametrised, so exact).
  const p0 = at(e, t0)
  const p1 = at(e, t1)
  const d0 = add(mul(sub(e.c, e.p0), 2 * (1 - t0)), mul(sub(e.p1, e.c), 2 * t0))
  return { type: 'Q', p0, c: add(p0, mul(d0, (t1 - t0) / 2)), p1 }
}

/** Arc length from t0 to t1, sampled. */
function lengthOf(e, t0 = 0, t1 = 1) {
  if (e.type === 'L') return len(sub(e.p1, e.p0)) * Math.abs(t1 - t0)
  let total = 0
  let prev = at(e, t0)
  for (let i = 1; i <= 64; i++) {
    const p = at(e, t0 + ((t1 - t0) * i) / 64)
    total += len(sub(p, prev))
    prev = p
  }
  return total
}

/** The parameter a given distance in from one end (from the start when fromEnd is false). */
function trimAt(e, distance, fromEnd) {
  const total = lengthOf(e)
  if (distance <= 0) return fromEnd ? 1 : 0
  if (distance >= total) throw new Error(`a corner of ${fmt(distance)} is longer than its edge (${fmt(total)})`)
  let lo = 0
  let hi = 1
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    const l = fromEnd ? lengthOf(e, mid, 1) : lengthOf(e, 0, mid)
    if ((l > distance) === fromEnd) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** The edge moved inward by d: lines and arcs exactly; a quadratic by its end tangents (Tiller–Hanson). */
function offsetEdge(e, d) {
  if (e.type === 'L') {
    const n = mul(inward(sub(e.p1, e.p0)), d)
    return { type: 'L', p0: add(e.p0, n), p1: add(e.p1, n) }
  }
  if (e.type === 'A') {
    const r = e.r - d
    if (r <= 0) throw new Error('an inset larger than the arc it follows')
    const towards = (p) => add(e.centre, mul(unit(sub(p, e.centre)), r))
    return { type: 'A', p0: towards(e.p0), p1: towards(e.p1), centre: e.centre, r }
  }
  const t0 = tangent(e, 0)
  const t1 = tangent(e, 1)
  const p0 = add(e.p0, mul(inward(t0), d))
  const p1 = add(e.p1, mul(inward(t1), d))
  const c = lineMeet(p0, t0, p1, t1) ?? lerp(p0, p1, 0.5)
  return { type: 'Q', p0, c, p1 }
}

/** Where the line through a with direction u meets the line through b with direction v. */
function lineMeet(a, u, b, v) {
  const den = u[0] * v[1] - u[1] * v[0]
  if (Math.abs(den) < EPS) return null
  const s = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / den
  return add(a, mul(u, s))
}

/**
 * The parameters (ta on a, tb on b) where edge a, running into a corner, meets edge b, running out
 * of it. Edges may be extended past their ends to meet.
 */
function meet(a, b) {
  if (a.type === 'L' && b.type === 'L') {
    const p = lineMeet(a.p0, sub(a.p1, a.p0), b.p0, sub(b.p1, b.p0))
    if (!p) throw new Error('parallel edges have no corner')
    return [project(a, p), project(b, p)]
  }
  // One curve and a line, or two curves: walk the curve's parameter until it crosses the other edge.
  const line = b.type === 'L' ? b : a.type === 'L' ? a : null
  const curve = line === b ? a : b
  const near = line === b ? 1 : 0
  const side = line
    ? (t) => { const n = inward(sub(line.p1, line.p0)); return dot(sub(at(curve, t), line.p0), n) }
    : (t) => { const q = at(a, t); const tb = closest(b, q); return dot(sub(q, at(b, tb)), inward(tangent(b, tb))) }
  let lo = near - 0.6
  let hi = near + 0.6
  if (Math.sign(side(lo)) === Math.sign(side(hi))) {
    lo = near - 1.5
    hi = near + 1.5
  }
  if (Math.sign(side(lo)) === Math.sign(side(hi))) throw new Error('edges do not meet near their corner')
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (Math.sign(side(mid)) === Math.sign(side(lo))) lo = mid
    else hi = mid
  }
  const t = (lo + hi) / 2
  const p = at(curve, t)
  if (line) return line === b ? [t, project(b, p)] : [project(a, p), t]
  return [t, closest(b, p)]
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1]
const project = (l, p) => dot(sub(p, l.p0), sub(l.p1, l.p0)) / dot(sub(l.p1, l.p0), sub(l.p1, l.p0))

function closest(e, p) {
  let best = 0
  let bestD = Infinity
  for (let i = -40; i <= 120; i++) {
    const t = i / 80
    const dd = len(sub(at(e, t), p))
    if (dd < bestD) { bestD = dd; best = t }
  }
  let step = 1 / 80
  for (let k = 0; k < 40; k++) {
    for (const t of [best - step, best + step]) {
      const dd = len(sub(at(e, t), p))
      if (dd < bestD) { bestD = dd; best = t }
    }
    step /= 2
  }
  return best
}

/** Re-cut a closed run of edges where each meets the next, after their ends have moved. */
function reconnect(edges) {
  const cuts = edges.map(() => [0, 1])
  edges.forEach((e, i) => {
    const next = edges[(i + 1) % edges.length]
    const [ta, tb] = meet(e, next)
    cuts[i][1] = ta
    cuts[(i + 1) % edges.length][0] = tb
  })
  return edges.map((e, i) => part(e, cuts[i][0], cuts[i][1]))
}

// ---- The arched outline -------------------------------------------------------------------------

/**
 * The edges of an arched outline, clockwise from its top-left corner, and the rounding of each
 * corner (top-right, bottom-right, bottom-left, top-left).
 */
function archedEdges(spec) {
  const { cx = 50, top, half, arch = 0, base, baseHalf = half, sag = 0, curve = 'quad', tab } = spec
  if (!(half > 0) || !(baseHalf > 0) || !(base > top)) throw new Error('an arched outline needs half, baseHalf > 0 and base below top')
  const TL = [cx - half, top]
  const TR = [cx + half, top]
  const BR = [cx + baseHalf, base]
  const BL = [cx - baseHalf, base]
  let topEdge = { type: 'L', p0: TL, p1: TR }
  if (arch && curve === 'quad') topEdge = { type: 'Q', p0: TL, c: [cx, top - 2 * arch], p1: TR }
  if (arch && curve === 'arc') {
    if (arch <= 0) throw new Error('a circular top must rise')
    const r = (half * half + arch * arch) / (2 * arch)
    topEdge = { type: 'A', p0: TL, p1: TR, centre: [cx, top - arch + r], r }
  }
  const baseEdge = sag ? { type: 'Q', p0: BR, c: [cx, base + 2 * sag], p1: BL } : { type: 'L', p0: BR, p1: BL }
  const edges = [topEdge, { type: 'L', p0: TR, p1: BR }, baseEdge, { type: 'L', p0: BL, p1: TL }]
  // A pair is [along the edge into the corner, along the edge out of it], given for the right-hand
  // corners; the left-hand ones mirror it, so the outline stays symmetric.
  const swap = (r) => (Array.isArray(r) ? [r[1], r[0]] : r)
  const corners = [spec.rTop ?? 0, spec.rBase ?? 0, swap(spec.rBase ?? 0), swap(spec.rTop ?? 0)]
  return { edges, corners, tab }
}

/** The tab's run of edges, replacing the base: base to the tab, down, across, up, base again. */
function withTab(edges, corners, tab) {
  const baseEdge = edges[2]
  const right = (tab.cx ?? 50) + tab.half
  const left = (tab.cx ?? 50) - tab.half
  const tAtX = (x) => {
    let lo = 0
    let hi = 1
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2
      if (at(baseEdge, mid)[0] > x) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }
  const t0 = tAtX(right)
  const t1 = tAtX(left)
  const a = at(baseEdge, t0)
  const b = at(baseEdge, t1)
  const run = [
    part(baseEdge, 0, t0),
    { type: 'L', p0: a, p1: [right, tab.bottom] },
    { type: 'L', p0: [right, tab.bottom], p1: [left, tab.bottom] },
    { type: 'L', p0: [left, tab.bottom], p1: b },
    part(baseEdge, t1, 1),
  ]
  return {
    edges: [edges[0], edges[1], ...run, edges[3]],
    corners: [corners[0], corners[1], 0, 0, 0, 0, corners[2], corners[3]],
  }
}

function build(spec) {
  if (spec.shape === 'ellipse') return null
  if (spec.shape === 'semicircle') {
    // The upper half of a circle about (cx, cy), closed by its diameter.
    const { cx = 50, cy, r } = spec
    const left = [cx - r, cy]
    const right = [cx + r, cy]
    return {
      edges: [{ type: 'A', p0: left, p1: right, centre: [cx, cy], r }, { type: 'L', p0: right, p1: left }],
      corners: [0, 0],
    }
  }
  if (spec.shape && spec.shape !== 'arched') throw new Error(`unknown outline shape "${spec.shape}"`)
  const { edges, corners, tab } = archedEdges(spec)
  return tab ? withTab(edges, corners, tab) : { edges, corners }
}

/** The corners rounded and the outline written: quadratic corners (the atlas's) or circular fillets. */
function trace({ edges, corners }, cornerStyle) {
  const n = edges.length
  // Each edge loses `before` at its start and `after` at its end to the corners either side of it.
  const trims = edges.map((e, i) => {
    const r0 = asPair(corners[(i - 1 + n) % n])[1]
    const r1 = asPair(corners[i])[0]
    return { r0, r1 }
  })
  if (cornerStyle === 'arc') return traceFillets(edges, corners)
  const cut = edges.map((e, i) => part(e, trimAt(e, trims[i].r0, false), trimAt(e, trims[i].r1, true)))
  let d = `M${pt(cut[0].p0)}`
  cut.forEach((e, i) => {
    const next = cut[(i + 1) % n]
    // A straight last side that ends where the outline began is the closing Z's to draw.
    const closing = i === n - 1 && e.type === 'L' && len(sub(e.p1, next.p0)) <= 1e-6
    if (!closing) d += segment(e)
    const corner = edges[i].p1
    if (len(sub(e.p1, next.p0)) > 1e-6) d += ` Q${pt(corner)} ${pt(next.p0)}`
  })
  return `${d} Z`
}

const asPair = (r) => (Array.isArray(r) ? r : [r, r])

/** Circular fillets of radius r, tangent to both edges, where the corner radius is given. */
function traceFillets(edges, corners) {
  const n = edges.length
  const starts = edges.map(() => 0)
  const ends = edges.map(() => 1)
  const fillets = edges.map((e, i) => {
    const r = asPair(corners[i])[0]
    if (!r) return null
    const next = edges[(i + 1) % n]
    // The fillet's centre is r inside both edges: where their offsets by r meet.
    const [ta, tb] = meet(offsetEdge(e, r), offsetEdge(next, r))
    const centre = at(offsetEdge(e, r), ta)
    const tA = closest(e, centre)
    const tB = closest(next, centre)
    ends[i] = tA
    starts[(i + 1) % n] = tB
    return { r, to: at(next, tB) }
  })
  const cut = edges.map((e, i) => part(e, starts[i], ends[i]))
  let d = `M${pt(cut[0].p0)}`
  cut.forEach((e, i) => {
    d += segment(e)
    if (fillets[i]) d += ` A${fmt(fillets[i].r)} ${fmt(fillets[i].r)} 0 0 1 ${pt(fillets[i].to)}`
  })
  return `${d} Z`
}

function segment(e) {
  if (e.type === 'L') return ` L${pt(e.p1)}`
  if (e.type === 'Q') return ` Q${pt(e.c)} ${pt(e.p1)}`
  const [a0, a1] = arcAngles(e)
  return ` A${fmt(e.r)} ${fmt(e.r)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(e.p1)}`
}

// ---- Public -------------------------------------------------------------------------------------

/**
 * An outline as an SVG path. `spec.shape` is 'arched' (the default) or 'ellipse'.
 *
 * arched: { cx = 50, top, half, arch = 0, base, baseHalf = half, sag = 0, curve: 'quad' | 'arc',
 *           rTop = 0, rBase = 0, corners: 'quad' | 'arc', tab?: { cx = 50, half, bottom } }
 *   top / base   the y of the top and bottom corners (before rounding)
 *   half         half the width between the top corners; baseHalf, between the bottom corners
 *   arch         how far the top edge's middle rises above its corners (its sagitta)
 *   sag          how far the base's middle drops below its corners; negative bows it upward (a rocker)
 *   rTop, rBase  corner rounding: for 'quad' corners, the length cut from each edge (or [into, out of]
 *                the corner); for 'arc' corners, the fillet radius
 * semicircle: { cx = 50, cy, r }   cy is the diameter's y; the arc rises above it
 * ellipse: { cx, cy, rx, ry = rx }
 */
export function outlinePath(spec) {
  if (spec.shape === 'ellipse') return ellipsePath(spec)
  if (spec.shape === 'semicircle') return trace(build(spec), 'quad')
  return trace(build(spec), spec.corners ?? 'quad')
}

/** The outline moved inward by d at every point: the inner edge of a border band of width d. */
export function insetPath(spec, d) {
  if (spec.shape === 'ellipse') {
    const ry = (spec.ry ?? spec.rx) - d
    return ellipsePath({ ...spec, rx: spec.rx - d, ry })
  }
  const { edges, corners } = build(spec)
  const moved = reconnect(edges.map((e) => offsetEdge(e, d)))
  const style = spec.shape === 'semicircle' ? 'quad' : spec.corners ?? 'quad'
  // Fillets shrink by the inset; quadratic corner cuts keep their proportion to the edge.
  const shrunk = corners.map((r) => (style === 'arc' ? Math.max(asPair(r)[0] - d, 0) : r))
  return trace({ edges: moved, corners: shrunk }, style)
}

function ellipsePath({ cx, cy, rx, ry = rx }) {
  const r = `${fmt(rx)} ${fmt(ry)}`
  return `M${pt([cx - rx, cy])} A${r} 0 1 0 ${pt([cx + rx, cy])} A${r} 0 1 0 ${pt([cx - rx, cy])} Z`
}

/** A polygon through the outline, for measuring (area, overlap) rather than drawing. */
export function outlinePolygon(spec, steps = 24) {
  if (spec.shape === 'ellipse') {
    const { cx, cy, rx, ry = rx } = spec
    return Array.from({ length: steps * 8 }, (_, i) => {
      const a = (i / (steps * 8)) * 2 * Math.PI
      return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]
    })
  }
  return pathPolygon(outlinePath(spec), steps)
}

/**
 * A polygon through an SVG path's first subpath, for absolute or relative M, L, H, V, Q, C, A and Z.
 * Used to compare a generated outline with the literal path it replaces.
 */
export function pathPolygon(d, steps = 24) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? []
  const pts = []
  let i = 0
  let cmd = ''
  let cur = [0, 0]
  let start = [0, 0]
  const num = () => Number(tokens[i++])
  const sampleQ = (p0, c, p1) => { for (let k = 1; k <= steps; k++) pts.push(at({ type: 'Q', p0, c, p1 }, k / steps)) }
  const sampleC = (p0, c1, c2, p1) => {
    for (let k = 1; k <= steps; k++) {
      const t = k / steps
      const u = 1 - t
      pts.push([u ** 3 * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t ** 3 * p1[0],
        u ** 3 * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * p1[1]])
    }
  }
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++]
    const rel = cmd === cmd.toLowerCase()
    const o = rel ? cur : [0, 0]
    switch (cmd.toUpperCase()) {
      case 'M': cur = add(o, [num(), num()]); start = cur; if (pts.length) return pts; pts.push(cur); cmd = rel ? 'l' : 'L'; break
      case 'L': cur = add(o, [num(), num()]); pts.push(cur); break
      case 'H': cur = [rel ? cur[0] + num() : num(), cur[1]]; pts.push(cur); break
      case 'V': cur = [cur[0], rel ? cur[1] + num() : num()]; pts.push(cur); break
      case 'Q': { const c = add(o, [num(), num()]); const p = add(o, [num(), num()]); sampleQ(cur, c, p); cur = p; break }
      case 'C': { const c1 = add(o, [num(), num()]); const c2 = add(o, [num(), num()]); const p = add(o, [num(), num()]); sampleC(cur, c1, c2, p); cur = p; break }
      case 'A': {
        const rx = num(); const ry = num(); const rot = num(); const large = num(); const sweep = num()
        const p = add(o, [num(), num()])
        for (const q of sampleArc(cur, p, rx, ry, rot, large, sweep, steps * 2)) pts.push(q)
        cur = p
        break
      }
      case 'Z': cur = start; return pts
      default: throw new Error(`unsupported path command ${cmd}`)
    }
  }
  return pts
}

// The SVG arc's endpoint parameterisation, converted to its centre (SVG 1.1, appendix F.6.5).
function sampleArc(p0, p1, rx, ry, rotDeg, large, sweep, steps) {
  const phi = (rotDeg * Math.PI) / 180
  const cos = Math.cos(phi)
  const sin = Math.sin(phi)
  const dx = (p0[0] - p1[0]) / 2
  const dy = (p0[1] - p1[1]) / 2
  const x1 = cos * dx + sin * dy
  const y1 = -sin * dx + cos * dy
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
  if (lambda > 1) { rx *= Math.sqrt(lambda); ry *= Math.sqrt(lambda) }
  const sign = large === sweep ? -1 : 1
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
  const coef = sign * Math.sqrt(Math.max(0, num / (rx * rx * y1 * y1 + ry * ry * x1 * x1)))
  const cxp = (coef * rx * y1) / ry
  const cyp = (-coef * ry * x1) / rx
  const cx = cos * cxp - sin * cyp + (p0[0] + p1[0]) / 2
  const cy = sin * cxp + cos * cyp + (p0[1] + p1[1]) / 2
  const angle = (u, v) => Math.atan2(u[0] * v[1] - u[1] * v[0], dot(u, v))
  const t1 = angle([1, 0], [(x1 - cxp) / rx, (y1 - cyp) / ry])
  let dt = angle([(x1 - cxp) / rx, (y1 - cyp) / ry], [(-x1 - cxp) / rx, (-y1 - cyp) / ry])
  if (!sweep && dt > 0) dt -= 2 * Math.PI
  if (sweep && dt < 0) dt += 2 * Math.PI
  return Array.from({ length: steps }, (_, k) => {
    const t = t1 + (dt * (k + 1)) / steps
    return [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos]
  })
}

/**
 * How closely two outlines agree: the area they share over the area either covers (1 is identical),
 * measured on a grid of the given cell size in drawing units.
 */
export function overlap(a, b, cell = 0.1) {
  const polys = [a, b].map((p) => (typeof p === 'string' ? pathPolygon(p) : p))
  const xs = polys.flat().map((p) => p[0])
  const ys = polys.flat().map((p) => p[1])
  const x0 = Math.min(...xs)
  const y0 = Math.min(...ys)
  const cols = Math.ceil((Math.max(...xs) - x0) / cell) + 1
  const rows = Math.ceil((Math.max(...ys) - y0) / cell) + 1
  let both = 0
  let either = 0
  for (let r = 0; r < rows; r++) {
    const y = y0 + (r + 0.5) * cell
    const spans = polys.map((poly) => crossings(poly, y))
    for (let c = 0; c < cols; c++) {
      const x = x0 + (c + 0.5) * cell
      const inA = inside(spans[0], x)
      const inB = inside(spans[1], x)
      if (inA && inB) both++
      if (inA || inB) either++
    }
  }
  return either ? both / either : 1
}

function crossings(poly, y) {
  const xs = []
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i]
    const [bx, by] = poly[(i + 1) % poly.length]
    if ((ay <= y) !== (by <= y)) xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay))
  }
  return xs.sort((p, q) => p - q)
}

function inside(xs, x) {
  let n = 0
  for (const v of xs) if (v < x) n++
  return n % 2 === 1
}
