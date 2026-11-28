#!/usr/bin/env node
// Rebuild the notched Division flashes (MC09-O02 Wildlife Protection, MC13-O02 Predator Control)
// as two shapes merged: the regular two-line felt flash's curved rocker (moosecop-early-two-line-
// flash-v1, as MC09-O01 and MC12-O01) with a box joined under its centre for DIVISION.
//
//   node library/supplied/moosecop-division-flash/compose.mjs   (then npm run library:import)
//
// The atlas drew the pair as one freehand outline with notched shoulders. Here the outline is the
// union of the two shapes, worked out exactly: the rocker's arc down to where its inner curve meets
// the box's sides, then round the box. The gold inset is the same union of the rocker's inset and
// the box's. Lettering and colours are the atlas's.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8 } from 'fflate';
import { readSnapshot, snapshotPath } from '../../../scripts/atlas-snapshot.mjs';
import { namedOutline } from '../../../scripts/outlines.mjs';
import { outlinePath } from '../../../src/shapes.js';

const HERE = dirname(fileURLToPath(import.meta.url));

// The regular two-line flash (outline-shapes/outlines.json: two-line-flash and its inner border),
// with a box hanging under its centre: the atlas's own (x 23–77, its inset 26–74), dropped to sit as
// deep as the flash's ends.
const BOX = { half: 27, bottom: 40 };
const BOX_INSET = { half: 24, bottom: 36 };
const OUTER = outlinePath({ ...namedOutline('two-line-flash'), tab: BOX });
const INNER = outlinePath({ ...namedOutline('two-line-flash-inner'), tab: BOX_INSET });
const BOTTOM = Math.max(namedOutline('two-line-flash').base, BOX.bottom) + 1;

const source = readSnapshot(await snapshotPath({}));
mkdirSync(join(HERE, 'composed'), { recursive: true });
// MC13-O02 now has its own reference-based outline and custom lettering in
// supplied/bc-fish-game-rockers; rebuilding this shared outline must not replace it.
for (const id of ['MC09-O02']) {
  const design = source.index.designs.find((d) => d.id === id);
  let svg = strFromU8(source.get(design.svgUrl));
  const scale = +/scale\(([\d.]+)\)" data-master-id="moosecop-division-notch-flash-v1"/.exec(svg)[1];
  svg = svg
    .replace(/(<path d=")[^"]*(" fill="[^"]*" data-component="shared-base-border")/, `$1${OUTER}" data-outline="two-line-flash$2`)
    .replace(/(<path d=")[^"]*(" fill="none"[^>]*data-component="shared-inset-border")/, `$1${INNER}" data-outline="two-line-flash-inner$2`)
    // The rocker's ends hang lower than the notched outline did: deepen the canvas to match.
    .replace(/viewBox="0 0 (\d+) (\d+)"/, (_m, w) => `viewBox="0 0 ${w} ${Math.ceil(BOTTOM * scale)}"`);
  if (!svg.includes(OUTER) || !svg.includes(INNER)) throw new Error(`${id}: outline not replaced`);
  writeFileSync(join(HERE, `composed/${id}.svg`), svg);
  console.log(`composed/${id}.svg: ${svg.length} bytes`);
}
