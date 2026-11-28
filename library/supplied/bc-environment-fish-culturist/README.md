# Fish Culturist / BC Environment — compact shield (`fish-culturist`)

A green shoulder patch with a white merrowed edge: **Fish Culturist** on the upper arc, the provincial
arms in a rounded frame, and **BC** with the flag over **Environment**. It is the same compact shield the
Conservation Officer Service wore in its BC Environment edition (MC30-O01, Conservation Officer
Service), in the ministry's other colours and with another role.

![The photograph and the drawing](compare.webp)

## How it is built

`compose.mjs` starts from MC30-O01's drawing (`../bc-co-environment-flag/composed/MC30-O01.svg`), which
keeps its outline (`compact-co-shield` in `../outline-shapes/outlines.json`), boxed arms, flag and
Environment, and changes three things:

| Part | Construction | From the photograph |
|---|---|---|
| Colours | The navy field becomes `#264c47`, the cream thread and edge `#f4f5f2` | The field's median green, uncalibrated and warmly lit; the thread is white |
| Heading | *Fish Culturist* in TeX Gyre Heros Bold, 7.0 units high, on the circle MC30-O01's heading stands on (fitted to its 19 letters: centre (50.04, 110.08), radius 97.02) | The heading spans 74.5 % of the patch's width |
| BC | TeX Gyre Heros, on MC30-O01's baseline and at its height and centre | A sans-serif, where MC30-O01 has a serif |

```bash
node library/supplied/bc-environment-fish-culturist/compose.mjs   # then npm run library:import
```

## Source and limits

`source/reference.jpg` is a 400 × 300 photograph of the patch on a ruler, supplied on 28 November 2026
(an `s-l400.jpg` listing image; the listing is not recorded). It is kept unchanged (SHA-256
`f3ff5da8…76e6`). Against the ruler the patch is about 3¼ inches wide.

The layout is MC30-O01's, and the photograph shows it is not quite this patch's. Overlaid at the same
height, the photographed heading sits lower, the footer higher and the arms' frame is larger, and the
patch is about 12 % wider for its height (1.14 against 1.02). Some of that may be the camera's tilt (the
ruler is seen at an angle), but not all of it: the rows don't line up at any one scale. Measuring this
patch's own layout needs a larger, straight-on photograph.

At that size the photograph shows the layout, the colours and the heading's wording and length, but not
the letterforms, the arms' stitched detail or the footer's exact proportions; those are MC30-O01's. The
heading may be slightly oblique on the patch; it is set upright here. No issue date is known.
