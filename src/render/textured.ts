// Embroidery render: every stitch is a round thread lying in space, lit by one light.
//
// The stitches are drawn into a height field (z-buffer): each pixel keeps the highest thread over it,
// which way that thread runs and where across its width the pixel falls. Satin arches between its needle
// holes, fills lie on the relief map from the digitizer, and the merrow edge wraps over the cut edge as a
// roll. One pass then shades the lot: a thread is brightest where it lies across the light, dark where it
// dives into the cloth, and casts a shadow on what it stands above. The look follows from the geometry, so
// a satin letter, a fill and the edge catch the light the way they do on the photographed patches.

import type { DigitizeResult, StitchKind } from '../types';

export interface TexturedOptions {
  /** Output resolution, px per mm. */
  scale: number;
  /** Light azimuth in degrees (0 = from the right, 225 = from top-left). */
  lightDeg: number;
  /** Per-palette colour overrides. */
  colors: string[];
  borderColor: string | null;
  /** Draw only the first N needle points (sew-out animation). */
  limit?: number;
  /** Include drop shadow under the patch. */
  dropShadow: boolean;
  /** 'matte' = the soft sheen of patch thread; 'glossy' = bright rayon. */
  finish: Finish;
  /** What bare cloth is: 'twill' (the usual) or 'felt', as on early cut-edge tabs. */
  cloth?: Cloth;
}

export type Finish = 'matte' | 'glossy';
export type Cloth = 'twill' | 'felt';

/** Thread diameter as it lies on the patch, a little flattened. */
const THREAD_MM: Record<StitchKind, number> = { underlay: 0.32, fill: 0.46, satin: 0.42, border: 0.78 };

/** How each finish answers the light. */
const FINISH = {
  matte: { sheen: 0.3, power: 14 },
  glossy: { sheen: 0.72, power: 26 },
};

/** Height of the light above the cloth. */
const ELEVATION = (50 * Math.PI) / 180;
/** Spacing of the twill's yarns. */
const YARN_MM = 0.27;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function outlinePath(result: DigitizeResult, scale: number): Path2D {
  const p = new Path2D();
  for (const o of result.outlines) {
    for (let i = 0; i < o.length; i += 2) {
      if (i === 0) p.moveTo(o[0] * scale, o[1] * scale);
      else p.lineTo(o[i] * scale, o[i + 1] * scale);
    }
    p.closePath();
  }
  return p;
}

/** Small deterministic PRNG so re-renders don't shimmer. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function blockColor(result: DigitizeResult, opts: { colors: string[]; borderColor: string | null }, bi: number): string {
  const b = result.blocks[bi];
  if (b.kind === 'border') return opts.borderColor ?? (b.paletteIndex >= 0 ? opts.colors[b.paletteIndex] : b.color);
  return b.paletteIndex >= 0 ? opts.colors[b.paletteIndex] ?? b.color : b.color;
}

/** What the shading pass needs to know about each pixel. */
interface Field {
  w: number;
  h: number;
  /** Height above the cloth, mm; -1 where there is nothing. */
  z: Float32Array;
  /** Index into the colour table. */
  color: Uint8Array;
  /** Surface normal, x and y, -127..127. */
  nx: Int8Array;
  ny: Int8Array;
  /** Thread direction (half turn in 255 steps), or 255 for cloth. */
  dir: Uint8Array;
  /** Brightness of this thread, 128 = its own colour. */
  tone: Uint8Array;
}

const CHAIN = new Float32Array(4);
const FILAMENT = new Float32Array(8);
const CLOTH = 255;
const DIRS = 255;

/**
 * Lay one thread from (x0, y0) to (x1, y1), in px. `lift(t)` is the height of its underside in mm along the
 * way and `slope(t)` how steeply it climbs there (rise over run).
 */
