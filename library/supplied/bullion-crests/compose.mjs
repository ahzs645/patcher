#!/usr/bin/env node
// The hand-worked bullion crests in their own colours: Fish & Game Branch (MC24-O01), Fish & Wildlife
// Branch (MC25-O01) and the two Conservation Officer blazer crests (MC32-O01, MC33-O01). The atlas
// draws the first three in a single gold; the crests have scarlet, green, blue and silver worked in.
//
//   node library/supplied/bullion-crests/compose.mjs   (then npm run library:import)
//
// The arms come from ../provincial-arms, part by part in each crest's threads, placed over the boxes
// the parts fill on the crest. Scrolls, frames and lettering are drawn here. Units are pixels of the
// photograph each crest was measured in.

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8 } from 'fflate';
import { readSnapshot, snapshotPath } from '../../../scripts/atlas-snapshot.mjs';
import { ellipsePoints, face, fitted, lengthOf, sampleQuadratics } from '../lettering/lettering.mjs';
import { earlierArms, into, modernArms, MODERN_BOX, SHIELD } from '../provincial-arms/arms.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const thin = face('heros-regular');
const n = (v) => Number(v.toFixed(2)).toString();
const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}"${more}/>`;
/** A shape edged with gold wire. */
const wired = (d, fill, gold, width) => path(d, fill, ` stroke="${gold}" stroke-width="${width}" stroke-linejoin="round"`);
const say = (caption, body) => body.replace(/data-caption="[^"]*"/, `data-caption="${caption.replace(/&(?!amp;)/, '&amp;')}"`);

/** A caption centred on its baseline, set `wide` along it. */
const centred = (text, points, wide, options) => {
  const middle = lengthOf(points) / 2;
  return say(text, fitted(thin, text, { points, from: middle - wide / 2, to: middle + wide / 2, ...options }));
};
/** A level baseline about an axis. */
const level = (axis, y) => [[axis - 200, y], [axis + 200, y]];

const patch = (id, width, height, title, desc, body) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img"><title>${title}</title><desc>${desc}</desc>${body}</svg>`;
  mkdirSync(join(HERE, 'composed'), { recursive: true });
  writeFileSync(join(HERE, `composed/${id}.svg`), svg);
  console.log(`composed/${id}.svg: ${svg.length} bytes`);
};

