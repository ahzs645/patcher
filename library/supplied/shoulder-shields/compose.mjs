#!/usr/bin/env node
// Two shoulder shields built from a few symmetric curves and set lettering: Conservation Officer with
// the gold edge (MC36-O01) and the Parks hikers shield (S29-O03).
//
//   node library/supplied/shoulder-shields/compose.mjs   (then npm run library:import)
//
// Every outline is one half, mirrored about its axis. Each caption is one line of type, evenly spaced
// on an even arc. The province's arms are the atlas's own colour drawing (../provincial-arms).

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8 } from 'fflate';
import { readSnapshot, snapshotPath } from '../../../scripts/atlas-snapshot.mjs';
import { modernArms } from '../provincial-arms/arms.mjs';
import { ellipsePoints, face, fitted, lengthOf } from '../lettering/lettering.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const condensed = face('roboto-condensed-bold');
const n = (v) => Number(v.toFixed(2)).toString();

const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}"${more}/>`;
const poly = (points, fill, more) => path(`M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`, fill, more);
const stroke = (d, colour, width) =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const ellipse = (cx, cy, rx, ry, fill) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;

/** An outline from its right half, mirrored: a start on the axis, then cubic curves [c1, c2, end] as [out from the axis, y]. */
function mirrored(axis, startY, curves) {
  const right = ([x, y]) => `${n(axis + x)} ${n(y)}`;
  const left = ([x, y]) => `${n(axis - x)} ${n(y)}`;
  const ends = [[0, startY], ...curves.map((c) => c[2])];
  const back = curves.map(([a, b], i) => `C${left(b)} ${left(a)} ${left(ends[i])}`).reverse();
  return `M${right([0, startY])}${curves.map((c) => `C${c.map(right).join(' ')}`).join('')}${back.join('')}Z`;
}
/** A caption centred on its baseline, set `wide` along it. */
const centred = (text, points, wide, options) => {
  const middle = lengthOf(points) / 2;
  return fitted(condensed, text, { points, from: middle - wide / 2, to: middle + wide / 2, ...options });
};

const patch = (id, width, height, title, desc, body) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img"><title>${title}</title><desc>${desc}</desc>${body}</svg>`;
  mkdirSync(join(HERE, 'composed'), { recursive: true });
  writeFileSync(join(HERE, `composed/${id}.svg`), svg);
  console.log(`composed/${id}.svg: ${svg.length} bytes`);
};

/** The atlas's own drawing of a patch, from the pinned snapshot. */
const source = readSnapshot(await snapshotPath({}));
const atlasDrawing = (id) => strFromU8(source.get(source.index.designs.find((d) => d.id === id).svgUrl));

// ---------------------------------------------------------------- MC36-O01, Conservation Officer
{
  const NAVY = '#24222f', GOLD = '#f2c230', LETTER = '#ecd05a';
  const AXIS = 474, EDGE = 27;
  // The middle of the merrowed edge: a bowed top, round shoulders, a waist, round hips and a point.
  const outline = mirrored(AXIS, 24, [
    [[165, 24], [300, 62], [402, 116]],
    [[462, 148], [468, 206], [438, 252]],
    [[402, 308], [310, 362], [310, 470]],
    [[310, 560], [402, 596], [402, 706]],
    [[402, 802], [354, 860], [262, 892]],
    [[176, 922], [104, 938], [0, 984]],
  ]);
  // Both captions stand on arcs about the same axis.
  const top = ellipsePoints(AXIS, 838, 674, 674, -45, 45);
  const foot = ellipsePoints(AXIS, 262, 620, 620, 225, 135);
  const letters = { capHeight: 72, fill: LETTER, tracking: 9, weight: 3 };
  // The stag is sewn tan with gold antlers and hooves, and the ribbon is plain.
  const colours = {
    '#000': NAVY, '#fc0': '#c8a04a', '#d4aa00': '#a5803a', '#fb0': '#c8a04a', '#d40000': '#b92b34', '#a00': '#b92b34', '#9000cc': '#403c88', '#00247d': '#403c88',
    '#00cf00': '#2f7d4c', '#fff': '#f3f1eb', '#e6e6e6': '#f3f1eb', '#e5e5e5': '#f3f1eb', '#ccc': '#f3f1eb', '#b3b3b3': '#d9d7d2', '#b2b2b2': '#d9d7d2',
  };
  const arms = modernArms(atlasDrawing('MC36-O01'), { colours, motto: '', stag: { coat: '#b48f74', shade: '#a37e64', horn: '#c8a04a' } });
  patch('MC36-O01', 948, 1000, 'Conservation Officer / British Columbia — gold edge',
    'Navy shoulder patch with a gold merrowed edge, the province’s arms in colour, CONSERVATION OFFICER following the top edge and BRITISH COLUMBIA the foot.',
    path(outline, NAVY, ` stroke="${GOLD}" stroke-width="${EDGE}" stroke-linejoin="round" data-role="border"`) +
    centred('CONSERVATION OFFICER', top, 800, letters) +
    centred('BRITISH COLUMBIA', foot, 716, letters) +
    `<g data-role="crest" transform="translate(241 234) scale(2.38 2.2)">${arms}</g>`);
}