function layThread(
  f: Field, x0: number, y0: number, x1: number, y1: number, radius: number, mmPerPx: number,
  color: number, tone: number, lift: Float32Array, twist: number,
  /** Width at the start as a share of the full width, and how far it takes to open out (px). */
  tip = 0.7, tipPx = radius * 1.6,
) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 0.2) return;
  const c = dx / len, s = dy / len;
  const N = lift.length - 1;
  const total = len + radius;          // the thread runs half a radius past each needle hole
  const start = -radius * 0.5;
  const thick = radius * mmPerPx * 0.9;
  let turn = Math.atan2(s, c);
  if (turn < 0) turn += Math.PI;
  const dir = Math.min(DIRS - 1, Math.floor((turn / Math.PI) * DIRS));
  const mmLen = len * mmPerPx;
  const yMin = Math.max(0, Math.floor(Math.min(y0, y1) - radius)), yMax = Math.min(f.h - 1, Math.ceil(Math.max(y0, y1) + radius));
  const xMin = Math.max(0, Math.floor(Math.min(x0, x1) - radius)), xMax = Math.min(f.w - 1, Math.ceil(Math.max(x0, x1) + radius));
  const rampPx = Math.min(radius * 1.6, total / 2);
  const openPx = Math.min(tipPx, total / 2);
  // The filaments of a thread each catch a little more or less light.
  const seed = Math.floor(twist * 1e4);
  for (let k = 0; k < 8; k++) FILAMENT[k] = ((Math.imul(seed + k * 7919, 2654435761) >>> 24) / 255 - 0.5) * 24;
  // Two plies, twisted together: a slow wave in the surface, about a turn every 0.8 mm.
  const wave = (2 * Math.PI * mmPerPx) / 0.8;
  for (let y = yMin; y <= yMax; y++) {
    // Only the pixels of this row inside the thread's strip.
    let a = xMin, b = xMax;
    if (Math.abs(s) > 1e-3) {
      const mid = x0 + ((y + 0.5 - y0) * c) / s, half = radius / Math.abs(s);
      a = Math.max(a, Math.floor(mid - half - 0.5));
      b = Math.min(b, Math.ceil(mid + half - 0.5));
    }
    for (let x = a; x <= b; x++) {
      const px = x + 0.5 - x0, py = y + 0.5 - y0;
      const along = px * c + py * s - start;
      if (along < 0 || along > total) continue;
      const across = -px * s + py * c;
      // Drawn in where it goes down through the cloth.
      const left = total - along;
      let r = radius;
      if (along < openPx) r *= tip + (1 - tip) * Math.sqrt(along / openPx);
      else if (left < rampPx) r *= 0.7 + 0.3 * Math.sqrt(left / rampPx);
      const u = across / r;
      if (u <= -1 || u >= 1) continue;
      const pos = (along / total) * N;
      const k = pos >= N ? N - 1 : pos | 0;
      const up = Math.sqrt(1 - u * u);
      const z = lift[k] + (lift[k + 1] - lift[k]) * (pos - k) + thick * up;
      const i = y * f.w + x;
      if (z <= f.z[i]) continue;
      f.z[i] = z;
      f.color[i] = color;
      f.dir[i] = dir;
      const climb = ((lift[k + 1] - lift[k]) * N) / mmLen;
      const ply = 0.16 * Math.sin(along * wave + twist - u * 1.7);
      const e = -climb * 0.8 + ply;
      const side = u * 0.54;            // patch thread lies flattened, not round
      let n1 = c * e - s * side, n2 = s * e + c * side;
      const n0 = 1 / Math.sqrt(1 + e * e);
      n1 *= n0; n2 *= n0;
      f.nx[i] = Math.max(-127, Math.min(127, n1 * 127));
      f.ny[i] = Math.max(-127, Math.min(127, n2 * 127));
      f.tone[i] = tone + FILAMENT[((u + 1) * 3.99) | 0];
    }
  }
}

/**
 * Twill: each upright yarn passes over two and under one, a step further along on every yarn, so the floats
 * line up into diagonal ribs with a dark furrow between them.
 */
