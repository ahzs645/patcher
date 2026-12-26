#!/usr/bin/env node
// Three patches redrawn to the measurements of the patch itself, where the earlier drawing had the
// right parts in the wrong shapes: Conservation Officer (MC36-O01), Parks hikers (S29-O03) and the
// Forest Service Fire Control oval (FO-fire-control).
//
//   python3 library/supplied/measured-patches/trace.py CROPS_DIR   (only to measure again)
//   node library/supplied/measured-patches/compose.mjs
//   npm run library:import
//
// Each drawing's units are pixels of the photograph it was measured in, so any number here can be
// checked against it. Lettering uses the outline faces of ../lettering, each word stretched between
// its measured ends; the province's arms are the atlas's own colour drawing.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8 } from 'fflate';
import { readSnapshot, snapshotPath } from '../../../scripts/atlas-snapshot.mjs';
import { modernArms } from '../provincial-arms/arms.mjs';
import { ellipsePoints, face, fitted, sampleQuadratics } from '../lettering/lettering.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const shapes = JSON.parse(readFileSync(join(HERE, 'measured/shapes.json'), 'utf8'));
const bold = face('heros-bold');
const n = (v) => Number(v.toFixed(2)).toString();

const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}"${more}/>`;
const poly = (points, fill, more) => path(`M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`, fill, more);
const stroke = (d, colour, width) =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const ellipse = (cx, cy, rx, ry, fill) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;

