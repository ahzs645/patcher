#!/usr/bin/env python3
"""Measure the S56-O57 patch in source/reference-1999.webp and write review/photo-fit.json.

    python3 library/supplied/ubc-patrol-shield/review/fit_photo.py

Needs NumPy, SciPy, OpenCV (opencv-python-headless) and Pillow. compose.mjs builds the drawing
from the JSON this writes, so the drawing can be rebuilt with Node alone.

Method, in the photograph's pixels:
  1. Turn the photo 0.6 degrees anticlockwise about (768, 600). The patch's straight lower edge is
     then level (its fitted slope goes from +0.62 to 0.00 degrees).
  2. Classify pixels by hue: navy cloth, gold thread, white thread. The patch is the largest closed
     region of the three; the field is the navy region with the lettering filled in.
  3. Fit the outline as geometry: a circular top, straight sides, a straight base and four corner
     fillets, symmetric about x = 762, by maximising its overlap
     with the patch silhouette mirrored about that axis. The gold edge's width is the inward offset
     whose shape best overlaps the field.
  4. Split each line of lettering into letters by its empty columns (letters that touch are fitted
     as a group), and measure UNIVERSITY's letters in polar coordinates about a centre on the axis.
  5. Fit the supplied shield's outline (source/ubc-patrol-shield.svg) to the embroidered shield's
     silhouette with a scale on each axis and an offset.

The drawing is symmetric. Each line of lettering and the shield are measured where the thread put
them, then centred on the axis; the offsets are recorded as `offsetPx` (negative: left of the axis).

Everything is written in drawing units: the patch is 100 units wide, origin at its top-left. The
outline is written as a spec for Patcher's src/shapes.js (circular top, straight sides and base,
circular fillets), which builds its path.
"""
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.optimize import least_squares, minimize

HERE = Path(__file__).resolve().parent
PHOTO = HERE.parent / 'source/reference-1999.webp'
OUT = HERE / 'photo-fit.json'
ROTATE = 0.6          # degrees anticlockwise
CENTRE = (768, 600)   # rotation centre
AXIS = 762.0          # the patch's vertical axis: axes of 760 and 764 fit the unmirrored silhouette equally (IoU 0.9895, 0.9893)


def classify(rgb):
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    h, s, v = (hsv[..., i].astype(int) for i in range(3))
    navy = (h >= 95) & (h <= 135) & (v < 140) & (s > 30)
    gold = (h >= 18) & (h <= 32) & (s > 110) & (v > 140)
    white = (s < 40) & (v > 190)
    return navy, gold, white


def largest(mask):
    lab, n = ndi.label(mask)
    return lab == 1 + int(np.argmax(ndi.sum(mask, lab, range(1, n + 1))))


def mirrored(mask):
    xs = np.arange(mask.shape[1])
    src = np.clip(np.round(2 * AXIS - xs).astype(int), 0, mask.shape[1] - 1)
    return (mask.astype(float) + mask[:, src].astype(float)) / 2 >= 0.5


# The outline: p = (yc, rt, h0, m, yb, rc, rb). Top: circle about (AXIS, yc) of radius rt. Right side:
# x = AXIS + h0 + m (y - 600). Base: y = yb. Fillets of radius rc (top corners) and rb (bottom corners).
def corners(p):
    yc, rt, h0, m, yb, rc, rb = p
    norm = np.hypot(1, m)
    inward = np.array([-1, m]) / norm
    side = lambda t: np.array([AXIS + h0 + m * (t - 600), t])
    centre = np.array([AXIS, yc])
    # The top fillet's centre is rc inside the side and rt - rc from the top's centre: solve for t.
    # side(t) = side(0) + t (m, 1), so |side(0) + rc inward - centre + t (m, 1)| = rt - rc is a quadratic in t.
    u0, v0 = side(0) + rc * inward - centre
    a = m * m + 1
    b = 2 * (u0 * m + v0)
    c = u0 * u0 + v0 * v0 - (rt - rc) ** 2
    t1 = (-b - np.sqrt(b * b - 4 * a * c)) / (2 * a)
    ct = side(t1) + rc * inward
    t2 = yb - rb - rb * m / norm
    cb = side(t2) + rb * inward
    return {
        'top': centre, 'rt': rt, 'rc': rc, 'rb': rb,
        'arcR': centre + (ct - centre) * rt / (rt - rc), 'sideTopR': side(t1), 'filletTopR': ct,
        'sideBottomR': side(t2), 'baseR': np.array([cb[0], yb]), 'filletBottomR': cb,
    }


