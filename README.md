# Patcher

Turn SVG patch art (e.g. [Wikimedia Commons police patches](https://commons.wikimedia.org/wiki/Category:SVG_police_patches))
into an embroidered patch: a side-by-side **Patch SVG** view and a textured **Embroidered** render,
plus a stitch plan and a Tajima `.dst` machine file.

```bash
npm install
npm run dev
```

Drop an SVG, pick a sample, or paste a URL (Commons `File:` page links work).

The **BC Forest Service** samples are the six presets of the [forestoval](https://github.com/ahzs645/forestoval)
live lettering editor (Forest Service, Forests, Forests · Wildfire Service, Long ministry, Long ministry · Wildfire,
Airtanker Operations), exported at their defaults with the lettering converted to outlines so they render
without the fonts installed. They are reference-based reconstructions, not official masters.

The **Patch and badge library** groups designs from the BC Forestry Patch Atlas by organization.
Choose a collection, then an organization such as BC Forest Service, BC Parks or BC Sheriff Service.
The patch collection has 126 cards covering 154 designs and variants. Related designs share a card.
For example, the Forest Service and Wildfire Service ovals use PofBC's Forest Oval artwork with a
switch for their colourways. The badge collection has 14 cards covering 14 metal badges, including the copper-toned
Junior Forest Warden shield. Opening a badge in Patcher previews it as embroidery.
`?patch=<id>` opens one directly (e.g. `?patch=S25-O01`), and an atlas id that was merged or replaced opens
the patch that took its place. [`library/README.md`](library/README.md) says where the patches come
from, how they are grouped, how repeated crests and outlines are stored once (29 MB of drawings in
8 MB, joined back byte for byte), and how to re-import and verify them (`npm run library:import`,
`npm run library:verify`).

**Views:** Compare (wipe slider), Side by side, Embroidered, Stitch plan, Patch SVG — shared pan/zoom,
pinch-zoom on touch, sew-out simulator with scrubber. Keys: `1`–`5` views, `Space` play, `F` fit, `O` open.

**Raised lettering:** text in the SVG (`<text>`, or outlined lettering its drawing marks as such: `data-live-text` as
forestoval exports it, a `data-caption` group, `data-letter` / `data-char` / `data-glyph` on each letter, or an id such as
`upper-lettering` or `header-letter-03-T`) is sewn the way a digitizer sews type: the fill behind it runs on underneath, then each letter goes on top as satin
columns over a centre-walk underlay. Switch it off under Stitches → Lettering, or set any thread to Auto / Flat / Raised
in the Threads tab (e.g. raise a logo's outline, or keep a colour flat).

**Cloth ground:** Stitches → Ground (`ground: 'cloth'`) leaves the colour lying just inside the edge unsewn, as bare twill, the way most
cloth patches are made; `groundColor` picks another colour. The stitch count drops accordingly.

**Patch profiles:** `library/profiles.json` records what a source photograph shows about one patch that its drawing
cannot: which colour is the cloth (`groundColor`), the edge (`borderColor`, `borderWidthMm`), the direction an area is
sewn in (`fillAngles`, by colour), an area sewn in another thread than its drawn colour (`areas`), felt instead of twill
(`cloth`), and thread colour corrections (`threads`). `profileParams(id)` gives the digitizing
settings and `threadColors(profile, palette)` the colours to render with. The drawings are not edited.

**Fixed artwork palettes:** For flat, manually reconstructed artwork, pass `fixedPalette: ['#28316F', '#BAC0B8', '#DBD9C0', '#8BB9C9']` in the digitizer parameters or a patch profile. The supplied palette replaces automatic colour discovery and ignores `maxColors` and `colorTolerance`. Exact pixels retain their colour; blended edge pixels snap to the closest declared colour. Only used colours are returned, in declared order. The physical minimum stitch/region size still applies. Omit the palette or pass `[]` to retain automatic quantization for gradients and photographs. The standalone library viewer exposes a Preserve artwork colors switch for profiled designs. S56-O47 uses four reconstructed colours, not verified historical thread samples. `npm run test:palette` runs the focused regression checks locally.

**Checking a change:** `npm run sew:check` sews every library patch in a real browser (it needs Playwright) and writes
a PNG and a report line for each: stitches by kind, raised share, longest stitch, time. Run it before and after into two
`--out` folders and compare; `--profiles` applies each patch's profile.

**Exports:** embroidered PNG mockup, Patch SVG, Tajima `.dst`, Melco `.exp` (lock stitches, trims,
long-stitch splitting), plus design details and a thread sequence matched to Brother / Janome charts.

## Using Patcher in another project

Patcher is also a library, meant to be added as a git submodule and installed as a local package:

```bash
git submodule add -b main https://github.com/ahzs645/patcher.git vendor/patcher
npm install ./vendor/patcher        # adds "patcher": "file:vendor/patcher"
```

It ships TypeScript source, so the host needs a bundler that compiles it and its Web Worker. Vite does
both with no configuration. There are two entry points:

```js
import { createDigitizer, renderTextured, writeDst, writeExp } from 'patcher'
import { LIBRARY, orgsBySector, findPatch, loadPatchSvg } from 'patcher/library'

const digitizer = createDigitizer()                      // a Web Worker; { worker: false } runs inline
const result = await digitizer.digitize(svgText, { widthMm: 90 })
const canvas = renderTextured(result, {
  scale: 8, lightDeg: 225, colors: result.palette, borderColor: result.borderColor, dropShadow: true
})
const dst = writeDst(result, 'patch')                    // Uint8Array, Tajima .dst
```

`patcher` is the digitizer, renderers and exporters (`src/index.ts`). `patcher/library` is the patch library
(`src/library.ts`), kept separate so apps that only digitize don't bundle it. Clone the host with
`--recurse-submodules`, or run `git submodule update --init` after cloning.
[PofBC](https://github.com/ahzs645/PofBC) uses it this way for its Patches view.

## Pipeline

1. **Rasterise** the SVG with the browser (`src/svg.ts`) so text, gradients, clip paths, `<use>` and CSS all work,
   plus a lettering-only pass (everything else hidden) that marks which regions are text.
2. **Thread colours** (`src/digitize/quantize.ts`): histogram + greedy distinct colours, majority filter.
3. **Regions** (`src/digitize/regions.ts`): connected components, speck absorption, distance fields, outline trace.
4. **Stitches** (`src/digitize/stitches.ts`, runs in a Web Worker):
   - tatami fill on a canvas-anchored row grid with 4-step stagger + 90° underlay (inkstitch),
   - hidden travel stitches instead of trims where the path stays under unsewn rows (bastidor + inkstitch),
   - satin that follows the stroke via edge-normal rungs + occupancy mask (PEmbroider), falling back to fixed-angle satin,
   - raised regions (lettering, or threads set to raised) sewn last: the neighbouring fill is extended under them,
     then satin columns marched along each stroke (shortest chord through the centreline, short stitches on tight
     curves) over a centre-walk + zig-zag underlay, with a fixed-angle satin for junction corners,
   - petals, frames and other shapes up to 6.5 mm wide as satin from edge to edge; wider motifs filled across their own width,
   - merrow / satin border, as wide as the edge band the drawing has, along the traced cut edge.
5. **Render** (`src/render/textured.ts`): every stitch is a round thread laid into a height field. Each pixel keeps
   the highest thread over it, its direction and where across the thread it falls, and one pass then lights the
   lot. Threads are brightest lying across the light, satin arches between its needle holes, the merrow edge is a
   roll with its needle bites and chain on the inside, and what stands up casts a shadow. Bare cloth is woven
   twill, or `cloth: 'felt'`.
