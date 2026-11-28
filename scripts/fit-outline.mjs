#!/usr/bin/env node
// Fit an outline spec (src/shapes.js) to a literal path: the parameters that maximise their overlap.
//
//   node scripts/fit-outline.mjs '<path d>' '<spec JSON>' [names to fit, comma-separated]
//
// The spec gives the starting values; only the named parameters move (all numeric ones by default,
// and the halves of a [into, out of] corner pair separately as rTop.0, rTop.1). Prints the fitted spec,
// its path and the overlap. Used to turn the atlas's literal outlines into named measurements; also
// importable (fitOutline) for compose scripts that fit a measured shape.

import { outlinePath, overlap } from '../src/shapes.js';

const get = (spec, name) => name.split('.').reduce((o, k) => o?.[k], spec);
function set(spec, name, value) {
  const keys = name.split('.');
  const out = structuredClone(spec);
  let o = out;
  for (const k of keys.slice(0, -1)) o = o[k];
  o[keys.at(-1)] = value;
  return out;
}

/** Nelder–Mead over the named parameters; returns { spec, path, overlap }. */
export function fitOutline(target, start, names, { iterations = 600, cell = 0.1 } = {}) {
  const score = (values) => {
    let spec = start;
    names.forEach((name, i) => { spec = set(spec, name, values[i]); });
    try {
      return 1 - overlap(target, outlinePath(spec), cell);
    } catch {
      return 1;
    }
  };
  let simplex = [names.map((n) => get(start, n))];
  names.forEach((_, i) => {
    const v = [...simplex[0]];
    v[i] += Math.max(Math.abs(v[i]) * 0.05, 0.5);
    simplex.push(v);
  });
  let scores = simplex.map(score);
  for (let it = 0; it < iterations; it++) {
    const order = scores.map((s, i) => i).sort((a, b) => scores[a] - scores[b]);
    simplex = order.map((i) => simplex[i]);
    scores = order.map((i) => scores[i]);
    if (scores.at(-1) - scores[0] < 1e-7) break;
    const centroid = names.map((_, j) => simplex.slice(0, -1).reduce((s, v) => s + v[j], 0) / names.length);
    const worst = simplex.at(-1);
    const along = (k) => centroid.map((c, j) => c + k * (worst[j] - c));
    const r = along(-1);
    const sr = score(r);
    if (sr < scores[0]) {
      const e = along(-2);
      const se = score(e);
      [simplex[names.length], scores[names.length]] = se < sr ? [e, se] : [r, sr];
    } else if (sr < scores.at(-2)) {
      [simplex[names.length], scores[names.length]] = [r, sr];
    } else {
      const c = along(0.5);
      const sc = score(c);
      if (sc < scores.at(-1)) [simplex[names.length], scores[names.length]] = [c, sc];
      else {
        simplex = simplex.map((v, i) => (i === 0 ? v : v.map((x, j) => simplex[0][j] + 0.5 * (x - simplex[0][j]))));
        scores = simplex.map(score);
      }
    }
  }
  const best = scores.indexOf(Math.min(...scores));
  let spec = start;
  names.forEach((name, i) => { spec = set(spec, name, Math.round(simplex[best][i] * 100) / 100); });
  const path = outlinePath(spec);
  return { spec, path, overlap: overlap(target, path, cell / 2) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [target, specText, namesText] = process.argv.slice(2);
  const start = JSON.parse(specText);
  const names = namesText ? namesText.split(',') : Object.keys(start).filter((k) => typeof start[k] === 'number');
  console.log(JSON.stringify(fitOutline(target, start, names), null, 1));
}
