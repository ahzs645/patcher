# Shoulder shields

Two shields built as clean vectors: a few curves mirrored about the axis, simple repeated shapes, and
captions set as evenly spaced lines of type.

| Drawing | Construction | Reused |
|---|---|---|
| `MC36-O01` Conservation Officer, gold trim | One half of six curves, mirrored; two captions on arcs about the axis | The arms the atlas already carries (`../provincial-arms`), in this patch's threads, with a plain ribbon |
| `S29-O03` Parks hikers shield | One shield outline at four sizes; a rule and PARKS on concentric arcs; mountains, poplars, hikers and flowers each drawn by one function | The atlas's slab capitals |

The typefaces are substitutes. Each drawing carries its thread colours, and `profiles.json` lists the same
colours as the patch's `fixedPalette`, so small parts keep their own thread instead of joining a neighbour's.

```sh
node library/supplied/shoulder-shields/compose.mjs
npm run library:import
```
