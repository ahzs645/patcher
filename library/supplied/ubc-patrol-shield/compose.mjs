#!/usr/bin/env node
// Build the University of British Columbia Patrol shield (S56-O57) from the photograph of the patch.
//
//   python3 library/supplied/ubc-patrol-shield/review/fit_photo.py   (only after changing the fit)
//   node library/supplied/ubc-patrol-shield/compose.mjs
//   python3 library/supplied/ubc-patrol-shield/review/render_review.py
//   npm run library:import
//
// Everything is placed from review/photo-fit.json, which fit_photo.py measures in
// source/reference-1999.webp (the patch listed as "University of British Columbia patch - 1999"):
//
//   - the outline: a circular top, straight sides and base, and four fillets, measured as a spec for
//     src/shapes.js, with the gold edge drawn as a stroke along its inset by half the measured
//     40.5-pixel band;
//   - the lettering: each caption is one line of type, evenly spaced, at the line's own baseline, cap
//     height and length; UNIVERSITY stands on an arc about the patch's axis. The outlines are the atlas's
//     caption faces (lettering/glyphs), not a recovered embroidery alphabet;
//   - the shield: source/ubc-patrol-shield.svg, the supplied redrawing of the embroidered arms, fitted to
//     the shield's silhouette, its navy and gold set to the patch's.
//
// The drawing is symmetric: each line and the shield are centred on the patch's axis (the photograph's
// offsets are in photo-fit.json).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ellipsePoints, face, fitted, lengthOf } from '../lettering/lettering.mjs';
import { embed, viewBoxOf } from '../lettering/embed.mjs';
import { insetPath } from '../../../src/shapes.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ID = 'S56-O57';
const fit = JSON.parse(readFileSync(join(HERE, 'review/photo-fit.json'), 'utf8'));

// The atlas's thread colours for this patch, kept so the palette matches the earlier editions.
const NAVY = '#162039';
const GOLD = '#c19a4f';
const n = (v) => (Math.abs(v) < 5e-6 ? '0' : Number(v.toFixed(5)).toString());

const AXIS = fit.frame.width / 2;
/** A caption as one evenly spaced line, centred on the patch's axis and as long as the patch sets it. */
const caption = (text, spec, points, wide, tracking) => {
  const middle = lengthOf(points) / 2;
  return fitted(face(spec.face), text, { points, from: middle - wide / 2, to: middle + wide / 2, capHeight: spec.capHeight, fill: GOLD, tracking });
};
const straight = (text, spec, tracking = 0) => caption(text, spec, [[0, spec.baseline], [2 * AXIS, spec.baseline]], spec.groups.at(-1).x1 - spec.groups[0].x0, tracking);
const arched = (text, spec, tracking = 0) => {
  const [cx, cy] = spec.centre, r = spec.baselineRadius;
  return caption(text, spec, ellipsePoints(cx, cy, r, r, -40, 40), ((spec.letters.at(-1).a1 - spec.letters[0].a0) * Math.PI * r) / 180, tracking);
};

/**
 * The sun's rays: one wavy ray, turned to eleven even angles about the sun and mirrored on its axis, in
 * the supplied drawing's units. The supplied drawing has them as hairlines, too fine for a stitch.
 */