/** A smooth closed curve through points; the points whose indexes are in `corners` stay sharp. */
function smooth(points, corners = []) {
  const N = points.length;
  const at = (i) => points[(i + N) % N];
  const tangent = (i) => (corners.includes((i + N) % N) ? [0, 0] : [(at(i + 1)[0] - at(i - 1)[0]) / 6, (at(i + 1)[1] - at(i - 1)[1]) / 6]);
  return `M${at(0).map(n).join(' ')}${points.map((p, i) => {
    const q = at(i + 1);
    const [a, b] = [tangent(i), tangent(i + 1)];
    return `C${n(p[0] + a[0])} ${n(p[1] + a[1])} ${n(q[0] - b[0])} ${n(q[1] - b[1])} ${n(q[0])} ${n(q[1])}`;
  }).join('')}Z`;
}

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
  const { axis, cy, radii } = shapes['MC36-O01'];
  const N = radii.length - 1;
  const EDGE = 27;
  const ring = [];
  // The last two samples each side are left out, so the sides run straight into the point at the foot.
  for (let k = 0; k <= N; k++) if (k < N - 2 || k === N) ring.push([k, 1]);
  for (let k = N - 3; k > 0; k--) ring.push([k, -1]);
  // Drawn as a stroke along the middle of the merrowed edge.
  const outline = ring.map(([k, side]) => {
    const a = (side * k * Math.PI) / N;
    return [axis + (radii[k] - EDGE / 2) * Math.sin(a), cy - (radii[k] - EDGE / 2) * Math.cos(a)];
  });
  const top = sampleQuadratics([[[92, 262], [200, 162], [476, 160]], [[476, 160], [752, 162], [862, 262]]]);
  const foot = sampleQuadratics([[[122, 740], [270, 882], [472, 882]], [[472, 882], [674, 882], [826, 740]]]);
  const letters = { capHeight: 72, fill: LETTER, tracking: 11, weight: 3.5 };
  // The stag is sewn tan with gold antlers and hooves, and the ribbon is plain.
  const colours = {
    '#000': NAVY, '#fc0': '#c8a04a', '#d4aa00': '#a5803a', '#fb0': '#c8a04a', '#d40000': '#b92b34', '#a00': '#b92b34', '#9000cc': '#403c88', '#00247d': '#403c88',
    '#00cf00': '#2f7d4c', '#fff': '#f3f1eb', '#e6e6e6': '#f3f1eb', '#e5e5e5': '#f3f1eb', '#ccc': '#f3f1eb', '#b3b3b3': '#d9d7d2', '#b2b2b2': '#d9d7d2',
  };
  const arms = modernArms(atlasDrawing('MC36-O01'), { colours, motto: '', stag: { coat: '#b48f74', shade: '#a37e64', horn: '#c8a04a' } });
  patch('MC36-O01', 948, 1000, 'Conservation Officer / British Columbia — gold edge',
    'Navy shoulder patch with a gold merrowed edge, the province’s arms in colour, CONSERVATION OFFICER following the top edge and BRITISH COLUMBIA the foot.',
    path(smooth(outline, [N - 2]), NAVY, ` stroke="${GOLD}" stroke-width="${EDGE}" stroke-linejoin="round" data-role="border"`) +
    fitted(bold, 'CONSERVATION', { ...letters, points: top, from: [112, 246], to: [560, 161] }) +
    fitted(bold, 'OFFICER', { ...letters, points: top, from: [610, 170], to: [846, 250] }) +
    fitted(bold, 'BRITISH', { ...letters, points: foot, from: [130, 748], to: [388, 877] }) +
    fitted(bold, 'COLUMBIA', { ...letters, points: foot, from: [430, 882], to: [815, 750] }) +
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

  // PARKS: the atlas's own slab letters, stood on the patch's measured baseline.
  const letters = [...atlasDrawing('S29-O03').matchAll(/<path d="([^"]+)" fill="#182538" transform="translate\([^)]*\) rotate\([^)]*\) scale\([^)]*\) translate\((-[\d.]+) 0\)"/g)];
  if (letters.length !== 5) throw new Error('S29-O03: expected the five letters of PARKS');
  const at = [[124, 129, -11, 62], [184, 116, -7, 78], [260, 109, 0, 72], [331, 111, 4, 72], [393, 119, 8, 54]];
  const parks = letters.map(([, d, shift], i) => {
    const [x, y, turn, wide] = at[i];
    const scale = 59 / 1493;
    return `<path d="${d}" fill="${NAVY}" transform="translate(${x} ${y}) rotate(${turn}) scale(${n(wide / (2 * -Number(shift)) * 1e4) / 1e4} ${(-scale).toFixed(5)}) translate(${shift} 0)"/>`;
  }).join('');

  const hiker = (x, y, s, hat) => `<g transform="translate(${x} ${y}) scale(${s})">` + [
    // Boots, trousers, pack, shirt, head: each on top of the one before.
    path('M-7 86L8 86L8 92L-10 92ZM10 86L22 87L27 94L9 93Z', NAVY),
    path('M-3 46H16L23 88H11L6 60L5 88H-7L-6 64Z', WHITE, ` stroke="${NAVY}" stroke-width="2.4" stroke-linejoin="round"`),
    path('M8 4L26 9L27 28L18 32L10 22Z', NAVY),
    path('M-9 18L-2 5H8L17 22L18 46L1 48L-6 31Z', RED, ` stroke="${NAVY}" stroke-width="1.6" stroke-linejoin="round"`),
    path('M-7 -8Q-2 -13 5 -9L7 4H-5Z', WHITE, ` stroke="${NAVY}" stroke-width="${hat}" stroke-linejoin="round"`),
  ].join('') + '</g>';
  const flower = (x, y, r) => `<path d="${[0, 1, 2, 3].map((k) => {
    const a = (k * Math.PI) / 4 + 0.35;
    return `M${n(x - r * Math.cos(a))} ${n(y - r * Math.sin(a))}L${n(x + r * Math.cos(a))} ${n(y + r * Math.sin(a))}`;
  }).join('')}" fill="none" stroke="${RED}" stroke-width="5" stroke-linecap="round"/>`;
  const scene = [
    path('M50 140H470V500H50Z', SKY),
    // Far range: the green mountain, then its two snow lines and the smaller peak in front.
    poly([[226, 332], [303, 262], [318, 264], [368, 226], [420, 262], [420, 400], [226, 400]], FOREST),
    poly([[222, 325], [298, 250], [305, 249], [314, 268], [300, 281], [232, 325]], WHITE),
    poly([[226, 331], [300, 284], [330, 252], [369, 213], [419, 254], [417, 271], [369, 235], [346, 253], [318, 279], [302, 294], [231, 340]], WHITE),
    poly([[248, 355], [283, 328], [330, 283], [369, 247], [408, 280], [404, 291], [368, 273], [348, 281], [318, 303], [300, 326], [255, 360]], WHITE),
    poly([[258, 356], [300, 350], [400, 345], [390, 410], [340, 402], [285, 380]], LAKE),
    poly([[130, 326], [150, 340], [198, 351], [238, 366], [290, 385], [352, 404], [400, 420], [400, 500], [130, 500]], MEADOW),
    stroke('M152 350L198 359L238 368L290 388L362 411', FOREST, 6),
    path('M190 344L238 354L286 378L286 385L236 366L190 354Z', TRAIL),
    path('M160 173Q168 178 172 212L182 262Q191 310 192 350L142 344Q140 300 149 250L153 206Q154 178 160 173Z', POPLAR),
    path('M200 193Q206 197 210 228L224 285L236 356L191 345Q183 300 190 262L193 220Q195 197 200 193Z', BARK),
    ellipse(221, 397, 8, 7.5, AMBER), ellipse(284, 429, 7, 6.5, AMBER),
    flower(243, 408, 7), flower(249, 445, 7.5), flower(268, 440, 7),
    hiker(295, 298, 1, 1.6), hiker(334, 319, 0.86, 1.8),
  ].join('');
  patch('S29-O03', 520, 531, 'Parks — hikers, mountains and flowers shield',
    'Tan shield with a navy merrowed edge, PARKS in slab letters over a rule, and a framed view: two poplars, a pair of snow-lined mountains, a lake, two hikers with packs and a meadow with red and amber flowers.',
    path(outer, NAVY, ' data-role="border"') + path(field, TAN) +
    stroke('M38 160Q148 126 260 126Q372 126 482 160', NAVY, 12) +
    `<g data-caption="PARKS">${parks}</g>` + path(frame, NAVY) +
    `<defs><clipPath id="hiker-view"><path d="${view}"/></clipPath></defs><g clip-path="url(#hiker-view)">${scene}</g>`);
}

