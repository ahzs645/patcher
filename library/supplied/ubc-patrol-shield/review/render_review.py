#!/usr/bin/env python3
"""Overlay the S56-O57 drawings on the photograph, measure their agreement, and render the preview.

    python3 library/supplied/ubc-patrol-shield/review/render_review.py

Needs NumPy, SciPy, OpenCV (opencv-python-headless), Pillow and resvg_py. Writes, next to itself:

  overlay.webp       the photograph with the new drawing's gold and white edges over it
  details.webp       the same, enlarged, beside the previous drawing's: UNIVERSITY, the shield,
                     PATROL and the lower-left corner
  comparison.webp    the photograph, the previous drawing and the new one, at the same size
  measurements.json  thread-class agreement by region, for both drawings
and ../preview-S56-O57.webp, the library card (440 pixels wide, transparent).

The photograph is the straightened one fit_photo.py measures (turned 0.6 degrees). The new drawing
is placed by photo-fit.json's own frame, so it needs no further registration. The previous drawing
(previous-S56-O57.svg, the atlas shield with the Commons arms) is given the single whole-patch fit
that best overlaps the patch's silhouette: a scale on each axis and an offset. Neither drawing is
warped locally to agree.
"""
import io
import json
from pathlib import Path

import cv2
import numpy as np
import resvg_py
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi
from scipy.optimize import minimize

HERE = Path(__file__).resolve().parent
PACKAGE = HERE.parent
fit = json.loads((HERE / 'photo-fit.json').read_text())
photo = Image.open(PACKAGE / fit['photo']['file']).convert('RGB')
straight = np.array(photo.rotate(fit['photo']['rotateDegrees'], resample=Image.BICUBIC,
                                 center=tuple(fit['photo']['rotateCentre']), fillcolor=(0, 0, 0)))
H, W = straight.shape[:2]
NAVY, GOLD = (0x16, 0x20, 0x39), (0xc1, 0x9a, 0x4f)
FONT = ImageFont.load_default(size=18)
SAVE = dict(quality=88, method=6)


def classify_photo(rgb):
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    h, s, v = (hsv[..., i].astype(int) for i in range(3))
    return {
        'gold': (h >= 18) & (h <= 32) & (s > 110) & (v > 140),
        'white': (s < 40) & (v > 190),
        'navy': (h >= 95) & (h <= 135) & (v < 140) & (s > 30),
    }


def render(svg_text, width, height):
    png = bytes(resvg_py.svg_to_bytes(svg_string=svg_text, width=width, height=height))
    return np.array(Image.open(io.BytesIO(png)).convert('RGBA'))


def inner(svg_text):
    """A drawing's content and viewBox, to wrap in a placement of our own."""
    head = svg_text[:svg_text.index('>', svg_text.index('<svg')) + 1]
    vb = [float(v) for v in head.split('viewBox="')[1].split('"')[0].split()]
    return svg_text[len(head):svg_text.rindex('</svg>')], vb


def placed(svg_text, sx, sy, tx, ty):
    """The drawing in the straightened photograph's pixels: pixel = (t) + (s) · drawing unit."""
    body, vb = inner(svg_text)
    return render(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
                  f'<g transform="translate({tx} {ty}) scale({sx} {sy}) translate({-vb[0]} {-vb[1]})">{body}</g></svg>', W, H)


def classify_drawing(rgba):
    rgb, alpha = rgba[..., :3].astype(int), rgba[..., 3] > 127
    near = lambda c, tol=60: (np.abs(rgb - np.array(c)).sum(axis=2) < tol) & alpha
    return {'gold': near(GOLD), 'white': near((255, 255, 255)), 'navy': near(NAVY), 'patch': alpha}


def largest(mask):
    lab, n = ndi.label(mask)
    return lab == 1 + int(np.argmax(ndi.sum(mask, lab, range(1, n + 1))))


ref = classify_photo(straight)
patch = ndi.binary_opening(ndi.binary_fill_holes(largest(ndi.binary_closing(ref['gold'] | ref['white'] | ref['navy'], iterations=6))), iterations=3)