function weaveCloth(f: Field, mask: Uint8ClampedArray, scale: number, color: number) {
  const p = YARN_MM * scale;
  // A weave finer than the pixels would only make bands, so it fades out at small sizes.
  const seen = Math.max(0, Math.min(1, (p - 1.6) / 2.2));
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      const i = y * f.w + x;
      if (mask[i * 4 + 3] < 128) continue;
      const col = x / p, ci = Math.floor(col), u = (col - ci) * 2 - 1;
      // Two yarns up, one down, a yarn's width further along each time.
      const run = (y / p + ci * 0.92) / 2.1, r = run - Math.floor(run);
      const vary = ((Math.imul(ci + Math.floor(run) * 31, 2654435761) >>> 24) / 255 - 0.5) * 12;
      f.color[i] = color;
      f.dir[i] = CLOTH;
      if (r < 0.72) {
        const q = r / 0.36 - 1;
        f.z[i] = 0.09 * seen * Math.sqrt(Math.max(0, 1 - q * q * 0.9)) * (1 - 0.3 * u * u);
        f.nx[i] = u * 46 * seen;
        f.ny[i] = q * 66 * seen;
        f.tone[i] = 128 + (10 + vary) * seen;
      } else {
        f.z[i] = 0;
        f.nx[i] = 0;
        f.ny[i] = 0;
        f.tone[i] = 128 + (vary - 32) * seen;
      }
    }
  }
}

/** Felt: pressed wool, with no weave, only a soft unevenness and short fibres lying every way. */
function pressFelt(f: Field, mask: Uint8ClampedArray, scale: number, color: number) {
  const rnd = mulberry32(77);
  const n = 128, bumps = new Float32Array(n * n);
  for (let i = 0; i < bumps.length; i++) bumps[i] = rnd() - 0.5;
  const at = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi;
    const g = (u: number, v: number) => bumps[(((yi + v) & (n - 1)) * n) + ((xi + u) & (n - 1))];
    return (g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b;
  };
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      const i = y * f.w + x;
      if (mask[i * 4 + 3] < 128) continue;
      const X = x / scale, Y = y / scale;
      const soft = at(X * 1.6, Y * 1.6), fine = at(X * 7 + 11, Y * 7 + 5);
      f.color[i] = color;
      f.dir[i] = CLOTH;
      f.z[i] = 0.05 + soft * 0.05;
      f.nx[i] = (at(X * 7 + 40, Y * 7) + soft) * 34;
      f.ny[i] = (at(X * 7, Y * 7 + 40) + soft) * 34;
      f.tone[i] = 126 + soft * 14 + fine * 22;
    }
  }
}

/** Box blur, into a new array. Pixels with nothing there count as cloth level. */
function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  const k = 1 / (2 * r + 1);
  const at = (v: number) => (v > 0 ? v : 0);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += at(src[o + Math.min(w - 1, Math.max(0, x))]);
    for (let x = 0; x < w; x++) {
      tmp[o + x] = acc * k;
      acc += at(src[o + Math.min(w - 1, x + r + 1)]) - at(src[o + Math.max(0, x - r)]);
    }
  }
  const acc = new Float32Array(w);
  for (let y = -r; y <= r; y++) { const o = Math.min(h - 1, Math.max(0, y)) * w; for (let x = 0; x < w; x++) acc[x] += tmp[o + x]; }
  for (let y = 0; y < h; y++) {
    const o = y * w, add = Math.min(h - 1, y + r + 1) * w, sub = Math.max(0, y - r) * w;
    for (let x = 0; x < w; x++) { out[o + x] = acc[x] * k; acc[x] += tmp[add + x] - tmp[sub + x]; }
  }
  return out;
}