// ---------------------------------------------------------------- FO-fire-control
{
  const GREEN = '#1f5a40', CREAM = '#ece7d8', SKY = '#6aa3d0', HILL = '#5cb850', REED = '#e3d02c', WATER = '#3040a8', BARK = '#4c3122', FOOT = '#174330';
  const seen = shapes['FO-fire-control'];
  const AXIS = 341.5;
  /** A closed outline from the points of its right half, top to bottom, mirrored about the axis. */
  const mirrored = (half) => {
    const right = half.map(([dx, y]) => [AXIS + dx, y]);
    const left = half.slice(1).reverse().map(([dx, y]) => [AXIS - dx, y]);
    return smooth([...right, ...left], [half.length - 1, half.length]);
  };
  const arc = (points, text, from, to, capHeight) => fitted(bold, text, { points, from, to, capHeight, fill: GREEN, tracking: 9, weight: 5 });
  const top = ellipsePoints(AXIS, 445, 320, 320, -70, 70);
  const upper = ellipsePoints(AXIS, 534, 217, 293, -90, 90);
  const lower = ellipsePoints(AXIS, 534, 273, 349, 275, 85);
  const parts = (list, fill, spread) => list.map((p) => poly(p, fill, ` stroke="${fill}" stroke-width="${spread}" stroke-linejoin="round"`)).join('');
  patch('FO-fire-control', 683, 952, 'Forest Service / British Columbia — Fire Control',
    'Upright cream oval with a dark green edge and a hugging rocker lettered FIRE CONTROL, FOREST SERVICE and BRITISH COLUMBIA around the band, and a tall conifer over hills, reeds and water.',
    path(mirrored([[0, 7], [135, 23], [225, 70], [294, 130], [321, 170], [325, 206], [309, 250], [268, 314]]), GREEN, ' data-role="border"') +
    ellipse(AXIS, 538, 324, 405, GREEN) +
    path(mirrored([[0, 38], [120, 51], [205, 91], [264, 138], [283, 165], [283, 195], [247, 284]]), CREAM) +
    ellipse(AXIS, 534, 315, 396, GREEN) + ellipse(AXIS, 534, 292, 372, CREAM) +
    `<defs><clipPath id="fire-control-view"><ellipse cx="${AXIS}" cy="535" rx="196" ry="270"/></clipPath></defs>` +
    `<g clip-path="url(#fire-control-view)">` +
    path('M130 250H560V820H130Z', SKY) +
    path('M130 655H560V820H130Z', FOOT) +
    parts(seen.hills, HILL, 5) + parts(seen.reeds, REED, 2.5) + parts(seen.water, WATER, 5) +
    path('M324 520H341L344 740H322Z', BARK) + parts(seen.tree, GREEN, 1) +
    '</g>' +
    `<ellipse cx="${AXIS}" cy="535" rx="195.5" ry="269.5" fill="none" stroke="${GREEN}" stroke-width="20"/>` +
    ellipse(97, 506, 12, 15, GREEN) + ellipse(586, 506, 12, 15, GREEN) +
    arc(top, 'FIRE', [103, 232], [244, 138], 60) + arc(top, 'CONTROL', [270, 133], [588, 246], 60) +
    arc(upper, 'FOREST', [132, 432], [312, 243], 56) + arc(upper, 'SERVICE', [346, 241], [548, 440], 56) +
    arc(lower, 'BRITISH', [71, 592], [262, 868], 57) + arc(lower, 'COLUMBIA', [308, 880], [612, 592], 57));
}