const SUN = [240, 415];
const REACH = [222, 194, 210, 180, 188, 160];
const RAYS = Array.from({ length: 11 }, (_, i) => {
  const turn = ((i - 5) * 12 * Math.PI) / 180;
  return [0, 1, 2, 3].map((k) => 80 + ((REACH[Math.abs(i - 5)] - 80) * k) / 3).map((out, k) => {
    const sway = (i > 5 ? -1 : 1) * [0, 6, -6, 0][k];
    return [SUN[0] + out * Math.sin(turn) + sway * Math.cos(turn), SUN[1] - out * Math.cos(turn) + sway * Math.sin(turn)].map((v) => Math.round(v * 10) / 10);
  });
});
const RAY_WIDTH = 9.5;
/** A smooth line through points. */
const wavy = (p) => `M${p[0].join(' ')}` + p.slice(1).map((q, i) => {
  const [a, b, d] = [p[i - 1] ?? p[i], p[i], p[i + 2] ?? q];
  const c = [b[0] + (q[0] - a[0]) / 6, b[1] + (q[1] - a[1]) / 6, q[0] - (d[0] - b[0]) / 6, q[1] - (d[1] - b[1]) / 6];
  return `C${c.map((v) => v.toFixed(1)).join(' ')} ${q.join(' ')}`;
}).join('');
const sewnRays = `<g id="sun-rays" fill="none" stroke="#D5AD50" stroke-width="${RAY_WIDTH}" stroke-linecap="round" stroke-linejoin="round">` +
  `${RAYS.map((p, i) => `<path id="sun-ray-${String(i + 1).padStart(2, '0')}" d="${wavy(p)}"/>`).join('')}</g>`;

// The shield: the supplied drawing's own groups, recoloured, prefixed, and fitted with a scale on each axis.
const shieldSvg = readFileSync(join(HERE, fit.shield.source), 'utf8')
  .replace(/<(title|desc|metadata)\b[^>]*>[\s\S]*?<\/\1>/g, '')
  // Its hairline rays give way to the sewn ones, drawn before the sun so its disc covers their roots.
  .replace(/<path id="sun-ray-\d+"[^>]*\/>\s*/g, '')
  .replace('<path id="sun-body"', `${sewnRays}<path id="sun-body"`)
  .replace(/\s+inkscape:[\w-]+="[^"]*"/g, '')
  .replace(/#172238/gi, NAVY)
  .replace(/#D5AD50/gi, GOLD);
const vb = viewBoxOf(shieldSvg);
const shieldBody = embed(shieldSvg, { x: vb.x, y: vb.y, width: vb.w, height: vb.h, prefix: 'ubc-shield' }).svg;
const shield =
  `<g data-component="ubc-patrol-shield" data-source="supplied/ubc-patrol-shield/${fit.shield.source}" ` +
  `transform="translate(${n(fit.shield.x)} ${n(fit.shield.y)}) scale(${n(fit.shield.sx)} ${n(fit.shield.sy)})">${shieldBody}</g>`;

const { width, height } = fit.frame;
const edge = fit.outline.edge;
const svg =
  // The frame is the outer edge of the gold band: the centreline plus half the stroke.
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(width)} ${n(height)}" role="img">` +
  '<title>University / British Columbia / Patrol — upper shield</title>' +
  '<desc>Navy patch with a gold merrowed edge, a circular top and a straight base: UNIVERSITY on an arc, OF, ' +
  'BRITISH COLUMBIA, the university’s arms as embroidered (open book, four wavy bars, rising sun) and PATROL. ' +
  'Measured from a 1588 × 1191 photograph of the patch (listed as “University of British Columbia patch - 1999”); ' +
  'letter outlines are substitute faces and thread colours are approximate.</desc>' +
  `<g data-component="patch-outline"><path d="${insetPath(fit.outline.spec, edge / 2)}" fill="${NAVY}" stroke="${GOLD}" ` +
  `stroke-width="${n(edge)}" stroke-linejoin="round"/></g>` +
  arched('UNIVERSITY', fit.captions.UNIVERSITY, 1.6) +
  straight('OF', fit.captions.OF) +
  straight('BRITISH COLUMBIA', fit.captions['BRITISH COLUMBIA'], 0.5) +
  shield +
  straight('PATROL', fit.captions.PATROL, 1.4) +
  '</svg>';

mkdirSync(join(HERE, 'composed'), { recursive: true });
writeFileSync(join(HERE, `composed/${ID}.svg`), svg);
console.log(`composed/${ID}.svg: ${svg.length} bytes`);