// ---------------------------------------------------------------- S29-O03, Parks hikers
{
  const NAVY = '#26263f', TAN = '#d2914a', SKY = '#6fb6f0', WHITE = '#f6f6f8';
  const POPLAR = '#14b08a', BARK = '#7c6b46', FOREST = '#168a68', LAKE = '#1744cf', MEADOW = '#22bd63';
  const RED = '#cf2634', AMBER = '#f2ab22', TRAIL = '#7a5c36';
  // The shield about its axis: (half width, y) at the top corner, then the side's curve down to the foot.
  const shield = (axis, topY, half, shoulder, corner, sideY, c1, c2, footHalf, footY, tip) => {
    const side = (s) => [
      `${n(axis + s * half)} ${sideY}`, `${n(axis + s * c1[0])} ${c1[1]}`, `${n(axis + s * c2[0])} ${c2[1]}`, `${n(axis + s * footHalf)} ${footY}`,
    ];
    const [r0, r1, r2, r3] = side(1);
    const [l0, l1, l2, l3] = side(-1);
    const sh = half - corner;
    return `M${axis} ${topY}Q${n(axis + sh * 0.55)} ${topY + 2} ${n(axis + sh)} ${shoulder}Q${n(axis + half)} ${n(shoulder + corner * 0.35)} ${r0}` +
      `C${r1} ${r2} ${r3}Q${axis} ${tip} ${l3}C${l2} ${l1} ${l0}Q${n(axis - half)} ${n(shoulder + corner * 0.35)} ${n(axis - sh)} ${shoulder}Q${n(axis - sh * 0.55)} ${topY + 2} ${axis} ${topY}Z`;
  };
  const AXIS = 260;
  const outer = shield(AXIS, 3, 241, 31, 36, 78, [232, 234], [134, 428], 17, 516, 531);
  const field = shield(AXIS, 22, 221, 50, 26, 74, [211, 230], [118, 414], 11, 497, 508);
  const frame = shield(AXIS, 140, 191, 165, 20, 188, [162, 300], [80, 408], 11, 474, 487);
  const view = shield(AXIS, 152, 180, 176, 9, 187, [150, 296], [70, 400], 6, 463, 474);

  // PARKS: the atlas's own slab letters, evenly spaced on a circle concentric with the rule under them.
  const letters = [...atlasDrawing('S29-O03').matchAll(/<path d="([^"]+)" fill="#182538" transform="translate\([^)]*\) rotate\([^)]*\) scale\([^)]*\) translate\((-[\d.]+) 0\)"/g)];
  if (letters.length !== 5) throw new Error('S29-O03: expected the five letters of PARKS');
  const RULE = 742, CENTRE = 126 + RULE, BASELINE = RULE + 15, SPACE = 1;
  const scale = 63 / 1493;
  const advances = letters.map(([, , shift]) => -2 * Number(shift) * scale);
  let along = -(advances.reduce((sum, wide) => sum + wide, 0) + SPACE * 4) / 2;
  const parks = letters.map(([, d, shift], i) => {
    const turn = (along + advances[i] / 2) / BASELINE;
    along += advances[i] + SPACE;
    return `<path d="${d}" fill="${NAVY}" transform="translate(${n(AXIS + BASELINE * Math.sin(turn))} ${n(CENTRE - BASELINE * Math.cos(turn))}) ` +
      `rotate(${n((turn * 180) / Math.PI)}) scale(${scale.toFixed(5)} ${(-scale).toFixed(5)}) translate(${shift} 0)"/>`;
  }).join('');

  const hiker = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">` + [
    // Boots, trousers, pack, shirt, head: each on top of the one before.
    path('M-7 86L8 86L8 92L-10 92ZM10 86L22 87L27 94L9 93Z', NAVY),
    path('M-3 46H16L23 88H11L6 60L5 88H-7L-6 64Z', WHITE, ` stroke="${NAVY}" stroke-width="2.4" stroke-linejoin="round"`),
    path('M8 4L26 9L27 28L18 32L10 22Z', NAVY),
    path('M-9 18L-2 5H8L17 22L18 46L1 48L-6 31Z', RED, ` stroke="${NAVY}" stroke-width="1.6" stroke-linejoin="round"`),
    path('M-7 -8Q-2 -13 5 -9L7 4H-5Z', WHITE, ` stroke="${NAVY}" stroke-width="1.6" stroke-linejoin="round"`),
  ].join('') + '</g>';
  const flower = (x, y, r) => `<path d="${[0, 1, 2, 3].map((k) => {
    const a = ((k + 0.5) * Math.PI) / 4;
    return `M${n(x - r * Math.cos(a))} ${n(y - r * Math.sin(a))}L${n(x + r * Math.cos(a))} ${n(y + r * Math.sin(a))}`;
  }).join('')}" fill="none" stroke="${RED}" stroke-width="5" stroke-linecap="round"/>`;
  /** A mountain at (x, y): one slope both sides, with lines of snow of one width below its peak. */
  const SLOPE = 0.72;
  const mountain = (x, y, half, lines) => {
    const down = (h) => h * SLOPE;
    return poly([[x, y], [x + half, y + down(half)], [x + half, 440], [x - half, 440], [x - half, y + down(half)]], FOREST) +
      lines.map(([drop, thick]) => poly([
        [x, y + drop], [x + half, y + drop + down(half)], [x + half, y + drop + thick + down(half)],
        [x, y + drop + thick], [x - half, y + drop + thick + down(half)], [x - half, y + drop + down(half)],
      ], WHITE)).join('');
  };
  /** A poplar standing on (x, y): one smooth spire. */
  const poplar = (x, y, tall, half, fill) =>
    path(`M${x} ${y - tall}C${x + half * 0.5} ${y - tall * 0.86} ${x + half} ${y - tall * 0.35} ${x + half} ${y}H${x - half}C${x - half} ${y - tall * 0.35} ${x - half * 0.5} ${y - tall * 0.86} ${x} ${y - tall}Z`, fill);
  const scene = [
    path('M50 140H470V500H50Z', SKY),
    mountain(284, 240, 160, [[0, 18]]),
    mountain(369, 213, 160, [[0, 22], [36, 22]]),
    path('M240 354H470V430H240Z', LAKE),
    // The near slope, its trail and its edge are one curve, moved down.
    path('M50 330Q210 340 420 424V500H50Z', TRAIL),
    path('M50 338Q210 348 420 432V500H50Z', MEADOW),
    poplar(163, 346, 176, 24, POPLAR), poplar(207, 354, 162, 24, BARK),
    ellipse(221, 397, 7.5, 7.5, AMBER), ellipse(284, 429, 7.5, 7.5, AMBER),
    flower(243, 408, 7.5), flower(249, 445, 7.5), flower(268, 440, 7.5),
    hiker(295, 298, 1), hiker(334, 319, 0.86),
  ].join('');
  patch('S29-O03', 520, 531, 'Parks — hikers, mountains and flowers shield',
    'Tan shield with a navy merrowed edge, PARKS in slab letters over a rule, and a framed view: two poplars, a pair of snow-lined mountains, a lake, two hikers with packs and a meadow with red and amber flowers.',
    path(outer, NAVY, ' data-role="border"') + path(field, TAN) +
    stroke(`M38 160A${RULE} ${RULE} 0 0 1 482 160`, NAVY, 12) +
    `<g data-caption="PARKS">${parks}</g>` + path(frame, NAVY) +
    `<defs><clipPath id="hiker-view"><path d="${view}"/></clipPath></defs><g clip-path="url(#hiker-view)">${scene}</g>`);
}

