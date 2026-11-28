# Named outlines

Most patches in the library are a handful of outlines, which the atlas and the supplied packages drew
again and again as literal paths. They are now built from named measurements: 56 drawings carry a
named outline (47 from the atlas, 9 supplied), and 9 more (the UBC Patrol shield, the Parks
semicircles, the SPCA roundel) build theirs with the same module.

- `src/shapes.js` builds an outline from a spec: **arched** (a top edge, two straight sides and a base;
  the top straight, a quadratic bow or a circular arc; the base bowed down for a shield or up for a
  rocker; corners sharp, rounded the atlas's way or filleted; an optional tab under the base),
  **semicircle** and **ellipse**, and the exact inward offset of each (`insetPath`) for a border's
  inner edge. It is plain JavaScript, used by the import, the verifier, compose scripts and the app.
- `outlines.json` names the library's outlines: their measurements, the patches that use them, the
  literal atlas path each replaced (`fittedTo`) and how closely it covers it (`overlap`: shared area
  over combined, 1 is identical).
- `profiles.json` applies them to atlas drawings through the import's geometry profiles
  (`scripts/atlas-profiles.mjs`): a change names an `outline` instead of a literal revision, and the
  revised path carries `data-outline="<name>"`. Profiles in `../patch-adjustments` do the same for the
  rockers they refit. A patch may have a profile in each folder; they apply together.
- Compose scripts take them through `scripts/outlines.mjs` (`namedOutlinePath`, `replaceOutline`).

```bash
node scripts/fit-outline.mjs '<atlas path>' '<starting spec JSON>'           # fit a new outline
node library/supplied/outline-shapes/drawings.mjs > /tmp/drawings.json       # every profiled drawing
python3 library/supplied/outline-shapes/render_previews.py /tmp/drawings.json # previews and review
npm run library:import
```

`render_previews.py` needs Pillow, NumPy and resvg_py. `drawings.mjs` reads the atlas snapshot the
import downloads (`--zip` to name one).

## What uses them

| Outline | Patches | Overlap with the atlas path |
|---|---|---|
| ministry-shield | 16 ministry shields (S25-O03 … S56-O56) | 0.9992 |
| compact-co-shield | MC27–MC30, MC31-O02, MC31-O03, fish-culturist | 0.9993 |
| branch-shield, branch-shield-inner | 8 Fish & Game / Fish & Wildlife Branch shields | 0.9945, 0.9937 |
| rocker, rounded-rocker, parks-recreation-rocker, deputy-sheriff-rocker, highway-enforcement-rocker | 14 rockers | 0.9988–1 |
| two-line-flash, two-line-flash-inner | MC09-O01, MC14-O01, MC09-O02 (with a tab) | 1 |
| felt-cap-tab, game-dept-title, fish-game-title, inspector-tab (and their inner borders) | MC06, MC07, MC11-O01, MC11-O02, MC15 | 1 |
| campus-shield | S56-O59, S56-O21 | 0.9941 |
| expo-shield, expo-shield-inner | S56-O23 | 0.9996, 1 |

The UBC Patrol shield (S56-O57) is a measured arched outline in its own package
(`ubc-patrol-shield/review/photo-fit.json`); the Parks semicircles and the SPCA roundel build their
circles with the same module.

## Review

`review/measurements.json` and `review/comparison.webp` compare each rebuilt drawing with the one the
library held before, rendered at the same size: the smallest silhouette overlap is 0.9946 (the branch
shields) and at most 2.3 % of a drawing's pixels changed colour (along the branch shields' border band).
At card size the drawings are indistinguishable from before.

## Left as drawn

No symmetric outline covers these at 0.99 without a visible change, so they keep their literal paths:
S56-O60 (0.986), S56-O61 (0.984, a slanted base), S56-O44 (0.985), MC39-O01 and MC40-O01 (0.987).
S56-O20 is cubic curves traced from its photograph, S56-O22 a gabled tab, and S56-O24's Security shield
is built by `expo-emergency-service/compose-security.py`.

The waisted shields with pointed bases (S56-O01–O05, O12, O25, O39, O45, MC31-O01, O04, O06, MC34,
MC36) are not symmetric as drawn: each overlaps its own mirror image at only 0.935–0.989. An outline
for them would first have to decide, from the photographs, which side is right.