const arms = earlierArms();
/** The small crown on the lion's head, worked in scarlet. */
const redCoronet = (red) => (s) => s.replace(/fill="#ffc928"( fill-rule="evenodd" d="M567\.64)/, `fill="${red}"$1`);

/** A band between two ellipses about (cx, cy), from one angle to another in degrees clockwise from straight up. */
const band = (cx, cy, [ix, iy], [ox, oy], from, to) => {
  const at = (rx, ry, a) => `${n(cx + rx * Math.sin((a * Math.PI) / 180))} ${n(cy - ry * Math.cos((a * Math.PI) / 180))}`;
  return `M${at(ix, iy, from)}L${at(ox, oy, from)}A${ox} ${oy} 0 0 1 ${at(ox, oy, to)}L${at(ix, iy, to)}A${ix} ${iy} 0 0 0 ${at(ix, iy, from)}Z`;
};

/**
 * The Fish & Game and Fish & Wildlife crests are one design, worked in different threads and with a
 * different branch scroll. In MC24-O01's units.
 */
function branchCrest({ gold, shade, red, scroll, letter, flagGround, flagLine, water, wave, jewel, branch, branchWide }) {
  const supporter = { ink: shade, paper: gold };
  const words = { capHeight: 9.4, fill: letter, tracking: 1.6, weight: 0.6 };
  const w = 1.7;
  const ribbon = (d, fill = scroll) => wired(d, fill, gold, w);
  // The scrolls are drawn once, on the right, and mirrored about the shield's axis.
  const AXIS = 132.5;
  const both = (...parts) => parts.join('') + `<g transform="translate(${2 * AXIS} 0) scale(-1 1)">${parts.join('')}</g>`;
  const side = { cy: 134, rx: 38.5, ry: 36.5 };
  const foot = 121;
  const under = (r, half) => ellipsePoints(AXIS, foot, r, r, 180 + half, 180 - half);
  return [
    // The long ribbon behind: its tails, side bands and curled ends, for the province's name.
    both(ribbon('M216 159L246 156L237 163L247 169L218 173Z'), ribbon(band(198, side.cy, [35, 33], [50, 48], 4, 142)),
      ribbon('M204 86C206 78 219 77 226 84C226 89 222 91 218 89C219 92 218 95 216 96C211 93 207 90 204 86Z', red)),
    centred('BRITISH', ellipsePoints(2 * AXIS - 198, side.cy, side.rx, side.ry, -132, -8), 48, words),
    centred('COLUMBIA', ellipsePoints(198, side.cy, side.rx, side.ry, 8, 132), 58, words),
    // The front of it, with the motto.
    both(ribbon('M192 164C196 157 210 156 220 160L220 172C210 170 200 170 192 164Z'), ribbon('M194 167C202 170 212 169 219 169C218 177 208 177 201 174Z', red),
      ribbon('M166 161L176 159C186 168 196 176 207 177C214 178 219 176 222 172L223 185C217 189 205 187 196 183C186 178 178 175 166 174Z'),
      ribbon(band(AXIS, foot, [70, 70], [78, 78], 152, 164), red)),
    centred('SPLENDOR', sampleQuadratics([[[42, 184.8], [75, 181], [99, 171.5]]]), 53, { ...words, capHeight: 9, tracking: 1.4, weight: 0.4 }),
    centred('OCCASU', sampleQuadratics([[[166, 171], [190, 180.5], [221, 184.5]]]), 42, { ...words, capHeight: 8.4 }),
    ribbon(band(AXIS, foot, [76, 76], [90, 90], 153, 207)),
    centred('SINE', under(87, 40), 30, { ...words, capHeight: 8.4 }),
    // The branch scroll.
    ribbon(band(AXIS, foot, [97, 97], [116, 116], 137, 223)),
    centred(branch, under(112.3, 50), branchWide, { ...words, capHeight: 11.5, weight: 1.1 }),
    // The shield: the flag over water, and the sun rising out of its foot.
    `<g transform="${into([439, 523, 906, 1045], [97, 108, 168, 194])}">${path(SHIELD, water)}</g>`,
    `<defs><clipPath id="shield-water"><path d="${SHIELD}" transform="${into([439, 523, 906, 1045], [97, 108, 168, 194])}"/></clipPath></defs>` +
      `<g clip-path="url(#shield-water)">${arms.part('waves', { box: [98.5, 147, 166.5, 194], paint: { blue: wave } })}</g>`,
    arms.part('flag', { box: [98, 109, 167, 143], paint: { ink: flagLine, paper: flagLine, blue: flagGround, red, redEdge: red } }),
    arms.part('sun', { box: [101, 143, 165, 193], paint: { gold, ink: gold }, edit: (s) => s.replace('stroke-width="3.4"', 'stroke-width="11"') }),
    arms.part('coronet', { box: [124, 118, 141, 131], paint: { gold, ink: shade } }),
    `<g transform="${into([439, 523, 906, 1045], [97, 108, 168, 194])}"><path d="${SHIELD}M441 738H905" fill="none" stroke="${gold}" stroke-width="16" stroke-linejoin="round"/></g>`,
    // The crown, the lion on it, and the stag and ram.
    arms.part('lion', { box: [96, 14, 148, 65], paint: { ink: shade, gold, red }, edit: redCoronet(red) }),
    arms.part('crown', { box: [90, 54, 159, 107], paint: { ink: shade, gold, red, paper: red, blue: jewel } }),
    arms.part('stag', { box: [20, 47, 104, 178], paint: supporter }),
    arms.part('ram', { box: [156, 63, 210, 170], paint: supporter }),
  ].join('');
}

// ---------------------------------------------------------------- MC24-O01, Fish & Game Branch
patch('MC24-O01', 257, 255, 'Fish &amp; Game Branch — bullion crest',
  'Dark green cloth with the province’s arms of 1906 in gold bullion: a scarlet-lined crown, a silver, scarlet and gold shield, and green ribbons turned with scarlet for the province’s name, the motto and the branch.',
  path('M0 0H257V255H0Z', '#2c3f43') +
  branchCrest({
    gold: '#b89a62', shade: '#80683c', red: '#e2283a', scroll: '#87a578', letter: '#4d4024', flagGround: '#a9acb5', flagLine: '#d5d6d8',
    water: '#e3e4e2', wave: '#93a5bf', jewel: '#4f9a68', branch: 'FISH & GAME BRANCH', branchWide: 146,
  }));

// ---------------------------------------------------------------- MC25-O01, Fish & Wildlife Branch
patch('MC25-O01', 275, 289, 'Fish &amp; Wildlife Branch — bullion crest',
  'Round dark navy cloth with the province’s arms of 1906 in gold bullion: a crimson-lined crown, a violet, crimson and silver shield with a gold sun, and teal ribbons turned with crimson for the province’s name, the motto and the branch.',
  `<ellipse cx="137" cy="142" rx="134" ry="137" fill="#252b3a" data-role="border"/>` +
  `<g transform="translate(13 19) scale(.97)">` +
  branchCrest({
    gold: '#b1935a', shade: '#7a6236', red: '#c8193c', scroll: '#1f7f69', letter: '#c6a76c', flagGround: '#5c5aa6', flagLine: '#c9b27c',
    water: '#eef1f4', wave: '#a9bacb', jewel: '#2f8a5c', branch: 'FISH & WILDLIFE BRANCH', branchWide: 152,
  }) + '</g>');

/** The rounded square frame of the two blazer crests: a superellipse about (cx, cy). */
const frame = (cx, cy, a, b, power, colour, width) => {
  const points = Array.from({ length: 720 }, (_, i) => {
    const t = (i * Math.PI) / 360;
    const bend = (v) => Math.sign(v) * Math.abs(v) ** (2 / power);
    return `${n(cx + a * bend(Math.cos(t)))} ${n(cy + b * bend(Math.sin(t)))}`;
  });
  return `<path d="M${points.join('L')}Z" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round" data-role="frame"/>`;
};
const CLOTH = '#17131b';
const GOLD = '#c09c60', SHADE = '#86693a', RED = '#cf2a2c', SILVER = '#dfe0e6', BLUE = '#2b3f8f', LEAF = '#1f7a4c';

// ---------------------------------------------------------------- MC32-O01, Conservation Officer
{
  const wire = { capHeight: 17, fill: GOLD, tracking: 3, weight: 1 };
  const small = { capHeight: 11.5, fill: GOLD, tracking: 2, weight: 0.8 };
  const flat = (y0, y1) => [[0, y0], [341, y1]];
  const box = [123, 187, 209, 289];
  const petals = 'M131 287L136 279L130 268L141 267L137 254L148 258L146 244L156 251L164 241L172 251L181 244L182 257L192 254L188 266L201 268L194 279L201 287Q183 291 166 293Q148 291 131 287Z';
  patch('MC32-O01', 341, 409, 'Conservation Officer — earlier arms blazer crest',
    'Black cloth with the province’s arms of 1906 in gold bullion inside a rope frame: a scarlet and pearl crown, the flag in full colour, a blue line of water and a gold sun on a white shield, and SINE on blue.',
    path('M0 0H341V409H0Z', CLOTH) +
    // The arms and their frame are one component, so PofBC can set another mark between the captions.
    '<g data-component="crest">' +
    frame(165.5, 192.5, 145, 148, 3.1, GOLD, 19) +
    // The motto: two dark panels edged in gold wire, and a blue one between them.
    wired('M53 266Q86 270 121 268L122 288Q86 288 54 286Z', CLOTH, GOLD, 2) + wired('M215 270Q246 270 278 269L277 289Q246 290 215 290Z', CLOTH, GOLD, 2) +
    wired('M121 287C126 299 142 303 166 303C190 303 206 299 211 287L217 286L215 306C208 317 195 320 166 320C140 320 128 317 122 307Z', BLUE, GOLD, 2) +
    say('SPLENDOR', fitted(thin, 'SPLENDOR', { ...small, points: flat(283, 283), from: 57, to: 118 })) +
    say('OCCASU', fitted(thin, 'OCCASU', { ...small, points: flat(285.5, 285.5), from: 220, to: 273 })) +
    say('SINE', fitted(thin, 'SINE', { ...small, capHeight: 12, points: flat(317, 317), from: 143, to: 185 })) +
    `<g transform="${into([439, 523, 906, 1045], box)}">${path(SHIELD, SILVER)}</g>` +
    arms.part('flag', { box: [131, 197, 201, 232], paint: { ink: BLUE, paper: SILVER, blue: BLUE, red: RED, redEdge: RED } }) +
    `<path d="M131 197H201V232H131Z" fill="none" stroke="${GOLD}" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M132 238Q148 235 166 238Q182 235 198 236" fill="none" stroke="${BLUE}" stroke-width="5" stroke-linecap="round"/>` +
    path(petals, GOLD) +
    `<g transform="${into([439, 523, 906, 1045], box)}"><path d="${SHIELD}" fill="none" stroke="${GOLD}" stroke-width="15" stroke-linejoin="round"/></g>` +
    arms.part('lion', { box: [126, 61, 201, 136], paint: { ink: SHADE, gold: GOLD, red: RED }, edit: redCoronet(RED) }) +
    arms.part('crown', { box: [115, 122, 215, 190], paint: { ink: SHADE, gold: GOLD, red: RED, paper: SILVER, blue: BLUE } }) +
    arms.part('stag', { box: [40, 106, 126, 283], paint: { ink: SHADE, paper: GOLD } }) +
    arms.part('ram', { box: [206, 133, 290, 285], paint: { ink: SHADE, paper: GOLD } }) +
    '</g>' +
    centred('CONSERVATION OFFICER', level(165.5, 25), 284, wire) +
    centred('BRITISH COLUMBIA', level(165.5, 372), 186, { ...wire, capHeight: 15 }) +
    centred('ENVIRONMENT', level(165.5, 402), 186, { ...wire, capHeight: 18 }));
}

// ---------------------------------------------------------------- MC33-O01, Conservation Officer
{
  const source = readSnapshot(await snapshotPath({}));
  const atlas = strFromU8(source.get(source.index.designs.find((d) => d.id === 'MC33-O01').svgUrl));
  const wire = { capHeight: 17, fill: GOLD, tracking: 3, weight: 1 };
    const colours = {
    '#000': CLOTH, '#fc0': GOLD, '#d4aa00': SHADE, '#d40000': RED, '#a00': RED, '#9000cc': BLUE, '#00247d': BLUE, '#00cf00': LEAF,
    '#fff': SILVER, '#e6e6e6': SILVER, '#e5e5e5': SILVER, '#ccc': SILVER, '#b3b3b3': '#b9bac2', '#b2b2b2': '#b9bac2', '#fb0': GOLD,
  };
  // The motto in the arms' own units, at the size it is worked on the crest.
  const blue = { capHeight: 9, fill: BLUE, tracking: 1.6, weight: 0.5 };
  const motto = say('SPLENDOR', fitted(thin, 'SPLENDOR', { ...blue, points: sampleQuadratics([[[28, 194.5], [56, 185], [84, 172.5]]]), from: 0.5, to: 57 })) +
    say('SINE', fitted(thin, 'SINE', { ...blue, points: [[80, 195], [114, 195]], from: 4, to: 30 })) +
    say('OCCASU', fitted(thin, 'OCCASU', { ...blue, points: sampleQuadratics([[[116, 173.5], [138, 183], [164, 190.5]]]), from: 2, to: 47 }));
  patch('MC33-O01', 353, 400, 'Conservation Officer — modern arms blazer crest',
    'Black cloth with the province’s present arms in gold bullion inside a rope frame: silver and scarlet mantling, the shield in full colour, silver ribbons lettered in blue and turned with scarlet, and a spray of dogwood.',
    path('M0 0H353V400H0Z', CLOTH) + '<g transform="translate(20 6)">' +
    frame(156.5, 201, 147, 155, 3.1, GOLD, 19) +
    `<g transform="${into(MODERN_BOX, [36, 57, 276, 341])}">${modernArms(atlas, { colours, motto, stag: { coat: GOLD, shade: SHADE }, ram: { coat: GOLD, shade: SHADE } })}</g>` +
    centred('CONSERVATION OFFICER', level(156.5, 22), 300, wire) +
    centred('BRITISH COLUMBIA', level(156.5, 385), 214, { ...wire, capHeight: 15 }) + '</g>');
}
