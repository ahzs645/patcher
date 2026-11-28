// The library's named outlines: library/supplied/outline-shapes/outlines.json, built by src/shapes.js.
//
//   import { namedOutline, namedOutlinePath } from '../../../scripts/outlines.mjs';
//   namedOutlinePath('ministry-shield')      // the path the atlas profiles and compose scripts use
//
// An entry is a spec for outlinePath (src/shapes.js), plus `inset` (the outline moved inward by that
// much, via insetPath) and documentation fields that the builder ignores.

import { readFileSync } from 'node:fs';
import { insetPath, outlinePath } from '../src/shapes.js';

const FILE = new URL('../library/supplied/outline-shapes/outlines.json', import.meta.url);
const DOC = new Set(['about', 'fittedTo', 'overlap', 'patches']);

export const namedOutlines = JSON.parse(readFileSync(FILE, 'utf8')).outlines;

/** A named outline's spec, without its documentation fields. */
export function namedOutline(name) {
  const entry = namedOutlines[name];
  if (!entry) throw new Error(`No outline named "${name}" in outline-shapes/outlines.json`);
  return Object.fromEntries(Object.entries(entry).filter(([k]) => !DOC.has(k)));
}

/** The literal path a named outline was fitted to: the atlas's, which a profile or script replaces. */
export function fittedTo(name) {
  const path = namedOutlines[name]?.fittedTo;
  if (!path) throw new Error(`The outline "${name}" records no fittedTo path`);
  return path;
}

/** A named outline as an SVG path: the outline itself, or its inset when the entry gives one. */
export function namedOutlinePath(name) {
  const { inset, ...spec } = namedOutline(name);
  return inset ? insetPath(spec, inset) : outlinePath(spec);
}

/**
 * A drawing with a literal outline path replaced by a named one: every `d="<original>"` (exactly
 * `occurrences` of them) becomes the named outline's path, marked with data-outline. Compose scripts
 * use it the way the atlas profiles do (scripts/atlas-profiles.mjs).
 */
export function replaceOutline(svg, original, name, occurrences = 1) {
  const parts = svg.split(`d="${original}"`);
  if (parts.length !== occurrences + 1) {
    throw new Error(`expected ${occurrences} outline${occurrences === 1 ? '' : 's'} "${original.slice(0, 40)}…" to replace with ${name}, found ${parts.length - 1}`);
  }
  return parts.join(`d="${namedOutlinePath(name)}" data-outline="${name}"`);
}