def mirror(q):
    return np.array([2 * AXIS - q[0], q[1]])


def polygon(p, steps=48):
    k = corners(p)

    def arc(c, r, p0, p1):
        a0 = np.arctan2(p0[1] - c[1], p0[0] - c[0])
        a1 = np.arctan2(p1[1] - c[1], p1[0] - c[0])
        if a1 < a0:
            a1 += 2 * np.pi
        return [c + r * np.array([np.cos(a), np.sin(a)]) for a in np.linspace(a0, a1, steps)]

    m = mirror
    pts = arc(k['top'], k['rt'], m(k['arcR']), k['arcR'])
    pts += arc(k['filletTopR'], k['rc'], k['arcR'], k['sideTopR'])
    pts += [k['sideBottomR']] + arc(k['filletBottomR'], k['rb'], k['sideBottomR'], k['baseR'])
    pts += [m(k['baseR'])] + arc(m(k['filletBottomR']), k['rb'], m(k['baseR']), m(k['sideBottomR']))
    pts += [m(k['sideTopR'])] + arc(m(k['filletTopR']), k['rc'], m(k['sideTopR']), m(k['arcR']))
    return np.array(pts)


def raster(pts, shape):
    out = np.zeros(shape, np.uint8)
    cv2.fillPoly(out, [np.round(pts * 4).astype(np.int32)], 1, shift=2)
    return out.astype(bool)


def iou(a, b):
    return (a & b).sum() / (a | b).sum()


def inset(p, w):
    yc, rt, h0, m, yb, rc, rb = p
    return [yc, rt - w, h0 - w * np.hypot(1, m), m, yb - w, rc - w, rb - w]


def arched_spec(p, unit):
    """The fitted outline as an 'arched' spec for src/shapes.js, in drawing units: a circular top,
    straight sides and base, circular fillets. Its corners are where the sides meet the top circle."""
    yc, rt, h0, m, yb, rc, rb = p
    # (h0 + m (y - 600))^2 + (y - yc)^2 = rt^2, upper root.
    a = m * m + 1
    b = 2 * (m * (h0 - 600 * m) - yc)
    c = (h0 - 600 * m) ** 2 + yc * yc - rt * rt
    top = (-b - np.sqrt(b * b - 4 * a * c)) / (2 * a)
    half = h0 + m * (top - 600)
    cx, top_u = unit([AXIS, top])
    return {
        'shape': 'arched', 'curve': 'arc', 'corners': 'arc', 'cx': round(float(cx), 4),
        'top': round(float(top_u), 4), 'half': round(float(half * SCALE), 4),
        'arch': round(float((top - (yc - rt)) * SCALE), 4),
        'base': round(float(unit([0, yb])[1]), 4), 'baseHalf': round(float((h0 + m * (yb - 600)) * SCALE), 4),
        'rTop': round(float(rc * SCALE), 4), 'rBase': round(float(rb * SCALE), 4),
    }


def column_runs(mask, x0, x1, y0, y1):
    cols = mask[y0:y1, x0:x1].any(axis=0)
    runs, i = [], 0
    while i < len(cols):
        if cols[i]:
            j = i
            while j < len(cols) and cols[j]:
                j += 1
            if j - i >= 6:
                runs.append((x0 + i, x0 + j))
            i = j
        else:
            i += 1
    return runs


def shield_outline(steps=32):
    """The supplied shield's outer edge, in its own units (source/ubc-patrol-shield.svg, shield-field)."""
    def cubic(p0, p1, p2, p3):
        t = np.linspace(0, 1, steps)[:, None]
        return ((1 - t) ** 3) * p0 + 3 * ((1 - t) ** 2) * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3
    P = lambda x, y: np.array([x, y], float)
    pts = [P(20, 20), P(460, 20), P(460, 304)]
    pts += list(cubic(P(460, 304), P(460, 336), P(446, 354), P(420, 371)))
    pts += [P(240, 480), P(60, 371)]
    pts += list(cubic(P(60, 371), P(34, 354), P(20, 336), P(20, 304)))
    return np.array(pts)


photo = Image.open(PHOTO).convert('RGB')
straight = np.array(photo.rotate(ROTATE, resample=Image.BICUBIC, center=CENTRE, fillcolor=(0, 0, 0)))
navy, gold, white = classify(straight)
patch = ndi.binary_opening(ndi.binary_fill_holes(largest(ndi.binary_closing(navy | gold | white, iterations=6))), iterations=3)
field = largest(ndi.binary_fill_holes(ndi.binary_closing(navy, iterations=5)))