export function renderTextured(result: DigitizeResult, opts: TexturedOptions, target?: HTMLCanvasElement): HTMLCanvasElement {
  const { scale } = opts;
  const W = Math.round(result.widthMm * scale), H = Math.round(result.heightMm * scale);
  const canvas = target ?? document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;

  const patch = document.createElement('canvas');
  patch.width = W;
  patch.height = H;
  const ctx = patch.getContext('2d', { willReadFrequently: true })!;
  const n = W * H;
  const f: Field = {
    w: W, h: H, z: new Float32Array(n).fill(-1), color: new Uint8Array(n),
    nx: new Int8Array(n), ny: new Int8Array(n), dir: new Uint8Array(n), tone: new Uint8Array(n),
  };

  // Colour table: the cloth first, then one entry per thread.
  const main = result.clothIndex >= 0 ? result.clothIndex : result.coverage.indexOf(Math.max(...result.coverage));
  const table: [number, number, number][] = [hexToRgb(opts.colors[main] ?? '#777777')];
  const tableOf = new Map<string, number>();
  const colorIndex = (hex: string) => {
    let i = tableOf.get(hex);
    if (i === undefined) { i = table.length; table.push(hexToRgb(hex)); tableOf.set(hex, i); }
    return i;
  };

  ctx.fillStyle = '#000';
  ctx.fill(outlinePath(result, scale));
  (opts.cloth === 'felt' ? pressFelt : weaveCloth)(f, ctx.getImageData(0, 0, W, H).data, scale, 0);

  const rnd = mulberry32(1234);
  const mm = 1 / scale;
  const flat = new Float32Array(17);
  const { height, rasterW: rw, rasterH: rh, pxPerMm } = result;
  /** The digitizer's relief at a point in mm: fills are low at their edges and full in the middle. */
  const relief = (x: number, y: number) => {
    const xi = Math.floor(x * pxPerMm), yi = Math.floor(y * pxPerMm);
    return xi < 0 || yi < 0 || xi >= rw || yi >= rh ? 0 : height[yi * rw + xi];
  };
  let budget = opts.limit ?? Infinity;

  for (let bi = 0; bi < result.blocks.length && budget > 0; bi++) {
    const b = result.blocks[bi];
    const color = colorIndex(blockColor(result, opts, bi));
    const pts = b.points;
    const count = Math.min(pts.length / 2, budget);
    budget -= count;
    const jumps = new Set(b.jumps);
    const width = THREAD_MM[b.kind];

    if (b.kind === 'border') {
      // The zig-zag's way back runs under the edge, so what shows is one wrap per pair of needle points,
      // laid side by side over the roll.
      let slack = 0, px = NaN, py = NaN;
      for (let i = 1; i < count; i += 2) {
        const ix = pts[i * 2 - 2], iy = pts[i * 2 - 1], ox = pts[i * 2], oy = pts[i * 2 + 1];
        const across = Math.hypot(ox - ix, oy - iy);
        const nx = (ox - ix) / across, ny = (oy - iy) / across;
        slack = slack * 0.7 + (rnd() - 0.5) * 0.3;
        const roll = Math.min(0.85, across * 0.27) * (1 + slack * 0.1);
        for (let k = 0; k < flat.length; k++) {
          const t = (2 * k) / (flat.length - 1) - 1;
          // Steep where the needle goes in, round over the top, down past the cut edge.
          flat[k] = 0.05 + roll * Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 2.1)) + (rnd() - 0.5) * 0.02;
        }
        // No two needle holes are quite in line.
        const j = (rnd() - 0.5) * 0.14;
        const inX = ix + nx * (0.34 + j), inY = iy + ny * (0.34 + j);
        layThread(f, inX * scale, inY * scale, ox * scale, oy * scale,
          width * 0.5 * (1 + (rnd() - 0.5) * 0.12) * scale, mm, color, 128 + (rnd() - 0.5) * 11, flat, rnd() * 6.28,
          0.3, across * 0.42 * scale);
        // The overlock's looper thread runs along the inside as a small chain.
        const cx = ix + nx * 0.12, cy = iy + ny * 0.12;
        if (!Number.isNaN(px) && Math.hypot(cx - px, cy - py) < 1.2) {
          CHAIN.fill(0.2); CHAIN[1] = CHAIN[2] = 0.34;
          const lean = 0.06;
          layThread(f, (px + nx * lean) * scale, (py + ny * lean) * scale, (cx - nx * lean) * scale, (cy - ny * lean) * scale,
            0.17 * scale, mm, color, 124 + (rnd() - 0.5) * 12, CHAIN, rnd() * 6.28);
        }
        px = cx; py = cy;
      }
      continue;
    }

    for (let i = 1; i < count; i++) {
      if (jumps.has(i)) continue;
      let x0 = pts[i * 2 - 2], y0 = pts[i * 2 - 1], x1 = pts[i * 2], y1 = pts[i * 2 + 1];
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (b.kind === 'satin') {
        // A satin's zig and zag share their needle holes on the plan. On cloth the thread spreads until
        // they lie side by side, so each end moves a quarter of the way to the next hole on its rail.
        if (i + 1 < count && !jumps.has(i + 1)) {
          const ex = pts[i * 2 + 2] - x0, ey = pts[i * 2 + 3] - y0;
          if (ex * ex + ey * ey < 1) { x0 += ex / 4; y0 += ey / 4; }
        }
        if (i > 1 && !jumps.has(i - 1)) {
          const ex = pts[i * 2 - 4] - x1, ey = pts[i * 2 - 3] - y1;
          if (ex * ex + ey * ey < 1) { x1 += ex / 4; y1 += ey / 4; }
        }
      }
      const last = flat.length - 1;
      const loose = rnd() - 0.5;
      if (b.kind === 'satin') {
        // Satin stands up in proportion to its reach, over an underlay when it is raised.
        const rise = Math.min(0.5, 0.1 + len * 0.13) * (1 + loose * 0.22);
        const floor = b.raised ? 0.42 : 0.3;
        for (let k = 0; k <= last; k++) {
          const t = (2 * k) / last - 1;
          flat[k] = floor + rise * Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 2.6)) - (k === 0 || k === last ? 0.05 : 0) + loose * 0.05;
        }
      } else if (b.kind === 'fill') {
        for (let k = 0; k <= last; k++) {
          const t = k / last;
          const dip = 0.05 * Math.max(0, 1 - Math.min(t, 1 - t) * len * 2.2);
          // The map holds the finished surface; a fill that runs on under lettering stays down at its own height.
          const lie = Math.min(b.raised ? 1 : 0.45, relief(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t));
          flat[k] = 0.06 + lie * (b.raised ? 0.44 : 0.33) - dip + loose * 0.1;
        }
      } else {
        flat.fill(b.raised ? 0.2 : 0.02);
      }
      if (b.kind === 'satin') {
        // Needle holes along a satin edge are never in a perfect line.
        const e0 = (rnd() - 0.35) * 0.16 / len, e1 = (rnd() - 0.35) * 0.16 / len;
        const ex = x1 - x0, ey = y1 - y0;
        x0 -= ex * e0; y0 -= ey * e0; x1 += ex * e1; y1 += ey * e1;
      }
      const radius = width * 0.5 * (1 + (rnd() - 0.5) * 0.16) * scale;
      // The thread never lies perfectly straight between two holes.
      const sway = b.kind === 'fill' ? 0.05 : 0.025;
      layThread(f, (x0 + (rnd() - 0.5) * sway) * scale, (y0 + (rnd() - 0.5) * sway) * scale,
        (x1 + (rnd() - 0.5) * sway) * scale, (y1 + (rnd() - 0.5) * sway) * scale,
        radius, mm, color, 128 + (rnd() - 0.5) * (b.kind === 'fill' ? 20 : 22), flat, rnd() * 6.28);
    }
  }

  ctx.putImageData(shadeField(f, table, opts, scale), 0, 0);

  const la = (opts.lightDeg * Math.PI) / 180;
  const out = canvas.getContext('2d')!;
  out.clearRect(0, 0, W, H);
  if (opts.dropShadow) {
    out.save();
    // A tight shadow under the edge and a wide soft one round the patch.
    for (const [alpha, soft, off] of [[0.34, 0.5, 0.35], [0.26, 2.4, 1]]) {
      out.shadowColor = `rgba(20,16,12,${alpha})`;
      out.shadowBlur = soft * scale;
      out.shadowOffsetX = -Math.cos(la) * off * scale;
      out.shadowOffsetY = -Math.sin(la) * off * scale;
      out.drawImage(patch, 0, 0);
    }
    out.restore();
  } else {
    out.drawImage(patch, 0, 0);
  }
  return canvas;
}