# The new drawing, by its own frame.
k = 1 / fit['photo']['unitsPerPixel']
ox, oy = fit['photo']['originPx']
new_svg = (PACKAGE / 'composed/S56-O57.svg').read_text()
new = classify_drawing(placed(new_svg, k, k, ox, oy))

# The previous drawing: one whole-patch fit to the silhouette (scale on each axis, offset).
prev_svg = (HERE / 'previous-S56-O57.svg').read_text()
_, pvb = inner(prev_svg)
base = render(prev_svg.replace('<svg ', f'<svg width="{pvb[2] * 10:g}" height="{pvb[3] * 10:g}" ', 1), int(pvb[2] * 10), int(pvb[3] * 10))
base_alpha = (base[..., 3] > 127).astype(np.uint8)


def warp(q):
    m = np.array([[q[0], 0, q[2]], [0, q[1], q[3]]], float)
    return cv2.warpAffine(base_alpha, m, (W, H), flags=cv2.INTER_NEAREST).astype(bool)


ys, xs = np.nonzero(patch)
start = [(xs.max() - xs.min()) / base.shape[1], (ys.max() - ys.min()) / base.shape[0], xs.min(), ys.min()]
pfit = minimize(lambda q: 1 - (warp(q) & patch).sum() / (warp(q) | patch).sum(), start, method='Nelder-Mead',
                options=dict(maxiter=2000, xatol=1e-4, fatol=1e-8, adaptive=True))
psx, psy, ptx, pty = pfit.x
previous = classify_drawing(placed(prev_svg, psx * 10, psy * 10, ptx - pvb[0] * psx * 10, pty - pvb[1] * psy * 10))

# Agreement by region: for gold and white thread, the share of the photograph's thread the drawing
# covers (recall), the share of the drawing's colour that lands on that thread (precision) and IoU.
REGIONS = {
    'whole patch': (0, 0, W, H),
    'gold edge': None,
    'UNIVERSITY': (380, 95, 1160, 245),
    'OF': (690, 195, 840, 268),
    'BRITISH COLUMBIA': (300, 272, 1230, 365),
    'shield': (520, 355, 990, 815),
    'PATROL': (455, 812, 1060, 1025),
}
edge_band = patch & ~ndi.binary_erosion(patch, iterations=int(round(fit['outline']['edgePx'])))


def scores(drawing):
    out = {}
    for name, box in REGIONS.items():
        region = edge_band if box is None else np.zeros((H, W), bool)
        if box is not None:
            region[box[1]:box[3], box[0]:box[2]] = True
            region &= patch
        row = {}
        # White thread is only in the shield; elsewhere the class picks up highlights on the gold.
        for cls in ('gold', 'white') if name in ('whole patch', 'shield') else ('gold',):
            a, b = drawing[cls] & region, ref[cls] & region
            inter = (a & b).sum()
            row[cls] = {'iou': round(float(inter / max((a | b).sum(), 1)), 3),
                        'recall': round(float(inter / b.sum()), 3),
                        'precision': round(float(inter / max(a.sum(), 1)), 3)}
        out[name] = row
    out['silhouette IoU'] = round(float((drawing['patch'] & patch).sum() / (drawing['patch'] | patch).sum()), 4)
    return out


measurements = {
    'photo': fit['photo'],
    'method': 'Thread classes by hue in the straightened photograph; drawing classes by colour. Gold and white '
              'thread only: the navy cloth is everything else. Regions are boxes in the straightened photograph '
              'within the patch silhouette; the gold edge is the band of the measured edge width inside it.',
    'previous': {'svg': 'review/previous-S56-O57.svg', 'fit': {'sx': psx * 10, 'sy': psy * 10, 'tx': ptx, 'ty': pty}, 'scores': scores(previous)},
    'new': {'svg': 'composed/S56-O57.svg', 'scores': scores(new)},
    'offsetsPx': {name: spec.get('offsetPx') for name, spec in fit['captions'].items() if 'offsetPx' in spec}
    | {'shield': fit['shield']['offsetPx'], 'UNIVERSITY (degrees)': fit['captions']['UNIVERSITY']['offsetDegrees']},
    'fit': {'outline silhouette IoU': fit['outline']['silhouetteIoU'], 'edge (px)': fit['outline']['edgePx'],
            'shield silhouette IoU': fit['shield']['silhouetteIoU'], 'shield height/width change': fit['shield']['aspectChange'],
            'UNIVERSITY arc residual (px)': fit['captions']['UNIVERSITY']['centreResidualPx']},
}
(HERE / 'measurements.json').write_text(json.dumps(measurements, indent=1) + '\n')