# 3. Outline.
fit = minimize(lambda p: 1 - iou(raster(polygon(p), patch.shape), mirrored(patch)),
               [1313, 1268, 520, -0.147, 1150, 70, 75], method='Nelder-Mead',
               options=dict(maxiter=4000, xatol=0.05, fatol=1e-7, adaptive=True))
outer = fit.x
widths = np.arange(25, 60, 0.5)
edge_scores = [iou(raster(polygon(inset(outer, w)), field.shape), mirrored(field)) for w in widths]
edge = float(widths[int(np.argmax(edge_scores))])

ys, xs = np.nonzero(raster(polygon(outer), patch.shape))
ORIGIN = np.array([xs.min(), ys.min()], float)
SCALE = 100 / (xs.max() + 1 - xs.min())
unit = lambda v: (np.asarray(v, float) - ORIGIN) * SCALE

# 4. Lettering, away from the gold edge.
ink = ndi.binary_opening(gold & (ndi.distance_transform_edt(patch) > 50), iterations=1)


def straight_line(text, groups, y0, y1, x0, x1, face, flat):
    runs = column_runs(ink, x0, x1, y0, y1)
    if len(runs) != sum(len(g[1]) for g in groups):
        raise ValueError(f'{text}: expected {sum(len(g[1]) for g in groups)} runs, found {len(runs)}')
    tops, bottoms, entries, i = [], [], [], 0
    for chars, idx in groups:
        a, b = runs[i][0], runs[i + len(idx) - 1][1]
        i += len(idx)
        rows = np.nonzero(ink[y0:y1, a:b].any(axis=1))[0]
        top, bottom = y0 + rows.min(), y0 + rows.max() + 1
        if all(ch in flat for ch in chars):
            tops.append(top)
            bottoms.append(bottom)
        entries.append({'text': chars, 'x0': float(unit([a, 0])[0]), 'x1': float(unit([b, 0])[0])})
    baseline, cap = float(np.median(bottoms)), float(np.median(bottoms) - np.median(tops))
    offset = (runs[0][0] + runs[-1][1]) / 2 - AXIS
    for e in entries:
        e['x0'] -= offset * SCALE
        e['x1'] -= offset * SCALE
    return {'face': face, 'baseline': float(unit([0, baseline])[1]), 'capHeight': cap * SCALE,
            'offsetPx': float(offset), 'groups': entries}


FLAT = set('BDEFHIKLMNPRTZ')
captions = {
    # OF is one run: its letters touch in the thread.
    'OF': straight_line('OF', [('OF', [0])], 198, 266, 700, 830, 'heros-regular', set('OF')),
    'BRITISH COLUMBIA': straight_line('BRITISH COLUMBIA', [
        ('B', [0]), ('R', [1]), ('ITI', [2]), ('S', [3]), ('H', [4]),
        ('C', [5]), ('O', [6]), ('L', [7, 8]), ('U', [9, 10]), ('M', [11]), ('B', [12]), ('I', [13]), ('A', [14]),
    ], 276, 362, 310, 1225, 'heros-regular', FLAT),
    'PATROL': straight_line('PATROL', [('P', [0]), ('A', [1]), ('T', [2]), ('R', [3]), ('O', [4]), ('L', [5])],
                            815, 1022, 460, 1050, 'roboto-condensed-bold', FLAT),
}
# UNIVERSITY: connected letters above OF, in polar coordinates about a centre on the axis.
upper = ink.copy()
upper[262:] = False
upper[:, :380] = False
upper[:, 1160:] = False
lab, _ = ndi.label(ndi.binary_closing(upper, iterations=2))
parts = []
for i, sl in enumerate(ndi.find_objects(lab)):
    yy, xx = np.nonzero(lab[sl] == i + 1)
    if len(yy) >= 300 and yy.min() + sl[0].start <= 195:
        parts.append(np.c_[xx + sl[1].start, yy + sl[0].start])
parts.sort(key=lambda c: c[:, 0].min())
merged = []
for c in parts:                                     # pieces of one letter overlap across (the S's lower curve)
    if merged and c[:, 0].min() <= merged[-1][:, 0].max():
        merged[-1] = np.vstack([merged[-1], c])
    else:
        merged.append(c)
parts = [np.vstack(merged[:2])] + merged[2:]        # the U's two strokes are joined only by a faint bowl
if len(parts) != 10:
    raise ValueError(f'UNIVERSITY: expected 10 letters, found {len(parts)}')
