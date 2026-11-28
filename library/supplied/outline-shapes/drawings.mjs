#!/usr/bin/env node
// Each profiled patch's atlas drawing, the drawing the library holds now and the revised drawing its
// profile builds, as JSON on stdout, for the previews and the review (render_previews.py reads it).
//
//   node library/supplied/outline-shapes/drawings.mjs [--zip <atlas snapshot>] [ids…]
//
// With no ids, every patch that has a profile in outline-shapes/profiles.json, or a named outline in
// any profile. The atlas snapshot is the import's (scripts/atlas-snapshot.mjs downloads it once).

import { readFileSync, readdirSync } from 'node:fs';
import { strFromU8 } from 'fflate';
import { joinSvg, unwrapBlock } from '../../../src/library-join.js';
import { applyAtlasProfile, atlasProfiles } from '../../../scripts/atlas-profiles.mjs';
import { readSnapshot, snapshotPath } from '../../../scripts/atlas-snapshot.mjs';

const args = process.argv.slice(2);
const zipAt = args.indexOf('--zip');
const zip = zipAt >= 0 ? args.splice(zipAt, 2)[1] : undefined;
const usesOutline = (profile) => (profile.changes ?? []).some((c) => c.outline);
const ids = args.length ? args : [...atlasProfiles].filter(([, p]) => usesOutline(p)).map(([id]) => id);

const source = readSnapshot(await snapshotPath({ zip }));
// The drawing the library holds now, joined from its stored file and shared parts.
const library = new URL('../../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', library), 'utf8'));
const stored = new Map(manifest.orgs.flatMap((o) => o.patches.map((p) => [p.id, p.svg])));
const shared = new URL('shared/', library);
const paths = Object.assign({}, ...readdirSync(shared).filter((f) => f.startsWith('paths-'))
  .map((f) => JSON.parse(readFileSync(new URL(f, shared), 'utf8'))));
const store = { block: (id) => unwrapBlock(id, readFileSync(new URL(`${id}.svg`, shared), 'utf8')), path: (id) => paths[id] };
const current = (id) => joinSvg(readFileSync(new URL(stored.get(id), library), 'utf8'), store);
const out = {};
for (const id of ids) {
  const profile = atlasProfiles.get(id);
  const design = source.index.designs.find((d) => d.id === id);
  if (!profile || !design) throw new Error(`${id}: no profile or no atlas drawing`);
  const atlas = strFromU8(source.get(design.svgUrl));
  out[id] = { folder: profile.folder, profile: profile.name, atlas, current: current(id), revised: applyAtlasProfile(atlas, profile) };
}
process.stdout.write(JSON.stringify(out));
