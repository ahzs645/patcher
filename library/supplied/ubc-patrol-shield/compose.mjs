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
//   - the lettering, letter by letter: each letter (or group of touching letters) is scaled across to
//     the width the thread gives it, on its line's measured baseline and cap height, and UNIVERSITY
//     follows its measured arc. The outlines are the atlas's caption faces (lettering/glyphs), not a
//     recovered embroidery alphabet;
//   - the shield: source/ubc-patrol-shield.svg, the supplied redrawing of the embroidered arms, fitted to
//     the shield's silhouette, its navy and gold set to the patch's.
//
// The drawing is symmetric: each line and the shield are centred on the patch's axis (the photograph's
// offsets are in photo-fit.json).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { face } from '../lettering/lettering.mjs';
import { embed, viewBoxOf } from '../lettering/embed.mjs';
import { insetPath } from '../../../src/shapes.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ID = 'S56-O57';
const fit = JSON.parse(readFileSync(join(HERE, 'review/photo-fit.json'), 'utf8'));

// The atlas's thread colours for this patch, kept so the palette matches the earlier editions.
const NAVY = '#162039';
const GOLD = '#c19a4f';
const n = (v) => (Math.abs(v) < 5e-6 ? '0' : Number(v.toFixed(5)).toString());

/** The ink box of a glyph outline (absolute M, L, Q and Z only, as in lettering/glyphs). */
function inkBox(d) {
  const tokens = d.match(/[MLQZ]|-?\d*\.?\d+(?:e-?\d+)?/gi);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  let cmd = null, cx = 0, cy = 0, i = 0;
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/^[MLQZ]$/i.test(tokens[i])) cmd = tokens[i++].toUpperCase();
    if (cmd === 'Z') continue;
    if (cmd === 'M' || cmd === 'L') { cx = num(); cy = num(); add(cx, cy); }
    else if (cmd === 'Q') {
      const qx = num(), qy = num(), ex = num(), ey = num();
      // A quadratic's extreme lies at t = (p0 - p1) / (p0 - 2 p1 + p2), when that is inside (0, 1).
      for (const [p0, p1, p2, axis] of [[cx, qx, ex, 0], [cy, qy, ey, 1]]) {
        const den = p0 - 2 * p1 + p2;
        const t = den ? (p0 - p1) / den : -1;
        if (t > 0 && t < 1) {
          const v = (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2;
          const o = (1 - t) ** 2 * (axis ? cx : cy) + 2 * (1 - t) * t * (axis ? qx : qy) + t * t * (axis ? ex : ey);
          axis ? add(o, v) : add(v, o);
        }
      }
      cx = ex; cy = ey; add(cx, cy);
    } else throw new Error(`unexpected path command ${cmd}`);
  }
  return { x0, x1, y0, y1 };
}

const glyph = (f, ch) => {
  const g = f.glyphs[ch];
  if (!g) throw new Error(`${f.font} has no outline for "${ch}"`);
  return { ...g, box: inkBox(g.d) };
};

const letter = (g, x, y, angle, sx, sy, originX) =>
  `<path d="${g.d}" fill="${GOLD}" transform="translate(${n(x)} ${n(y)})${angle ? ` rotate(${n(angle)})` : ''} ` +
  `scale(${n(sx)} ${n(-sy)}) translate(${n(-originX)} 0)"/>`;

/** A straight line: each group of letters scaled across to its measured ink span. */
function straight(text, spec) {
  const f = face(spec.face);
  const s = spec.capHeight / f.capHeight;
  const body = spec.groups.map(({ text: chars, x0, x1 }) => {
    // The group's letters at their natural advances, in font units from the first letter's origin.
    let pen = 0;
    const placed = [...chars].map((ch) => { const g = glyph(f, ch); const at = pen; pen += g.adv; return { g, at }; });
    const left = placed[0].at + placed[0].g.box.x0;
    const right = placed.at(-1).at + placed.at(-1).g.box.x1;
    const across = (x1 - x0) / ((right - left) * s);
    return placed.map(({ g, at }) => letter(g, x0 + (at - left) * s * across, spec.baseline, 0, s * across, s, 0)).join('');
  }).join('');
  return `<g data-caption="${text}">${body}</g>`;
}

/** UNIVERSITY: each letter at its measured angle on the arc, scaled across to its measured width. */
function arched(text, spec) {
  const f = face(spec.face);
  const s = spec.capHeight / f.capHeight;
  const [cx, cy] = spec.centre;
  const r = spec.baselineRadius;
  if (spec.letters.map((l) => l.text).join('') !== text.replace(/ /g, '')) throw new Error(`${text}: letters differ from the fit`);
  const body = spec.letters.map(({ text: ch, a0, a1 }) => {
    const g = glyph(f, ch);
    const mid = (a0 + a1) / 2;
    // A letter's widest angular extent is along its baseline, so its width is the chord there.
    const width = 2 * r * Math.tan(((a1 - a0) / 2) * (Math.PI / 180));
    const across = width / ((g.box.x1 - g.box.x0) * s);
    const t = mid * (Math.PI / 180);
    return letter(g, cx + r * Math.sin(t), cy - r * Math.cos(t), mid, s * across, s, (g.box.x0 + g.box.x1) / 2);
  }).join('');
  return `<g data-caption="${text}">${body}</g>`;
}

/**
 * The sun's rays as sewn: eleven wavy lines of satin, each a run of points in the supplied drawing's
 * units, measured on the photograph with the shield's corners and foot as the reference. The supplied
 * drawing has them as hairlines, which are too fine for a stitch and disappeared into the waves.
 */
const RAYS = [
  [[73, 326], [88, 344], [120, 382]], [[76, 275], [95, 306], [106, 328], [134, 354]],
  [[106, 250], [121, 277], [137, 313], [149, 346]], [[139, 219], [146, 257], [169, 295], [177, 332]],
  [[179, 207], [189, 248], [200, 322]], [[235, 182], [226, 227], [233, 256], [225, 318]],
  [[286, 216], [271, 263], [248, 322]], [[329, 211], [307, 252], [297, 285], [269, 330]],
  [[371, 261], [335, 296], [290, 342]], [[385, 283], [349, 321], [325, 362]], [[382, 346], [349, 369], [326, 384]],
];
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
  'letter outlines are substitute faces and the sun’s rays are drawn at their sewn width; thread colours are approximate.</desc>' +
  `<g data-component="patch-outline"><path d="${insetPath(fit.outline.spec, edge / 2)}" fill="${NAVY}" stroke="${GOLD}" ` +
  `stroke-width="${n(edge)}" stroke-linejoin="round"/></g>` +
  arched('UNIVERSITY', fit.captions.UNIVERSITY) +
  straight('OF', fit.captions.OF) +
  straight('BRITISH COLUMBIA', fit.captions['BRITISH COLUMBIA']) +
  shield +
  straight('PATROL', fit.captions.PATROL) +
  '</svg>';

mkdirSync(join(HERE, 'composed'), { recursive: true });
writeFileSync(join(HERE, `composed/${ID}.svg`), svg);
console.log(`composed/${ID}.svg: ${svg.length} bytes`);
