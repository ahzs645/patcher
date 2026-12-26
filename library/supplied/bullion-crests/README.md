# Bullion crests in their own colours

The hand-worked crests of the Fish & Game Branch (`MC24-O01`), the Fish & Wildlife Branch (`MC25-O01`) and
the Conservation Officers' blazers (`MC32-O01`, `MC33-O01`). The atlas draws the first three in a single
gold. Here each has the scarlet, green, blue and silver that are worked into it.

`compose.mjs` places the parts of `../provincial-arms` over the boxes they fill on each crest, and draws
the scrolls, frames and lettering. The two branch crests share one function and differ in their colours,
cloth and bottom scroll. Their scrolls are bands between two arcs, drawn once and mirrored, and every
caption is one evenly spaced line of type centred on its baseline.

- The arms are the clean reconstruction, not a trace of the hand-laid wire, so the animals stand a little
  differently from the ones on any single crest.
- MC33's photograph cuts off the first letter of the top line. The cloth is widened to hold it.
- The crests are sewn on cut cloth with no merrowed edge (`"border": "none"` in `profiles.json`).

```sh
node library/supplied/bullion-crests/compose.mjs
npm run library:import
```
