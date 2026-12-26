// The province's arms, part by part and in any set of threads, for patches that were sewn with them.
//
//   import { earlierArms, modernArms } from '../provincial-arms/arms.mjs';
//   const arms = earlierArms();
//   arms.part('stag', { box: [20, 48, 104, 177], paint: { ink: '#8f7440', paper: '#b89b5e' } })
//   modernArms(atlasSvg, { colours: { '#fc0': '#c9a45c' }, stag: { coat: '#b48f74' } })
//
// Earlier arms (1906 to 1987): source/bc-arms-1906-colour.svg, the supplied colour reconstruction, whose
// layers are the parts. Its ink silhouettes and flat colours take the patch's threads.
// Modern arms: the drawing the atlas already carries in its own patches, read out of one of them.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const n = (v) => Number(v.toFixed(4)).toString();

/** Each layer of the earlier arms: its id, and the box it fills in the drawing (x0, y0, x1, y1). */
const LAYERS = {
  stag: ['stag-supporter', [4, 283, 478, 1108]],
  ram: ['ram-supporter', [874, 352, 1207, 1096]],
  lion: ['lion-crest', [491, 3, 823, 329]],
  crown: ['royal-crown', [491, 265, 837, 535]],
  flag: ['union-flag', [441, 526, 906, 737]],
  waves: ['waves', [441, 749, 906, 1045]],
  sun: ['setting-sun', [469, 770, 874, 1043]],
  coronet: ['shield-crown', [615, 581, 717, 667]],
};
/** The drawing's own colours, by what they stand for. */
const NAMES = { ink: '#171513', paper: '#fff5df', blue: '#168fc1', gold: '#ffc928', red: '#ee3429', redEdge: '#ae3343' };
export const SHIELD = 'M441 523 C593 525 757 525 906 523 L905 936 C905 973 883 990 837 999 C775 1005 714 1024 670 1045 C628 1016 572 1004 514 999 C464 997 439 975 439 938 Z';

/** A group and everything in it, by an attribute of its opening tag. */
function group(svg, id, attribute = 'id') {
  const start = svg.lastIndexOf('<g', svg.indexOf(` ${attribute}="${id}"`));
  const tag = /<(\/?)g\b[^>]*?(\/?)>/g;
  tag.lastIndex = start;
  let depth = 0;
  for (let m; (m = tag.exec(svg)); ) {
    if (m[2]) continue;
    depth += m[1] ? -1 : 1;
    if (depth === 0) return svg.slice(start, tag.lastIndex);
  }
  throw new Error(`no group ${id}`);
}

/** Put a drawing's box over another: a translate and a scale on each axis. */
export const into = ([x0, y0, x1, y1], [a0, b0, a1, b1]) => {
  const sx = (a1 - a0) / (x1 - x0);
  const sy = (b1 - b0) / (y1 - y0);
  return `translate(${n(a0 - x0 * sx)} ${n(b0 - y0 * sy)}) scale(${n(sx)} ${n(sy)})`;
};

export function earlierArms() {
  const svg = readFileSync(join(HERE, 'source/bc-arms-1906-colour.svg'), 'utf8').replace(/>\s+</g, '><');
  let used = 0;
  return {
    /**
     * One part over `box`, in the threads of `paint` (keys of NAMES; any left out keep the drawing's
     * colour). `edit` can change the part's markup, for a colour the drawing doesn't separate.
     */
    part(name, { box, paint = {}, edit = (s) => s }) {
      const [id, own] = LAYERS[name];
      let body = edit(group(svg, id));
      for (const [key, colour] of Object.entries(paint)) {
        if (!NAMES[key]) throw new Error(`the arms have no colour called ${key}`);
        body = body.replaceAll(`"${NAMES[key]}"`, `"${colour}"`);
      }
      // Ids are the drawing's own; keep the ones a clip needs, unique to this use.
      used += 1;
      const key = `arms-${used}`;
      const wanted = new Set([...body.matchAll(/url\(#([\w-]+)\)/g)].map((m) => m[1]));
      body = body
        .replace(/ (?:xmlns(?::\w+)?|inkscape:[\w-]+|aria-label)="[^"]*"/g, '')
        .replace(/ id="([\w-]+)"/g, (_m, i) => (wanted.has(i) ? ` id="${key}-${i}"` : ''))
        .replace(/url\(#([\w-]+)\)/g, `url(#${key}-$1)`);
      return `<g data-component="bc-arms-1906-${name}" transform="${into(own, box)}">${body}</g>`;
    },
  };
}

/** Paths of the modern arms that need their own colour, by their order in the drawing. */
const MODERN = { ram: [293, 295], stag: [282], stagShade: [283], muzzle: [286, 287], motto: 241 };
/** The stag's antlers and hooves, which some patches sew in gold. */
const HORN = 'M0 30H46V62H0ZM22 169H40V184H22ZM49 120H63V136H49ZM70 149H85V164H70Z';
export const MODERN_BOX = [0.5, 1, 199.5, 217];

/**
 * The modern arms out of an atlas patch that carries them, in its own units (MODERN_BOX), with colours
 * swapped. `stag` {coat, shade, horn} and `ram` {coat, shade} recolour a supporter on its own; `motto`
 * stands in for the fine lettering on the ribbon ('' leaves it plain), which is too small to sew.
 */
export function modernArms(atlasSvg, { colours = {}, stag, ram, motto }) {
  const body = group(atlasSvg, 'uploaded-bc-modern-arms', 'data-component').replace(/^<g\b[^>]*>|<\/g>$/g, '');
  const coat = [...body.matchAll(/<path\b[^>]*style="fill:#[^>]*\/>/g)][MODERN.stag[0]][0];
  let k = -1;
  const out = body.replace(/<path\b[^>]*\/>/g, (path) => {
    if (!/style="fill:#/.test(path)) return path;
    k += 1;
    if (k === MODERN.motto && motto !== undefined) return motto;
    const fill = (c) => path.replace(/fill:#\w+/, `fill:${c}`);
    if (stag && MODERN.stag.includes(k)) return fill(stag.coat);
    if (stag && MODERN.stagShade.includes(k)) {
      if (!stag.horn) return fill(stag.shade);
      return `${fill(stag.shade)}<g clip-path="url(#stag-horn)">${coat.replace(/fill:#\w+/, `fill:${stag.horn}`)}</g>`;
    }
    if (stag && MODERN.muzzle.includes(k)) return fill(stag.coat);
    if (ram && k === MODERN.ram[0]) return fill(ram.coat);
    if (ram && k === MODERN.ram[1]) return fill(ram.shade);
    const own = /fill:(#\w+)/.exec(path)[1];
    return colours[own] ? fill(colours[own]) : path;
  });
  const clip = stag?.horn ? `<defs><clipPath id="stag-horn"><path d="${HORN}"/></clipPath></defs>` : '';
  return `${clip}<g data-component="bc-modern-arms" style="fill-rule:evenodd">${out}</g>`;
}