cents = np.array([c.mean(axis=0) for c in parts])
circle = least_squares(lambda q: np.hypot(cents[:, 0] - AXIS, cents[:, 1] - q[0]) - q[1], [1250, 1100])
cy = circle.x[0]
letters, inner, outer_r = [], [], []
for ch, c in zip('UNIVERSITY', parts):
    r = np.hypot(c[:, 0] - AXIS, c[:, 1] - cy)
    ang = np.degrees(np.arctan2(c[:, 0] - AXIS, cy - c[:, 1]))
    inner.append(np.percentile(r, 1))
    outer_r.append(np.percentile(r, 99))
    letters.append({'text': ch, 'a0': float(np.percentile(ang, 0.5)), 'a1': float(np.percentile(ang, 99.5))})
turn = (letters[0]['a0'] + letters[-1]['a1']) / 2       # the line's middle, in degrees right of the axis
for l in letters:
    l['a0'] -= turn
    l['a1'] -= turn
flat_idx = [i for i, ch in enumerate('UNIVERSITY') if ch in FLAT]
base_r = float(np.median([inner[i] for i in flat_idx]))
cap = float(np.median([outer_r[i] - inner[i] for i in flat_idx]))
captions['UNIVERSITY'] = {
    'face': 'heros-regular', 'centre': [float(unit([AXIS, cy])[0]), float(unit([AXIS, cy])[1])],
    'baselineRadius': base_r * SCALE, 'capHeight': cap * SCALE, 'letters': letters,
    'centreResidualPx': float(np.std(circle.fun)), 'offsetDegrees': float(turn),
}

# 5. Shield.
region = np.zeros_like(gold)
region[355:815, 520:990] = True
# The gold outline alone does not close; the gold and white thread closed together fill the shield.
silhouette = ndi.binary_opening(largest(ndi.binary_fill_holes(ndi.binary_closing((gold | white) & region, iterations=8))), iterations=2)
outline = shield_outline()
sfit = minimize(lambda q: 1 - iou(raster(outline * q[:2] + q[2:], silhouette.shape), silhouette),
                [428 / 440, 439 / 460, 540 - 20 * 428 / 440, 362 - 20 * 439 / 460], method='Nelder-Mead',
                options=dict(maxiter=3000, xatol=1e-4, fatol=1e-8, adaptive=True))
sx, sy, tx, ty = sfit.x
shield_offset = tx + 240 * sx - AXIS                    # the shield's own axis is x = 240
tx -= shield_offset

result = {
    'photo': {
        'file': 'source/reference-1999.webp', 'sha256': hashlib.sha256(PHOTO.read_bytes()).hexdigest(),
        'pixels': list(photo.size), 'rotateDegrees': ROTATE, 'rotateCentre': list(CENTRE), 'axisPx': AXIS,
        'unitsPerPixel': SCALE, 'originPx': ORIGIN.tolist(),
    },
    'frame': {'width': 100, 'height': float(np.ceil((ys.max() + 1 - ys.min()) * SCALE * 1000) / 1000)},
    'outline': {
        'outerPx': {k: float(v) for k, v in zip(['yc', 'rt', 'h0', 'm', 'yb', 'rc', 'rb'], outer)},
        'silhouetteIoU': float(1 - fit.fun),
        'edge': edge * SCALE, 'edgePx': edge, 'fieldIoU': float(max(edge_scores)),
        # The outer edge as a spec for src/shapes.js; compose.mjs draws the gold edge as a stroke
        # along its inset by half the band (insetPath).
        'spec': arched_spec(outer, unit),
    },
    'captions': captions,
    'shield': {
        'source': 'source/ubc-patrol-shield.svg',
        # Drawing units = translate(x y) scale(sx sy) applied to the supplied SVG's own units.
        'x': float(unit([tx, ty])[0]), 'y': float(unit([tx, ty])[1]), 'sx': float(sx * SCALE), 'sy': float(sy * SCALE),
        'silhouetteIoU': float(1 - sfit.fun), 'aspectChange': float(sy / sx), 'offsetPx': float(shield_offset),
    },
}
OUT.write_text(json.dumps(result, indent=1) + '\n')
print(json.dumps({'outline IoU': result['outline']['silhouetteIoU'], 'edge': edge, 'shield IoU': result['shield']['silhouetteIoU'],
                  'shield sy/sx': sy / sx, 'UNIVERSITY residual px': captions['UNIVERSITY']['centreResidualPx'],
                  'frame': result['frame']}, indent=1))
