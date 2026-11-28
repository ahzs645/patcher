#!/usr/bin/env node
// Build the Fish Culturist / BC Environment shoulder patch from the BC Environment compact shield.
//
//   node library/supplied/bc-environment-fish-culturist/compose.mjs   (then npm run library:import)
//
// The photograph (source/reference.jpg, 400 × 300, against a ruler) shows the compact shield that
// MC30-O01 draws for the Conservation Officer Service, in green cloth with white thread: the same
// outline (outline-shapes/outlines.json: compact-co-shield), boxed arms, and BC with the flag over
// Environment. So this starts from MC30-O01's drawing (../bc-co-environment-flag/composed) and
//
//   - recolours it: the field to the photograph's green, the thread and edge to white;
//   - sets the heading, "Fish Culturist", on the arc MC30-O01's heading follows (its circle fitted
//     to that heading's letters), in TeX Gyre Heros Bold, 7.0 units high and as long as the
//     photograph's: 74.5 % of the patch's width;
//   - sets BC in a sans-serif (TeX Gyre Heros) where MC30-O01 has a serif, as the photograph shows.
//
// Everything below the heading is MC30-O01's; the photograph is too small to check its proportions.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arc, face, line, trackingFor } from '../lettering/lettering.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ID = 'fish-culturist';
const base = readFileSync(join(HERE, '../bc-co-environment-flag/composed/MC30-O01.svg'), 'utf8');

// Colours: the field is the photograph's median green (#264c47 under warm light, uncalibrated);
// the thread is white.
const FIELD = { from: '#17233a', to: '#264c47' };
const THREAD = { from: '#e9e7dc', to: '#f4f5f2' };

// MC30-O01's heading: each letter's baseline point and turn. Fit the circle they stand on.
const HEADING = /<g data-caption="Conservation Officer">([\s\S]*?)<\/g>/;
const heading = HEADING.exec(base)?.[1];
if (!heading) throw new Error('MC30-O01: the heading was not found');
const letters = [...heading.matchAll(/translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)/g)]
  .map((m) => ({ x: +m[1], y: +m[2], a: (+m[3] * Math.PI) / 180 }));
// A letter at angle a on a circle about (cx, cy) of radius r stands at (cx + r sin a, cy − r cos a):
// x and y are linear in (cx, cy, r), so least squares over both coordinates solves it.
function fitCircle(points) {
  const rows = points.flatMap(({ x, y, a }) => [[1, 0, Math.sin(a), x], [0, 1, -Math.cos(a), y]]);
  const ata = [0, 1, 2].map((i) => [0, 1, 2].map((j) => rows.reduce((s, r) => s + r[i] * r[j], 0)));
  const atb = [0, 1, 2].map((i) => rows.reduce((s, r) => s + r[i] * r[3], 0));
  // Gaussian elimination on the 3 × 3 normal equations.
  const m = ata.map((row, i) => [...row, atb[i]]);
  for (let i = 0; i < 3; i++) {
    for (let k = i + 1; k < 3; k++) {
      const f = m[k][i] / m[i][i];
      for (let j = i; j < 4; j++) m[k][j] -= f * m[i][j];
    }
  }
  const v = [0, 0, 0];
  for (let i = 2; i >= 0; i--) v[i] = (m[i][3] - m[i].slice(i + 1, 3).reduce((s, c, j) => s + c * v[i + 1 + j], 0)) / m[i][i];
  return { cx: v[0], cy: v[1], radius: v[2] };
}
const circle = fitCircle(letters);

// The patch is 98 units wide in the master (the outline's 96 plus its 2-unit edge).
const WIDTH = 98;
const CAP = 7.0;
const bold = face('heros-bold');
const TEXT = 'Fish Culturist';
const tracking = trackingFor(bold, TEXT, CAP, 0.745 * WIDTH);
const title = arc(bold, TEXT, { ...circle, capHeight: CAP, fill: THREAD.to, tracking })
  .replace(`<g data-caption="${TEXT}">`, `<g data-caption="${TEXT}" data-face="heros-bold">`);

// BC is a sans-serif on this patch, as in the ministry's BC Environment mark (PofBC's BC Environment
// collection sets it in Helvetica), where MC30-O01 has a serif. Same baseline, height and centre:
// MC30-O01's two letters stand on y = 83 about x = 45, 643 font units tall at 0.01389728.
const BC = /<g data-caption="BC">[\s\S]*?<\/g>/;
if (!BC.test(base)) throw new Error('MC30-O01: the BC caption was not found');
const bc = line(face('heros-regular'), 'BC', { x: 45, y: 83, capHeight: 643 * 0.01389728, fill: THREAD.to })
  .replace('<g data-caption="BC">', '<g data-caption="BC" data-face="heros-regular">');

const recolour = (svg) => svg.replaceAll(FIELD.from, FIELD.to).replaceAll(THREAD.from, THREAD.to);
const svg = recolour(base)
  .replace(HEADING, title)
  .replace(BC, bc)
  .replace(/data-master-id="[^"]+"/, 'data-master-id="bc-environment-fish-culturist-v1"')
  .replace(/ data-master-geometry-hash="[^"]+"/, '')
  .replace(/<title>[\s\S]*?<\/title>/, '<title>Fish Culturist / BC Environment — compact shield</title>')
  .replace(/<desc>[\s\S]*?<\/desc>/, '<desc>Green compact shield with a white merrowed edge: Fish Culturist ' +
    'on the upper arc, the provincial arms in a rounded frame, and BC with the flag over Environment. Built from ' +
    'the Conservation Officer / BC Environment shield (MC30-O01) for its outline, arms and footer, recoloured and ' +
    'retitled from a 400 × 300 photograph; the heading face (TeX Gyre Heros Bold) and colours are approximate.</desc>')
  .replace(/<metadata>[\s\S]*?<\/metadata>/, '');

if (svg.includes(FIELD.from) || svg.includes(THREAD.from)) throw new Error('a colour was not replaced');
mkdirSync(join(HERE, 'composed'), { recursive: true });
writeFileSync(join(HERE, `composed/${ID}.svg`), svg);
console.log(`composed/${ID}.svg: ${svg.length} bytes; heading arc centre (${circle.cx.toFixed(2)}, ${circle.cy.toFixed(2)}) radius ${circle.radius.toFixed(2)}`);
