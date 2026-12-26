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
import { face, fitted, sampleQuadratics } from '../lettering/lettering.mjs';
import { earlierArms, into, modernArms, MODERN_BOX, SHIELD } from '../provincial-arms/arms.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const thin = face('heros-regular');
const n = (v) => Number(v.toFixed(2)).toString();
const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}"${more}/>`;
/** A shape edged with gold wire. */
const wired = (d, fill, gold, width) => path(d, fill, ` stroke="${gold}" stroke-width="${width}" stroke-linejoin="round"`);
const say = (caption, body) => body.replace(/data-caption="[^"]*"/, `data-caption="${caption.replace('&', '&amp;')}"`);

const patch = (id, width, height, title, desc, body) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img"><title>${title}</title><desc>${desc}</desc>${body}</svg>`;
  mkdirSync(join(HERE, 'composed'), { recursive: true });
  writeFileSync(join(HERE, `composed/${id}.svg`), svg);
  console.log(`composed/${id}.svg: ${svg.length} bytes`);
};

const arms = earlierArms();
/** The small crown on the lion's head, worked in scarlet. */
const redCoronet = (red) => (s) => s.replace(/fill="#ffc928"( fill-rule="evenodd" d="M567\.64)/, `fill="${red}"$1`);

/**
 * The Fish & Game and Fish & Wildlife crests are one design, worked in different threads and with a
 * different branch scroll. In MC24-O01's units.
 */
function branchCrest({ gold, shade, red, scroll, letter, flagGround, flagLine, water, wave, jewel, branch, branchEnds }) {
  const supporter = { ink: shade, paper: gold };
  const words = { capHeight: 9.4, fill: letter, tracking: 1.6, weight: 0.6 };
  const w = 1.7;
  const ribbon = (d, fill = scroll) => wired(d, fill, gold, w);
  const quad = (...p) => sampleQuadratics([p]);
  return [
    // The long motto ribbon behind: its tails, side bands and curled ends.
    ribbon('M57 173L25 176L37 181L27 190L56 188Z'), ribbon('M216 159L246 156L237 163L247 169L218 173Z'),
    ribbon('M52 99L60 113C47 119 36 128 35 142C35 156 44 168 56 174L41 175C26 168 16 156 16 142C16 126 28 112 43 107Z'),
    ribbon('M203 86C212 94 228 97 238 108C246 117 248 127 247 138C246 150 240 157 230 161L216 161C226 154 232 146 232 134C232 120 224 113 212 107C207 105 203 103 201 101Z'),
    ribbon('M33 105C33 96 45 93 52 98C49 104 45 107 40 109C38 105 36 105 33 105Z', red),
    ribbon('M204 86C206 78 219 77 226 84C226 89 222 91 218 89C219 92 218 95 216 96C211 93 207 90 204 86Z', red),
    say('BRITISH', fitted(thin, 'BRITISH', { ...words, points: [[32, 151], [31.5, 143], [33, 133], [38, 124], [45, 117.5], [56, 111]], from: 1, to: 44 })),
    say('COLUMBIA', fitted(thin, 'COLUMBIA', { ...words, points: [[203, 97.5], [214, 103], [224, 109], [232, 118], [235.5, 128], [235.5, 138], [231, 149]], from: 7, to: 60 })),
    // The front of the motto.
    ribbon('M56 175C62 169 74 168 80 171L78 181L58 189Z'), ribbon('M56 187C58 181 66 184 78 177L79 181C73 187 64 191 57 190Z', red),
    ribbon('M192 164C196 157 210 156 220 160L220 172C210 170 200 170 192 164Z'), ribbon('M194 167C202 170 212 169 219 169C218 177 208 177 201 174Z', red),
    ribbon('M54 186C58 192 65 192 75 186C86 180 93 170 101 162L103 177C93 186 81 196 69 200C62 203 58 202 57 199Z'),
    ribbon('M166 161L176 159C186 168 196 176 207 177C214 178 219 176 222 172L223 185C217 189 205 187 196 183C186 178 178 175 166 174Z'),
    ribbon('M104 189L124 194L128 200L108 198Z', red), ribbon('M150 194C160 190 168 185 171 183L172 190L154 200Z', red),
    ribbon('M104 192C116 199 128 199 139 198C150 197 163 193 173 186L179 195C166 205 152 211 136 211C122 211 110 209 100 206Z'),
    say('SPLENDOR', fitted(thin, 'SPLENDOR', { ...words, capHeight: 9.4, weight: 0.4, points: quad([61.5, 199], [82, 193], [102, 172]), from: 1, to: 43 })),
    say('OCCASU', fitted(thin, 'OCCASU', { ...words, capHeight: 8.4, points: quad([168, 172], [190, 180], [221, 184.5]), from: 4, to: 49 })),
    say('SINE', fitted(thin, 'SINE', { ...words, capHeight: 8.4, points: quad([112, 206.5], [139, 210], [167, 201]), from: 14, to: 42 })),
    // The branch scroll.
    ribbon('M72 199C95 216 120 218 140 217.5C170 215 190 203 208 188L221 201C200 222 170 237 138 237.5C108 237 82 226 60 211Z'),
    say(branch, fitted(thin, branch, { ...words, capHeight: 11.5, weight: 1.1, points: sampleQuadratics([[[66, 211], [98, 233], [138, 233.5]], [[138, 233.5], [180, 233], [216, 200]]]), from: branchEnds[0], to: branchEnds[1] })),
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
    water: '#e3e4e2', wave: '#93a5bf', jewel: '#4f9a68', branch: 'FISH & GAME BRANCH', branchEnds: [9, 159],
  }));

// ---------------------------------------------------------------- MC25-O01, Fish & Wildlife Branch
patch('MC25-O01', 275, 289, 'Fish &amp; Wildlife Branch — bullion crest',
  'Round dark navy cloth with the province’s arms of 1906 in gold bullion: a crimson-lined crown, a violet, crimson and silver shield with a gold sun, and teal ribbons turned with crimson for the province’s name, the motto and the branch.',
  `<ellipse cx="137" cy="142" rx="134" ry="137" fill="#252b3a" data-role="border"/>` +
  `<g transform="translate(13 19) scale(.97)">` +
  branchCrest({
    gold: '#b1935a', shade: '#7a6236', red: '#c8193c', scroll: '#1f7f69', letter: '#c6a76c', flagGround: '#5c5aa6', flagLine: '#c9b27c',
    water: '#eef1f4', wave: '#a9bacb', jewel: '#2f8a5c', branch: 'FISH & WILDLIFE BRANCH', branchEnds: [6, 162],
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
    say('CONSERVATION', fitted(thin, 'CONSERVATION', { ...wire, points: flat(28, 22), from: 23, to: 194 })) +
    say('OFFICER', fitted(thin, 'OFFICER', { ...wire, points: flat(28, 20), from: 205, to: 302 })) +
    say('BRITISH', fitted(thin, 'BRITISH', { ...wire, capHeight: 15, points: flat(377, 368), from: 85, to: 150 })) +
    say('COLUMBIA', fitted(thin, 'COLUMBIA', { ...wire, capHeight: 15, points: flat(377, 367), from: 157, to: 261 })) +
    say('ENVIRONMENT', fitted(thin, 'ENVIRONMENT', { ...wire, capHeight: 18, points: flat(405, 399), from: 81, to: 254 })));
}

// ---------------------------------------------------------------- MC33-O01, Conservation Officer
{
  const source = readSnapshot(await snapshotPath({}));
  const atlas = strFromU8(source.get(source.index.designs.find((d) => d.id === 'MC33-O01').svgUrl));
  const wire = { capHeight: 17, fill: GOLD, tracking: 3, weight: 1 };
  const flat = (y0, y1) => [[-10, y0], [349, y1]];
  const colours = {
    '#000': CLOTH, '#fc0': GOLD, '#d4aa00': SHADE, '#d40000': RED, '#a00': RED, '#9000cc': BLUE, '#00247d': BLUE, '#00cf00': LEAF,
    '#fff': SILVER, '#e6e6e6': SILVER, '#e5e5e5': SILVER, '#ccc': SILVER, '#b3b3b3': '#b9bac2', '#b2b2b2': '#b9bac2', '#fb0': GOLD,
  };
  // The photograph cuts the first letter off, so the cloth is carried out as far on the left as on the right.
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
    say('CONSERVATION', fitted(thin, 'CONSERVATION', { ...wire, points: flat(26, 20), from: 7, to: 187 })) +
    say('OFFICER', fitted(thin, 'OFFICER', { ...wire, points: flat(22, 18), from: 209, to: 309 })) +
    say('BRITISH', fitted(thin, 'BRITISH', { ...wire, capHeight: 15, points: flat(388, 387), from: 59, to: 143 })) +
    say('COLUMBIA', fitted(thin, 'COLUMBIA', { ...wire, capHeight: 15, points: flat(386, 381), from: 170, to: 281 })) + '</g>');
}