# Figures. Edges of the drawing's gold (cyan) and white (magenta) over the photograph.
def edges(mask):
    return cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)).astype(bool)


def overlay(drawing):
    out = straight.copy()
    out[edges(drawing['gold'])] = (0, 230, 255)
    out[edges(drawing['white'])] = (255, 0, 200)
    out[edges(drawing['patch'])] = (0, 230, 255)
    return out


over_new, over_prev = overlay(new), overlay(previous)
crop = (180, 20, 1350, 1190)
Image.fromarray(over_new[crop[1]:crop[3], crop[0]:crop[2]]).save(HERE / 'overlay.webp', **SAVE)

details = [('UNIVERSITY / OF', (380, 90, 1160, 270)), ('Shield', (520, 350, 1000, 820)),
           ('PATROL', (455, 805, 1060, 1030)), ('Lower-left corner', (210, 900, 520, 1170))]
tiles = []
for label, (x0, y0, x1, y1) in details:
    pair = np.concatenate([over_prev[y0:y1, x0:x1], np.full((y1 - y0, 12, 3), 255, np.uint8), over_new[y0:y1, x0:x1]], axis=1)
    tile = Image.fromarray(pair)
    tile = tile.resize((1200, round(1200 * tile.height / tile.width)), Image.Resampling.LANCZOS)
    canvas = Image.new('RGB', (1200, tile.height + 34), 'white')
    canvas.paste(tile, (0, 34))
    ImageDraw.Draw(canvas).text((6, 6), f'{label}: previous (left) and new (right)', fill=(0, 0, 0), font=FONT)
    tiles.append(canvas)
sheet = Image.new('RGB', (1200, sum(t.height for t in tiles)), 'white')
y = 0
for t in tiles:
    sheet.paste(t, (0, y))
    y += t.height
sheet.save(HERE / 'details.webp', **SAVE)

panel = lambda rgba: Image.fromarray(np.where(rgba['patch'][..., None], 0, 255).astype(np.uint8))
photo_crop = Image.fromarray(straight[crop[1]:crop[3], crop[0]:crop[2]])
prev_img = Image.fromarray(placed(prev_svg, psx * 10, psy * 10, ptx - pvb[0] * psx * 10, pty - pvb[1] * psy * 10)[crop[1]:crop[3], crop[0]:crop[2]])
new_img = Image.fromarray(placed(new_svg, k, k, ox, oy)[crop[1]:crop[3], crop[0]:crop[2]])
size = (600, round(600 * photo_crop.height / photo_crop.width))
comp = Image.new('RGB', (size[0] * 3 + 40, size[1] + 40), 'white')
for i, (label, img) in enumerate([('Photograph (straightened 0.6°)', photo_crop), ('Previous: atlas shield, Commons arms', prev_img), ('New: measured from the photograph', new_img)]):
    tile = Image.new('RGB', img.size, 'white')
    tile.paste(img, mask=img.split()[3] if img.mode == 'RGBA' else None)
    comp.paste(tile.resize(size, Image.Resampling.LANCZOS), (i * (size[0] + 20), 36))
    ImageDraw.Draw(comp).text((i * (size[0] + 20) + 4, 8), label, fill=(0, 0, 0), font=FONT)
comp.save(HERE / 'comparison.webp', **SAVE)

# The library card: 440 pixels wide, transparent.
_, nvb = inner(new_svg)
card = render(new_svg, 440, round(440 * nvb[3] / nvb[2]))
Image.fromarray(card).save(PACKAGE / 'preview-S56-O57.webp', quality=95, method=6)
print(json.dumps({'previous': measurements['previous']['scores']['whole patch'], 'new': measurements['new']['scores']['whole patch'],
                  'silhouette': [measurements['previous']['scores']['silhouette IoU'], measurements['new']['scores']['silhouette IoU']]}, indent=1))
