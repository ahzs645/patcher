#!/usr/bin/env node
// The BC Parks dogwood patch (S31-O01) from the supplied vector package, with the flower drawn as it
// is sewn: a broad black outline behind the petals, and heavier lines in the flower's centre and the
// leaves. The package's own drawing has these as lines of a millimetre or less in nearly the cloth's
// navy, which vanish in thread.
//
//   node library/supplied/bc-parks-recreation-conservation/compose.mjs   (then npm run library:import)

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const BLACK = '#050507';
/** The width of black that shows round each petal, in the drawing's units (730 across the patch). */
const OUTLINE = 12;

let svg = readFileSync(join(HERE, 'vectors/bc-parks-recreation-conservation-outlined.svg'), 'utf8');
const swap = (pattern, by) => {
  if (!pattern.test(svg)) throw new Error(`the supplied drawing has changed: ${pattern}`);
  svg = svg.replace(pattern, by);
};

const petals = [...svg.matchAll(/<path id="petal-[\w-]+" d="([^"]+)"/g)].map((m) => m[1]);
if (petals.length !== 5) throw new Error('expected five petals');
swap(/<g id="dogwood-petals"[^>]*>/, `<g id="dogwood-outline" fill="${BLACK}" stroke="${BLACK}" stroke-width="${OUTLINE * 2}" stroke-linejoin="round">` +
  `${petals.map((d) => `<path d="${d}"/>`).join('')}</g><g id="dogwood-petals">`);
swap(/(<g id="dogwood-gold-center" stroke=")[^"]*(" stroke-width=")[^"]*/, `$1${BLACK}$24.5`);
swap(/(<path id="center-divisions"[^>]*stroke-width=")[^"]*/, '$14.5');
swap(/(<g id="dogwood-leaf-veins"[^>]*stroke-width=")[^"]*/, '$14');

mkdirSync(join(HERE, 'composed'), { recursive: true });
writeFileSync(join(HERE, 'composed/S31-O01.svg'), svg);
console.log(`composed/S31-O01.svg: ${svg.length} bytes`);
