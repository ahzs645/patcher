# University / British Columbia / Patrol — upper shield (S56-O57)

The drawing is measured from a photograph of the patch, `source/reference-1999.webp` (1588 × 1191). The
same patch appears in the atlas as S56-O57, an 80 × 65 crop of a collector board. The centre is a
supplied redrawing of the arms as they are embroidered, `source/ubc-patrol-shield.svg`.

![The photograph, the previous drawing and this one](review/comparison.webp)

## What was measured

`review/fit_photo.py` writes `review/photo-fit.json`, and `compose.mjs` builds the drawing from it with
Node alone. Coordinates are in drawing units: the patch is 100 units wide and, as measured, 100 high.

| Part | Construction | From the photograph |
|---|---|---|
| Outline | A circular top (radius 113.4 at the edge's centreline), straight sides narrowing downward, a straight base and four fillets, symmetric | Fitted to the patch's silhouette: IoU 0.992 |
| Gold edge | A stroke 3.66 units wide along the middle of the band | The inward offset that best meets the navy field: 40.5 px |
| UNIVERSITY | Each letter at its measured angle on an arc about the axis, scaled across to its measured width | Letter centres lie on the arc within 6.4 px (standard deviation) |
| OF, BRITISH COLUMBIA, PATROL | Each letter, or group of touching letters (OF, I-T-I), scaled across to its measured span, on its line's measured baseline and cap height | Cap heights 5.15, 5.96 and 16.44 units |
| Sun's rays | Eleven wavy strokes, drawn in `compose.mjs` in place of the supplied hairlines | Each ray's line and the width of its stitching |
| Shield | `source/ubc-patrol-shield.svg`, fitted with a scale on each axis | Silhouette IoU 0.975, at 98.4 % of the drawing's height-to-width ratio |

The photograph is turned 0.6° anticlockwise before measuring, which levels the patch's straight base
(from +0.62° to 0.00°). The drawing is symmetric about x = 50. Each line and the shield were measured
where the thread put them, then centred: OF sits 2 px right of the patch's axis, BRITISH COLUMBIA 4 px
right, PATROL 3 px left, the shield 7.4 px left and UNIVERSITY 0.12° right. Those are embroidery or camera
offsets, not part of the design.

The letter outlines are the atlas's caption faces from `../lettering/glyphs`: TeX Gyre Heros Regular for
the upper lines and Roboto Condensed Bold for PATROL. They are placed letter by letter, so the spacing and
widths are the patch's, but the letterforms and stroke weight are not a recovered embroidery alphabet.
The thread is heavier than Heros Regular.

Colours are the atlas's navy `#162039` and gold `#c19a4f`. The supplied shield's own navy and gold are
set to those. The photograph's median thread colours (navy `#1e1f2f`, gold `#c7a253`, white `#ebe6ec`) are
uncalibrated and lit warm.

## Overlay analysis

`review/render_review.py` overlays both drawings on the straightened photograph and writes
`review/measurements.json`, the figures below and `preview-S56-O57.webp`. The new drawing needs no
registration: it is placed by the fit's own frame. The previous drawing, `review/previous-S56-O57.svg`
(the atlas shield with the Wikimedia Commons arms, SHA-256 `c7ea0197…8c67`), gets the single
whole-patch fit (a scale on each axis and an offset) that best overlaps the silhouette. Neither is warped
locally.

![The new drawing's gold (cyan) and white (magenta) edges over the photograph](review/overlay.webp)

Agreement with the photograph's thread, by region. The scores are IoU between the drawing's colour and
the thread of that colour, classified by hue:

| Region | Previous gold | New gold | Previous white | New white |
|---|---:|---:|---:|---:|
| Whole patch | 0.280 | 0.512 | 0.062 | 0.628 |
| Gold edge | 0.601 | 0.707 | | |
| UNIVERSITY | 0.124 | 0.411 | | |
| OF | 0.069 | 0.445 | | |
| BRITISH COLUMBIA | 0.075 | 0.329 | | |
| Shield | 0.081 | 0.303 | 0.063 | 0.629 |
| PATROL | 0.100 | 0.362 | | |
| Silhouette | 0.968 | 0.988 | | |

![Previous and new, detail](review/details.webp)

What the overlay shows:

- **The outline was the previous drawing's largest error.** The atlas shield was 87 wide and 76 high, with
  sides converging to a base two-thirds the width of the top. The patch is square in outline, and its
  base is about three-quarters the width of the top. The fillets at all four corners follow the merrow.
- **The upper lines sit higher and closer together.** UNIVERSITY's arc, OF and BRITISH COLUMBIA now fall
  on their thread. With the whole-patch fit, the previous drawing's lines fall about a cap height lower.
- **PATROL is tall and condensed.** Its letters are 16.4 units tall and 6.4 to 7.6 units wide. The previous
  drawing's letters were shorter and wider. The new outlines cover 85 % of PATROL's thread. Its precision
  (39 %) is low partly because the classifier misses the shaded sides of the satin stitches, which the
  drawing does fill.
- **The supplied shield matches the embroidery closely.** Its outline overlaps the shield's silhouette at
  IoU 0.975 and is 1.6 % taller relative to its width than the stitched shield. The four white bands fall
  within 0–5 px of the stitched ones, the book is in place, and the sun's top is 5 px high. The rays
  are drawn at their sewn width and cover their thread (gold recall 82 %). The shield is centred on the
  patch where the sewn one sits 7 px left, which holds its gold precision down.
- **Gold IoU is limited by letter weight.** The drawn letters are thinner than the satin stitches, so
  they cover 57–64 % of the upper lines' thread. A heavier face, or a stroke added to the captions, would
  raise that. Neither is a recovered alphabet, so this drawing leaves the weight as it is.

The photograph has no scale, so physical size is not measured. The thread classes come from an
uncalibrated, warmly lit photograph, and the figures show it straightened, not corrected for perspective.

## Rebuild

From the Patcher repository root:

```sh
python3 library/supplied/ubc-patrol-shield/review/fit_photo.py      # only after changing the fit
node library/supplied/ubc-patrol-shield/compose.mjs
python3 library/supplied/ubc-patrol-shield/review/render_review.py  # figures, measurements, preview
npm run library:import
```

`fit_photo.py` needs NumPy, SciPy, OpenCV (`opencv-python-headless`) and Pillow. `render_review.py`
also needs `resvg_py`. `compose.mjs` needs only Node.

## Sources

- `source/reference-1999.webp` is a supplied 1588 × 1191 photograph of the patch, kept unchanged
  (SHA-256 `78d190d9…8bda`). It was supplied on 28 November 2026 with the title "University of British
  Columbia patch - 1999", a seller's listing name. The year is the seller's: no record of when UBC Patrol
  adopted or issued the patch is cited, so it dates this specimen's listing, not the design.
- `source/ubc-patrol-shield.svg` is a supplied redrawing of the embroidered arms, made from a photograph
  of the patch (its metadata names `image(20261128-194801).png`): navy field, gold border and divider, an
  open book, four wavy white bands and a rising sun with eleven rays. It was received on 28 November 2026,
  and is kept unchanged (SHA-256 `0a36fbf7…2768`).
- The previous edition (until 28 November 2026) put the Wikimedia Commons drawing of the UBC arms
  ([File:British columbia univ coat arms.svg](https://commons.wikimedia.org/wiki/File:British_columbia_univ_coat_arms.svg),
  public domain, after the 1915 design) in the atlas shield. The embroidered arms are simpler: there is no
  TUUM EST motto on the book and no blue field in the chief. `review/previous-S56-O57.svg` keeps that
  drawing for the comparison.
