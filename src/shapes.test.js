// The outline builder (shapes.js) and the library's named outlines (library/supplied/outline-shapes).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { insetPath, outlinePath, overlap, pathPolygon } from './shapes.js'

const named = JSON.parse(readFileSync(new URL('../library/supplied/outline-shapes/outlines.json', import.meta.url), 'utf8')).outlines
const DOC = new Set(['about', 'fittedTo', 'overlap', 'patches'])
const specOf = (entry) => Object.fromEntries(Object.entries(entry).filter(([k]) => !DOC.has(k)))

test('sharp arched outlines reproduce the atlas paths they describe', () => {
  assert.equal(outlinePath({ top: 10, half: 47, arch: 7, base: 25, baseHalf: 43, sag: -8 }), 'M3 10 Q50 -4 97 10 L93 25 Q50 9 7 25 Z')
  assert.equal(outlinePath({ top: 14, half: 48, arch: 10.5, base: 44 }), 'M2 14 Q50 -7 98 14 L98 44 L2 44 Z')
  assert.equal(outlinePath({ top: 2, half: 48, base: 24 }), 'M2 2 L98 2 L98 24 L2 24 Z')
})

test('a tab hangs from the base where it crosses the curve', () => {
  const flash = { top: 25, half: 48, arch: 23.5, base: 43, baseHalf: 36, sag: -17, tab: { half: 27, bottom: 40 } }
  assert.equal(outlinePath(flash), 'M2 25 Q50 -22 98 25 L86 43 Q81.5 38.75 77 35.563 L77 40 L23 40 L23 35.563 Q18.5 38.75 14 43 Z')
})

test('rounded outlines are symmetric about their centre', () => {
  const path = outlinePath({ top: 13.65, half: 47.54, arch: 10.15, base: 85.98, baseHalf: 30.04, rTop: [1.77, 6.3], rBase: [4.85, 3.81] })
  const poly = pathPolygon(path)
  assert.ok(overlap(poly, poly.map(([x, y]) => [100 - x, y]), 0.05) > 0.999)
})

test('insets are exact for arcs, lines and semicircles', () => {
  assert.equal(insetPath({ shape: 'ellipse', cx: 50, cy: 50, rx: 48 }, 3.5), 'M5.5 50 A44.5 44.5 0 1 0 94.5 50 A44.5 44.5 0 1 0 5.5 50 Z')
  // The semicircle's field meets the raised base at sqrt(44² − 4²).
  assert.equal(insetPath({ shape: 'semicircle', cx: 0, cy: 0, r: 48 }, 4), 'M-43.818 -4 A44 44 0 0 1 43.818 -4 Z')
  // A filleted outline's inset keeps the fillets' centres: its radii shrink by the inset.
  const spec = { curve: 'arc', corners: 'arc', top: 16, half: 48, arch: 5, base: 98, baseHalf: 37, rTop: 4.7, rBase: 5 }
  assert.match(insetPath(spec, 1.8), /A2\.9 2\.9 .* A3\.2 3\.2 /)
  // An inset band has the outline's perimeter times its width, near enough (the corners differ).
  const area = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y }, 0) / 2)
  const outer = pathPolygon(outlinePath(spec), 64)
  const inner = pathPolygon(insetPath(spec, 1.8), 64)
  const perimeter = outer.reduce((s, [x, y], i) => { const [u, v] = outer[(i + 1) % outer.length]; return s + Math.hypot(u - x, v - y) }, 0)
  assert.ok(Math.abs(area(outer) - area(inner) - perimeter * 1.8) / (perimeter * 1.8) < 0.03)
})

test('every named outline still covers the literal path it was fitted to', () => {
  for (const [name, entry] of Object.entries(named)) {
    const spec = specOf(entry)
    const path = spec.inset ? insetPath(spec, spec.inset) : outlinePath(spec)
    const measured = overlap(entry.fittedTo, path, 0.05)
    assert.ok(measured >= entry.overlap - 0.002, `${name}: ${measured.toFixed(4)} < recorded ${entry.overlap}`)
    assert.ok(measured >= 0.99, `${name}: ${measured.toFixed(4)} is too loose to stand for its atlas path`)
  }
})