/** Light the field: sheen along the threads, shade in the valleys, shadows behind what stands up. */
function shadeField(f: Field, table: [number, number, number][], opts: TexturedOptions, scale: number): ImageData {
  const { w, h, z } = f;
  const img = new ImageData(w, h);
  const d = img.data;
  const la = (opts.lightDeg * Math.PI) / 180;
  const flatL = Math.cos(ELEVATION), lz = Math.sin(ELEVATION);
  const lx = Math.cos(la) * flatL, ly = Math.sin(la) * flatL;
  const { sheen, power } = FINISH[opts.finish];

  // Thread sheen by direction: the highlight runs round a thread, so it shows on threads lying across
  // the light and fades on those pointing at it.
  const hl = Math.hypot(lx, ly, lz + 1);
  const acrossLight = new Float32Array(DIRS), tx = new Float32Array(DIRS), ty = new Float32Array(DIRS);
  for (let k = 0; k < DIRS; k++) {
    const a = ((k + 0.5) / DIRS) * Math.PI;
    tx[k] = Math.cos(a); ty[k] = Math.sin(a);
    const t = tx[k] * lx + ty[k] * ly;
    acrossLight[k] = Math.sqrt(1 - t * t);
  }

  // Valleys: how far a pixel lies below its surroundings, close by and further out.
  const near = blur(z, w, h, Math.max(1, Math.round(0.22 * scale)));
  const wide = blur(z, w, h, Math.max(2, Math.round(0.9 * scale)));
  // Shadow: look towards the light and see whether anything stands in the way.
  const steps = [0.18, 0.36, 0.62, 0.95].map((mm) => ({
    o: Math.round((lx / flatL) * mm * scale) + Math.round((ly / flatL) * mm * scale) * w, rise: (mm * lz) / flatL * 0.62,
  }));
  const pad = Math.ceil(scale) + 1;
  const grain = mulberry32(99);
  const noise = new Int8Array(65536);
  for (let i = 0; i < noise.length; i++) noise[i] = (grain() + grain() - 1) * 127;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const zi = z[i];
      if (zi < 0) continue;
      const nx = f.nx[i] / 127, ny = f.ny[i] / 127;
      const nz = Math.sqrt(Math.max(0.02, 1 - nx * nx - ny * ny));
      const cloth = f.dir[i] === CLOTH;
      let lit = nx * lx + ny * ly + nz * lz;
      if (lit < 0) lit = 0;

      let shadow = 0;
      if (x > pad && y > pad && x < w - pad && y < h - pad) {
        for (let k = 0; k < 4; k++) {
          const over = z[i + steps[k].o] - zi - steps[k].rise;
          if (over > 0) { const v = over * 5; if (v > shadow) shadow = v; }
        }
        if (shadow > 1) shadow = 1;
      }
      let hollow = (near[i] - zi) * 1.1 + (wide[i] - zi) * 0.35;
      hollow = hollow < 0 ? 0 : hollow > 0.62 ? 0.62 : hollow;

      let shade: number, shine = 0;
      if (cloth) {
        shade = 0.42 + 0.7 * lit;
        // Smooth yarn shows a little light of its own, which is what makes dark twill readable.
        shine = 0.09 * lit ** 6;
      } else {
        const k = f.dir[i];
        shade = 0.39 + 0.52 * lit * (0.6 + 0.4 * acrossLight[k]) + 0.17 * acrossLight[k];
        // Highlight: thread direction against the half vector, narrowed to the thread's crown.
        const th = (tx[k] * lx + ty[k] * ly) / hl;
        const nh = (nx * lx + ny * ly + nz * (lz + 1)) / hl;
        if (nh > 0) shine = sheen * (1 - th * th) ** 6 * nh ** power;
      }
      shade *= (1 - 0.42 * shadow) * (1 - hollow) * (f.tone[i] / 128);
      shade += (noise[(x * 7919 + y * 104729) & 65535] / 127) * 0.035;
      shine *= 1 - 0.8 * shadow;

      const [r, g, b] = table[f.color[i]];
      const top = Math.max(r, g, b, 1);
      const o = i * 4;
      // Light bounces between threads of one colour, so shade deepens the colour instead of greying it.
      const deep = shade < 1 ? (1 - shade) * 0.55 : 0;
      const put = (v: number) => {
        const own = v * shade * (1 - deep + deep * (v / top));
        return own + (255 - own) * shine * 0.5 + v * shine * 0.35;
      };
      d[o] = put(r); d[o + 1] = put(g); d[o + 2] = put(b);
      // Soften the outside edge by the share of neighbours that are part of the patch.
      let here = 9;
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) {
        here = 0;
        for (let v = -w; v <= w; v += w) here += +(z[i + v - 1] >= 0) + +(z[i + v] >= 0) + +(z[i + v + 1] >= 0);
      }
      d[o + 3] = here === 9 ? 255 : (here / 9) * 255;
    }
  }
  return img;
}
