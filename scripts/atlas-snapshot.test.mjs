import { deepEqual, equal } from 'node:assert/strict';
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { readSnapshot } from './atlas-snapshot.mjs';

test('photographs keep a usable Drive link, then fall back to the original address', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'patch-catalogue-'));
  const zip = join(folder, 'wrapped.zip');
  const sources = [
    { sourceId: 'S1', driveUrl: 'https://drive.example/1', originalSourceUrl: 'https://original.example/1' },
    { sourceId: 'MC2', driveUrl: null, originalSourceUrl: 'https://original.example/2' },
    { sourceId: 'MC3', originalSourceUrl: 'https://original.example/3' },
    { sourceId: 'S4' },
    { sourceId: 'S5', driveUrl: ' ', originalSourceUrl: ' https://original.example/5 ' },
    { sourceId: 'S6', driveUrl: 'javascript:void(0)', originalSourceUrl: 'bad link' },
  ];
  writeFileSync(zip, zipSync({
    'atlas/dist/assets/reconstructions.json': strToU8('{"designs":[]}'),
    'atlas/dist/assets/catalogue.json': strToU8(JSON.stringify({ sources })),
  }));
  t.after(() => { unlinkSync(zip); rmdirSync(folder); });
  const { sources: links } = readSnapshot(zip);
  deepEqual([...links], [
    ['S1', 'https://drive.example/1'],
    ['MC2', 'https://original.example/2'],
    ['MC3', 'https://original.example/3'],
    ['S4', null],
    ['S5', 'https://original.example/5'],
    ['S6', null],
  ]);
  equal(links.has('unlisted'), false);
});
