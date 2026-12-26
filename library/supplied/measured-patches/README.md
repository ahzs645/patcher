# Patches measured from their photographs

Three patches whose earlier drawings had the wrong wording size, scene or silhouette, redrawn from
measurements of the patch. Drawing units are pixels of the photograph crop each was measured in.

| Drawing | Measured | Reused |
|---|---|---|
| `MC36-O01` Conservation Officer, gold trim | Outline; both arched lines, by their ends, baseline and cap height | The arms the atlas already carries (`../provincial-arms`), in this patch's threads, with a plain ribbon |
| `S29-O03` Parks hikers shield | Frame, rule, poplars, two mountains, lake, meadow, flowers and hikers | `../lettering` slab capitals |
| `FO-fire-control` Fire Control | Conifer, far hills, reeds and water; the rocker; three lines of lettering | `../lettering` capitals |

`trace.py` traces the MC36 outline and the Fire Control scene into `measured/shapes.json`. `compose.mjs`
draws all three from that file and the measurements written in it. The camera's tilt is taken out by
making the outlines symmetric.

The letter outlines are substitute faces placed at the measured size, not recovered embroidery
alphabets. Each drawing carries its thread colours, and `profiles.json` lists the same colours as the
patch's `fixedPalette`, so small parts keep their own thread instead of joining a neighbour's.

```sh
python3 library/supplied/measured-patches/trace.py CROPS_DIR   # only to trace again; needs OpenCV
node library/supplied/measured-patches/compose.mjs
npm run library:import
```
