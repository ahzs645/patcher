#!/usr/bin/env python3
"""Measure the shapes that compose.mjs draws, from photographs of the patches.

  python3 library/supplied/measured-patches/trace.py CROPS_DIR

CROPS_DIR holds the photographs (MC36-O01.webp, R11-O01.webp; PofBC keeps them in
public/patch-review/crops). Only outlines are written, to measured/shapes.json, in photograph pixels:

  - MC36-O01's outline, as a radius per angle averaged with its own mirror image (the patch in the
    photograph is a little out of true);
  - Fire Control's tree, far hills, reeds and water, each a colour range traced and simplified.
"""
import json, math, sys
from pathlib import Path
import cv2
import numpy as np

HERE = Path(__file__).parent
crops = Path(sys.argv[1])
out = {}


def biggest(mask, least=0, most=99):
    cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cs = [c for c in cs if cv2.contourArea(c) > least]
    return sorted(cs, key=cv2.contourArea, reverse=True)[:most]


def simple(c, eps):
    return [[round(float(x), 1), round(float(y), 1)] for x, y in cv2.approxPolyDP(c, eps, True)[:, 0, :]]


# --- MC36-O01's outline
im = cv2.imread(str(crops / 'MC36-O01.webp'))
hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
patch = ((hsv[:, :, 1] > 70) | (hsv[:, :, 2] < 120)).astype(np.uint8)
patch = cv2.morphologyEx(patch, cv2.MORPH_CLOSE, np.ones((9, 9)))
patch = cv2.morphologyEx(patch, cv2.MORPH_OPEN, np.ones((9, 9)))
c = biggest(patch)[0][:, 0, :].astype(float)
AX, CY, N = 474.0, 480.0, 36
ang = np.arctan2(c[:, 0] - AX, CY - c[:, 1])  # from straight up, clockwise
rad = np.hypot(c[:, 0] - AX, c[:, 1] - CY)
o = np.argsort(ang)
ang, rad = ang[o], rad[o]


def r(a):
    a = (a + math.pi) % (2 * math.pi) - math.pi
    return float(np.interp(a, ang, rad, period=2 * math.pi))


mean = lambda a: (r(a) + r(-a)) / 2
# Each radius is averaged over a few degrees, so the merrowed edge's stitches don't show as bumps.
half = [round(float(np.mean([mean(k * math.pi / N + d) for d in np.radians(np.linspace(-3, 3, 13))])), 1) for k in range(N + 1)]
# The point at the foot leans in the photograph, so the mirrored average blunts it: run the sides on.
half[N] = round(float(rad[np.abs(ang) > math.radians(165)].max()), 1)
out['MC36-O01'] = {'axis': AX, 'cy': CY, 'radii': half}

# --- Fire Control's picture
im = cv2.imread(str(crops / 'R11-O01.webp'))
H, W = im.shape[:2]
lab = cv2.cvtColor(cv2.bilateralFilter(im, 9, 45, 7), cv2.COLOR_BGR2LAB).astype(float)
yy, xx = np.mgrid[0:H, 0:W]
inside = ((xx - 340) / 184) ** 2 + ((yy - 537) / 257) ** 2 < 1


def near(rgbs):
    d = [np.linalg.norm(lab - cv2.cvtColor(np.uint8([[c[::-1]]]), cv2.COLOR_BGR2LAB).astype(float)[0, 0], axis=2) for c in rgbs]
    return np.min(d, axis=0)


def med(x0, y0, x1, y1):
    p = im[y0:y1, x0:x1].reshape(-1, 3)
    return [int(v) for v in np.median(p, axis=0)][::-1]


tones = {
    'sky': med(180, 450, 230, 550), 'tree': med(320, 400, 360, 500), 'hills': med(200, 615, 300, 640),
    'reeds': med(250, 660, 262, 680), 'water': med(240, 723, 300, 738), 'trunk': med(326, 580, 340, 700),
    'base': med(280, 755, 400, 780), 'wood': med(260, 695, 310, 710),
}
print(tones)
keys = list(tones)
label = np.argmin([near([tones[k]]) for k in keys], axis=0)
is_ = lambda k: (label == keys.index(k)) & inside
clean = lambda m, a, b: cv2.morphologyEx(cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((a, a))), cv2.MORPH_OPEN, np.ones((b, b)))

tree = clean((is_('tree') | is_('base') | is_('wood')) & (yy < 556) & (np.abs(xx - 340) < 78), 3, 3)
hills = clean((is_('hills') | is_('reeds')) & (yy > 570) & (yy < 700), 5, 3)
reeds = clean(is_('reeds') & (yy > 640) & (yy < 705), 3, 3)
water = clean(is_('water') & (yy > 700) & (yy < 755), 7, 3)
out['FO-fire-control'] = {
    'tones': {k: '#%02x%02x%02x' % tuple(v) for k, v in tones.items()},
    'tree': [simple(k, 1.1) for k in biggest(tree, 300, 1)],
    'hills': [simple(k, 1.6) for k in biggest(hills, 300)],
    'reeds': [simple(k, 1.4) for k in biggest(reeds, 60)],
    'water': [simple(k, 1.4) for k in biggest(water, 100)],
}
(HERE / 'measured').mkdir(exist_ok=True)
(HERE / 'measured/shapes.json').write_text(json.dumps(out, separators=(',', ':')) + '\n')
print({k: [len(p) for p in v] for k, v in out['FO-fire-control'].items() if k != 'tones'}, half[::12])
