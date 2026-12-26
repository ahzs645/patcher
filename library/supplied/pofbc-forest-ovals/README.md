# PofBC Forest Ovals

PofBC's drawings of the Forest Service and Wildfire Service ovals (Internal Logos → Forests), with their
variants, as outlined SVG. `orgs.json` (`consolidate`) puts them in the place of the atlas's separate
reconstructions of the same ovals.

| Folder | What | Made by |
|---|---|---|
| `forest-service/` | The Forest Service tree oval: PofBC's colourways, Wildfire Management (colour and black), Fire Control, and the Airtanker Operations package | `capture.mjs` |
| `forests/` | British Columbia / Forests wildlife oval, and its Wildfire Service edition | `capture.mjs` |
| `long-ministry/` | The long ministry-name wildlife oval, its Wildfire Service edition, and Ministry of Forests | `capture.mjs` |
| `green-gold/` | PofBC's green-and-gold oval: full colour and a light-band recolour | `drawings.mjs` |

To rebuild, from the Patcher root:

```bash
# capture.mjs: in a PofBC checkout, run `npx vite --port 5190`, then
node library/supplied/pofbc-forest-ovals/capture.mjs http://localhost:5190 ../PofBC   # add file names to render only those
node library/supplied/pofbc-forest-ovals/drawings.mjs ../PofBC
python library/supplied/pofbc-forest-ovals/fit-specimen-scenes.py
npm run library:import
```

`capture.mjs` renders each variant in a browser with the same Forest Oval engine, recipe, theme and colours
PofBC's Internal Logos view uses, then reads each letter's position and angle back from the page and draws
it from the same font file (fontkit), so the result needs no fonts. The Noto Sans condensed face is
instanced from its variable font with fontTools (`pip install fonttools`). It needs Playwright
(`PLAYWRIGHT=/path/to/playwright/index.mjs` if it isn't installed here).

Each `.webp` is its SVG rendered in Chromium, cropped to the drawing, and scaled to 440 px.

These are reference-based reconstructions, not authenticated issue artwork. Colourways with no atlas entry
are generated recolours; `orgs.json` says which.

## Service editions

Fire Control and Wildfire Management are one drawing with different wording. They are versions in PofBC's
`src/internal/forestLogos.js`, drawn by `src/internal/forestOval.js` from options any version can take:

| Option | What it does |
|---|---|
| `banner: 'rocker'` | The service banner concentric with the oval, with round shoulders, in place of the square-cut ribbon |
| `scene: 'lakeshore'` | The oval's own tree, hills and treeline over golden brush, a lake and its bank |
| `marks: 'dots'` | Round marks between the upper and lower words |
| `edge: 10` | A sewn edge around the oval and its banner together |
| `content`, `roles`, `colours` | The wording, its typeface and size, and the threads |

For another service's patch, add a version there with its wording, then capture it here.

The light-band green-and-gold oval uses the historic conifer and foothills from the atlas study
`dist/assets/editable/F01-tree-light.svg` (`fit-specimen-scenes.py`).

PofBC's yellow-sky oval was printed on Forest Service posters, not sewn, so it is no longer copied here;
its atlas photographs (S04, S05, S54) are excluded in `orgs.json`, and PofBC keeps the oval in Internal Logos.
The green-and-gold oval's two generated black recolours, which no photograph shows, are dropped.
