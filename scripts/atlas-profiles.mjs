import { readFileSync } from 'node:fs';

import { along, face, sampleQuadratics, trackingFor } from '../library/supplied/lettering/lettering.mjs';
import { namedOutlinePath } from './outlines.mjs';

const condensed = face('roboto-condensed-bold');
const supplied = new URL('../library/supplied/', import.meta.url);

// A patch may have a profile in each folder (a crest refit and a parametric outline, say); they apply
// in this order, as one profile named for all of them. Its preview comes from the last folder.
const FOLDERS = ['badge-outlines', 'patch-adjustments', 'outline-shapes'];
const listed = new Map();
for (const folder of FOLDERS) {
  const profiles = JSON.parse(readFileSync(new URL(folder + '/profiles.json', supplied), 'utf8'));
  for (const profile of profiles) {
    for (const id of profile.ids) {
      const list = listed.get(id) ?? [];
      if (list.some((p) => p.folder === folder)) throw new Error('Duplicate geometry profile for ' + id + ' in ' + folder);
      listed.set(id, [...list, { ...profile, folder }]);
    }
  }
}

/** A profile's literal changes, whether given as `changes` or as one `original` / `path` pair. */
const changesOf = (profile) => profile.changes ?? [{
  original: `d="${profile.original}"`,
  revised: `d="${profile.path}"`,
  occurrences: profile.occurrences,
}];

export const atlasProfiles = new Map([...listed].map(([id, list]) => [id, list.length === 1 ? list[0] : {
  name: list.map((p) => p.name).join(' + '),
  folder: list.at(-1).folder,
  changes: list.flatMap(changesOf),
  captions: list.flatMap((p) => p.captions ?? []),
  note: list.map((p) => p.note).filter(Boolean).join(' '),
}]));

// Atlas rocker masters are 100 units wide. The quadratic baseline is in the
// existing caption group's coordinates, preserving the source-instance transform.
function fitRockerCaption(svg, row) {
  const opening = `<g data-caption="${row.text}">`;
  const start = svg.indexOf(opening);
  const end = svg.indexOf('</g>', start);
  if (start < 0 || end < 0 || svg.indexOf(opening, start + 1) >= 0) {
    throw new Error('Expected one atlas caption for ' + row.text);
  }
  const paths = svg.slice(start + opening.length, end);
  const fill = paths.match(/fill="(#[0-9a-fA-F]{6})"/)?.[1];
  if (!fill || paths.includes('<g')) throw new Error('Unexpected letter paths for ' + row.text);
  const top = row.baseline;
  const depth = row.riseAtEnds;
  const points = sampleQuadratics([[[0, top + depth], [50, top - depth], [100, top + depth]]]);
  const { text, capHeight, wordSpace, stretch = 1 } = row;
  const tracking = trackingFor(condensed, text, capHeight, row.span / stretch, { wordSpace });
  const caption = along(condensed, text, { points, capHeight, fill, tracking, wordSpace, stretch });
  return svg.slice(0, start) + caption + svg.slice(end + '</g>'.length);
}

/**
 * The text a change puts in place of its original: literal (`revised`), or a named outline from
 * library/supplied/outline-shapes/outlines.json (`outline`), written as the path's d and marked with
 * data-outline so the drawing says which measurements built it.
 */
const revisionOf = (change) => change.outline
  ? `d="${namedOutlinePath(change.outline)}" data-outline="${change.outline}"`
  : change.revised;

// Match the annotated atlas geometry exactly, including repeated rim strokes.
export function applyAtlasProfile(svg, profile) {
  for (const change of changesOf(profile)) {
    const { original, occurrences = 1 } = change;
    const parts = svg.split(original);
    if (parts.length !== occurrences + 1) throw new Error('Unexpected atlas geometry for ' + profile.name);
    svg = parts.join(revisionOf(change));
  }
  for (const row of profile.captions ?? []) svg = fitRockerCaption(svg, row);
  return profile.note ? svg.replace('</desc>', ' ' + profile.note + '</desc>') : svg;
}
